import uuid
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
)
from app.schemas.media import (
    MediaSignatureRequest,
    MediaSignatureResponse,
    MediaVerifyRequest,
    UniverseMediaResponse,
    MediaUpdateRequest,
    MediaReorderRequest,
)
from app.crud.universe import (
    create_universe,
    get_universe_by_slug,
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
)
from app.services.cloudinary_service import (
    generate_upload_signature,
    validate_and_get_resource,
)

router = APIRouter(prefix="/universes", tags=["universes"])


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
    universe = await get_universe_by_slug(db, slug)
    if not universe or universe.status != "published":
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail="Birthday universe not found or unpublished",
        )
    return universe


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
    universe = await get_universe_by_slug(db, slug)
    if not universe or universe.status != "published":
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail="Birthday universe not found or unpublished",
        )

    media_list = await get_universe_media_list(db, universe.id)
    return media_list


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

    media = await get_universe_media_by_id(db, universe.id, media_id)
    if not media:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail="Media asset not found in this universe",
        )

    updated = await update_universe_media(
        db=db,
        media=media,
        caption=update_req.caption,
        display_order=update_req.display_order,
    )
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

    await delete_universe_media(db, media)
    return {"status": "deleted", "id": str(media_id)}

