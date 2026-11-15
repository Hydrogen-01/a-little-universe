import pytest
import pytest_asyncio
import secrets
from unittest.mock import patch
from datetime import datetime, timezone, timedelta
from httpx import AsyncClient, ASGITransport

from app.main import app
from app.database import init_db
from app.services.audio_service import BUILTIN_AUDIO_CATALOG


@pytest_asyncio.fixture(autouse=True)
async def setup_database():
    """Ensure database schema exists before executing tests."""
    await init_db()


@pytest.mark.asyncio
async def test_get_audio_library():
    """Verify built-in audio catalog endpoint returns curated platform tracks."""
    transport = ASGITransport(app=app)
    async with AsyncClient(transport=transport, base_url="http://test") as client:
        response = await client.get("/api/v1/audio/library")
        assert response.status_code == 200
        data = response.json()
        assert "tracks" in data
        assert len(data["tracks"]) == len(BUILTIN_AUDIO_CATALOG)

        first = data["tracks"][0]
        assert first["id"] == "celestial-blush-waltz"
        assert first["title"] == "Celestial Blush Waltz"
        assert first["artist"] == "Sudip Saha"
        assert first["category"] == "romantic"
        assert "preview_url" in first
        assert "license" in first
        assert "attribution" in first


@pytest.mark.asyncio
async def test_universe_audio_lifecycle():
    """Test full audio configuration, builtin selection, signature generation, and removal."""
    transport = ASGITransport(app=app)
    async with AsyncClient(transport=transport, base_url="http://test") as client:
        unique_id = secrets.token_hex(4)
        birthday_time = (datetime.now(timezone.utc) + timedelta(days=7)).isoformat()
        create_payload = {
            "recipient_name": f"AudioTest-{unique_id}",
            "birthday_date": birthday_time,
            "personal_message": "Audio integration test",
            "sender_name": "Sound Engineer",
            "theme": "celestial-blush",
        }

        # 1. Create universe
        create_resp = await client.post("/api/v1/universes", json=create_payload)
        assert create_resp.status_code == 201
        u_data = create_resp.json()
        slug = u_data["public_slug"]
        token = u_data["edit_token"]

        try:
            # 2. Get audio before configuration (unconfigured)
            get_resp = await client.get(f"/api/v1/universes/{slug}/audio")
            assert get_resp.status_code == 200
            initial_audio = get_resp.json()
            assert initial_audio["is_configured"] is False
            assert initial_audio["is_enabled"] is False

            # 3. Unauthorized configuration attempt
            unauth_resp = await client.put(
                f"/api/v1/universes/{slug}/audio",
                json={"audio_source": "builtin", "builtin_track_id": "celestial-blush-waltz"},
            )
            assert unauth_resp.status_code == 401

            # 4. Forbidden with invalid token
            forbidden_resp = await client.put(
                f"/api/v1/universes/{slug}/audio",
                headers={"X-Edit-Token": "invalid-token"},
                json={"audio_source": "builtin", "builtin_track_id": "celestial-blush-waltz"},
            )
            assert forbidden_resp.status_code == 403

            # 5. Invalid builtin track ID rejection
            bad_track_resp = await client.put(
                f"/api/v1/universes/{slug}/audio",
                headers={"X-Edit-Token": token},
                json={"audio_source": "builtin", "builtin_track_id": "non-existent-track"},
            )
            assert bad_track_resp.status_code == 400

            # 6. Configure built-in track successfully
            put_resp = await client.put(
                f"/api/v1/universes/{slug}/audio",
                headers={"X-Edit-Token": token},
                json={"audio_source": "builtin", "builtin_track_id": "celestial-blush-waltz", "is_enabled": True},
            )
            assert put_resp.status_code == 200
            audio_conf = put_resp.json()
            assert audio_conf["is_configured"] is True
            assert audio_conf["is_enabled"] is True
            assert audio_conf["audio_source"] == "builtin"
            assert audio_conf["builtin_track_id"] == "celestial-blush-waltz"
            assert audio_conf["title"] == "Celestial Blush Waltz"
            assert audio_conf["category"] == "romantic"
            assert "audio_url" in audio_conf

            # 7. Public GET reports configured soundtrack
            pub_get = await client.get(f"/api/v1/universes/{slug}/audio")
            assert pub_get.status_code == 200
            assert pub_get.json()["title"] == "Celestial Blush Waltz"

            # 8. Signature generation: reject invalid MIME
            bad_sig = await client.post(
                f"/api/v1/universes/{slug}/audio/signature",
                headers={"X-Edit-Token": token},
                json={"mime_type": "application/pdf"},
            )
            assert bad_sig.status_code == 400

            # 9. Signature generation: accept audio/mpeg (mocked Cloudinary secrets)
            with patch("app.config.settings.CLOUDINARY_CLOUD_NAME", "test-cloud"), \
                 patch("app.config.settings.CLOUDINARY_API_KEY", "test-key"), \
                 patch("app.config.settings.CLOUDINARY_API_SECRET", "test-secret"):
                sig_resp = await client.post(
                    f"/api/v1/universes/{slug}/audio/signature",
                    headers={"X-Edit-Token": token},
                    json={"mime_type": "audio/mpeg"},
                )
                assert sig_resp.status_code == 200
                sig_data = sig_resp.json()
                assert "signature" in sig_data
                assert sig_data["resource_type"] == "video"
                assert "audio" in sig_data["folder"]

                # Verify signature matches Cloudinary specification (excluding resource_type)
                import cloudinary.utils
                expected_sig = cloudinary.utils.api_sign_request(
                    {
                        "folder": sig_data["folder"],
                        "public_id": sig_data["public_id"],
                        "timestamp": sig_data["timestamp"],
                    },
                    "test-secret",
                )
                assert sig_data["signature"] == expected_sig

            # 10. Delete / clear soundtrack
            del_resp = await client.delete(
                f"/api/v1/universes/{slug}/audio",
                headers={"X-Edit-Token": token},
            )
            assert del_resp.status_code == 200

            # Verify it is now unconfigured
            cleared_get = await client.get(f"/api/v1/universes/{slug}/audio")
            assert cleared_get.status_code == 200
            assert cleared_get.json()["is_configured"] is False

        finally:
            # Clean up universe
            await client.delete(f"/api/v1/universes/{slug}", headers={"X-Edit-Token": token})
