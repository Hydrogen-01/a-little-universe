import pytest_asyncio
from app.database import engine


@pytest_asyncio.fixture(autouse=True)
async def cleanup_engine_connections():
    """Ensure connection pool is cleanly disposed between tests across different event loops."""
    yield
    await engine.dispose()
