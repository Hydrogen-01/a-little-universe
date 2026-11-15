import logging
from typing import AsyncGenerator, Tuple
from sqlalchemy import text
from sqlalchemy.ext.asyncio import create_async_engine, async_sessionmaker, AsyncSession
from sqlalchemy.orm import declarative_base

from app.config import settings

logger = logging.getLogger("uvicorn.error")

# Configure database engine kwargs based on target dialect
engine_kwargs = {
    "echo": False,
}

if settings.is_production_database:
    # Neon PostgreSQL connection pooler settings
    # pool_pre_ping detects stale connections from serverless scale-to-zero
    engine_kwargs.update({
        "pool_pre_ping": True,
        "pool_recycle": 300,
        "pool_size": 5,
        "max_overflow": 10,
        "connect_args": {
            "ssl": "require",
            "server_settings": {
                "application_name": "a-little-universe-api",
            },
        },
    })
else:
    # SQLite async local testing settings
    engine_kwargs.update({
        "connect_args": {"check_same_thread": False},
    })

engine = create_async_engine(settings.async_database_url, **engine_kwargs)

AsyncSessionLocal = async_sessionmaker(
    bind=engine,
    class_=AsyncSession,
    expire_on_commit=False,
    autocommit=False,
    autoflush=False,
)

Base = declarative_base()


async def get_db() -> AsyncGenerator[AsyncSession, None]:
    """Dependency providing an isolated async database session."""
    async with AsyncSessionLocal() as session:
        try:
            yield session
        finally:
            await session.close()


async def check_database_health() -> Tuple[bool, str]:
    """Check connectivity to the active database safely."""
    try:
        async with engine.connect() as conn:
            await conn.execute(text("SELECT 1"))
        return True, settings.database_dialect
    except Exception as e:
        logger.error(f"Database health check failed ({settings.database_dialect}): {type(e).__name__}: {e}")
        return False, str(type(e).__name__)


async def init_db() -> None:
    """Initialize database tables for local SQLite development.
    In production environments, Alembic migrations handle schema lifecycle.
    """
    if not settings.is_production_database:
        try:
            async with engine.begin() as conn:
                await conn.run_sync(Base.metadata.create_all)
            logger.info("Local SQLite database verified")
        except Exception as e:
            logger.error(f"Failed to initialize local database: {e}")
            raise
    else:
        # In production, verify connection to Neon PostgreSQL
        db_ok, msg = await check_database_health()
        if not db_ok:
            logger.error(f"Neon PostgreSQL connection check failed on startup: {msg}")
            raise RuntimeError(f"Could not connect to configured PostgreSQL database: {msg}")
        logger.info(f"Connected to Neon PostgreSQL ({settings.get_masked_database_url()})")
