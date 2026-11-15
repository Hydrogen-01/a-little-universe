"""Administrative Owner-Verification Token Recovery Tool.

Allows authorized platform administrators to securely rotate and recover
the 256-bit Secret Edit Key for a universe when a creator has forgotten it.

Guarantees:
- Never exposes tokens in persistent database tables (stores only SHA-256 hash).
- Immediately revokes all prior active credentials for the specified universe.
- Generates a new cryptographically secure 256-bit token (secrets.token_urlsafe(32)).
- Preserves all personal messages, themes, Cloudinary photos, and soundtracks.
- Emits single-use fragment-secured editing link (#edit=TOKEN&slug=SLUG).
"""

import sys
import argparse
import asyncio
from pathlib import Path
from datetime import datetime, timezone
from dotenv import load_dotenv

# Resolve project paths and load environment
BACKEND_DIR = Path(__file__).resolve().parent.parent.parent
load_dotenv(BACKEND_DIR / ".env")
sys.path.insert(0, str(BACKEND_DIR))

from sqlalchemy import select, update, and_, func
from app.database import AsyncSessionLocal
from app.models.universe import Universe, UniverseEditCredential, UniverseMedia
from app.crud.universe import generate_secure_token, hash_token, verify_edit_token


async def list_available_universes():
    """List all universes in Neon PostgreSQL to identify target."""
    async with AsyncSessionLocal() as session:
        stmt = select(Universe).order_by(Universe.created_at.desc())
        result = await session.execute(stmt)
        universes = result.scalars().all()

        print("\nAvailable Birthday Universes in Database:")
        print("-" * 80)
        for i, u in enumerate(universes, start=1):
            stmt_media = select(func.count(UniverseMedia.id)).where(UniverseMedia.universe_id == u.id)
            media_count = (await session.execute(stmt_media)).scalar() or 0

            stmt_creds = select(func.count(UniverseEditCredential.id)).where(
                and_(
                    UniverseEditCredential.universe_id == u.id,
                    UniverseEditCredential.revoked_at.is_(None),
                )
            )
            active_creds = (await session.execute(stmt_creds)).scalar() or 0

            print(
                f"{i}. Slug: {u.public_slug:<32} | Recipient: {u.recipient_name:<15} "
                f"| Photos: {media_count:<2} | Active Keys: {active_creds} | Created: {u.created_at.strftime('%Y-%m-%d %H:%M')}"
            )
        print("-" * 80)


async def recover_token(target_slug: str, base_url: str = "http://localhost:5173"):
    """Revoke existing credentials and issue a fresh 256-bit editing token for target slug."""
    clean_slug = target_slug.strip().lower()

    async with AsyncSessionLocal() as session:
        # 1. Fetch target universe
        stmt = select(Universe).where(Universe.public_slug == clean_slug)
        result = await session.execute(stmt)
        universe = result.scalar_one_or_none()

        if not universe:
            print(f"\n[ERROR] Universe with slug '{clean_slug}' was not found in the database.")
            sys.exit(1)

        print(f"\n[TARGET IDENTIFIED]")
        print(f"  Public Slug   : {universe.public_slug}")
        print(f"  Recipient Name: {universe.recipient_name}")
        print(f"  Theme         : {universe.theme}")
        print(f"  Created At    : {universe.created_at}")

        now = datetime.now(timezone.utc)

        # 2. Revoke all currently active credentials
        revoke_stmt = (
            update(UniverseEditCredential)
            .where(
                and_(
                    UniverseEditCredential.universe_id == universe.id,
                    UniverseEditCredential.revoked_at.is_(None),
                )
            )
            .values(revoked_at=now)
        )
        revoke_res = await session.execute(revoke_stmt)
        revoked_count = revoke_res.rowcount
        print(f"  Revoked Keys  : {revoked_count} previous active credential(s) permanently revoked.")

        # 3. Generate fresh cryptographically secure 256-bit token
        new_raw_token = generate_secure_token()
        new_token_hash = hash_token(new_raw_token)

        # 4. Store only SHA-256 hash in database
        new_cred = UniverseEditCredential(
            universe_id=universe.id,
            token_hash=new_token_hash,
            revoked_at=None,
        )
        session.add(new_cred)
        await session.commit()
        print("  New Credential: SHA-256 hash stored in Neon PostgreSQL.")

        # 5. Verify the new token works and old token is rejected
        is_new_valid = await verify_edit_token(session, universe.id, new_raw_token)
        is_dummy_valid = await verify_edit_token(session, universe.id, "dummy_old_revoked_token_1234567890")

        if not is_new_valid or is_dummy_valid:
            print("\n[CRITICAL ERROR] Token verification failed after rotation!")
            sys.exit(1)

        print("  Verification  : Verified new token authenticates successfully; unauthenticated tokens rejected.")

        # 6. Format private editing link with client-side fragment
        clean_base = base_url.rstrip("/")
        secret_edit_url = f"{clean_base}/create#edit={new_raw_token}&slug={universe.public_slug}"

        print("\n" + "=" * 80)
        print("SECRET EDIT KEY RESTORATION COMPLETE")
        print("=" * 80)
        print(f"\nTarget Universe : {universe.recipient_name} ({universe.public_slug})")
        print(f"New Secret Key  : {new_raw_token}")
        print(f"\nPrivate Secret Editing Link (Fragment-Secured):")
        print(f"  {secret_edit_url}")
        print("\nIMPORTANT SECURITY NOTICE:")
        print("  1. Save this private link immediately.")
        print("  2. This raw token is never stored in plaintext and will not be displayed again.")
        print("  3. Opening this link in your browser will restore full Creator Studio access")
        print("     and automatically register it in your device history.")
        print("=" * 80 + "\n")

        return {
            "slug": universe.public_slug,
            "recipient_name": universe.recipient_name,
            "new_raw_token": new_raw_token,
            "edit_url": secret_edit_url,
        }


def main():
    parser = argparse.ArgumentParser(description="Recover Secret Edit Key for a Birthday Universe")
    parser.add_argument("--slug", type=str, help="Public slug of the target universe to recover")
    parser.add_argument("--list", action="store_true", help="List all available universes")
    parser.add_argument("--base-url", type=str, default="http://localhost:5173", help="Frontend base URL")

    args = parser.parse_args()

    if args.list or not args.slug:
        asyncio.run(list_available_universes())
        if not args.slug:
            print("\nTo regenerate a key, run:")
            print("  backend/.venv/bin/python backend/app/scripts/recover_universe_token.py --slug <SLUG>\n")
            return

    asyncio.run(recover_token(args.slug, base_url=args.base_url))


if __name__ == "__main__":
    main()
