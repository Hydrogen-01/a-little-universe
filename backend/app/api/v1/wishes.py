"""FastAPI Router for Community Birthday Wishes.

Provides public wish submission and wall viewing, alongside creator-authenticated
moderation and submission management endpoints.
"""

from __future__ import annotations

import uuid
from typing import Optional, List
from fastapi import APIRouter, Depends, HTTPException, Header, Path, Query, Request, Response, status
from sqlalchemy.ext.asyncio import AsyncSession

from app.database import get_db
from app.models.wishes import BirthdayWish
from app.crud.universe import get_universe_by_slug, verify_edit_token
from app.crud.wishes import (
    create_wish,
    get_wish_by_id,
    get_published_wishes_by_slug,
    get_creator_wishes_by_slug,
    update_wish_moderation_status,
    update_wish_draft,
    delete_wish,
    toggle_universe_wishes,
    set_universe_wish_auto_publish,
    get_wish_stats,
    verify_draft_token,
    get_wish_media_for_wish,
    get_wish_media_by_id,
    add_wish_media,
    delete_wish_media,
)
from app.schemas.wishes import (
    WishCreateRequest,
    WishCreateResponse,
    WishDraftUpdateRequest,
    WishPublicResponse,
    WishPublicListResponse,
    WishModerationResponse,
    WishModerationListResponse,
    WishStatusUpdateRequest,
    WishToggleSubmissionsRequest,
    WishAutoPublishRequest,
    WishModerationStatsResponse,
    WishMediaPublicResponse,
    WishMediaResponse,
    WishMediaSignatureRequest,
    WishMediaSignatureResponse,
    WishMediaVerifyRequest,
    resolve_public_display_name,
)
from app.services.rate_limiter import wish_rate_limiter, get_client_ip
from app.services.wish_media_service import (
    generate_wish_upload_signature,
    verify_and_validate_wish_media,
    delete_wish_media_resource,
    delete_wish_folder,
)
from app.api.v1.universes import extract_token

router = APIRouter(prefix="/universes", tags=["wishes"])


def extract_draft_token(
    x_wish_draft_token: Optional[str] = Header(None, alias="X-Wish-Draft-Token"),
) -> Optional[str]:
    """Extract contributor draft self-management token from headers."""
    if x_wish_draft_token and x_wish_draft_token.strip():
        return x_wish_draft_token.strip()
    return None


def _serialize_public_media(wish: BirthdayWish) -> list[WishMediaPublicResponse]:
    """Convert attached media items to public-safe schemas."""
    media_list = getattr(wish, "media", []) or []
    return [
        WishMediaPublicResponse(
            id=m.id,
            media_type=m.media_type,
            url=m.url,
            duration_seconds=m.duration_seconds,
            display_order=m.display_order,
        )
        for m in media_list
    ]


def _serialize_moderation_media(wish: BirthdayWish) -> list[WishMediaResponse]:
    """Convert attached media items to studio moderation schemas."""
    media_list = getattr(wish, "media", []) or []
    return [
        WishMediaResponse(
            id=m.id,
            wish_id=m.wish_id,
            media_type=m.media_type,
            url=m.url,
            public_id=m.public_id,
            duration_seconds=m.duration_seconds,
            file_size_bytes=m.file_size_bytes,
            display_order=m.display_order,
            created_at=m.created_at,
        )
        for m in media_list
    ]


# ---------------------------------------------------------------------------
# Public Endpoints (Contributor Submission & Public Wall)
# ---------------------------------------------------------------------------

@router.post(
    "/{slug}/wishes",
    response_model=WishCreateResponse,
    status_code=status.HTTP_201_CREATED,
    summary="Submit a birthday wish",
    description="Allows public visitors to submit a heartfelt birthday wish (named or anonymous).",
)
async def submit_birthday_wish(
    request: Request,
    response: Response,
    wish_in: WishCreateRequest,
    slug: str = Path(..., pattern=r"^[a-z0-9-]+$", min_length=3, max_length=120),
    db: AsyncSession = Depends(get_db),
):
    # 1. Rate-limiting check per client IP (max 10 submissions per 60 seconds)
    client_ip = get_client_ip(request)
    allowed, retry_after = wish_rate_limiter.is_allowed(client_ip, max_requests=10, window_seconds=60)
    if not allowed:
        raise HTTPException(
            status_code=status.HTTP_429_TOO_MANY_REQUESTS,
            detail=f"Too many wish submissions. Please wait {retry_after} seconds before trying again.",
            headers={"Retry-After": str(retry_after)},
        )

    # 2. Verify universe existence
    universe = await get_universe_by_slug(db, slug)
    if not universe:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail="Birthday universe not found.",
        )

    # 3. Check if submissions are open
    if not getattr(universe, "allow_wishes", True):
        raise HTTPException(
            status_code=status.HTTP_403_FORBIDDEN,
            detail="Wish submissions are currently disabled for this universe.",
        )

    # 4. Create wish
    try:
        wish, raw_draft_token = await create_wish(db, universe, wish_in)
    except ValueError as e:
        raise HTTPException(status_code=status.HTTP_400_BAD_REQUEST, detail=str(e))

    return WishCreateResponse(
        wish_id=wish.id,
        draft_token=raw_draft_token,
        publication_status=wish.publication_status,
        message=wish.message,
        display_name=wish.display_name,
        is_anonymous=wish.is_anonymous,
        created_at=wish.created_at,
        media=_serialize_moderation_media(wish),
    )


@router.get(
    "/{slug}/wishes",
    response_model=WishPublicListResponse,
    summary="List approved published wishes",
    description="Returns public approved wishes for the public wall. Unapproved or rejected wishes are strictly excluded.",
)
async def list_published_wishes(
    slug: str = Path(..., pattern=r"^[a-z0-9-]+$", min_length=3, max_length=120),
    limit: int = Query(50, ge=1, le=100),
    cursor: Optional[str] = Query(None),
    db: AsyncSession = Depends(get_db),
):
    universe = await get_universe_by_slug(db, slug)
    if not universe:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail="Birthday universe not found.",
        )

    items, total_count, allow_wishes = await get_published_wishes_by_slug(
        db, slug, limit=limit, cursor=cursor
    )

    public_items = [
        WishPublicResponse(
            id=w.id,
            message=w.message,
            display_name=resolve_public_display_name(w.display_name, w.is_anonymous, w.id),
            is_anonymous=w.is_anonymous,
            created_at=w.created_at,
            media=_serialize_public_media(w),
        )
        for w in items
    ]

    return WishPublicListResponse(
        items=public_items,
        total_count=total_count,
        allow_wishes=allow_wishes,
        wish_auto_publish=bool(getattr(universe, "wish_auto_publish", False)),
    )


@router.get(
    "/{slug}/wishes/{wish_id}",
    response_model=WishPublicResponse,
    summary="Get single wish",
    description="Returns an approved wish publicly, or unapproved wish if authenticated via contributor draft token.",
)
async def get_single_wish(
    slug: str = Path(..., pattern=r"^[a-z0-9-]+$", min_length=3, max_length=120),
    wish_id: uuid.UUID = Path(..., description="Unique wish identifier"),
    raw_draft_token: Optional[str] = Depends(extract_draft_token),
    db: AsyncSession = Depends(get_db),
):
    universe = await get_universe_by_slug(db, slug)
    if not universe:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Birthday universe not found.")

    wish = await get_wish_by_id(db, wish_id)
    if not wish or wish.universe_id != universe.id:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Wish not found.")

    # If published, anyone can view it
    if wish.publication_status == "published":
        return WishPublicResponse(
            id=wish.id,
            message=wish.message,
            display_name=resolve_public_display_name(wish.display_name, wish.is_anonymous, wish.id),
            is_anonymous=wish.is_anonymous,
            created_at=wish.created_at,
            media=_serialize_public_media(wish),
        )

    # If unapproved, only contributor with valid draft token can view it
    if raw_draft_token and verify_draft_token(wish, raw_draft_token):
        return WishPublicResponse(
            id=wish.id,
            message=wish.message,
            display_name=resolve_public_display_name(wish.display_name, wish.is_anonymous, wish.id),
            is_anonymous=wish.is_anonymous,
            created_at=wish.created_at,
            media=_serialize_public_media(wish),
        )

    # Do not leak existence of unapproved/rejected wish to public visitors
    raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Wish not found.")


@router.patch(
    "/{slug}/wishes/{wish_id}",
    response_model=WishCreateResponse,
    summary="Update unapproved wish draft",
    description="Allows contributor to edit their wish prior to creator moderation using their draft token.",
)
async def update_draft_wish(
    wish_update: WishDraftUpdateRequest,
    slug: str = Path(..., pattern=r"^[a-z0-9-]+$", min_length=3, max_length=120),
    wish_id: uuid.UUID = Path(..., description="Unique wish identifier"),
    raw_draft_token: Optional[str] = Depends(extract_draft_token),
    db: AsyncSession = Depends(get_db),
):
    if not raw_draft_token:
        raise HTTPException(
            status_code=status.HTTP_401_UNAUTHORIZED,
            detail="Contributor draft management token is required in 'X-Wish-Draft-Token' header.",
        )

    universe = await get_universe_by_slug(db, slug)
    if not universe:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Birthday universe not found.")

    wish = await get_wish_by_id(db, wish_id)
    if not wish or wish.universe_id != universe.id:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Wish not found.")

    if not verify_draft_token(wish, raw_draft_token):
        raise HTTPException(status_code=status.HTTP_403_FORBIDDEN, detail="Invalid draft management token.")

    if wish.publication_status in ("published", "rejected"):
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail=f"Wish in status '{wish.publication_status}' cannot be edited directly.",
        )

    try:
        updated = await update_wish_draft(db, wish, wish_update)
    except ValueError as e:
        raise HTTPException(status_code=status.HTTP_400_BAD_REQUEST, detail=str(e))

    return WishCreateResponse(
        wish_id=updated.id,
        draft_token=raw_draft_token,
        publication_status=updated.publication_status,
        message=updated.message,
        display_name=updated.display_name,
        is_anonymous=updated.is_anonymous,
        created_at=updated.created_at,
        media=_serialize_moderation_media(updated),
    )


@router.delete(
    "/{slug}/wishes/{wish_id}",
    summary="Delete unapproved wish draft",
    description="Allows contributor to retract/delete their wish prior to creator publication using their draft token.",
)
async def delete_draft_wish(
    slug: str = Path(..., pattern=r"^[a-z0-9-]+$", min_length=3, max_length=120),
    wish_id: uuid.UUID = Path(..., description="Unique wish identifier"),
    raw_draft_token: Optional[str] = Depends(extract_draft_token),
    db: AsyncSession = Depends(get_db),
):
    if not raw_draft_token:
        raise HTTPException(
            status_code=status.HTTP_401_UNAUTHORIZED,
            detail="Contributor draft management token is required in 'X-Wish-Draft-Token' header.",
        )

    universe = await get_universe_by_slug(db, slug)
    if not universe:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Birthday universe not found.")

    wish = await get_wish_by_id(db, wish_id)
    if not wish or wish.universe_id != universe.id:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Wish not found.")

    if not verify_draft_token(wish, raw_draft_token):
        raise HTTPException(status_code=status.HTTP_403_FORBIDDEN, detail="Invalid draft management token.")

    # Clean up any Cloudinary media assets attached to this wish
    delete_wish_folder(universe.id, wish.id)

    await delete_wish(db, wish)
    return {"status": "deleted", "wish_id": str(wish_id)}


# ---------------------------------------------------------------------------
# Category B: Wish Media Attachments (Photos & Voice Notes)
# ---------------------------------------------------------------------------

@router.post(
    "/{slug}/wishes/{wish_id}/media/signature",
    response_model=WishMediaSignatureResponse,
    summary="Request signed upload authorization for wish media",
    description="Generates signed Cloudinary upload parameters for contributor photos or voice notes.",
)
async def request_wish_media_signature(
    sig_req: WishMediaSignatureRequest,
    slug: str = Path(..., pattern=r"^[a-z0-9-]+$", min_length=3, max_length=120),
    wish_id: uuid.UUID = Path(..., description="Unique wish identifier"),
    raw_draft_token: Optional[str] = Depends(extract_draft_token),
    db: AsyncSession = Depends(get_db),
):
    if not raw_draft_token:
        raise HTTPException(
            status_code=status.HTTP_401_UNAUTHORIZED,
            detail="Contributor draft management token is required in 'X-Wish-Draft-Token' header.",
        )

    universe = await get_universe_by_slug(db, slug)
    if not universe:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Birthday universe not found.")

    wish = await get_wish_by_id(db, wish_id)
    if not wish or wish.universe_id != universe.id:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Wish not found.")

    if not verify_draft_token(wish, raw_draft_token):
        raise HTTPException(status_code=status.HTTP_403_FORBIDDEN, detail="Invalid draft management token.")

    if wish.publication_status in ("published", "rejected"):
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail=f"Cannot add media to a wish with status '{wish.publication_status}'.",
        )

    # Check media attachment limits before generating signature
    existing_media = await get_wish_media_for_wish(db, wish.id)
    if sig_req.media_type == "photo":
        photos_count = sum(1 for m in existing_media if m.media_type == "photo")
        if photos_count >= 3:
            raise HTTPException(
                status_code=status.HTTP_400_BAD_REQUEST,
                detail="Maximum limit of 3 photographs per wish exceeded.",
            )
    elif sig_req.media_type == "audio":
        audio_count = sum(1 for m in existing_media if m.media_type == "audio")
        if audio_count >= 1:
            raise HTTPException(
                status_code=status.HTTP_400_BAD_REQUEST,
                detail="Maximum limit of 1 voice note per wish exceeded.",
            )

    try:
        sig_data = generate_wish_upload_signature(
            universe.id, wish.id, sig_req.media_type, sig_req.mime_type, sig_req.file_size_bytes
        )
    except ValueError as e:
        raise HTTPException(status_code=status.HTTP_400_BAD_REQUEST, detail=str(e))

    return WishMediaSignatureResponse(**sig_data)


@router.post(
    "/{slug}/wishes/{wish_id}/media/verify",
    response_model=WishMediaResponse,
    status_code=status.HTTP_201_CREATED,
    summary="Verify & attach uploaded wish media",
    description="Verifies Cloudinary asset server-to-server and attaches it to the unapproved wish draft.",
)
async def verify_and_attach_wish_media(
    verify_req: WishMediaVerifyRequest,
    slug: str = Path(..., pattern=r"^[a-z0-9-]+$", min_length=3, max_length=120),
    wish_id: uuid.UUID = Path(..., description="Unique wish identifier"),
    raw_draft_token: Optional[str] = Depends(extract_draft_token),
    db: AsyncSession = Depends(get_db),
):
    if not raw_draft_token:
        raise HTTPException(
            status_code=status.HTTP_401_UNAUTHORIZED,
            detail="Contributor draft management token is required in 'X-Wish-Draft-Token' header.",
        )

    universe = await get_universe_by_slug(db, slug)
    if not universe:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Birthday universe not found.")

    wish = await get_wish_by_id(db, wish_id)
    if not wish or wish.universe_id != universe.id:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Wish not found.")

    if not verify_draft_token(wish, raw_draft_token):
        raise HTTPException(status_code=status.HTTP_403_FORBIDDEN, detail="Invalid draft management token.")

    if wish.publication_status in ("published", "rejected"):
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail=f"Cannot attach media to a wish with status '{wish.publication_status}'.",
        )

    try:
        verified_data = verify_and_validate_wish_media(
            universe.id,
            wish.id,
            verify_req.public_id,
            verify_req.media_type,
            verify_req.duration_seconds,
        )
    except PermissionError as e:
        raise HTTPException(status_code=status.HTTP_403_FORBIDDEN, detail=str(e))
    except ValueError as e:
        raise HTTPException(status_code=status.HTTP_400_BAD_REQUEST, detail=str(e))

    try:
        media_item = await add_wish_media(db, wish, verified_data)
    except ValueError as e:
        # Delete the uploaded asset from Cloudinary since limit was violated
        delete_wish_media_resource(verified_data["cloudinary_public_id"], verify_req.media_type)
        raise HTTPException(status_code=status.HTTP_400_BAD_REQUEST, detail=str(e))

    return WishMediaResponse(
        id=media_item.id,
        wish_id=media_item.wish_id,
        media_type=media_item.media_type,
        url=media_item.url,
        public_id=media_item.public_id,
        duration_seconds=media_item.duration_seconds,
        file_size_bytes=media_item.file_size_bytes,
        display_order=media_item.display_order,
        created_at=media_item.created_at,
    )


@router.delete(
    "/{slug}/wishes/{wish_id}/media/{media_id}",
    summary="Delete wish media item",
    description="Deletes an attached photo or voice note from an unapproved wish draft.",
)
async def delete_attached_wish_media(
    slug: str = Path(..., pattern=r"^[a-z0-9-]+$", min_length=3, max_length=120),
    wish_id: uuid.UUID = Path(..., description="Unique wish identifier"),
    media_id: uuid.UUID = Path(..., description="Unique media item identifier"),
    raw_draft_token: Optional[str] = Depends(extract_draft_token),
    db: AsyncSession = Depends(get_db),
):
    if not raw_draft_token:
        raise HTTPException(
            status_code=status.HTTP_401_UNAUTHORIZED,
            detail="Contributor draft management token is required in 'X-Wish-Draft-Token' header.",
        )

    universe = await get_universe_by_slug(db, slug)
    if not universe:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Birthday universe not found.")

    wish = await get_wish_by_id(db, wish_id)
    if not wish or wish.universe_id != universe.id:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Wish not found.")

    if not verify_draft_token(wish, raw_draft_token):
        raise HTTPException(status_code=status.HTTP_403_FORBIDDEN, detail="Invalid draft management token.")

    media_item = await get_wish_media_by_id(db, media_id)
    if not media_item or media_item.wish_id != wish.id:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Media item not found in this wish.")

    # Delete from Cloudinary
    delete_wish_media_resource(media_item.public_id, media_item.media_type)

    # Delete from DB
    await delete_wish_media(db, media_item)

    return {"status": "deleted", "media_id": str(media_id)}


# ---------------------------------------------------------------------------
# Creator Moderation Endpoints (Authenticated via X-Edit-Token)
# ---------------------------------------------------------------------------

async def _verify_creator_access(db: AsyncSession, slug: str, raw_token: Optional[str]):
    """Helper to verify universe existence and creator authorization."""
    universe = await get_universe_by_slug(db, slug)
    if not universe:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Birthday universe not found.")

    if not raw_token:
        raise HTTPException(
            status_code=status.HTTP_401_UNAUTHORIZED,
            detail="Secret editing token is required. Pass via 'X-Edit-Token' header.",
        )

    is_authorized = await verify_edit_token(db, universe.id, raw_token)
    if not is_authorized:
        raise HTTPException(
            status_code=status.HTTP_403_FORBIDDEN,
            detail="Invalid or revoked secret editing token.",
        )

    return universe


@router.get(
    "/{slug}/creator/wishes",
    response_model=WishModerationListResponse,
    summary="List wishes for creator moderation",
    description="Returns all submitted wishes across moderation states for the Creation Studio.",
)
async def list_wishes_for_creator_moderation(
    slug: str = Path(..., pattern=r"^[a-z0-9-]+$", min_length=3, max_length=120),
    status: Optional[str] = Query("all", description="Filter by status: all, pending_approval, published, rejected, hidden"),
    limit: int = Query(100, ge=1, le=200),
    raw_token: Optional[str] = Depends(extract_token),
    db: AsyncSession = Depends(get_db),
):
    universe = await _verify_creator_access(db, slug, raw_token)

    items, stats, allow_wishes = await get_creator_wishes_by_slug(
        db, slug, status_filter=status, limit=limit
    )

    moderation_items = [
        WishModerationResponse(
            id=w.id,
            universe_id=w.universe_id,
            message=w.message,
            display_name=w.display_name,
            is_anonymous=w.is_anonymous,
            publication_status=w.publication_status,
            display_order=w.display_order,
            created_at=w.created_at,
            updated_at=w.updated_at,
            published_at=w.published_at,
            media=_serialize_moderation_media(w),
        )
        for w in items
    ]

    return WishModerationListResponse(
        items=moderation_items,
        total_count=stats.get("total_wishes", 0),
        pending_count=stats.get("pending_approval", 0),
        published_count=stats.get("published", 0),
        rejected_count=stats.get("rejected", 0),
        hidden_count=stats.get("hidden", 0),
        allow_wishes=allow_wishes,
        wish_auto_publish=bool(getattr(universe, "wish_auto_publish", False)),
    )


@router.patch(
    "/{slug}/creator/wishes/auto-publish",
    response_model=WishAutoPublishRequest,
    summary="Toggle wish auto-publish",
    description="When enabled, newly submitted wishes appear immediately on the public wall without manual approval.",
)
async def toggle_wish_auto_publish(
    toggle_in: WishAutoPublishRequest,
    slug: str = Path(..., pattern=r"^[a-z0-9-]+$", min_length=3, max_length=120),
    raw_token: Optional[str] = Depends(extract_token),
    db: AsyncSession = Depends(get_db),
):
    universe = await _verify_creator_access(db, slug, raw_token)
    updated_universe = await set_universe_wish_auto_publish(
        db, universe, toggle_in.wish_auto_publish
    )
    return WishAutoPublishRequest(
        wish_auto_publish=bool(getattr(updated_universe, "wish_auto_publish", False))
    )


@router.patch(
    "/{slug}/creator/wishes/toggle-submissions",
    response_model=WishToggleSubmissionsRequest,
    summary="Toggle wish submissions",
    description="Allows creator to enable or disable community wish submissions.",
)
async def toggle_wish_submissions(
    toggle_in: WishToggleSubmissionsRequest,
    slug: str = Path(..., pattern=r"^[a-z0-9-]+$", min_length=3, max_length=120),
    raw_token: Optional[str] = Depends(extract_token),
    db: AsyncSession = Depends(get_db),
):
    universe = await _verify_creator_access(db, slug, raw_token)

    updated_universe = await toggle_universe_wishes(db, universe, toggle_in.allow_wishes)
    return WishToggleSubmissionsRequest(allow_wishes=updated_universe.allow_wishes)


@router.get(
    "/{slug}/creator/wishes/stats",
    response_model=WishModerationStatsResponse,
    summary="Get moderation statistics",
    description="Returns counts of wishes by moderation status.",
)
async def get_moderation_stats(
    slug: str = Path(..., pattern=r"^[a-z0-9-]+$", min_length=3, max_length=120),
    raw_token: Optional[str] = Depends(extract_token),
    db: AsyncSession = Depends(get_db),
):
    universe = await _verify_creator_access(db, slug, raw_token)

    stats = await get_wish_stats(db, universe.id)
    return WishModerationStatsResponse(
        total_wishes=stats.get("total_wishes", 0),
        pending_approval=stats.get("pending_approval", 0),
        published=stats.get("published", 0),
        rejected=stats.get("rejected", 0),
        hidden=stats.get("hidden", 0),
        allow_wishes=getattr(universe, "allow_wishes", True),
        wish_auto_publish=bool(getattr(universe, "wish_auto_publish", False)),
    )


@router.patch(
    "/{slug}/creator/wishes/{wish_id}",
    response_model=WishModerationResponse,
    summary="Update wish moderation status",
    description="Allows creator to approve ('published'), reject, or hide a wish.",
)
async def update_wish_status(
    status_in: WishStatusUpdateRequest,
    slug: str = Path(..., pattern=r"^[a-z0-9-]+$", min_length=3, max_length=120),
    wish_id: uuid.UUID = Path(..., description="Unique wish identifier"),
    raw_token: Optional[str] = Depends(extract_token),
    db: AsyncSession = Depends(get_db),
):
    universe = await _verify_creator_access(db, slug, raw_token)

    wish = await get_wish_by_id(db, wish_id)
    if not wish or wish.universe_id != universe.id:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Wish not found in this universe.")

    updated = await update_wish_moderation_status(db, wish, status_in.publication_status)

    return WishModerationResponse(
        id=updated.id,
        universe_id=updated.universe_id,
        message=updated.message,
        display_name=updated.display_name,
        is_anonymous=updated.is_anonymous,
        publication_status=updated.publication_status,
        display_order=updated.display_order,
        created_at=updated.created_at,
        updated_at=updated.updated_at,
        published_at=updated.published_at,
        media=_serialize_moderation_media(updated),
    )


@router.delete(
    "/{slug}/creator/wishes/{wish_id}",
    summary="Creator delete wish",
    description="Permanently delete a wish from the universe.",
)
async def creator_delete_wish(
    slug: str = Path(..., pattern=r"^[a-z0-9-]+$", min_length=3, max_length=120),
    wish_id: uuid.UUID = Path(..., description="Unique wish identifier"),
    raw_token: Optional[str] = Depends(extract_token),
    db: AsyncSession = Depends(get_db),
):
    universe = await _verify_creator_access(db, slug, raw_token)

    wish = await get_wish_by_id(db, wish_id)
    if not wish or wish.universe_id != universe.id:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Wish not found in this universe.")

    # Clean up Cloudinary wish folder
    delete_wish_folder(universe.id, wish.id)

    await delete_wish(db, wish)
    return {"status": "deleted", "wish_id": str(wish_id)}
