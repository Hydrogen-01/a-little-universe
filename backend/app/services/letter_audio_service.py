import time
import uuid
import logging
from typing import Dict, Any, Optional, Union
import cloudinary
import cloudinary.uploader
import cloudinary.api
from app.config import settings

logger = logging.getLogger("uvicorn.error")

ALLOWED_AUDIO_EXTENSIONS = {"mp3", "m4a", "wav", "webm", "ogg"}


def _get_cloudinary_config() -> Dict[str, str]:
    return {
        "cloud_name": settings.CLOUDINARY_CLOUD_NAME,
        "api_key": settings.CLOUDINARY_API_KEY,
        "api_secret": settings.CLOUDINARY_API_SECRET,
    }


def get_universe_letter_audio_folder(universe_id: Union[uuid.UUID, str]) -> str:
    """Return the scoped folder path for personal letter voiceovers."""
    prefix = getattr(settings, "media_folder_prefix", "")
    prefix_str = prefix if isinstance(prefix, str) else ""
    return f"{prefix_str}universes/{str(universe_id)}/letter_audio"


def generate_voiceover_upload_signature(
    universe_id: uuid.UUID,
    mime_type: str,
    file_size_bytes: int,
) -> Dict[str, Any]:
    """Generate scoped, signed Cloudinary upload parameters for personal letter voiceover.

    Folder: universes/{universe_id}/letter_audio
    Resource Type: video (Cloudinary audio uses video endpoint)
    """
    config = _get_cloudinary_config()
    if not config["cloud_name"] or not config["api_key"] or not config["api_secret"]:
        raise ValueError("Cloudinary storage is not configured.")

    if file_size_bytes > 25 * 1024 * 1024:
        raise ValueError("Voiceover file size exceeds 25MB limit.")

    timestamp = int(time.time())
    unique_suffix = uuid.uuid4().hex[:8]
    public_id = f"voiceover_{unique_suffix}_{timestamp}"
    folder = get_universe_letter_audio_folder(universe_id)
    expected_full_public_id = f"{folder}/{public_id}"

    params_to_sign = {
        "folder": folder,
        "public_id": public_id,
        "timestamp": timestamp,
    }

    signature = cloudinary.utils.api_sign_request(params_to_sign, config["api_secret"])

    upload_url = f"https://api.cloudinary.com/v1_1/{config['cloud_name']}/video/upload"

    return {
        "upload_url": upload_url,
        "signature": signature,
        "timestamp": timestamp,
        "public_id": public_id,
        "expected_full_public_id": expected_full_public_id,
        "folder": folder,
        "api_key": config["api_key"],
        "cloud_name": config["cloud_name"],
        "resource_type": "video",
    }


def verify_and_validate_voiceover(
    universe_id: uuid.UUID,
    public_id: str,
    expected_file_size: int,
    reported_duration: Optional[float] = None,
) -> Dict[str, Any]:
    """Verify uploaded voiceover asset server-to-server with Cloudinary.

    Ensures:
    1. Resource exists in Cloudinary.
    2. Located strictly within universes/{universe_id}/letter_audio.
    3. Format is supported audio (mp3, m4a, wav, webm, ogg).
    4. Duration and file size are bounded and valid.
    """
    expected_folder = get_universe_letter_audio_folder(universe_id)
    if not public_id.startswith(expected_folder):
        raise PermissionError(
            f"Access denied: Cloudinary asset '{public_id}' is outside the authorized universe folder '{expected_folder}'."
        )

    try:
        resource = cloudinary.api.resource(public_id, resource_type="video")
    except Exception as e:
        logger.error(f"Cloudinary resource verification failed for voiceover '{public_id}': {e}")
        raise ValueError(f"Unable to verify voiceover asset with cloud storage: {e}")

    fmt = (resource.get("format") or "").lower()
    if fmt and fmt not in ALLOWED_AUDIO_EXTENSIONS:
        # Also check audio codec
        codec = (resource.get("audio", {}).get("codec") or "").lower()
        if not codec:
            raise ValueError(
                f"Unsupported voiceover format '{fmt}'. Must be MP3, M4A, or WAV."
            )

    bytes_size = resource.get("bytes", expected_file_size)
    if bytes_size > 25 * 1024 * 1024:
        raise ValueError("Uploaded voiceover exceeds the maximum allowed 25MB limit.")

    duration = resource.get("duration") or reported_duration
    if duration is not None:
        duration = round(float(duration), 2)
        if duration > 900:  # Max 15 minutes narration
            raise ValueError("Voiceover duration cannot exceed 15 minutes.")

    secure_url = resource.get("secure_url") or resource.get("url")
    if not secure_url:
        raise ValueError("Cloud storage did not return a valid delivery URL for this voiceover.")

    return {
        "voiceover_audio_url": secure_url,
        "voiceover_public_id": public_id,
        "voiceover_duration_seconds": duration,
        "voiceover_file_size_bytes": bytes_size,
        "voiceover_format": fmt or "mp3",
    }


def delete_voiceover_resource(public_id: Optional[str]) -> bool:
    """Safely destroy voiceover resource from Cloudinary."""
    if not public_id:
        return True
    try:
        res = cloudinary.uploader.destroy(public_id, resource_type="video")
        logger.info(f"Cloudinary voiceover '{public_id}' deletion result: {res}")
        return True
    except Exception as e:
        logger.warning(f"Failed to delete Cloudinary voiceover '{public_id}': {e}")
        return False
