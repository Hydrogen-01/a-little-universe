import pytest
import pytest_asyncio
import secrets
from httpx import AsyncClient, ASGITransport
from datetime import datetime, timezone, timedelta

from app.main import app
from app.database import init_db


@pytest_asyncio.fixture(autouse=True)
async def setup_database():
    """Ensure database schema exists before executing tests."""
    await init_db()


@pytest.mark.asyncio
async def test_health_endpoint():
    """Verify backend health endpoint reports operational state and database connection."""
    transport = ASGITransport(app=app)
    async with AsyncClient(transport=transport, base_url="http://test") as client:
        response = await client.get("/api/v1/health")
        assert response.status_code == 200
        data = response.json()
        assert data["status"] == "healthy"
        assert data["application"] == "Birthday Surprise"
        assert data["database"] == "connected"
        assert "dialect" in data


@pytest.mark.asyncio
async def test_full_universe_lifecycle_and_security():
    """Verify complete creation, public viewing, token regeneration, and deletion security."""
    transport = ASGITransport(app=app)
    async with AsyncClient(transport=transport, base_url="http://test") as client:
        unique_id = secrets.token_hex(4)
        birthday_time = (datetime.now(timezone.utc) + timedelta(days=7)).isoformat()
        payload = {
            "recipient_name": f"Test-Clara-{unique_id}",
            "birthday_date": birthday_time,
            "personal_message": "Run you clever boy, and remember. Happy Birthday!",
            "sender_name": "The Doctor",
            "theme": "midnight-starlight",
        }

        slug = None
        active_token = None

        try:
            # 1. Create Universe
            create_resp = await client.post("/api/v1/universes", json=payload)
            assert create_resp.status_code == 201
            created = create_resp.json()

            assert "public_slug" in created
            assert "edit_token" in created
            # Security: URL fragment (#edit=) format enforced
            assert "#edit=" in created["edit_url"]
            assert "?edit=" not in created["edit_url"]

            slug = created["public_slug"]
            active_token = created["edit_token"]

            # 2. Public view check - strict exclusion of secret credentials
            pub_resp = await client.get(f"/api/v1/universes/{slug}")
            assert pub_resp.status_code == 200
            pub_data = pub_resp.json()
            assert pub_data["recipient_name"] == f"Test-Clara-{unique_id}"
            assert pub_data["theme"] == "midnight-starlight"
            assert "edit_token" not in pub_data
            assert "token_hash" not in pub_data

            # 3. Security: Query parameter token transmission MUST be rejected
            query_param_update = await client.put(
                f"/api/v1/universes/{slug}?token={active_token}",
                json={"recipient_name": "Should Fail via Query Param"},
            )
            assert query_param_update.status_code == 401
            assert "Secret editing token is required" in query_param_update.json()["detail"]

            # 4. Security: Missing token header must return 401
            missing_header_update = await client.put(
                f"/api/v1/universes/{slug}",
                json={"recipient_name": "Should Fail without Header"},
            )
            assert missing_header_update.status_code == 401

            # 5. Security: Invalid token must return 403 Forbidden
            invalid_token_update = await client.put(
                f"/api/v1/universes/{slug}",
                headers={"X-Edit-Token": "bogus_token_1234567890_invalid"},
                json={"recipient_name": "Should Fail with Invalid Token"},
            )
            assert invalid_token_update.status_code == 403

            # 6. Authorized Update via X-Edit-Token header
            valid_update = await client.put(
                f"/api/v1/universes/{slug}",
                headers={"X-Edit-Token": active_token},
                json={"recipient_name": f"Test-Clara-{unique_id}-Updated"},
            )
            assert valid_update.status_code == 200
            assert valid_update.json()["recipient_name"] == f"Test-Clara-{unique_id}-Updated"

            # 7. Authorized Update via Authorization: Bearer <token>
            bearer_update = await client.put(
                f"/api/v1/universes/{slug}",
                headers={"Authorization": f"Bearer {active_token}"},
                json={"theme": "lavender-dream"},
            )
            assert bearer_update.status_code == 200
            assert bearer_update.json()["theme"] == "lavender-dream"

            # 8. Token Regeneration & Revocation
            regen_resp = await client.post(
                f"/api/v1/universes/{slug}/regenerate-token",
                headers={"X-Edit-Token": active_token},
            )
            assert regen_resp.status_code == 200
            regen_data = regen_resp.json()
            new_token = regen_data["new_edit_token"]
            assert new_token != active_token
            assert "#edit=" in regen_data["edit_url"]
            old_token = active_token
            active_token = new_token

            # 9. Verify old token is now REVOKED and rejected (403)
            old_token_attempt = await client.put(
                f"/api/v1/universes/{slug}",
                headers={"X-Edit-Token": old_token},
                json={"recipient_name": "Attempt with Revoked Token"},
            )
            assert old_token_attempt.status_code == 403

            # 10. Verify new token is accepted (200)
            new_token_attempt = await client.put(
                f"/api/v1/universes/{slug}",
                headers={"X-Edit-Token": active_token},
                json={"recipient_name": f"Test-Clara-{unique_id}-Souffle"},
            )
            assert new_token_attempt.status_code == 200

            # 11. Unauthorized Deletion rejection
            unauth_del = await client.delete(
                f"/api/v1/universes/{slug}",
                headers={"X-Edit-Token": "bad_token_attempt"},
            )
            assert unauth_del.status_code == 403

            # 12. Authorized Deletion with valid token
            auth_del = await client.delete(
                f"/api/v1/universes/{slug}",
                headers={"X-Edit-Token": active_token},
            )
            assert auth_del.status_code == 200
            assert auth_del.json()["deleted_slug"] == slug
            deleted_slug = slug
            slug = None  # Deletion succeeded; mark cleared

            # 13. Verify universe no longer exists (404)
            get_deleted = await client.get(f"/api/v1/universes/{deleted_slug}")
            assert get_deleted.status_code == 404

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


@pytest.mark.asyncio
async def test_input_validation_and_sanitization():
    """Verify validation boundaries: blank names, invalid themes, XSS injection attempts."""
    transport = ASGITransport(app=app)
    async with AsyncClient(transport=transport, base_url="http://test") as client:
        birthday_time = (datetime.now(timezone.utc) + timedelta(days=10)).isoformat()

        # Blank / Whitespace recipient name -> 422
        resp = await client.post(
            "/api/v1/universes",
            json={"recipient_name": "   ", "birthday_date": birthday_time},
        )
        assert resp.status_code == 422

        # HTML / XSS character injection attempt in recipient name -> 422
        resp_xss = await client.post(
            "/api/v1/universes",
            json={
                "recipient_name": "<script>alert('xss')</script>",
                "birthday_date": birthday_time,
            },
        )
        assert resp_xss.status_code == 422

        # Invalid visual theme name -> 422
        resp_theme = await client.post(
            "/api/v1/universes",
            json={
                "recipient_name": "Valid Name",
                "birthday_date": birthday_time,
                "theme": "unsupported-hacker-theme",
            },
        )
        assert resp_theme.status_code == 422

        # Invalid date year (year 99999) -> 422
        resp_date = await client.post(
            "/api/v1/universes",
            json={
                "recipient_name": "Valid Name",
                "birthday_date": "99999-01-01T00:00:00Z",
            },
        )
        assert resp_date.status_code == 422


@pytest.mark.asyncio
async def test_batch_lookup_and_caching():
    """Verify batch universe lookup endpoint and high-performance in-memory cache lifecycle."""
    transport = ASGITransport(app=app)
    async with AsyncClient(transport=transport, base_url="http://test") as client:
        tag = secrets.token_hex(4)
        bday = (datetime.now(timezone.utc) + timedelta(days=10)).isoformat()

        # Create two test universes
        res1 = await client.post(
            "/api/v1/universes",
            json={"recipient_name": f"Batch Honoree 1 {tag}", "birthday_date": bday, "theme": "celestial-blush"},
        )
        assert res1.status_code == 201
        u1 = res1.json()

        res2 = await client.post(
            "/api/v1/universes",
            json={"recipient_name": f"Batch Honoree 2 {tag}", "birthday_date": bday, "theme": "lavender-dream"},
        )
        assert res2.status_code == 201
        u2 = res2.json()

        try:
            # Test batch lookup with existing and missing slugs
            batch_resp = await client.post(
                "/api/v1/universes/batch",
                json={"slugs": [u1["public_slug"], u2["public_slug"], "ghost-slug-not-real"]},
            )
            assert batch_resp.status_code == 200
            data = batch_resp.json()
            assert len(data["universes"]) == 2
            assert "ghost-slug-not-real" in data["unavailable_slugs"]
            returned_slugs = {u["public_slug"] for u in data["universes"]}
            assert u1["public_slug"] in returned_slugs
            assert u2["public_slug"] in returned_slugs

            # Test cache hit on individual GET
            get_resp = await client.get(f"/api/v1/universes/{u1['public_slug']}")
            assert get_resp.status_code == 200
            assert get_resp.json()["recipient_name"] == f"Batch Honoree 1 {tag}"

            # Test cache invalidation on PUT
            put_resp = await client.put(
                f"/api/v1/universes/{u1['public_slug']}",
                headers={"X-Edit-Token": u1["edit_token"]},
                json={"recipient_name": f"Updated Batch Honoree {tag}"},
            )
            assert put_resp.status_code == 200

            # Fresh GET reflects updated name
            get_fresh = await client.get(f"/api/v1/universes/{u1['public_slug']}")
            assert get_fresh.status_code == 200
            assert get_fresh.json()["recipient_name"] == f"Updated Batch Honoree {tag}"

        finally:
            try:
                await client.delete(f"/api/v1/universes/{u1['public_slug']}", headers={"X-Edit-Token": u1["edit_token"]})
            except Exception:
                pass
            try:
                await client.delete(f"/api/v1/universes/{u2['public_slug']}", headers={"X-Edit-Token": u2["edit_token"]})
            except Exception:
                pass

