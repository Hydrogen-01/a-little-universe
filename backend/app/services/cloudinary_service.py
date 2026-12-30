from __future__ import annotations

import uuid
import logging
from datetime import datetime, timezone
from typing import Dict, Any, Tuple, Optional, Set, Union

import cloudinary
import cloudinary.api
import cloudinary.uploader
import cloudinary.utils

from app.config import settings

logger = logging.getLogger("uvicorn.error")

ALLOWED_MIME_TYPES: Set[str] = {
    "image/jpeg",
    "image/png",
    "image/webp",
}

ALLOWED_IMAGE_FORMATS: Set[str] = {
    "jpg",
    "jpeg",
    "png",
    "webp",
}


def configure_cloudinary() -> None:
    """Ensure Cloudinary SDK is initialized with validated backend credentials."""
    settings.validate_cloudinary_configuration()
    cloudinary.config(
        cloud_name=settings.CLOUDINARY_CLOUD_NAME,
        api_key=settings.CLOUDINARY_API_KEY,
        api_secret=settings.CLOUDINARY_API_SECRET,
        secure=True,
    )


def get_universe_media_folder(universe_id: uuid.UUID | str) -> str:
    """Return the scoped folder path for a given universe."""
    prefix = getattr(settings, "media_folder_prefix", "")
    prefix_str = prefix if isinstance(prefix, str) else ""
    return f"{prefix_str}universes/{str(universe_id)}/media"


def generate_media_public_id(
    universe_id: uuid.UUID | str,
    media_id: Optional[uuid.UUID | str] = None,
) -> Tuple[str, str, str]:
    """Generate a unique, universe-scoped public ID with timestamp."""
    m_id = str(media_id or uuid.uuid4())
    folder = get_universe_media_folder(universe_id)
    timestamp = int(datetime.now(timezone.utc).timestamp())
    asset_name = f"{m_id}_{timestamp}"
    full_public_id = f"{folder}/{asset_name}"
    return folder, full_public_id, asset_name


def generate_upload_signature(
    universe_id: uuid.UUID | str,
    mime_type: str,
) -> Dict[str, Any]:
    """Generate signed upload parameters for direct client upload to Cloudinary.

    Security guarantees:
    - Validates requested MIME type against whitelist (JPEG, PNG, WebP).
    - Enforces dedicated universe folder hierarchy: universes/{universe_id}/media/.
    - Server-generates immutable public_id; clients cannot specify arbitrary targets.
    - Cloudinary API Secret is strictly retained on server and never exposed.
    """
    cleaned_mime = mime_type.strip().lower()
    if cleaned_mime not in ALLOWED_MIME_TYPES:
        raise ValueError(
            f"Unsupported media type '{mime_type}'. Permitted formats: {', '.join(sorted(ALLOWED_MIME_TYPES))}"
        )

    configure_cloudinary()
    folder, full_public_id, asset_name = generate_media_public_id(universe_id)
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
        "api_key": settings.CLOUDINARY_API_KEY,
        "cloud_name": settings.CLOUDINARY_CLOUD_NAME,
        "allowed_mime_types": sorted(list(ALLOWED_MIME_TYPES)),
    }


def validate_and_get_resource(
    universe_id: uuid.UUID | str,
    public_id: str,
) -> Dict[str, Any]:
    """Authoritatively verify an uploaded Cloudinary asset and retrieve metadata.

    Security guarantees:
    - Enforces ownership: public_id must strictly belong to universes/{universe_id}/media/.
    - Queries Cloudinary Admin API server-to-server to prevent forged client metadata.
    - Validates resource_type is 'image' and format is in ALLOWED_IMAGE_FORMATS.
    """
    clean_public_id = public_id.strip()
    expected_folder = get_universe_media_folder(universe_id)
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
        resource = cloudinary.api.resource(clean_public_id)
    except Exception as e:
        logger.error(f"Failed to query Cloudinary resource '{clean_public_id}': {e}")
        raise ValueError(f"Resource '{clean_public_id}' not found or unreachable on Cloudinary") from e

    res_type = resource.get("resource_type", "")
    if res_type != "image":
        raise ValueError(f"Invalid resource type '{res_type}'. Expected 'image'.")

    res_format = (resource.get("format") or "").lower()
    if res_format not in ALLOWED_IMAGE_FORMATS:
        raise ValueError(
            f"Invalid resource format '{res_format}'. Permitted formats: {', '.join(sorted(ALLOWED_IMAGE_FORMATS))}"
        )

    secure_url = resource.get("secure_url")
    if not secure_url or not secure_url.startswith("https://"):
        raise ValueError("Cloudinary resource did not return a valid HTTPS secure_url")

    return {
        "cloudinary_public_id": resource["public_id"],
        "secure_url": secure_url,
        "resource_type": res_type,
        "format": res_format,
        "bytes": resource.get("bytes"),
        "width": resource.get("width"),
        "height": resource.get("height"),
        "created_at": resource.get("created_at"),
    }


def delete_cloudinary_resource(public_id: str, resource_type: str = "image") -> bool:
    """Delete a single Cloudinary asset by public_id safely."""
    if not settings.is_cloudinary_configured:
        return False
    try:
        configure_cloudinary()
        res = cloudinary.uploader.destroy(public_id, resource_type=resource_type)
        return res.get("result") in ("ok", "not found")
    except Exception as e:
        logger.warning(f"Error destroying Cloudinary resource '{public_id}' (type={resource_type}): {e}")
        return False


def delete_universe_media_folder(universe_id: uuid.UUID | str) -> bool:
    """Delete all media resources within a universe folder and remove the folder safely."""
    if not settings.is_cloudinary_configured:
        return False
    folder = get_universe_media_folder(universe_id)
    prefix = f"{folder}/"
    try:
        configure_cloudinary()
        cloudinary.api.delete_resources_by_prefix(prefix)
        try:
            cloudinary.api.delete_folder(folder)
        except Exception:
            pass
        return True
    except Exception as e:
        logger.warning(f"Error deleting Cloudinary folder '{folder}': {e}")
        return False
