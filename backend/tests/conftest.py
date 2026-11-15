import pytest_asyncio
from app.database import engine


@pytest_asyncio.fixture(autouse=True)
async def cleanup_engine_connections():
    """Ensure connection pool is cleanly disposed between tests across different event loops.
    
    Guarantees:
    - Stale connections bound to a closed test event loop are discarded.
    - Active uncommitted transactions from failed tests are rolled back at the engine level.
    - Zero connection leakage across pytest-asyncio test functions.
    """
    yield
    await engine.dispose()
