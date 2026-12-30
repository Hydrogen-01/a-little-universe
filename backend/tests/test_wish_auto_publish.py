"""Isolated SQLite tests for per-universe wish_auto_publish toggle."""

import os
import secrets
import tempfile
from datetime import datetime, timedelta, timezone

import pytest
import pytest_asyncio
from httpx import ASGITransport, AsyncClient
from sqlalchemy.ext.asyncio import AsyncSession, async_sessionmaker, create_async_engine

from app.database import Base, get_db
from app.main import app


@pytest_asyncio.fixture
async def isolated_client():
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
            yield client
    finally:
        if prev is None:
            app.dependency_overrides.pop(get_db, None)
        else:
            app.dependency_overrides[get_db] = prev
        await engine.dispose()
        if os.path.exists(db_path):
            os.remove(db_path)


@pytest.mark.asyncio
async def test_wish_auto_publish_toggle_and_anonymous_no_login_flow(isolated_client: AsyncClient):
    unique = secrets.token_hex(4)
    birthday = (datetime.now(timezone.utc) + timedelta(days=10)).date().isoformat()

    create_resp = await isolated_client.post(
        "/api/v1/universes",
        json={
            "recipient_name": f"Star-{unique}",
            "birthday_date": birthday,
            "personal_message": "Happy Birthday!",
            "sender_name": "Creator",
            "theme": "celestial-blush",
        },
    )
    assert create_resp.status_code == 201
    slug = create_resp.json()["public_slug"]
    edit_token = create_resp.json()["edit_token"]

    # 1. Default mode is moderation-first (wish_auto_publish=False)
    pub_init = await isolated_client.get(f"/api/v1/universes/{slug}/wishes")
    assert pub_init.status_code == 200
    assert pub_init.json()["wish_auto_publish"] is False
    assert pub_init.json()["items"] == []

    # 2. Wish submitted without login stays pending_approval while auto-publish is off
    w_pending = await isolated_client.post(
        f"/api/v1/universes/{slug}/wishes",
        json={"message": "Happy Birthday pending!", "display_name": "Maya", "is_anonymous": False},
    )
    assert w_pending.status_code == 201
    assert w_pending.json()["publication_status"] == "pending_approval"

    # 3. Auto-publish endpoint rejects unauthenticated & wrong-token requests
    assert (
        await isolated_client.patch(
            f"/api/v1/universes/{slug}/creator/wishes/auto-publish",
            json={"wish_auto_publish": True},
        )
    ).status_code == 401
    assert (
        await isolated_client.patch(
            f"/api/v1/universes/{slug}/creator/wishes/auto-publish",
            headers={"X-Edit-Token": "wrong-token"},
            json={"wish_auto_publish": True},
        )
    ).status_code == 403

    # 4. Creator enables auto-publish
    enable_resp = await isolated_client.patch(
        f"/api/v1/universes/{slug}/creator/wishes/auto-publish",
        headers={"X-Edit-Token": edit_token},
        json={"wish_auto_publish": True},
    )
    assert enable_resp.status_code == 200
    assert enable_resp.json()["wish_auto_publish"] is True

    # 5. Visitors (zero login) can now submit BOTH named AND anonymous wishes that publish immediately!
    w_named = await isolated_client.post(
        f"/api/v1/universes/{slug}/wishes",
        json={"message": "Wishing you endless joy!", "display_name": "Kabir", "is_anonymous": False},
    )
    assert w_named.status_code == 201
    assert w_named.json()["publication_status"] == "published"

    w_anon = await isolated_client.post(
        f"/api/v1/universes/{slug}/wishes",
        json={"message": "Secret birthday love from afar!", "display_name": "ShouldBeCleared", "is_anonymous": True},
    )
    assert w_anon.status_code == 201
    assert w_anon.json()["publication_status"] == "published"
    assert w_anon.json()["display_name"] is None

    # 6. Public wall immediately shows the 2 published wishes (and STILL hides the earlier pending one!)
    pub_after = await isolated_client.get(f"/api/v1/universes/{slug}/wishes")
    assert pub_after.status_code == 200
    assert pub_after.json()["wish_auto_publish"] is True
    assert pub_after.json()["total_count"] == 2
    messages = [w["message"] for w in pub_after.json()["items"]]
    assert "Wishing you endless joy!" in messages
    assert "Secret birthday love from afar!" in messages
    assert "Happy Birthday pending!" not in messages
    anon_item = next(w for w in pub_after.json()["items"] if w["is_anonymous"])
    assert "ShouldBeCleared" not in anon_item["display_name"]

    # 7. Turning auto-publish back off restores moderation-first for future wishes
    disable_resp = await isolated_client.patch(
        f"/api/v1/universes/{slug}/creator/wishes/auto-publish",
        headers={"X-Edit-Token": edit_token},
        json={"wish_auto_publish": False},
    )
    assert disable_resp.status_code == 200
    w_after_off = await isolated_client.post(
        f"/api/v1/universes/{slug}/wishes",
        json={"message": "Back to review mode", "is_anonymous": True},
    )
    assert w_after_off.status_code == 201
    assert w_after_off.json()["publication_status"] == "pending_approval"
