/**
 * Unified Audio Experience Controller (Phase 5.5)
 *
 * Coordinates:
 * - Background Soundtrack (BGM)
 * - Personal Letter Voiceover Narration
 * - AI Narration Fallback
 * - Interactive Love Letter Seal Chime & Sound Effects
 *
 * Enforces:
 * 1. Audio Ducking: Smoothly ducks BGM volume to 20% of previous base value during narration.
 * 2. Exact Restoration: Restores original volume when narration pauses, ends, stops, or errors.
 * 3. Mid-Stream Adjustment: Volume slider adjustments during narration update base volume and maintain 20% multiplier.
 * 4. Global Mute: Silences all channels (BGM, narration, chime); unmute restores volume without auto-restart.
 * 5. Single Audio Coordination: Prevents overlapping voice channels.
 */

export const DUCKING_MULTIPLIER = 0.20;

/**
 * Pure helper to compute effective BGM volume.
 */
export function computeEffectiveBgmVolume(baseVolume, isDucked, isMuted) {
  if (isMuted) return 0;
  const clamped = Math.min(1, Math.max(0, Number(baseVolume) || 0));
  if (isDucked) {
    return Math.round(clamped * DUCKING_MULTIPLIER * 100) / 100;
  }
  return Math.round(clamped * 100) / 100;
}

/**
 * Pure helper to resolve letter audio active stream and fallback priority.
 * Priority: Personal Voiceover > AI Narration > Silent.
 */
export function resolveLetterAudioSource(letterAudio) {
  if (!letterAudio) {
    return { isConfigured: false, narrationType: null, audioUrl: null, duration: 0 };
  }

  // Handle flat public response payload
  if (letterAudio.audio_url) {
    return {
      isConfigured: Boolean(letterAudio.is_configured),
      narrationType: letterAudio.narration_type || "voiceover",
      audioUrl: letterAudio.audio_url,
      duration: letterAudio.duration_seconds || 0,
      voiceoverAvailable: Boolean(letterAudio.voiceover_available),
      aiAvailable: Boolean(letterAudio.ai_available),
    };
  }

  // Handle detailed creator response payload
  const preferred = letterAudio.preferred_source || "voiceover";
  const hasVoiceover = Boolean(letterAudio.voiceover?.url && letterAudio.voiceover?.is_enabled !== false);
  const hasAi = Boolean(letterAudio.ai_narration?.url && letterAudio.ai_narration?.is_enabled !== false);

  if (preferred === "none") {
    return {
      isConfigured: false,
      narrationType: null,
      audioUrl: null,
      duration: 0,
      voiceoverAvailable: hasVoiceover,
      aiAvailable: hasAi,
    };
  }

  if (preferred === "ai") {
    if (hasAi) {
      return {
        isConfigured: true,
        narrationType: "ai",
        audioUrl: letterAudio.ai_narration.url,
        duration: letterAudio.ai_narration.duration_seconds || 0,
        voiceoverAvailable: hasVoiceover,
        aiAvailable: true,
      };
    }
    if (hasVoiceover) {
      return {
        isConfigured: true,
        narrationType: "voiceover",
        audioUrl: letterAudio.voiceover.url,
        duration: letterAudio.voiceover.duration_seconds || 0,
        voiceoverAvailable: true,
        aiAvailable: false,
      };
    }
    return { isConfigured: false, narrationType: null, audioUrl: null, duration: 0, voiceoverAvailable: false, aiAvailable: false };
  }

  // Default: voiceover preferred
  if (hasVoiceover) {
    return {
      isConfigured: true,
      narrationType: "voiceover",
      audioUrl: letterAudio.voiceover.url,
      duration: letterAudio.voiceover.duration_seconds || 0,
      voiceoverAvailable: true,
      aiAvailable: hasAi,
    };
  }

  if (hasAi) {
    return {
      isConfigured: true,
      narrationType: "ai",
      audioUrl: letterAudio.ai_narration.url,
      duration: letterAudio.ai_narration.duration_seconds || 0,
      voiceoverAvailable: false,
      aiAvailable: true,
    };
  }

  return { isConfigured: false, narrationType: null, audioUrl: null, duration: 0, voiceoverAvailable: false, aiAvailable: false };
}

class UnifiedAudioController {
  constructor() {
    this.listeners = new Set();
    this.state = {
      baseBgmVolume: 0.7,
      isMuted: false,
      isDucked: false,
      activeBgmVolume: 0.7,
      isNarrationPlaying: false,
      narrationType: null, // "voiceover" | "ai" | null
      narrationTrackUrl: null,
      activeSourceId: null, // Track specific active audio instance
    };

    // Browser audio element references
    this.bgmAudioElement = null;
    this.narrationAudioElement = null;
  }

  /**
   * Subscribe to state updates. Returns unsubscribe function.
   */
  subscribe(callback) {
    this.listeners.add(callback);
    callback(this.getState());
    return () => {
      this.listeners.delete(callback);
    };
  }

  getState() {
    return { ...this.state };
  }

  notify() {
    const currentState = this.getState();
    this.listeners.forEach((callback) => {
      try {
        callback(currentState);
      } catch (err) {
        console.error("Error in audio controller listener:", err);
      }
    });
  }

  /**
   * Register BGM audio element for direct hardware volume manipulation.
   */
  registerBgmAudio(audioElement) {
    this.bgmAudioElement = audioElement;
    this.syncBgmAudio();
  }

  unregisterBgmAudio(audioElement) {
    if (this.bgmAudioElement === audioElement) {
      this.bgmAudioElement = null;
    }
  }

  /**
   * Register Narration audio element.
   */
  registerNarrationAudio(audioElement) {
    this.narrationAudioElement = audioElement;
    this.syncNarrationAudio();
  }

  unregisterNarrationAudio(audioElement) {
    if (this.narrationAudioElement === audioElement) {
      this.narrationAudioElement = null;
    }
  }

  /**
   * Synchronize volume and mute states to active HTML5 audio nodes.
   */
  syncBgmAudio() {
    if (this.bgmAudioElement) {
      this.bgmAudioElement.volume = this.state.activeBgmVolume;
      this.bgmAudioElement.muted = this.state.isMuted;
    }
  }

  syncNarrationAudio() {
    if (this.narrationAudioElement) {
      this.narrationAudioElement.volume = this.state.isMuted ? 0 : 1.0;
      this.narrationAudioElement.muted = this.state.isMuted;
    }
  }

  /**
   * Update base BGM volume (0.0 to 1.0).
   * If ducking is active, calculates and applies ducked volume immediately.
   */
  setBaseBgmVolume(newVolume) {
    const clamped = Math.min(1, Math.max(0, Number(newVolume) || 0));
    const active = computeEffectiveBgmVolume(clamped, this.state.isDucked, this.state.isMuted);

    this.state = {
      ...this.state,
      baseBgmVolume: clamped,
      activeBgmVolume: active,
    };

    this.syncBgmAudio();
    this.notify();
  }

  /**
   * Toggle global mute.
   */
  toggleGlobalMute() {
    this.setGlobalMute(!this.state.isMuted);
  }

  /**
   * Set global mute state.
   */
  setGlobalMute(muted) {
    const isMuted = Boolean(muted);
    const active = computeEffectiveBgmVolume(this.state.baseBgmVolume, this.state.isDucked, isMuted);

    this.state = {
      ...this.state,
      isMuted,
      activeBgmVolume: active,
    };

    this.syncBgmAudio();
    this.syncNarrationAudio();
    this.notify();
  }

  /**
   * Start letter narration playback and duck BGM to 20%.
   */
  startNarration({ type = "voiceover", url = null, sourceId = "love-letter" } = {}) {
    const isDucked = true;
    const active = computeEffectiveBgmVolume(this.state.baseBgmVolume, isDucked, this.state.isMuted);

    this.state = {
      ...this.state,
      isDucked,
      activeBgmVolume: active,
      isNarrationPlaying: true,
      narrationType: type,
      narrationTrackUrl: url,
      activeSourceId: sourceId,
    };

    this.syncBgmAudio();
    this.syncNarrationAudio();
    this.notify();
  }

  /**
   * Pause narration and restore BGM volume.
   */
  pauseNarration() {
    if (!this.state.isNarrationPlaying && !this.state.isDucked) return;

    const isDucked = false;
    const active = computeEffectiveBgmVolume(this.state.baseBgmVolume, isDucked, this.state.isMuted);

    this.state = {
      ...this.state,
      isDucked,
      activeBgmVolume: active,
      isNarrationPlaying: false,
    };

    this.syncBgmAudio();
    this.notify();
  }

  /**
   * Stop letter narration, reset position and restore BGM volume.
   */
  stopNarration() {
    const isDucked = false;
    const active = computeEffectiveBgmVolume(this.state.baseBgmVolume, isDucked, this.state.isMuted);

    this.state = {
      ...this.state,
      isDucked,
      activeBgmVolume: active,
      isNarrationPlaying: false,
      narrationType: null,
      narrationTrackUrl: null,
      activeSourceId: null,
    };

    if (this.narrationAudioElement) {
      try {
        this.narrationAudioElement.pause();
        this.narrationAudioElement.currentTime = 0;
      } catch {
        // Safe ignore
      }
    }

    this.syncBgmAudio();
    this.notify();
  }

  /**
   * Handler when narration track completes naturally.
   */
  onNarrationEnded() {
    this.stopNarration();
  }

  /**
   * Handler when narration track encounters error.
   */
  onNarrationError(err) {
    console.warn("Letter narration error handled by unified controller:", err);
    this.stopNarration();
  }
}

// Export singleton instance
export const unifiedAudioController = new UnifiedAudioController();
export default unifiedAudioController;
