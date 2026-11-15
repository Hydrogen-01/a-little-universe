import re
import uuid
import zoneinfo
from datetime import date, datetime
from typing import Optional, List, Any
from pydantic import BaseModel, Field, ConfigDict, field_validator


# Allowed visual themes
VALID_THEMES = [
    "celestial-blush",
    "lavender-dream",
    "starlight-gold",
    "rose-quartz",
    "midnight-starlight",
]


def _normalize_date_input(v: Any) -> date:
    """Normalize input to a Python calendar date:
    1. date object -> validate and return.
    2. datetime object -> extract .date() (normalizing legacy midnight or timestamp inputs).
    3. String YYYY-MM-DD -> parse as calendar date.
    4. String ISO timestamp -> parse and extract calendar date per explicit backward compatibility rule.
    5. Enforce year boundary [1900, 2200].
    """
    if v is None:
        raise ValueError("Birthday date cannot be null.")
    if isinstance(v, datetime):
        d = v.date()
    elif isinstance(v, date):
        d = v
    elif isinstance(v, str):
        cleaned = v.strip()
        if len(cleaned) == 10 and cleaned.count("-") == 2:
            try:
                d = date.fromisoformat(cleaned)
            except ValueError:
                raise ValueError(f"Invalid date format '{cleaned}'. Expected YYYY-MM-DD.")
        else:
            try:
                dt = datetime.fromisoformat(cleaned.replace("Z", "+00:00"))
                d = dt.date()
            except ValueError:
                raise ValueError(f"Invalid birthday date string '{cleaned}'.")
    else:
        raise ValueError(f"Unsupported birthday date type: {type(v)}")

    if d.year < 1900 or d.year > 2200:
        raise ValueError("Birthday date year must be between 1900 and 2200.")
    return d


def _validate_timezone_identifier(v: str) -> str:
    cleaned = v.strip()
    if not cleaned:
        raise ValueError("Recipient timezone cannot be blank.")
    try:
        zoneinfo.ZoneInfo(cleaned)
    except Exception:
        raise ValueError(f"Invalid IANA timezone identifier: '{cleaned}'.")
    return cleaned


class UniverseBase(BaseModel):
    recipient_name: str = Field(..., min_length=1, max_length=100, description="Name of the birthday person")
    birthday_date: date = Field(..., description="Target birthday calendar date (YYYY-MM-DD)")
    recipient_timezone: str = Field(default="Asia/Kolkata", description="IANA timezone identifier (e.g. Asia/Kolkata)")
    personal_message: Optional[str] = Field(None, max_length=10000, description="Personal love letter or message")
    sender_name: Optional[str] = Field(None, max_length=100, description="Sender's display signature")
    theme: str = Field(default="celestial-blush", description="Visual theme identifier")

    @field_validator("recipient_name")
    @classmethod
    def validate_recipient_name(cls, v: str) -> str:
        cleaned = v.strip()
        if not cleaned:
            raise ValueError("Recipient name cannot be blank or whitespace-only.")
        if re.search(r"[<>]", cleaned):
            raise ValueError("Recipient name cannot contain HTML or script tags.")
        return cleaned

    @field_validator("theme")
    @classmethod
    def validate_theme(cls, v: str) -> str:
        if v not in VALID_THEMES:
            raise ValueError(f"Invalid theme '{v}'. Allowed themes are: {', '.join(VALID_THEMES)}")
        return v

    @field_validator("recipient_timezone")
    @classmethod
    def validate_recipient_tz(cls, v: str) -> str:
        return _validate_timezone_identifier(v)

    @field_validator("birthday_date", mode="before")
    @classmethod
    def validate_birthday_date(cls, v: Any) -> date:
        return _normalize_date_input(v)


class UniverseCreate(UniverseBase):
    pass


class UniverseUpdate(BaseModel):
    recipient_name: Optional[str] = Field(None, min_length=1, max_length=100)
    birthday_date: Optional[date] = None
    recipient_timezone: Optional[str] = None
    personal_message: Optional[str] = Field(None, max_length=10000)
    sender_name: Optional[str] = Field(None, max_length=100)
    theme: Optional[str] = None
    status: Optional[str] = Field(None, pattern="^(published|draft|archived)$")

    @field_validator("recipient_name")
    @classmethod
    def validate_recipient_name(cls, v: Optional[str]) -> Optional[str]:
        if v is not None:
            cleaned = v.strip()
            if not cleaned:
                raise ValueError("Recipient name cannot be blank.")
            if re.search(r"[<>]", cleaned):
                raise ValueError("Recipient name cannot contain HTML or script tags.")
            return cleaned
        return v

    @field_validator("theme")
    @classmethod
    def validate_theme(cls, v: Optional[str]) -> Optional[str]:
        if v is not None and v not in VALID_THEMES:
            raise ValueError(f"Invalid theme '{v}'. Allowed themes are: {', '.join(VALID_THEMES)}")
        return v

    @field_validator("recipient_timezone")
    @classmethod
    def validate_recipient_tz(cls, v: Optional[str]) -> Optional[str]:
        if v is not None:
            return _validate_timezone_identifier(v)
        return v

    @field_validator("birthday_date", mode="before")
    @classmethod
    def validate_birthday_date(cls, v: Any) -> Optional[date]:
        if v is not None:
            return _normalize_date_input(v)
        return v


class UniversePublicResponse(BaseModel):
    """Public recipient view. Strictly excludes any editing credentials or token hashes."""
    model_config = ConfigDict(from_attributes=True, extra="forbid")

    id: uuid.UUID
    public_slug: str
    recipient_name: str
    birthday_date: date
    recipient_timezone: str
    personal_message: Optional[str] = None
    sender_name: Optional[str] = None
    theme: str
    status: str
    created_at: datetime
    updated_at: datetime


class UniverseCreatedResponse(UniversePublicResponse):
    """Returned ONLY ONCE upon creation to the creator."""
    edit_token: str = Field(..., description="Secret 256-bit editing token. Keep safe — this will not be shown again.")
    public_url: str = Field(..., description="Shareable public URL path")
    edit_url: str = Field(..., description="Private creator editing URL path with client-side fragment (#)")
    notice: str = Field(
        default="Store your secret editing link safely. It uses a client-side URL fragment (#) so your token never appears in server logs."
    )


class TokenRegenerateResponse(BaseModel):
    public_slug: str
    new_edit_token: str
    edit_url: str
    message: str = "Previous edit token has been revoked. Save this new fragment link immediately."


class UniverseDeleteResponse(BaseModel):
    success: bool = True
    message: str
    deleted_slug: str


class UniverseBatchRequest(BaseModel):
    slugs: List[str] = Field(..., max_length=50, description="List of public slugs to fetch")

    @field_validator("slugs")
    @classmethod
    def clean_slugs(cls, v: List[str]) -> List[str]:
        cleaned = []
        for s in v:
            cs = s.strip().lower()
            if cs and re.match(r"^[a-z0-9-]+$", cs) and cs not in cleaned:
                cleaned.append(cs)
        return cleaned[:50]


class UniverseBatchResponse(BaseModel):
    universes: List[UniversePublicResponse]
    unavailable_slugs: List[str] = []

