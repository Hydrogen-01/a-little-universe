"""Pydantic schemas for creator-scheduled automated birthday email deliveries."""

from __future__ import annotations

import re
import uuid
from datetime import datetime
from typing import List, Optional

from pydantic import BaseModel, ConfigDict, Field, field_validator

_EMAIL_RE = re.compile(r"^[^@\s]+@[^@\s]+\.[^@\s]+$")
_TIME_RE = re.compile(r"^([01]\d|2[0-3]):([0-5]\d)$")


class ScheduledDeliveryCreateRequest(BaseModel):
    """Creator request to schedule an automated birthday email."""

    destination: str = Field(..., min_length=5, max_length=320, description="Recipient email address")
    recipient_label: Optional[str] = Field(None, max_length=100)
    custom_message: Optional[str] = Field(None, max_length=1500)
    send_time_local: str = Field("00:00", description="Local HH:MM time in recipient timezone")
    consent_confirmed: bool = Field(
        ...,
        description="Creator confirms permission to email this address",
    )

    @field_validator("destination")
    @classmethod
    def validate_email(cls, v: str) -> str:
        clean = v.strip().lower()
        if not _EMAIL_RE.match(clean):
            raise ValueError("Please enter a valid email address.")
        return clean

    @field_validator("send_time_local")
    @classmethod
    def validate_time(cls, v: str) -> str:
        clean = v.strip()
        if not _TIME_RE.match(clean):
            raise ValueError("send_time_local must be in 24-hour HH:MM format (e.g. 00:00 or 09:30).")
        return clean

    @field_validator("consent_confirmed")
    @classmethod
    def validate_consent(cls, v: bool) -> bool:
        if not v:
            raise ValueError("Please confirm you have permission to send a birthday email to this address.")
        return v


class ScheduledDeliveryResponse(BaseModel):
    """Creator-safe representation with strictly masked destination email."""

    id: uuid.UUID
    channel: str
    masked_destination: str
    recipient_label: Optional[str] = None
    custom_message: Optional[str] = None
    send_time_local: str
    send_at_utc: datetime
    status: str
    attempt_count: int
    provider: Optional[str] = None
    last_error: Optional[str] = None
    sent_at: Optional[datetime] = None
    created_at: datetime

    model_config = ConfigDict(from_attributes=True)


class ScheduledDeliveryListResponse(BaseModel):
    """List of scheduled email deliveries plus non-secret provider readiness status."""

    items: List[ScheduledDeliveryResponse]
    active_provider: str  # 'resend' | 'brevo' | 'smtp' | 'mock'
    is_live_provider: bool
    recipient_timezone: str
    birthday_date: str
    max_active_deliveries: int = 3


class DeliveryTestSendResponse(BaseModel):
    status: str
    provider: str
    masked_destination: str
    message_id: str


class DeliveryCronRunResponse(BaseModel):
    processed: int
    sent: int
    failed: int
    skipped: int
    provider: str
