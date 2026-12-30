"""Unit tests for emotion-aware narration script analysis and voice preview."""

import pytest
from httpx import ASGITransport, AsyncClient
from unittest.mock import AsyncMock, patch

from app.main import app
from app.services.narration_script import (
    strip_emojis_and_stickers,
    analyze_emotion,
    get_emotion_prosody,
    segment_letter_script,
)


def test_strip_emojis_and_stickers_removes_all_non_spoken_symbols():
    raw = "Happy Birthday my love!! ❤️💕🎂✨ [sticker] <3 You shine so bright 🌟🥳"
    cleaned = strip_emojis_and_stickers(raw)

    assert "❤" not in cleaned
    assert "💕" not in cleaned
    assert "🎂" not in cleaned
    assert "✨" not in cleaned
    assert "🌟" not in cleaned
    assert "🥳" not in cleaned
    assert "[sticker]" not in cleaned.lower()
    assert "<3" not in cleaned
    assert "Happy Birthday my love!" in cleaned
    assert "You shine so bright" in cleaned


def test_analyze_emotion_reads_tone_from_emojis_and_words():
    affectionate_tone, _ = analyze_emotion("Always yours my dearest ❤️💕🥰🌹")
    joyful_tone, _ = analyze_emotion("Time to celebrate!! 🎂🎉🥳🎈")
    nostalgic_tone, _ = analyze_emotion("I still remember our very first day 🥺🥹🌙")
    playful_tone, _ = analyze_emotion("Here is to more crazy adventures 🔥😎😜")

    assert affectionate_tone == "affectionate"
    assert joyful_tone == "joyful"
    assert nostalgic_tone == "nostalgic"
    assert playful_tone == "playful"


def test_segment_letter_script_skips_emoji_only_lines_and_keeps_their_emotion():
    raw_letter = (
        "Happy Birthday! 🎉🎂\n\n"
        "❤️💕🥰\n\n"
        "I am so grateful for every memory we share 🥺"
    )
    script = segment_letter_script(raw_letter, recipient_name="Kuheli ✨", sender_name="Sudip ❤️")

    # Never leaks emojis into spoken segments or names
    for seg in script["segments"]:
        assert "🎉" not in seg["spoken_text"]
        assert "🎂" not in seg["spoken_text"]
        assert "❤" not in seg["spoken_text"]
        assert "🥺" not in seg["spoken_text"]
        assert "✨" not in seg["spoken_text"]

    # Emoji-only line did not become an empty spoken segment
    assert all(len(seg["spoken_text"].strip()) > 0 for seg in script["segments"])
    # Opening & closing include stripped names
    assert "Kuheli" in script["segments"][0]["spoken_text"]
    assert "Sudip" in script["segments"][-1]["spoken_text"]
    # Per-paragraph emotions reflected accurately
    emotions = [seg["emotion"] for seg in script["segments"]]
    assert "joyful" in emotions
    assert "nostalgic" in emotions


def test_get_emotion_prosody_clamps_and_formats_edge_tts_strings():
    prosody = get_emotion_prosody("affectionate", base_rate_pct=-2, base_pitch_hz=0)
    assert prosody["rate"].endswith("%")
    assert prosody["pitch"].endswith("Hz")
    assert prosody["volume"].endswith("%")
    assert prosody["rate"] == "-6%"

    clamped = get_emotion_prosody("nostalgic", base_rate_pct=-25, base_pitch_hz=-15)
    assert clamped["rate"] == "-25%"
    assert clamped["pitch"] == "-10Hz"


@pytest.mark.asyncio
async def test_voice_preview_endpoint_returns_mp3_and_emotion_header():
    fake_mp3 = b"ID3\x03\x00\x00\x00\x00\x00\x00fake-mp3-data"
    with patch(
        "app.api.v1.letter_audio.synthesize_preview_mp3",
        new=AsyncMock(return_value=(fake_mp3, "affectionate", "Affectionate & Tender")),
    ):
        transport = ASGITransport(app=app)
        async with AsyncClient(transport=transport, base_url="http://test") as client:
            resp = await client.post(
                "/api/v1/letter-audio/voices/preview",
                json={"voice_id": "en-US-Neural2-F", "text": "Happy Birthday my love ❤️"},
            )
            assert resp.status_code == 200
            assert resp.headers["content-type"].startswith("audio/mpeg")
            assert resp.headers["x-emotion-tone"] == "affectionate"
            assert resp.headers["x-emotion-label"] == "Affectionate & Tender"
            assert resp.content == fake_mp3


def test_strip_variation_selector_heart_suit():
    raw = "Always yours ♥️ and forever ♥"
    cleaned = strip_emojis_and_stickers(raw)
    assert "♥" not in cleaned
    assert "\ufe0f" not in cleaned
    assert "Always yours and forever" == cleaned


def test_generate_request_supports_force_regenerate_flag():
    from app.schemas.letter_audio import AINarrationGenerateRequest

    default_req = AINarrationGenerateRequest()
    assert default_req.force_regenerate is False
    forced_req = AINarrationGenerateRequest(voice_id="en-US-Neural2-D", force_regenerate=True)
    assert forced_req.force_regenerate is True


def test_every_tone_group_has_both_male_and_female_voices():
    from app.services.tts_service import get_curated_ai_voices

    voices = get_curated_ai_voices()
    assert len(voices) == 8

    groups = {}
    for v in voices:
        group = v["tone_group"]
        assert group, f"Voice {v['voice_id']} missing tone_group"
        groups.setdefault(group, set()).add(v["gender"])

    for group, genders in groups.items():
        assert "Female" in genders, f"Tone group '{group}' missing Female option"
        assert "Male" in genders, f"Tone group '{group}' missing Male option"


def test_upload_mp3_to_cloudinary_invalidates_cdn_cache():
    from app.services.tts_service import _upload_mp3_to_cloudinary

    with patch("cloudinary.uploader.upload", return_value={"secure_url": "https://cdn.example/a.mp3"}) as mock_upload:
        res = _upload_mp3_to_cloudinary(b"ID3fake", "universes/u1/letter_audio/ai_narration_abc")
        assert res["secure_url"] == "https://cdn.example/a.mp3"
        kwargs = mock_upload.call_args.kwargs
        assert kwargs["overwrite"] is True
        assert kwargs["invalidate"] is True
        assert kwargs["resource_type"] == "video"
        assert kwargs["format"] == "mp3"


@pytest.mark.asyncio
async def test_synthesize_letter_narration_generates_unique_public_id_per_regeneration():
    import uuid
    from app.services.tts_service import synthesize_letter_narration

    uid = uuid.uuid4()
    fake_script = {"spoken_text": "Happy Birthday dear friend", "overall_emotion": "warm"}

    with patch("app.services.tts_service._configure_cloudinary", return_value=True), patch(
        "app.services.tts_service._synthesize_script_to_mp3",
        new=AsyncMock(return_value=(b"ID3fake", fake_script)),
    ), patch(
        "app.services.tts_service._upload_mp3_to_cloudinary",
        side_effect=lambda _bytes, pid: {"secure_url": f"https://cdn.example/{pid}.mp3", "duration": 6.5},
    ):
        first = await synthesize_letter_narration("Happy Birthday!", "en-US-Neural2-F", uid)
        second = await synthesize_letter_narration("Happy Birthday!", "en-US-Neural2-F", uid)

    assert first["ai_narration_public_id"] != second["ai_narration_public_id"]
    assert first["ai_narration_url"] != second["ai_narration_url"]
    assert second["ai_narration_public_id"].startswith(f"universes/{uid}/letter_audio/ai_narration_")
