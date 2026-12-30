"""Isolated SQLite tests for automated birthday email scheduling & cron runner."""

import os
import secrets
import tempfile
from datetime import date, datetime, timedelta, timezone
from unittest.mock import AsyncMock, patch

import pytest
import pytest_asyncio
from httpx import ASGITransport, AsyncClient
from sqlalchemy import update
from sqlalchemy.ext.asyncio import AsyncSession, async_sessionmaker, create_async_engine

from app.config import settings
from app.database import Base, get_db
from app.main import app
from app.models.delivery import ScheduledDelivery
from app.services.email_service import (
    compute_next_birthday_send_utc,
    mask_email,
)


@pytest_asyncio.fixture
async def isolated_env():
    fd, db_path = tempfile.mkstemp(suffix=".db")
    os.close(fd)
    engine = create_async_engine(f"sqlite+aiosqlite:///{db_path}", connect_args={"check_same_thread": False})
    SessionLocal = async_sessionmaker(bind=engine, class_=AsyncSession, expire_on_commit=False)

    async def override_get_db():
        async with SessionLocal() as session:
            yield session

    async with engine.begin() as conn:
        await conn.run_sync(Base.metadata.create_all)

    prev = app.dependency_overrides.get(get_db)
    app.dependency_overrides[get_db] = override_get_db
    try:
        transport = ASGITransport(app=app)
        async with AsyncClient(transport=transport, base_url="http://test") as client:
            yield client, SessionLocal
    finally:
        if prev is None:
            app.dependency_overrides.pop(get_db, None)
        else:
            app.dependency_overrides[get_db] = prev
        await engine.dispose()
        if os.path.exists(db_path):
            os.remove(db_path)


def test_mask_email_hides_local_part():
    assert mask_email("kuheli.das@gmail.com") == "k***s@gmail.com"
    assert mask_email("ab@example.com") == "a*@example.com"
    assert mask_email("a@example.com") == "*@example.com"


def test_compute_next_birthday_send_utc_timezone_and_leap_year():
    # Jan 1 00:00 IST == Dec 31 18:30 UTC
    now = datetime(2026, 12, 30, 5, 0, 0, tzinfo=timezone.utc)
    send_utc = compute_next_birthday_send_utc(date(2000, 1, 1), "Asia/Kolkata", "00:00", now_utc=now)
    assert send_utc == datetime(2026, 12, 31, 18, 30, 0, tzinfo=timezone.utc)

    # Feb 29 in non-leap year 2027 celebrates on Mar 1
    leap_utc = compute_next_birthday_send_utc(date(2004, 2, 29), "UTC", "00:00", now_utc=now)
    assert leap_utc == datetime(2027, 3, 1, 0, 0, 0, tzinfo=timezone.utc)


@pytest.mark.asyncio
async def test_scheduled_delivery_lifecycle_security_and_cron(isolated_env):
    client, SessionLocal = isolated_env
    unique = secrets.token_hex(4)
    birthday = (datetime.now(timezone.utc) + timedelta(days=5)).date().isoformat()

    u_resp = await client.post(
        "/api/v1/universes",
        json={
            "recipient_name": f"MailStar-{unique}",
            "birthday_date": birthday,
            "personal_message": "Surprise!",
            "sender_name": "Creator",
            "theme": "celestial-blush",
        },
    )
    assert u_resp.status_code == 201
    slug = u_resp.json()["public_slug"]
    token = u_resp.json()["edit_token"]

    # 1. Auth enforced
    assert (await client.get(f"/api/v1/universes/{slug}/creator/deliveries")).status_code == 401
    assert (
        await client.get(
            f"/api/v1/universes/{slug}/creator/deliveries",
            headers={"X-Edit-Token": "bad-token"},
        )
    ).status_code == 403

    # 2. Consent required
    no_consent = await client.post(
        f"/api/v1/universes/{slug}/creator/deliveries",
        headers={"X-Edit-Token": token},
        json={"destination": "friend@example.com", "send_time_local": "00:00", "consent_confirmed": False},
    )
    assert no_consent.status_code in (400, 422)

    # 3. Create delivery -> raw email masked in response
    created = await client.post(
        f"/api/v1/universes/{slug}/creator/deliveries",
        headers={"X-Edit-Token": token},
        json={
            "destination": "kuheli.test@example.com",
            "send_time_local": "00:00",
            "custom_message": "Open at midnight!",
            "consent_confirmed": True,
        },
    )
    assert created.status_code == 201
    d_data = created.json()
    assert d_data["masked_destination"] == "k***t@example.com"
    assert "kuheli.test@example.com" not in created.text
    delivery_id = d_data["id"]

    # 4. Public universe response strictly excludes delivery email
    pub = await client.get(f"/api/v1/universes/{slug}")
    assert pub.status_code == 200
    assert "kuheli.test@example.com" not in pub.text
    assert "scheduled_deliveries" not in pub.text

    # 5. Test-send works cleanly in mock mode
    with patch("app.services.email_service.get_active_email_provider", return_value="mock"):
        test_res = await client.post(
            f"/api/v1/universes/{slug}/creator/deliveries/{delivery_id}/test-send",
            headers={"X-Edit-Token": token},
        )
    assert test_res.status_code == 200
    assert test_res.json()["provider"] == "mock"
    assert test_res.json()["masked_destination"] == "k***t@example.com"

    # 6. Cron endpoint enforces X-Cron-Secret
    orig_secret = settings.CRON_SECRET
    settings.CRON_SECRET = "test-cron-secret-123"
    try:
        assert (await client.post("/api/v1/internal/deliveries/run")).status_code == 401
        assert (
            await client.post(
                "/api/v1/internal/deliveries/run",
                headers={"X-Cron-Secret": "wrong"},
            )
        ).status_code == 401

        # Move send_at_utc into the past so cron claims and sends it
        async with SessionLocal() as session:
            await session.execute(
                update(ScheduledDelivery).values(
                    send_at_utc=datetime.now(timezone.utc) - timedelta(minutes=2)
                )
            )
            await session.commit()

        with patch(
            "app.api.v1.deliveries.send_birthday_email",
            new=AsyncMock(return_value=("resend", "re_mock_123")),
        ) as mock_send:
            cron_res = await client.post(
                "/api/v1/internal/deliveries/run",
                headers={"X-Cron-Secret": "test-cron-secret-123"},
            )
        assert cron_res.status_code == 200
        assert cron_res.json()["processed"] == 1
        assert cron_res.json()["sent"] == 1
        assert mock_send.call_count == 1

        # Second cron run sends ZERO duplicates!
        cron_res_2 = await client.post(
            "/api/v1/internal/deliveries/run",
            headers={"X-Cron-Secret": "test-cron-secret-123"},
        )
        assert cron_res_2.status_code == 200
        assert cron_res_2.json()["processed"] == 0

        # List reflects status='sent' and provider='resend'
        listing = await client.get(
            f"/api/v1/universes/{slug}/creator/deliveries",
            headers={"X-Edit-Token": token},
        )
        assert listing.status_code == 200
        assert listing.json()["items"][0]["status"] == "sent"
        assert listing.json()["items"][0]["provider"] == "resend"
    finally:
        settings.CRON_SECRET = orig_secret
