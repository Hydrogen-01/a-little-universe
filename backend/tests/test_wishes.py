"""Comprehensive Test Suite for Anonymous Birthday Wishes (Phase 5.1).

Covers all 16 required test scenarios:
1. Named wish creation
2. Anonymous wish creation
3. Missing universe (404)
4. Disabled wish submissions (403)
5. Invalid message (< 2 chars -> 400/422)
6. Oversized message (> 1000 chars -> 400/422)
7. Invalid identity mode & anonymous display name coercion
8. Unauthorized creator moderation (401/403)
9. Authorized approval (published status & published_at timestamp)
10. Authorized rejection (rejected status)
11. Hidden wish not appearing publicly
12. Pending wish not appearing publicly
13. Anonymous identity leakage prevention (zero PII in public response)
14. XSS payload sanitization (strips script and markup)
15. Rate-limit behavior (429 Too Many Requests)
16. Deletion and cascade integrity (universe deletion cascades to wishes)
+ SQLite Alembic migration upgrade/downgrade test.
"""

import pytest
import pytest_asyncio
import asyncio
import secrets
from datetime import datetime, timezone, timedelta
from unittest.mock import patch
from httpx import AsyncClient, ASGITransport

from app.main import app
from app.database import init_db, engine
from app.services.rate_limiter import wish_rate_limiter


@pytest_asyncio.fixture(autouse=True)
async def setup_database(request):
    """Ensure database schema exists, reset rate limiter, and recycle connections between test runs."""
    wish_rate_limiter.reset()
    if "sqlite" not in request.node.name and "boundary_checks" not in request.node.name:
        await init_db()
    yield
    if "sqlite" not in request.node.name and "boundary_checks" not in request.node.name:
        await engine.dispose()


@pytest.mark.asyncio
async def test_wishes_comprehensive_lifecycle():
    """Verify end-to-end wish submission, privacy, moderation, and cascade lifecycle."""
    transport = ASGITransport(app=app)
    async with AsyncClient(transport=transport, base_url="http://test") as client:
        unique_id = secrets.token_hex(4)
        birthday_time = (datetime.now(timezone.utc) + timedelta(days=15)).isoformat()
        create_payload = {
            "recipient_name": f"WishTest-{unique_id}",
            "birthday_date": birthday_time,
            "personal_message": "Testing community wishes feature",
            "sender_name": "Wish Organizer",
            "theme": "celestial-blush",
        }

        # Setup: Create target universe
        u_resp = await client.post("/api/v1/universes", json=create_payload)
        assert u_resp.status_code == 201
        u_data = u_resp.json()
        slug = u_data["public_slug"]
        token = u_data["edit_token"]

        try:
            # -------------------------------------------------------------
            # Test 1: Named wish creation
            # -------------------------------------------------------------
            named_payload = {
                "message": "Happy Birthday Kuheli! Wishing you sunshine, laughter, and starry dreams.",
                "display_name": "Rohan Sharma (Roommate)",
                "is_anonymous": False,
            }
            named_resp = await client.post(f"/api/v1/universes/{slug}/wishes", json=named_payload)
            assert named_resp.status_code == 201
            named_data = named_resp.json()
            named_wish_id = named_data["wish_id"]
            named_draft_token = named_data["draft_token"]
            assert named_data["publication_status"] == "pending_approval"
            assert named_data["display_name"] == "Rohan Sharma (Roommate)"
            assert named_data["is_anonymous"] is False
            assert "draft_token" in named_data

            # -------------------------------------------------------------
            # Test 2: Anonymous wish creation
            # -------------------------------------------------------------
            anon_payload = {
                "message": "A gentle star wish for your special day. May peace always surround you.",
                "display_name": "Secret Person",  # Should be stripped because is_anonymous is True
                "is_anonymous": True,
            }
            anon_resp = await client.post(f"/api/v1/universes/{slug}/wishes", json=anon_payload)
            assert anon_resp.status_code == 201
            anon_data = anon_resp.json()
            anon_wish_id = anon_data["wish_id"]
            assert anon_data["publication_status"] == "pending_approval"
            assert anon_data["is_anonymous"] is True
            assert anon_data["display_name"] is None  # Name stripped

            # -------------------------------------------------------------
            # Test 3: Missing universe (404)
            # -------------------------------------------------------------
            missing_resp = await client.post(
                "/api/v1/universes/non-existent-universe-slug-9999/wishes",
                json=named_payload,
            )
            assert missing_resp.status_code == 404

            # -------------------------------------------------------------
            # Test 5: Invalid message (too short / empty)
            # -------------------------------------------------------------
            short_resp = await client.post(
                f"/api/v1/universes/{slug}/wishes",
                json={"message": " ", "is_anonymous": False, "display_name": "User"},
            )
            assert short_resp.status_code in (400, 422)

            # -------------------------------------------------------------
            # Test 6: Oversized message (> 1000 characters)
            # -------------------------------------------------------------
            oversized_resp = await client.post(
                f"/api/v1/universes/{slug}/wishes",
                json={"message": "A" * 1005, "is_anonymous": False, "display_name": "User"},
            )
            assert oversized_resp.status_code in (400, 422)

            # -------------------------------------------------------------
            # Test 11 & 12: Pending & Unapproved wishes NOT appearing on public wall
            # -------------------------------------------------------------
            wall_initial = await client.get(f"/api/v1/universes/{slug}/wishes")
            assert wall_initial.status_code == 200
            wall_data = wall_initial.json()
            assert wall_data["total_count"] == 0
            assert len(wall_data["items"]) == 0
            assert wall_data["allow_wishes"] is True

            # Public single GET on unapproved wish without draft token returns 404
            pub_single_unauth = await client.get(f"/api/v1/universes/{slug}/wishes/{named_wish_id}")
            assert pub_single_unauth.status_code == 404

            # Contributor with valid draft token CAN preview their pending wish
            contrib_preview = await client.get(
                f"/api/v1/universes/{slug}/wishes/{named_wish_id}",
                headers={"X-Wish-Draft-Token": named_draft_token},
            )
            assert contrib_preview.status_code == 200

            # -------------------------------------------------------------
            # Test 8: Unauthorized creator moderation (401 / 403)
            # -------------------------------------------------------------
            unauth_mod = await client.get(f"/api/v1/universes/{slug}/creator/wishes")
            assert unauth_mod.status_code == 401

            forbidden_mod = await client.get(
                f"/api/v1/universes/{slug}/creator/wishes",
                headers={"X-Edit-Token": "invalid_fake_edit_token_123"},
            )
            assert forbidden_mod.status_code == 403

            # -------------------------------------------------------------
            # Test Creator moderation view (Pending Queue)
            # -------------------------------------------------------------
            creator_list = await client.get(
                f"/api/v1/universes/{slug}/creator/wishes",
                headers={"X-Edit-Token": token},
            )
            assert creator_list.status_code == 200
            c_data = creator_list.json()
            assert c_data["total_count"] == 2
            assert c_data["pending_count"] == 2
            assert c_data["published_count"] == 0

            # -------------------------------------------------------------
            # Test 9: Authorized approval
            # -------------------------------------------------------------
            approve_resp = await client.patch(
                f"/api/v1/universes/{slug}/creator/wishes/{named_wish_id}",
                headers={"X-Edit-Token": token},
                json={"publication_status": "published"},
            )
            assert approve_resp.status_code == 200
            approved_wish = approve_resp.json()
            assert approved_wish["publication_status"] == "published"
            assert approved_wish["published_at"] is not None

            # Approve the anonymous wish too
            await client.patch(
                f"/api/v1/universes/{slug}/creator/wishes/{anon_wish_id}",
                headers={"X-Edit-Token": token},
                json={"publication_status": "published"},
            )

            # -------------------------------------------------------------
            # Test 13: Anonymous identity leakage prevention on public wall
            # -------------------------------------------------------------
            wall_after = await client.get(f"/api/v1/universes/{slug}/wishes")
            assert wall_after.status_code == 200
            wall_items = wall_after.json()["items"]
            assert len(wall_items) == 2

            # Find named wish and anonymous wish in public output
            named_item = next(w for w in wall_items if w["id"] == named_wish_id)
            anon_item = next(w for w in wall_items if w["id"] == anon_wish_id)

            # Named wish displays contributor's chosen name
            assert named_item["display_name"] == "Rohan Sharma (Roommate)"
            assert named_item["is_anonymous"] is False

            # Anonymous wish displays a romantic celestial pseudonym, NEVER "Secret Person"
            assert anon_item["is_anonymous"] is True
            assert anon_item["display_name"] in (
                "A Kind Soul",
                "A Star Gazer",
                "A Dear Friend",
                "A Cosmic Well-Wisher",
                "A Guiding Star",
                "A Gentle Comet",
            )
            assert "Secret Person" not in str(anon_item)
            assert "draft_token" not in str(anon_item)
            assert "token_hash" not in str(anon_item)

            # -------------------------------------------------------------
            # Test 10: Authorized rejection
            # -------------------------------------------------------------
            reject_resp = await client.patch(
                f"/api/v1/universes/{slug}/creator/wishes/{named_wish_id}",
                headers={"X-Edit-Token": token},
                json={"publication_status": "rejected"},
            )
            assert reject_resp.status_code == 200
            assert reject_resp.json()["publication_status"] == "rejected"

            # Rejected wish drops off the public wall immediately
            wall_reject = await client.get(f"/api/v1/universes/{slug}/wishes")
            assert wall_reject.json()["total_count"] == 1
            assert named_wish_id not in [w["id"] for w in wall_reject.json()["items"]]

            # -------------------------------------------------------------
            # Test 11: Hidden wish not appearing publicly
            # -------------------------------------------------------------
            hide_resp = await client.patch(
                f"/api/v1/universes/{slug}/creator/wishes/{anon_wish_id}",
                headers={"X-Edit-Token": token},
                json={"publication_status": "hidden"},
            )
            assert hide_resp.status_code == 200
            assert hide_resp.json()["publication_status"] == "hidden"

            wall_hidden = await client.get(f"/api/v1/universes/{slug}/wishes")
            assert wall_hidden.json()["total_count"] == 0

            # -------------------------------------------------------------
            # Test 4: Disabled wish submissions
            # -------------------------------------------------------------
            toggle_resp = await client.patch(
                f"/api/v1/universes/{slug}/creator/wishes/toggle-submissions",
                headers={"X-Edit-Token": token},
                json={"allow_wishes": False},
            )
            assert toggle_resp.status_code == 200
            assert toggle_resp.json()["allow_wishes"] is False

            # Submitting when disabled raises 403 Forbidden
            disabled_post = await client.post(
                f"/api/v1/universes/{slug}/wishes",
                json={
                    "message": "Attempting to post when disabled",
                    "display_name": "Blocked User",
                    "is_anonymous": False,
                },
            )
            assert disabled_post.status_code == 403
            assert "disabled" in disabled_post.json()["detail"].lower()

            # Re-enable submissions
            await client.patch(
                f"/api/v1/universes/{slug}/creator/wishes/toggle-submissions",
                headers={"X-Edit-Token": token},
                json={"allow_wishes": True},
            )

            # -------------------------------------------------------------
            # Test 14: XSS payload sanitization
            # -------------------------------------------------------------
            xss_payload = {
                "message": "<script>alert('pwned')</script>Happy Birthday! <img src=x onerror=alert(1)>",
                "display_name": "<b>Hacker</b> <script>steal()</script>",
                "is_anonymous": False,
            }
            xss_resp = await client.post(f"/api/v1/universes/{slug}/wishes", json=xss_payload)
            assert xss_resp.status_code == 201
            xss_data = xss_resp.json()
            # Verify script blocks and tags are completely stripped
            assert "<script>" not in xss_data["message"]
            assert "alert('pwned')" not in xss_data["message"]
            assert "<img" not in xss_data["message"]
            assert "Happy Birthday!" in xss_data["message"]
            assert "<script>" not in xss_data["display_name"]
            assert "Hacker" in xss_data["display_name"]

            # -------------------------------------------------------------
            # Test 15: Rate limiting behavior (429 Too Many Requests)
            # -------------------------------------------------------------
            # Max 10 requests allowed within 60s window; burst 14 concurrent requests
            rapid_tasks = [
                client.post(
                    f"/api/v1/universes/{slug}/wishes",
                    json={"message": f"Rapid wish {i}", "is_anonymous": True},
                )
                for i in range(14)
            ]
            rapid_responses = await asyncio.gather(*rapid_tasks)
            throttled = [r for r in rapid_responses if r.status_code == 429]
            assert len(throttled) > 0, "Expected at least one request to be throttled with 429"
            for r in throttled:
                assert "Retry-After" in r.headers

        finally:
            # -------------------------------------------------------------
            # Test 16: Cascade Deletion & Related-Record Integrity
            # -------------------------------------------------------------
            del_resp = await client.delete(
                f"/api/v1/universes/{slug}",
                headers={"X-Edit-Token": token},
            )
            assert del_resp.status_code == 200

            # Verify universe and its wishes are completely gone (404)
            check_gone = await client.get(f"/api/v1/universes/{slug}/wishes")
            assert check_gone.status_code == 404


@pytest.mark.asyncio
async def test_wish_media_attachments_and_isolation():
    """Verify wish media upload signatures, verification, limits, cross-ownership rejection, and isolation."""
    from unittest.mock import patch

    transport = ASGITransport(app=app)
    async with AsyncClient(transport=transport, base_url="http://test") as client:
        unique_id = secrets.token_hex(4)
        birthday_time = (datetime.now(timezone.utc) + timedelta(days=20)).strftime("%Y-%m-%d")
        create_payload = {
            "recipient_name": f"MediaTest-{unique_id}",
            "birthday_date": birthday_time,
            "personal_message": "Testing community wishes media attachments",
            "sender_name": "Media Tester",
            "theme": "rose-quartz",
        }

        # 1. Create target universe
        u_resp = await client.post("/api/v1/universes", json=create_payload)
        assert u_resp.status_code == 201
        u_data = u_resp.json()
        slug = u_data["public_slug"]
        token = u_data["edit_token"]
        universe_id = u_data["id"]

        try:
            # 2. Submit a wish
            w_resp = await client.post(
                f"/api/v1/universes/{slug}/wishes",
                json={
                    "message": "Here is a memory photo and a sweet voice note for you!",
                    "display_name": "Ananya Roy",
                    "is_anonymous": False,
                },
            )
            assert w_resp.status_code == 201
            w_data = w_resp.json()
            wish_id = w_data["wish_id"]
            draft_token = w_data["draft_token"]

            # 3. Test Signature Generation
            # A. Missing draft token -> 401
            sig_unauth = await client.post(
                f"/api/v1/universes/{slug}/wishes/{wish_id}/media/signature",
                json={"media_type": "photo", "file_size_bytes": 1000000, "mime_type": "image/jpeg"},
            )
            assert sig_unauth.status_code == 401

            # B. Invalid draft token -> 403
            sig_forbidden = await client.post(
                f"/api/v1/universes/{slug}/wishes/{wish_id}/media/signature",
                headers={"X-Wish-Draft-Token": "wish_tok_invalid123"},
                json={"media_type": "photo", "file_size_bytes": 1000000, "mime_type": "image/jpeg"},
            )
            assert sig_forbidden.status_code == 403

            # C. Invalid MIME type -> 400
            sig_bad_mime = await client.post(
                f"/api/v1/universes/{slug}/wishes/{wish_id}/media/signature",
                headers={"X-Wish-Draft-Token": draft_token},
                json={"media_type": "photo", "file_size_bytes": 1000000, "mime_type": "image/gif"},
            )
            assert sig_bad_mime.status_code == 400
            assert "unsupported" in sig_bad_mime.json()["detail"].lower()

            # D. Oversized file (> 10MB) -> 422 or 400
            sig_oversize = await client.post(
                f"/api/v1/universes/{slug}/wishes/{wish_id}/media/signature",
                headers={"X-Wish-Draft-Token": draft_token},
                json={"media_type": "photo", "file_size_bytes": 15 * 1024 * 1024, "mime_type": "image/jpeg"},
            )
            assert sig_oversize.status_code in (400, 422)

            # E. Valid Photo Signature Request -> 200
            photo_sig_resp = await client.post(
                f"/api/v1/universes/{slug}/wishes/{wish_id}/media/signature",
                headers={"X-Wish-Draft-Token": draft_token},
                json={"media_type": "photo", "file_size_bytes": 2 * 1024 * 1024, "mime_type": "image/jpeg"},
            )
            assert photo_sig_resp.status_code == 200
            photo_sig_data = photo_sig_resp.json()
            assert "signature" in photo_sig_data
            assert photo_sig_data["resource_type"] == "image"
            assert f"universes/{universe_id}/wishes/{wish_id}/media" == photo_sig_data["folder"]

            # F. Valid Voice Note Signature Request -> 200
            voice_sig_resp = await client.post(
                f"/api/v1/universes/{slug}/wishes/{wish_id}/media/signature",
                headers={"X-Wish-Draft-Token": draft_token},
                json={"media_type": "audio", "file_size_bytes": 1 * 1024 * 1024, "mime_type": "audio/webm"},
            )
            assert voice_sig_resp.status_code == 200
            voice_sig_data = voice_sig_resp.json()
            assert voice_sig_data["resource_type"] == "video"

            # 4. Test Verification & Attachment (Mocking Cloudinary Admin API)
            valid_photo_public_id = f"universes/{universe_id}/wishes/{wish_id}/media/photo_test_1"
            valid_voice_public_id = f"universes/{universe_id}/wishes/{wish_id}/media/audio_test_1"
            cross_univ_public_id = "universes/00000000-0000-0000-0000-000000000000/wishes/fake/media/photo_hacked"

            # A. Cross-universe public_id -> 403 Forbidden
            cross_resp = await client.post(
                f"/api/v1/universes/{slug}/wishes/{wish_id}/media/verify",
                headers={"X-Wish-Draft-Token": draft_token},
                json={
                    "public_id": cross_univ_public_id,
                    "media_type": "photo",
                    "url": "https://res.cloudinary.com/test/image/upload/v1/hacked.jpg",
                    "file_size_bytes": 100000,
                },
            )
            assert cross_resp.status_code == 403

            # B. Valid Photo Verification
            mock_photo_resource = {
                "public_id": valid_photo_public_id,
                "secure_url": f"https://res.cloudinary.com/test/image/upload/{valid_photo_public_id}.jpg",
                "resource_type": "image",
                "format": "jpg",
                "bytes": 204800,
                "created_at": "2026-11-16T12:00:00Z",
            }

            with patch("cloudinary.api.resource", return_value=mock_photo_resource):
                verify_photo_resp = await client.post(
                    f"/api/v1/universes/{slug}/wishes/{wish_id}/media/verify",
                    headers={"X-Wish-Draft-Token": draft_token},
                    json={
                        "public_id": valid_photo_public_id,
                        "media_type": "photo",
                        "url": mock_photo_resource["secure_url"],
                        "file_size_bytes": 204800,
                    },
                )
                assert verify_photo_resp.status_code == 201
                photo_media_data = verify_photo_resp.json()
                photo_media_id = photo_media_data["id"]
                assert photo_media_data["media_type"] == "photo"
                assert photo_media_data["url"] == mock_photo_resource["secure_url"]

            # C. Voice note exceeding 60-second cap
            # 1. Client payload > 60s rejected by Pydantic schema validation (422)
            long_voice_schema_resp = await client.post(
                f"/api/v1/universes/{slug}/wishes/{wish_id}/media/verify",
                headers={"X-Wish-Draft-Token": draft_token},
                json={
                    "public_id": valid_voice_public_id,
                    "media_type": "audio",
                    "url": "https://res.cloudinary.com/test.webm",
                    "file_size_bytes": 500000,
                    "duration_seconds": 75,
                },
            )
            assert long_voice_schema_resp.status_code == 422

            # 2. Cloudinary resource duration > 60s rejected by service (400)
            mock_long_voice = {
                "public_id": valid_voice_public_id,
                "secure_url": f"https://res.cloudinary.com/test/video/upload/{valid_voice_public_id}.webm",
                "resource_type": "video",
                "format": "webm",
                "bytes": 500000,
                "duration": 75.4,  # Over 60s
                "created_at": "2026-11-16T12:05:00Z",
            }
            with patch("cloudinary.api.resource", return_value=mock_long_voice):
                long_voice_resp = await client.post(
                    f"/api/v1/universes/{slug}/wishes/{wish_id}/media/verify",
                    headers={"X-Wish-Draft-Token": draft_token},
                    json={
                        "public_id": valid_voice_public_id,
                        "media_type": "audio",
                        "url": mock_long_voice["secure_url"],
                        "file_size_bytes": 500000,
                    },
                )
                assert long_voice_resp.status_code == 400
                assert "exceeds" in long_voice_resp.json()["detail"].lower()

            # D. Valid Voice Note Verification (<= 60s)
            mock_valid_voice = {
                "public_id": valid_voice_public_id,
                "secure_url": f"https://res.cloudinary.com/test/video/upload/{valid_voice_public_id}.webm",
                "resource_type": "video",
                "format": "webm",
                "bytes": 350000,
                "duration": 42.1,
                "created_at": "2026-11-16T12:06:00Z",
            }
            with patch("cloudinary.api.resource", return_value=mock_valid_voice):
                verify_voice_resp = await client.post(
                    f"/api/v1/universes/{slug}/wishes/{wish_id}/media/verify",
                    headers={"X-Wish-Draft-Token": draft_token},
                    json={
                        "public_id": valid_voice_public_id,
                        "media_type": "audio",
                        "url": mock_valid_voice["secure_url"],
                        "file_size_bytes": 350000,
                        "duration_seconds": 42,
                    },
                )
                assert verify_voice_resp.status_code == 201
                voice_media_data = verify_voice_resp.json()
                voice_media_id = voice_media_data["id"]
                assert voice_media_data["duration_seconds"] == 42
                assert voice_media_data["media_type"] == "audio"

            # 5. Verify Creator and Contributor View of Attached Media
            # Single wish view via draft token includes both attachments
            single_resp = await client.get(
                f"/api/v1/universes/{slug}/wishes/{wish_id}",
                headers={"X-Wish-Draft-Token": draft_token},
            )
            assert single_resp.status_code == 200
            single_media = single_resp.json()["media"]
            assert len(single_media) == 2
            assert {m["media_type"] for m in single_media} == {"photo", "audio"}

            # Creator moderation list includes both attachments with full metadata
            creator_list_resp = await client.get(
                f"/api/v1/universes/{slug}/creator/wishes",
                headers={"X-Edit-Token": token},
            )
            assert creator_list_resp.status_code == 200
            creator_item = next(w for w in creator_list_resp.json()["items"] if w["id"] == wish_id)
            assert len(creator_item["media"]) == 2

            # 6. Delete Attached Photo via Contributor Draft Token
            with patch("cloudinary.uploader.destroy", return_value={"result": "ok"}):
                del_media_resp = await client.delete(
                    f"/api/v1/universes/{slug}/wishes/{wish_id}/media/{photo_media_id}",
                    headers={"X-Wish-Draft-Token": draft_token},
                )
                assert del_media_resp.status_code == 200
                assert del_media_resp.json()["status"] == "deleted"

            # After deletion, only the voice note remains
            check_del = await client.get(
                f"/api/v1/universes/{slug}/wishes/{wish_id}",
                headers={"X-Wish-Draft-Token": draft_token},
            )
            assert len(check_del.json()["media"]) == 1
            assert check_del.json()["media"][0]["media_type"] == "audio"

            # 7. Approve Wish and Verify Public Presentation
            approve_resp = await client.patch(
                f"/api/v1/universes/{slug}/creator/wishes/{wish_id}",
                headers={"X-Edit-Token": token},
                json={"publication_status": "published"},
            )
            assert approve_resp.status_code == 200

            public_wall = await client.get(f"/api/v1/universes/{slug}/wishes")
            assert public_wall.status_code == 200
            published_wish = public_wall.json()["items"][0]
            assert len(published_wish["media"]) == 1
            assert published_wish["media"][0]["id"] == voice_media_id
            assert published_wish["media"][0]["duration_seconds"] == 42

            # 8. Media Isolation Guarantee Check:
            # Confirm that creator photo endpoint returns 0 photos (wishes media never leaks into creator gallery)
            creator_photos_resp = await client.get(f"/api/v1/universes/{slug}/media")
            assert creator_photos_resp.status_code == 200
            assert len(creator_photos_resp.json()) == 0

        finally:
            # Clean up universe (cascades to wishes and wish_media)
            with patch("cloudinary.uploader.destroy", return_value={"result": "ok"}):
                with patch("cloudinary.api.delete_resources_by_prefix", return_value={"deleted": {}}):
                    await client.delete(
                        f"/api/v1/universes/{slug}",
                        headers={"X-Edit-Token": token},
                    )


@pytest.mark.asyncio
async def test_phase_5_2_1_audio_compatibility_and_uploads():
    """Phase 5.2.1: Comprehensive Regression Tests for Audio Compatibility and Uploads.
    
    Verifies all 14 specified audio scenarios:
    1. audio/webm;codecs=opus acceptance in signature and verification
    2. WebM/Opus recording upload and verification
    3. MP3 upload
    4. M4A upload
    5. WAV upload
    6. Unsupported MIME rejection
    7. Files > 10MB rejection
    8. Audio > 60s rejection
    9. Empty or 0-duration audio rejection
    10. Duplicate audio attachment rejection (max 1 audio per wish)
    11. Audio replacement and deletion
    12. Cross-wish and cross-universe ownership rejection
    13. Cloudinary cleanup after deleted upload
    14. Media isolation from creator gallery and soundtrack
    """
    from unittest.mock import patch
    from app.services.wish_media_service import normalize_mime_type

    # Unit checks for MIME normalization
    assert normalize_mime_type("audio/webm;codecs=opus") == "audio/webm"
    assert normalize_mime_type("audio/webm; codecs=opus") == "audio/webm"
    assert normalize_mime_type('audio/webm;codecs="opus"') == "audio/webm"
    assert normalize_mime_type("AUDIO/MPEG ; charset=utf-8") == "audio/mpeg"
    assert normalize_mime_type("audio/x-m4a") == "audio/x-m4a"
    assert normalize_mime_type("") == ""

    transport = ASGITransport(app=app)
    async with AsyncClient(transport=transport, base_url="http://test") as client:
        unique_id = secrets.token_hex(4)
        birthday_time = (datetime.now(timezone.utc) + timedelta(days=20)).strftime("%Y-%m-%d")

        # 1. Create test universe
        create_resp = await client.post(
            "/api/v1/universes",
            json={
                "recipient_name": f"Riya-{unique_id}",
                "birthday_date": birthday_time,
                "personal_message": "Audio compatibility testing universe",
                "sender_name": "Dev",
                "theme": "celestial-blush",
            },
        )
        assert create_resp.status_code == 201
        univ_data = create_resp.json()
        slug = univ_data["public_slug"]
        token = univ_data["edit_token"]
        universe_id = univ_data["id"]

        try:
            # 2. Submit test wish
            wish_resp = await client.post(
                f"/api/v1/universes/{slug}/wishes",
                json={
                    "message": "Happy Birthday Riya! Sing loud under the stars!",
                    "is_anonymous": False,
                    "display_name": "Dev",
                },
            )
            assert wish_resp.status_code == 201
            wish_data = wish_resp.json()
            wish_id = wish_data["wish_id"]
            draft_token = wish_data["draft_token"]

            # Scenario 1: audio/webm;codecs=opus in signature request
            sig_opus_resp = await client.post(
                f"/api/v1/universes/{slug}/wishes/{wish_id}/media/signature",
                headers={"X-Wish-Draft-Token": draft_token},
                json={"media_type": "audio", "file_size_bytes": 500000, "mime_type": "audio/webm;codecs=opus"},
            )
            assert sig_opus_resp.status_code == 200
            sig_opus_data = sig_opus_resp.json()
            assert sig_opus_data["resource_type"] == "video"
            assert sig_opus_data["folder"] == f"universes/{universe_id}/wishes/{wish_id}/media"

            # Scenario 2: WebM/Opus verification (Cloudinary returns format='webm', resource_type='video')
            public_id_opus = f"universes/{universe_id}/wishes/{wish_id}/media/audio_opus_1"
            mock_opus_resource = {
                "public_id": public_id_opus,
                "secure_url": f"https://res.cloudinary.com/test/video/upload/{public_id_opus}.webm",
                "resource_type": "video",
                "format": "webm",
                "bytes": 500000,
                "duration": 30.0,
                "created_at": "2026-11-16T12:00:00Z",
            }
            with patch("cloudinary.api.resource", return_value=mock_opus_resource):
                verify_opus = await client.post(
                    f"/api/v1/universes/{slug}/wishes/{wish_id}/media/verify",
                    headers={"X-Wish-Draft-Token": draft_token},
                    json={
                        "public_id": public_id_opus,
                        "media_type": "audio",
                        "url": mock_opus_resource["secure_url"],
                        "file_size_bytes": 500000,
                        "duration_seconds": 30,
                    },
                )
                assert verify_opus.status_code == 201
                opus_media = verify_opus.json()
                assert opus_media["media_type"] == "audio"
                assert opus_media["duration_seconds"] == 30
                opus_media_id = opus_media["id"]

            # Scenario 10: Duplicate audio attachment rejection (enforcing max 1 audio per wish)
            dup_sig = await client.post(
                f"/api/v1/universes/{slug}/wishes/{wish_id}/media/signature",
                headers={"X-Wish-Draft-Token": draft_token},
                json={"media_type": "audio", "file_size_bytes": 400000, "mime_type": "audio/mp3"},
            )
            assert dup_sig.status_code == 400
            assert "maximum limit of 1 voice note" in dup_sig.json()["detail"].lower()

            # Scenario 11 & 13: Audio replacement and deletion + Cloudinary cleanup
            with patch("cloudinary.uploader.destroy", return_value={"result": "ok"}) as mock_destroy:
                del_resp = await client.delete(
                    f"/api/v1/universes/{slug}/wishes/{wish_id}/media/{opus_media_id}",
                    headers={"X-Wish-Draft-Token": draft_token},
                )
                assert del_resp.status_code == 200
                assert del_resp.json()["status"] == "deleted"
                mock_destroy.assert_called_once()

            # Confirm voice slot is freed
            wish_check = await client.get(
                f"/api/v1/universes/{slug}/wishes/{wish_id}",
                headers={"X-Wish-Draft-Token": draft_token},
            )
            assert len(wish_check.json()["media"]) == 0

            # Scenario 3: MP3 upload
            sig_mp3 = await client.post(
                f"/api/v1/universes/{slug}/wishes/{wish_id}/media/signature",
                headers={"X-Wish-Draft-Token": draft_token},
                json={"media_type": "audio", "file_size_bytes": 1024 * 1024, "mime_type": "audio/mpeg"},
            )
            assert sig_mp3.status_code == 200
            public_id_mp3 = f"universes/{universe_id}/wishes/{wish_id}/media/audio_mp3"
            mock_mp3_res = {
                "public_id": public_id_mp3,
                "secure_url": f"https://res.cloudinary.com/test/video/upload/{public_id_mp3}.mp3",
                "resource_type": "video",
                "format": "mp3",
                "bytes": 1024 * 1024,
                "duration": 48.0,
                "created_at": "2026-11-16T12:05:00Z",
            }
            with patch("cloudinary.api.resource", return_value=mock_mp3_res):
                verify_mp3 = await client.post(
                    f"/api/v1/universes/{slug}/wishes/{wish_id}/media/verify",
                    headers={"X-Wish-Draft-Token": draft_token},
                    json={
                        "public_id": public_id_mp3,
                        "media_type": "audio",
                        "url": mock_mp3_res["secure_url"],
                        "file_size_bytes": 1024 * 1024,
                        "duration_seconds": 48,
                    },
                )
                assert verify_mp3.status_code == 201
                mp3_id = verify_mp3.json()["id"]

            with patch("cloudinary.uploader.destroy", return_value={"result": "ok"}):
                await client.delete(
                    f"/api/v1/universes/{slug}/wishes/{wish_id}/media/{mp3_id}",
                    headers={"X-Wish-Draft-Token": draft_token},
                )

            # Scenario 4: M4A upload
            sig_m4a = await client.post(
                f"/api/v1/universes/{slug}/wishes/{wish_id}/media/signature",
                headers={"X-Wish-Draft-Token": draft_token},
                json={"media_type": "audio", "file_size_bytes": 800000, "mime_type": "audio/m4a"},
            )
            assert sig_m4a.status_code == 200
            public_id_m4a = f"universes/{universe_id}/wishes/{wish_id}/media/audio_m4a"
            mock_m4a_res = {
                "public_id": public_id_m4a,
                "secure_url": f"https://res.cloudinary.com/test/video/upload/{public_id_m4a}.m4a",
                "resource_type": "video",
                "format": "m4a",
                "bytes": 800000,
                "duration": 22.0,
                "created_at": "2026-11-16T12:10:00Z",
            }
            with patch("cloudinary.api.resource", return_value=mock_m4a_res):
                verify_m4a = await client.post(
                    f"/api/v1/universes/{slug}/wishes/{wish_id}/media/verify",
                    headers={"X-Wish-Draft-Token": draft_token},
                    json={
                        "public_id": public_id_m4a,
                        "media_type": "audio",
                        "url": mock_m4a_res["secure_url"],
                        "file_size_bytes": 800000,
                        "duration_seconds": 22,
                    },
                )
                assert verify_m4a.status_code == 201
                m4a_id = verify_m4a.json()["id"]

            with patch("cloudinary.uploader.destroy", return_value={"result": "ok"}):
                await client.delete(
                    f"/api/v1/universes/{slug}/wishes/{wish_id}/media/{m4a_id}",
                    headers={"X-Wish-Draft-Token": draft_token},
                )

            # Scenario 5: WAV upload
            sig_wav = await client.post(
                f"/api/v1/universes/{slug}/wishes/{wish_id}/media/signature",
                headers={"X-Wish-Draft-Token": draft_token},
                json={"media_type": "audio", "file_size_bytes": 2000000, "mime_type": "audio/wav"},
            )
            assert sig_wav.status_code == 200
            public_id_wav = f"universes/{universe_id}/wishes/{wish_id}/media/audio_wav"
            mock_wav_res = {
                "public_id": public_id_wav,
                "secure_url": f"https://res.cloudinary.com/test/video/upload/{public_id_wav}.wav",
                "resource_type": "video",
                "format": "wav",
                "bytes": 2000000,
                "duration": 18.0,
                "created_at": "2026-11-16T12:15:00Z",
            }
            with patch("cloudinary.api.resource", return_value=mock_wav_res):
                verify_wav = await client.post(
                    f"/api/v1/universes/{slug}/wishes/{wish_id}/media/verify",
                    headers={"X-Wish-Draft-Token": draft_token},
                    json={
                        "public_id": public_id_wav,
                        "media_type": "audio",
                        "url": mock_wav_res["secure_url"],
                        "file_size_bytes": 2000000,
                        "duration_seconds": 18,
                    },
                )
                assert verify_wav.status_code == 201
                wav_id = verify_wav.json()["id"]

            with patch("cloudinary.uploader.destroy", return_value={"result": "ok"}):
                await client.delete(
                    f"/api/v1/universes/{slug}/wishes/{wish_id}/media/{wav_id}",
                    headers={"X-Wish-Draft-Token": draft_token},
                )

            # Scenario 6: Unsupported MIME rejection
            bad_mime_resp = await client.post(
                f"/api/v1/universes/{slug}/wishes/{wish_id}/media/signature",
                headers={"X-Wish-Draft-Token": draft_token},
                json={"media_type": "audio", "file_size_bytes": 500000, "mime_type": "audio/flac"},
            )
            assert bad_mime_resp.status_code == 400
            assert "unsupported" in bad_mime_resp.json()["detail"].lower()

            # Scenario 7: Files > 10MB rejection
            oversize_sig = await client.post(
                f"/api/v1/universes/{slug}/wishes/{wish_id}/media/signature",
                headers={"X-Wish-Draft-Token": draft_token},
                json={"media_type": "audio", "file_size_bytes": 15 * 1024 * 1024, "mime_type": "audio/mp3"},
            )
            assert oversize_sig.status_code in (400, 422)

            # Scenario 8: Strict 60-Second Audio Limit Enforcement (1s, 30s, 60s accepted; 60.01s, 65s, 0s rejected)
            # 8a. Client-side payload > 60s rejected immediately by Pydantic schema validation (422)
            toolong_pydantic = await client.post(
                f"/api/v1/universes/{slug}/wishes/{wish_id}/media/verify",
                headers={"X-Wish-Draft-Token": draft_token},
                json={
                    "public_id": f"universes/{universe_id}/wishes/{wish_id}/media/audio_schema_toolong",
                    "media_type": "audio",
                    "url": "https://res.cloudinary.com/test/toolong.mp3",
                    "file_size_bytes": 500000,
                    "duration_seconds": 65,
                },
            )
            assert toolong_pydantic.status_code == 422

            # 8b. Cloudinary duration 60.01s rejected authoritatively (400) before integer rounding
            public_id_6001 = f"universes/{universe_id}/wishes/{wish_id}/media/audio_6001"
            mock_6001_res = {
                "public_id": public_id_6001,
                "secure_url": f"https://res.cloudinary.com/test/video/upload/{public_id_6001}.mp3",
                "resource_type": "video",
                "format": "mp3",
                "bytes": 500000,
                "duration": 60.01,
                "created_at": "2026-11-16T12:20:00Z",
            }
            with patch("cloudinary.api.resource", return_value=mock_6001_res):
                toolong_6001_verify = await client.post(
                    f"/api/v1/universes/{slug}/wishes/{wish_id}/media/verify",
                    headers={"X-Wish-Draft-Token": draft_token},
                    json={
                        "public_id": public_id_6001,
                        "media_type": "audio",
                        "url": mock_6001_res["secure_url"],
                        "file_size_bytes": 500000,
                        "duration_seconds": 60,
                    },
                )
                assert toolong_6001_verify.status_code == 400
                assert "exceeds maximum allowed limit of 60 seconds" in toolong_6001_verify.json()["detail"].lower()

            # 8c. Cloudinary duration 65.5s rejected authoritatively (400)
            public_id_toolong = f"universes/{universe_id}/wishes/{wish_id}/media/audio_toolong"
            mock_toolong_res = {
                "public_id": public_id_toolong,
                "secure_url": f"https://res.cloudinary.com/test/video/upload/{public_id_toolong}.mp3",
                "resource_type": "video",
                "format": "mp3",
                "bytes": 500000,
                "duration": 65.5,
                "created_at": "2026-11-16T12:20:00Z",
            }
            with patch("cloudinary.api.resource", return_value=mock_toolong_res):
                toolong_verify = await client.post(
                    f"/api/v1/universes/{slug}/wishes/{wish_id}/media/verify",
                    headers={"X-Wish-Draft-Token": draft_token},
                    json={
                        "public_id": public_id_toolong,
                        "media_type": "audio",
                        "url": mock_toolong_res["secure_url"],
                        "file_size_bytes": 500000,
                        "duration_seconds": 60,
                    },
                )
                assert toolong_verify.status_code == 400
                assert "exceeds maximum allowed limit of 60 seconds" in toolong_verify.json()["detail"].lower()

            # 8d. Exact 60.0s audio accepted authoritatively (201)
            public_id_exact60 = f"universes/{universe_id}/wishes/{wish_id}/media/audio_exact60"
            mock_exact60_res = {
                "public_id": public_id_exact60,
                "secure_url": f"https://res.cloudinary.com/test/video/upload/{public_id_exact60}.mp3",
                "resource_type": "video",
                "format": "mp3",
                "bytes": 500000,
                "duration": 60.0,
                "created_at": "2026-11-16T12:20:00Z",
            }
            with patch("cloudinary.api.resource", return_value=mock_exact60_res):
                exact60_verify = await client.post(
                    f"/api/v1/universes/{slug}/wishes/{wish_id}/media/verify",
                    headers={"X-Wish-Draft-Token": draft_token},
                    json={
                        "public_id": public_id_exact60,
                        "media_type": "audio",
                        "url": mock_exact60_res["secure_url"],
                        "file_size_bytes": 500000,
                        "duration_seconds": 60,
                    },
                )
                assert exact60_verify.status_code == 201
                exact60_id = exact60_verify.json()["id"]
                assert exact60_verify.json()["duration_seconds"] == 60

            # Clean up 60s audio slot
            with patch("cloudinary.uploader.destroy", return_value={"result": "ok"}):
                await client.delete(
                    f"/api/v1/universes/{slug}/wishes/{wish_id}/media/{exact60_id}",
                    headers={"X-Wish-Draft-Token": draft_token},
                )

            # Scenario 9: Empty or 0-duration audio rejection
            zero_bytes_sig = await client.post(
                f"/api/v1/universes/{slug}/wishes/{wish_id}/media/signature",
                headers={"X-Wish-Draft-Token": draft_token},
                json={"media_type": "audio", "file_size_bytes": 0, "mime_type": "audio/mp3"},
            )
            assert zero_bytes_sig.status_code == 422

            # 9a. Pydantic rejection for duration_seconds = 0 (422)
            zero_dur_verify = await client.post(
                f"/api/v1/universes/{slug}/wishes/{wish_id}/media/verify",
                headers={"X-Wish-Draft-Token": draft_token},
                json={
                    "public_id": f"universes/{universe_id}/wishes/{wish_id}/media/audio_zero",
                    "media_type": "audio",
                    "url": "https://res.cloudinary.com/test.mp3",
                    "file_size_bytes": 50000,
                    "duration_seconds": 0,
                },
            )
            assert zero_dur_verify.status_code == 422

            # 9b. Cloudinary duration <= 0 rejected authoritatively (400)
            mock_zero_res = {
                "public_id": f"universes/{universe_id}/wishes/{wish_id}/media/audio_zero_cloud",
                "secure_url": "https://res.cloudinary.com/test.mp3",
                "resource_type": "video",
                "format": "mp3",
                "bytes": 50000,
                "duration": 0.0,
                "created_at": "2026-11-16T12:20:00Z",
            }
            with patch("cloudinary.api.resource", return_value=mock_zero_res):
                zero_cloud_verify = await client.post(
                    f"/api/v1/universes/{slug}/wishes/{wish_id}/media/verify",
                    headers={"X-Wish-Draft-Token": draft_token},
                    json={
                        "public_id": mock_zero_res["public_id"],
                        "media_type": "audio",
                        "url": mock_zero_res["secure_url"],
                        "file_size_bytes": 50000,
                    },
                )
                assert zero_cloud_verify.status_code == 400
                assert "at least 1 second" in zero_cloud_verify.json()["detail"].lower()

            # Scenario 12: Cross-wish and cross-universe ownership rejection
            foreign_public_id = "universes/00000000-0000-0000-0000-000000000000/wishes/other/media/audio_hack"
            foreign_verify = await client.post(
                f"/api/v1/universes/{slug}/wishes/{wish_id}/media/verify",
                headers={"X-Wish-Draft-Token": draft_token},
                json={
                    "public_id": foreign_public_id,
                    "media_type": "audio",
                    "url": "https://res.cloudinary.com/test/hacked.mp3",
                    "file_size_bytes": 50000,
                },
            )
            assert foreign_verify.status_code == 403

            # Scenario 14: Media isolation check against creator gallery and soundtrack
            creator_gallery = await client.get(f"/api/v1/universes/{slug}/media")
            assert creator_gallery.status_code == 200
            assert len(creator_gallery.json()) == 0

            creator_soundtrack = await client.get(f"/api/v1/universes/{slug}/audio")
            assert creator_soundtrack.status_code == 200
            assert creator_soundtrack.json()["is_configured"] is False

        finally:
            with patch("cloudinary.uploader.destroy", return_value={"result": "ok"}):
                with patch("cloudinary.api.delete_resources_by_prefix", return_value={"deleted": {}}):
                    await client.delete(
                        f"/api/v1/universes/{slug}",
                        headers={"X-Edit-Token": token},
                    )


def test_sqlite_alembic_migration_wishes_upgrade_and_downgrade():
    """Verify that Alembic migrations f5a1c8b92d04 and a7c4e2d19f8b upgrade and downgrade cleanly on SQLite."""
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

            # 1. Upgrade to previous head (e3d8f1a7b9c2)
            command.upgrade(alembic_cfg, "e3d8f1a7b9c2")

            # Insert sample universe
            conn = sqlite3.connect(db_path)
            cur = conn.cursor()
            cur.execute("""
                INSERT INTO universes (id, public_slug, recipient_name, birthday_date, theme, status, recipient_timezone)
                VALUES ('22222222-2222-2222-2222-222222222222', 'wishes-mig-slug', 'Kuheli', '2006-11-16', 'celestial-blush', 'published', 'Asia/Kolkata');
            """)
            conn.commit()
            conn.close()

            # 2. Upgrade to f5a1c8b92d04 (birthday_wishes)
            command.upgrade(alembic_cfg, "f5a1c8b92d04")

            # 3. Upgrade to head a7c4e2d19f8b (wish_media)
            command.upgrade(alembic_cfg, "a7c4e2d19f8b")

            # Verify allow_wishes column exists on universes, and birthday_wishes + wish_media tables exist
            conn = sqlite3.connect(db_path)
            cur = conn.cursor()
            cur.execute("SELECT allow_wishes FROM universes WHERE public_slug = 'wishes-mig-slug';")
            row = cur.fetchone()
            assert row is not None
            assert row[0] in (1, True, "true")

            # Insert a sample wish
            cur.execute("""
                INSERT INTO birthday_wishes (id, universe_id, message, display_name, is_anonymous, publication_status, display_order)
                VALUES ('33333333-3333-3333-3333-333333333333', '22222222-2222-2222-2222-222222222222', 'Direct SQL Wish', 'Friend', 0, 'pending_approval', 0);
            """)
            conn.commit()

            # Insert sample wish_media attached to this wish
            cur.execute("""
                INSERT INTO wish_media (id, wish_id, media_type, url, public_id, file_size_bytes, display_order)
                VALUES ('44444444-4444-4444-4444-444444444444', '33333333-3333-3333-3333-333333333333', 'photo', 'https://res.cloudinary.com/test.jpg', 'public_1', 1024, 0);
            """)
            conn.commit()

            cur.execute("SELECT media_type, url FROM wish_media WHERE id = '44444444-4444-4444-4444-444444444444';")
            media_row = cur.fetchone()
            assert media_row is not None
            assert media_row[0] == "photo"
            conn.close()

            # 4. Test downgrade back to f5a1c8b92d04
            command.downgrade(alembic_cfg, "f5a1c8b92d04")

            conn = sqlite3.connect(db_path)
            cur = conn.cursor()
            cur.execute("SELECT name FROM sqlite_master WHERE type='table' AND name='wish_media';")
            assert cur.fetchone() is None
            # birthday_wishes should still exist
            cur.execute("SELECT name FROM sqlite_master WHERE type='table' AND name='birthday_wishes';")
            assert cur.fetchone() is not None
            conn.close()

            # 5. Test downgrade back to e3d8f1a7b9c2
            command.downgrade(alembic_cfg, "e3d8f1a7b9c2")
            conn = sqlite3.connect(db_path)
            cur = conn.cursor()
            cur.execute("SELECT name FROM sqlite_master WHERE type='table' AND name='birthday_wishes';")
            assert cur.fetchone() is None
            conn.close()

        finally:
            settings.DATABASE_URL = orig_db_url


def test_authoritative_duration_boundary_checks():
    """Verify that verify_and_validate_wish_media strictly enforces 60s limit on raw floats and client arguments.
    
    Validates:
    - 1.0s: accepted (actual_duration == 1)
    - 30.0s: accepted (actual_duration == 30)
    - 60.0s: accepted (actual_duration == 60)
    - 60.01s: rejected (raises ValueError without rounding down to 60)
    - 65.0s: rejected (raises ValueError)
    - 0.0s: rejected (raises ValueError)
    - -1.0s: rejected (raises ValueError)
    - duration_seconds=60: accepted
    - duration_seconds=61: rejected
    - duration_seconds=0: rejected
    """
    from app.services.wish_media_service import verify_and_validate_wish_media
    from unittest.mock import patch
    import uuid
    import pytest

    universe_id = uuid.uuid4()
    wish_id = uuid.uuid4()
    public_id = f"universes/{universe_id}/wishes/{wish_id}/media/audio_test"

    def make_resource(duration):
        return {
            "public_id": public_id,
            "secure_url": f"https://res.cloudinary.com/test/{public_id}.mp3",
            "resource_type": "video",
            "format": "mp3",
            "bytes": 50000,
            "duration": duration,
        }

    # 1.0s: accepted
    with patch("cloudinary.api.resource", return_value=make_resource(1.0)):
        res = verify_and_validate_wish_media(universe_id, wish_id, public_id, "audio")
        assert res["duration_seconds"] == 1

    # 30.0s: accepted
    with patch("cloudinary.api.resource", return_value=make_resource(30.0)):
        res = verify_and_validate_wish_media(universe_id, wish_id, public_id, "audio")
        assert res["duration_seconds"] == 30

    # 60.0s: accepted
    with patch("cloudinary.api.resource", return_value=make_resource(60.0)):
        res = verify_and_validate_wish_media(universe_id, wish_id, public_id, "audio")
        assert res["duration_seconds"] == 60

    # 60.01s: strictly rejected before rounding
    with patch("cloudinary.api.resource", return_value=make_resource(60.01)):
        with pytest.raises(ValueError, match="exceeds maximum allowed limit of 60 seconds"):
            verify_and_validate_wish_media(universe_id, wish_id, public_id, "audio")

    # 65.0s: strictly rejected
    with patch("cloudinary.api.resource", return_value=make_resource(65.0)):
        with pytest.raises(ValueError, match="exceeds maximum allowed limit of 60 seconds"):
            verify_and_validate_wish_media(universe_id, wish_id, public_id, "audio")

    # 0.0s: strictly rejected
    with patch("cloudinary.api.resource", return_value=make_resource(0.0)):
        with pytest.raises(ValueError, match="at least 1 second"):
            verify_and_validate_wish_media(universe_id, wish_id, public_id, "audio")

    # -1.0s: strictly rejected
    with patch("cloudinary.api.resource", return_value=make_resource(-1.0)):
        with pytest.raises(ValueError, match="at least 1 second"):
            verify_and_validate_wish_media(universe_id, wish_id, public_id, "audio")

    # When Cloudinary does not provide duration, client duration_seconds is used
    res_no_duration = {
        "public_id": public_id,
        "secure_url": f"https://res.cloudinary.com/test/{public_id}.mp3",
        "resource_type": "video",
        "format": "mp3",
        "bytes": 50000,
        "duration": None,
    }
    with patch("cloudinary.api.resource", return_value=res_no_duration):
        # 60s accepted
        res = verify_and_validate_wish_media(universe_id, wish_id, public_id, "audio", duration_seconds=60)
        assert res["duration_seconds"] == 60

        # 61s rejected
        with pytest.raises(ValueError, match="exceeds maximum allowed limit of 60 seconds"):
            verify_and_validate_wish_media(universe_id, wish_id, public_id, "audio", duration_seconds=61)

        # 0s rejected
        with pytest.raises(ValueError, match="at least 1 second"):
            verify_and_validate_wish_media(universe_id, wish_id, public_id, "audio", duration_seconds=0)


@pytest.mark.asyncio
async def test_phase_5_3_public_wishes_wall_scenarios():
    """Phase 5.3: Public Wishes Wall Contract & Privacy Isolation Tests.

    Validates:
    1. Only approved (published) wishes appear on the public wall.
    2. Pending approval wishes are strictly excluded from public wall.
    3. Rejected wishes are strictly excluded from public wall.
    4. Cross-universe wishes are strictly scoped and never leak.
    5. Anonymous contributor identity is preserved with a deterministic celestial pseudonym and zero PII.
    6. Attached photo and audio media items are correctly serialized with public HTTPS URLs and duration.
    7. Allow-wishes flag correctly communicates submission availability.
    8. Media isolation: Creator photos and soundtrack are untouched and 100% isolated.
    """
    transport = ASGITransport(app=app)
    async with AsyncClient(transport=transport, base_url="http://test") as client:
        unique_a = secrets.token_hex(4)
        unique_b = secrets.token_hex(4)

        # 1. Setup Target Universe A
        resp_a = await client.post(
            "/api/v1/universes",
            json={
                "recipient_name": f"WallTarget-{unique_a}",
                "birthday_date": "2026-12-25",
                "personal_message": "Universe A for Public Wall testing",
                "sender_name": "Organizer A",
                "theme": "celestial-blush",
            },
        )
        assert resp_a.status_code == 201
        data_a = resp_a.json()
        slug_a = data_a["public_slug"]
        token_a = data_a["edit_token"]
        univ_id_a = data_a["id"]

        # 2. Setup Foreign Universe B
        resp_b = await client.post(
            "/api/v1/universes",
            json={
                "recipient_name": f"WallOther-{unique_b}",
                "birthday_date": "2026-12-25",
                "personal_message": "Universe B for Cross-Scope testing",
                "sender_name": "Organizer B",
                "theme": "midnight-starlight",
            },
        )
        assert resp_b.status_code == 201
        data_b = resp_b.json()
        slug_b = data_b["public_slug"]
        token_b = data_b["edit_token"]

        try:
            # 3. Submit Wish 1 (Named wish with photo + voice note) on Universe A
            w1_resp = await client.post(
                f"/api/v1/universes/{slug_a}/wishes",
                json={
                    "message": "Happy 21st Birthday Kuheli! May your stars always shine bright.",
                    "display_name": "Priya Sen (Best Friend)",
                    "is_anonymous": False,
                },
            )
            assert w1_resp.status_code == 201
            w1_data = w1_resp.json()
            w1_id = w1_data["wish_id"]
            w1_draft = w1_data["draft_token"]

            # Attach a photo to Wish 1
            photo_pub_id = f"universes/{univ_id_a}/wishes/{w1_id}/media/photo_priya"
            mock_photo = {
                "public_id": photo_pub_id,
                "secure_url": f"https://res.cloudinary.com/test/image/upload/{photo_pub_id}.jpg",
                "resource_type": "image",
                "format": "jpg",
                "bytes": 204800,
                "created_at": "2026-11-17T06:00:00Z",
            }
            with patch("cloudinary.api.resource", return_value=mock_photo):
                v_photo = await client.post(
                    f"/api/v1/universes/{slug_a}/wishes/{w1_id}/media/verify",
                    headers={"X-Wish-Draft-Token": w1_draft},
                    json={
                        "public_id": photo_pub_id,
                        "media_type": "photo",
                        "url": mock_photo["secure_url"],
                        "file_size_bytes": 204800,
                    },
                )
                assert v_photo.status_code == 201

            # Attach a voice note to Wish 1
            audio_pub_id = f"universes/{univ_id_a}/wishes/{w1_id}/media/audio_priya"
            mock_audio = {
                "public_id": audio_pub_id,
                "secure_url": f"https://res.cloudinary.com/test/video/upload/{audio_pub_id}.mp3",
                "resource_type": "video",
                "format": "mp3",
                "bytes": 450000,
                "duration": 34.0,
                "created_at": "2026-11-17T06:05:00Z",
            }
            with patch("cloudinary.api.resource", return_value=mock_audio):
                v_audio = await client.post(
                    f"/api/v1/universes/{slug_a}/wishes/{w1_id}/media/verify",
                    headers={"X-Wish-Draft-Token": w1_draft},
                    json={
                        "public_id": audio_pub_id,
                        "media_type": "audio",
                        "url": mock_audio["secure_url"],
                        "file_size_bytes": 450000,
                        "duration_seconds": 34,
                    },
                )
                assert v_audio.status_code == 201

            # 4. Submit Wish 2 (Anonymous wish) on Universe A
            w2_resp = await client.post(
                f"/api/v1/universes/{slug_a}/wishes",
                json={
                    "message": "A secret wish sent through the cosmic winds. Have the most wonderful year!",
                    "is_anonymous": True,
                },
            )
            assert w2_resp.status_code == 201
            w2_id = w2_resp.json()["wish_id"]

            # 5. Submit Wish 3 (Pending wish) on Universe A - will NOT be approved
            w3_resp = await client.post(
                f"/api/v1/universes/{slug_a}/wishes",
                json={
                    "message": "This wish is still pending and must never be shown publicly.",
                    "display_name": "Pending Contributor",
                    "is_anonymous": False,
                },
            )
            assert w3_resp.status_code == 201
            w3_id = w3_resp.json()["wish_id"]

            # 6. Submit and approve Wish 4 on Foreign Universe B (Cross-universe scoping check)
            w4_resp = await client.post(
                f"/api/v1/universes/{slug_b}/wishes",
                json={
                    "message": "Universe B Wish: Must never appear on Universe A!",
                    "display_name": "Foreign Contributor",
                    "is_anonymous": False,
                },
            )
            assert w4_resp.status_code == 201
            w4_id = w4_resp.json()["wish_id"]
            await client.patch(
                f"/api/v1/universes/{slug_b}/creator/wishes/{w4_id}",
                headers={"X-Edit-Token": token_b},
                json={"publication_status": "published"},
            )

            # 7. Check Public Wall BEFORE approval: must be completely empty (0 items)
            wall_pre = await client.get(f"/api/v1/universes/{slug_a}/wishes")
            assert wall_pre.status_code == 200
            pre_data = wall_pre.json()
            assert pre_data["total_count"] == 0
            assert len(pre_data["items"]) == 0
            assert pre_data["allow_wishes"] is True

            # 8. Creator approves Wish 1 and Wish 2 on Universe A
            await client.patch(
                f"/api/v1/universes/{slug_a}/creator/wishes/{w1_id}",
                headers={"X-Edit-Token": token_a},
                json={"publication_status": "published"},
            )
            await client.patch(
                f"/api/v1/universes/{slug_a}/creator/wishes/{w2_id}",
                headers={"X-Edit-Token": token_a},
                json={"publication_status": "published"},
            )

            # 9. Query Public Wall AFTER approval
            wall_post = await client.get(f"/api/v1/universes/{slug_a}/wishes")
            assert wall_post.status_code == 200
            post_data = wall_post.json()

            # Must contain exactly the 2 approved wishes
            assert post_data["total_count"] == 2
            assert len(post_data["items"]) == 2
            assert post_data["allow_wishes"] is True

            ids_on_wall = [w["id"] for w in post_data["items"]]
            assert w1_id in ids_on_wall
            assert w2_id in ids_on_wall
            assert w3_id not in ids_on_wall  # Pending wish strictly excluded!
            assert w4_id not in ids_on_wall  # Foreign wish strictly excluded!

            # Verify Wish 1 details
            wish_1 = next(w for w in post_data["items"] if w["id"] == w1_id)
            assert wish_1["display_name"] == "Priya Sen (Best Friend)"
            assert wish_1["is_anonymous"] is False
            assert "Kuheli" in wish_1["message"]
            assert len(wish_1["media"]) == 2

            # Verify media types and properties
            photo_item = next(m for m in wish_1["media"] if m["media_type"] == "photo")
            audio_item = next(m for m in wish_1["media"] if m["media_type"] == "audio")
            assert photo_item["url"].startswith("https://res.cloudinary.com")
            assert photo_item["duration_seconds"] is None
            assert audio_item["url"].startswith("https://res.cloudinary.com")
            assert audio_item["duration_seconds"] == 34

            # Verify Wish 2 (Anonymous) details
            wish_2 = next(w for w in post_data["items"] if w["id"] == w2_id)
            assert wish_2["is_anonymous"] is True
            assert wish_2["display_name"] in (
                "A Kind Soul",
                "A Star Gazer",
                "A Dear Friend",
                "A Cosmic Well-Wisher",
                "A Guiding Star",
                "A Gentle Comet",
            )
            assert "phone" not in wish_2
            assert "email" not in wish_2
            assert "draft_token_hash" not in wish_2

            # 10. Creator rejects Wish 2 -> immediately removed from public wall
            await client.patch(
                f"/api/v1/universes/{slug_a}/creator/wishes/{w2_id}",
                headers={"X-Edit-Token": token_a},
                json={"publication_status": "rejected"},
            )
            wall_after_reject = await client.get(f"/api/v1/universes/{slug_a}/wishes")
            assert wall_after_reject.status_code == 200
            assert wall_after_reject.json()["total_count"] == 1
            assert len(wall_after_reject.json()["items"]) == 1
            assert wall_after_reject.json()["items"][0]["id"] == w1_id

            # 11. Toggle submissions off -> allow_wishes is False, approved wishes still visible
            await client.patch(
                f"/api/v1/universes/{slug_a}/creator/wishes/toggle-submissions",
                headers={"X-Edit-Token": token_a},
                json={"allow_wishes": False},
            )
            wall_paused = await client.get(f"/api/v1/universes/{slug_a}/wishes")
            assert wall_paused.status_code == 200
            assert wall_paused.json()["allow_wishes"] is False
            assert wall_paused.json()["total_count"] == 1

            # 12. Media isolation: confirm Universe A gallery & soundtrack are completely unaffected
            gallery_a = await client.get(f"/api/v1/universes/{slug_a}/media")
            assert gallery_a.status_code == 200
            assert len(gallery_a.json()) == 0

            audio_a = await client.get(f"/api/v1/universes/{slug_a}/audio")
            assert audio_a.status_code == 200
            assert audio_a.json()["is_configured"] is False

        finally:
            # Clean up both universes
            with patch("cloudinary.uploader.destroy", return_value={"result": "ok"}):
                with patch("cloudinary.api.delete_resources_by_prefix", return_value={"deleted": {}}):
                    await client.delete(f"/api/v1/universes/{slug_a}", headers={"X-Edit-Token": token_a})
                    await client.delete(f"/api/v1/universes/{slug_b}", headers={"X-Edit-Token": token_b})


@pytest.mark.asyncio
async def test_phase_5_4_creator_moderation_dashboard():
    """Verify Creator Moderation Dashboard API (Phase 5.4).

    Validates:
    1. Initial queue metrics and empty moderation list.
    2. Authentication & Authorization enforcement (401 without token, 403 with wrong token).
    3. Status filtering (all, pending_approval, published, rejected, hidden).
    4. Transition: pending_approval -> published (with published_at timestamp).
    5. Transition: pending_approval -> rejected.
    6. Transition: published -> hidden.
    7. Transition: hidden -> published.
    8. Transition: rejected -> pending_approval.
    9. Submissions toggle (enable/disable) and rejection of new submissions when disabled.
    10. Permanent deletion of a wish with Cloudinary folder cleanup.
    11. Cross-universe moderation isolation.
    """
    transport = ASGITransport(app=app)
    async with AsyncClient(transport=transport, base_url="http://test") as client:
        unique_id = secrets.token_hex(4)
        birthday_time = (datetime.now(timezone.utc) + timedelta(days=20)).isoformat()

        # Create isolated temporary universe
        u_resp = await client.post(
            "/api/v1/universes",
            json={
                "recipient_name": f"ModTest-{unique_id}",
                "birthday_date": birthday_time,
                "personal_message": "Creator Moderation Dashboard Test",
                "sender_name": "Test Organizer",
                "theme": "celestial-blush",
            },
        )
        assert u_resp.status_code == 201
        u_data = u_resp.json()
        slug = u_data["public_slug"]
        token = u_data["edit_token"]

        # Create second universe to test cross-universe isolation
        u2_resp = await client.post(
            "/api/v1/universes",
            json={
                "recipient_name": f"ModTest2-{unique_id}",
                "birthday_date": birthday_time,
                "personal_message": "Isolation Universe",
                "sender_name": "Test Organizer 2",
                "theme": "midnight-starlight",
            },
        )
        assert u2_resp.status_code == 201
        slug_other = u2_resp.json()["public_slug"]
        token_other = u2_resp.json()["edit_token"]

        try:
            # 1. Initial queue metrics
            stats_resp = await client.get(
                f"/api/v1/universes/{slug}/creator/wishes/stats",
                headers={"X-Edit-Token": token},
            )
            assert stats_resp.status_code == 200
            stats_data = stats_resp.json()
            assert stats_data["total_wishes"] == 0
            assert stats_data["pending_approval"] == 0
            assert stats_data["published"] == 0
            assert stats_data["rejected"] == 0
            assert stats_data["hidden"] == 0
            assert stats_data["allow_wishes"] is True

            # 2. Authentication enforcement
            unauth_resp = await client.get(f"/api/v1/universes/{slug}/creator/wishes")
            assert unauth_resp.status_code == 401

            wrong_resp = await client.get(
                f"/api/v1/universes/{slug}/creator/wishes",
                headers={"X-Edit-Token": "bad-token-xyz"},
            )
            assert wrong_resp.status_code == 403

            # 3. Submit 3 test wishes
            w1 = (
                await client.post(
                    f"/api/v1/universes/{slug}/wishes",
                    json={"message": "Wish 1 from Alice", "display_name": "Alice", "is_anonymous": False},
                )
            ).json()
            w2 = (
                await client.post(
                    f"/api/v1/universes/{slug}/wishes",
                    json={"message": "Wish 2 from Bob (Anon)", "display_name": "Bob", "is_anonymous": True},
                )
            ).json()
            w3 = (
                await client.post(
                    f"/api/v1/universes/{slug}/wishes",
                    json={"message": "Wish 3 from Charlie", "display_name": "Charlie", "is_anonymous": False},
                )
            ).json()

            w1_id = w1["wish_id"]
            w2_id = w2["wish_id"]
            w3_id = w3["wish_id"]

            # 4. Verify moderation list & queue stats
            list_resp = await client.get(
                f"/api/v1/universes/{slug}/creator/wishes",
                headers={"X-Edit-Token": token},
            )
            assert list_resp.status_code == 200
            list_data = list_resp.json()
            assert list_data["total_count"] == 3
            assert list_data["pending_count"] == 3
            assert list_data["published_count"] == 0
            assert len(list_data["items"]) == 3

            # 5. Approve Wish 1: pending_approval -> published
            app_resp = await client.patch(
                f"/api/v1/universes/{slug}/creator/wishes/{w1_id}",
                headers={"X-Edit-Token": token},
                json={"publication_status": "published"},
            )
            assert app_resp.status_code == 200
            app_data = app_resp.json()
            assert app_data["publication_status"] == "published"
            assert app_data["published_at"] is not None

            # 6. Reject Wish 2: pending_approval -> rejected
            rej_resp = await client.patch(
                f"/api/v1/universes/{slug}/creator/wishes/{w2_id}",
                headers={"X-Edit-Token": token},
                json={"publication_status": "rejected"},
            )
            assert rej_resp.status_code == 200
            assert rej_resp.json()["publication_status"] == "rejected"

            # 7. Hide Wish 1: published -> hidden
            hide_resp = await client.patch(
                f"/api/v1/universes/{slug}/creator/wishes/{w1_id}",
                headers={"X-Edit-Token": token},
                json={"publication_status": "hidden"},
            )
            assert hide_resp.status_code == 200
            assert hide_resp.json()["publication_status"] == "hidden"

            # Check stats reflect: 1 hidden, 1 rejected, 1 pending
            stats_check = await client.get(
                f"/api/v1/universes/{slug}/creator/wishes/stats",
                headers={"X-Edit-Token": token},
            )
            assert stats_check.json()["hidden"] == 1
            assert stats_check.json()["rejected"] == 1
            assert stats_check.json()["pending_approval"] == 1
            assert stats_check.json()["published"] == 0

            # 8. Restore Wish 1: hidden -> published
            restore_resp = await client.patch(
                f"/api/v1/universes/{slug}/creator/wishes/{w1_id}",
                headers={"X-Edit-Token": token},
                json={"publication_status": "published"},
            )
            assert restore_resp.status_code == 200
            assert restore_resp.json()["publication_status"] == "published"

            # 9. Re-queue Wish 2: rejected -> pending_approval
            requeue_resp = await client.patch(
                f"/api/v1/universes/{slug}/creator/wishes/{w2_id}",
                headers={"X-Edit-Token": token},
                json={"publication_status": "pending_approval"},
            )
            assert requeue_resp.status_code == 200
            assert requeue_resp.json()["publication_status"] == "pending_approval"

            # 10. Submissions toggle: disable wish submissions
            toggle_resp = await client.patch(
                f"/api/v1/universes/{slug}/creator/wishes/toggle-submissions",
                headers={"X-Edit-Token": token},
                json={"allow_wishes": False},
            )
            assert toggle_resp.status_code == 200
            assert toggle_resp.json()["allow_wishes"] is False

            # Verify submitting a new wish fails with 403
            blocked_sub = await client.post(
                f"/api/v1/universes/{slug}/wishes",
                json={"message": "This should be blocked", "display_name": "Dave"},
            )
            assert blocked_sub.status_code == 403

            # Re-enable submissions
            await client.patch(
                f"/api/v1/universes/{slug}/creator/wishes/toggle-submissions",
                headers={"X-Edit-Token": token},
                json={"allow_wishes": True},
            )

            # 11. Permanently delete Wish 3
            with patch("cloudinary.api.delete_resources_by_prefix", return_value={"deleted": {}}):
                del_resp = await client.delete(
                    f"/api/v1/universes/{slug}/creator/wishes/{w3_id}",
                    headers={"X-Edit-Token": token},
                )
                assert del_resp.status_code == 200
                assert del_resp.json()["status"] == "deleted"

            # Verify total count is now 2
            post_del_stats = await client.get(
                f"/api/v1/universes/{slug}/creator/wishes/stats",
                headers={"X-Edit-Token": token},
            )
            assert post_del_stats.json()["total_wishes"] == 2

            # 12. Cross-universe isolation: Cannot moderate wish from Universe 1 with token from Universe 2
            cross_resp = await client.patch(
                f"/api/v1/universes/{slug}/creator/wishes/{w1_id}",
                headers={"X-Edit-Token": token_other},
                json={"publication_status": "hidden"},
            )
            assert cross_resp.status_code == 403

            # Cannot delete wish from Universe 1 via Universe 2's slug
            cross_del = await client.delete(
                f"/api/v1/universes/{slug_other}/creator/wishes/{w1_id}",
                headers={"X-Edit-Token": token_other},
            )
            assert cross_del.status_code == 404

        finally:
            with patch("cloudinary.uploader.destroy", return_value={"result": "ok"}):
                with patch("cloudinary.api.delete_resources_by_prefix", return_value={"deleted": {}}):
                    await client.delete(f"/api/v1/universes/{slug}", headers={"X-Edit-Token": token})
                    await client.delete(f"/api/v1/universes/{slug_other}", headers={"X-Edit-Token": token_other})



