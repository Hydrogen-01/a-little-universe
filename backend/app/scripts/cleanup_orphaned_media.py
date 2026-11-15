"""Administrative Orphaned Cloudinary Media Cleanup Utility.

Identifies and safely cleans up abandoned, unreferenced Cloudinary uploads
scoped strictly under the 'universes/' folder hierarchy.

Safety Guarantees:
- Enforces an age threshold (default: 24 hours) to prevent deleting in-flight uploads.
- Verifies server-to-database whether an asset is genuinely unreferenced in Neon PostgreSQL.
- Defaults to safe DRY-RUN mode; requires explicit '--execute' flag to delete assets.
- Never performs broad folder deletion or account-wide sweeps.
- Deletes exact assets using their exact public_id and resource_type.
"""

import sys
import uuid
import argparse
import asyncio
from datetime import datetime, timezone, timedelta
from typing import Set, Dict, Any, List

import cloudinary
import cloudinary.api
import cloudinary.uploader
from sqlalchemy import select

from app.config import settings
from app.database import AsyncSessionLocal
from app.models.universe import Universe, UniverseMedia, UniverseSoundtrack
from app.services.cloudinary_service import configure_cloudinary


async def get_registered_media_public_ids() -> Set[str]:
    """Retrieve all active cloudinary_public_id references from the database."""
    registered: Set[str] = set()
    async with AsyncSessionLocal() as session:
        # 1. Query all UniverseMedia records
        stmt_media = select(UniverseMedia.cloudinary_public_id).where(
            UniverseMedia.cloudinary_public_id.is_not(None)
        )
        res_media = await session.execute(stmt_media)
        for row in res_media.scalars():
            if row:
                registered.add(row.strip())

    return registered


def scan_cloudinary_assets(
    resource_type: str = "image",
    prefix: str = "universes/",
    max_results: int = 500,
) -> List[Dict[str, Any]]:
    """Scan Cloudinary assets matching prefix and resource_type."""
    configure_cloudinary()
    assets = []
    next_cursor = None

    while True:
        kwargs: Dict[str, Any] = {
            "type": "upload",
            "resource_type": resource_type,
            "prefix": prefix,
            "max_results": max_results,
        }
        if next_cursor:
            kwargs["next_cursor"] = next_cursor

        try:
            res = cloudinary.api.resources(**kwargs)
        except Exception as e:
            print(f"[ERROR] Failed to query Cloudinary {resource_type} resources: {e}")
            break

        resources = res.get("resources", [])
        assets.extend(resources)

        next_cursor = res.get("next_cursor")
        if not next_cursor:
            break

    return assets


def parse_cloudinary_timestamp(ts_str: str) -> datetime:
    """Parse Cloudinary ISO timestamp string into UTC datetime."""
    try:
        # e.g., '2026-11-15T18:00:00Z'
        if ts_str.endswith("Z"):
            ts_str = ts_str[:-1] + "+00:00"
        return datetime.fromisoformat(ts_str)
    except Exception:
        return datetime.now(timezone.utc)


async def run_cleanup(
    age_hours: float = 24.0,
    execute: bool = False,
    universe_slug: str = None,
) -> Dict[str, Any]:
    """Execute orphaned media scan and cleanup."""
    print("=" * 80)
    print("A LITTLE UNIVERSE — CLOUDINARY ORPHANED MEDIA CLEANUP")
    print(f"Mode          : {'EXECUTE (LIVE DELETION)' if execute else 'DRY RUN (NO CHANGES)'}")
    print(f"Age Threshold : Assets older than {age_hours:.1f} hours")
    if universe_slug:
        print(f"Target Universe: {universe_slug}")
    print("=" * 80)

    # 1. Fetch registered database IDs
    print("\n[Step 1] Querying Neon PostgreSQL for registered media references...")
    registered_ids = await get_registered_media_public_ids()
    print(f"  Found {len(registered_ids)} active media asset(s) registered in database.")

    # 2. Determine scan prefix
    prefix = "universes/"
    if universe_slug:
        # Resolve universe id for slug
        async with AsyncSessionLocal() as session:
            stmt = select(Universe).where(Universe.public_slug == universe_slug.strip().lower())
            res = await session.execute(stmt)
            univ = res.scalar_one_or_none()
            if not univ:
                print(f"[ERROR] Universe slug '{universe_slug}' not found.")
                return {}
            prefix = f"universes/{str(univ.id)}/"

    cutoff_time = datetime.now(timezone.utc) - timedelta(hours=age_hours)
    print(f"\n[Step 2] Scanning Cloudinary assets under prefix '{prefix}'...")
    print(f"  Only assets created before {cutoff_time.strftime('%Y-%m-%d %H:%M:%S UTC')} will be considered.")

    # 3. Scan images and videos (audio)
    image_assets = scan_cloudinary_assets("image", prefix=prefix)
    video_assets = scan_cloudinary_assets("video", prefix=prefix)
    all_cloudinary_assets = [(a, "image") for a in image_assets] + [(a, "video") for a in video_assets]

    print(f"  Discovered {len(image_assets)} image(s) and {len(video_assets)} audio asset(s) on Cloudinary.")

    # 4. Identify orphaned candidates
    orphaned = []
    skipped_recent = 0
    total_bytes_reclaimed = 0

    for asset, r_type in all_cloudinary_assets:
        pub_id = asset.get("public_id", "")
        created_at_str = asset.get("created_at", "")
        created_dt = parse_cloudinary_timestamp(created_at_str)
        bytes_size = asset.get("bytes", 0)

        # Check age threshold
        if created_dt > cutoff_time:
            skipped_recent += 1
            continue

        # Check if registered in DB
        if pub_id not in registered_ids:
            orphaned.append({
                "public_id": pub_id,
                "resource_type": r_type,
                "bytes": bytes_size,
                "created_at": created_at_str,
            })
            total_bytes_reclaimed += bytes_size

    print(f"\n[Step 3] Scan Results:")
    print(f"  Total Assets Scanned   : {len(all_cloudinary_assets)}")
    print(f"  Skipped (Recent In-Flight): {skipped_recent}")
    print(f"  Active Registered Assets : {len(all_cloudinary_assets) - len(orphaned) - skipped_recent}")
    print(f"  Orphaned Assets Found  : {len(orphaned)}")
    print(f"  Potential Bytes to Free: {total_bytes_reclaimed / (1024 * 1024):.2f} MB")

    if not orphaned:
        print("\n[COMPLETE] Zero orphaned assets found. Cloudinary storage is clean and synchronized.")
        return {
            "orphaned_count": 0,
            "deleted_count": 0,
            "bytes_reclaimed": 0,
        }

    # 5. Process orphaned assets
    print(f"\n[Step 4] Processing {len(orphaned)} orphaned asset(s)...")
    deleted_count = 0
    failed_count = 0

    for item in orphaned:
        pub_id = item["public_id"]
        r_type = item["resource_type"]
        size_kb = item["bytes"] / 1024

        if not execute:
            print(f"  [DRY RUN] Would delete {r_type:<5} : {pub_id} ({size_kb:.1f} KB, created {item['created_at']})")
        else:
            try:
                res = cloudinary.uploader.destroy(pub_id, resource_type=r_type)
                result_str = res.get("result", "unknown")
                if result_str in ("ok", "not found"):
                    deleted_count += 1
                    print(f"  [DELETED] {r_type:<5} : {pub_id} ({result_str})")
                else:
                    failed_count += 1
                    print(f"  [WARN] Failed deleting {r_type:<5} : {pub_id} (result: {result_str})")
            except Exception as e:
                failed_count += 1
                print(f"  [ERROR] Exception deleting {pub_id}: {e}")

    print("\n" + "=" * 80)
    print("CLEANUP SUMMARY")
    print(f"  Mode           : {'EXECUTED' if execute else 'DRY RUN'}")
    print(f"  Orphaned Found : {len(orphaned)}")
    if execute:
        print(f"  Deleted Assets : {deleted_count}")
        print(f"  Failed Deletions: {failed_count}")
        print(f"  Storage Cleaned: {total_bytes_reclaimed / (1024 * 1024):.2f} MB")
    else:
        print("  Notice         : No assets were deleted (dry-run). To execute, pass '--execute'.")
    print("=" * 80)

    return {
        "orphaned_count": len(orphaned),
        "deleted_count": deleted_count,
        "bytes_reclaimed": total_bytes_reclaimed if execute else 0,
    }


def main():
    parser = argparse.ArgumentParser(description="Clean up orphaned Cloudinary media assets.")
    parser.add_argument(
        "--age-hours",
        type=float,
        default=24.0,
        help="Minimum age in hours before an unreferenced asset is considered abandoned (default: 24.0).",
    )
    parser.add_argument(
        "--execute",
        action="store_true",
        default=False,
        help="Execute actual deletions on Cloudinary (default is safe dry-run).",
    )
    parser.add_argument(
        "--universe-slug",
        type=str,
        default=None,
        help="Optional universe slug to restrict cleanup to a specific universe folder.",
    )

    args = parser.parse_args()
    asyncio.run(run_cleanup(
        age_hours=args.age_hours,
        execute=args.execute,
        universe_slug=args.universe_slug,
    ))


if __name__ == "__main__":
    main()
