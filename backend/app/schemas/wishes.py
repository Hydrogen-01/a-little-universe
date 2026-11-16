"""Pydantic V2 Schemas for Community Birthday Wishes.

Enforces strict separation between public, contributor-scoped, and creator-moderated
data views, guaranteeing zero PII or private token leakage.
"""

import uuid
from datetime import datetime
from typing import List, Optional
from pydantic import BaseModel, Field, ConfigDict, field_validator


# Celestial pseudonyms for anonymous contributions
ANONYMOUS_CELESTIAL_NAMES = [
    "A Kind Soul",
    "A Star Gazer",
    "A Dear Friend",
    "A Cosmic Well-Wisher",
    "A Guiding Star",
    "A Gentle Comet",
]


def resolve_public_display_name(raw_name: Optional[str], is_anonymous: bool, wish_id: Optional[uuid.UUID] = None) -> str:
    """Resolve public display name, assigning a deterministic celestial pseudonym when anonymous."""
    if is_anonymous or not raw_name:
        if wish_id:
            # Deterministic pseudonym based on wish UUID so it remains consistent
            index = wish_id.int % len(ANONYMOUS_CELESTIAL_NAMES)
            return ANONYMOUS_CELESTIAL_NAMES[index]
        return "A Kind Soul"
    return raw_name


# ---------------------------------------------------------------------------
# Contributor Submission & Self-Management Schemas
# ---------------------------------------------------------------------------

class WishCreateRequest(BaseModel):
    """Payload for submitting a new birthday wish."""
    message: str = Field(
        ...,
        min_length=2,
        max_length=1000,
        description="Birthday wish message text (2 to 1000 characters)",
        examples=["Happy Birthday Kuheli! Thank you for always bringing so much joy and light into our lives."]
    )
    is_anonymous: bool = Field(
        False,
        description="Whether to publish this wish anonymously under a romantic celestial pseudonym"
    )
    display_name: Optional[str] = Field(
        None,
        max_length=100,
        description="Contributor display name (ignored if is_anonymous is True)",
        examples=["Rohan Sharma (College)"]
    )

    @field_validator("display_name")
    @classmethod
    def validate_name(cls, v: Optional[str], info) -> Optional[str]:
        # If is_anonymous is True, discard display_name
        is_anon = info.data.get("is_anonymous", False)
        if is_anon:
            return None
        if v:
            cleaned = v.strip()
            return cleaned if cleaned else None
        return None

    @field_validator("message")
    @classmethod
    def validate_message(cls, v: str) -> str:
        cleaned = v.strip()
        if len(cleaned) < 2:
            raise ValueError("Wish message must contain at least 2 non-whitespace characters.")
        if len(cleaned) > 1000:
            raise ValueError("Wish message cannot exceed 1000 characters.")
        return cleaned


class WishCreateResponse(BaseModel):
    """Response returned to contributor immediately upon submission.
    
    Contains the scoped draft_token allowing the contributor to edit or withdraw
    their wish prior to creator publication.
    """
    wish_id: uuid.UUID
    draft_token: str = Field(..., description="Scoped secret token for contributor self-management")
    publication_status: str
    message: str
    display_name: Optional[str]
    is_anonymous: bool
    created_at: datetime

    model_config = ConfigDict(from_attributes=True)


class WishDraftUpdateRequest(BaseModel):
    """Payload for updating an unapproved wish draft."""
    message: Optional[str] = Field(None, min_length=2, max_length=1000)
    display_name: Optional[str] = Field(None, max_length=100)
    is_anonymous: Optional[bool] = None

    @field_validator("message")
    @classmethod
    def validate_opt_message(cls, v: Optional[str]) -> Optional[str]:
        if v is not None:
            cleaned = v.strip()
            if len(cleaned) < 2:
                raise ValueError("Wish message must contain at least 2 non-whitespace characters.")
            if len(cleaned) > 1000:
                raise ValueError("Wish message cannot exceed 1000 characters.")
            return cleaned
        return None


# ---------------------------------------------------------------------------
# Public Wall View Schemas (Strict Zero-PII / Zero-Leakage)
# ---------------------------------------------------------------------------

class WishPublicResponse(BaseModel):
    """Publicly safe representation of an approved and published birthday wish."""
    id: uuid.UUID
    message: str
    display_name: str
    is_anonymous: bool
    created_at: datetime

    model_config = ConfigDict(from_attributes=True)


class WishPublicListResponse(BaseModel):
    """Paginated list of approved published wishes returned for the public wall."""
    items: List[WishPublicResponse]
    total_count: int
    allow_wishes: bool = Field(True, description="Whether this universe currently accepts new wish submissions")


# ---------------------------------------------------------------------------
# Creator Moderation & Administration Schemas (Authenticated via X-Edit-Token)
# ---------------------------------------------------------------------------

class WishModerationResponse(BaseModel):
    """Detailed wish representation for the Creation Studio Moderation Hub."""
    id: uuid.UUID
    universe_id: uuid.UUID
    message: str
    display_name: Optional[str]
    is_anonymous: bool
    publication_status: str
    display_order: int
    created_at: datetime
    updated_at: datetime
    published_at: Optional[datetime]

    model_config = ConfigDict(from_attributes=True)


class WishModerationListResponse(BaseModel):
    """List of wishes with moderation queue statistics for the creator."""
    items: List[WishModerationResponse]
    total_count: int
    pending_count: int
    published_count: int
    rejected_count: int
    hidden_count: int
    allow_wishes: bool


class WishStatusUpdateRequest(BaseModel):
    """Creator request to update wish moderation status."""
    publication_status: str = Field(
        ...,
        description="Target status: 'published', 'rejected', 'hidden', 'pending_approval'"
    )

    @field_validator("publication_status")
    @classmethod
    def validate_status(cls, v: str) -> str:
        valid_statuses = {"published", "rejected", "hidden", "pending_approval"}
        clean = v.strip().lower()
        if clean not in valid_statuses:
            raise ValueError(f"Invalid status '{v}'. Allowed values: {', '.join(sorted(valid_statuses))}")
        return clean


class WishToggleSubmissionsRequest(BaseModel):
    """Creator request to enable or disable wish submissions."""
    allow_wishes: bool


class WishModerationStatsResponse(BaseModel):
    """Summary metrics for the Creation Studio moderation indicator."""
    total_wishes: int
    pending_approval: int
    published: int
    rejected: int
    hidden: int
    allow_wishes: bool
