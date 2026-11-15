"""Critical Media Data-Integrity Regression Tests.

Verifies the exact reproduction scenarios from Section 6 of the investigation:
- Test A — Photo deletion: Deleting a photo does NOT delete or invalidate a configured soundtrack.
- Test B — Audio upload: Uploading and configuring an MP3 does NOT increment photo count (photo list returns strictly photos).
- Test C — Combined operations: Deleting a photo and replacing a soundtrack concurrently persists exactly 11 photos and new soundtrack.
- Test D — Failed audio replacement: Corrupt or failed audio replacement preserves existing 11 photos and old soundtrack.
- Test E — Dashboard persistence: Reopening universe from dashboard and reloading returns the same 11 photos and configured soundtrack.
- Test F — Strict isolation: Photo deletion endpoint rejects audio IDs (400), cross-universe operations are rejected (403), photo reordering only affects photos.
"""

import uuid
import secrets
from datetime import datetime, timezone, timedelta
from unittest.mock import patch
import pytest
import pytest_asyncio
from httpx import AsyncClient, ASGITransport

from app.main import app
from app.database import init_db


@pytest_asyncio.fixture(autouse=True)
async def setup_database():
    """Ensure database schema is initialized before executing tests."""
    await init_db()


async def create_test_universe(client: AsyncClient, name_prefix: str = "RegressionTest"):
    """Helper to create a fresh test universe."""
    unique_suffix = secrets.token_hex(4)
    birthday_time = (datetime.now(timezone.utc) + timedelta(days=20)).isoformat()
    resp = await client.post(
        "/api/v1/universes",
        json={
            "recipient_name": f"{name_prefix}-{unique_suffix}",
            "birthday_date": birthday_time,
            "personal_message": "Regression test personal message",
            "sender_name": "Test Suite",
            "theme": "celestial-blush",
        },
    )
    assert resp.status_code == 201
    data = resp.json()
    return data["public_slug"], data["edit_token"], data["id"]


async def add_photo(client: AsyncClient, slug: str, token: str, universe_id: str, index: int, caption: str = None):
    """Helper to add a verified photo to a universe."""
    pub_id = f"universes/{universe_id}/media/photo_{index}_{int(datetime.now().timestamp())}_{secrets.token_hex(2)}"
    mock_meta = {
        "cloudinary_public_id": pub_id,
        "secure_url": f"https://res.cloudinary.com/test-cloud/image/upload/{pub_id}.jpg",
        "resource_type": "image",
        "format": "jpg",
        "bytes": 200000 + index * 1000,
        "width": 1200,
        "height": 800,
        "created_at": datetime.now(timezone.utc).isoformat(),
    }
    with patch("app.api.v1.universes.validate_and_get_resource", return_value=mock_meta):
        resp = await client.post(
            f"/api/v1/universes/{slug}/media/verify",
            json={
                "public_id": pub_id,
                "caption": caption or f"Photo caption {index}",
                "display_order": index,
            },
            headers={"X-Edit-Token": token},
        )
        assert resp.status_code == 201
        return resp.json()


async def add_audio_upload(client: AsyncClient, slug: str, token: str, universe_id: str, title: str):
    """Helper to verify and configure an uploaded MP3 soundtrack."""
    pub_id = f"universes/{universe_id}/audio/audio_{int(datetime.now().timestamp())}_{secrets.token_hex(2)}"
    mock_meta = {
        "cloudinary_public_id": pub_id,
        "secure_url": f"https://res.cloudinary.com/test-cloud/video/upload/{pub_id}.mp3",
        "resource_type": "video",
        "format": "mp3",
        "bytes": 3500000,
        "duration": 195.0,
        "created_at": datetime.now(timezone.utc).isoformat(),
    }
    with patch("app.api.v1.universes.validate_and_get_audio_resource", return_value=mock_meta):
        resp = await client.post(
            f"/api/v1/universes/{slug}/audio/verify",
            json={
                "public_id": pub_id,
                "title": title,
                "artist": "Navjot Ahuja",
            },
            headers={"X-Edit-Token": token},
        )
        assert resp.status_code == 200
        return resp.json(), pub_id


@pytest.mark.asyncio
async def test_a_photo_deletion_does_not_affect_soundtrack():
    """Test A — Start with 12 photos and 1 soundtrack. Delete 1 photo. Confirm 11 photos and soundtrack remain."""
    transport = ASGITransport(app=app)
    async with AsyncClient(transport=transport, base_url="http://test") as client:
        slug, token, u_id = await create_test_universe(client, "TestA")
        headers = {"X-Edit-Token": token}

        # 1. Add 12 photos
        photos = []
        for i in range(12):
            p = await add_photo(client, slug, token, u_id, i)
            photos.append(p)

        # 2. Add an uploaded soundtrack
        audio_data, _ = await add_audio_upload(client, slug, token, u_id, "Khat Navjot Ahuja 128 Kbps")
        assert audio_data["is_enabled"] is True
        assert audio_data["title"] == "Khat Navjot Ahuja 128 Kbps"

        # 3. Confirm photo gallery has exactly 12 photos (audio record is NOT included)
        gallery_resp = await client.get(f"/api/v1/universes/{slug}/media")
        assert len(gallery_resp.json()) == 12

        # 4. Delete the 12th photo (index 11)
        del_photo_id = photos[11]["id"]
        with patch("app.crud.universe.delete_cloudinary_resource", return_value=True):
            del_resp = await client.delete(f"/api/v1/universes/{slug}/media/{del_photo_id}", headers=headers)
            assert del_resp.status_code == 200

        # 5. Confirm exactly 11 photos remain
        gallery_after = await client.get(f"/api/v1/universes/{slug}/media")
        assert len(gallery_after.json()) == 11
        remaining_ids = {p["id"] for p in gallery_after.json()}
        assert del_photo_id not in remaining_ids

        # 6. CRITICAL: Confirm soundtrack remains 100% enabled and accessible with audio_url
        audio_after = await client.get(f"/api/v1/universes/{slug}/audio")
        assert audio_after.status_code == 200
        assert audio_after.json()["is_enabled"] is True
        assert audio_after.json()["title"] == "Khat Navjot Ahuja 128 Kbps"
        assert audio_after.json()["audio_url"] is not None


@pytest.mark.asyncio
async def test_b_audio_upload_does_not_increment_photo_count():
    """Test B — Start with 11 photos and no soundtrack. Upload MP3. Confirm photo count stays exactly 11."""
    transport = ASGITransport(app=app)
    async with AsyncClient(transport=transport, base_url="http://test") as client:
        slug, token, u_id = await create_test_universe(client, "TestB")

        # 1. Add 11 photos
        for i in range(11):
            await add_photo(client, slug, token, u_id, i)

        gallery1 = await client.get(f"/api/v1/universes/{slug}/media")
        assert len(gallery1.json()) == 11

        # 2. Upload and configure an MP3 soundtrack
        audio_data, _ = await add_audio_upload(client, slug, token, u_id, "Birthday Anthem MP3")
        assert audio_data["is_enabled"] is True

        # 3. CRITICAL: Confirm photo gallery STILL has exactly 11 photos (audio never leaks into photos)
        gallery2 = await client.get(f"/api/v1/universes/{slug}/media")
        assert len(gallery2.json()) == 11
        for item in gallery2.json():
            assert item["media_type"] == "photo"

        # 4. Confirm soundtrack endpoint returns the configured audio
        audio_check = await client.get(f"/api/v1/universes/{slug}/audio")
        assert audio_check.json()["title"] == "Birthday Anthem MP3"
        assert audio_check.json()["is_enabled"] is True


@pytest.mark.asyncio
async def test_c_combined_operations_persistence():
    """Test C — Start with 12 photos and soundtrack. Delete 1 photo, replace soundtrack, save, verify 11 photos + new soundtrack."""
    transport = ASGITransport(app=app)
    async with AsyncClient(transport=transport, base_url="http://test") as client:
        slug, token, u_id = await create_test_universe(client, "TestC")
        headers = {"X-Edit-Token": token}

        # 1. Add 12 photos
        photos = [await add_photo(client, slug, token, u_id, i) for i in range(12)]

        # 2. Add initial soundtrack Track 1
        await add_audio_upload(client, slug, token, u_id, "Initial Track 1")

        # 3. Delete 1 photo (photo 11)
        with patch("app.crud.universe.delete_cloudinary_resource", return_value=True):
            del_resp = await client.delete(f"/api/v1/universes/{slug}/media/{photos[11]['id']}", headers=headers)
            assert del_resp.status_code == 200

        # 4. Replace soundtrack with Track 2
        with patch("app.api.v1.universes.delete_cloudinary_audio_resource", return_value=True):
            new_audio, _ = await add_audio_upload(client, slug, token, u_id, "Replacement Track 2")
            assert new_audio["title"] == "Replacement Track 2"

        # 5. Save universe details
        save_resp = await client.put(
            f"/api/v1/universes/{slug}",
            json={
                "recipient_name": "TestC Recipient Final",
                "personal_message": "All operations combined cleanly.",
            },
            headers=headers,
        )
        assert save_resp.status_code == 200

        # 6. Reload all relevant API data (simulating browser reload)
        reloaded_media = await client.get(f"/api/v1/universes/{slug}/media")
        reloaded_audio = await client.get(f"/api/v1/universes/{slug}/audio")
        reloaded_universe = await client.get(f"/api/v1/universes/{slug}")

        assert len(reloaded_media.json()) == 11
        assert reloaded_audio.json()["title"] == "Replacement Track 2"
        assert reloaded_audio.json()["is_enabled"] is True
        assert reloaded_audio.json()["audio_url"] is not None
        assert reloaded_universe.json()["recipient_name"] == "TestC Recipient Final"


@pytest.mark.asyncio
async def test_d_failed_audio_replacement_preserves_assets():
    """Test D — Start with 11 photos and working soundtrack. Failed replacement preserves 11 photos and old soundtrack."""
    transport = ASGITransport(app=app)
    async with AsyncClient(transport=transport, base_url="http://test") as client:
        slug, token, u_id = await create_test_universe(client, "TestD")
        headers = {"X-Edit-Token": token}

        # 11 photos
        for i in range(11):
            await add_photo(client, slug, token, u_id, i)

        # Working initial soundtrack
        await add_audio_upload(client, slug, token, u_id, "Original Precious Song")

        # Simulate failed audio verification
        with patch("app.api.v1.universes.validate_and_get_audio_resource", side_effect=ValueError("Corrupt MP3 header")), \
             patch("app.api.v1.universes.delete_cloudinary_audio_resource") as mock_del:
            fail_resp = await client.post(
                f"/api/v1/universes/{slug}/audio/verify",
                json={"public_id": f"universes/{u_id}/audio/corrupt", "title": "Corrupt Track"},
                headers=headers,
            )
            assert fail_resp.status_code == 400
            mock_del.assert_not_called()

        # Confirm 11 photos and original song intact
        media_chk = await client.get(f"/api/v1/universes/{slug}/media")
        audio_chk = await client.get(f"/api/v1/universes/{slug}/audio")

        assert len(media_chk.json()) == 11
        assert audio_chk.json()["title"] == "Original Precious Song"
        assert audio_chk.json()["audio_url"] is not None


@pytest.mark.asyncio
async def test_e_dashboard_persistence_simulation():
    """Test E — Save changes, simulate dashboard batch lookup, reopen universe, verify 11 photos + soundtrack."""
    transport = ASGITransport(app=app)
    async with AsyncClient(transport=transport, base_url="http://test") as client:
        slug, token, u_id = await create_test_universe(client, "TestE")
        headers = {"X-Edit-Token": token}

        for i in range(11):
            await add_photo(client, slug, token, u_id, i)
        await add_audio_upload(client, slug, token, u_id, "Dashboard Persistent Track")

        # Simulate visiting Dashboard (batch lookup)
        batch_resp = await client.post("/api/v1/universes/batch", json={"slugs": [slug]})
        assert batch_resp.status_code == 200
        assert len(batch_resp.json()["universes"]) == 1

        # Simulate reopening editor
        u_resp = await client.get(f"/api/v1/universes/{slug}")
        m_resp = await client.get(f"/api/v1/universes/{slug}/media")
        a_resp = await client.get(f"/api/v1/universes/{slug}/audio")

        assert u_resp.status_code == 200
        assert len(m_resp.json()) == 11
        assert a_resp.json()["title"] == "Dashboard Persistent Track"
        assert a_resp.json()["is_enabled"] is True


@pytest.mark.asyncio
async def test_f_strict_isolation_and_security():
    """Test F — Photo endpoint rejects audio deletion (400), cross-universe operations rejected (403)."""
    transport = ASGITransport(app=app)
    async with AsyncClient(transport=transport, base_url="http://test") as client:
        # Create Universe 1
        slug1, token1, u_id1 = await create_test_universe(client, "Iso1")
        # Create Universe 2
        slug2, token2, u_id2 = await create_test_universe(client, "Iso2")

        # Add photo and audio to Universe 1
        photo1 = await add_photo(client, slug1, token1, u_id1, 0)
        audio1, _ = await add_audio_upload(client, slug1, token1, u_id1, "Iso Audio 1")
        uploaded_media_id = audio1["uploaded_media_id"]

        # 1. Attempt to delete audio asset via DELETE /{slug}/media/{id} -> MUST FAIL (400)
        del_audio_via_photo_ep = await client.delete(
            f"/api/v1/universes/{slug1}/media/{uploaded_media_id}",
            headers={"X-Edit-Token": token1},
        )
        assert del_audio_via_photo_ep.status_code == 400
        assert "Only photo media assets can be deleted via this endpoint" in del_audio_via_photo_ep.json()["detail"]

        # Confirm audio soundtrack remains completely intact
        audio_check = await client.get(f"/api/v1/universes/{slug1}/audio")
        assert audio_check.json()["is_enabled"] is True
        assert audio_check.json()["audio_url"] is not None

        # 2. Token from Universe 2 cannot delete photo from Universe 1 -> 403 Forbidden
        cross_del = await client.delete(
            f"/api/v1/universes/{slug1}/media/{photo1['id']}",
            headers={"X-Edit-Token": token2},
        )
        assert cross_del.status_code == 403

        # 3. Reordering photos cannot affect audio
        reorder_resp = await client.patch(
            f"/api/v1/universes/{slug1}/media/reorder",
            json={"items": [{"id": photo1["id"], "display_order": 0}]},
            headers={"X-Edit-Token": token1},
        )
        assert reorder_resp.status_code == 200
        # Returned reordered list has only photos
        for item in reorder_resp.json():
            assert item["media_type"] == "photo"
