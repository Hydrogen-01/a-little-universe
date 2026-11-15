from typing import Optional
from fastapi import APIRouter, Depends, HTTPException, Header, Query, status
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
from app.crud.universe import (
    create_universe,
    get_universe_by_slug,
    update_universe,
    delete_universe,
    verify_edit_token,
    regenerate_edit_token,
)

router = APIRouter(prefix="/universes", tags=["universes"])


def extract_token(
    x_edit_token: Optional[str] = Header(None, alias="X-Edit-Token"),
    authorization: Optional[str] = Header(None),
    token: Optional[str] = Query(None, alias="token"),
) -> Optional[str]:
    """Extract editing token from headers (preferred) or query parameter."""
    if x_edit_token and x_edit_token.strip():
        return x_edit_token.strip()
    if authorization:
        parts = authorization.strip().split()
        if len(parts) == 2 and parts[0].lower() == "bearer":
            return parts[1].strip()
        return authorization.strip()
    if token and token.strip():
        return token.strip()
    return None


@router.post(
    "",
    response_model=UniverseCreatedResponse,
    status_code=status.HTTP_201_CREATED,
    summary="Create a new birthday universe",
    description="Creates a birthday experience without requiring an account. Returns public URL and secret editing token exactly once.",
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
        edit_url=f"/create?edit={raw_token}&slug={universe.public_slug}",
    )


@router.get(
    "/{slug}",
    response_model=UniversePublicResponse,
    summary="Get published birthday universe",
    description="Fetch published information for a recipient view. Editing credentials are never exposed.",
)
async def get_public_universe(
    slug: str,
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
    description="Modify universe details using the secret editing token.",
)
async def update_existing_universe(
    slug: str,
    universe_in: UniverseUpdate,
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
    description="Permanently delete a universe using the secret editing token.",
)
async def delete_existing_universe(
    slug: str,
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
    description="Revokes current editing token and issues a new one.",
)
async def regenerate_token_for_universe(
    slug: str,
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
            detail="Current secret editing token is required.",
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
        edit_url=f"/create?edit={new_token}&slug={universe.public_slug}",
    )
