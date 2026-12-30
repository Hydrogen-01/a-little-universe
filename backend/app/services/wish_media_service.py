"""Cloudinary Media Management Service for Contributor Birthday Wishes (Phase 5.2).

Provides scoped upload signatures, server-to-server asset verification, and deletion
for photos and voice notes attached to community birthday wishes.

Guarantees 100% media isolation:
- Scoped to: universes/{universe_id}/wishes/{wish_id}/media/
- Strictly rejects cross-universe and cross-wish asset attachment.
- Never shares tables, records, or folder hierarchies with creator media.
"""

from __future__ import annotations

import uuid
import logging
from datetime import datetime, timezone
from typing import Dict, Any, Tuple, Optional, Set

import cloudinary
import cloudinary.api
import cloudinary.uploader
import cloudinary.utils

from app.config import settings

logger = logging.getLogger("uvicorn.error")

ALLOWED_PHOTO_MIMES: Set[str] = {
    "image/jpeg",
    "image/jpg",
    "image/png",
    "image/webp",
}

ALLOWED_PHOTO_FORMATS: Set[str] = {
    "jpg",
    "jpeg",
    "png",
    "webp",
}

ALLOWED_AUDIO_MIMES: Set[str] = {
    "audio/mpeg",
    "audio/mp3",
    "audio/webm",
    "video/webm",      # Browsers often record audio blobs as video/webm
    "audio/mp4",
    "audio/x-m4a",
    "audio/m4a",
    "audio/wav",
    "audio/x-wav",
    "audio/wave",
    "audio/ogg",
    "audio/opus",
    "audio/aac",
}

ALLOWED_AUDIO_FORMATS: Set[str] = {
    "mp3",
    "webm",
    "m4a",
    "mp4",
    "wav",
    "opus",
    "ogg",
    "aac",
}

MAX_PHOTO_SIZE_BYTES: int = 10 * 1024 * 1024  # 10 MB
MAX_AUDIO_SIZE_BYTES: int = 10 * 1024 * 1024  # 10 MB
MAX_AUDIO_DURATION_SECONDS: int = 60           # 60 seconds capped
MAX_PHOTOS_PER_WISH: int = 3
MAX_VOICE_PER_WISH: int = 1


def normalize_mime_type(raw_mime: str) -> str:
    """Normalize MIME type by stripping whitespace and discarding codec/parameter strings.

    Examples:
    - 'audio/webm;codecs=opus' -> 'audio/webm'
    - 'audio/webm; codecs=opus' -> 'audio/webm'
    - 'audio/webm;codecs="opus"' -> 'audio/webm'
    - 'AUDIO/MPEG ' -> 'audio/mpeg'
    """
    if not raw_mime:
        return ""
    cleaned = raw_mime.strip().lower()
    base_mime = cleaned.split(";")[0].strip()
    return base_mime


def configure_cloudinary() -> None:
    """Ensure Cloudinary SDK is initialized with validated backend credentials."""
    settings.validate_cloudinary_configuration()
    cloudinary.config(
        cloud_name=settings.CLOUDINARY_CLOUD_NAME,
        api_key=settings.CLOUDINARY_API_KEY,
        api_secret=settings.CLOUDINARY_API_SECRET,
        secure=True,
    )


def get_wish_media_folder(universe_id: uuid.UUID | str, wish_id: uuid.UUID | str) -> str:
    """Return the scoped folder path for a specific wish."""
    prefix = getattr(settings, "media_folder_prefix", "")
    prefix_str = prefix if isinstance(prefix, str) else ""
    return f"{prefix_str}universes/{str(universe_id)}/wishes/{str(wish_id)}/media"


def generate_wish_media_public_id(
    universe_id: uuid.UUID | str,
    wish_id: uuid.UUID | str,
    media_type: str,
) -> Tuple[str, str, str]:
    """Generate a unique, wish-scoped public ID with timestamp."""
    folder = get_wish_media_folder(universe_id, wish_id)
    timestamp = int(datetime.now(timezone.utc).timestamp())
    asset_name = f"media_{media_type}_{uuid.uuid4().hex[:8]}_{timestamp}"
    full_public_id = f"{folder}/{asset_name}"
    return folder, full_public_id, asset_name


def generate_wish_upload_signature(
    universe_id: uuid.UUID | str,
    wish_id: uuid.UUID | str,
    media_type: str,
    mime_type: str,
    file_size_bytes: int,
) -> Dict[str, Any]:
    """Generate signed upload parameters for direct client upload to Cloudinary.

    Security guarantees:
    - Validates requested MIME type against whitelist for the specified media type.
    - Validates file size against maximum allowable boundaries (10 MB).
    - Enforces dedicated wish folder: universes/{universe_id}/wishes/{wish_id}/media/.
    - Server generates immutable public_id; clients cannot specify arbitrary targets.
    - Specifies correct resource_type ('image' for photos, 'video' for voice notes).
    - Cloudinary API Secret is strictly retained on server and never exposed.
    """
    clean_media_type = media_type.strip().lower()
    clean_mime = normalize_mime_type(mime_type)

    if file_size_bytes <= 0:
        raise ValueError("File size must be greater than 0 bytes.")

    if clean_media_type == "photo":
        if clean_mime not in ALLOWED_PHOTO_MIMES:
            raise ValueError(
                f"Unsupported photo format '{mime_type}'. Permitted formats: {', '.join(sorted(ALLOWED_PHOTO_MIMES))}"
            )
        if file_size_bytes > MAX_PHOTO_SIZE_BYTES:
            raise ValueError(
                f"Photo file size ({file_size_bytes} bytes) exceeds maximum limit of {MAX_PHOTO_SIZE_BYTES // (1024*1024)} MB"
            )
        resource_type = "image"
    elif clean_media_type == "audio":
        if clean_mime not in ALLOWED_AUDIO_MIMES:
            raise ValueError(
                f"Unsupported audio format '{mime_type}'. Permitted formats: {', '.join(sorted(ALLOWED_AUDIO_MIMES))}"
            )
        if file_size_bytes > MAX_AUDIO_SIZE_BYTES:
            raise ValueError(
                f"Audio file size ({file_size_bytes} bytes) exceeds maximum limit of {MAX_AUDIO_SIZE_BYTES // (1024*1024)} MB"
            )
        resource_type = "video"
    else:
        raise ValueError(f"Invalid media_type '{media_type}'. Must be 'photo' or 'audio'.")

    configure_cloudinary()
    folder, full_public_id, asset_name = generate_wish_media_public_id(universe_id, wish_id, clean_media_type)
    timestamp = int(datetime.now(timezone.utc).timestamp())

    params_to_sign = {
        "folder": folder,
        "public_id": asset_name,
        "timestamp": timestamp,
    }

    signature = cloudinary.utils.api_sign_request(
        params_to_sign, settings.CLOUDINARY_API_SECRET
    )

    upload_url = f"https://api.cloudinary.com/v1_1/{settings.CLOUDINARY_CLOUD_NAME}/{resource_type}/upload"

    return {
        "upload_url": upload_url,
        "signature": signature,
        "timestamp": timestamp,
        "public_id": asset_name,
        "expected_full_public_id": full_public_id,
        "folder": folder,
        "api_key": settings.CLOUDINARY_API_KEY,
        "cloud_name": settings.CLOUDINARY_CLOUD_NAME,
        "resource_type": resource_type,
    }


def verify_and_validate_wish_media(
    universe_id: uuid.UUID | str,
    wish_id: uuid.UUID | str,
    public_id: str,
    media_type: str,
    duration_seconds: Optional[int] = None,
) -> Dict[str, Any]:
    """Authoritatively verify an uploaded Cloudinary wish asset and retrieve metadata.

    Security guarantees:
    - Enforces ownership: public_id must strictly belong to universes/{universe_id}/wishes/{wish_id}/media/.
    - Cross-universe and cross-wish access is strictly rejected.
    - Queries Cloudinary Admin API server-to-server to prevent forged client metadata.
    - Validates resource_type ('image' or 'video') and format against whitelists.
    - Enforces duration limits on audio assets (<= 60 seconds).
    """
    clean_public_id = public_id.strip()
    clean_media_type = media_type.strip().lower()
    expected_folder = get_wish_media_folder(universe_id, wish_id)
    expected_prefix = f"{expected_folder}/"

    if clean_public_id.startswith(expected_prefix):
        target_public_id = clean_public_id
    elif "/" not in clean_public_id:
        target_public_id = f"{expected_prefix}{clean_public_id}"
    else:
        raise PermissionError(
            f"Cross-universe or cross-wish access denied: Resource '{clean_public_id}' does not belong to wish '{wish_id}' in universe '{universe_id}'"
        )

    if not target_public_id.startswith(expected_prefix):
        raise PermissionError(
            f"Cross-universe or cross-wish access denied: Resource '{target_public_id}' does not belong to wish '{wish_id}' in universe '{universe_id}'"
        )

    resource_type = "image" if clean_media_type == "photo" else "video"

    configure_cloudinary()
    try:
        resource = cloudinary.api.resource(target_public_id, resource_type=resource_type)
    except Exception as e:
        logger.error(f"Failed to query Cloudinary resource '{target_public_id}': {e}")
        raise ValueError(f"Resource '{target_public_id}' not found or unreachable on Cloudinary") from e

    res_type = resource.get("resource_type", "")
    if res_type != resource_type:
        raise ValueError(f"Invalid resource type '{res_type}'. Expected '{resource_type}'.")

    res_format = (resource.get("format") or "").lower()
    if clean_media_type == "photo":
        if res_format not in ALLOWED_PHOTO_FORMATS:
            raise ValueError(
                f"Invalid photo format '{res_format}'. Permitted formats: {', '.join(sorted(ALLOWED_PHOTO_FORMATS))}"
            )
    else:
        if res_format not in ALLOWED_AUDIO_FORMATS:
            raise ValueError(
                f"Invalid audio format '{res_format}'. Permitted formats: {', '.join(sorted(ALLOWED_AUDIO_FORMATS))}"
            )

    bytes_size = resource.get("bytes") or 0
    if bytes_size <= 0:
        raise ValueError("Uploaded asset is empty (0 bytes).")
    max_bytes = MAX_PHOTO_SIZE_BYTES if clean_media_type == "photo" else MAX_AUDIO_SIZE_BYTES
    if bytes_size > max_bytes:
        raise ValueError(f"Uploaded asset size ({bytes_size} bytes) exceeds maximum limit of {max_bytes} bytes")

    # Authoritative duration from Cloudinary metadata if audio
    actual_duration = None
    if clean_media_type == "audio":
        cloudinary_duration = resource.get("duration")
        if cloudinary_duration is not None:
            raw_float = float(cloudinary_duration)
            if raw_float <= 0:
                raise ValueError("Voice note duration must be at least 1 second.")
            if raw_float > MAX_AUDIO_DURATION_SECONDS:
                raise ValueError(
                    f"Voice note duration ({raw_float:.2f}s) exceeds maximum allowed limit of {MAX_AUDIO_DURATION_SECONDS} seconds"
                )
            actual_duration = max(1, int(round(raw_float)))
        elif duration_seconds is not None:
            if duration_seconds <= 0:
                raise ValueError("Voice note duration must be at least 1 second.")
            if duration_seconds > MAX_AUDIO_DURATION_SECONDS:
                raise ValueError(
                    f"Voice note duration ({duration_seconds}s) exceeds maximum allowed limit of {MAX_AUDIO_DURATION_SECONDS} seconds"
                )
            actual_duration = duration_seconds
        else:
            actual_duration = None

    secure_url = resource.get("secure_url")
    if not secure_url or not secure_url.startswith("https://"):
        raise ValueError("Cloudinary resource did not return a valid HTTPS secure_url")

    return {
        "cloudinary_public_id": resource["public_id"],
        "secure_url": secure_url,
        "media_type": clean_media_type,
        "resource_type": res_type,
        "format": res_format,
        "file_size_bytes": bytes_size,
        "duration_seconds": actual_duration,
        "created_at": resource.get("created_at"),
    }


def delete_wish_media_resource(public_id: str, media_type: str = "photo") -> bool:
    """Delete a single Cloudinary wish asset safely."""
    if not settings.is_cloudinary_configured:
        return False
    resource_type = "image" if media_type.strip().lower() == "photo" else "video"
    try:
        configure_cloudinary()
        res = cloudinary.uploader.destroy(public_id, resource_type=resource_type)
        return res.get("result") in ("ok", "not found")
    except Exception as e:
        logger.warning(f"Error destroying Cloudinary wish resource '{public_id}' (type={resource_type}): {e}")
        return False


def delete_wish_folder(universe_id: uuid.UUID | str, wish_id: uuid.UUID | str) -> bool:
    """Delete all media resources within a wish folder and remove the folder safely."""
    if not settings.is_cloudinary_configured:
        return False
    folder = get_wish_media_folder(universe_id, wish_id)
    prefix = f"{folder}/"
    try:
        configure_cloudinary()
        # Delete image resources
        try:
            cloudinary.api.delete_resources_by_prefix(prefix, resource_type="image")
        except Exception:
            pass
        # Delete video/audio resources
        try:
            cloudinary.api.delete_resources_by_prefix(prefix, resource_type="video")
        except Exception:
            pass
        # Delete folder
        try:
            cloudinary.api.delete_folder(folder)
        except Exception:
            pass
        return True
    except Exception as e:
        logger.warning(f"Error deleting Cloudinary wish folder '{folder}': {e}")
        return False
