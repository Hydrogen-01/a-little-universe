"""SQLAlchemy Models for Community Birthday Wishes.

Defines the relational model for visitor-contributed birthday wishes, supporting
both named and anonymous submissions with strict privacy separation.
"""

import uuid
from sqlalchemy import (
    Column,
    String,
    Text,
    DateTime,
    Boolean,
    Integer,
    ForeignKey,
    Index,
)
from sqlalchemy.orm import relationship
from sqlalchemy.sql import func

from app.database import Base
from app.models.universe import GUID


class BirthdayWish(Base):
    __tablename__ = "birthday_wishes"

    id = Column(GUID, primary_key=True, default=uuid.uuid4)
    universe_id = Column(GUID, ForeignKey("universes.id", ondelete="CASCADE"), nullable=False, index=True)
    
    # Scoped secret token hash for contributor self-management (HMAC-SHA256)
    draft_token_hash = Column(String(64), nullable=True, unique=True, index=True)
    
    # Sanitized wish message (2 to 1000 characters)
    message = Column(Text, nullable=False)
    
    # Contributor name (stored only if is_anonymous is False; strictly NULL when is_anonymous is True)
    display_name = Column(String(100), nullable=True)
    
    # Flag indicating whether this wish is published anonymously under a celestial pseudonym
    is_anonymous = Column(Boolean, nullable=False, default=False)
    
    # Moderation workflow states:
    # 'pending_approval' (default) -> 'published' (visible on wall)
    # 'rejected' (discarded) | 'hidden' (temporarily concealed) | 'deleted' (soft-deleted)
    publication_status = Column(String(30), nullable=False, default="pending_approval", index=True)
    
    # Sequence order on the public wall
    display_order = Column(Integer, nullable=False, default=0)
    
    # Timestamps
    created_at = Column(DateTime(timezone=True), server_default=func.now(), nullable=False)
    updated_at = Column(DateTime(timezone=True), server_default=func.now(), onupdate=func.now(), nullable=False)
    published_at = Column(DateTime(timezone=True), nullable=True)

    # Relationship to parent universe
    universe = relationship("Universe", back_populates="wishes")

    # Relationship to attached media (photos & voice notes)
    media = relationship(
        "WishMedia",
        back_populates="wish",
        cascade="all, delete-orphan",
        order_by="WishMedia.display_order",
        lazy="selectin",
    )

    __table_args__ = (
        # Optimized index for public wall queries (approved and ordered)
        Index("ix_wishes_universe_status_order", "universe_id", "publication_status", "display_order"),
    )

    def __repr__(self):
        return f"<BirthdayWish(id={self.id}, universe_id={self.universe_id}, status={self.publication_status}, anonymous={self.is_anonymous})>"


class WishMedia(Base):
    """Stores structured metadata for photos and voice notes attached to wishes.
    
    Guarantees 100% media isolation:
    - Never shares tables or ownership with creator photo gallery (UniverseMedia).
    - Scoped strictly to birthday_wishes via wish_id foreign key.
    - Cloudinary assets reside in universes/{universe_id}/wishes/{wish_id}/media/.
    """
    __tablename__ = "wish_media"

    id = Column(GUID, primary_key=True, default=uuid.uuid4)
    wish_id = Column(GUID, ForeignKey("birthday_wishes.id", ondelete="CASCADE"), nullable=False, index=True)
    media_type = Column(String(20), nullable=False)  # 'photo' or 'audio'
    url = Column(Text, nullable=False)  # Cloudinary HTTPS secure delivery URL
    public_id = Column(String(255), nullable=False, index=True)  # Cloudinary public_id
    duration_seconds = Column(Integer, nullable=True)  # Audio duration (seconds)
    file_size_bytes = Column(Integer, nullable=False)  # File size in bytes
    display_order = Column(Integer, nullable=False, default=0)
    created_at = Column(DateTime(timezone=True), server_default=func.now(), nullable=False)

    # Relationship back to parent wish
    wish = relationship("BirthdayWish", back_populates="media")

    __table_args__ = (
        Index("ix_wish_media_wish_order", "wish_id", "display_order"),
    )

    def __repr__(self):
        return f"<WishMedia(id={self.id}, wish_id={self.wish_id}, type={self.media_type}, order={self.display_order})>"
