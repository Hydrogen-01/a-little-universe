import uuid
from datetime import datetime
from typing import Optional, List
from pydantic import BaseModel, Field, ConfigDict, field_validator


class VoiceoverSignatureRequest(BaseModel):
    """Payload to request signed upload authorization for personal voiceover."""
    file_size_bytes: int = Field(..., ge=1, le=25 * 1024 * 1024, description="File size up to 25MB")
    mime_type: str = Field(..., description="Audio MIME type, e.g. 'audio/mpeg', 'audio/mp4', 'audio/wav'")

    @field_validator("mime_type")
    @classmethod
    def validate_mime(cls, v: str) -> str:
        clean = v.strip().lower()
        # Accept base audio types
        allowed = {
            "audio/mpeg", "audio/mp3", "audio/mp4", "audio/m4a",
            "audio/x-m4a", "audio/wav", "audio/x-wav", "audio/webm", "audio/ogg"
        }
        base_type = clean.split(";")[0].strip()
        if base_type not in allowed:
            raise ValueError(
                f"Unsupported voiceover format '{v}'. Supported: MP3, M4A, WAV, WebM."
            )
        return base_type


class VoiceoverSignatureResponse(BaseModel):
    """Signed upload credentials for client-side direct Cloudinary upload."""
    upload_url: str
    signature: str
    timestamp: int
    public_id: str
    expected_full_public_id: str
    folder: str
    api_key: str
    cloud_name: str
    resource_type: str


class VoiceoverVerifyRequest(BaseModel):
    """Payload to verify and register uploaded voiceover asset."""
    public_id: str = Field(..., description="Cloudinary public ID returned from upload")
    file_size_bytes: int = Field(..., ge=1, le=25 * 1024 * 1024)
    duration_seconds: Optional[float] = Field(None, ge=0.5, le=900)  # Up to 15 minutes narration


class AINarrationGenerateRequest(BaseModel):
    """Request to generate an AI narration for the personal letter."""
    voice_id: Optional[str] = Field("en-US-Neural2-F", max_length=100)
    provider: Optional[str] = Field("edge-tts", max_length=50)
    force_regenerate: bool = Field(False, description="Bypass cache and synthesize fresh audio")


class VoicePreviewRequest(BaseModel):
    """Request to generate a short expressive preview MP3 for a voice."""
    voice_id: str = Field(..., max_length=100)
    text: Optional[str] = Field(None, max_length=300)


class AIVoiceItem(BaseModel):
    """Curated AI voice option."""
    voice_id: str
    display_name: str
    language_code: str
    gender: str
    description: str
    tone_group: Optional[str] = None
    tone_description: Optional[str] = None
    preview_audio_url: Optional[str] = None


class AIVoiceCatalogResponse(BaseModel):
    """List of curated AI narration voices."""
    voices: List[AIVoiceItem]


class LetterAudioPreferencesUpdate(BaseModel):
    """Update settings and active preference."""
    preferred_source: Optional[str] = Field(None, description="'voiceover', 'ai', or 'none'")
    is_voiceover_enabled: Optional[bool] = None
    is_ai_enabled: Optional[bool] = None

    @field_validator("preferred_source")
    @classmethod
    def validate_source(cls, v: Optional[str]) -> Optional[str]:
        if v is not None:
            clean = v.strip().lower()
            if clean not in ("voiceover", "ai", "none"):
                raise ValueError("preferred_source must be 'voiceover', 'ai', or 'none'.")
            return clean
        return None


class LetterAudioPublicResponse(BaseModel):
    """Public representation of letter narration for the recipient experience."""
    is_configured: bool
    is_enabled: bool
    audio_url: Optional[str] = None
    narration_type: Optional[str] = None  # 'voiceover' | 'ai' | None
    duration_seconds: Optional[float] = None
    voiceover_available: bool = False
    ai_available: bool = False

    model_config = ConfigDict(from_attributes=True)


class VoiceoverDetail(BaseModel):
    url: str
    duration_seconds: Optional[float] = None
    file_size_bytes: Optional[int] = None
    format: Optional[str] = None
    is_enabled: bool = True
    public_id: Optional[str] = None


class AINarrationDetail(BaseModel):
    url: str
    voice_id: str
    voice_provider: str
    duration_seconds: Optional[float] = None
    is_enabled: bool = True
    is_stale: bool = False  # True if letter text has changed since generation


class LetterAudioCreatorResponse(BaseModel):
    """Full detail of letter voiceover and AI narration for Creation Studio."""
    is_configured: bool
    preferred_source: str
    voiceover: Optional[VoiceoverDetail] = None
    ai_narration: Optional[AINarrationDetail] = None

    model_config = ConfigDict(from_attributes=True)
