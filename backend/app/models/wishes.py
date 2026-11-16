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

    __table_args__ = (
        # Optimized index for public wall queries (approved and ordered)
        Index("ix_wishes_universe_status_order", "universe_id", "publication_status", "display_order"),
    )

    def __repr__(self):
        return f"<BirthdayWish(id={self.id}, universe_id={self.universe_id}, status={self.publication_status}, anonymous={self.is_anonymous})>"
