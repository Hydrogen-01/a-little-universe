import { describe, it } from "node:test";
import assert from "node:assert/strict";
import {
  getVoicePreviewProfile,
  buildVoicePreviewText,
  selectMatchingSpeechVoice,
  isBrowserTtsUrl,
  extractVoiceIdFromBrowserTtsUrl,
  buildFullNarrationText,
  stripEmojisAndStickers,
  DEFAULT_PREVIEW_SAMPLE,
} from "../src/utils/voicePreview.js";

describe("Letter Audio Per-Voice Preview Utilities", () => {
  it("1. returns distinct tuned pitch/rate profiles for all 4 curated voices", () => {
    const f1 = getVoicePreviewProfile("en-US-Neural2-F");
    const m1 = getVoicePreviewProfile("en-US-Neural2-D");
    const f2 = getVoicePreviewProfile("en-US-Journey-F");
    const m2 = getVoicePreviewProfile("en-US-Journey-D");

    assert.equal(f1.preferredGender, "female");
    assert.equal(m1.preferredGender, "male");
    assert.ok(f1.pitch > m1.pitch);
    assert.ok(f2.pitch > m2.pitch);
    assert.notEqual(f1.rate, f2.rate);
    assert.notEqual(m1.pitch, m2.pitch);
  });

  it("2. falls back gracefully for unknown voice IDs respecting gender metadata", () => {
    const maleFallback = getVoicePreviewProfile({ voice_id: "custom-m", gender: "Male" });
    const femaleFallback = getVoicePreviewProfile({ voice_id: "custom-f", gender: "Female" });
    assert.equal(maleFallback.preferredGender, "male");
    assert.equal(femaleFallback.preferredGender, "female");
    assert.ok(femaleFallback.pitch > maleFallback.pitch);
  });

  it("3. buildVoicePreviewText uses creator's letter when provided and trims cleanly", () => {
    assert.equal(buildVoicePreviewText(""), DEFAULT_PREVIEW_SAMPLE);
    assert.equal(buildVoicePreviewText("   "), DEFAULT_PREVIEW_SAMPLE);
    assert.equal(
      buildVoicePreviewText("Happy birthday my love! You shine so bright."),
      "Happy birthday my love! You shine so bright."
    );

    const longLetter =
      "Every single morning I wake up grateful for you. You bring warmth and joy to every corner of our lives. May this year be filled with calm skies, spontaneous laughter, and every dream you hold close to your heart.";
    const trimmed = buildVoicePreviewText(longLetter, 130);
    assert.ok(trimmed.length <= 131);
    assert.ok(trimmed.endsWith("."));
  });

  it("4. selectMatchingSpeechVoice picks distinct matching voices by preference and gender", () => {
    const mockVoices = [
      { name: "Albert", lang: "en-US" },
      { name: "Samantha", lang: "en-US" },
      { name: "Daniel", lang: "en-GB" },
      { name: "Rishi", lang: "en-IN" },
      { name: "Tessa", lang: "en-ZA" },
    ];

    const serene = selectMatchingSpeechVoice(mockVoices, { voice_id: "en-US-Neural2-F", gender: "Female", language_code: "en-US" });
    const cosmic = selectMatchingSpeechVoice(mockVoices, { voice_id: "en-US-Neural2-D", gender: "Male", language_code: "en-US" });
    const poetic = selectMatchingSpeechVoice(mockVoices, { voice_id: "en-US-Journey-F", gender: "Female", language_code: "en-US" });
    const deep = selectMatchingSpeechVoice(mockVoices, { voice_id: "en-US-Journey-D", gender: "Male", language_code: "en-US" });

    assert.equal(serene.name, "Samantha");
    assert.equal(cosmic.name, "Daniel");
    assert.equal(poetic.name, "Tessa");
    assert.equal(deep.name, "Rishi");
  });

  it("5. selectMatchingSpeechVoice returns null safely when browser has no voices", () => {
    assert.equal(selectMatchingSpeechVoice([], "en-US-Neural2-F"), null);
    assert.equal(selectMatchingSpeechVoice(null, "en-US-Neural2-F"), null);
  });

  it("6. isBrowserTtsUrl detects browser-tts:// descriptors and legacy mock AI URLs only", () => {
    assert.equal(isBrowserTtsUrl("browser-tts://en-US-Neural2-F/abc123def456"), true);
    assert.equal(
      isBrowserTtsUrl("https://res.cloudinary.com/demo/video/upload/universes/123/letter_audio/ai_narration_abc123.mp3"),
      true
    );
    assert.equal(isBrowserTtsUrl("https://example.com/audio/ai_narration_deadbeef1234.mp3"), true);
    assert.equal(
      isBrowserTtsUrl("https://res.cloudinary.com/demo/video/upload/universes/123/letter_audio/voiceover_xyz.mp3"),
      false
    );
    assert.equal(isBrowserTtsUrl(""), false);
    assert.equal(isBrowserTtsUrl(null), false);
  });

  it("7. extractVoiceIdFromBrowserTtsUrl extracts voice id safely with default fallback", () => {
    assert.equal(extractVoiceIdFromBrowserTtsUrl("browser-tts://en-US-Journey-D/a1b2c3"), "en-US-Journey-D");
    assert.equal(extractVoiceIdFromBrowserTtsUrl("https://res.cloudinary.com/demo/video/upload/ai.mp3"), "en-US-Neural2-F");
    assert.equal(extractVoiceIdFromBrowserTtsUrl(null), "en-US-Neural2-F");
  });

  it("8. buildFullNarrationText reads recipient, message, and sender cleanly", () => {
    const full = buildFullNarrationText({
      recipientName: "Kuheli",
      personalMessage: "You light up every room.",
      senderName: "Sudip",
    });
    assert.equal(full, "Dearest Kuheli. You light up every room. With love, Sudip.");
    assert.equal(buildFullNarrationText({}), DEFAULT_PREVIEW_SAMPLE);
  });

  it("9. stripEmojisAndStickers removes hearts (♥/❤️), stickers, and emoticons from narration text", () => {
    const raw = "Happy Birthday my love ♥️❤️💕🎂 [sticker] <3";
    assert.equal(stripEmojisAndStickers(raw), "Happy Birthday my love");
    const full = buildFullNarrationText({
      recipientName: "Kuheli ✨",
      personalMessage: "You deserve the world ♥️",
      senderName: "Sudip ❤️",
    });
    assert.equal(full, "Dearest Kuheli. You deserve the world. With love, Sudip.");
    assert.ok(!full.includes("♥"));
    assert.ok(!full.includes("❤"));
    assert.ok(!full.includes("✨"));
  });
});
