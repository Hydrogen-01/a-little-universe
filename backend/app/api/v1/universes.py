import uuid
import logging
from typing import Optional, List
from fastapi import APIRouter, Depends, HTTPException, Header, Path, status
from sqlalchemy.ext.asyncio import AsyncSession

from app.database import get_db
from app.schemas.universe import (
    UniverseCreate,
    UniverseUpdate,
    UniversePublicResponse,
    UniverseCreatedResponse,
    TokenRegenerateResponse,
    UniverseDeleteResponse,
    UniverseBatchRequest,
    UniverseBatchResponse,
)
from app.schemas.media import (
    MediaSignatureRequest,
    MediaSignatureResponse,
    MediaVerifyRequest,
    UniverseMediaResponse,
    MediaUpdateRequest,
    MediaReorderRequest,
)
from app.schemas.audio import (
    UniverseAudioResponse,
    AudioSignatureRequest,
    AudioSignatureResponse,
    AudioVerifyRequest,
    AudioConfigurationUpdate,
)
from app.crud.universe import (
    create_universe,
    get_universe_by_slug,
    get_universes_by_slugs,
    update_universe,
    delete_universe,
    verify_edit_token,
    regenerate_edit_token,
    create_universe_media,
    get_universe_media_list,
    get_universe_media_by_id,
    update_universe_media,
    delete_universe_media,
    reorder_universe_media,
    get_universe_soundtrack,
    upsert_universe_soundtrack,
    delete_universe_soundtrack,
)
from app.services.cloudinary_service import (
    generate_upload_signature,
    validate_and_get_resource,
)
from app.services.audio_service import (
    generate_audio_upload_signature,
    validate_and_get_audio_resource,
    delete_cloudinary_audio_resource,
    get_builtin_track_by_id,
)
from app.services.cache_service import cache_service

router = APIRouter(prefix="/universes", tags=["universes"])
logger = logging.getLogger(__name__)


def extract_token(
    x_edit_token: Optional[str] = Header(None, alias="X-Edit-Token"),
    authorization: Optional[str] = Header(None),
) -> Optional[str]:
    """Extract editing token exclusively from HTTP request headers.
    
    SECURITY: Query parameters are strictly disallowed to prevent secret editing
    tokens from being recorded in web server access logs, reverse proxy logs,
    CDN request caches, or browser Referer headers.
    """
    if x_edit_token and x_edit_token.strip():
        return x_edit_token.strip()
    if authorization:
        parts = authorization.strip().split()
        if len(parts) == 2 and parts[0].lower() == "bearer":
            return parts[1].strip()
        return authorization.strip()
    return None


@router.post(
    "",
    response_model=UniverseCreatedResponse,
    status_code=status.HTTP_201_CREATED,
    summary="Create a new birthday universe",
    description="Creates a birthday experience without requiring an account. Returns public URL and secret editing link (encoded as URL fragment) exactly once.",
)
async def create_new_universe(
    universe_in: UniverseCreate,
    db: AsyncSession = Depends(get_db),
):
    universe, raw_token = await create_universe(db, universe_in)

    return UniverseCreatedResponse(
        id=universe.id,
        public_slug=universe.public_slug,
        recipient_name=universe.recipient_name,
        birthday_date=universe.birthday_date,
        recipient_timezone=universe.recipient_timezone,
        personal_message=universe.personal_message,
        sender_name=universe.sender_name,
        theme=universe.theme,
        status=universe.status,
        created_at=universe.created_at,
        updated_at=universe.updated_at,
        edit_token=raw_token,
        public_url=f"/birthday/{universe.public_slug}",
        edit_url=f"/create#edit={raw_token}&slug={universe.public_slug}",
    )


@router.post(
    "/batch",
    response_model=UniverseBatchResponse,
    summary="Batch lookup of published universes",
    description="Fetch public summaries for multiple universe slugs in a single optimized query. Missing or unavailable slugs are reported gracefully.",
)
async def batch_get_universes(
    batch_req: UniverseBatchRequest,
    db: AsyncSession = Depends(get_db),
):
    if not batch_req.slugs:
        return UniverseBatchResponse(universes=[], unavailable_slugs=[])

    found_universes = []
    missing_slugs = []

    for s in batch_req.slugs:
        cached = cache_service.get(f"universe:{s}")
        if cached:
            found_universes.append(cached)
        else:
            missing_slugs.append(s)

    if missing_slugs:
        db_universes = await get_universes_by_slugs(db, missing_slugs)
        found_slug_set = set()
        for u in db_universes:
            resp_item = UniversePublicResponse.model_validate(u)
            cache_service.set(f"universe:{u.public_slug}", resp_item, ttl_seconds=60)
            found_universes.append(resp_item)
            found_slug_set.add(u.public_slug)

        unavailable = [s for s in missing_slugs if s not in found_slug_set]
    else:
        unavailable = []

    return UniverseBatchResponse(
        universes=found_universes,
        unavailable_slugs=unavailable,
    )


@router.get(
    "/{slug}",
    response_model=UniversePublicResponse,
    summary="Get published birthday universe",
    description="Fetch published information for a recipient view. Editing credentials are never exposed.",
)
async def get_public_universe(
    slug: str = Path(..., pattern=r"^[a-z0-9-]+$", min_length=3, max_length=120),
    db: AsyncSession = Depends(get_db),
):
    clean_slug = slug.strip().lower()
    cached = cache_service.get(f"universe:{clean_slug}")
    if cached is not None:
        return cached

    universe = await get_universe_by_slug(db, clean_slug)
    if not universe or universe.status != "published":
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail="Birthday universe not found or unpublished",
        )
    resp = UniversePublicResponse.model_validate(universe)
    cache_service.set(f"universe:{clean_slug}", resp, ttl_seconds=60)
    return resp


@router.put(
    "/{slug}",
    response_model=UniversePublicResponse,
    summary="Update birthday universe",
    description="Modify universe details using the secret editing token presented via X-Edit-Token header.",
)
async def update_existing_universe(
    universe_in: UniverseUpdate,
    slug: str = Path(..., pattern=r"^[a-z0-9-]+$", min_length=3, max_length=120),
    db: AsyncSession = Depends(get_db),
    raw_token: Optional[str] = Depends(extract_token),
):
    universe = await get_universe_by_slug(db, slug)
    if not universe:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail="Birthday universe not found",
        )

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

    updated = await update_universe(db, universe, universe_in)
    cache_service.invalidate_universe(universe.public_slug)
    return updated


@router.delete(
    "/{slug}",
    response_model=UniverseDeleteResponse,
    summary="Delete birthday universe",
    description="Permanently delete a universe and its credentials using the secret editing token.",
)
async def delete_existing_universe(
    slug: str = Path(..., pattern=r"^[a-z0-9-]+$", min_length=3, max_length=120),
    db: AsyncSession = Depends(get_db),
    raw_token: Optional[str] = Depends(extract_token),
):
    universe = await get_universe_by_slug(db, slug)
    if not universe:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail="Birthday universe not found",
        )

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

    deleted_slug = universe.public_slug
    await delete_universe(db, universe)
    cache_service.invalidate_universe(deleted_slug)
    return UniverseDeleteResponse(
        success=True,
        message="Birthday universe and its credentials were deleted permanently.",
        deleted_slug=deleted_slug,
    )


@router.post(
    "/{slug}/regenerate-token",
    response_model=TokenRegenerateResponse,
    summary="Regenerate secret editing token",
    description="Revokes current editing token and issues a new one via URL fragment.",
)
async def regenerate_token_for_universe(
    slug: str = Path(..., pattern=r"^[a-z0-9-]+$", min_length=3, max_length=120),
    db: AsyncSession = Depends(get_db),
    raw_token: Optional[str] = Depends(extract_token),
):
    universe = await get_universe_by_slug(db, slug)
    if not universe:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail="Birthday universe not found",
        )

    if not raw_token:
        raise HTTPException(
            status_code=status.HTTP_401_UNAUTHORIZED,
            detail="Current secret editing token is required. Pass via 'X-Edit-Token' header.",
        )

    new_token = await regenerate_edit_token(db, universe, raw_token)
    if not new_token:
        raise HTTPException(
            status_code=status.HTTP_403_FORBIDDEN,
            detail="Invalid or revoked secret editing token.",
        )

    return TokenRegenerateResponse(
        public_slug=universe.public_slug,
        new_edit_token=new_token,
        edit_url=f"/create#edit={new_token}&slug={universe.public_slug}",
    )


@router.post(
    "/{slug}/media/signature",
    response_model=MediaSignatureResponse,
    summary="Generate signed Cloudinary upload parameters",
    description="Generates signed parameters for direct client upload to Cloudinary. Requires valid creator secret editing token.",
)
async def get_media_upload_signature(
    signature_req: MediaSignatureRequest,
    slug: str = Path(..., pattern=r"^[a-z0-9-]+$", min_length=3, max_length=120),
    db: AsyncSession = Depends(get_db),
    raw_token: Optional[str] = Depends(extract_token),
):
    universe = await get_universe_by_slug(db, slug)
    if not universe:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail="Birthday universe not found",
        )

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

    try:
        sig_data = generate_upload_signature(universe.id, signature_req.mime_type)
        return MediaSignatureResponse(**sig_data)
    except ValueError as e:
        raise HTTPException(
            status_code=status.HTTP_422_UNPROCESSABLE_ENTITY,
            detail=str(e),
        )
    except Exception as e:
        raise HTTPException(
            status_code=status.HTTP_500_INTERNAL_SERVER_ERROR,
            detail=f"Failed to generate upload signature: {str(e)}",
        )


@router.post(
    "/{slug}/media/verify",
    response_model=UniverseMediaResponse,
    status_code=status.HTTP_201_CREATED,
    summary="Verify and register uploaded Cloudinary resource",
    description="Validates that resource was successfully uploaded to the universe Cloudinary folder and creates database record.",
)
async def verify_and_register_media(
    verify_req: MediaVerifyRequest,
    slug: str = Path(..., pattern=r"^[a-z0-9-]+$", min_length=3, max_length=120),
    db: AsyncSession = Depends(get_db),
    raw_token: Optional[str] = Depends(extract_token),
):
    universe = await get_universe_by_slug(db, slug)
    if not universe:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail="Birthday universe not found",
        )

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

    try:
        verified_metadata = validate_and_get_resource(universe.id, verify_req.public_id)
    except PermissionError as e:
        raise HTTPException(
            status_code=status.HTTP_403_FORBIDDEN,
            detail=str(e),
        )
    except ValueError as e:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail=str(e),
        )
    except Exception as e:
        raise HTTPException(
            status_code=status.HTTP_500_INTERNAL_SERVER_ERROR,
            detail=f"Resource verification failed: {str(e)}",
        )

    media = await create_universe_media(
        db=db,
        universe_id=universe.id,
        metadata=verified_metadata,
        caption=verify_req.caption,
        display_order=verify_req.display_order,
    )
    cache_service.invalidate_universe(slug)
    return media


@router.get(
    "/{slug}/media",
    response_model=List[UniverseMediaResponse],
    summary="List public media assets for a universe",
    description="Fetch published media gallery for public recipient view.",
)
async def list_public_universe_media(
    slug: str = Path(..., pattern=r"^[a-z0-9-]+$", min_length=3, max_length=120),
    db: AsyncSession = Depends(get_db),
):
    clean_slug = slug.strip().lower()
    cached = cache_service.get(f"media:{clean_slug}")
    if cached is not None:
        return cached

    universe = await get_universe_by_slug(db, clean_slug)
    if not universe or universe.status != "published":
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail="Birthday universe not found or unpublished",
        )

    media_list = await get_universe_media_list(db, universe.id)
    resp = [UniverseMediaResponse.model_validate(m) for m in media_list]
    cache_service.set(f"media:{clean_slug}", resp, ttl_seconds=60)
    return resp


@router.patch(
    "/{slug}/media/reorder",
    response_model=List[UniverseMediaResponse],
    summary="Batch reorder media items for a universe",
    description="Batch update display orders for all media assets belonging to a universe. Requires valid creator secret editing token.",
)
async def reorder_media(
    reorder_req: MediaReorderRequest,
    slug: str = Path(..., pattern=r"^[a-z0-9-]+$", min_length=3, max_length=120),
    db: AsyncSession = Depends(get_db),
    raw_token: Optional[str] = Depends(extract_token),
):
    universe = await get_universe_by_slug(db, slug)
    if not universe:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail="Birthday universe not found",
        )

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

    updated_media = await reorder_universe_media(
        db=db,
        universe_id=universe.id,
        items=reorder_req.items,
    )
    cache_service.invalidate_universe(slug)
    return updated_media


@router.patch(
    "/{slug}/media/{media_id}",
    response_model=UniverseMediaResponse,
    summary="Update photo caption or display order",
    description="Update metadata for an existing media asset. Requires valid creator secret editing token.",
)
async def update_media_item(
    update_req: MediaUpdateRequest,
    slug: str = Path(..., pattern=r"^[a-z0-9-]+$", min_length=3, max_length=120),
    media_id: uuid.UUID = Path(..., description="Unique media ID"),
    db: AsyncSession = Depends(get_db),
    raw_token: Optional[str] = Depends(extract_token),
):
    universe = await get_universe_by_slug(db, slug)
    if not universe:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail="Birthday universe not found",
        )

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

    media = await get_universe_media_by_id(db, universe.id, media_id, media_type="photo")
    if not media:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail="Photo asset not found in this universe",
        )

    updated = await update_universe_media(
        db=db,
        media=media,
        caption=update_req.caption,
        display_order=update_req.display_order,
    )
    cache_service.invalidate_universe(slug)
    return updated


@router.delete(
    "/{slug}/media/{media_id}",
    summary="Delete media asset",
    description="Permanently delete a media asset from Cloudinary and remove its database record. Requires valid creator secret editing token.",
)
async def delete_media_item(
    slug: str = Path(..., pattern=r"^[a-z0-9-]+$", min_length=3, max_length=120),
    media_id: uuid.UUID = Path(..., description="Unique media ID"),
    db: AsyncSession = Depends(get_db),
    raw_token: Optional[str] = Depends(extract_token),
):
    universe = await get_universe_by_slug(db, slug)
    if not universe:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail="Birthday universe not found",
        )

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

    media = await get_universe_media_by_id(db, universe.id, media_id)
    if not media:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail="Media asset not found in this universe",
        )

    if media.media_type != "photo":
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="Only photo media assets can be deleted via this endpoint. To manage soundtracks, use the audio soundtrack endpoint.",
        )

    await delete_universe_media(db, media)
    cache_service.invalidate_universe(slug)
    return {"status": "deleted", "id": str(media_id)}


async def _resolve_soundtrack_response(
    db: AsyncSession, universe, soundtrack
) -> UniverseAudioResponse:
    """Helper to assemble a clean, public-safe UniverseAudioResponse."""
    if not soundtrack or not soundtrack.is_enabled:
        return UniverseAudioResponse(
            is_configured=soundtrack is not None,
            is_enabled=soundtrack.is_enabled if soundtrack else False,
            audio_source=soundtrack.audio_source if soundtrack else None,
            builtin_track_id=soundtrack.builtin_track_id if soundtrack else None,
            uploaded_media_id=soundtrack.uploaded_media_id if soundtrack else None,
            title=soundtrack.title if soundtrack else None,
            artist=soundtrack.artist if soundtrack else None,
            duration=soundtrack.duration_seconds if soundtrack else None,
            audio_url=None,
            category=None,
        )

    if soundtrack.audio_source == "builtin":
        track = get_builtin_track_by_id(soundtrack.builtin_track_id or "")
        audio_url = track["audio_url"] if track else None
        title = soundtrack.title or (track["title"] if track else "Untitled")
        artist = soundtrack.artist or (track["artist"] if track else "Platform Artist")
        duration = soundtrack.duration_seconds or (track["duration"] if track else None)
        category = track.get("category") if track else None
    elif soundtrack.audio_source == "upload" and soundtrack.uploaded_media_id:
        media = await get_universe_media_by_id(db, universe.id, soundtrack.uploaded_media_id)
        audio_url = media.secure_url if media else None
        title = soundtrack.title or "Personal Soundtrack"
        artist = soundtrack.artist or universe.sender_name or "Personal Upload"
        duration = soundtrack.duration_seconds or (media.duration if media else None)
        category = "personal"
    else:
        audio_url = None
        title = soundtrack.title
        artist = soundtrack.artist
        duration = soundtrack.duration_seconds
        category = None

    return UniverseAudioResponse(
        is_configured=True,
        is_enabled=soundtrack.is_enabled,
        audio_source=soundtrack.audio_source,
        builtin_track_id=soundtrack.builtin_track_id,
        uploaded_media_id=soundtrack.uploaded_media_id,
        title=title,
        artist=artist,
        duration=duration,
        audio_url=audio_url,
        category=category,
    )


@router.get(
    "/{slug}/audio",
    response_model=UniverseAudioResponse,
    summary="Get public soundtrack configuration",
    description="Retrieve the public-safe audio soundtrack configuration for a universe without exposing secrets or credentials.",
)
async def get_universe_audio(
    slug: str = Path(..., pattern=r"^[a-z0-9-]+$", min_length=3, max_length=120),
    db: AsyncSession = Depends(get_db),
):
    clean_slug = slug.strip().lower()
    cached = cache_service.get(f"audio:{clean_slug}")
    if cached is not None:
        return cached

    universe = await get_universe_by_slug(db, clean_slug)
    if not universe:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail="Birthday universe not found",
        )

    soundtrack = await get_universe_soundtrack(db, universe.id)
    response_data = await _resolve_soundtrack_response(db, universe, soundtrack)
    cache_service.set(f"audio:{clean_slug}", response_data)
    return response_data


@router.put(
    "/{slug}/audio",
    response_model=UniverseAudioResponse,
    summary="Update universe soundtrack configuration",
    description="Configure or update the active soundtrack for a universe. Requires valid creator secret editing token.",
)
async def update_universe_soundtrack_config(
    audio_update: AudioConfigurationUpdate,
    slug: str = Path(..., pattern=r"^[a-z0-9-]+$", min_length=3, max_length=120),
    db: AsyncSession = Depends(get_db),
    raw_token: Optional[str] = Depends(extract_token),
):
    universe = await get_universe_by_slug(db, slug)
    if not universe:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail="Birthday universe not found",
        )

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

    clean_source = audio_update.audio_source.strip().lower()
    if clean_source not in ("builtin", "upload"):
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="Invalid audio_source. Must be either 'builtin' or 'upload'.",
        )

    duration_sec = None
    title = audio_update.title
    artist = audio_update.artist

    # If switching to builtin, record any existing uploaded media to clean up after confirmation
    old_media_to_delete = None
    if clean_source == "builtin":
        existing_soundtrack = await get_universe_soundtrack(db, universe.id)
        if (
            existing_soundtrack
            and existing_soundtrack.audio_source == "upload"
            and existing_soundtrack.uploaded_media_id
        ):
            old_media_to_delete = await get_universe_media_by_id(
                db, universe.id, existing_soundtrack.uploaded_media_id
            )

    if clean_source == "builtin":
        if not audio_update.builtin_track_id:
            raise HTTPException(
                status_code=status.HTTP_400_BAD_REQUEST,
                detail="builtin_track_id is required when audio_source is 'builtin'.",
            )
        track = get_builtin_track_by_id(audio_update.builtin_track_id)
        if not track:
            raise HTTPException(
                status_code=status.HTTP_400_BAD_REQUEST,
                detail=f"Track ID '{audio_update.builtin_track_id}' not found in built-in library.",
            )
        title = title or track["title"]
        artist = artist or track["artist"]
        duration_sec = float(track["duration"])
    elif clean_source == "upload":
        if not audio_update.uploaded_media_id:
            raise HTTPException(
                status_code=status.HTTP_400_BAD_REQUEST,
                detail="uploaded_media_id is required when audio_source is 'upload'.",
            )
        media = await get_universe_media_by_id(db, universe.id, audio_update.uploaded_media_id)
        if not media or media.media_type != "audio":
            raise HTTPException(
                status_code=status.HTTP_400_BAD_REQUEST,
                detail="Specified uploaded_media_id not found or is not an audio asset for this universe.",
            )
        duration_sec = media.duration

    soundtrack = await upsert_universe_soundtrack(
        db=db,
        universe_id=universe.id,
        audio_source=clean_source,
        is_enabled=audio_update.is_enabled,
        builtin_track_id=audio_update.builtin_track_id,
        uploaded_media_id=audio_update.uploaded_media_id,
        title=title,
        artist=artist,
        duration_seconds=duration_sec,
    )

    # Clean up old uploaded audio asset ONLY AFTER new soundtrack is confirmed and persisted
    if old_media_to_delete:
        if old_media_to_delete.cloudinary_public_id:
            try:
                delete_cloudinary_audio_resource(old_media_to_delete.cloudinary_public_id)
            except Exception as e:
                logger.warning(
                    f"Failed to delete replaced Cloudinary audio '{old_media_to_delete.cloudinary_public_id}': {e}"
                )
        await db.delete(old_media_to_delete)
        await db.commit()

    cache_service.invalidate_universe(slug)
    return await _resolve_soundtrack_response(db, universe, soundtrack)


@router.post(
    "/{slug}/audio/signature",
    response_model=AudioSignatureResponse,
    summary="Generate signed upload credentials for audio MP3",
    description="Generate a short-lived Cloudinary signed upload signature for direct audio upload. Requires valid creator secret editing token.",
)
async def create_audio_upload_signature(
    signature_req: AudioSignatureRequest,
    slug: str = Path(..., pattern=r"^[a-z0-9-]+$", min_length=3, max_length=120),
    db: AsyncSession = Depends(get_db),
    raw_token: Optional[str] = Depends(extract_token),
):
    universe = await get_universe_by_slug(db, slug)
    if not universe:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail="Birthday universe not found",
        )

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

    try:
        sig_data = generate_audio_upload_signature(
            universe_id=universe.id,
            mime_type=signature_req.mime_type,
        )
    except ValueError as e:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail=str(e),
        )

    return AudioSignatureResponse(**sig_data)


@router.post(
    "/{slug}/audio/verify",
    response_model=UniverseAudioResponse,
    summary="Verify uploaded Cloudinary audio and activate soundtrack",
    description="Server-verify an uploaded Cloudinary MP3 asset, persist its media record, and update the universe soundtrack. Requires valid creator secret editing token.",
)
async def verify_and_save_audio(
    verify_req: AudioVerifyRequest,
    slug: str = Path(..., pattern=r"^[a-z0-9-]+$", min_length=3, max_length=120),
    db: AsyncSession = Depends(get_db),
    raw_token: Optional[str] = Depends(extract_token),
):
    universe = await get_universe_by_slug(db, slug)
    if not universe:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail="Birthday universe not found",
        )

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

    try:
        metadata = validate_and_get_audio_resource(
            universe_id=universe.id,
            public_id=verify_req.public_id,
        )
    except PermissionError as pe:
        raise HTTPException(
            status_code=status.HTTP_403_FORBIDDEN,
            detail=str(pe),
        )
    except ValueError as ve:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail=str(ve),
        )

    # Identify existing uploaded soundtrack to clean up only after new audio succeeds
    existing_soundtrack = await get_universe_soundtrack(db, universe.id)
    old_media_to_delete = None
    if existing_soundtrack and existing_soundtrack.audio_source == "upload" and existing_soundtrack.uploaded_media_id:
        old_media_to_delete = await get_universe_media_by_id(db, universe.id, existing_soundtrack.uploaded_media_id)

    # Persist the newly verified audio in universe_media FIRST
    from app.models.universe import UniverseMedia
    new_media = UniverseMedia(
        universe_id=universe.id,
        media_type="audio",
        storage_path=metadata["secure_url"],
        cloudinary_public_id=metadata["cloudinary_public_id"],
        secure_url=metadata["secure_url"],
        resource_type=metadata.get("resource_type", "video"),
        format=metadata.get("format", "mp3"),
        bytes=metadata.get("bytes"),
        duration=metadata.get("duration"),
    )
    db.add(new_media)
    await db.commit()
    await db.refresh(new_media)

    title = verify_req.title or "Personal MP3"
    artist = verify_req.artist or universe.sender_name or "Personal Upload"

    soundtrack = await upsert_universe_soundtrack(
        db=db,
        universe_id=universe.id,
        audio_source="upload",
        is_enabled=True,
        uploaded_media_id=new_media.id,
        title=title,
        artist=artist,
        duration_seconds=metadata.get("duration"),
    )

    # Clean up replaced audio asset ONLY AFTER new soundtrack is confirmed and persisted
    if old_media_to_delete and old_media_to_delete.id != new_media.id:
        if old_media_to_delete.cloudinary_public_id:
            try:
                delete_cloudinary_audio_resource(old_media_to_delete.cloudinary_public_id)
            except Exception as e:
                logger.warning(
                    f"Failed to delete replaced Cloudinary audio '{old_media_to_delete.cloudinary_public_id}': {e}"
                )
        await db.delete(old_media_to_delete)
        await db.commit()

    cache_service.invalidate_universe(slug)
    return await _resolve_soundtrack_response(db, universe, soundtrack)


@router.delete(
    "/{slug}/audio",
    summary="Remove universe soundtrack",
    description="Remove the soundtrack configuration and safely delete any uploaded audio asset. Requires valid creator secret editing token.",
)
async def delete_universe_audio(
    slug: str = Path(..., pattern=r"^[a-z0-9-]+$", min_length=3, max_length=120),
    db: AsyncSession = Depends(get_db),
    raw_token: Optional[str] = Depends(extract_token),
):
    universe = await get_universe_by_slug(db, slug)
    if not universe:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail="Birthday universe not found",
        )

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

    await delete_universe_soundtrack(db, universe.id)
    cache_service.invalidate_universe(slug)
    return {"status": "deleted", "message": "Audio soundtrack configuration removed"}


