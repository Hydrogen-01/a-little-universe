"""Database CRUD Operations for Birthday Wishes.

Implements transactional creation, moderation, pagination, and status updates
for community birthday wishes with strict privacy and input sanitization.
"""

import uuid
import secrets
import hmac
import hashlib
from datetime import datetime, timezone
from typing import Optional, List, Tuple, Dict, Any
from sqlalchemy import select, func, and_, update
from sqlalchemy.ext.asyncio import AsyncSession

from app.models.universe import Universe
from app.models.wishes import BirthdayWish, WishMedia
from app.schemas.wishes import (
    WishCreateRequest,
    WishDraftUpdateRequest,
)
from app.services.sanitizer import sanitize_message, sanitize_display_name
from app.config import settings


# Internal key for draft token HMAC (uses app SECRET_KEY)
DRAFT_HMAC_KEY = getattr(settings, "SECRET_KEY", "alittleuniverse-draft-hmac-secret-v1").encode()


def generate_draft_token() -> str:
    """Generate a 256-bit URL-safe token for contributor self-management."""
    return f"wish_tok_{secrets.token_urlsafe(32)}"


def hash_draft_token(token: str) -> str:
    """Compute HMAC-SHA256 hex digest of the contributor draft token."""
    return hmac.new(DRAFT_HMAC_KEY, token.strip().encode(), hashlib.sha256).hexdigest()


def verify_draft_token(wish: BirthdayWish, raw_token: Optional[str]) -> bool:
    """Verify raw contributor token against stored HMAC hash."""
    if not raw_token or not wish.draft_token_hash:
        return False
    expected_hash = hash_draft_token(raw_token)
    return hmac.compare_digest(wish.draft_token_hash, expected_hash)


async def create_wish(
    db: AsyncSession, universe: Universe, obj_in: WishCreateRequest
) -> Tuple[BirthdayWish, str]:
    """Create a new birthday wish for a universe.
    
    Guarantees:
    - Verifies universe accepts submissions (universe.allow_wishes).
    - Sanitizes message (strips HTML/scripts).
    - Sanitizes display_name (NULL if anonymous).
    - Generates and hashes contributor self-management token.
    - Default status is 'pending_approval'.
    """
    if not universe.allow_wishes:
        raise ValueError("Wish submissions are currently disabled for this universe.")

    clean_message = sanitize_message(obj_in.message)
    if len(clean_message) < 2:
        raise ValueError("Message must contain at least 2 non-whitespace characters.")

    clean_name = None
    if not obj_in.is_anonymous:
        clean_name = sanitize_display_name(obj_in.display_name) or "Well-Wisher"

    raw_draft_token = generate_draft_token()
    token_hash = hash_draft_token(raw_draft_token)
    auto_publish = bool(getattr(universe, "wish_auto_publish", False))
    now = datetime.now(timezone.utc)

    wish = BirthdayWish(
        universe_id=universe.id,
        draft_token_hash=token_hash,
        message=clean_message,
        display_name=clean_name,
        is_anonymous=obj_in.is_anonymous,
        publication_status="published" if auto_publish else "pending_approval",
        published_at=now if auto_publish else None,
        display_order=0,
    )
    db.add(wish)
    await db.commit()
    await db.refresh(wish)
    return wish, raw_draft_token


async def get_wish_by_id(db: AsyncSession, wish_id: uuid.UUID) -> Optional[BirthdayWish]:
    """Fetch wish by primary key."""
    stmt = select(BirthdayWish).where(BirthdayWish.id == wish_id)
    result = await db.execute(stmt)
    return result.scalar_one_or_none()


async def get_published_wishes_by_slug(
    db: AsyncSession, slug: str, limit: int = 50, cursor: Optional[str] = None
) -> Tuple[List[BirthdayWish], int, bool]:
    """Retrieve approved and published wishes for the public wall.
    
    Returns:
        (items, total_count, allow_wishes)
    """
    # 1. Fetch universe to verify slug and allow_wishes status
    stmt_univ = select(Universe).where(Universe.public_slug == slug.strip().lower())
    res_univ = await db.execute(stmt_univ)
    universe = res_univ.scalar_one_or_none()
    if not universe:
        return [], 0, False

    # 2. Count published wishes
    stmt_count = select(func.count(BirthdayWish.id)).where(
        and_(
            BirthdayWish.universe_id == universe.id,
            BirthdayWish.publication_status == "published",
        )
    )
    total_count = (await db.execute(stmt_count)).scalar() or 0

    # 3. Query published wishes ordered by display_order ASC, created_at ASC
    stmt = (
        select(BirthdayWish)
        .where(
            and_(
                BirthdayWish.universe_id == universe.id,
                BirthdayWish.publication_status == "published",
            )
        )
        .order_by(BirthdayWish.display_order.asc(), BirthdayWish.created_at.asc())
        .limit(min(max(limit, 1), 100))
    )
    result = await db.execute(stmt)
    items = result.scalars().all()

    return list(items), total_count, getattr(universe, "allow_wishes", True)


async def get_creator_wishes_by_slug(
    db: AsyncSession, slug: str, status_filter: Optional[str] = None, limit: int = 100
) -> Tuple[List[BirthdayWish], Dict[str, int], bool]:
    """Retrieve wishes across all moderation states for Creation Studio.
    
    Returns:
        (items, stats_dict, allow_wishes)
    """
    # 1. Fetch universe
    stmt_univ = select(Universe).where(Universe.public_slug == slug.strip().lower())
    res_univ = await db.execute(stmt_univ)
    universe = res_univ.scalar_one_or_none()
    if not universe:
        return [], {}, False

    # 2. Calculate moderation queue statistics
    stats = await get_wish_stats(db, universe.id)

    # 3. Query wishes with optional status filter
    conditions = [BirthdayWish.universe_id == universe.id]
    if status_filter and status_filter.lower() != "all":
        conditions.append(BirthdayWish.publication_status == status_filter.lower())

    stmt = (
        select(BirthdayWish)
        .where(and_(*conditions))
        .order_by(BirthdayWish.created_at.desc())
        .limit(min(max(limit, 1), 200))
    )
    result = await db.execute(stmt)
    items = result.scalars().all()

    return list(items), stats, getattr(universe, "allow_wishes", True)


async def get_wish_stats(db: AsyncSession, universe_id: uuid.UUID) -> Dict[str, int]:
    """Compute summary counts grouped by publication status."""
    stmt = (
        select(BirthdayWish.publication_status, func.count(BirthdayWish.id))
        .where(BirthdayWish.universe_id == universe_id)
        .group_by(BirthdayWish.publication_status)
    )
    result = await db.execute(stmt)
    counts = {row[0]: row[1] for row in result.all()}

    pending = counts.get("pending_approval", 0)
    published = counts.get("published", 0)
    rejected = counts.get("rejected", 0)
    hidden = counts.get("hidden", 0)
    total = sum(counts.values())

    return {
        "total_wishes": total,
        "pending_approval": pending,
        "published": published,
        "rejected": rejected,
        "hidden": hidden,
    }


async def update_wish_moderation_status(
    db: AsyncSession, wish: BirthdayWish, new_status: str
) -> BirthdayWish:
    """Update wish publication status (approve, reject, hide)."""
    now = datetime.now(timezone.utc)
    wish.publication_status = new_status
    wish.updated_at = now
    if new_status == "published" and not wish.published_at:
        wish.published_at = now
    await db.commit()
    await db.refresh(wish)
    return wish


async def update_wish_draft(
    db: AsyncSession, wish: BirthdayWish, obj_in: WishDraftUpdateRequest
) -> BirthdayWish:
    """Update draft wish content before publication."""
    now = datetime.now(timezone.utc)

    if obj_in.is_anonymous is not None:
        wish.is_anonymous = obj_in.is_anonymous
        if wish.is_anonymous:
            wish.display_name = None

    if obj_in.message is not None:
        clean_msg = sanitize_message(obj_in.message)
        if len(clean_msg) < 2:
            raise ValueError("Message must contain at least 2 non-whitespace characters.")
        wish.message = clean_msg

    if not wish.is_anonymous and obj_in.display_name is not None:
        clean_name = sanitize_display_name(obj_in.display_name)
        wish.display_name = clean_name or "Well-Wisher"

    wish.updated_at = now
    await db.commit()
    await db.refresh(wish)
    return wish


async def delete_wish(db: AsyncSession, wish: BirthdayWish) -> None:
    """Permanently delete a wish."""
    await db.delete(wish)
    await db.commit()


async def toggle_universe_wishes(
    db: AsyncSession, universe: Universe, allow_wishes: bool
) -> Universe:
    """Toggle universe submissions open or closed."""
    universe.allow_wishes = allow_wishes
    universe.updated_at = datetime.now(timezone.utc)
    await db.commit()
    await db.refresh(universe)
    return universe


async def set_universe_wish_auto_publish(
    db: AsyncSession, universe: Universe, wish_auto_publish: bool
) -> Universe:
    """Toggle instant publishing for newly submitted community wishes."""
    universe.wish_auto_publish = wish_auto_publish
    universe.updated_at = datetime.now(timezone.utc)
    await db.commit()
    await db.refresh(universe)
    return universe


# ---------------------------------------------------------------------------
# Wish Media Attachment CRUD Operations (Phase 5.2)
# ---------------------------------------------------------------------------

async def get_wish_media_for_wish(
    db: AsyncSession, wish_id: uuid.UUID
) -> List[WishMedia]:
    """Retrieve all media items attached to a specific wish."""
    stmt = (
        select(WishMedia)
        .where(WishMedia.wish_id == wish_id)
        .order_by(WishMedia.display_order.asc(), WishMedia.created_at.asc())
    )
    res = await db.execute(stmt)
    return list(res.scalars().all())


async def get_wish_media_by_id(
    db: AsyncSession, media_id: uuid.UUID
) -> Optional[WishMedia]:
    """Retrieve a single wish media item by ID."""
    stmt = select(WishMedia).where(WishMedia.id == media_id)
    res = await db.execute(stmt)
    return res.scalar_one_or_none()


async def add_wish_media(
    db: AsyncSession,
    wish: BirthdayWish,
    media_data: Dict[str, Any],
) -> WishMedia:
    """Persist verified wish media attachment with strict count limits.
    
    Limits:
    - Maximum 3 photos per wish.
    - Maximum 1 voice note per wish.
    """
    media_type = media_data["media_type"].strip().lower()
    existing_media = await get_wish_media_for_wish(db, wish.id)

    if media_type == "photo":
        photos_count = sum(1 for m in existing_media if m.media_type == "photo")
        if photos_count >= 3:
            raise ValueError("Maximum limit of 3 photographs per wish exceeded.")
    elif media_type == "audio":
        audio_count = sum(1 for m in existing_media if m.media_type == "audio")
        if audio_count >= 1:
            raise ValueError("Maximum limit of 1 voice note per wish exceeded.")
    else:
        raise ValueError(f"Invalid media_type '{media_type}'.")

    next_order = len(existing_media)

    item = WishMedia(
        wish_id=wish.id,
        media_type=media_type,
        url=media_data["secure_url"],
        public_id=media_data["cloudinary_public_id"],
        duration_seconds=media_data.get("duration_seconds"),
        file_size_bytes=media_data["file_size_bytes"],
        display_order=next_order,
    )
    db.add(item)
    await db.commit()
    await db.refresh(item)
    return item


async def delete_wish_media(
    db: AsyncSession, media_item: WishMedia
) -> None:
    """Permanently delete a wish media record from the database."""
    await db.delete(media_item)
    await db.commit()
