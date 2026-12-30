import uuid
from datetime import datetime, timezone
from sqlalchemy import (
    Column,
    String,
    Text,
    DateTime,
    Date,
    Integer,
    Float,
    Boolean,
    ForeignKey,
    Index,
)
from sqlalchemy.dialects.postgresql import UUID as PG_UUID
from sqlalchemy.types import TypeDecorator, CHAR
from sqlalchemy.orm import relationship
from sqlalchemy.sql import func
from app.database import Base


# Universal UUID type decorator supporting both SQLite (CHAR(36)) and PostgreSQL (native UUID)
class GUID(TypeDecorator):
    """Platform-independent GUID type.
    Uses PostgreSQL's native UUID type, otherwise uses CHAR(36).
    """
    impl = CHAR
    cache_ok = True

    def load_dialect_impl(self, dialect):
        if dialect.name == "postgresql":
            return dialect.type_descriptor(PG_UUID(as_uuid=True))
        else:
            return dialect.type_descriptor(CHAR(36))

    def process_bind_param(self, value, dialect):
        if value is None:
            return value
        elif dialect.name == "postgresql":
            return str(value)
        else:
            if not isinstance(value, uuid.UUID):
                return str(uuid.UUID(value))
            return str(value)

    def process_result_value(self, value, dialect):
        if value is None:
            return value
        if not isinstance(value, uuid.UUID):
            return uuid.UUID(value)
        return value


class Universe(Base):
    __tablename__ = "universes"

    id = Column(GUID, primary_key=True, default=uuid.uuid4)
    public_slug = Column(String(120), unique=True, nullable=False, index=True)
    recipient_name = Column(String(100), nullable=False)
    birthday_date = Column(Date, nullable=False)
    recipient_timezone = Column(String(64), nullable=False, default="Asia/Kolkata")
    personal_message = Column(Text, nullable=True)
    sender_name = Column(String(100), nullable=True)
    theme = Column(String(50), nullable=False, default="celestial-blush")
    status = Column(String(30), nullable=False, default="published")  # 'published', 'draft', 'archived'
    allow_wishes = Column(Boolean, nullable=False, default=True, server_default="true")
    wish_auto_publish = Column(Boolean, nullable=False, default=False, server_default="false")
    created_at = Column(DateTime(timezone=True), server_default=func.now(), nullable=False)
    updated_at = Column(DateTime(timezone=True), server_default=func.now(), onupdate=func.now(), nullable=False)

    # Relationships
    edit_credentials = relationship(
        "UniverseEditCredential",
        back_populates="universe",
        cascade="all, delete-orphan",
        lazy="selectin",
    )
    media = relationship(
        "UniverseMedia",
        back_populates="universe",
        cascade="all, delete-orphan",
        lazy="selectin",
    )
    soundtrack = relationship(
        "UniverseSoundtrack",
        back_populates="universe",
        uselist=False,
        cascade="all, delete-orphan",
        lazy="selectin",
    )
    wishes = relationship(
        "BirthdayWish",
        back_populates="universe",
        cascade="all, delete-orphan",
        lazy="selectin",
    )
    letter_audio = relationship(
        "UniverseLetterAudio",
        back_populates="universe",
        uselist=False,
        cascade="all, delete-orphan",
        lazy="noload",
        passive_deletes=True,
    )
    scheduled_deliveries = relationship(
        "ScheduledDelivery",
        back_populates="universe",
        cascade="all, delete-orphan",
        lazy="noload",
        passive_deletes=True,
    )

    def __repr__(self):
        return f"<Universe(id={self.id}, slug={self.public_slug}, recipient={self.recipient_name})>"


class UniverseEditCredential(Base):
    __tablename__ = "universe_edit_credentials"

    id = Column(GUID, primary_key=True, default=uuid.uuid4)
    universe_id = Column(GUID, ForeignKey("universes.id", ondelete="CASCADE"), nullable=False, index=True)
    token_hash = Column(String(64), nullable=False, index=True)  # SHA-256 hex string
    created_at = Column(DateTime(timezone=True), server_default=func.now(), nullable=False)
    revoked_at = Column(DateTime(timezone=True), nullable=True)

    universe = relationship("Universe", back_populates="edit_credentials")

    __table_args__ = (
        Index("ix_credentials_universe_active", "universe_id", "revoked_at"),
    )

    def __repr__(self):
        return f"<UniverseEditCredential(id={self.id}, universe_id={self.universe_id}, revoked={self.revoked_at is not None})>"


class UniverseMedia(Base):
    __tablename__ = "universe_media"

    id = Column(GUID, primary_key=True, default=uuid.uuid4)
    universe_id = Column(GUID, ForeignKey("universes.id", ondelete="CASCADE"), nullable=False, index=True)
    media_type = Column(String(30), nullable=False)  # 'photo', 'audio'
    storage_path = Column(String(512), nullable=False)
    caption = Column(String(255), nullable=True)
    display_order = Column(Integer, default=0, nullable=False)
    created_at = Column(DateTime(timezone=True), server_default=func.now(), nullable=False)

    # Cloudinary Structured Metadata (Phase 3.2)
    cloudinary_public_id = Column(String(255), nullable=True, index=True)
    secure_url = Column(String(1024), nullable=True)
    resource_type = Column(String(30), nullable=True)  # 'image', 'video', 'raw'
    format = Column(String(20), nullable=True)          # 'jpg', 'png', 'webp', etc.
    bytes = Column(Integer, nullable=True)
    width = Column(Integer, nullable=True)
    height = Column(Integer, nullable=True)
    duration = Column(Float, nullable=True)  # Duration in seconds (for audio/video assets)

    universe = relationship("Universe", back_populates="media")

    def __repr__(self):
        return f"<UniverseMedia(id={self.id}, universe_id={self.universe_id}, type={self.media_type})>"


class UniverseSoundtrack(Base):
    __tablename__ = "universe_soundtracks"

    id = Column(GUID, primary_key=True, default=uuid.uuid4)
    universe_id = Column(GUID, ForeignKey("universes.id", ondelete="CASCADE"), unique=True, nullable=False, index=True)
    audio_source = Column(String(30), nullable=False, default="builtin")  # 'builtin', 'upload'
    builtin_track_id = Column(String(100), nullable=True)
    uploaded_media_id = Column(GUID, ForeignKey("universe_media.id", ondelete="SET NULL"), nullable=True, index=True)
    title = Column(String(150), nullable=True)
    artist = Column(String(150), nullable=True)
    duration_seconds = Column(Float, nullable=True)
    is_enabled = Column(Boolean, default=True, nullable=False)
    created_at = Column(DateTime(timezone=True), server_default=func.now(), nullable=False)
    updated_at = Column(DateTime(timezone=True), server_default=func.now(), onupdate=func.now(), nullable=False)

    universe = relationship("Universe", back_populates="soundtrack")
    uploaded_media = relationship("UniverseMedia", foreign_keys=[uploaded_media_id], lazy="selectin")

    def __repr__(self):
        return f"<UniverseSoundtrack(id={self.id}, universe_id={self.universe_id}, source={self.audio_source})>"


class UniverseLetterAudio(Base):
    """Personal voiceover narration and AI speech synthesis for the love letter."""
    __tablename__ = "universe_letter_audio"

    id = Column(GUID, primary_key=True, default=uuid.uuid4)
    universe_id = Column(GUID, ForeignKey("universes.id", ondelete="CASCADE"), unique=True, nullable=False, index=True)

    # Personal Creator Voiceover (Direct Cloudinary Upload)
    voiceover_audio_url = Column(String(1024), nullable=True)
    voiceover_public_id = Column(String(255), nullable=True)
    voiceover_duration_seconds = Column(Float, nullable=True)
    voiceover_file_size_bytes = Column(Integer, nullable=True)
    voiceover_format = Column(String(20), nullable=True)
    is_voiceover_enabled = Column(Boolean, default=True, nullable=False)

    # AI-Generated Narration Fallback (Cached Audio Asset)
    ai_narration_url = Column(String(1024), nullable=True)
    ai_narration_public_id = Column(String(255), nullable=True)
    ai_voice_id = Column(String(100), nullable=True)  # e.g., 'en-US-Neural2-F'
    ai_voice_provider = Column(String(50), nullable=True)  # 'google' | 'aws' | 'mock'
    ai_narration_text_hash = Column(String(64), nullable=True)  # SHA-256 hash of personal message + voice
    ai_duration_seconds = Column(Float, nullable=True)
    is_ai_enabled = Column(Boolean, default=True, nullable=False)

    # Active preference: 'voiceover' (personal takes priority), 'ai', or 'none'
    preferred_source = Column(String(30), default="voiceover", nullable=False)

    created_at = Column(DateTime(timezone=True), server_default=func.now(), nullable=False)
    updated_at = Column(DateTime(timezone=True), server_default=func.now(), onupdate=func.now(), nullable=False)

    universe = relationship("Universe", back_populates="letter_audio")

    def __repr__(self):
        return f"<UniverseLetterAudio(id={self.id}, universe_id={self.universe_id}, preferred={self.preferred_source})>"

