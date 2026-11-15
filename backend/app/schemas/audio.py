import uuid
from typing import Optional, List
from pydantic import BaseModel, ConfigDict, Field


class AudioCatalogTrack(BaseModel):
    id: str
    title: str
    artist: str
    category: str
    mood: str
    duration: int
    preview_url: str
    audio_url: str
    license: str
    attribution: str

    model_config = ConfigDict(from_attributes=True)


class AudioCatalogResponse(BaseModel):
    tracks: List[AudioCatalogTrack]


class UniverseAudioResponse(BaseModel):
    is_configured: bool
    is_enabled: bool
    audio_source: Optional[str] = None  # 'builtin', 'upload'
    builtin_track_id: Optional[str] = None
    uploaded_media_id: Optional[uuid.UUID] = None
    title: Optional[str] = None
    artist: Optional[str] = None
    duration: Optional[float] = None
    audio_url: Optional[str] = None
    category: Optional[str] = None

    model_config = ConfigDict(from_attributes=True)


class AudioSignatureRequest(BaseModel):
    mime_type: str = Field(default="audio/mpeg", description="MIME type of the audio file to upload (e.g. audio/mpeg)")


class AudioSignatureResponse(BaseModel):
    signature: str
    timestamp: int
    public_id: str
    expected_full_public_id: str
    folder: str
    resource_type: str = "video"
    api_key: str
    cloud_name: str
    allowed_mime_types: List[str]
    max_file_size_bytes: int
    max_duration_seconds: int


class AudioVerifyRequest(BaseModel):
    public_id: str = Field(..., description="Cloudinary public ID of the uploaded audio file")
    title: Optional[str] = Field(None, max_length=150, description="Optional custom track title")
    artist: Optional[str] = Field(None, max_length=150, description="Optional custom artist / dedication")


class AudioConfigurationUpdate(BaseModel):
    audio_source: str = Field(..., description="Source of soundtrack: 'builtin' or 'upload'")
    builtin_track_id: Optional[str] = Field(None, max_length=100, description="Track ID from built-in music catalog")
    uploaded_media_id: Optional[uuid.UUID] = Field(None, description="UUID of previously verified uploaded audio in universe_media")
    is_enabled: bool = Field(default=True, description="Whether soundtrack is enabled for this universe")
    title: Optional[str] = Field(None, max_length=150, description="Custom track title")
    artist: Optional[str] = Field(None, max_length=150, description="Custom artist / dedication")
