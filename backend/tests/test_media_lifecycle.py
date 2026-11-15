"""Comprehensive Media & Audio Lifecycle and Storage Integrity Tests.

Validates:
- Photo persistence: upload verification, caption editing, reordering, and deletion with exact Cloudinary cleanup.
- Audio persistence: built-in selection, MP3 verification, safe replacement (old asset deleted ONLY after new is confirmed), and removal.
- Storage lifecycle: exact public_id and resource_type ("image" vs "video") targeted during deletion.
- Failure handling: verification failure preserves existing assets, unauthorized cross-universe requests rejected.
- Administrative cleanup: orphaned asset detection and safe deletion lifecycle.
"""

import uuid
import secrets
from datetime import datetime, timezone, timedelta
from unittest.mock import patch, MagicMock
import pytest
import pytest_asyncio
from httpx import AsyncClient, ASGITransport

from app.main import app
from app.database import init_db
from app.scripts.cleanup_orphaned_media import run_cleanup


@pytest_asyncio.fixture(autouse=True)
async def setup_database():
    """Ensure database schema is initialized before executing tests."""
    await init_db()


@pytest.mark.asyncio
async def test_photo_persistence_lifecycle():
    """Verify complete photo lifecycle: upload, caption edit, reordering, and deletion."""
    transport = ASGITransport(app=app)
    async with AsyncClient(transport=transport, base_url="http://test") as client:
        unique_suffix = secrets.token_hex(4)
        birthday_time = (datetime.now(timezone.utc) + timedelta(days=5)).isoformat()

        # 1. Create a test universe
        create_resp = await client.post(
            "/api/v1/universes",
            json={
                "recipient_name": f"PhotoTest-{unique_suffix}",
                "birthday_date": birthday_time,
                "personal_message": "Testing photo persistence",
                "sender_name": "Test Creator",
                "theme": "celestial-blush",
            },
        )
        assert create_resp.status_code == 201
        u_data = create_resp.json()
        slug = u_data["public_slug"]
        token = u_data["edit_token"]
        universe_id = u_data["id"]

        headers = {"X-Edit-Token": token}

        # 2. Upload Photo 1
        photo1_pub_id = f"universes/{universe_id}/media/photo_1_{int(datetime.now().timestamp())}"
        mock_meta1 = {
            "cloudinary_public_id": photo1_pub_id,
            "secure_url": f"https://res.cloudinary.com/test-cloud/image/upload/{photo1_pub_id}.jpg",
            "resource_type": "image",
            "format": "jpg",
            "bytes": 204800,
            "width": 1200,
            "height": 800,
            "created_at": datetime.now(timezone.utc).isoformat(),
        }

        with patch("app.api.v1.universes.validate_and_get_resource", return_value=mock_meta1):
            verify_resp = await client.post(
                f"/api/v1/universes/{slug}/media/verify",
                json={
                    "public_id": photo1_pub_id,
                    "caption": "First photo caption",
                    "display_order": 0,
                },
                headers=headers,
            )
            assert verify_resp.status_code == 201
            photo1_data = verify_resp.json()
            assert photo1_data["caption"] == "First photo caption"
            photo1_id = photo1_data["id"]

        # 3. Upload Photo 2
        photo2_pub_id = f"universes/{universe_id}/media/photo_2_{int(datetime.now().timestamp())}"
        mock_meta2 = {
            "cloudinary_public_id": photo2_pub_id,
            "secure_url": f"https://res.cloudinary.com/test-cloud/image/upload/{photo2_pub_id}.jpg",
            "resource_type": "image",
            "format": "jpg",
            "bytes": 307200,
            "width": 1600,
            "height": 900,
            "created_at": datetime.now(timezone.utc).isoformat(),
        }

        with patch("app.api.v1.universes.validate_and_get_resource", return_value=mock_meta2):
            verify2_resp = await client.post(
                f"/api/v1/universes/{slug}/media/verify",
                json={
                    "public_id": photo2_pub_id,
                    "caption": "Second photo caption",
                    "display_order": 1,
                },
                headers=headers,
            )
            assert verify2_resp.status_code == 201
            photo2_id = verify2_resp.json()["id"]

        # 4. Verify public gallery displays both photos
        list_resp = await client.get(f"/api/v1/universes/{slug}/media")
        assert list_resp.status_code == 200
        media_list = list_resp.json()
        assert len(media_list) == 2
        assert media_list[0]["id"] == photo1_id
        assert media_list[1]["id"] == photo2_id

        # 5. Edit Photo 1 caption
        patch_caption_resp = await client.patch(
            f"/api/v1/universes/{slug}/media/{photo1_id}",
            json={"caption": "Updated magical sunset caption"},
            headers=headers,
        )
        assert patch_caption_resp.status_code == 200
        assert patch_caption_resp.json()["caption"] == "Updated magical sunset caption"

        # Verify persistence of edited caption
        list_resp2 = await client.get(f"/api/v1/universes/{slug}/media")
        assert list_resp2.json()[0]["caption"] == "Updated magical sunset caption"

        # 6. Reorder photos (swap display_order)
        reorder_resp = await client.patch(
            f"/api/v1/universes/{slug}/media/reorder",
            json={
                "items": [
                    {"id": photo2_id, "display_order": 0},
                    {"id": photo1_id, "display_order": 1},
                ]
            },
            headers=headers,
        )
        assert reorder_resp.status_code == 200

        # Verify reordered persistence
        list_resp3 = await client.get(f"/api/v1/universes/{slug}/media")
        assert list_resp3.json()[0]["id"] == photo2_id
        assert list_resp3.json()[1]["id"] == photo1_id

        # 7. Delete Photo 1 and verify exact Cloudinary cleanup with resource_type='image'
        with patch("app.crud.universe.delete_cloudinary_resource") as mock_delete:
            mock_delete.return_value = True
            del_resp = await client.delete(
                f"/api/v1/universes/{slug}/media/{photo1_id}",
                headers=headers,
            )
            assert del_resp.status_code == 200
            # Ensure Cloudinary deletion targeted exact public_id with resource_type="image"
            mock_delete.assert_called_once_with(photo1_pub_id, resource_type="image")

        # 8. Verify remaining gallery has only Photo 2
        list_resp4 = await client.get(f"/api/v1/universes/{slug}/media")
        remaining = list_resp4.json()
        assert len(remaining) == 1
        assert remaining[0]["id"] == photo2_id


@pytest.mark.asyncio
async def test_audio_persistence_and_safe_replacement_lifecycle():
    """Verify audio lifecycle: builtin selection, MP3 upload, replacement with old asset cleanup, and removal."""
    transport = ASGITransport(app=app)
    async with AsyncClient(transport=transport, base_url="http://test") as client:
        unique_suffix = secrets.token_hex(4)
        birthday_time = (datetime.now(timezone.utc) + timedelta(days=10)).isoformat()

        # 1. Create universe
        create_resp = await client.post(
            "/api/v1/universes",
            json={
                "recipient_name": f"AudioLifecycle-{unique_suffix}",
                "birthday_date": birthday_time,
                "personal_message": "Audio lifecycle test",
                "sender_name": "Sound Director",
                "theme": "celestial-blush",
            },
        )
        assert create_resp.status_code == 201
        u_data = create_resp.json()
        slug = u_data["public_slug"]
        token = u_data["edit_token"]
        universe_id = u_data["id"]
        headers = {"X-Edit-Token": token}

        # 2. Select built-in music
        builtin_resp = await client.put(
            f"/api/v1/universes/{slug}/audio",
            json={
                "audio_source": "builtin",
                "builtin_track_id": "celestial-blush-waltz",
                "is_enabled": True,
            },
            headers=headers,
        )
        assert builtin_resp.status_code == 200
        audio_state = builtin_resp.json()
        assert audio_state["audio_source"] == "builtin"
        assert audio_state["builtin_track_id"] == "celestial-blush-waltz"
        assert audio_state["is_enabled"] is True
        assert audio_state["audio_url"] is not None

        # Confirm persistence via GET
        get_audio1 = await client.get(f"/api/v1/universes/{slug}/audio")
        assert get_audio1.json()["builtin_track_id"] == "celestial-blush-waltz"

        # 3. Upload personal MP3 Track A
        track_a_pub_id = f"universes/{universe_id}/audio/audio_track_a_{int(datetime.now().timestamp())}"
        mock_meta_a = {
            "cloudinary_public_id": track_a_pub_id,
            "secure_url": f"https://res.cloudinary.com/test-cloud/video/upload/{track_a_pub_id}.mp3",
            "resource_type": "video",
            "format": "mp3",
            "bytes": 2500000,
            "duration": 180.5,
            "created_at": datetime.now(timezone.utc).isoformat(),
        }

        with patch("app.api.v1.universes.validate_and_get_audio_resource", return_value=mock_meta_a):
            verify_a = await client.post(
                f"/api/v1/universes/{slug}/audio/verify",
                json={
                    "public_id": track_a_pub_id,
                    "title": "My Acoustic Serenade",
                    "artist": "Acoustic Duo",
                },
                headers=headers,
            )
            assert verify_a.status_code == 200
            track_a_state = verify_a.json()
            assert track_a_state["audio_source"] == "upload"
            assert track_a_state["title"] == "My Acoustic Serenade"
            assert track_a_state["uploaded_media_id"] is not None

        # 4. Safe Replacement: Upload MP3 Track B to replace Track A
        # Old asset (Track A) must be deleted ONLY AFTER Track B is verified and persisted!
        track_b_pub_id = f"universes/{universe_id}/audio/audio_track_b_{int(datetime.now().timestamp())}"
        mock_meta_b = {
            "cloudinary_public_id": track_b_pub_id,
            "secure_url": f"https://res.cloudinary.com/test-cloud/video/upload/{track_b_pub_id}.mp3",
            "resource_type": "video",
            "format": "mp3",
            "bytes": 3200000,
            "duration": 210.0,
            "created_at": datetime.now(timezone.utc).isoformat(),
        }

        with patch("app.api.v1.universes.validate_and_get_audio_resource", return_value=mock_meta_b), \
             patch("app.api.v1.universes.delete_cloudinary_audio_resource") as mock_del_audio:
            mock_del_audio.return_value = True

            verify_b = await client.post(
                f"/api/v1/universes/{slug}/audio/verify",
                json={
                    "public_id": track_b_pub_id,
                    "title": "Orchestral Suite in G",
                    "artist": "Symphony Orchestra",
                },
                headers=headers,
            )
            assert verify_b.status_code == 200
            track_b_state = verify_b.json()
            assert track_b_state["title"] == "Orchestral Suite in G"

            # Verify that old Track A was deleted from Cloudinary
            mock_del_audio.assert_called_once_with(track_a_pub_id)

        # 5. Safe Replacement: Replace uploaded Track B with built-in music
        # Track B must be cleaned up from Cloudinary and DB only after builtin update succeeds!
        with patch("app.api.v1.universes.delete_cloudinary_audio_resource") as mock_del_b:
            mock_del_b.return_value = True

            switch_builtin_resp = await client.put(
                f"/api/v1/universes/{slug}/audio",
                json={
                    "audio_source": "builtin",
                    "builtin_track_id": "midnight-reverie",
                    "is_enabled": True,
                },
                headers=headers,
            )
            assert switch_builtin_resp.status_code == 200
            assert switch_builtin_resp.json()["builtin_track_id"] == "midnight-reverie"

            # Old Track B Cloudinary asset must be destroyed
            mock_del_b.assert_called_once_with(track_b_pub_id)

        # 6. Disable soundtrack via PUT is_enabled=False
        disable_resp = await client.put(
            f"/api/v1/universes/{slug}/audio",
            json={
                "audio_source": "builtin",
                "builtin_track_id": "midnight-reverie",
                "is_enabled": False,
            },
            headers=headers,
        )
        assert disable_resp.status_code == 200
        assert disable_resp.json()["is_enabled"] is False
        assert disable_resp.json()["audio_url"] is None  # Public page sees no audio_url

        # 7. Remove soundtrack entirely via DELETE /{slug}/audio
        del_audio_resp = await client.delete(
            f"/api/v1/universes/{slug}/audio",
            headers=headers,
        )
        assert del_audio_resp.status_code == 200

        # Verify public audio endpoint shows not configured
        final_get = await client.get(f"/api/v1/universes/{slug}/audio")
        assert final_get.status_code == 200
        assert final_get.json()["is_configured"] is False
        assert final_get.json()["audio_url"] is None


@pytest.mark.asyncio
async def test_audio_replacement_failure_preserves_old_asset():
    """Verify that if new audio verification fails, the existing audio asset is NOT deleted."""
    transport = ASGITransport(app=app)
    async with AsyncClient(transport=transport, base_url="http://test") as client:
        unique_suffix = secrets.token_hex(4)
        birthday_time = (datetime.now(timezone.utc) + timedelta(days=12)).isoformat()

        # Create universe
        create_resp = await client.post(
            "/api/v1/universes",
            json={
                "recipient_name": f"FailPreserve-{unique_suffix}",
                "birthday_date": birthday_time,
                "personal_message": "Preserve test",
                "sender_name": "Sound Lead",
                "theme": "celestial-blush",
            },
        )
        slug = create_resp.json()["public_slug"]
        token = create_resp.json()["edit_token"]
        universe_id = create_resp.json()["id"]
        headers = {"X-Edit-Token": token}

        # Upload initial valid MP3
        pub_id_orig = f"universes/{universe_id}/audio/audio_orig_{int(datetime.now().timestamp())}"
        mock_meta_orig = {
            "cloudinary_public_id": pub_id_orig,
            "secure_url": f"https://res.cloudinary.com/test-cloud/video/upload/{pub_id_orig}.mp3",
            "resource_type": "video",
            "format": "mp3",
            "bytes": 1500000,
            "duration": 120.0,
            "created_at": datetime.now(timezone.utc).isoformat(),
        }

        with patch("app.api.v1.universes.validate_and_get_audio_resource", return_value=mock_meta_orig):
            resp1 = await client.post(
                f"/api/v1/universes/{slug}/audio/verify",
                json={"public_id": pub_id_orig, "title": "Original Track"},
                headers=headers,
            )
            assert resp1.status_code == 200

        # Attempt to verify a broken / malicious replacement that raises ValueError
        with patch("app.api.v1.universes.validate_and_get_audio_resource", side_effect=ValueError("Corrupt audio resource")), \
             patch("app.api.v1.universes.delete_cloudinary_audio_resource") as mock_del:
            fail_resp = await client.post(
                f"/api/v1/universes/{slug}/audio/verify",
                json={"public_id": f"universes/{universe_id}/audio/bad_audio", "title": "Bad Track"},
                headers=headers,
            )
            assert fail_resp.status_code == 400
            # Deletion of original asset must NOT be called
            mock_del.assert_not_called()

        # Verify the original audio is still active and unchanged
        check_audio = await client.get(f"/api/v1/universes/{slug}/audio")
        assert check_audio.json()["title"] == "Original Track"
        assert check_audio.json()["audio_url"] is not None


@pytest.mark.asyncio
async def test_cross_universe_and_unauthorized_rejections():
    """Verify that unauthorized requests and cross-universe modifications are strictly rejected."""
    transport = ASGITransport(app=app)
    async with AsyncClient(transport=transport, base_url="http://test") as client:
        birthday_time = (datetime.now(timezone.utc) + timedelta(days=14)).isoformat()

        # Create Universe A
        res_a = await client.post(
            "/api/v1/universes",
            json={"recipient_name": "Target A", "birthday_date": birthday_time, "theme": "celestial-blush"},
        )
        slug_a = res_a.json()["public_slug"]
        token_a = res_a.json()["edit_token"]
        id_a = res_a.json()["id"]

        # Create Universe B
        res_b = await client.post(
            "/api/v1/universes",
            json={"recipient_name": "Attacker B", "birthday_date": birthday_time, "theme": "celestial-blush"},
        )
        slug_b = res_b.json()["public_slug"]
        token_b = res_b.json()["edit_token"]

        # 1. Add photo to Universe A
        photo_a_pub = f"universes/{id_a}/media/img_a_{int(datetime.now().timestamp())}"
        with patch("app.api.v1.universes.validate_and_get_resource", return_value={
            "cloudinary_public_id": photo_a_pub,
            "secure_url": f"https://res.cloudinary.com/test-cloud/image/upload/{photo_a_pub}.jpg",
            "resource_type": "image",
            "format": "jpg",
            "bytes": 1000,
            "width": 100,
            "height": 100,
        }):
            p_resp = await client.post(
                f"/api/v1/universes/{slug_a}/media/verify",
                json={"public_id": photo_a_pub, "caption": "A's photo"},
                headers={"X-Edit-Token": token_a},
            )
            photo_a_id = p_resp.json()["id"]

        # 2. Token B attempts to delete Universe A's photo -> 403 Forbidden
        del_attempt = await client.delete(
            f"/api/v1/universes/{slug_a}/media/{photo_a_id}",
            headers={"X-Edit-Token": token_b},
        )
        assert del_attempt.status_code == 403

        # 3. Request without token -> 401 Unauthorized
        no_token_attempt = await client.delete(
            f"/api/v1/universes/{slug_a}/media/{photo_a_id}",
        )
        assert no_token_attempt.status_code == 401

        # 4. Token B attempts to update Universe A's audio -> 403 Forbidden
        audio_attempt = await client.put(
            f"/api/v1/universes/{slug_a}/audio",
            json={"audio_source": "builtin", "builtin_track_id": "celestial-blush-waltz"},
            headers={"X-Edit-Token": token_b},
        )
        assert audio_attempt.status_code == 403


@pytest.mark.asyncio
async def test_orphaned_media_cleanup_utility():
    """Verify administrative orphaned media cleanup dry-run and execution logic."""
    now_utc = datetime.now(timezone.utc)
    old_timestamp = (now_utc - timedelta(hours=48)).strftime("%Y-%m-%dT%H:%M:%SZ")
    recent_timestamp = (now_utc - timedelta(hours=1)).strftime("%Y-%m-%dT%H:%M:%SZ")

    mock_cloudinary_images = [
        # Registered asset (should not be deleted)
        {"public_id": "universes/active-id/media/active_img", "created_at": old_timestamp, "bytes": 102400},
        # Orphaned asset older than 24h (should be targeted)
        {"public_id": "universes/abandoned-id/media/orphan_img", "created_at": old_timestamp, "bytes": 204800},
        # In-flight upload (<24h) (should be skipped)
        {"public_id": "universes/recent-id/media/recent_img", "created_at": recent_timestamp, "bytes": 51200},
    ]

    mock_cloudinary_videos = [
        # Orphaned audio asset older than 24h
        {"public_id": "universes/abandoned-id/audio/orphan_audio", "created_at": old_timestamp, "bytes": 1048576},
    ]

    registered_set = {"universes/active-id/media/active_img"}

    with patch("app.scripts.cleanup_orphaned_media.get_registered_media_public_ids", return_value=registered_set), \
         patch("app.scripts.cleanup_orphaned_media.scan_cloudinary_assets") as mock_scan, \
         patch("cloudinary.uploader.destroy") as mock_destroy:

        def scan_side_effect(resource_type, **kwargs):
            if resource_type == "image":
                return mock_cloudinary_images
            return mock_cloudinary_videos

        mock_scan.side_effect = scan_side_effect
        mock_destroy.return_value = {"result": "ok"}

        # 1. Test Dry Run (Default mode)
        dry_run_results = await run_cleanup(age_hours=24.0, execute=False)
        assert dry_run_results["orphaned_count"] == 2
        assert dry_run_results["deleted_count"] == 0  # No deletion executed
        mock_destroy.assert_not_called()

        # 2. Test Live Execution Mode (--execute)
        exec_results = await run_cleanup(age_hours=24.0, execute=True)
        assert exec_results["orphaned_count"] == 2
        assert exec_results["deleted_count"] == 2
        assert mock_destroy.call_count == 2
        # Verify exact public_id and matching resource_type were supplied
        mock_destroy.assert_any_call("universes/abandoned-id/media/orphan_img", resource_type="image")
        mock_destroy.assert_any_call("universes/abandoned-id/audio/orphan_audio", resource_type="video")
