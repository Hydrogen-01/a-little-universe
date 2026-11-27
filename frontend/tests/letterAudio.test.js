import { describe, it, beforeEach } from "node:test";
import assert from "node:assert/strict";

import {
  computeEffectiveBgmVolume,
  resolveLetterAudioSource,
  DUCKING_MULTIPLIER,
  unifiedAudioController,
} from "../src/services/unifiedAudioController.js";

describe("Phase 5.5: Unified Audio Controller & Letter Audio Unit Tests", () => {
  beforeEach(() => {
    // Reset controller to baseline
    unifiedAudioController.setGlobalMute(false);
    unifiedAudioController.stopNarration();
    unifiedAudioController.setBaseBgmVolume(0.7);
  });

  describe("Audio Ducking Math & Bounds Clamping", () => {
    it("should accurately compute 20% ducked volume for standard base volumes", () => {
      assert.equal(DUCKING_MULTIPLIER, 0.20);
      assert.equal(computeEffectiveBgmVolume(0.7, true, false), 0.14);
      assert.equal(computeEffectiveBgmVolume(1.0, true, false), 0.20);
      assert.equal(computeEffectiveBgmVolume(0.5, true, false), 0.10);
      assert.equal(computeEffectiveBgmVolume(0.85, true, false), 0.17);
    });

    it("should return exact base volume when not ducked", () => {
      assert.equal(computeEffectiveBgmVolume(0.7, false, false), 0.70);
      assert.equal(computeEffectiveBgmVolume(0.42, false, false), 0.42);
      assert.equal(computeEffectiveBgmVolume(1.0, false, false), 1.0);
    });

    it("should return 0 whenever isMuted is true, regardless of ducking state", () => {
      assert.equal(computeEffectiveBgmVolume(0.7, false, true), 0);
      assert.equal(computeEffectiveBgmVolume(0.7, true, true), 0);
      assert.equal(computeEffectiveBgmVolume(1.0, true, true), 0);
    });

    it("should clamp out-of-bound base volume inputs safely between 0 and 1", () => {
      assert.equal(computeEffectiveBgmVolume(-0.5, false, false), 0);
      assert.equal(computeEffectiveBgmVolume(1.5, false, false), 1.0);
      assert.equal(computeEffectiveBgmVolume(1.5, true, false), 0.20);
    });
  });

  describe("UnifiedAudioController Lifecycle & State Transitions", () => {
    it("should smoothly duck BGM to 20% on startNarration and restore on pauseNarration", () => {
      unifiedAudioController.setBaseBgmVolume(0.7);
      assert.equal(unifiedAudioController.getState().activeBgmVolume, 0.7);
      assert.equal(unifiedAudioController.getState().isDucked, false);

      // Start voiceover narration
      unifiedAudioController.startNarration({ type: "voiceover", url: "https://example.com/vo.mp3" });
      const duckedState = unifiedAudioController.getState();
      assert.equal(duckedState.isDucked, true);
      assert.equal(duckedState.isNarrationPlaying, true);
      assert.equal(duckedState.narrationType, "voiceover");
      assert.equal(duckedState.activeBgmVolume, 0.14);

      // Pause narration -> restores BGM volume immediately
      unifiedAudioController.pauseNarration();
      const pausedState = unifiedAudioController.getState();
      assert.equal(pausedState.isDucked, false);
      assert.equal(pausedState.isNarrationPlaying, false);
      assert.equal(pausedState.activeBgmVolume, 0.7);
    });

    it("should restore exact volume on onNarrationEnded and stopNarration", () => {
      unifiedAudioController.setBaseBgmVolume(0.8);
      unifiedAudioController.startNarration({ type: "ai", url: "https://example.com/ai.mp3" });
      assert.equal(unifiedAudioController.getState().activeBgmVolume, 0.16);

      // Trigger track end
      unifiedAudioController.onNarrationEnded();
      assert.equal(unifiedAudioController.getState().isDucked, false);
      assert.equal(unifiedAudioController.getState().activeBgmVolume, 0.8);
      assert.equal(unifiedAudioController.getState().narrationType, null);
    });

    it("should preserve ducking multiplier when volume slider is adjusted mid-stream", () => {
      unifiedAudioController.setBaseBgmVolume(0.7);
      unifiedAudioController.startNarration({ type: "voiceover", url: "https://example.com/vo.mp3" });
      assert.equal(unifiedAudioController.getState().activeBgmVolume, 0.14);

      // User drags volume slider to 0.9 while voiceover is actively speaking
      unifiedAudioController.setBaseBgmVolume(0.9);
      const adjustedState = unifiedAudioController.getState();
      assert.equal(adjustedState.baseBgmVolume, 0.9);
      assert.equal(adjustedState.isDucked, true);
      assert.equal(adjustedState.activeBgmVolume, 0.18); // 0.9 * 0.20 = 0.18

      // Voiceover completes -> restores to new base volume 0.9
      unifiedAudioController.stopNarration();
      assert.equal(unifiedAudioController.getState().activeBgmVolume, 0.9);
    });

    it("should handle global mute and unmute without losing ducking context", () => {
      unifiedAudioController.setBaseBgmVolume(0.7);
      unifiedAudioController.startNarration({ type: "voiceover" });
      assert.equal(unifiedAudioController.getState().activeBgmVolume, 0.14);

      // Mute all
      unifiedAudioController.toggleGlobalMute();
      assert.equal(unifiedAudioController.getState().isMuted, true);
      assert.equal(unifiedAudioController.getState().activeBgmVolume, 0);

      // Unmute all -> returns to ducked volume 0.14 since narration is still playing
      unifiedAudioController.toggleGlobalMute();
      assert.equal(unifiedAudioController.getState().isMuted, false);
      assert.equal(unifiedAudioController.getState().activeBgmVolume, 0.14);

      // Stop narration -> returns to full 0.7
      unifiedAudioController.stopNarration();
      assert.equal(unifiedAudioController.getState().activeBgmVolume, 0.7);
    });

    it("should notify subscribed listeners whenever state transitions occur", () => {
      let notificationCount = 0;
      let lastReportedState = null;

      const unsubscribe = unifiedAudioController.subscribe((state) => {
        notificationCount++;
        lastReportedState = state;
      });

      // Initial subscription notifies immediately
      assert.equal(notificationCount, 1);
      assert.equal(lastReportedState.isDucked, false);

      unifiedAudioController.startNarration({ type: "voiceover" });
      assert.equal(notificationCount, 2);
      assert.equal(lastReportedState.isDucked, true);

      unifiedAudioController.stopNarration();
      assert.equal(notificationCount, 3);
      assert.equal(lastReportedState.isDucked, false);

      unsubscribe();
      unifiedAudioController.setBaseBgmVolume(0.5);
      // No more notifications after unsubscribe
      assert.equal(notificationCount, 3);
    });
  });

  describe("Resolution Priority & Fallback Logic", () => {
    it("should resolve voiceover when both voiceover and AI narration exist by default", () => {
      const config = {
        preferred_source: "voiceover",
        voiceover: { url: "https://res.cloudinary.com/demo/voiceover.mp3", duration_seconds: 45, is_enabled: true },
        ai_narration: { url: "https://res.cloudinary.com/demo/ai.mp3", duration_seconds: 40, is_enabled: true },
      };
      const resolved = resolveLetterAudioSource(config);
      assert.equal(resolved.isConfigured, true);
      assert.equal(resolved.narrationType, "voiceover");
      assert.equal(resolved.audioUrl, config.voiceover.url);
      assert.equal(resolved.duration, 45);
      assert.equal(resolved.voiceoverAvailable, true);
      assert.equal(resolved.aiAvailable, true);
    });

    it("should fallback to AI narration if voiceover is deleted or absent", () => {
      const config = {
        preferred_source: "voiceover",
        voiceover: null,
        ai_narration: { url: "https://res.cloudinary.com/demo/ai.mp3", duration_seconds: 38, is_enabled: true },
      };
      const resolved = resolveLetterAudioSource(config);
      assert.equal(resolved.isConfigured, true);
      assert.equal(resolved.narrationType, "ai");
      assert.equal(resolved.audioUrl, config.ai_narration.url);
      assert.equal(resolved.duration, 38);
      assert.equal(resolved.voiceoverAvailable, false);
      assert.equal(resolved.aiAvailable, true);
    });

    it("should respect preferred_source = 'ai' even if voiceover is available", () => {
      const config = {
        preferred_source: "ai",
        voiceover: { url: "https://res.cloudinary.com/demo/voiceover.mp3", duration_seconds: 45, is_enabled: true },
        ai_narration: { url: "https://res.cloudinary.com/demo/ai.mp3", duration_seconds: 40, is_enabled: true },
      };
      const resolved = resolveLetterAudioSource(config);
      assert.equal(resolved.isConfigured, true);
      assert.equal(resolved.narrationType, "ai");
      assert.equal(resolved.audioUrl, config.ai_narration.url);
    });

    it("should return silent when preferred_source = 'none'", () => {
      const config = {
        preferred_source: "none",
        voiceover: { url: "https://res.cloudinary.com/demo/voiceover.mp3", is_enabled: true },
        ai_narration: { url: "https://res.cloudinary.com/demo/ai.mp3", is_enabled: true },
      };
      const resolved = resolveLetterAudioSource(config);
      assert.equal(resolved.isConfigured, false);
      assert.equal(resolved.narrationType, null);
      assert.equal(resolved.audioUrl, null);
    });

    it("should resolve flat public payload correctly", () => {
      const pubPayload = {
        is_configured: true,
        narration_type: "voiceover",
        audio_url: "https://res.cloudinary.com/demo/public_vo.mp3",
        duration_seconds: 52,
        voiceover_available: true,
        ai_available: true,
      };
      const resolved = resolveLetterAudioSource(pubPayload);
      assert.equal(resolved.isConfigured, true);
      assert.equal(resolved.narrationType, "voiceover");
      assert.equal(resolved.audioUrl, pubPayload.audio_url);
      assert.equal(resolved.duration, 52);
    });
  });
});
