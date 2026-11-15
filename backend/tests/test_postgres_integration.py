import pytest
import pytest_asyncio
import secrets
from datetime import datetime, timezone, timedelta
from httpx import AsyncClient, ASGITransport

from app.main import app
from app.config import settings
from app.database import init_db, check_database_health


@pytest.fixture(scope="session")
def is_postgres():
    return settings.is_production_database


@pytest_asyncio.fixture(autouse=True)
async def ensure_db():
    if not settings.is_production_database:
        pytest.skip("Skipping PostgreSQL integration tests: active database is not PostgreSQL")
    db_ok, _ = await check_database_health()
    if not db_ok:
        pytest.skip("Skipping PostgreSQL integration tests: unable to connect to Neon PostgreSQL")
    await init_db()


@pytest.mark.asyncio
async def test_neon_postgres_health_and_dialect():
    """Verify Neon PostgreSQL health check reports healthy with postgresql dialect."""
    transport = ASGITransport(app=app)
    async with AsyncClient(transport=transport, base_url="http://test") as client:
        response = await client.get("/api/v1/health")
        assert response.status_code == 200
        data = response.json()
        assert data["status"] == "healthy"
        assert data["database"] == "connected"
        assert data["dialect"] == "postgresql"


@pytest.mark.asyncio
async def test_neon_postgres_live_crud_lifecycle():
    """Verify end-to-end CRUD lifecycle on Neon PostgreSQL with isolated test records."""
    transport = ASGITransport(app=app)
    async with AsyncClient(transport=transport, base_url="http://test") as client:
        unique_id = secrets.token_hex(4)
        birthday_time = (datetime.now(timezone.utc) + timedelta(days=14)).isoformat()
        payload = {
            "recipient_name": f"Neon-Verify-{unique_id}",
            "birthday_date": birthday_time,
            "personal_message": "Neon PostgreSQL Integration Live Verification Message",
            "sender_name": "Neon Architecture Suite",
            "theme": "midnight-starlight",
        }

        slug = None
        active_token = None

        try:
            # 1. CREATE universe on Neon PostgreSQL
            create_resp = await client.post("/api/v1/universes", json=payload)
            assert create_resp.status_code == 201
            created = create_resp.json()

            assert "public_slug" in created
            assert "edit_token" in created
            assert "#edit=" in created["edit_url"]

            slug = created["public_slug"]
            active_token = created["edit_token"]

            # 2. RETRIEVE public universe by slug
            get_resp = await client.get(f"/api/v1/universes/{slug}")
            assert get_resp.status_code == 200
            pub_data = get_resp.json()
            assert pub_data["recipient_name"] == f"Neon-Verify-{unique_id}"
            assert pub_data["theme"] == "midnight-starlight"
            assert "edit_token" not in pub_data
            assert "token_hash" not in pub_data

            # 3. REJECT invalid edit token (403)
            bad_token_resp = await client.put(
                f"/api/v1/universes/{slug}",
                headers={"X-Edit-Token": "invalid_fake_neon_token"},
                json={"recipient_name": "Hacked Recipient"},
            )
            assert bad_token_resp.status_code == 403

            # 4. UPDATE universe with valid X-Edit-Token
            update_resp = await client.put(
                f"/api/v1/universes/{slug}",
                headers={"X-Edit-Token": active_token},
                json={"recipient_name": f"Neon-Updated-{unique_id}", "theme": "lavender-dream"},
            )
            assert update_resp.status_code == 200
            assert update_resp.json()["recipient_name"] == f"Neon-Updated-{unique_id}"
            assert update_resp.json()["theme"] == "lavender-dream"

            # 5. REGENERATE edit token
            regen_resp = await client.post(
                f"/api/v1/universes/{slug}/regenerate-token",
                headers={"X-Edit-Token": active_token},
            )
            assert regen_resp.status_code == 200
            new_edit_token = regen_resp.json()["new_edit_token"]
            assert new_edit_token != active_token
            old_token = active_token
            active_token = new_edit_token

            # 6. VERIFY revoked old token returns 403
            revoked_resp = await client.put(
                f"/api/v1/universes/{slug}",
                headers={"X-Edit-Token": old_token},
                json={"recipient_name": "Should Fail Revoked"},
            )
            assert revoked_resp.status_code == 403

            # 7. VERIFY new token works (200)
            valid_new_resp = await client.put(
                f"/api/v1/universes/{slug}",
                headers={"X-Edit-Token": active_token},
                json={"recipient_name": f"Neon-Final-{unique_id}"},
            )
            assert valid_new_resp.status_code == 200

            # 8. DELETE universe with valid token and confirm cascade deletion
            del_resp = await client.delete(
                f"/api/v1/universes/{slug}",
                headers={"X-Edit-Token": active_token},
            )
            assert del_resp.status_code == 200
            assert del_resp.json()["deleted_slug"] == slug
            deleted_slug = slug
            slug = None  # Cleared after successful deletion

            # 9. CONFIRM deletion (404)
            verify_del = await client.get(f"/api/v1/universes/{deleted_slug}")
            assert verify_del.status_code == 404

        finally:
            # Guaranteed cleanup: delete test universe if still present
            if slug and active_token:
                try:
                    await client.delete(
                        f"/api/v1/universes/{slug}",
                        headers={"X-Edit-Token": active_token},
                    )
                except Exception:
                    pass
