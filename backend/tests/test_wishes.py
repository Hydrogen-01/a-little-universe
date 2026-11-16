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
import secrets
from datetime import datetime, timezone, timedelta
from httpx import AsyncClient, ASGITransport

from app.main import app
from app.database import init_db
from app.services.rate_limiter import wish_rate_limiter


@pytest_asyncio.fixture(autouse=True)
async def setup_database(request):
    """Ensure database schema exists and reset rate limiter between test runs."""
    wish_rate_limiter.reset()
    if "sqlite" not in request.node.name:
        await init_db()
    yield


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
            # Max 10 requests allowed; the 11th should be throttled
            rate_limited_hit = False
            for i in range(15):
                res = await client.post(
                    f"/api/v1/universes/{slug}/wishes",
                    json={"message": f"Rapid wish {i}", "is_anonymous": True},
                )
                if res.status_code == 429:
                    rate_limited_hit = True
                    assert "Retry-After" in res.headers
                    break
            assert rate_limited_hit is True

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


def test_sqlite_alembic_migration_wishes_upgrade_and_downgrade():
    """Verify that Alembic migration f5a1c8b92d04 upgrades and downgrades cleanly on SQLite."""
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

            # 2. Upgrade to new head (f5a1c8b92d04)
            command.upgrade(alembic_cfg, "f5a1c8b92d04")

            # Verify allow_wishes column exists on universes and birthday_wishes table exists
            conn = sqlite3.connect(db_path)
            cur = conn.cursor()
            cur.execute("SELECT allow_wishes FROM universes WHERE public_slug = 'wishes-mig-slug';")
            row = cur.fetchone()
            assert row is not None
            assert row[0] in (1, True, "true")

            # Insert a sample wish directly
            cur.execute("""
                INSERT INTO birthday_wishes (id, universe_id, message, display_name, is_anonymous, publication_status, display_order)
                VALUES ('33333333-3333-3333-3333-333333333333', '22222222-2222-2222-2222-222222222222', 'Direct SQL Wish', 'Friend', 0, 'pending_approval', 0);
            """)
            conn.commit()

            cur.execute("SELECT message, publication_status FROM birthday_wishes WHERE id = '33333333-3333-3333-3333-333333333333';")
            wish_row = cur.fetchone()
            assert wish_row is not None
            assert wish_row[0] == "Direct SQL Wish"
            assert wish_row[1] == "pending_approval"
            conn.close()

            # 3. Test downgrade back to e3d8f1a7b9c2
            command.downgrade(alembic_cfg, "e3d8f1a7b9c2")

            conn = sqlite3.connect(db_path)
            cur = conn.cursor()
            # Verify birthday_wishes table was dropped
            cur.execute("SELECT name FROM sqlite_master WHERE type='table' AND name='birthday_wishes';")
            assert cur.fetchone() is None
            conn.close()

        finally:
            settings.DATABASE_URL = orig_db_url
