"""
Regression tests for Phase 4.3 Task 1:
- Birthday calendar date (SQL DATE)
- Recipient timezone (IANA identifier)
- Input formats: YYYY-MM-DD, legacy midnight UTC ISO, legacy non-midnight timestamps
- Validation: invalid timezone rejection, year boundaries
- Update behavior: omitting timezone preserves existing timezone
- SQLite Alembic migration upgrade and downgrade idempotence
"""

import os
import secrets
import pytest
import pytest_asyncio
from datetime import date, datetime, timezone, timedelta
from httpx import AsyncClient, ASGITransport
from sqlalchemy import text
from sqlalchemy.ext.asyncio import create_async_engine

from app.main import app
from app.database import init_db
from app.models.universe import Universe
from app.schemas.universe import UniverseCreate, UniverseUpdate, UniversePublicResponse


@pytest_asyncio.fixture(autouse=True)
async def setup_database():
    """Ensure database schema exists before executing tests."""
    await init_db()


@pytest.mark.asyncio
async def test_schema_date_and_timezone_validation():
    """Verify schema normalization and timezone validation rules."""
    # 1. Date string YYYY-MM-DD
    u1 = UniverseCreate(
        recipient_name="Alice",
        birthday_date="2006-11-16",
        recipient_timezone="Asia/Kolkata",
    )
    assert u1.birthday_date == date(2006, 11, 16)
    assert u1.recipient_timezone == "Asia/Kolkata"

    # 2. Legacy midnight UTC ISO timestamp
    u2 = UniverseCreate(
        recipient_name="Bob",
        birthday_date="2006-11-16T00:00:00Z",
        recipient_timezone="America/New_York",
    )
    assert u2.birthday_date == date(2006, 11, 16)
    assert u2.recipient_timezone == "America/New_York"

    # 3. Legacy non-midnight ISO timestamp (compatibility rule)
    u3 = UniverseCreate(
        recipient_name="Charlie",
        birthday_date="2026-11-23T14:32:05.123456+00:00",
        recipient_timezone="Europe/London",
    )
    assert u3.birthday_date == date(2026, 11, 23)
    assert u3.recipient_timezone == "Europe/London"

    # 4. Native Python date object
    u4 = UniverseCreate(
        recipient_name="Diana",
        birthday_date=date(1995, 5, 20),
    )
    assert u4.birthday_date == date(1995, 5, 20)
    assert u4.recipient_timezone == "Asia/Kolkata"  # Default fallback

    # 5. Native Python datetime object
    u5 = UniverseCreate(
        recipient_name="Edward",
        birthday_date=datetime(2000, 1, 1, 12, 0, tzinfo=timezone.utc),
    )
    assert u5.birthday_date == date(2000, 1, 1)

    # 6. Invalid timezone rejection
    with pytest.raises(ValueError, match="Invalid IANA timezone identifier"):
        UniverseCreate(
            recipient_name="Frank",
            birthday_date="2000-01-01",
            recipient_timezone="Mars/Crater",
        )

    # 7. Blank timezone rejection
    with pytest.raises(ValueError, match="Recipient timezone cannot be blank"):
        UniverseCreate(
            recipient_name="Grace",
            birthday_date="2000-01-01",
            recipient_timezone="   ",
        )

    # 8. Out of bounds year rejection
    with pytest.raises(ValueError, match="between 1900 and 2200"):
        UniverseCreate(
            recipient_name="Heidi",
            birthday_date="1850-01-01",
        )


@pytest.mark.asyncio
async def test_api_date_and_timezone_lifecycle():
    """Verify end-to-end API lifecycle with date and timezone fields."""
    transport = ASGITransport(app=app)
    async with AsyncClient(transport=transport, base_url="http://test") as client:
        unique_suffix = secrets.token_hex(4)
        
        # 1. Create with date-only and explicit timezone
        create_payload = {
            "recipient_name": f"Test-TZ-{unique_suffix}",
            "birthday_date": "2006-11-16",
            "recipient_timezone": "Asia/Tokyo",
            "personal_message": "Happy Birthday in Tokyo!",
            "sender_name": "Antigravity",
            "theme": "celestial-blush",
        }
        res = await client.post("/api/v1/universes", json=create_payload)
        assert res.status_code == 201, res.text
        data = res.json()
        slug = data["public_slug"]
        token = data["edit_token"]
        assert data["birthday_date"] == "2006-11-16"
        assert data["recipient_timezone"] == "Asia/Tokyo"

        try:
            # 2. Public view inspection
            res_pub = await client.get(f"/api/v1/universes/{slug}")
            assert res_pub.status_code == 200
            pub_data = res_pub.json()
            assert pub_data["birthday_date"] == "2006-11-16"
            assert pub_data["recipient_timezone"] == "Asia/Tokyo"

            # 3. Update birthday date and personal message WITHOUT touching timezone
            update_payload = {
                "birthday_date": "2006-11-17",
                "personal_message": "Updated birthday message",
            }
            res_upd = await client.put(
                f"/api/v1/universes/{slug}",
                headers={"X-Edit-Token": token},
                json=update_payload,
            )
            assert res_upd.status_code == 200
            upd_data = res_upd.json()
            assert upd_data["birthday_date"] == "2006-11-17"
            assert upd_data["recipient_timezone"] == "Asia/Tokyo"  # Preserved!

            # 4. Explicitly update timezone
            res_tz_upd = await client.put(
                f"/api/v1/universes/{slug}",
                headers={"X-Edit-Token": token},
                json={"recipient_timezone": "America/New_York"},
            )
            assert res_tz_upd.status_code == 200
            assert res_tz_upd.json()["recipient_timezone"] == "America/New_York"

            # 5. Invalid timezone update rejection
            res_invalid = await client.put(
                f"/api/v1/universes/{slug}",
                headers={"X-Edit-Token": token},
                json={"recipient_timezone": "Invalid/Zone_Name"},
            )
            assert res_invalid.status_code == 422

        finally:
            # Clean up
            await client.delete(f"/api/v1/universes/{slug}", headers={"X-Edit-Token": token})


@pytest.mark.asyncio
async def test_legacy_midnight_iso_in_api():
    """Verify that legacy API clients sending midnight ISO strings work seamlessly."""
    transport = ASGITransport(app=app)
    async with AsyncClient(transport=transport, base_url="http://test") as client:
        unique_suffix = secrets.token_hex(4)
        create_payload = {
            "recipient_name": f"Test-Legacy-{unique_suffix}",
            "birthday_date": "2006-11-16T00:00:00Z",
            # recipient_timezone omitted -> should receive default 'Asia/Kolkata'
        }
        res = await client.post("/api/v1/universes", json=create_payload)
        assert res.status_code == 201
        data = res.json()
        slug = data["public_slug"]
        token = data["edit_token"]
        assert data["birthday_date"] == "2006-11-16"
        assert data["recipient_timezone"] == "Asia/Kolkata"

        try:
            # Batch API also returns date and timezone
            res_batch = await client.post("/api/v1/universes/batch", json={"slugs": [slug]})
            assert res_batch.status_code == 200
            batch_item = res_batch.json()["universes"][0]
            assert batch_item["birthday_date"] == "2006-11-16"
            assert batch_item["recipient_timezone"] == "Asia/Kolkata"
        finally:
            await client.delete(f"/api/v1/universes/{slug}", headers={"X-Edit-Token": token})


def test_sqlite_alembic_migration_upgrade_and_downgrade():
    """Verify that Alembic upgrade head and downgrade -1 run cleanly on SQLite."""
    from alembic.config import Config
    from alembic import command
    from app.config import settings
    import tempfile
    import sqlite3

    with tempfile.NamedTemporaryFile(suffix=".db") as tmp:
        db_path = tmp.name
        orig_db_url = settings.DATABASE_URL
        settings.DATABASE_URL = f"sqlite+aiosqlite:///{db_path}"

        try:
            alembic_cfg = Config("alembic.ini")
            alembic_cfg.set_main_option("sqlalchemy.url", f"sqlite+aiosqlite:///{db_path}")

            # 1. Upgrade to previous head (4b1e5a8721c0)
            command.upgrade(alembic_cfg, "4b1e5a8721c0")

            # Insert a sample universe record with datetime string
            conn = sqlite3.connect(db_path)
            cur = conn.cursor()
            cur.execute("""
                INSERT INTO universes (id, public_slug, recipient_name, birthday_date, theme, status)
                VALUES ('11111111-1111-1111-1111-111111111111', 'test-mig-slug', 'Kuheli', '2006-11-16 00:00:00.000000', 'celestial-blush', 'published');
            """)
            conn.commit()
            conn.close()

            # 2. Upgrade to head (e3d8f1a7b9c2)
            command.upgrade(alembic_cfg, "head")

            # Verify column and data
            conn = sqlite3.connect(db_path)
            cur = conn.cursor()
            cur.execute("SELECT birthday_date, recipient_timezone FROM universes WHERE public_slug = 'test-mig-slug';")
            row = cur.fetchone()
            assert row is not None
            assert row[0] == "2006-11-16"
            assert row[1] == "Asia/Kolkata"
            conn.close()

            # 3. Test downgrade back to 4b1e5a8721c0
            command.downgrade(alembic_cfg, "4b1e5a8721c0")

            # Verify downgraded structure
            conn = sqlite3.connect(db_path)
            cur = conn.cursor()
            cur.execute("SELECT birthday_date FROM universes WHERE public_slug = 'test-mig-slug';")
            down_row = cur.fetchone()
            assert down_row is not None
            assert "2006-11-16" in down_row[0]
            # Check that recipient_timezone column is gone
            cur.execute("PRAGMA table_info(universes);")
            col_names = [r[1] for r in cur.fetchall()]
            assert "recipient_timezone" not in col_names
            conn.close()

            # 4. Re-upgrade to head
            command.upgrade(alembic_cfg, "head")
        finally:
            settings.DATABASE_URL = orig_db_url
