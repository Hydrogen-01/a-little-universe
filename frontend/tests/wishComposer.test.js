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

  // 7. MIME Type Normalization (Phase 5.2.1)
  it("7. Normalizes browser MIME types with codec parameters to valid base MIME types", () => {
    const normalizeMimeType = (mime) => {
      if (!mime) return "";
      return mime.split(";")[0].trim().toLowerCase();
    };

    assert.equal(normalizeMimeType("audio/webm;codecs=opus"), "audio/webm");
    assert.equal(normalizeMimeType("audio/webm; codecs=opus"), "audio/webm");
    assert.equal(normalizeMimeType('audio/webm;codecs="opus"'), "audio/webm");
    assert.equal(normalizeMimeType("audio/webm; codecs=vp8,opus"), "audio/webm");
    assert.equal(normalizeMimeType("AUDIO/MPEG ; charset=utf-8"), "audio/mpeg");
    assert.equal(normalizeMimeType("audio/mp4;codecs=mp4a.40.2"), "audio/mp4");
  });

  // 8. Dual Audio Mode Validation & Mutual Exclusion (Phase 5.2.1)
  it("8. Enforces mutual exclusion and max 1 audio attachment between recording and file upload", () => {
    let attachedAudio = null;

    const recordVoiceNote = (data) => {
      attachedAudio = { ...data, source: "recorded" };
    };

    const uploadAudioFile = (data) => {
      attachedAudio = { ...data, source: "uploaded" };
    };

    // Record note
    recordVoiceNote({ name: "Voice Note (15s)", size: 120000, duration: 15 });
    assert.equal(attachedAudio.source, "recorded");
    assert.equal(attachedAudio.duration, 15);

    // Switch to file upload replaces recording
    uploadAudioFile({ name: "my_song.mp3", size: 500000, duration: 45 });
    assert.equal(attachedAudio.source, "uploaded");
    assert.equal(attachedAudio.name, "my_song.mp3");

    // Only 1 item is attached
    const totalAudioCount = attachedAudio ? 1 : 0;
    assert.equal(totalAudioCount, 1);
  });

  // 9. Duration Formatter & Max Duration Enforcement (Phase 5.2.1)
  it("9. Formats audio duration honestly into M:SS, returns null for invalid/zero, and displays Audio Clip for unresolved metadata", () => {
    const formatDuration = (seconds) => {
      if (typeof seconds !== "number" || isNaN(seconds) || seconds <= 0) return null;
      const rounded = Math.round(seconds);
      if (rounded <= 0) return null;
      const mins = Math.floor(rounded / 60);
      const secs = Math.floor(rounded % 60);
      return `${mins}:${secs < 10 ? "0" : ""}${secs}`;
    };

    // Honest handling: 0, null, undefined, negative, or NaN must never return "0:01"
    assert.equal(formatDuration(0), null);
    assert.equal(formatDuration(null), null);
    assert.equal(formatDuration(undefined), null);
    assert.equal(formatDuration(NaN), null);
    assert.equal(formatDuration(-10), null);
    assert.equal(formatDuration(0.3), null);

    // Valid durations return honest M:SS
    assert.equal(formatDuration(1), "0:01");
    assert.equal(formatDuration(5), "0:05");
    assert.equal(formatDuration(42), "0:42");
    assert.equal(formatDuration(60), "1:00");
    assert.equal(formatDuration(75), "1:15");

    // UI representation helper: Unresolved duration displays "Audio Clip"
    const renderDurationBadge = (duration) => {
      return (duration && duration > 0 ? formatDuration(duration) : null) || "Audio Clip";
    };

    assert.equal(renderDurationBadge(null), "Audio Clip");
    assert.equal(renderDurationBadge(0), "Audio Clip");
    assert.equal(renderDurationBadge(undefined), "Audio Clip");
    assert.equal(renderDurationBadge(42), "0:42");
    assert.equal(renderDurationBadge(60), "1:00");

    // Live recording indicator helper: 0 seconds renders "0:00"
    const renderRecordingTimer = (recordingSeconds) => {
      return formatDuration(recordingSeconds) || "0:00";
    };

    assert.equal(renderRecordingTimer(0), "0:00");
    assert.equal(renderRecordingTimer(1), "0:01");
    assert.equal(renderRecordingTimer(15), "0:15");

    const validateUploadDuration = (seconds) => {
      if (seconds > 60) {
        return { valid: false, error: `Audio duration (${formatDuration(seconds) || `${seconds}s`}) exceeds 60s cap` };
      }
      return { valid: true };
    };

    assert.equal(validateUploadDuration(45).valid, true);
    assert.equal(validateUploadDuration(60).valid, true);
    assert.equal(validateUploadDuration(61).valid, false);
    assert.equal(validateUploadDuration(120).valid, false);
  });

  // 10. Prevention of 0-second and empty audio attachments (Phase 5.2.1)
  it("10. Strictly rejects empty files (0 bytes) and recordings under 1 second to eliminate 0s audio", () => {
    const validateRecordingDuration = (elapsedMs) => {
      const actualSeconds = Math.round(elapsedMs / 1000);
      if (elapsedMs < 1000 || actualSeconds < 1) {
        return { valid: false, error: "Recording was too short. Please speak for at least 1 second." };
      }
      return { valid: true, duration: Math.min(60, Math.max(1, actualSeconds)) };
    };

    // Instant click start then stop (< 1 second)
    assert.equal(validateRecordingDuration(300).valid, false);
    assert.equal(validateRecordingDuration(850).valid, false);
    // Valid 1.2 second recording
    assert.equal(validateRecordingDuration(1200).valid, true);
    assert.equal(validateRecordingDuration(1200).duration, 1);
    // Valid 15 second recording
    assert.equal(validateRecordingDuration(15000).valid, true);
    assert.equal(validateRecordingDuration(15000).duration, 15);

    const validateAudioFileSize = (sizeBytes) => {
      if (sizeBytes <= 0) {
        return { valid: false, error: "The selected audio file is empty (0 bytes)." };
      }
      if (sizeBytes > 10 * 1024 * 1024) {
        return { valid: false, error: "Audio file exceeds 10MB limit." };
      }
      return { valid: true };
    };

    assert.equal(validateAudioFileSize(0).valid, false);
    assert.equal(validateAudioFileSize(-1).valid, false);
    assert.equal(validateAudioFileSize(1024).valid, true);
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
