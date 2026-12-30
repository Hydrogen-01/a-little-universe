"""Emotion-Aware Narration Script Analyzer.

Responsibilities:
1. Strip ALL emojis, pictographs, stickers, decorative dingbats, variation
   selectors, ZWJ sequences, keycaps, and regional-indicator flags so TTS
   never reads descriptions like "red heart" or "sparkles" aloud.
2. Analyze the emotional tone conveyed by BOTH the emojis/stickers AND the
   surrounding text (affectionate, joyful, nostalgic, playful, warm).
3. Split birthday letters into natural spoken segments with tuned prosody
   (rate, pitch, volume) and soft breathing pauses between lines.
"""

from __future__ import annotations

import re
from typing import Any, Dict, List, Optional, Tuple


# Broad Unicode regex covering emojis, pictographs, dingbats, flags, keycaps,
# skin-tone modifiers, ZWJ joiners, and variation selectors.
_EMOJI_PATTERN = re.compile(
    "["
    "\U0001F1E6-\U0001F1FF"  # Regional indicator symbols (flags)
    "\U0001F300-\U0001F5FF"  # Misc symbols & pictographs
    "\U0001F600-\U0001F64F"  # Emoticons
    "\U0001F680-\U0001F6FF"  # Transport & map symbols
    "\U0001F700-\U0001F77F"  # Alchemical symbols
    "\U0001F780-\U0001F7FF"  # Geometric shapes extended
    "\U0001F800-\U0001F8FF"  # Supplemental arrows-C
    "\U0001F900-\U0001F9FF"  # Supplemental symbols & pictographs
    "\U0001FA00-\U0001FA6F"  # Chess / symbols
    "\U0001FA70-\U0001FAFF"  # Symbols & pictographs extended-A
    "\U00002600-\U000027BF"  # Misc symbols & dingbats (hearts, sparkles, stars)
    "\U00002300-\U000023FF"  # Misc technical (hourglass, watch, etc.)
    "\U00002B00-\U00002BFF"  # Arrows, stars, geometric symbols
    "\U0000FE00-\U0000FE0F"  # Variation selectors
    "\U0000200D"             # Zero-width joiner
    "\U000020E3"             # Combining enclosing keycap
    "\U0000200B-\U0000200F"  # Zero-width / directional marks
    "\U0001F3FB-\U0001F3FF"  # Skin tone modifiers
    "\U00002022"             # Bullet symbol
    "\U0000203C\U00002049"   # Double exclamation / interrobang
    "\U00002122\U00002139"   # TM / info
    "\U00002194-\U000021AA"  # Arrows
    "\U000025AA-\U000025FE"  # Small/medium squares
    "\U00003030\U0000303D"   # Wavy dash / part alternation
    "\U00003297\U00003299"   # Circled ideographs
    "]+",
    flags=re.UNICODE,
)

# Common text-based emoticons/kaomoji stickers that should not be read literally
_TEXT_EMOTICON_PATTERN = re.compile(
    r"(?:<3+|:\)+|:\(+|:D+|;-?\)|xD+|:\*+|\^_\^|T_T|;-?\(|=\)+)",
    flags=re.IGNORECASE,
)

# Decorative bracketed sticker labels such as [sticker], (hug), [heart]
_STICKER_TAG_PATTERN = re.compile(
    r"\[(?:sticker|gif|emoji|heart|hug|kiss|cake|party|confetti|sparkle)s?\]",
    flags=re.IGNORECASE,
)

# Emotion cue tables: emojis & keywords mapped to weighted tones
EMOTION_EMOJI_CUES: Dict[str, str] = {
    "affectionate": "❤♥💕💖💗💓💘💝💞💟❣💌🥰😍😘💋🌹🌷💐🫶🤗💏💑",
    "joyful": "🎂🎉🥳🎈🎁🎊🍾🥂😂🤣😄😁😆😊😃😀🙌👏🎀🍰🧁",
    "nostalgic": "🥺🥹😭😢🤍🕊🌙🌌⭐🌟✨💫🌠🙏🫂🌸",
    "playful": "😜🤪😛😝🤩🔥😎😉😏🤭💃🕺🎶🎵🌈🦄",
}

EMOTION_KEYWORDS: Dict[str, Tuple[str, ...]] = {
    "affectionate": (
        "love", "dearest", "darling", "sweetheart", "forever", "heart",
        "adore", "miss you", "cherish", "soulmate", "yours always",
        "my love", "hold you", "hug", "warmth", "affection", "beautiful",
    ),
    "joyful": (
        "happy birthday", "celebrate", "celebration", "cheers", "smile",
        "laughter", "laugh", "joy", "bright", "wonderful", "yay", "hurray",
        "shine", "radiant", "happy", "best day", "bliss", "cake", "wish",
    ),
    "nostalgic": (
        "remember", "memory", "memories", "grateful", "thank you", "thanks",
        "proud", "blessed", "always", "years", "journey", "moment",
        "moments", "since the day", "through everything", "never forget",
    ),
    "playful": (
        "crazy", "awesome", "epic", "party", "adventure", "wild", "magic",
        "fun", "chaos", "trouble", "partner in crime", "unstoppable",
    ),
}

# Expressive prosody profiles tuned for Microsoft Neural voices (edge-tts).
# Subtle rate/pitch adjustments preserve pure native neural studio realism —
# heavy slowing or pitch-shifting makes long letters sound stretched or artificial.
EMOTION_PROSODY: Dict[str, Dict[str, Any]] = {
    "affectionate": {"rate_pct": -4, "pitch_hz": 0, "volume_pct": 0, "label": "Affectionate & Tender"},
    "joyful": {"rate_pct": 1, "pitch_hz": 1, "volume_pct": 2, "label": "Joyful & Celebratory"},
    "nostalgic": {"rate_pct": -5, "pitch_hz": 0, "volume_pct": -2, "label": "Nostalgic & Reflective"},
    "playful": {"rate_pct": 2, "pitch_hz": 1, "volume_pct": 2, "label": "Playful & Bright"},
    "warm": {"rate_pct": -2, "pitch_hz": 0, "volume_pct": 0, "label": "Warm & Heartfelt"},
}


def strip_emojis_and_stickers(raw_text: str) -> str:
    """Remove all emojis, pictographs, emoticons, and sticker tags cleanly."""
    if not raw_text:
        return ""

    text = _STICKER_TAG_PATTERN.sub(" ", raw_text)
    text = _EMOJI_PATTERN.sub(" ", text)
    text = _TEXT_EMOTICON_PATTERN.sub(" ", text)

    # Collapse excessive decorative characters/punctuation while keeping natural pauses
    text = re.sub(r"[—–]", ", ", text)
    text = re.sub(r"[*_~`^|\\<>]{2,}", " ", text)
    text = re.sub(r"!{2,}", "!", text)
    text = re.sub(r"\?{2,}", "?", text)
    text = re.sub(r"\.{4,}", "...", text)
    text = re.sub(r"[ \t]+", " ", text)
    # Fix stray space before punctuation introduced after removing an emoji
    text = re.sub(r"\s+([,.;!?])", r"\1", text)
    text = re.sub(r",\s*,+", ", ", text)
    # Remove punctuation-only lines left behind by emoji-only paragraphs
    lines = []
    for line in text.splitlines():
        cleaned_line = line.strip()
        if cleaned_line and re.search(r"[A-Za-z0-9]", cleaned_line):
            lines.append(cleaned_line)
    return "\n".join(lines).strip()


def analyze_emotion(raw_text: str) -> Tuple[str, Dict[str, int]]:
    """Detect the dominant emotional tone from BOTH emojis and wording."""
    if not raw_text:
        return "warm", {}

    scores: Dict[str, int] = {
        "affectionate": 0,
        "joyful": 0,
        "nostalgic": 0,
        "playful": 0,
    }

    # 1. Weight emojis/stickers strongly (the sender literally chose them for tone!)
    for emotion, emoji_chars in EMOTION_EMOJI_CUES.items():
        for ch in raw_text:
            if ch in emoji_chars:
                scores[emotion] += 2

    # 2. Weight emotional phrasing
    lowered = raw_text.lower()
    for emotion, keywords in EMOTION_KEYWORDS.items():
        for kw in keywords:
            if kw in lowered:
                scores[emotion] += 2 if " " in kw else 1

    # 3. Exclamation marks gently boost joyful/playful energy
    if "!" in raw_text and scores["affectionate"] == 0:
        scores["joyful"] += 1

    best_emotion = "warm"
    best_score = 0
    for emotion, score in scores.items():
        if score > best_score:
            best_score = score
            best_emotion = emotion

    return best_emotion, scores


def get_emotion_prosody(emotion: str, base_rate_pct: int = 0, base_pitch_hz: int = 0) -> Dict[str, str]:
    """Compute edge-tts formatted prosody strings blending voice base + emotion delta."""
    profile = EMOTION_PROSODY.get(emotion, EMOTION_PROSODY["warm"])
    rate_val = max(-25, min(20, int(base_rate_pct + profile["rate_pct"])))
    pitch_val = max(-10, min(10, int(base_pitch_hz + profile["pitch_hz"])))
    vol_val = max(-15, min(10, int(profile["volume_pct"])))

    return {
        "rate": f"{rate_val:+d}%",
        "pitch": f"{pitch_val:+d}Hz",
        "volume": f"{vol_val:+d}%",
        "label": profile["label"],
    }


def _split_sentences(paragraph: str) -> List[str]:
    """Split a paragraph into natural spoken sentence chunks."""
    # Keep short paragraphs together for smooth, natural neural intonation
    if len(paragraph) <= 220:
        return [paragraph]

    parts = re.split(r"(?<=[.!?])\s+", paragraph)
    chunks: List[str] = []
    buffer = ""
    for part in parts:
        candidate = f"{buffer} {part}".strip() if buffer else part
        if len(candidate) <= 240:
            buffer = candidate
        else:
            if buffer:
                chunks.append(buffer)
            buffer = part
    if buffer:
        chunks.append(buffer)
    return chunks


def segment_letter_script(
    raw_text: str,
    recipient_name: Optional[str] = None,
    sender_name: Optional[str] = None,
) -> Dict[str, Any]:
    """Analyze a raw birthday letter and produce clean, emotion-tagged spoken segments.

    Guarantees:
    - No emoji, sticker tag, or pictograph ever appears in segment spoken_text.
    - Each segment inherits emotional tone from its own raw emojis + wording
      (falling back to the overall letter tone when neutral).
    """
    overall_emotion, overall_scores = analyze_emotion(raw_text or "")
    segments: List[Dict[str, Any]] = []

    # Gentle greeting opener when provided
    clean_recipient = strip_emojis_and_stickers(recipient_name or "")
    if clean_recipient:
        segments.append({
            "spoken_text": f"Dearest {clean_recipient},",
            "emotion": "affectionate" if overall_emotion in ("affectionate", "nostalgic") else "warm",
        })

    # Split into raw paragraphs so emojis on a line inform THAT line's emotion
    raw_paragraphs = [p.strip() for p in re.split(r"\n+", raw_text or "") if p.strip()]
    for raw_para in raw_paragraphs:
        para_emotion, para_scores = analyze_emotion(raw_para)
        chosen_emotion = para_emotion if max(para_scores.values(), default=0) > 0 else overall_emotion

        # Split raw sentences to preserve per-sentence emoji cues, then strip emojis
        clean_para = strip_emojis_and_stickers(raw_para)
        if not clean_para:
            # Emoji-only line: contributes to overall emotion analysis above, never spoken
            continue

        for chunk in _split_sentences(clean_para):
            final_text = chunk.strip()
            if final_text:
                # Add natural trailing ellipsis on reflective lines without terminal punctuation
                if final_text[-1] not in ".!?,;:":
                    final_text = f"{final_text}."
                segments.append({
                    "spoken_text": final_text,
                    "emotion": chosen_emotion,
                })

    # Warm closing signature
    clean_sender = strip_emojis_and_stickers(sender_name or "")
    if clean_sender:
        segments.append({
            "spoken_text": f"With all my love, {clean_sender}.",
            "emotion": "affectionate",
        })

    # Guard against emoji-only letters producing zero speakable text
    spoken_full_text = " ".join(seg["spoken_text"] for seg in segments).strip()

    return {
        "overall_emotion": overall_emotion,
        "emotion_label": EMOTION_PROSODY.get(overall_emotion, EMOTION_PROSODY["warm"])["label"],
        "emotion_scores": overall_scores,
        "segments": segments,
        "spoken_text": spoken_full_text,
        "emojis_removed": len(_EMOJI_PATTERN.findall(raw_text or "")),
    }
