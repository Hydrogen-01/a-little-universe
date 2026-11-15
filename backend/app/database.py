import logging
from typing import AsyncGenerator, Tuple
from sqlalchemy import text, event
from sqlalchemy.engine import Engine
from sqlalchemy.ext.asyncio import create_async_engine, async_sessionmaker, AsyncSession
from sqlalchemy.orm import declarative_base

from app.config import settings

logger = logging.getLogger("uvicorn.error")

# Configure database engine based on dialect
engine_kwargs = {"echo": False}

if settings.is_production_database:
    # Production PostgreSQL (Supabase) settings
    engine_kwargs.update({
        "pool_pre_ping": True,  # Checks connection validity before using from pool
        "pool_recycle": 300,    # Recycle connections every 5 minutes to prevent drops
        "pool_size": 10,
        "max_overflow": 20,
    })
else:
    # Local SQLite async settings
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
        dialect = "postgresql" if settings.is_production_database else "sqlite"
        return True, dialect
    except Exception as e:
        logger.error(f"Database health check failed: {type(e).__name__}: {e}")
        return False, str(type(e).__name__)


async def init_db() -> None:
    """Initialize database tables with error handling."""
    try:
        async with engine.begin() as conn:
            await conn.run_sync(Base.metadata.create_all)
        dialect = "PostgreSQL" if settings.is_production_database else "SQLite"
        logger.info(f"Database initialized successfully ({dialect})")
    except Exception as e:
        logger.error(f"Failed to initialize database: {type(e).__name__}: {e}")
        raise
