"""Deployment Readiness and Security Regression Tests (Phase 5.6).

Verifies:
1. HTTP security headers (nosniff, DENY, strict-origin, etc.).
2. Health check endpoints (/healthz and /api/v1/health).
3. Root metadata endpoint.
4. Error sanitization (500 errors never leak tracebacks or database internals).
5. Complete Alembic migration upgrade/downgrade chain verification on SQLite.
"""

import tempfile
import sqlite3
import pytest
from httpx import AsyncClient, ASGITransport
from unittest.mock import patch

from app.main import app
from app.config import settings


@pytest.mark.asyncio
async def test_security_headers_enforcement():
    """Verify standard production security headers are set on all responses."""
    transport = ASGITransport(app=app)
    async with AsyncClient(transport=transport, base_url="http://test") as client:
        resp = await client.get("/")
        assert resp.status_code == 200
        headers = resp.headers

        assert headers.get("x-content-type-options") == "nosniff"
        assert headers.get("x-frame-options") == "DENY"
        assert headers.get("x-xss-protection") == "1; mode=block"
        assert headers.get("referrer-policy") == "strict-origin-when-cross-origin"


@pytest.mark.asyncio
async def test_health_endpoints_readiness():
    """Verify both /healthz and /api/v1/health endpoints report readiness and handle degraded states."""
    transport = ASGITransport(app=app)
    async with AsyncClient(transport=transport, base_url="http://test") as client:
        # 1. Healthy state (database connected)
        with patch("app.main.check_database_health", return_value=(True, "postgresql")):
            resp_hz = await client.get("/healthz")
            assert resp_hz.status_code == 200
            data_hz = resp_hz.json()
            assert data_hz["status"] == "healthy"
            assert data_hz["database"] == "connected"

            resp_v1 = await client.get("/api/v1/health")
            assert resp_v1.status_code == 200
            data_v1 = resp_v1.json()
            assert data_v1["status"] == "healthy"
            assert data_v1["database"] == "connected"

        # 2. Degraded state (database disconnected -> 503 Service Unavailable)
        with patch("app.main.check_database_health", return_value=(False, "Connection timeout")):
            resp_down = await client.get("/healthz")
            assert resp_down.status_code == 503
            data_down = resp_down.json()
            assert data_down["status"] == "unhealthy"
            assert data_down["database"] == "disconnected"


@pytest.mark.asyncio
async def test_unhandled_exception_sanitization():
    """Verify unhandled 500 errors return clean, sanitized JSON without leaking tracebacks."""
    transport = ASGITransport(app=app, raise_app_exceptions=False)
    async with AsyncClient(transport=transport, base_url="http://test") as client:
        # Patch check_database_health to raise an unexpected internal exception
        with patch("app.main.check_database_health", side_effect=RuntimeError("Secret internal database connection string error: neon://user:pass@host/db")):
            resp = await client.get("/healthz", headers={"Origin": "http://localhost:5173"})
            assert resp.status_code == 500
            assert resp.headers.get("access-control-allow-origin") == "http://localhost:5173"
            data = resp.json()
            # Verify no secret connection details or tracebacks are leaked
            assert "pass@host" not in resp.text
            assert "RuntimeError" not in resp.text
            assert data.get("detail") == "An internal server error occurred. Please try again later."


def test_full_alembic_migration_chain_on_sqlite():
    """Verify all 7 Alembic revisions upgrade to head and downgrade to base cleanly on an isolated SQLite database."""
    from alembic.config import Config
    from alembic import command

    with tempfile.NamedTemporaryFile(suffix=".db") as tmp:
        db_path = tmp.name
        orig_db_url = settings.DATABASE_URL
        settings.DATABASE_URL = f"sqlite+aiosqlite:///{db_path}"

        try:
            alembic_cfg = Config("alembic.ini")
            alembic_cfg.set_main_option("sqlalchemy.url", f"sqlite+aiosqlite:///{db_path}")

            # 1. Upgrade through all revisions to head (c8f3e2d19b4a)
            command.upgrade(alembic_cfg, "head")

            conn = sqlite3.connect(db_path)
            cur = conn.cursor()
            cur.execute("SELECT name FROM sqlite_master WHERE type='table' ORDER BY name;")
            tables = [row[0] for row in cur.fetchall()]
            conn.close()

            # Confirm all essential tables exist
            assert "universes" in tables
            assert "universe_edit_credentials" in tables
            assert "universe_media" in tables
            assert "universe_soundtracks" in tables
            assert "birthday_wishes" in tables
            assert "wish_media" in tables
            assert "universe_letter_audio" in tables

            # 2. Downgrade all the way to base cleanly
            command.downgrade(alembic_cfg, "base")

            conn = sqlite3.connect(db_path)
            cur = conn.cursor()
            cur.execute("SELECT name FROM sqlite_master WHERE type='table' AND name NOT LIKE 'sqlite_%';")
            remaining_tables = [row[0] for row in cur.fetchall()]
            conn.close()

            # Only alembic_version table remains
            assert set(remaining_tables) <= {"alembic_version"}

        finally:
            settings.DATABASE_URL = orig_db_url
