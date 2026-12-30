import uuid
from typing import Optional, Dict, Any
from sqlalchemy.ext.asyncio import AsyncSession
from sqlalchemy import select
from app.models.universe import UniverseLetterAudio


async def get_letter_audio_by_universe_id(
    db: AsyncSession, universe_id: uuid.UUID
) -> Optional[UniverseLetterAudio]:
    """Retrieve the letter audio configuration for a universe."""
    result = await db.execute(
        select(UniverseLetterAudio).where(UniverseLetterAudio.universe_id == universe_id)
    )
    return result.scalar_one_or_none()


async def get_or_create_letter_audio(
    db: AsyncSession, universe_id: uuid.UUID
) -> UniverseLetterAudio:
    """Retrieve existing letter audio record or create a fresh one."""
    record = await get_letter_audio_by_universe_id(db, universe_id)
    if not record:
        record = UniverseLetterAudio(
            universe_id=universe_id,
            preferred_source="voiceover",
            is_voiceover_enabled=True,
            is_ai_enabled=True,
        )
        db.add(record)
        await db.flush()
    return record


async def update_voiceover_metadata(
    db: AsyncSession, record: UniverseLetterAudio, data: Dict[str, Any]
) -> UniverseLetterAudio:
    """Update personal creator voiceover fields."""
    record.voiceover_audio_url = data["voiceover_audio_url"]
    record.voiceover_public_id = data["voiceover_public_id"]
    record.voiceover_duration_seconds = data.get("voiceover_duration_seconds")
    record.voiceover_file_size_bytes = data.get("voiceover_file_size_bytes")
    record.voiceover_format = data.get("voiceover_format", "mp3")
    record.is_voiceover_enabled = True
    record.preferred_source = "voiceover"
    await db.commit()
    await db.refresh(record)
    return record


async def delete_voiceover_metadata(
    db: AsyncSession, record: UniverseLetterAudio
) -> UniverseLetterAudio:
    """Clear personal voiceover fields."""
    record.voiceover_audio_url = None
    record.voiceover_public_id = None
    record.voiceover_duration_seconds = None
    record.voiceover_file_size_bytes = None
    record.voiceover_format = None
    await db.commit()
    await db.refresh(record)
    return record


async def update_ai_narration_metadata(
    db: AsyncSession, record: UniverseLetterAudio, data: Dict[str, Any]
) -> UniverseLetterAudio:
    """Update AI narration fallback fields."""
    record.ai_narration_url = data["ai_narration_url"]
    record.ai_narration_public_id = data.get("ai_narration_public_id")
    record.ai_voice_id = data.get("ai_voice_id")
    record.ai_voice_provider = data.get("ai_voice_provider", "google")
    record.ai_narration_text_hash = data.get("ai_narration_text_hash")
    record.ai_duration_seconds = data.get("ai_duration_seconds")
    record.is_ai_enabled = True
    await db.commit()
    await db.refresh(record)
    return record


async def delete_ai_narration_metadata(
    db: AsyncSession, record: UniverseLetterAudio
) -> UniverseLetterAudio:
    """Clear AI narration fields."""
    record.ai_narration_url = None
    record.ai_narration_public_id = None
    record.ai_voice_id = None
    record.ai_voice_provider = None
    record.ai_narration_text_hash = None
    record.ai_duration_seconds = None
    await db.commit()
    await db.refresh(record)
    return record


async def update_letter_audio_preferences(
    db: AsyncSession, record: UniverseLetterAudio, prefs: Dict[str, Any]
) -> UniverseLetterAudio:
    """Update active preference and channel enable/disable toggles."""
    if "preferred_source" in prefs and prefs["preferred_source"] is not None:
        record.preferred_source = prefs["preferred_source"]
    if "is_voiceover_enabled" in prefs and prefs["is_voiceover_enabled"] is not None:
        record.is_voiceover_enabled = prefs["is_voiceover_enabled"]
    if "is_ai_enabled" in prefs and prefs["is_ai_enabled"] is not None:
        record.is_ai_enabled = prefs["is_ai_enabled"]
    await db.commit()
    await db.refresh(record)
    return record
