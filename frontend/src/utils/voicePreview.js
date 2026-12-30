/**
 * Browser SpeechSynthesis voice-preview helpers for the Letter Audio Studio.
 *
 * Gives creators an instant, zero-cost preview of how each curated narration
 * voice sounds using matched browser voices, tone (pitch), and cadence (rate).
 */

export const VOICE_PREVIEW_PROFILES = {
  "en-US-Neural2-F": {
    rate: 0.94,
    pitch: 1.12,
    preferredGender: "female",
    preferredNames: ["samantha", "ava", "allison", "victoria", "karen", "moira", "zira", "google us english"],
  },
  "en-US-Neural2-D": {
    rate: 0.96,
    pitch: 0.9,
    preferredGender: "male",
    preferredNames: ["daniel", "alex", "tom", "david", "aaron", "arthur", "fred", "google uk english male"],
  },
  "en-US-Journey-F": {
    rate: 0.89,
    pitch: 1.18,
    preferredGender: "female",
    preferredNames: ["tessa", "fiona", "serena", "kate", "allison", "samantha", "google uk english female"],
  },
  "en-US-Journey-D": {
    rate: 0.88,
    pitch: 0.78,
    preferredGender: "male",
    preferredNames: ["rishi", "oliver", "nathan", "daniel", "alex", "david", "google uk english male"],
  },
  "en-US-Comfort-F": {
    rate: 0.92,
    pitch: 1.06,
    preferredGender: "female",
    preferredNames: ["samantha", "karen", "moira", "ava", "google us english"],
  },
  "en-US-Comfort-M": {
    rate: 0.92,
    pitch: 0.84,
    preferredGender: "male",
    preferredNames: ["daniel", "alex", "david", "tom", "google uk english male"],
  },
  "en-IN-Warm-F": {
    rate: 0.94,
    pitch: 1.04,
    preferredGender: "female",
    preferredNames: ["veena", "lekha", "samantha"],
  },
  "en-IN-Warm-M": {
    rate: 0.94,
    pitch: 0.88,
    preferredGender: "male",
    preferredNames: ["rishi", "daniel", "alex"],
  },
};

export const DEFAULT_PREVIEW_SAMPLE =
  "Happy Birthday! Every day with you feels like a little universe filled with warmth, laughter, and starlight.";

const FEMALE_HINTS = ["female", "samantha", "ava", "allison", "victoria", "karen", "moira", "tessa", "fiona", "serena", "kate", "zira", "susan", "veena", "lekha"];
const MALE_HINTS = ["male", "daniel", "alex", "tom", "david", "aaron", "arthur", "rishi", "oliver", "nathan", "fred", "mark", "james", "richard"];

/**
 * Return tuned rate/pitch/matching profile for a curated voice ID.
 */
export function getVoicePreviewProfile(voice) {
  const voiceId = typeof voice === "string" ? voice : voice?.voice_id;
  if (voiceId && VOICE_PREVIEW_PROFILES[voiceId]) {
    return VOICE_PREVIEW_PROFILES[voiceId];
  }

  const gender = (typeof voice === "object" && voice?.gender ? voice.gender : "").toLowerCase();
  return {
    rate: 0.95,
    pitch: gender === "male" ? 0.9 : 1.08,
    preferredGender: gender === "male" ? "male" : "female",
    preferredNames: [],
  };
}

/**
 * Strip emojis, hearts, pictographs, emoticons, and sticker tags so client-side
 * speech fallback never reads symbol names aloud (e.g., "red heart suit").
 */
export function stripEmojisAndStickers(rawText = "") {
  if (!rawText || typeof rawText !== "string") return "";
  return rawText
    .replace(/\[(?:sticker|gif|emoji|heart|hug|kiss|cake|party|confetti|sparkle)s?\]/gi, " ")
    .replace(/\p{Extended_Pictographic}/gu, " ")
    .replace(/\p{Emoji_Presentation}/gu, " ")
    .replace(/[\u2600-\u27BF]/gu, " ")
    .replace(/\uFE0F|\uFE0E|\u200D|\u200B|\u200C|\u200E|\u200F|\u20E3/gu, "")
    .replace(/(?:<3+|:\)+|:\(+|:D+|;-?\)|xD+|:\*+|\^_\^|T_T|;-?\(|=\)+)/gi, " ")
    .replace(/\s+([,.;!?])/g, "$1")
    .replace(/[ \t]+/g, " ")
    .trim();
}

/**
 * Build a concise, heartfelt preview line (prefers the creator's own opening letter text).
 */
export function buildVoicePreviewText(personalMessage = "", maxLength = 150) {
  const cleaned = stripEmojisAndStickers(personalMessage || "").replace(/\s+/g, " ");
  if (!cleaned) return DEFAULT_PREVIEW_SAMPLE;

  if (cleaned.length <= maxLength) return cleaned;

  const sliced = cleaned.slice(0, maxLength).trimEnd();
  const lastSentenceEnd = Math.max(
    sliced.lastIndexOf("."),
    sliced.lastIndexOf("!"),
    sliced.lastIndexOf("?")
  );
  if (lastSentenceEnd > maxLength * 0.45) {
    return sliced.slice(0, lastSentenceEnd + 1);
  }

  const lastSpace = sliced.lastIndexOf(" ");
  return `${lastSpace > maxLength * 0.5 ? sliced.slice(0, lastSpace) : sliced}.`;
}

/**
 * Select the closest matching browser SpeechSynthesisVoice for a curated profile.
 * Returns null safely when no voices are available.
 */
export function selectMatchingSpeechVoice(availableVoices, voice) {
  if (!Array.isArray(availableVoices) || availableVoices.length === 0) {
    return null;
  }

  const profile = getVoicePreviewProfile(voice);
  const targetLang = (typeof voice === "object" && voice?.language_code ? voice.language_code : "en-US").toLowerCase();
  const targetLangPrefix = targetLang.split("-")[0];

  const englishVoices = availableVoices.filter(
    (v) => v?.lang && v.lang.toLowerCase().startsWith(targetLangPrefix)
  );
  const pool = englishVoices.length > 0 ? englishVoices : availableVoices;

  // 1. Exact preferred name match (ordered by preference, avoiding reusing the same fallback voice)
  for (const preferred of profile.preferredNames) {
    const match = pool.find((v) => v?.name && v.name.toLowerCase().includes(preferred));
    if (match) return match;
  }

  // 2. Gender hint match
  const hints = profile.preferredGender === "male" ? MALE_HINTS : FEMALE_HINTS;
  const genderMatch = pool.find((v) => {
    const name = (v?.name || "").toLowerCase();
    return hints.some((hint) => name.includes(hint));
  });
  if (genderMatch) return genderMatch;

  // 3. Exact locale match
  const localeMatch = pool.find((v) => v?.lang && v.lang.toLowerCase() === targetLang);
  if (localeMatch) return localeMatch;

  return pool[0];
}

/**
 * Determine whether a narration URL represents browser-side speech synthesis
 * (including legacy placeholder URLs generated before real cloud TTS activation).
 */
export function isBrowserTtsUrl(url) {
  if (!url || typeof url !== "string") return false;
  const clean = url.trim();
  if (clean.startsWith("browser-tts://")) return true;
  if (
    /^https:\/\/res\.cloudinary\.com\/[^/]+\/video\/upload\/.*ai_narration_[a-f0-9]+\.mp3$/i.test(
      clean
    )
  ) {
    return true;
  }
  if (/^https:\/\/example\.com\/audio\/ai_narration_[a-f0-9]+\.mp3$/i.test(clean)) {
    return true;
  }
  return false;
}

/**
 * Extract the selected curated voice_id from a browser-tts:// URL if present.
 */
export function extractVoiceIdFromBrowserTtsUrl(url) {
  if (!url || typeof url !== "string") return "en-US-Neural2-F";
  const match = url.trim().match(/^browser-tts:\/\/([^/]+)(?:\/|$)/);
  return match && match[1] ? match[1] : "en-US-Neural2-F";
}

/**
 * Build full spoken text for a birthday love letter (used during synthesized playback).
 */
export function buildFullNarrationText({
  personalMessage = "",
  recipientName = "",
  senderName = "",
} = {}) {
  const parts = [];
  const safeRecipient = stripEmojisAndStickers(recipientName || "");
  const safeMessage = stripEmojisAndStickers(personalMessage || "");
  const safeSender = stripEmojisAndStickers(senderName || "");

  if (safeRecipient) {
    parts.push(`Dearest ${safeRecipient}.`);
  }
  if (safeMessage) {
    parts.push(/[.!?]$/.test(safeMessage) ? safeMessage : `${safeMessage}.`);
  }
  if (safeSender) {
    parts.push(`With love, ${safeSender}.`);
  }

  return parts.join(" ").trim() || DEFAULT_PREVIEW_SAMPLE;
}
