import json
import os
from pathlib import Path
from urllib.parse import urlparse, parse_qsl, urlencode, urlunparse
from typing import List, Optional, Union
from pydantic_settings import BaseSettings, SettingsConfigDict
from pydantic import Field, field_validator

# Resolve backend directory and locate backend/.env
BACKEND_DIR = Path(__file__).resolve().parent.parent
DEFAULT_ENV_FILE = BACKEND_DIR / ".env"


def _normalize_async_url(raw: str) -> str:
    """Normalize a database URL for async execution with asyncpg or aiosqlite."""
    url = raw.strip()
    if url.startswith("postgres://"):
        url = url.replace("postgres://", "postgresql+asyncpg://", 1)
    elif url.startswith("postgresql://") and not url.startswith("postgresql+asyncpg://"):
        url = url.replace("postgresql://", "postgresql+asyncpg://", 1)
    elif url.startswith("sqlite://") and not url.startswith("sqlite+aiosqlite://"):
        url = url.replace("sqlite://", "sqlite+aiosqlite://", 1)

    # Sanitize query parameters for asyncpg driver (e.g. Neon connection strings)
    if "postgresql+asyncpg://" in url:
        parsed = urlparse(url)
        qs = dict(parse_qsl(parsed.query))
        # asyncpg does not accept sslmode or channel_binding as connection kwargs
        has_sslmode = "sslmode" in qs
        if has_sslmode:
            qs.pop("sslmode", None)
            qs["ssl"] = "require"
        qs.pop("channel_binding", None)

        # Default to requiring SSL if connecting to remote host (e.g. Neon)
        if parsed.hostname not in ("localhost", "127.0.0.1", "test") and "ssl" not in qs:
            qs["ssl"] = "require"

        new_query = urlencode(qs)
        url = urlunparse((parsed.scheme, parsed.netloc, parsed.path, parsed.params, new_query, parsed.fragment))

    return url


class Settings(BaseSettings):
    model_config = SettingsConfigDict(
        env_file=(str(DEFAULT_ENV_FILE), ".env"),
        env_file_encoding="utf-8",
        extra="ignore",
    )

    PROJECT_NAME: str = "A Little Universe API"
    VERSION: str = "1.0.0"
    API_V1_STR: str = "/api/v1"
    ENVIRONMENT: str = Field(
        default="development",
        validation_alias="ENVIRONMENT",
    )
    CLOUDINARY_FOLDER_PREFIX: str = Field(
        default="",
        validation_alias="CLOUDINARY_FOLDER_PREFIX",
    )

    # Database URLs:
    # Read from backend/.env (Neon PostgreSQL) or fallback to local SQLite async
    DATABASE_URL: str = Field(
        default="sqlite+aiosqlite:///./universes.db",
        validation_alias="DATABASE_URL",
    )
    SUPABASE_DB_URL: Optional[str] = Field(
        default=None,
        validation_alias="SUPABASE_DB_URL",
    )

    # Allowed CORS Origins (accepts JSON array, comma-separated string, or single URL)
    CORS_ORIGINS: Union[str, List[str]] = Field(
        default=["http://localhost:5173", "http://127.0.0.1:5173"],
        validation_alias="CORS_ORIGINS",
    )

    # Cloudinary Media Configuration
    CLOUDINARY_CLOUD_NAME: Optional[str] = Field(
        default=None,
        validation_alias="CLOUDINARY_CLOUD_NAME",
    )
    CLOUDINARY_API_KEY: Optional[str] = Field(
        default=None,
        validation_alias="CLOUDINARY_API_KEY",
    )
    CLOUDINARY_API_SECRET: Optional[str] = Field(
        default=None,
        validation_alias="CLOUDINARY_API_SECRET",
    )

    # Automated Birthday Email Delivery (Free-tier friendly: Resend / Brevo / SMTP / mock)
    PUBLIC_FRONTEND_URL: str = Field(
        default="http://localhost:5173",
        validation_alias="PUBLIC_FRONTEND_URL",
    )
    CRON_SECRET: Optional[str] = Field(
        default=None,
        validation_alias="CRON_SECRET",
    )
    EMAIL_FROM: Optional[str] = Field(
        default=None,
        validation_alias="EMAIL_FROM",
    )
    EMAIL_FROM_NAME: str = Field(
        default="A Little Universe",
        validation_alias="EMAIL_FROM_NAME",
    )
    RESEND_API_KEY: Optional[str] = Field(
        default=None,
        validation_alias="RESEND_API_KEY",
    )
    BREVO_API_KEY: Optional[str] = Field(
        default=None,
        validation_alias="BREVO_API_KEY",
    )
    SMTP_HOST: Optional[str] = Field(
        default=None,
        validation_alias="SMTP_HOST",
    )
    SMTP_PORT: int = Field(
        default=587,
        validation_alias="SMTP_PORT",
    )
    SMTP_USER: Optional[str] = Field(
        default=None,
        validation_alias="SMTP_USER",
    )
    SMTP_PASSWORD: Optional[str] = Field(
        default=None,
        validation_alias="SMTP_PASSWORD",
    )

    @field_validator("CORS_ORIGINS", mode="before")
    @classmethod
    def assemble_cors_origins(cls, v):
        if isinstance(v, str):
            raw = v.strip()
            if not raw:
                return ["http://localhost:5173", "http://127.0.0.1:5173"]
            if raw.startswith("["):
                return json.loads(raw)
            return [i.strip().rstrip("/") for i in raw.split(",") if i.strip()]
        return v

    @field_validator("CORS_ORIGINS", mode="after")
    @classmethod
    def normalize_cors_origins_list(cls, v):
        if isinstance(v, list):
            return [str(i).strip().rstrip("/") for i in v if str(i).strip()]
        return v

    @property
    def raw_database_url(self) -> str:
        """Get the active raw database URL, preferring SUPABASE_DB_URL if defined."""
        return self.SUPABASE_DB_URL or self.DATABASE_URL

    @property
    def async_database_url(self) -> str:
        """Ensure the active database URL uses an appropriate async driver."""
        return _normalize_async_url(self.raw_database_url)

    @property
    def is_production_database(self) -> bool:
        """Determine whether the configured database is PostgreSQL (e.g. Neon / Supabase)."""
        url = self.raw_database_url.lower()
        return "postgresql" in url or "postgres" in url

    @property
    def database_dialect(self) -> str:
        """Return the dialect name of the active database."""
        return "postgresql" if self.is_production_database else "sqlite"

    @property
    def media_folder_prefix(self) -> str:
        """Return the root media prefix for folder names (e.g. 'staging/' or '')."""
        if self.CLOUDINARY_FOLDER_PREFIX:
            clean = self.CLOUDINARY_FOLDER_PREFIX.strip("/")
            return f"{clean}/" if clean else ""
        if self.ENVIRONMENT.lower() == "staging":
            return "staging/"
        return ""

    def get_masked_database_url(self) -> str:
        """Return a safe representation of the database URL for logging without credentials."""
        try:
            parsed = urlparse(self.raw_database_url)
            if parsed.password:
                netloc = f"{parsed.username or ''}:***@{parsed.hostname or ''}"
                if parsed.port:
                    netloc += f":{parsed.port}"
                return urlunparse((parsed.scheme, netloc, parsed.path, "", "", ""))
            return self.raw_database_url
        except Exception:
            return "[masked]"

    @property
    def is_cloudinary_configured(self) -> bool:
        """Check whether all required Cloudinary credentials are provided and non-empty."""
        return bool(
            self.CLOUDINARY_CLOUD_NAME
            and self.CLOUDINARY_CLOUD_NAME.strip()
            and self.CLOUDINARY_API_KEY
            and self.CLOUDINARY_API_KEY.strip()
            and self.CLOUDINARY_API_SECRET
            and self.CLOUDINARY_API_SECRET.strip()
        )

    def validate_cloudinary_configuration(self) -> None:
        """Verify that Cloudinary credentials are fully configured, raising a safe exception if not."""
        missing = []
        if not self.CLOUDINARY_CLOUD_NAME or not self.CLOUDINARY_CLOUD_NAME.strip():
            missing.append("CLOUDINARY_CLOUD_NAME")
        if not self.CLOUDINARY_API_KEY or not self.CLOUDINARY_API_KEY.strip():
            missing.append("CLOUDINARY_API_KEY")
        if not self.CLOUDINARY_API_SECRET or not self.CLOUDINARY_API_SECRET.strip():
            missing.append("CLOUDINARY_API_SECRET")

        if missing:
            raise ValueError(f"Cloudinary media configuration incomplete. Missing: {', '.join(missing)}")

    def get_masked_cloudinary_config(self) -> dict:
        """Return a sanitized dictionary for diagnostics with zero secret exposure."""
        api_key_masked = None
        if self.CLOUDINARY_API_KEY and len(self.CLOUDINARY_API_KEY) >= 4:
            api_key_masked = f"{self.CLOUDINARY_API_KEY[:4]}***"
        elif self.CLOUDINARY_API_KEY:
            api_key_masked = "***"

        return {
            "cloud_name": self.CLOUDINARY_CLOUD_NAME,
            "api_key": api_key_masked,
            "configured": self.is_cloudinary_configured,
        }


settings = Settings()
