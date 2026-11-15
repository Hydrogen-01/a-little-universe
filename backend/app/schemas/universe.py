import uuid
from datetime import datetime
from typing import Optional
from pydantic import BaseModel, Field, ConfigDict


# Allowed visual themes
VALID_THEMES = [
    "celestial-blush",
    "lavender-dream",
    "starlight-gold",
    "rose-quartz",
]


class UniverseBase(BaseModel):
    recipient_name: str = Field(..., min_length=1, max_length=100, description="Name of the birthday person")
    birthday_date: datetime = Field(..., description="Target birthday date and time (ISO format)")
    personal_message: Optional[str] = Field(None, max_length=10000, description="Personal love letter or message")
    sender_name: Optional[str] = Field(None, max_length=100, description="Sender's display signature")
    theme: str = Field(default="celestial-blush", description="Visual theme identifier")


class UniverseCreate(UniverseBase):
    pass


class UniverseUpdate(BaseModel):
    recipient_name: Optional[str] = Field(None, min_length=1, max_length=100)
    birthday_date: Optional[datetime] = None
    personal_message: Optional[str] = Field(None, max_length=10000)
    sender_name: Optional[str] = Field(None, max_length=100)
    theme: Optional[str] = None
    status: Optional[str] = Field(None, pattern="^(published|draft|archived)$")


class UniversePublicResponse(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    id: uuid.UUID
    public_slug: str
    recipient_name: str
    birthday_date: datetime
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
    edit_url: str = Field(..., description="Private creator editing URL path")
    notice: str = Field(
        default="Store your secret editing link safely. It provides full editing permissions to this universe without an account."
    )


class TokenRegenerateResponse(BaseModel):
    public_slug: str
    new_edit_token: str
    edit_url: str
    message: str = "Previous edit token has been revoked. Save this new token immediately."


class UniverseDeleteResponse(BaseModel):
    success: bool = True
    message: str
    deleted_slug: str
