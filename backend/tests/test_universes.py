import pytest
import pytest_asyncio
from httpx import AsyncClient, ASGITransport
from datetime import datetime, timezone, timedelta

from app.main import app
from app.database import init_db


@pytest_asyncio.fixture(autouse=True)
async def setup_database():
    """Ensure database tables exist before running tests."""
    await init_db()


@pytest.mark.asyncio
async def test_health_endpoint():
    """Verify backend health endpoint is operational."""
    transport = ASGITransport(app=app)
    async with AsyncClient(transport=transport, base_url="http://test") as client:
        response = await client.get("/api/v1/health")
        assert response.status_code == 200
        data = response.json()
        assert data["status"] == "healthy"
        assert data["application"] == "Birthday Surprise"


@pytest.mark.asyncio
async def test_create_and_get_universe():
    """Verify creating a birthday universe returns secret edit token and public URL."""
    transport = ASGITransport(app=app)
    async with AsyncClient(transport=transport, base_url="http://test") as client:
        birthday_time = (datetime.now(timezone.utc) + timedelta(days=5)).isoformat()
        payload = {
            "recipient_name": "Maya Lin",
            "birthday_date": birthday_time,
            "personal_message": "Happy Birthday to the most amazing person in the world!",
            "sender_name": "Yours Always, Alex",
            "theme": "celestial-blush",
        }

        # 1. Create Universe
        create_resp = await client.post("/api/v1/universes", json=payload)
        assert create_resp.status_code == 201
        created_data = create_resp.json()

        assert "public_slug" in created_data
        assert "edit_token" in created_data
        assert created_data["recipient_name"] == "Maya Lin"
        assert created_data["theme"] == "celestial-blush"
        assert created_data["public_url"].startswith("/birthday/")

        slug = created_data["public_slug"]
        edit_token = created_data["edit_token"]

        # 2. Get Public Universe (recipient view)
        get_resp = await client.get(f"/api/v1/universes/{slug}")
        assert get_resp.status_code == 200
        public_data = get_resp.json()

        assert public_data["public_slug"] == slug
        assert public_data["recipient_name"] == "Maya Lin"
        assert public_data["personal_message"] == "Happy Birthday to the most amazing person in the world!"

        # CRITICAL SECURITY CHECK: edit_token must NEVER be in public response
        assert "edit_token" not in public_data
        assert "token_hash" not in public_data

        # 3. Test Unauthorized Modification (no token -> 401)
        unauth_update = await client.put(
            f"/api/v1/universes/{slug}",
            json={"recipient_name": "Hacked Name"},
        )
        assert unauth_update.status_code == 401

        # 4. Test Forbidden Modification (invalid token -> 403)
        forbidden_update = await client.put(
            f"/api/v1/universes/{slug}",
            headers={"X-Edit-Token": "invalid_secret_token_12345"},
            json={"recipient_name": "Hacked Name"},
        )
        assert forbidden_update.status_code == 403

        # 5. Test Authorized Modification (valid token -> 200)
        auth_update = await client.put(
            f"/api/v1/universes/{slug}",
            headers={"X-Edit-Token": edit_token},
            json={
                "recipient_name": "Maya Lin - The Star",
                "theme": "lavender-dream",
            },
        )
        assert auth_update.status_code == 200
        updated_data = auth_update.json()
        assert updated_data["recipient_name"] == "Maya Lin - The Star"
        assert updated_data["theme"] == "lavender-dream"

        # 6. Test Token Regeneration
        regen_resp = await client.post(
            f"/api/v1/universes/{slug}/regenerate-token",
            headers={"X-Edit-Token": edit_token},
        )
        assert regen_resp.status_code == 200
        new_token_data = regen_resp.json()
        new_token = new_token_data["new_edit_token"]
        assert new_token != edit_token

        # Verify old token is now rejected (403)
        old_token_attempt = await client.put(
            f"/api/v1/universes/{slug}",
            headers={"X-Edit-Token": edit_token},
            json={"recipient_name": "Attempt with old token"},
        )
        assert old_token_attempt.status_code == 403

        # Verify new token works (200)
        new_token_attempt = await client.put(
            f"/api/v1/universes/{slug}",
            headers={"X-Edit-Token": new_token},
            json={"recipient_name": "Maya Lin - Queen of the Universe"},
        )
        assert new_token_attempt.status_code == 200

        # 7. Test Authorized Deletion
        del_resp = await client.delete(
            f"/api/v1/universes/{slug}",
            headers={"X-Edit-Token": new_token},
        )
        assert del_resp.status_code == 200

        # Verify universe is no longer accessible
        get_after_del = await client.get(f"/api/v1/universes/{slug}")
        assert get_after_del.status_code == 404
