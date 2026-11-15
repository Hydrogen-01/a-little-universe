import json
from typing import List, Optional
from pydantic_settings import BaseSettings, SettingsConfigDict
from pydantic import Field, field_validator


class Settings(BaseSettings):
    model_config = SettingsConfigDict(
        env_file=".env",
        env_file_encoding="utf-8",
        extra="ignore",
    )

    PROJECT_NAME: str = "A Little Universe API"
    VERSION: str = "1.0.0"
    API_V1_STR: str = "/api/v1"

    # Database URLs:
    # 1. DATABASE_URL / SUPABASE_DB_URL for production (Supabase PostgreSQL)
    # 2. Defaults to local SQLite async for offline testing and local iteration
    DATABASE_URL: str = Field(
        default="sqlite+aiosqlite:///./universes.db",
        validation_alias="DATABASE_URL",
    )
    SUPABASE_DB_URL: Optional[str] = Field(
        default=None,
        validation_alias="SUPABASE_DB_URL",
    )

    # Allowed CORS Origins (can be configured via CORS_ORIGINS env var)
    CORS_ORIGINS: List[str] = [
        "http://localhost:5173",
        "http://127.0.0.1:5173",
    ]

    @field_validator("CORS_ORIGINS", mode="before")
    @classmethod
    def assemble_cors_origins(cls, v):
        if isinstance(v, str) and not v.startswith("["):
            return [i.strip() for i in v.split(",") if i.strip()]
        elif isinstance(v, str) and v.startswith("["):
            return json.loads(v)
        return v

    @property
    def raw_database_url(self) -> str:
        """Get the active database URL, preferring SUPABASE_DB_URL if defined."""
        return self.SUPABASE_DB_URL or self.DATABASE_URL

    @property
    def async_database_url(self) -> str:
        """Ensure the active database URL uses an appropriate async driver."""
        url = self.raw_database_url
        if url.startswith("postgres://"):
            url = url.replace("postgres://", "postgresql+asyncpg://", 1)
        elif url.startswith("postgresql://") and not url.startswith("postgresql+asyncpg://"):
            url = url.replace("postgresql://", "postgresql+asyncpg://", 1)
        elif url.startswith("sqlite://") and not url.startswith("sqlite+aiosqlite://"):
            url = url.replace("sqlite://", "sqlite+aiosqlite://", 1)
        return url

    @property
    def is_production_database(self) -> bool:
        """Determine whether the configured database is PostgreSQL/Supabase."""
        url = self.async_database_url.lower()
        return "postgresql" in url or "postgres" in url


settings = Settings()
