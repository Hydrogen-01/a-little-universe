import os
import tempfile
import sqlite3
import pytest
import pytest_asyncio
import secrets
from datetime import datetime, timezone, timedelta
from unittest.mock import patch
from httpx import AsyncClient, ASGITransport
from sqlalchemy.ext.asyncio import create_async_engine, async_sessionmaker, AsyncSession

from app.main import app
from app.database import Base, get_db

# ---------------------------------------------------------------------------
# Isolated SQLite Test Environment Setup
# Prevents touching Neon production database without prior migration approval.
# ---------------------------------------------------------------------------

_test_temp_db = tempfile.NamedTemporaryFile(suffix=".db", delete=False)
_test_db_path = _test_temp_db.name
_test_temp_db.close()

_sqlite_test_url = f"sqlite+aiosqlite:///{_test_db_path}"
_test_engine = create_async_engine(_sqlite_test_url, connect_args={"check_same_thread": False})
_TestSessionLocal = async_sessionmaker(
    bind=_test_engine,
    class_=AsyncSession,
    expire_on_commit=False,
    autocommit=False,
    autoflush=False,
)


async def _override_get_db():
    async with _TestSessionLocal() as session:
        try:
            yield session
        finally:
            await session.close()


@pytest_asyncio.fixture(autouse=True)
async def setup_isolated_sqlite_db():
    """Ensure database schema exists in isolated SQLite test DB and isolate test runs."""
    app.dependency_overrides[get_db] = _override_get_db
    async with _test_engine.begin() as conn:
        await conn.run_sync(Base.metadata.create_all)
    yield
    # Note: engine disposal handled at module teardown


@pytest.fixture(scope="session", autouse=True)
def cleanup_temp_db_file():
    """Clean up temp SQLite database file at end of test session."""
    yield
    app.dependency_overrides.pop(get_db, None)
    if os.path.exists(_test_db_path):
        try:
            os.remove(_test_db_path)
        except Exception:
            pass


@pytest.mark.asyncio
async def test_letter_audio_complete_lifecycle():
    """Verify Personal Letter Voiceover, AI Narration, and Unified Audio API (Phase 5.5)."""
    transport = ASGITransport(app=app)
    async with AsyncClient(transport=transport, base_url="http://test") as client:
        unique_id = secrets.token_hex(4)
        birthday_time = (datetime.now(timezone.utc) + timedelta(days=14)).isoformat()

        # 1. Create Target Universe A
        resp_a = await client.post(
            "/api/v1/universes",
            json={
                "recipient_name": f"AudioTestA-{unique_id}",
                "birthday_date": birthday_time,
                "personal_message": "Happy Birthday to the most special star in my universe! May all your dreams unfold beautifully.",
                "sender_name": "Narrator A",
                "theme": "celestial-blush",
            },
        )
        assert resp_a.status_code == 201
        data_a = resp_a.json()
        slug_a = data_a["public_slug"]
        token_a = data_a["edit_token"]
        u_id_a = data_a["id"]

        # Create Target Universe B (for cross-universe isolation)
        resp_b = await client.post(
            "/api/v1/universes",
            json={
                "recipient_name": f"AudioTestB-{unique_id}",
                "birthday_date": birthday_time,
                "personal_message": "Universe B message.",
                "sender_name": "Narrator B",
                "theme": "midnight-starlight",
            },
        )
        assert resp_b.status_code == 201
        slug_b = resp_b.json()["public_slug"]
        token_b = resp_b.json()["edit_token"]

        try:
            # 2. Curated AI Voice catalog
            voices_resp = await client.get("/api/v1/letter-audio/voices")
            assert voices_resp.status_code == 200
            voices = voices_resp.json()["voices"]
            assert len(voices) >= 2
            assert any(v["voice_id"] == "en-US-Neural2-F" for v in voices)

            # 3. Initial Public State: not configured
            pub_init = await client.get(f"/api/v1/universes/{slug_a}/letter-audio")
            assert pub_init.status_code == 200
            pub_data = pub_init.json()
            assert pub_data["is_configured"] is False
            assert pub_data["audio_url"] is None
            assert pub_data["narration_type"] is None
            assert pub_data["voiceover_available"] is False
            assert pub_data["ai_available"] is False

            # 4. Creator Auth Enforcement
            # Unauthenticated requests return 401
            unauth = await client.post(
                f"/api/v1/universes/{slug_a}/letter-audio/voiceover/signature",
                json={"file_size_bytes": 1024 * 500, "mime_type": "audio/mpeg"},
            )
            assert unauth.status_code == 401

            # Invalid edit token returns 403
            wrong_token = await client.post(
                f"/api/v1/universes/{slug_a}/letter-audio/voiceover/signature",
                headers={"X-Edit-Token": "invalid-token-xyz"},
                json={"file_size_bytes": 1024 * 500, "mime_type": "audio/mpeg"},
            )
            assert wrong_token.status_code == 403

            # 5. Voiceover Signature Request
            # Oversized file validation (> 25MB)
            oversized = await client.post(
                f"/api/v1/universes/{slug_a}/letter-audio/voiceover/signature",
                headers={"X-Edit-Token": token_a},
                json={"file_size_bytes": 30 * 1024 * 1024, "mime_type": "audio/mpeg"},
            )
            assert oversized.status_code in (400, 422)

            # Valid signature request
            sig_resp = await client.post(
                f"/api/v1/universes/{slug_a}/letter-audio/voiceover/signature",
                headers={"X-Edit-Token": token_a},
                json={"file_size_bytes": 1024 * 800, "mime_type": "audio/mp3"},
            )
            assert sig_resp.status_code == 200
            sig_data = sig_resp.json()
            assert "signature" in sig_data
            assert sig_data["folder"] == f"universes/{u_id_a}/letter_audio"

            # 6. Voiceover Verification
            test_public_id = f"universes/{u_id_a}/letter_audio/voiceover_test_01"
            mock_resource = {
                "public_id": test_public_id,
                "format": "mp3",
                "bytes": 1024 * 800,
                "duration": 42.5,
                "secure_url": f"https://res.cloudinary.com/test/video/upload/{test_public_id}.mp3",
            }

            # Attempting to verify an asset outside the universe folder returns 403
            with patch("cloudinary.api.resource", return_value=mock_resource):
                cross_verify = await client.post(
                    f"/api/v1/universes/{slug_a}/letter-audio/voiceover/verify",
                    headers={"X-Edit-Token": token_a},
                    json={
                        "public_id": "universes/some-other-uuid/letter_audio/voiceover_hack",
                        "file_size_bytes": 1024 * 800,
                        "duration_seconds": 42.5,
                    },
                )
                assert cross_verify.status_code == 403

            # Valid verification
            with patch("cloudinary.api.resource", return_value=mock_resource):
                verify_resp = await client.post(
                    f"/api/v1/universes/{slug_a}/letter-audio/voiceover/verify",
                    headers={"X-Edit-Token": token_a},
                    json={
                        "public_id": test_public_id,
                        "file_size_bytes": 1024 * 800,
                        "duration_seconds": 42.5,
                    },
                )
                assert verify_resp.status_code == 200
                v_data = verify_resp.json()
                assert v_data["is_configured"] is True
                assert v_data["voiceover"]["url"] == mock_resource["secure_url"]
                assert v_data["voiceover"]["duration_seconds"] == 42.5

            # Public endpoint now serves personal voiceover
            pub_after_vo = await client.get(f"/api/v1/universes/{slug_a}/letter-audio")
            assert pub_after_vo.status_code == 200
            assert pub_after_vo.json()["is_configured"] is True
            assert pub_after_vo.json()["narration_type"] == "voiceover"
            assert pub_after_vo.json()["audio_url"] == mock_resource["secure_url"]

            # 7. AI Narration Fallback Generation (mock neural synthesis + Cloudinary upload for offline isolation)
            mock_mp3 = b"ID3\x03\x00\x00\x00\x00\x00\x00mock-neural-mp3"
            mock_script = {"spoken_text": "Happy Birthday!", "overall_emotion": "affectionate", "emotion_label": "Affectionate & Tender"}
            mock_upload_res = {
                "secure_url": f"https://res.cloudinary.com/test/video/upload/universes/{u_id_a}/letter_audio/ai_narration_mock.mp3",
                "duration": 18.4,
            }
            with patch(
                "app.services.tts_service._configure_cloudinary",
                return_value=True,
            ), patch(
                "app.services.tts_service._synthesize_script_to_mp3",
                return_value=(mock_mp3, mock_script),
            ), patch(
                "app.services.tts_service._upload_mp3_to_cloudinary",
                return_value=mock_upload_res,
            ):
                ai_gen_resp = await client.post(
                    f"/api/v1/universes/{slug_a}/letter-audio/ai/generate",
                    headers={"X-Edit-Token": token_a},
                    json={"voice_id": "en-US-Neural2-F"},
                )
            assert ai_gen_resp.status_code == 200
            ai_data = ai_gen_resp.json()
            assert ai_data["ai_narration"] is not None
            assert ai_data["ai_narration"]["voice_id"] == "en-US-Neural2-F"
            assert ai_data["ai_narration"]["url"] == mock_upload_res["secure_url"]

            # 7b. Force regeneration bypasses cache, produces a new URL, and cleans up the previous AI asset only
            mock_upload_res_v2 = {
                "secure_url": f"https://res.cloudinary.com/test/video/upload/universes/{u_id_a}/letter_audio/ai_narration_mock_v2.mp3",
                "duration": 19.1,
            }
            with patch(
                "app.services.tts_service._configure_cloudinary",
                return_value=True,
            ), patch(
                "app.services.tts_service._synthesize_script_to_mp3",
                return_value=(mock_mp3, mock_script),
            ) as mock_synth_regen, patch(
                "app.services.tts_service._upload_mp3_to_cloudinary",
                return_value=mock_upload_res_v2,
            ), patch(
                "cloudinary.uploader.destroy",
                return_value={"result": "ok"},
            ) as mock_destroy_old:
                ai_regen_resp = await client.post(
                    f"/api/v1/universes/{slug_a}/letter-audio/ai/generate",
                    headers={"X-Edit-Token": token_a},
                    json={"voice_id": "en-US-Neural2-F", "force_regenerate": True},
                )
            assert ai_regen_resp.status_code == 200
            assert mock_synth_regen.call_count == 1
            assert mock_destroy_old.call_count == 1
            destroyed_pid = mock_destroy_old.call_args.args[0]
            assert destroyed_pid.startswith(f"universes/{u_id_a}/letter_audio/ai_narration_")
            assert ai_regen_resp.json()["ai_narration"]["url"] == mock_upload_res_v2["secure_url"]

            # 8. Priority Resolution: Personal voiceover takes priority over AI narration
            pub_both = await client.get(f"/api/v1/universes/{slug_a}/letter-audio")
            assert pub_both.status_code == 200
            assert pub_both.json()["narration_type"] == "voiceover"
            assert pub_both.json()["voiceover_available"] is True
            assert pub_both.json()["ai_available"] is True

            # Switch preference to AI
            pref_resp = await client.patch(
                f"/api/v1/universes/{slug_a}/letter-audio/preferences",
                headers={"X-Edit-Token": token_a},
                json={"preferred_source": "ai"},
            )
            assert pref_resp.status_code == 200
            assert pref_resp.json()["preferred_source"] == "ai"

            # Public endpoint now serves AI
            pub_ai = await client.get(f"/api/v1/universes/{slug_a}/letter-audio")
            assert pub_ai.status_code == 200
            assert pub_ai.json()["narration_type"] == "ai"

            # Disable both channels -> returns silent
            await client.patch(
                f"/api/v1/universes/{slug_a}/letter-audio/preferences",
                headers={"X-Edit-Token": token_a},
                json={"preferred_source": "none"},
            )
            pub_none = await client.get(f"/api/v1/universes/{slug_a}/letter-audio")
            assert pub_none.json()["audio_url"] is None
            assert pub_none.json()["is_enabled"] is False

            # Restore voiceover preference
            await client.patch(
                f"/api/v1/universes/{slug_a}/letter-audio/preferences",
                headers={"X-Edit-Token": token_a},
                json={"preferred_source": "voiceover"},
            )

            # 9. Cross-Universe Isolation: Universe B cannot delete Universe A voiceover
            cross_del = await client.delete(
                f"/api/v1/universes/{slug_a}/letter-audio/voiceover",
                headers={"X-Edit-Token": token_b},
            )
            assert cross_del.status_code == 403

            # 10. Permanent Deletion of Voiceover
            with patch("cloudinary.uploader.destroy", return_value={"result": "ok"}):
                del_vo = await client.delete(
                    f"/api/v1/universes/{slug_a}/letter-audio/voiceover",
                    headers={"X-Edit-Token": token_a},
                )
                assert del_vo.status_code == 200
                assert del_vo.json()["status"] == "deleted"

            # Now that voiceover is deleted, public endpoint falls back to AI narration automatically!
            pub_fallback = await client.get(f"/api/v1/universes/{slug_a}/letter-audio")
            assert pub_fallback.status_code == 200
            assert pub_fallback.json()["narration_type"] == "ai"
            assert pub_fallback.json()["voiceover_available"] is False
            assert pub_fallback.json()["ai_available"] is True

            # 11. Delete AI Narration (destroys ONLY the scoped ai_narration_* asset)
            with patch("cloudinary.uploader.destroy", return_value={"result": "ok"}) as mock_destroy_ai:
                del_ai = await client.delete(
                    f"/api/v1/universes/{slug_a}/letter-audio/ai",
                    headers={"X-Edit-Token": token_a},
                )
            assert del_ai.status_code == 200
            assert mock_destroy_ai.call_count == 1
            assert mock_destroy_ai.call_args.args[0].startswith(f"universes/{u_id_a}/letter_audio/ai_narration_")

            # Public endpoint is now silent
            pub_empty = await client.get(f"/api/v1/universes/{slug_a}/letter-audio")
            assert pub_empty.json()["audio_url"] is None
            assert pub_empty.json()["is_configured"] is False

            # 12. Confirm Background Soundtrack is completely isolated
            bgm = await client.get(f"/api/v1/universes/{slug_a}/audio")
            assert bgm.status_code == 200
            assert bgm.json()["is_configured"] is False

        finally:
            with patch("cloudinary.uploader.destroy", return_value={"result": "ok"}):
                with patch("cloudinary.api.delete_resources_by_prefix", return_value={"deleted": {}}):
                    await client.delete(f"/api/v1/universes/{slug_a}", headers={"X-Edit-Token": token_a})
                    await client.delete(f"/api/v1/universes/{slug_b}", headers={"X-Edit-Token": token_b})


def test_sqlite_alembic_migration_letter_audio_upgrade_and_downgrade():
    """Verify Alembic migration c8f3e2d19b4a upgrades and downgrades cleanly on SQLite."""
    from alembic.config import Config
    from alembic import command
    from app.config import settings

    with tempfile.NamedTemporaryFile(suffix=".db") as tmp:
        db_path = tmp.name
        orig_db_url = settings.DATABASE_URL
        settings.DATABASE_URL = f"sqlite+aiosqlite:///{db_path}"

        try:
            alembic_cfg = Config("alembic.ini")
            alembic_cfg.set_main_option("sqlalchemy.url", f"sqlite+aiosqlite:///{db_path}")

            # 1. Upgrade to previous head (a7c4e2d19f8b - wish_media)
            command.upgrade(alembic_cfg, "a7c4e2d19f8b")

            # Insert sample universe
            conn = sqlite3.connect(db_path)
            cur = conn.cursor()
            cur.execute("""
                INSERT INTO universes (id, public_slug, recipient_name, birthday_date, theme, status, recipient_timezone)
                VALUES ('44444444-4444-4444-4444-444444444444', 'audio-mig-slug', 'Kuheli', '2006-11-16', 'celestial-blush', 'published', 'Asia/Kolkata');
            """)
            conn.commit()
            conn.close()

            # 2. Upgrade to c8f3e2d19b4a (universe_letter_audio)
            command.upgrade(alembic_cfg, "c8f3e2d19b4a")

            conn = sqlite3.connect(db_path)
            cur = conn.cursor()
            cur.execute("SELECT name FROM sqlite_master WHERE type='table' AND name='universe_letter_audio';")
            assert cur.fetchone() is not None

            # Verify insertion of letter audio record
            cur.execute("""
                INSERT INTO universe_letter_audio (id, universe_id, preferred_source, is_voiceover_enabled, is_ai_enabled)
                VALUES ('55555555-5555-5555-5555-555555555555', '44444444-4444-4444-4444-444444444444', 'voiceover', 1, 1);
            """)
            conn.commit()

            cur.execute("SELECT preferred_source FROM universe_letter_audio WHERE universe_id = '44444444-4444-4444-4444-444444444444';")
            row = cur.fetchone()
            assert row is not None
            assert row[0] == "voiceover"
            conn.close()

            # 3. Test downgrade back to a7c4e2d19f8b
            command.downgrade(alembic_cfg, "a7c4e2d19f8b")

            conn = sqlite3.connect(db_path)
            cur = conn.cursor()
            cur.execute("SELECT name FROM sqlite_master WHERE type='table' AND name='universe_letter_audio';")
            assert cur.fetchone() is None
            conn.close()

        finally:
            settings.DATABASE_URL = orig_db_url
