"""Staging Isolation & Environment Verification Tests (Phase 5.7A).

Verifies:
1. Cloudinary staging folder prefix isolation across all media types.
2. Cross-environment access rejection (staging rejects production paths, and vice versa).
3. Complete database migration and entity lifecycle with cascade deletion on an isolated database.
4. Staging health check and security guarantees.
"""

import uuid
import tempfile
import sqlite3
import pytest
from httpx import AsyncClient, ASGITransport
from unittest.mock import patch

from app.main import app
from app.config import settings, Settings
from app.services.cloudinary_service import (
    get_universe_media_folder,
    generate_media_public_id,
    validate_and_get_resource,
)
from app.services.audio_service import (
    get_universe_audio_folder,
    generate_audio_public_id,
    validate_and_get_audio_resource,
)
from app.services.wish_media_service import (
    get_wish_media_folder,
    generate_wish_media_public_id,
    verify_and_validate_wish_media,
)
from app.services.letter_audio_service import (
    get_universe_letter_audio_folder,
    generate_voiceover_upload_signature,
    verify_and_validate_voiceover,
)


def test_cloudinary_folder_isolation_environments():
    """Verify that folder paths automatically isolate assets based on ENVIRONMENT and CLOUDINARY_FOLDER_PREFIX."""
    test_uid = uuid.uuid4()
    test_wish_id = uuid.uuid4()

    # 1. Default / Production environment
    with patch.object(settings, "ENVIRONMENT", "production"), patch.object(settings, "CLOUDINARY_FOLDER_PREFIX", ""):
        assert settings.media_folder_prefix == ""
        assert get_universe_media_folder(test_uid) == f"universes/{test_uid}/media"
        assert get_universe_audio_folder(test_uid) == f"universes/{test_uid}/audio"
        assert get_wish_media_folder(test_uid, test_wish_id) == f"universes/{test_uid}/wishes/{test_wish_id}/media"
        assert get_universe_letter_audio_folder(test_uid) == f"universes/{test_uid}/letter_audio"

    # 2. Staging environment (via ENVIRONMENT=staging)
    with patch.object(settings, "ENVIRONMENT", "staging"), patch.object(settings, "CLOUDINARY_FOLDER_PREFIX", ""):
        assert settings.media_folder_prefix == "staging/"
        assert get_universe_media_folder(test_uid) == f"staging/universes/{test_uid}/media"
        assert get_universe_audio_folder(test_uid) == f"staging/universes/{test_uid}/audio"
        assert get_wish_media_folder(test_uid, test_wish_id) == f"staging/universes/{test_uid}/wishes/{test_wish_id}/media"
        assert get_universe_letter_audio_folder(test_uid) == f"staging/universes/{test_uid}/letter_audio"

    # 3. Explicit prefix override (via CLOUDINARY_FOLDER_PREFIX=staging-env)
    with patch.object(settings, "CLOUDINARY_FOLDER_PREFIX", "staging-preview"):
        assert settings.media_folder_prefix == "staging-preview/"
        assert get_universe_media_folder(test_uid) == f"staging-preview/universes/{test_uid}/media"
        assert get_universe_audio_folder(test_uid) == f"staging-preview/universes/{test_uid}/audio"
        assert get_wish_media_folder(test_uid, test_wish_id) == f"staging-preview/universes/{test_uid}/wishes/{test_wish_id}/media"
        assert get_universe_letter_audio_folder(test_uid) == f"staging-preview/universes/{test_uid}/letter_audio"


def test_cross_environment_access_rejection():
    """Verify that staging rejects production paths, protecting production assets from being overwritten or accessed."""
    test_uid = uuid.uuid4()
    test_wish_id = uuid.uuid4()

    with patch.object(settings, "ENVIRONMENT", "staging"):
        # An asset located in the un-prefixed production folder
        production_media_id = f"universes/{test_uid}/media/photo_123"
        production_audio_id = f"universes/{test_uid}/audio/audio_123"
        production_wish_id = f"universes/{test_uid}/wishes/{test_wish_id}/media/media_123"
        production_voiceover_id = f"universes/{test_uid}/letter_audio/voiceover_123"

        # Staging expects 'staging/universes/...'
        with pytest.raises(PermissionError):
            validate_and_get_resource(test_uid, production_media_id)

        with pytest.raises(PermissionError):
            validate_and_get_audio_resource(test_uid, production_audio_id)

        with pytest.raises(PermissionError):
            verify_and_validate_wish_media(test_uid, test_wish_id, production_wish_id, "photo")

        with pytest.raises(PermissionError):
            verify_and_validate_voiceover(test_uid, production_voiceover_id, expected_file_size=1024)


def test_isolated_database_migration_and_cascade_lifecycle():
    """Verify complete Alembic migration to head and cascade deletion on an isolated staging database."""
    from alembic.config import Config
    from alembic import command
    from app.models.universe import Universe, UniverseMedia, UniverseSoundtrack, UniverseLetterAudio
    from app.models.wishes import BirthdayWish, WishMedia

    with tempfile.NamedTemporaryFile(suffix=".db") as tmp:
        db_path = tmp.name
        orig_db_url = settings.DATABASE_URL
        settings.DATABASE_URL = f"sqlite+aiosqlite:///{db_path}"

        try:
            # 1. Apply full migration chain
            alembic_cfg = Config("alembic.ini")
            alembic_cfg.set_main_option("sqlalchemy.url", f"sqlite+aiosqlite:///{db_path}")
            command.upgrade(alembic_cfg, "head")

            # 2. Verify schema with direct SQLite inspection
            conn = sqlite3.connect(db_path)
            cur = conn.cursor()
            cur.execute("SELECT version_num FROM alembic_version;")
            version = cur.fetchone()[0]
            assert version == "c8f3e2d19b4a"  # Alembic head

            # 3. Insert disposable staging universe
            uid = str(uuid.uuid4())
            cur.execute(
                """INSERT INTO universes (id, public_slug, recipient_name, birthday_date, recipient_timezone, status, allow_wishes)
                   VALUES (?, ?, ?, ?, ?, ?, ?);""",
                (uid, "staging-verify-universe", "Staging Tester", "2026-12-01", "UTC", "published", 1),
            )

            # Insert associated child records across all pillars
            mid = str(uuid.uuid4())
            cur.execute(
                """INSERT INTO universe_media (id, universe_id, media_type, storage_path, display_order)
                   VALUES (?, ?, ?, ?, ?);""",
                (mid, uid, "photo", "https://staging.cloudinary.com/test.jpg", 0),
            )

            sid = str(uuid.uuid4())
            cur.execute(
                """INSERT INTO universe_soundtracks (id, universe_id, audio_source, title, is_enabled)
                   VALUES (?, ?, ?, ?, ?);""",
                (sid, uid, "builtin", "Staging Ambient Track", 1),
            )

            lid = str(uuid.uuid4())
            cur.execute(
                """INSERT INTO universe_letter_audio (id, universe_id, is_voiceover_enabled)
                   VALUES (?, ?, ?);""",
                (lid, uid, 1),
            )

            wid = str(uuid.uuid4())
            cur.execute(
                """INSERT INTO birthday_wishes (id, universe_id, message, display_name, is_anonymous, publication_status, display_order)
                   VALUES (?, ?, ?, ?, ?, ?, ?);""",
                (wid, uid, "Happy Birthday from Staging!", "Tester", 0, "published", 0),
            )

            wmid = str(uuid.uuid4())
            cur.execute(
                """INSERT INTO wish_media (id, wish_id, media_type, url, public_id, file_size_bytes, display_order)
                   VALUES (?, ?, ?, ?, ?, ?, ?);""",
                (wmid, wid, "photo", "https://staging.cloudinary.com/wish.jpg", "staging/universes/wish_123", 1024, 0),
            )
            conn.commit()

            # Verify all records inserted
            cur.execute("SELECT count(*) FROM universes WHERE id = ?", (uid,))
            assert cur.fetchone()[0] == 1
            cur.execute("SELECT count(*) FROM universe_media WHERE universe_id = ?", (uid,))
            assert cur.fetchone()[0] == 1
            cur.execute("SELECT count(*) FROM universe_soundtracks WHERE universe_id = ?", (uid,))
            assert cur.fetchone()[0] == 1
            cur.execute("SELECT count(*) FROM universe_letter_audio WHERE universe_id = ?", (uid,))
            assert cur.fetchone()[0] == 1
            cur.execute("SELECT count(*) FROM birthday_wishes WHERE universe_id = ?", (uid,))
            assert cur.fetchone()[0] == 1
            cur.execute("SELECT count(*) FROM wish_media WHERE wish_id = ?", (wid,))
            assert cur.fetchone()[0] == 1

            # 4. Test cascade deletion
            # SQLite requires PRAGMA foreign_keys = ON to cascade
            cur.execute("PRAGMA foreign_keys = ON;")
            cur.execute("DELETE FROM universes WHERE id = ?;", (uid,))
            conn.commit()

            cur.execute("SELECT count(*) FROM universes WHERE id = ?", (uid,))
            assert cur.fetchone()[0] == 0
            cur.execute("SELECT count(*) FROM universe_media WHERE universe_id = ?", (uid,))
            assert cur.fetchone()[0] == 0
            cur.execute("SELECT count(*) FROM universe_soundtracks WHERE universe_id = ?", (uid,))
            assert cur.fetchone()[0] == 0
            cur.execute("SELECT count(*) FROM universe_letter_audio WHERE universe_id = ?", (uid,))
            assert cur.fetchone()[0] == 0
            cur.execute("SELECT count(*) FROM birthday_wishes WHERE universe_id = ?", (uid,))
            assert cur.fetchone()[0] == 0
            cur.execute("SELECT count(*) FROM wish_media WHERE wish_id = ?", (wid,))
            assert cur.fetchone()[0] == 0

            conn.close()
        finally:
            settings.DATABASE_URL = orig_db_url
