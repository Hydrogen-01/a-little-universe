from __future__ import annotations

import uuid
import logging
from datetime import datetime, timezone
from typing import Dict, Any, Tuple, Optional, Set, List

import cloudinary
import cloudinary.api
import cloudinary.uploader
import cloudinary.utils

from app.config import settings

logger = logging.getLogger("uvicorn.error")

AUDIO_ALLOWED_MIME_TYPES: Set[str] = {
    "audio/mpeg",
    "audio/mp3",
}

AUDIO_ALLOWED_FORMATS: Set[str] = {
    "mp3",
}

AUDIO_MAX_FILE_SIZE_BYTES: int = 15 * 1024 * 1024  # 15 MB
AUDIO_MAX_DURATION_SECONDS: int = 600  # 10 minutes

# Curated catalog of original platform-owned royalty-free ambient music
BUILTIN_AUDIO_CATALOG: List[Dict[str, Any]] = [
    {
        "id": "celestial-blush-waltz",
        "title": "Celestial Blush Waltz",
        "artist": "Sudip Saha",
        "category": "romantic",
        "mood": "Romantic & Gentle",
        "duration": 124,
        "preview_url": "/audio/library/celestial-blush-waltz.m4a",
        "audio_url": "/audio/library/celestial-blush-waltz.m4a",
        "license": "Platform Original — Royalty-Free for A Little Universe experiences",
        "attribution": "Composed by Sudip Saha",
    },
    {
        "id": "lavender-twilight",
        "title": "Lavender Twilight",
        "artist": "Sudip Saha",
        "category": "dreamy",
        "mood": "Dreamy & Ethereal",
        "duration": 132,
        "preview_url": "/audio/library/lavender-twilight.m4a",
        "audio_url": "/audio/library/lavender-twilight.m4a",
        "license": "Platform Original — Royalty-Free for A Little Universe experiences",
        "attribution": "Composed by Sudip Saha",
    },
    {
        "id": "starlight-serenade",
        "title": "Starlight Serenade",
        "artist": "Sudip Saha",
        "category": "peaceful",
        "mood": "Peaceful & Ambient",
        "duration": 115,
        "preview_url": "/audio/library/starlight-serenade.m4a",
        "audio_url": "/audio/library/starlight-serenade.m4a",
        "license": "Platform Original — Royalty-Free for A Little Universe experiences",
        "attribution": "Composed by Sudip Saha",
    },
    {
        "id": "heartbeat-constellation",
        "title": "Heartbeat Constellation",
        "artist": "Sudip Saha",
        "category": "emotional",
        "mood": "Emotional & Heartfelt",
        "duration": 140,
        "preview_url": "/audio/library/heartbeat-constellation.m4a",
        "audio_url": "/audio/library/heartbeat-constellation.m4a",
        "license": "Platform Original — Royalty-Free for A Little Universe experiences",
        "attribution": "Composed by Sudip Saha",
    },
    {
        "id": "midnight-reverie",
        "title": "Midnight Reverie",
        "artist": "Sudip Saha",
        "category": "cinematic",
        "mood": "Cinematic & Deep",
        "duration": 128,
        "preview_url": "/audio/library/midnight-reverie.m4a",
        "audio_url": "/audio/library/midnight-reverie.m4a",
        "license": "Platform Original — Royalty-Free for A Little Universe experiences",
        "attribution": "Composed by Sudip Saha",
    },
    {
        "id": "golden-celebration",
        "title": "Golden Stardust Celebration",
        "artist": "Sudip Saha",
        "category": "celebration",
        "mood": "Joyful Celebration",
        "duration": 108,
        "preview_url": "/audio/library/golden-celebration.m4a",
        "audio_url": "/audio/library/golden-celebration.m4a",
        "license": "Platform Original — Royalty-Free for A Little Universe experiences",
        "attribution": "Composed by Sudip Saha",
    },
]


def configure_cloudinary() -> None:
    """Initialize Cloudinary SDK with validated backend credentials."""
    settings.validate_cloudinary_configuration()
    cloudinary.config(
        cloud_name=settings.CLOUDINARY_CLOUD_NAME,
        api_key=settings.CLOUDINARY_API_KEY,
        api_secret=settings.CLOUDINARY_API_SECRET,
        secure=True,
    )


def get_builtin_track_by_id(track_id: str) -> Optional[Dict[str, Any]]:
    """Lookup a track in the built-in library manifest by ID."""
    clean_id = track_id.strip().lower()
    for track in BUILTIN_AUDIO_CATALOG:
        if track["id"] == clean_id:
            return track
    return None


def get_universe_audio_folder(universe_id: uuid.UUID | str) -> str:
    """Return the scoped audio folder path for a given universe."""
    prefix = getattr(settings, "media_folder_prefix", "")
    prefix_str = prefix if isinstance(prefix, str) else ""
    return f"{prefix_str}universes/{str(universe_id)}/audio"


def generate_audio_public_id(
    universe_id: uuid.UUID | str,
) -> Tuple[str, str, str]:
    """Generate a unique, universe-scoped audio public ID with timestamp."""
    folder = get_universe_audio_folder(universe_id)
    timestamp = int(datetime.now(timezone.utc).timestamp())
    asset_name = f"audio_{uuid.uuid4().hex[:8]}_{timestamp}"
    full_public_id = f"{folder}/{asset_name}"
    return folder, full_public_id, asset_name


def generate_audio_upload_signature(
    universe_id: uuid.UUID | str,
    mime_type: str,
) -> Dict[str, Any]:
    """Generate signed upload parameters for direct client MP3 audio upload to Cloudinary.

    Security guarantees:
    - Validates requested MIME type against MP3 whitelist ('audio/mpeg', 'audio/mp3').
    - Enforces dedicated universe audio folder: universes/{universe_id}/audio/.
    - Server-generates immutable public_id; clients cannot specify arbitrary targets.
    - Specifies resource_type='video' (Cloudinary's audio resource type).
    - Cloudinary API Secret is strictly retained on server and never exposed.
    """
    cleaned_mime = mime_type.strip().lower()
    if cleaned_mime not in AUDIO_ALLOWED_MIME_TYPES:
        raise ValueError(
            f"Unsupported audio type '{mime_type}'. Permitted formats: {', '.join(sorted(AUDIO_ALLOWED_MIME_TYPES))}"
        )

    configure_cloudinary()
    folder, full_public_id, asset_name = generate_audio_public_id(universe_id)
    timestamp = int(datetime.now(timezone.utc).timestamp())

    params_to_sign = {
        "folder": folder,
        "public_id": asset_name,
        "timestamp": timestamp,
    }

    signature = cloudinary.utils.api_sign_request(
        params_to_sign, settings.CLOUDINARY_API_SECRET
    )

    return {
        "signature": signature,
        "timestamp": timestamp,
        "public_id": asset_name,
        "expected_full_public_id": full_public_id,
        "folder": folder,
        "resource_type": "video",
        "api_key": settings.CLOUDINARY_API_KEY,
        "cloud_name": settings.CLOUDINARY_CLOUD_NAME,
        "allowed_mime_types": sorted(list(AUDIO_ALLOWED_MIME_TYPES)),
        "max_file_size_bytes": AUDIO_MAX_FILE_SIZE_BYTES,
        "max_duration_seconds": AUDIO_MAX_DURATION_SECONDS,
    }


def validate_and_get_audio_resource(
    universe_id: uuid.UUID | str,
    public_id: str,
) -> Dict[str, Any]:
    """Authoritatively verify an uploaded Cloudinary audio asset and retrieve metadata.

    Security guarantees:
    - Enforces ownership: public_id must strictly belong to universes/{universe_id}/audio/.
    - Queries Cloudinary Admin API server-to-server with resource_type='video'.
    - Validates resource_type is 'video' and format is in AUDIO_ALLOWED_FORMATS ('mp3').
    - Validates file size (<= 15MB) and duration (<= 10 min / 600s).
    - Returns verified metadata with HTTPS secure URL.
    """
    clean_public_id = public_id.strip()
    expected_folder = get_universe_audio_folder(universe_id)
    expected_prefix = f"{expected_folder}/"

    if clean_public_id.startswith(expected_prefix):
        target_public_id = clean_public_id
    elif "/" not in clean_public_id:
        target_public_id = f"{expected_prefix}{clean_public_id}"
    else:
        raise PermissionError(
            f"Cross-universe access denied: Resource '{clean_public_id}' does not belong to universe '{universe_id}'"
        )

    if not target_public_id.startswith(expected_prefix):
        raise PermissionError(
            f"Cross-universe access denied: Resource '{target_public_id}' does not belong to universe '{universe_id}'"
        )

    configure_cloudinary()
    try:
        resource = cloudinary.api.resource(target_public_id, resource_type="video")
    except Exception as e:
        logger.error(f"Failed to query Cloudinary audio resource '{target_public_id}': {e}")
        raise ValueError(f"Audio resource '{target_public_id}' not found or unreachable on Cloudinary") from e

    res_type = resource.get("resource_type", "")
    if res_type != "video":
        raise ValueError(f"Invalid resource type '{res_type}'. Expected 'video' for audio assets.")

    res_format = (resource.get("format") or "").lower()
    if res_format not in AUDIO_ALLOWED_FORMATS:
        raise ValueError(
            f"Invalid audio format '{res_format}'. Permitted formats: {', '.join(sorted(AUDIO_ALLOWED_FORMATS))}"
        )

    file_bytes = resource.get("bytes") or 0
    if file_bytes > AUDIO_MAX_FILE_SIZE_BYTES:
        raise ValueError(
            f"Audio file size ({file_bytes} bytes) exceeds limit of {AUDIO_MAX_FILE_SIZE_BYTES} bytes (15 MB)"
        )

    duration = resource.get("duration")
    if duration is not None and float(duration) > AUDIO_MAX_DURATION_SECONDS:
        raise ValueError(
            f"Audio duration ({duration}s) exceeds maximum allowed duration of {AUDIO_MAX_DURATION_SECONDS}s"
        )

    secure_url = resource.get("secure_url")
    if not secure_url or not secure_url.startswith("https://"):
        raise ValueError("Cloudinary audio resource did not return a valid HTTPS secure_url")

    return {
        "cloudinary_public_id": resource["public_id"],
        "secure_url": secure_url,
        "resource_type": res_type,
        "format": res_format,
        "bytes": file_bytes,
        "duration": float(duration) if duration is not None else None,
        "created_at": resource.get("created_at"),
    }


def delete_cloudinary_audio_resource(public_id: str) -> bool:
    """Delete a single Cloudinary audio asset by public_id safely using resource_type='video'."""
    if not settings.is_cloudinary_configured:
        return False
    try:
        configure_cloudinary()
        res = cloudinary.uploader.destroy(public_id, resource_type="video")
        return res.get("result") in ("ok", "not found")
    except Exception as e:
        logger.warning(f"Error destroying Cloudinary audio resource '{public_id}': {e}")
        return False


def delete_universe_audio_folder(universe_id: uuid.UUID | str) -> bool:
    """Delete all audio resources within a universe audio folder and remove the folder safely."""
    if not settings.is_cloudinary_configured:
        return False
    folder = get_universe_audio_folder(universe_id)
    prefix = f"{folder}/"
    try:
        configure_cloudinary()
        cloudinary.api.delete_resources_by_prefix(prefix, resource_type="video")
        try:
            cloudinary.api.delete_folder(folder)
        except Exception:
            pass
        return True
    except Exception as e:
        logger.warning(f"Error deleting Cloudinary audio folder '{folder}': {e}")
        return False
