from __future__ import annotations

import uuid
from datetime import datetime
from typing import Optional, List
from pydantic import BaseModel, Field, ConfigDict, field_validator


class MediaSignatureRequest(BaseModel):
    mime_type: str = Field(
        ...,
        description="MIME format of the media file. Restricted to: image/jpeg, image/png, image/webp.",
        examples=["image/jpeg"],
    )

    @field_validator("mime_type")
    @classmethod
    def validate_mime(cls, v: str) -> str:
        cleaned = v.strip().lower()
        allowed = {"image/jpeg", "image/png", "image/webp"}
        if cleaned not in allowed:
            raise ValueError(
                f"Unsupported media MIME type '{v}'. Permitted types are: {', '.join(sorted(allowed))}"
            )
        return cleaned


class MediaSignatureResponse(BaseModel):
    signature: str = Field(..., description="HMAC-SHA1 signature generated with Cloudinary API secret")
    timestamp: int = Field(..., description="Unix timestamp for Cloudinary request validation")
    public_id: str = Field(..., description="Scoped asset public ID to pass in Cloudinary upload call")
    expected_full_public_id: str = Field(..., description="Fully qualified Cloudinary public ID after upload")
    folder: str = Field(..., description="Target Cloudinary folder scoped to this universe")
    api_key: str = Field(..., description="Public Cloudinary API key for upload dispatch")
    cloud_name: str = Field(..., description="Target Cloudinary cloud name")
    allowed_mime_types: List[str] = Field(..., description="List of approved MIME types for upload")


class MediaVerifyRequest(BaseModel):
    public_id: str = Field(..., description="Cloudinary public_id returned after client upload")
    caption: Optional[str] = Field(None, max_length=255, description="Optional caption for the photo")
    display_order: int = Field(default=0, ge=0, description="Display sorting order index")

    @field_validator("public_id")
    @classmethod
    def validate_public_id(cls, v: str) -> str:
        cleaned = v.strip()
        if not cleaned or len(cleaned) < 5:
            raise ValueError("Invalid public_id.")
        return cleaned


class UniverseMediaResponse(BaseModel):
    model_config = ConfigDict(from_attributes=True, extra="ignore")

    id: uuid.UUID
    universe_id: uuid.UUID
    media_type: str
    storage_path: str
    caption: Optional[str] = None
    display_order: int = 0
    cloudinary_public_id: Optional[str] = None
    secure_url: Optional[str] = None
    resource_type: Optional[str] = None
    format: Optional[str] = None
    bytes: Optional[int] = None
    width: Optional[int] = None
    height: Optional[int] = None
    created_at: datetime


class MediaUpdateRequest(BaseModel):
    caption: Optional[str] = Field(None, max_length=255, description="Updated caption for the photo")
    display_order: Optional[int] = Field(None, ge=0, description="Updated display order index")


class MediaReorderItem(BaseModel):
    id: uuid.UUID = Field(..., description="Unique media identifier")
    display_order: int = Field(..., ge=0, description="Target display order index")


class MediaReorderRequest(BaseModel):
    items: List[MediaReorderItem] = Field(..., description="Ordered list of media identifiers with display indexes")

