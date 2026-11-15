import re
import secrets
import hashlib
import hmac
from datetime import datetime, timezone
from typing import Optional, Tuple, List
import uuid
from sqlalchemy import select, and_, update
from sqlalchemy.ext.asyncio import AsyncSession

from app.models.universe import (
    Universe,
    UniverseEditCredential,
    UniverseMedia,
    UniverseSoundtrack,
)
from app.schemas.universe import UniverseCreate, UniverseUpdate
from app.services.cloudinary_service import (
    delete_universe_media_folder,
    delete_cloudinary_resource,
)
from app.services.audio_service import (
    delete_cloudinary_audio_resource,
    delete_universe_audio_folder,
)


def generate_secure_token() -> str:
    """Generate a 256-bit cryptographically secure URL-safe editing token."""
    return secrets.token_urlsafe(32)


def hash_token(raw_token: str) -> str:
    """Hash raw token using SHA-256 for secure database storage."""
    return hashlib.sha256(raw_token.strip().encode("utf-8")).hexdigest()


def slugify(text: str) -> str:
    """Create a clean, URL-safe slug from input string containing only lowercase letters, numbers, and hyphens."""
    text = text.lower().strip()
    text = re.sub(r"[^\w\s-]", "", text)
    text = re.sub(r"[\s_-]+", "-", text)
    cleaned = text.strip("-")
    return cleaned or "universe"


async def generate_unique_slug(db: AsyncSession, recipient_name: str) -> str:
    """Generate a readable, unique slug with a short random suffix."""
    base_slug = slugify(recipient_name)
    for _ in range(10):
        random_suffix = secrets.token_hex(2)
        candidate = f"{base_slug}-birthday-{random_suffix}"
        stmt = select(Universe.id).where(Universe.public_slug == candidate)
        res = await db.execute(stmt)
        if not res.first():
            return candidate

    return f"{base_slug}-{secrets.token_hex(4)}"


async def verify_edit_token(
    db: AsyncSession, universe_id, raw_token: str
) -> bool:
    """Verify that the raw token matches an active, non-revoked credential for the universe using constant-time verification."""
    if not raw_token or not isinstance(raw_token, str):
        return False

    cleaned_token = raw_token.strip()
    if len(cleaned_token) < 16 or len(cleaned_token) > 128:
        return False

    computed_hash = hash_token(cleaned_token)

    stmt = select(UniverseEditCredential).where(
        and_(
            UniverseEditCredential.universe_id == universe_id,
            UniverseEditCredential.token_hash == computed_hash,
            UniverseEditCredential.revoked_at.is_(None),
        )
    )
    result = await db.execute(stmt)
    credential = result.scalar_one_or_none()

    if credential is None:
        return False

    # Constant-time comparison to guard against timing vulnerabilities
    return hmac.compare_digest(credential.token_hash, computed_hash)


async def create_universe(
    db: AsyncSession, obj_in: UniverseCreate
) -> Tuple[Universe, str]:
    """Create a new birthday universe and generate its initial secret edit token."""
    public_slug = await generate_unique_slug(db, obj_in.recipient_name)
    raw_token = generate_secure_token()
    token_h = hash_token(raw_token)

    # Initialize universe record
    universe = Universe(
        public_slug=public_slug,
        recipient_name=obj_in.recipient_name.strip(),
        birthday_date=obj_in.birthday_date,
        recipient_timezone=obj_in.recipient_timezone or "Asia/Kolkata",
        personal_message=obj_in.personal_message,
        sender_name=obj_in.sender_name.strip() if obj_in.sender_name else None,
        theme=obj_in.theme or "celestial-blush",
        status="published",
    )
    db.add(universe)
    await db.flush()

    # Create associated secret edit credential
    credential = UniverseEditCredential(
        universe_id=universe.id,
        token_hash=token_h,
    )
    db.add(credential)
    await db.commit()
    await db.refresh(universe)

    return universe, raw_token


async def get_universe_by_slug(
    db: AsyncSession, slug: str
) -> Optional[Universe]:
    """Retrieve universe by its unique public slug."""
    clean_slug = slug.strip().lower()
    stmt = select(Universe).where(Universe.public_slug == clean_slug)
    result = await db.execute(stmt)
    return result.scalar_one_or_none()


async def get_universes_by_slugs(
    db: AsyncSession, slugs: List[str]
) -> List[Universe]:
    """Retrieve multiple published universes by public slugs in a single query."""
    if not slugs:
        return []
    clean_slugs = [s.strip().lower() for s in slugs if s]
    stmt = (
        select(Universe)
        .where(
            and_(
                Universe.public_slug.in_(clean_slugs),
                Universe.status == "published",
            )
        )
        .order_by(Universe.created_at.desc())
    )
    result = await db.execute(stmt)
    return list(result.scalars().all())


async def update_universe(
    db: AsyncSession, universe: Universe, obj_in: UniverseUpdate
) -> Universe:
    """Update universe fields."""
    update_data = obj_in.model_dump(exclude_unset=True)
    for field, value in update_data.items():
        setattr(universe, field, value)

    await db.commit()
    await db.refresh(universe)
    return universe


async def delete_universe(db: AsyncSession, universe: Universe) -> None:
    """Delete universe, trigger Cloudinary asset folder deletion, and cascade DB entities."""
    # Attempt Cloudinary folder cleanup safely
    try:
        delete_universe_media_folder(universe.id)
    except Exception:
        pass
    try:
        delete_universe_audio_folder(universe.id)
    except Exception:
        pass

    await db.delete(universe)
    await db.commit()


async def create_universe_media(
    db: AsyncSession,
    universe_id: uuid.UUID,
    metadata: dict,
    caption: Optional[str] = None,
    display_order: int = 0,
) -> UniverseMedia:
    """Persist verified Cloudinary media record associated with a universe."""
    media = UniverseMedia(
        universe_id=universe_id,
        media_type="photo",
        storage_path=metadata["secure_url"],
        cloudinary_public_id=metadata["cloudinary_public_id"],
        secure_url=metadata["secure_url"],
        resource_type=metadata.get("resource_type", "image"),
        format=metadata.get("format"),
        bytes=metadata.get("bytes"),
        width=metadata.get("width"),
        height=metadata.get("height"),
        caption=caption.strip() if caption else None,
        display_order=display_order,
    )
    db.add(media)
    await db.commit()
    await db.refresh(media)
    return media


async def get_universe_media_list(
    db: AsyncSession, universe_id: uuid.UUID, media_type: Optional[str] = "photo"
) -> List[UniverseMedia]:
    """Retrieve media assets belonging to a universe sorted by display order.
    
    Defaults to media_type='photo' to guarantee audio soundtrack assets are never
    mixed into photo galleries.
    """
    conditions = [UniverseMedia.universe_id == universe_id]
    if media_type is not None:
        conditions.append(UniverseMedia.media_type == media_type)

    stmt = (
        select(UniverseMedia)
        .where(and_(*conditions))
        .order_by(UniverseMedia.display_order.asc(), UniverseMedia.created_at.asc())
    )
    result = await db.execute(stmt)
    return list(result.scalars().all())


async def get_universe_media_by_id(
    db: AsyncSession, universe_id: uuid.UUID, media_id: uuid.UUID, media_type: Optional[str] = None
) -> Optional[UniverseMedia]:
    """Retrieve a specific media asset by ID strictly scoped to a universe."""
    conditions = [
        UniverseMedia.id == media_id,
        UniverseMedia.universe_id == universe_id,
    ]
    if media_type is not None:
        conditions.append(UniverseMedia.media_type == media_type)

    stmt = select(UniverseMedia).where(and_(*conditions))
    result = await db.execute(stmt)
    return result.scalar_one_or_none()


async def update_universe_media(
    db: AsyncSession,
    media: UniverseMedia,
    caption: Optional[str] = None,
    display_order: Optional[int] = None,
) -> UniverseMedia:
    """Update media caption and/or display order."""
    if caption is not None:
        cleaned = caption.strip()
        media.caption = cleaned if cleaned else None
    if display_order is not None:
        media.display_order = display_order
    await db.commit()
    await db.refresh(media)
    return media


async def delete_universe_media(db: AsyncSession, media: UniverseMedia) -> None:
    """Delete a media asset from Cloudinary and remove its database record."""
    if media.cloudinary_public_id:
        try:
            res_type = "video" if getattr(media, "media_type", "photo") == "audio" else "image"
            delete_cloudinary_resource(media.cloudinary_public_id, resource_type=res_type)
        except Exception:
            pass

    # Explicitly clear foreign key reference in soundtrack ONLY if this media was attached as audio
    if getattr(media, "media_type", "photo") == "audio":
        stmt = (
            update(UniverseSoundtrack)
            .where(UniverseSoundtrack.uploaded_media_id == media.id)
            .values(uploaded_media_id=None)
        )
        await db.execute(stmt)

    await db.delete(media)
    await db.commit()


async def reorder_universe_media(
    db: AsyncSession,
    universe_id: uuid.UUID,
    items: List[any],
) -> List[UniverseMedia]:
    """Batch update display orders for media items within a universe."""
    for item in items:
        m_id = item["id"] if isinstance(item, dict) else item.id
        order = item["display_order"] if isinstance(item, dict) else item.display_order
        stmt = (
            update(UniverseMedia)
            .where(
                and_(
                    UniverseMedia.id == m_id,
                    UniverseMedia.universe_id == universe_id,
                    UniverseMedia.media_type == "photo",
                )
            )
            .values(display_order=order)
        )
        await db.execute(stmt)
    await db.commit()
    return await get_universe_media_list(db, universe_id, media_type="photo")


async def regenerate_edit_token(
    db: AsyncSession, universe: Universe, current_token: str
) -> Optional[str]:
    """Revoke existing tokens and issue a fresh secret edit token."""
    is_valid = await verify_edit_token(db, universe.id, current_token)
    if not is_valid:
        return None

    now = datetime.now(timezone.utc)

    # Revoke all current active credentials
    stmt = (
        update(UniverseEditCredential)
        .where(
            and_(
                UniverseEditCredential.universe_id == universe.id,
                UniverseEditCredential.revoked_at.is_(None),
            )
        )
        .values(revoked_at=now)
    )
    await db.execute(stmt)

    # Issue new credential
    new_raw_token = generate_secure_token()
    new_credential = UniverseEditCredential(
        universe_id=universe.id,
        token_hash=hash_token(new_raw_token),
    )
    db.add(new_credential)
    await db.commit()

    return new_raw_token


async def get_universe_soundtrack(
    db: AsyncSession, universe_id: uuid.UUID
) -> Optional[UniverseSoundtrack]:
    """Retrieve the soundtrack configuration for a universe."""
    stmt = select(UniverseSoundtrack).where(UniverseSoundtrack.universe_id == universe_id)
    result = await db.execute(stmt)
    return result.scalar_one_or_none()


async def upsert_universe_soundtrack(
    db: AsyncSession,
    universe_id: uuid.UUID,
    audio_source: str,
    is_enabled: bool = True,
    builtin_track_id: Optional[str] = None,
    uploaded_media_id: Optional[uuid.UUID] = None,
    title: Optional[str] = None,
    artist: Optional[str] = None,
    duration_seconds: Optional[float] = None,
) -> UniverseSoundtrack:
    """Create or update soundtrack configuration for a universe."""
    soundtrack = await get_universe_soundtrack(db, universe_id)

    if soundtrack:
        soundtrack.audio_source = audio_source
        soundtrack.is_enabled = is_enabled
        soundtrack.builtin_track_id = builtin_track_id
        soundtrack.uploaded_media_id = uploaded_media_id
        soundtrack.title = title
        soundtrack.artist = artist
        if duration_seconds is not None:
            soundtrack.duration_seconds = duration_seconds
    else:
        soundtrack = UniverseSoundtrack(
            universe_id=universe_id,
            audio_source=audio_source,
            is_enabled=is_enabled,
            builtin_track_id=builtin_track_id,
            uploaded_media_id=uploaded_media_id,
            title=title,
            artist=artist,
            duration_seconds=duration_seconds,
        )
        db.add(soundtrack)

    await db.commit()
    await db.refresh(soundtrack)
    return soundtrack


async def delete_universe_soundtrack(
    db: AsyncSession, universe_id: uuid.UUID
) -> None:
    """Remove soundtrack configuration and safely delete uploaded audio asset from Cloudinary."""
    soundtrack = await get_universe_soundtrack(db, universe_id)
    if not soundtrack:
        return

    # If the soundtrack references an uploaded audio file, clean it up
    if soundtrack.uploaded_media_id:
        uploaded_media = await get_universe_media_by_id(
            db, universe_id, soundtrack.uploaded_media_id
        )
        if uploaded_media:
            if uploaded_media.cloudinary_public_id:
                try:
                    delete_cloudinary_audio_resource(uploaded_media.cloudinary_public_id)
                except Exception:
                    pass
            await db.delete(uploaded_media)

    await db.delete(soundtrack)
    await db.commit()
