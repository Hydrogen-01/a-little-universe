import logging
from typing import Optional
from fastapi import APIRouter, Depends, HTTPException, Path, Header, Query, Response, status
from sqlalchemy.ext.asyncio import AsyncSession

from app.database import get_db
from app.crud.universe import get_universe_by_slug, verify_edit_token
from app.crud.letter_audio import (
    get_letter_audio_by_universe_id,
    get_or_create_letter_audio,
    update_voiceover_metadata,
    delete_voiceover_metadata,
    update_ai_narration_metadata,
    delete_ai_narration_metadata,
    update_letter_audio_preferences,
)
from app.schemas.letter_audio import (
    LetterAudioPublicResponse,
    LetterAudioCreatorResponse,
    VoiceoverDetail,
    AINarrationDetail,
    VoiceoverSignatureRequest,
    VoiceoverSignatureResponse,
    VoiceoverVerifyRequest,
    AINarrationGenerateRequest,
    VoicePreviewRequest,
    AIVoiceCatalogResponse,
    AIVoiceItem,
    LetterAudioPreferencesUpdate,
)
from app.services.letter_audio_service import (
    generate_voiceover_upload_signature,
    verify_and_validate_voiceover,
    delete_voiceover_resource,
    get_universe_letter_audio_folder,
)
from app.services.tts_service import (
    get_curated_ai_voices,
    compute_narration_hash,
    synthesize_letter_narration,
    synthesize_preview_mp3,
)

logger = logging.getLogger("uvicorn.error")

router = APIRouter(tags=["letter-audio"])


async def _extract_token(x_edit_token: Optional[str] = Header(None, alias="X-Edit-Token")) -> Optional[str]:
    return x_edit_token.strip() if x_edit_token else None


async def _verify_creator_access(db: AsyncSession, slug: str, raw_token: Optional[str]):
    universe = await get_universe_by_slug(db, slug)
    if not universe:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Birthday universe not found.")

    if not raw_token:
        raise HTTPException(
            status_code=status.HTTP_401_UNAUTHORIZED,
            detail="Secret editing token is required. Pass via 'X-Edit-Token' header.",
        )

    is_authorized = await verify_edit_token(db, universe.id, raw_token)
    if not is_authorized:
        raise HTTPException(
            status_code=status.HTTP_403_FORBIDDEN,
            detail="Invalid or revoked secret editing token.",
        )

    return universe


def _safe_delete_ai_narration_asset(universe_id, public_id: Optional[str]) -> None:
    """Delete a previous AI narration MP3 only if strictly scoped to this universe."""
    if not public_id:
        return
    expected_prefix = f"{get_universe_letter_audio_folder(universe_id)}/ai_narration_"
    if not public_id.startswith(expected_prefix):
        logger.warning(f"Skipping deletion of non-AI or out-of-scope asset '{public_id}'.")
        return
    delete_voiceover_resource(public_id)


# ---------------------------------------------------------------------------
# Public Catalog & Recipient Narration Endpoint
# ---------------------------------------------------------------------------

@router.get("/letter-audio/voices", response_model=AIVoiceCatalogResponse)
async def list_ai_voices():
    """Retrieve curated list of available AI narration voices."""
    voices = [AIVoiceItem(**v) for v in get_curated_ai_voices()]
    return AIVoiceCatalogResponse(voices=voices)


@router.get("/letter-audio/voices/{voice_id}/preview")
async def preview_ai_voice_get(
    voice_id: str = Path(..., min_length=3, max_length=100),
    text: Optional[str] = Query(None, max_length=300),
):
    """Stream an expressive neural MP3 preview for a curated narration voice."""
    try:
        mp3_bytes, emotion, emotion_label = await synthesize_preview_mp3(
            voice_id=voice_id,
            text=text,
        )
    except Exception as e:
        logger.error(f"Voice preview synthesis failed for '{voice_id}': {e}")
        raise HTTPException(
            status_code=status.HTTP_502_BAD_GATEWAY,
            detail="Voice preview could not be generated right now. Please try again.",
        )

    return Response(
        content=mp3_bytes,
        media_type="audio/mpeg",
        headers={
            "Cache-Control": "private, max-age=3600",
            "X-Emotion-Tone": emotion,
            "X-Emotion-Label": emotion_label,
        },
    )


@router.post("/letter-audio/voices/preview")
async def preview_ai_voice_post(req: VoicePreviewRequest):
    """Generate an expressive neural MP3 preview (POST allows previewing a custom letter excerpt)."""
    try:
        mp3_bytes, emotion, emotion_label = await synthesize_preview_mp3(
            voice_id=req.voice_id,
            text=req.text,
        )
    except Exception as e:
        logger.error(f"Voice preview synthesis failed for '{req.voice_id}': {e}")
        raise HTTPException(
            status_code=status.HTTP_502_BAD_GATEWAY,
            detail="Voice preview could not be generated right now. Please try again.",
        )

    return Response(
        content=mp3_bytes,
        media_type="audio/mpeg",
        headers={
            "Cache-Control": "private, max-age=3600",
            "X-Emotion-Tone": emotion,
            "X-Emotion-Label": emotion_label,
        },
    )


@router.get("/universes/{slug}/letter-audio", response_model=LetterAudioPublicResponse)
async def get_public_letter_audio(
    slug: str = Path(..., pattern=r"^[a-z0-9-]+$", min_length=3, max_length=120),
    db: AsyncSession = Depends(get_db),
):
    """Retrieve public letter narration for the recipient experience.

    Resolution Priority:
    1. Personal Creator Voiceover (if present and enabled).
    2. AI Narration Fallback (if present, enabled, and personal voiceover absent).
    3. Silent (if both absent or disabled).
    """
    universe = await get_universe_by_slug(db, slug)
    if not universe:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Birthday universe not found.")

    record = await get_letter_audio_by_universe_id(db, universe.id)
    if not record:
        return LetterAudioPublicResponse(
            is_configured=False,
            is_enabled=False,
            audio_url=None,
            narration_type=None,
            voiceover_available=False,
            ai_available=False,
        )

    has_voiceover = bool(record.voiceover_audio_url and record.is_voiceover_enabled)
    has_ai = bool(record.ai_narration_url and record.is_ai_enabled)

    # Resolve according to priority and preference
    if record.preferred_source == "none":
        return LetterAudioPublicResponse(
            is_configured=True,
            is_enabled=False,
            audio_url=None,
            narration_type=None,
            voiceover_available=bool(record.voiceover_audio_url),
            ai_available=bool(record.ai_narration_url),
        )

    # Priority 1: Voiceover
    if has_voiceover and record.preferred_source != "ai":
        return LetterAudioPublicResponse(
            is_configured=True,
            is_enabled=True,
            audio_url=record.voiceover_audio_url,
            narration_type="voiceover",
            duration_seconds=record.voiceover_duration_seconds,
            voiceover_available=True,
            ai_available=bool(record.ai_narration_url),
        )

    # Priority 2: AI Narration Fallback
    if has_ai:
        return LetterAudioPublicResponse(
            is_configured=True,
            is_enabled=True,
            audio_url=record.ai_narration_url,
            narration_type="ai",
            duration_seconds=record.ai_duration_seconds,
            voiceover_available=bool(record.voiceover_audio_url),
            ai_available=True,
        )

    return LetterAudioPublicResponse(
        is_configured=bool(record.voiceover_audio_url or record.ai_narration_url),
        is_enabled=False,
        audio_url=None,
        narration_type=None,
        voiceover_available=bool(record.voiceover_audio_url),
        ai_available=bool(record.ai_narration_url),
    )


# ---------------------------------------------------------------------------
# Creator Management Endpoints (Authenticated via X-Edit-Token)
# ---------------------------------------------------------------------------

@router.get("/universes/{slug}/creator/letter-audio", response_model=LetterAudioCreatorResponse)
async def get_creator_letter_audio(
    slug: str = Path(..., pattern=r"^[a-z0-9-]+$", min_length=3, max_length=120),
    raw_token: Optional[str] = Depends(_extract_token),
    db: AsyncSession = Depends(get_db),
):
    """Retrieve full letter voiceover and AI narration status for Creation Studio."""
    universe = await _verify_creator_access(db, slug, raw_token)
    record = await get_letter_audio_by_universe_id(db, universe.id)

    if not record:
        return LetterAudioCreatorResponse(
            is_configured=False,
            preferred_source="voiceover",
            voiceover=None,
            ai_narration=None,
        )

    voiceover_detail = None
    if record.voiceover_audio_url:
        voiceover_detail = VoiceoverDetail(
            url=record.voiceover_audio_url,
            duration_seconds=record.voiceover_duration_seconds,
            file_size_bytes=record.voiceover_file_size_bytes,
            format=record.voiceover_format,
            is_enabled=record.is_voiceover_enabled,
            public_id=record.voiceover_public_id,
        )

    ai_detail = None
    if record.ai_narration_url:
        # Check staleness: whether letter text has changed since generation
        current_text = universe.personal_message or ""
        expected_hash = compute_narration_hash(current_text, record.ai_voice_id or "en-US-Neural2-F")
        is_stale = record.ai_narration_text_hash != expected_hash

        ai_detail = AINarrationDetail(
            url=record.ai_narration_url,
            voice_id=record.ai_voice_id or "en-US-Neural2-F",
            voice_provider=record.ai_voice_provider or "google",
            duration_seconds=record.ai_duration_seconds,
            is_enabled=record.is_ai_enabled,
            is_stale=is_stale,
        )

    return LetterAudioCreatorResponse(
        is_configured=bool(record.voiceover_audio_url or record.ai_narration_url),
        preferred_source=record.preferred_source,
        voiceover=voiceover_detail,
        ai_narration=ai_detail,
    )


@router.post("/universes/{slug}/letter-audio/voiceover/signature", response_model=VoiceoverSignatureResponse)
async def request_voiceover_signature(
    req: VoiceoverSignatureRequest,
    slug: str = Path(..., pattern=r"^[a-z0-9-]+$", min_length=3, max_length=120),
    raw_token: Optional[str] = Depends(_extract_token),
    db: AsyncSession = Depends(get_db),
):
    """Generate signed upload parameters for personal voiceover narration."""
    universe = await _verify_creator_access(db, slug, raw_token)

    try:
        sig_data = generate_voiceover_upload_signature(
            universe.id, req.mime_type, req.file_size_bytes
        )
    except ValueError as e:
        raise HTTPException(status_code=status.HTTP_400_BAD_REQUEST, detail=str(e))

    return VoiceoverSignatureResponse(**sig_data)


@router.post("/universes/{slug}/letter-audio/voiceover/verify", response_model=LetterAudioCreatorResponse)
async def verify_voiceover(
    req: VoiceoverVerifyRequest,
    slug: str = Path(..., pattern=r"^[a-z0-9-]+$", min_length=3, max_length=120),
    raw_token: Optional[str] = Depends(_extract_token),
    db: AsyncSession = Depends(get_db),
):
    """Server-verify uploaded voiceover asset and attach it to the letter."""
    universe = await _verify_creator_access(db, slug, raw_token)

    try:
        validated = verify_and_validate_voiceover(
            universe.id, req.public_id, req.file_size_bytes, req.duration_seconds
        )
    except PermissionError as e:
        raise HTTPException(status_code=status.HTTP_403_FORBIDDEN, detail=str(e))
    except ValueError as e:
        raise HTTPException(status_code=status.HTTP_400_BAD_REQUEST, detail=str(e))

    record = await get_or_create_letter_audio(db, universe.id)

    # Clean up old voiceover if replacing
    old_public_id = record.voiceover_public_id
    if old_public_id and old_public_id != req.public_id:
        delete_voiceover_resource(old_public_id)

    updated = await update_voiceover_metadata(db, record, validated)

    return LetterAudioCreatorResponse(
        is_configured=True,
        preferred_source=updated.preferred_source,
        voiceover=VoiceoverDetail(
            url=updated.voiceover_audio_url,
            duration_seconds=updated.voiceover_duration_seconds,
            file_size_bytes=updated.voiceover_file_size_bytes,
            format=updated.voiceover_format,
            is_enabled=updated.is_voiceover_enabled,
            public_id=updated.voiceover_public_id,
        ),
        ai_narration=None,
    )


@router.delete("/universes/{slug}/letter-audio/voiceover")
async def delete_voiceover(
    slug: str = Path(..., pattern=r"^[a-z0-9-]+$", min_length=3, max_length=120),
    raw_token: Optional[str] = Depends(_extract_token),
    db: AsyncSession = Depends(get_db),
):
    """Permanently delete personal letter voiceover from universe and Cloudinary."""
    universe = await _verify_creator_access(db, slug, raw_token)
    record = await get_letter_audio_by_universe_id(db, universe.id)

    if record and record.voiceover_public_id:
        delete_voiceover_resource(record.voiceover_public_id)
        await delete_voiceover_metadata(db, record)

    return {"status": "deleted", "channel": "voiceover"}


@router.post("/universes/{slug}/letter-audio/ai/generate", response_model=LetterAudioCreatorResponse)
async def generate_ai_narration(
    req: AINarrationGenerateRequest,
    slug: str = Path(..., pattern=r"^[a-z0-9-]+$", min_length=3, max_length=120),
    raw_token: Optional[str] = Depends(_extract_token),
    db: AsyncSession = Depends(get_db),
):
    """Generate or retrieve cached AI narration for the personal letter."""
    universe = await _verify_creator_access(db, slug, raw_token)

    if not universe.personal_message or not universe.personal_message.strip():
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="Cannot generate AI narration for an empty personal letter. Please write your letter first.",
        )

    record = await get_or_create_letter_audio(db, universe.id)

    # Check cache validity
    voice_id = req.voice_id or "en-US-Neural2-F"
    expected_hash = compute_narration_hash(universe.personal_message, voice_id)

    if (
        not req.force_regenerate
        and record.ai_narration_url
        and not record.ai_narration_url.startswith("browser-tts://")
        and record.ai_narration_text_hash == expected_hash
        and record.ai_voice_id == voice_id
    ):
        # Already generated and fresh, reuse existing cached audio
        logger.info(f"Reusing cached AI narration for universe '{slug}'.")
    else:
        try:
            old_public_id = record.ai_narration_public_id
            ai_data = await synthesize_letter_narration(
                universe.personal_message,
                voice_id=voice_id,
                universe_id=universe.id,
                provider=req.provider or "edge-tts",
                recipient_name=universe.recipient_name,
                sender_name=universe.sender_name,
            )
            record = await update_ai_narration_metadata(db, record, ai_data)
            new_public_id = ai_data.get("ai_narration_public_id")
            if old_public_id and old_public_id != new_public_id:
                _safe_delete_ai_narration_asset(universe.id, old_public_id)
        except ValueError as e:
            raise HTTPException(status_code=status.HTTP_400_BAD_REQUEST, detail=str(e))
        except RuntimeError as e:
            logger.warning(f"AI narration temporarily unavailable: {e}")
            raise HTTPException(
                status_code=status.HTTP_503_SERVICE_UNAVAILABLE,
                detail="Voice synthesis service is temporarily busy. Please wait a moment and click Regenerate again.",
            )
        except Exception as e:
            logger.error(f"AI narration synthesis failed: {e}")
            raise HTTPException(
                status_code=status.HTTP_500_INTERNAL_SERVER_ERROR,
                detail=f"AI narration synthesis failed: {e}",
            )

    return LetterAudioCreatorResponse(
        is_configured=True,
        preferred_source=record.preferred_source,
        voiceover=(
            VoiceoverDetail(
                url=record.voiceover_audio_url,
                duration_seconds=record.voiceover_duration_seconds,
                file_size_bytes=record.voiceover_file_size_bytes,
                format=record.voiceover_format,
                is_enabled=record.is_voiceover_enabled,
                public_id=record.voiceover_public_id,
            )
            if record.voiceover_audio_url
            else None
        ),
        ai_narration=AINarrationDetail(
            url=record.ai_narration_url,
            voice_id=record.ai_voice_id,
            voice_provider=record.ai_voice_provider,
            duration_seconds=record.ai_duration_seconds,
            is_enabled=record.is_ai_enabled,
            is_stale=False,
        ),
    )


@router.delete("/universes/{slug}/letter-audio/ai")
async def delete_ai_narration(
    slug: str = Path(..., pattern=r"^[a-z0-9-]+$", min_length=3, max_length=120),
    raw_token: Optional[str] = Depends(_extract_token),
    db: AsyncSession = Depends(get_db),
):
    """Delete AI narration fallback from universe."""
    universe = await _verify_creator_access(db, slug, raw_token)
    record = await get_letter_audio_by_universe_id(db, universe.id)

    if record and record.ai_narration_url:
        old_public_id = record.ai_narration_public_id
        await delete_ai_narration_metadata(db, record)
        _safe_delete_ai_narration_asset(universe.id, old_public_id)

    return {"status": "deleted", "channel": "ai_narration"}


@router.patch("/universes/{slug}/letter-audio/preferences", response_model=LetterAudioCreatorResponse)
async def update_preferences(
    prefs: LetterAudioPreferencesUpdate,
    slug: str = Path(..., pattern=r"^[a-z0-9-]+$", min_length=3, max_length=120),
    raw_token: Optional[str] = Depends(_extract_token),
    db: AsyncSession = Depends(get_db),
):
    """Update active preference ('voiceover', 'ai', 'none') and channel toggles."""
    universe = await _verify_creator_access(db, slug, raw_token)
    record = await get_or_create_letter_audio(db, universe.id)

    updated = await update_letter_audio_preferences(
        db, record, prefs.model_dump(exclude_unset=True)
    )

    current_text = universe.personal_message or ""
    is_stale = False
    if updated.ai_narration_url and updated.ai_voice_id:
        expected_hash = compute_narration_hash(current_text, updated.ai_voice_id)
        is_stale = updated.ai_narration_text_hash != expected_hash

    return LetterAudioCreatorResponse(
        is_configured=bool(updated.voiceover_audio_url or updated.ai_narration_url),
        preferred_source=updated.preferred_source,
        voiceover=(
            VoiceoverDetail(
                url=updated.voiceover_audio_url,
                duration_seconds=updated.voiceover_duration_seconds,
                file_size_bytes=updated.voiceover_file_size_bytes,
                format=updated.voiceover_format,
                is_enabled=updated.is_voiceover_enabled,
                public_id=updated.voiceover_public_id,
            )
            if updated.voiceover_audio_url
            else None
        ),
        ai_narration=(
            AINarrationDetail(
                url=updated.ai_narration_url,
                voice_id=updated.ai_voice_id,
                voice_provider=updated.ai_voice_provider,
                duration_seconds=updated.ai_duration_seconds,
                is_enabled=updated.is_ai_enabled,
                is_stale=is_stale,
            )
            if updated.ai_narration_url
            else None
        ),
    )
