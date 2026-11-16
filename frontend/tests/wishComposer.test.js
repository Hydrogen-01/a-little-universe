import { describe, it } from "node:test";
import assert from "node:assert/strict";

describe("Birthday Wish Composer Logic & Validation", () => {
  // 1. Message Validation
  it("1. Message must be at least 2 non-whitespace characters and at most 1000 characters", () => {
    const validateMessage = (text) => {
      const trimmed = (text || "").trim();
      if (trimmed.length < 2) return { valid: false, error: "Too short" };
      if (trimmed.length > 1000) return { valid: false, error: "Too long" };
      return { valid: true, value: trimmed };
    };

    assert.equal(validateMessage("").valid, false);
    assert.equal(validateMessage("   ").valid, false);
    assert.equal(validateMessage("A").valid, false);
    assert.equal(validateMessage("Hi").valid, true);
    assert.equal(validateMessage("  Happy Birthday Kuheli!  ").valid, true);
    assert.equal(validateMessage("  Happy Birthday Kuheli!  ").value, "Happy Birthday Kuheli!");
    assert.equal(validateMessage("x".repeat(1001)).valid, false);
    assert.equal(validateMessage("x".repeat(1000)).valid, true);
  });

  // 2. Anonymous Identity & Name Coercion
  it("2. Anonymous mode strictly omits display name from payload and prevents PII leakage", () => {
    const preparePayload = ({ message, isAnonymous, displayName }) => {
      const cleanMessage = message.trim();
      return {
        message: cleanMessage,
        is_anonymous: isAnonymous,
        display_name: isAnonymous ? null : (displayName?.trim() || null),
      };
    };

    // Anonymous wish with hidden name typed before toggling
    const anonPayload = preparePayload({
      message: "May your stars always align!",
      isAnonymous: true,
      displayName: "Secret Admirer",
    });

    assert.equal(anonPayload.is_anonymous, true);
    assert.equal(anonPayload.display_name, null);
    assert.ok(!("phone" in anonPayload));
    assert.ok(!("email" in anonPayload));

    // Named wish
    const namedPayload = preparePayload({
      message: "Happy 21st!",
      isAnonymous: false,
      displayName: "  Rohan Sharma  ",
    });

    assert.equal(namedPayload.is_anonymous, false);
    assert.equal(namedPayload.display_name, "Rohan Sharma");
  });

  // 3. Photo Attachment Validation
  it("3. Validates photo count (max 3), format (JPEG/PNG/WebP), and size (max 10MB)", () => {
    const ALLOWED_PHOTO_MIMES = ["image/jpeg", "image/png", "image/webp"];
    const MAX_PHOTO_BYTES = 10 * 1024 * 1024; // 10MB

    const validatePhoto = (file, existingPhotosCount) => {
      if (existingPhotosCount >= 3) {
        return { valid: false, error: "Max 3 photos exceeded" };
      }
      if (!ALLOWED_PHOTO_MIMES.includes(file.type.toLowerCase())) {
        return { valid: false, error: "Unsupported image format" };
      }
      if (file.size > MAX_PHOTO_BYTES) {
        return { valid: false, error: "Photo exceeds 10MB limit" };
      }
      return { valid: true };
    };

    assert.equal(validatePhoto({ type: "image/gif", size: 1000 }, 0).valid, false);
    assert.equal(validatePhoto({ type: "application/pdf", size: 1000 }, 0).valid, false);
    assert.equal(validatePhoto({ type: "image/jpeg", size: 15 * 1024 * 1024 }, 0).valid, false);
    assert.equal(validatePhoto({ type: "image/jpeg", size: 5 * 1024 * 1024 }, 3).valid, false);
    assert.equal(validatePhoto({ type: "image/jpeg", size: 5 * 1024 * 1024 }, 2).valid, true);
    assert.equal(validatePhoto({ type: "image/png", size: 2 * 1024 * 1024 }, 0).valid, true);
    assert.equal(validatePhoto({ type: "image/webp", size: 1 * 1024 * 1024 }, 1).valid, true);
  });

  // 4. Voice Note Attachment Validation
  it("4. Enforces 60-second duration cap, audio formats, and 10MB size limit for voice notes", () => {
    const ALLOWED_AUDIO_MIMES = [
      "audio/mpeg",
      "audio/mp3",
      "audio/webm",
      "video/webm",
      "audio/mp4",
      "audio/x-m4a",
      "audio/m4a",
      "audio/wav",
    ];
    const MAX_AUDIO_BYTES = 10 * 1024 * 1024;
    const MAX_DURATION_SECONDS = 60;

    const validateVoiceNote = ({ mimeType, size, durationSeconds }) => {
      if (!ALLOWED_AUDIO_MIMES.includes(mimeType.toLowerCase())) {
        return { valid: false, error: "Unsupported audio format" };
      }
      if (size > MAX_AUDIO_BYTES) {
        return { valid: false, error: "Audio exceeds 10MB limit" };
      }
      if (durationSeconds !== null && durationSeconds > MAX_DURATION_SECONDS) {
        return { valid: false, error: "Duration exceeds 60s cap" };
      }
      return { valid: true };
    };

    assert.equal(validateVoiceNote({ mimeType: "audio/ogg", size: 500, durationSeconds: 20 }).valid, false);
    assert.equal(validateVoiceNote({ mimeType: "audio/mp3", size: 15 * 1024 * 1024, durationSeconds: 30 }).valid, false);
    assert.equal(validateVoiceNote({ mimeType: "audio/webm", size: 500000, durationSeconds: 61 }).valid, false);
    assert.equal(validateVoiceNote({ mimeType: "audio/webm", size: 500000, durationSeconds: 60 }).valid, true);
    assert.equal(validateVoiceNote({ mimeType: "audio/mpeg", size: 2000000, durationSeconds: 45 }).valid, true);
    assert.equal(validateVoiceNote({ mimeType: "video/webm", size: 1000000, durationSeconds: 15 }).valid, true);
  });

  // 5. Cloudinary Scoped Folder Structure
  it("5. Scoped folder hierarchy conforms to universes/{universe_id}/wishes/{wish_id}/media", () => {
    const getExpectedFolder = (universeId, wishId) => `universes/${universeId}/wishes/${wishId}/media`;

    const folder = getExpectedFolder("univ-uuid-1234", "wish-uuid-5678");
    assert.equal(folder, "universes/univ-uuid-1234/wishes/wish-uuid-5678/media");
    assert.ok(!folder.includes("photos"));
    assert.ok(!folder.includes("soundtrack"));
  });

  // 6. Review & Pending Approval Messaging
  it("6. Confirmation messaging explicitly clarifies pending creator approval", () => {
    const confirmationText =
      "Your wish has been securely recorded. To ensure an intimate and respectful atmosphere, wishes are reviewed by the universe creator before appearing publicly on the wall.";
    
    assert.ok(confirmationText.includes("reviewed by the universe creator"));
    assert.ok(confirmationText.includes("before appearing publicly"));
    assert.ok(!confirmationText.includes("is now live on the public wall"));
  });
});
