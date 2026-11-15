from fastapi import APIRouter
from app.schemas.audio import AudioCatalogResponse, AudioCatalogTrack
from app.services.audio_service import BUILTIN_AUDIO_CATALOG

router = APIRouter(prefix="/audio", tags=["audio"])


@router.get("/library", response_model=AudioCatalogResponse)
async def get_audio_library():
    """Retrieve the curated catalog of royalty-free platform ambient music."""
    tracks = [AudioCatalogTrack(**track) for track in BUILTIN_AUDIO_CATALOG]
    return AudioCatalogResponse(tracks=tracks)
