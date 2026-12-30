import asyncio
import hashlib
import io
import logging
import os
import tempfile
import time
import uuid
from collections import OrderedDict
from typing import Any, Dict, List, Optional, Tuple

import cloudinary
import cloudinary.uploader
from app.config import settings
from app.services.narration_script import (
    analyze_emotion,
    get_emotion_prosody,
    segment_letter_script,
    strip_emojis_and_stickers,
)

logger = logging.getLogger("uvicorn.error")

# Curated catalog: 4 expressive tone styles, each with BOTH a Female and Male
# Microsoft Neural voice (8 voices total, free via edge-tts, zero API key required).
# Existing 4 voice_ids are preserved for full backward compatibility.
CURATED_AI_VOICES: List[Dict[str, Any]] = [
    # --- Tone 1: Warm & Caring ---
    {
        "voice_id": "en-US-Neural2-F",
        "display_name": "Serene Starlight",
        "language_code": "en-US",
        "gender": "Female",
        "tone_group": "Warm & Caring",
        "tone_description": "Expressive, tender, and heartfelt — ideal for romantic birthday letters.",
        "description": "Caring, pleasant, and warmly expressive.",
        "preview_audio_url": None,
        "edge_voice": "en-US-AvaNeural",
        "base_rate_pct": -2,
        "base_pitch_hz": 0,
    },
    {
        "voice_id": "en-US-Neural2-D",
        "display_name": "Cosmic Calm",
        "language_code": "en-US",
        "gender": "Male",
        "tone_group": "Warm & Caring",
        "tone_description": "Expressive, tender, and heartfelt — ideal for romantic birthday letters.",
        "description": "Authentic, gentle, and reassuring warmth.",
        "preview_audio_url": None,
        "edge_voice": "en-US-AndrewNeural",
        "base_rate_pct": -2,
        "base_pitch_hz": 0,
    },
    # --- Tone 2: Poetic & Heartfelt ---
    {
        "voice_id": "en-US-Journey-F",
        "display_name": "Poetic Breeze",
        "language_code": "en-US",
        "gender": "Female",
        "tone_group": "Poetic & Heartfelt",
        "tone_description": "Conversational, clear, and intimate — reads like a personal letter aloud.",
        "description": "Clear, gentle, conversational cadence.",
        "preview_audio_url": None,
        "edge_voice": "en-US-EmmaNeural",
        "base_rate_pct": -3,
        "base_pitch_hz": 1,
    },
    {
        "voice_id": "en-US-Journey-D",
        "display_name": "Celestial Deep",
        "language_code": "en-US",
        "gender": "Male",
        "tone_group": "Poetic & Heartfelt",
        "tone_description": "Conversational, clear, and intimate — reads like a personal letter aloud.",
        "description": "Approachable, sincere, and deeply natural.",
        "preview_audio_url": None,
        "edge_voice": "en-US-BrianNeural",
        "base_rate_pct": -3,
        "base_pitch_hz": 0,
    },
    # --- Tone 3: Comforting & Tender ---
    {
        "voice_id": "en-US-Comfort-F",
        "display_name": "Velvet Moon",
        "language_code": "en-US",
        "gender": "Female",
        "tone_group": "Comforting & Tender",
        "tone_description": "Soft, soothing, and emotionally rich — wonderful for nostalgic messages.",
        "description": "Friendly, considerate, and soothing.",
        "preview_audio_url": None,
        "edge_voice": "en-US-JennyNeural",
        "base_rate_pct": -4,
        "base_pitch_hz": 0,
    },
    {
        "voice_id": "en-US-Comfort-M",
        "display_name": "Midnight Ember",
        "language_code": "en-US",
        "gender": "Male",
        "tone_group": "Comforting & Tender",
        "tone_description": "Soft, soothing, and emotionally rich — wonderful for nostalgic messages.",
        "description": "Passionate, resonant, and heartfelt.",
        "preview_audio_url": None,
        "edge_voice": "en-US-GuyNeural",
        "base_rate_pct": -4,
        "base_pitch_hz": -1,
    },
    # --- Tone 4: Indian English Warmth ---
    {
        "voice_id": "en-IN-Warm-F",
        "display_name": "Dawn Lotus",
        "language_code": "en-IN",
        "gender": "Female",
        "tone_group": "Indian English Warmth",
        "tone_description": "Natural, familiar Indian English accent — effortless pronunciation of Indian names.",
        "description": "Warm, friendly, natural Indian English.",
        "preview_audio_url": None,
        "edge_voice": "en-IN-NeerjaNeural",
        "base_rate_pct": -3,
        "base_pitch_hz": 0,
    },
    {
        "voice_id": "en-IN-Warm-M",
        "display_name": "Evening Horizon",
        "language_code": "en-IN",
        "gender": "Male",
        "tone_group": "Indian English Warmth",
        "tone_description": "Natural, familiar Indian English accent — effortless pronunciation of Indian names.",
        "description": "Calm, sincere, natural Indian English.",
        "preview_audio_url": None,
        "edge_voice": "en-IN-PrabhatNeural",
        "base_rate_pct": -3,
        "base_pitch_hz": 0,
    },
]

_VOICE_MAP: Dict[str, Dict[str, Any]] = {v["voice_id"]: v for v in CURATED_AI_VOICES}

# Small bounded in-memory cache for preview MP3s (avoids regenerating identical clips)
_PREVIEW_CACHE: "OrderedDict[str, Tuple[bytes, str, str]]" = OrderedDict()
_PREVIEW_CACHE_MAX = 32

DEFAULT_PREVIEW_SAMPLE = (
    "Happy Birthday! Every day with you feels like a little universe filled with "
    "warmth, laughter, and quiet magic. Wishing you the brightest year ahead."
)


def get_curated_ai_voices() -> List[Dict[str, Any]]:
    """Return public catalog of available AI narration voices."""
    return [
        {
            "voice_id": v["voice_id"],
            "display_name": v["display_name"],
            "language_code": v["language_code"],
            "gender": v["gender"],
            "tone_group": v.get("tone_group"),
            "tone_description": v.get("tone_description"),
            "description": v["description"],
            "preview_audio_url": f"/api/v1/letter-audio/voices/{v['voice_id']}/preview",
        }
        for v in CURATED_AI_VOICES
    ]


def get_voice_config(voice_id: str) -> Dict[str, Any]:
    """Resolve curated voice_id to its neural voice configuration."""
    return _VOICE_MAP.get(voice_id, CURATED_AI_VOICES[0])


def compute_narration_hash(text: str, voice_id: str) -> str:
    """Compute deterministic SHA-256 hash of personal letter text and voice configuration."""
    normalized = f"edge-v4::{voice_id.strip()}::{(text or '').strip()}"
    return hashlib.sha256(normalized.encode("utf-8")).hexdigest()


async def _synthesize_segment_mp3(
    text: str,
    edge_voice: str,
    rate: str,
    pitch: str,
    volume: str,
    max_attempts: int = 3,
) -> bytes:
    """Synthesize clean spoken text to MP3 bytes via edge-tts with transient retry."""
    import edge_tts

    last_err: Optional[Exception] = None
    for attempt in range(max_attempts):
        try:
            communicate = edge_tts.Communicate(
                text=text,
                voice=edge_voice,
                rate=rate,
                pitch=pitch,
                volume=volume,
            )
            buf = io.BytesIO()
            async for chunk in communicate.stream():
                if chunk.get("type") == "audio":
                    data = chunk.get("data")
                    if data:
                        buf.write(data)
            mp3_bytes = buf.getvalue()
            if mp3_bytes:
                return mp3_bytes
            last_err = RuntimeError("Neural TTS returned empty audio stream.")
        except Exception as e:
            last_err = e
            if attempt < max_attempts - 1:
                delay = 0.6 * (attempt + 1)
                logger.warning(
                    f"edge-tts attempt {attempt + 1}/{max_attempts} failed for '{edge_voice}', retrying in {delay:.1f}s: {e}"
                )
                await asyncio.sleep(delay)

    raise RuntimeError(f"Voice synthesis failed after {max_attempts} attempts: {last_err}")


async def _synthesize_script_to_mp3(
    raw_text: str,
    voice_id: str,
    recipient_name: Optional[str] = None,
    sender_name: Optional[str] = None,
) -> Tuple[bytes, Dict[str, Any]]:
    """Strip emojis, analyze emotion per paragraph, and produce one seamless MP3."""
    voice_cfg = get_voice_config(voice_id)
    script = segment_letter_script(
        raw_text=raw_text,
        recipient_name=recipient_name,
        sender_name=sender_name,
    )

    if not script["segments"]:
        # Fallback if the input contained only emojis/stickers
        fallback_line = (
            f"Sending you so much love and warmest birthday wishes, "
            f"{strip_emojis_and_stickers(recipient_name or '') or 'dear friend'}."
        )
        script["segments"] = [
            {"spoken_text": fallback_line, "emotion": script["overall_emotion"]}
        ]
        script["spoken_text"] = fallback_line

    # Synthesize the ENTIRE cleaned letter in ONE continuous neural pass so prosody,
    # breathing, pitch contour, and cross-sentence flow match the silky-smooth preview
    # quality (zero splice seams, zero abrupt pitch/volume jumps between lines).
    continuous_text = " ".join(seg["spoken_text"] for seg in script["segments"]).strip()
    prosody = get_emotion_prosody(
        emotion=script["overall_emotion"],
        base_rate_pct=0,
        base_pitch_hz=0,
    )
    combined = await _synthesize_segment_mp3(
        text=continuous_text,
        edge_voice=voice_cfg["edge_voice"],
        rate=prosody["rate"],
        pitch=prosody["pitch"],
        volume=prosody["volume"],
    )
    if not combined:
        raise RuntimeError("Neural TTS returned empty audio stream.")

    return combined, script


async def synthesize_preview_mp3(
    voice_id: str,
    text: Optional[str] = None,
) -> Tuple[bytes, str, str]:
    """Generate (and cache) an expressive neural MP3 voice preview in a single fast request.

    Emojis/stickers are stripped and analyzed for overall emotion before calling edge-tts.
    Returns (mp3_bytes, overall_emotion, emotion_label).
    """
    raw_sample = (text or "").strip()[:220] or DEFAULT_PREVIEW_SAMPLE
    cache_key = hashlib.sha256(f"prev-v4::{voice_id}::{raw_sample}".encode("utf-8")).hexdigest()

    if cache_key in _PREVIEW_CACHE:
        _PREVIEW_CACHE.move_to_end(cache_key)
        return _PREVIEW_CACHE[cache_key]

    voice_cfg = get_voice_config(voice_id)
    emotion, _ = analyze_emotion(raw_sample)
    clean_text = strip_emojis_and_stickers(raw_sample).replace("\n", " ").strip()
    if not clean_text:
        clean_text = DEFAULT_PREVIEW_SAMPLE

    prosody = get_emotion_prosody(
        emotion=emotion,
        base_rate_pct=0,
        base_pitch_hz=0,
    )
    mp3_bytes = await _synthesize_segment_mp3(
        text=clean_text,
        edge_voice=voice_cfg["edge_voice"],
        rate=prosody["rate"],
        pitch=prosody["pitch"],
        volume=prosody["volume"],
    )
    if not mp3_bytes:
        raise RuntimeError("Neural TTS returned empty preview audio.")

    result = (mp3_bytes, emotion, prosody["label"])

    _PREVIEW_CACHE[cache_key] = result
    while len(_PREVIEW_CACHE) > _PREVIEW_CACHE_MAX:
        _PREVIEW_CACHE.popitem(last=False)

    return result


def _configure_cloudinary() -> bool:
    if not (
        settings.CLOUDINARY_CLOUD_NAME
        and settings.CLOUDINARY_API_KEY
        and settings.CLOUDINARY_API_SECRET
    ):
        return False
    cloudinary.config(
        cloud_name=settings.CLOUDINARY_CLOUD_NAME,
        api_key=settings.CLOUDINARY_API_KEY,
        api_secret=settings.CLOUDINARY_API_SECRET,
        secure=True,
    )
    return True


def _upload_mp3_to_cloudinary(mp3_bytes: bytes, public_id: str) -> Dict[str, Any]:
    """Upload synthesized neural MP3 bytes to Cloudinary under the universe folder."""
    tmp_path = None
    try:
        with tempfile.NamedTemporaryFile(suffix=".mp3", delete=False) as tmp:
            tmp.write(mp3_bytes)
            tmp_path = tmp.name

        res = cloudinary.uploader.upload(
            tmp_path,
            public_id=public_id,
            resource_type="video",
            overwrite=True,
            invalidate=True,
            format="mp3",
        )
        return res
    finally:
        if tmp_path and os.path.exists(tmp_path):
            try:
                os.unlink(tmp_path)
            except OSError:
                pass


async def synthesize_letter_narration(
    text: str,
    voice_id: str,
    universe_id: uuid.UUID,
    provider: str = "edge-tts",
    recipient_name: Optional[str] = None,
    sender_name: Optional[str] = None,
) -> Dict[str, Any]:
    """Synthesize real emotional neural narration MP3 with emojis stripped & interpreted.

    - Analyzes emotional tone from emojis & wording per paragraph.
    - Strips every emoji/sticker so the voice never reads symbol names aloud.
    - Uploads the generated MP3 to Cloudinary under the universe's isolated letter_audio folder.
    """
    cleaned_raw = (text or "").strip()
    if not cleaned_raw:
        raise ValueError("Personal letter text cannot be empty for narration generation.")

    if len(cleaned_raw) > 5000:
        raise ValueError("Letter message exceeds 5,000 character limit for AI narration.")

    text_hash = compute_narration_hash(cleaned_raw, voice_id)
    prefix = getattr(settings, "media_folder_prefix", "")
    prefix_str = prefix if isinstance(prefix, str) else ""
    folder = f"{prefix_str}universes/{str(universe_id)}/letter_audio"
    unique_suffix = uuid.uuid4().hex[:6]
    public_id = f"{folder}/ai_narration_{text_hash[:12]}_{int(time.time())}_{unique_suffix}"

    # Estimate spoken duration conservatively before checking actual uploaded duration
    spoken_preview = strip_emojis_and_stickers(cleaned_raw)
    words_count = max(1, len(spoken_preview.split()))
    estimated_duration = max(2.0, round(words_count / 2.25, 1))

    has_cloudinary = _configure_cloudinary()
    if not has_cloudinary:
        # Offline/test environment without Cloudinary credentials
        delivery_url = f"browser-tts://{voice_id}/{text_hash[:12]}"
        logger.warning("Cloudinary not configured; returning browser-tts descriptor.")
        return {
            "ai_narration_url": delivery_url,
            "ai_narration_public_id": public_id,
            "ai_voice_id": voice_id,
            "ai_voice_provider": "browser-tts",
            "ai_narration_text_hash": text_hash,
            "ai_duration_seconds": estimated_duration,
            "is_ai_enabled": True,
        }

    # Never silently degrade to robotic browser-tts when Cloudinary is active —
    # retry transient neural TTS drops automatically, or surface a clear retry error.
    mp3_bytes, script = await _synthesize_script_to_mp3(
        raw_text=cleaned_raw,
        voice_id=voice_id,
        recipient_name=recipient_name,
        sender_name=sender_name,
    )
    words_count = max(1, len(script["spoken_text"].split()))
    estimated_duration = max(2.0, round(words_count / 2.25, 1))

    upload_res = _upload_mp3_to_cloudinary(mp3_bytes, public_id)
    delivery_url = upload_res.get("secure_url") or upload_res.get("url")
    actual_duration = upload_res.get("duration")
    if actual_duration and float(actual_duration) > 0:
        estimated_duration = round(float(actual_duration), 1)
    if not delivery_url:
        raise RuntimeError("Cloudinary upload succeeded without returning a URL.")

    return {
        "ai_narration_url": delivery_url,
        "ai_narration_public_id": public_id,
        "ai_voice_id": voice_id,
        "ai_voice_provider": "edge-tts",
        "ai_narration_text_hash": text_hash,
        "ai_duration_seconds": estimated_duration,
        "is_ai_enabled": True,
    }
