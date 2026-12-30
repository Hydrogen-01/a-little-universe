"""SQLAlchemy model for creator-scheduled automated birthday email deliveries."""

import uuid
from sqlalchemy import (
    Column,
    String,
    Text,
    DateTime,
    Integer,
    ForeignKey,
    Index,
)
from sqlalchemy.orm import relationship
from sqlalchemy.sql import func

from app.database import Base
from app.models.universe import GUID


class ScheduledDelivery(Base):
    """Stores private, creator-scheduled birthday delivery jobs.

    Strictly isolated from public universe responses and community wishes.
    Raw destination addresses are NEVER exposed via public endpoints and are
    always masked in creator list responses.
    """

    __tablename__ = "scheduled_deliveries"

    id = Column(GUID, primary_key=True, default=uuid.uuid4)
    universe_id = Column(
        GUID,
        ForeignKey("universes.id", ondelete="CASCADE"),
        nullable=False,
        index=True,
    )

    # Delivery channel (email live now; schema extensible for future channels)
    channel = Column(String(20), nullable=False, default="email")
    # Private destination (validated email address)
    destination = Column(String(320), nullable=False)
    recipient_label = Column(String(100), nullable=True)
    custom_message = Column(Text, nullable=True)

    # Local target time-of-day ("HH:MM") in universe.recipient_timezone
    send_time_local = Column(String(5), nullable=False, default="00:00")
    # Exact UTC instant computed from birthday_date + recipient_timezone + send_time_local
    send_at_utc = Column(DateTime(timezone=True), nullable=False, index=True)

    # Delivery lifecycle: 'pending' -> 'sending' -> 'sent' | 'failed' | 'cancelled'
    status = Column(String(20), nullable=False, default="pending", index=True)
    attempt_count = Column(Integer, nullable=False, default=0)
    provider = Column(String(30), nullable=True)  # 'resend' | 'brevo' | 'smtp' | 'mock'
    provider_message_id = Column(String(255), nullable=True)
    last_error = Column(String(500), nullable=True)
    sent_at = Column(DateTime(timezone=True), nullable=True)

    idempotency_key = Column(String(160), nullable=False, unique=True, index=True)

    created_at = Column(DateTime(timezone=True), server_default=func.now(), nullable=False)
    updated_at = Column(
        DateTime(timezone=True),
        server_default=func.now(),
        onupdate=func.now(),
        nullable=False,
    )

    universe = relationship("Universe", back_populates="scheduled_deliveries")

    __table_args__ = (
        Index("ix_scheduled_deliveries_due", "status", "send_at_utc"),
    )

    def __repr__(self) -> str:
        return (
            f"<ScheduledDelivery(id={self.id}, universe_id={self.universe_id}, "
            f"channel={self.channel}, status={self.status}, send_at_utc={self.send_at_utc})>"
        )
