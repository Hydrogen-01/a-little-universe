import { useState, useEffect, useRef, useCallback } from "react";
import { motion, AnimatePresence, useReducedMotion } from "framer-motion";
import {
  Sparkles,
  Heart,
  X,
  Volume2,
  VolumeX,
  Check,
  Mic,
  Play,
  Pause,
  Loader2,
  Headphones,
} from "lucide-react";
import { getTheme } from "../config/themes";
import universeApi from "../api/universeApi";
import {
  unifiedAudioController,
  resolveLetterAudioSource,
} from "../services/unifiedAudioController";
import {
  isBrowserTtsUrl,
  extractVoiceIdFromBrowserTtsUrl,
  getVoicePreviewProfile,
  selectMatchingSpeechVoice,
  buildFullNarrationText,
} from "../utils/voicePreview";

/**
 * Realistic Web Audio synthesizer for wax seal chime & organic parchment folding/unfolding SFX
 */
class LetterFoleyAudio {
  constructor() {
    this.ctx = null;
    this.noiseBuffer = null;
  }

  init() {
    if (!this.ctx && typeof window !== "undefined") {
      const AudioCtx = window.AudioContext || window.webkitAudioContext;
      if (AudioCtx) this.ctx = new AudioCtx();
    }
    if (this.ctx && this.ctx.state === "suspended") {
      this.ctx.resume();
    }
    if (this.ctx && !this.noiseBuffer) {
      // Pre-generate 1.5s of textured pink-ish noise for realistic paper fiber friction
      const sampleRate = this.ctx.sampleRate;
      const length = Math.floor(sampleRate * 1.5);
      const buffer = this.ctx.createBuffer(1, length, sampleRate);
      const data = buffer.getChannelData(0);
      let b0 = 0;
      let b1 = 0;
      let b2 = 0;
      for (let i = 0; i < length; i++) {
        const white = Math.random() * 2 - 1;
        b0 = 0.997 * b0 + white * 0.029;
        b1 = 0.985 * b1 + white * 0.032;
        b2 = 0.950 * b2 + white * 0.048;
        // Blend soft body noise with crisp high-frequency parchment crinkle
        data[i] = (b0 + b1 + b2) * 1.2 + white * 0.35;
      }
      this.noiseBuffer = buffer;
    }
  }

  _playPaperSweep({
    startOffset = 0,
    duration = 0.38,
    freqStart = 1200,
    freqEnd = 2600,
    q = 1.4,
    peakGain = 0.14,
  }) {
    if (!this.ctx || !this.noiseBuffer) return;
    try {
      const now = this.ctx.currentTime + startOffset;
      const src = this.ctx.createBufferSource();
      src.buffer = this.noiseBuffer;

      const filter = this.ctx.createBiquadFilter();
      filter.type = "bandpass";
      filter.Q.setValueAtTime(q, now);
      filter.frequency.setValueAtTime(freqStart, now);
      filter.frequency.exponentialRampToValueAtTime(Math.max(120, freqEnd), now + duration);

      // Gentle shelf to avoid harsh hiss
      const highCut = this.ctx.createBiquadFilter();
      highCut.type = "lowpass";
      highCut.frequency.setValueAtTime(4800, now);

      const gain = this.ctx.createGain();
      gain.gain.setValueAtTime(0.0001, now);
      gain.gain.linearRampToValueAtTime(peakGain, now + duration * 0.22);
      gain.gain.exponentialRampToValueAtTime(peakGain * 0.55, now + duration * 0.65);
      gain.gain.exponentialRampToValueAtTime(0.0001, now + duration);

      src.connect(filter);
      filter.connect(highCut);
      highCut.connect(gain);
      gain.connect(this.ctx.destination);

      const bufStart = Math.random() * 0.5;
      src.start(now, bufStart, duration + 0.04);
      src.stop(now + duration + 0.05);
    } catch {
      // Safe fallback when audio context cannot play
    }
  }

  playSealBreakChime() {
    this.init();
    if (!this.ctx) return;
    try {
      // Tiny crisp wax snap right before the harp shimmer
      this._playPaperSweep({
        startOffset: 0,
        duration: 0.08,
        freqStart: 2200,
        freqEnd: 780,
        q: 2.2,
        peakGain: 0.16,
      });

      const now = this.ctx.currentTime;
      // Arpeggiated angelic chime (E5, G#5, B5, E6)
      const notes = [659.25, 830.61, 987.77, 1318.51];
      notes.forEach((freq, idx) => {
        const osc = this.ctx.createOscillator();
        const gain = this.ctx.createGain();
        osc.type = "sine";
        osc.frequency.setValueAtTime(freq, now + idx * 0.08);

        gain.gain.setValueAtTime(0.0001, now + idx * 0.08);
        gain.gain.exponentialRampToValueAtTime(0.055, now + idx * 0.08 + 0.04);
        gain.gain.exponentialRampToValueAtTime(0.0001, now + idx * 0.08 + 1.15);

        osc.connect(gain);
        gain.connect(this.ctx.destination);

        osc.start(now + idx * 0.08);
        osc.stop(now + idx * 0.08 + 1.2);
      });
    } catch {
      // Audio playback restrictions fallback
    }
  }

  playPaperUnfold() {
    this.init();
    if (!this.ctx) return;
    // Layer 1: Envelope flap sliding open
    this._playPaperSweep({
      startOffset: 0,
      duration: 0.32,
      freqStart: 950,
      freqEnd: 2400,
      q: 1.1,
      peakGain: 0.13,
    });
    // Layer 2: Inner letter sliding out of the pocket
    this._playPaperSweep({
      startOffset: 0.22,
      duration: 0.38,
      freqStart: 1300,
      freqEnd: 2900,
      q: 1.5,
      peakGain: 0.16,
    });
    // Layer 3: Trifold parchment opening flat with crisp settle
    this._playPaperSweep({
      startOffset: 0.48,
      duration: 0.34,
      freqStart: 1850,
      freqEnd: 1100,
      q: 1.2,
      peakGain: 0.11,
    });
  }

  playPaperFold() {
    this.init();
    if (!this.ctx) return;
    // Layer 1: Top & bottom parchment creases folding inward
    this._playPaperSweep({
      startOffset: 0,
      duration: 0.3,
      freqStart: 2500,
      freqEnd: 1100,
      q: 1.6,
      peakGain: 0.15,
    });
    // Layer 2: Letter tucking softly back into envelope pocket
    this._playPaperSweep({
      startOffset: 0.24,
      duration: 0.34,
      freqStart: 1700,
      freqEnd: 760,
      q: 1.2,
      peakGain: 0.13,
    });
  }

  playSealPress() {
    this.init();
    if (!this.ctx) return;
    try {
      const now = this.ctx.currentTime;
      const osc = this.ctx.createOscillator();
      const gain = this.ctx.createGain();
      osc.type = "sine";
      osc.frequency.setValueAtTime(165, now);
      osc.frequency.exponentialRampToValueAtTime(72, now + 0.12);
      gain.gain.setValueAtTime(0.0001, now);
      gain.gain.linearRampToValueAtTime(0.11, now + 0.015);
      gain.gain.exponentialRampToValueAtTime(0.0001, now + 0.16);
      osc.connect(gain);
      gain.connect(this.ctx.destination);
      osc.start(now);
      osc.stop(now + 0.18);
    } catch {
      // Safe fallback
    }
  }
}

const sealAudio = new LetterFoleyAudio();

function FoldEnvelopeIcon({ className = "w-4 h-4" }) {
  return (
    <svg
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="1.8"
      strokeLinecap="round"
      strokeLinejoin="round"
      className={className}
      aria-hidden="true"
    >
      <rect x="3" y="6" width="18" height="13" rx="2" />
      <path d="M3 7l9 6.5L21 7" />
      <path d="M9 14l-6 5" opacity="0.55" />
      <path d="M15 14l6 5" opacity="0.55" />
    </svg>
  );
}

function formatTime(seconds) {
  if (isNaN(seconds) || seconds === null || seconds === undefined) return "0:00";
  const mins = Math.floor(seconds / 60);
  const secs = Math.floor(seconds % 60);
  return `${mins}:${secs < 10 ? "0" : ""}${secs}`;
}

export default function InteractiveLoveLetter({
  recipientName = "My Love",
  senderName = "",
  message = "",
  themeId = "celestial-blush",
  isOpen = true,
  onClose,
  standalone = false,
  letterAudio = null,
  demoVoiceover = false,
}) {
  const prefersReducedMotion = useReducedMotion();
  const theme = getTheme(themeId);
  const envelopeTokens = theme.envelope || {
    sealBg: "from-rose-500 via-pink-600 to-rose-700",
    sealBorder: "border-rose-300",
    sealGlow: "shadow-[0_8px_25px_rgba(225,29,72,0.4)]",
    envelopeBody: "from-[#fff6f8] via-[#fcecee] to-[#fbe5ea]",
    envelopeFlap: "from-[#fde2e7] to-[#fcecee]",
    envelopeBorder: "border-pink-200",
    parchmentBg: "from-[#fffefc] via-[#fffbf7] to-[#fff7f4]",
    parchmentBorder: "border-pink-150",
    letterHeader: "text-pink-900",
    letterBody: "text-[#4a2835]",
    letterMuted: "text-pink-800/70",
    signature: "text-pink-600",
  };

  // Interaction state: "sealed" -> "breaking" -> "unfolding" -> "open" -> "folding" -> "closing_envelope" -> "sealed"
  const [letterState, setLetterState] = useState("sealed");
  const [isTransitioning, setIsTransitioning] = useState(false);
  const [particles, setParticles] = useState([]);
  const [audioMuted, setAudioMuted] = useState(false);
  const sealButtonRef = useRef(null);
  const dialogRef = useRef(null);
  const previousActiveElementRef = useRef(null);
  const transitionTimersRef = useRef([]);

  const clearTransitionTimers = useCallback(() => {
    transitionTimersRef.current.forEach((id) => clearTimeout(id));
    transitionTimersRef.current = [];
  }, []);

  useEffect(() => {
    return () => clearTransitionTimers();
  }, [clearTransitionTimers]);

  // Letter Narration State (Phase 5.5)
  const resolvedAudio = resolveLetterAudioSource(letterAudio);
  const [isNarrationPlaying, setIsNarrationPlaying] = useState(false);
  const [narrationCurrentTime, setNarrationCurrentTime] = useState(0);
  const [narrationDuration, setNarrationDuration] = useState(resolvedAudio.duration || 0);
  const [isNarrationLoading, setIsNarrationLoading] = useState(false);
  const narrationAudioRef = useRef(null);
  const isSeekingNarrationRef = useRef(false);

  // Optional Expressive Neural Preview State (used on homepage preview when demoVoiceover=true)
  const [isDemoSpeaking, setIsDemoSpeaking] = useState(false);
  const [isDemoLoading, setIsDemoLoading] = useState(false);
  const [demoEmotionLabel, setDemoEmotionLabel] = useState("");
  const [demoSpeechNotice, setDemoSpeechNotice] = useState("");
  const demoAudioRef = useRef(null);
  const demoBlobUrlRef = useRef(null);
  const isDemoMountedRef = useRef(true);

  const stopDemoVoiceover = useCallback(() => {
    if (typeof window !== "undefined" && "speechSynthesis" in window) {
      window.speechSynthesis.cancel();
    }
    if (demoAudioRef.current) {
      demoAudioRef.current.pause();
      demoAudioRef.current.currentTime = 0;
    }
    if (isDemoMountedRef.current) {
      setIsDemoSpeaking(false);
      setIsDemoLoading(false);
    }
  }, [setIsDemoSpeaking, setIsDemoLoading]);

  const toggleDemoVoiceover = useCallback(async () => {
    setDemoSpeechNotice("");

    if (isDemoSpeaking) {
      stopDemoVoiceover();
      return;
    }

    try {
      let url = demoBlobUrlRef.current;
      if (!url) {
        setIsDemoLoading(true);
        const excerpt = (message || "").trim().slice(0, 260);
        const preview = await universeApi.previewAIVoice({
          voiceId: "en-US-Neural2-F",
          text: excerpt || undefined,
        });
        if (!isDemoMountedRef.current) {
          URL.revokeObjectURL(preview.blobUrl);
          return;
        }
        demoBlobUrlRef.current = preview.blobUrl;
        url = preview.blobUrl;
        setDemoEmotionLabel(preview.emotionLabel || "");
      }

      if (!demoAudioRef.current) {
        const audio = new Audio();
        audio.onended = () => {
          if (isDemoMountedRef.current) setIsDemoSpeaking(false);
        };
        audio.onerror = () => {
          if (isDemoMountedRef.current) {
            setIsDemoSpeaking(false);
            setIsDemoLoading(false);
            setDemoSpeechNotice("Voice preview playback failed. Please try again.");
          }
        };
        demoAudioRef.current = audio;
      }

      demoAudioRef.current.src = url;
      await demoAudioRef.current.play();
      if (isDemoMountedRef.current) {
        setIsDemoLoading(false);
        setIsDemoSpeaking(true);
      }
    } catch {
      if (isDemoMountedRef.current) {
        setIsDemoLoading(false);
        setIsDemoSpeaking(false);
        setDemoSpeechNotice("Could not load expressive voice preview right now.");
      }
    }
  }, [isDemoSpeaking, message, stopDemoVoiceover, setIsDemoLoading, setIsDemoSpeaking, setDemoEmotionLabel, setDemoSpeechNotice]);

  // Restore focus to original trigger element upon modal dismissal
  const restoreFocus = useCallback(() => {
    if (standalone) return;
    const trigger = previousActiveElementRef.current;
    if (trigger && typeof trigger.focus === "function") {
      previousActiveElementRef.current = null;
      requestAnimationFrame(() => {
        try {
          if (typeof document !== "undefined" && document.contains(trigger)) {
            trigger.focus();
          }
        } catch {
          // Safe fallback if trigger element is no longer focusable
        }
      });
    }
  }, [standalone]);

  const isUsingBrowserTts = Boolean(
    resolvedAudio.isConfigured && isBrowserTtsUrl(resolvedAudio.audioUrl)
  );

  // Start browser-voiced synthesized AI narration (all React state updates happen in async event callbacks)
  const startBrowserTts = useCallback(() => {
    if (typeof window === "undefined" || !("speechSynthesis" in window)) {
      return;
    }

    try {
      const synth = window.speechSynthesis;
      synth.cancel();

      const voiceId = extractVoiceIdFromBrowserTtsUrl(resolvedAudio.audioUrl);
      const voiceMeta = { voice_id: voiceId, language_code: "en-US" };
      const profile = getVoicePreviewProfile(voiceMeta);
      const fullText = buildFullNarrationText({
        personalMessage: message,
        recipientName,
        senderName,
      });

      const utterance = new SpeechSynthesisUtterance(fullText);
      utterance.rate = profile.rate;
      utterance.pitch = profile.pitch;
      utterance.lang = "en-US";

      const browserVoices = synth.getVoices ? synth.getVoices() : [];
      const matchedVoice = selectMatchingSpeechVoice(browserVoices, voiceMeta);
      if (matchedVoice) {
        utterance.voice = matchedVoice;
      }

      utterance.onstart = () => {
        if (isDemoMountedRef.current) {
          setIsNarrationLoading(false);
          setIsNarrationPlaying(true);
        }
      };
      utterance.onend = () => {
        if (isDemoMountedRef.current) {
          setIsNarrationPlaying(false);
          setNarrationCurrentTime(0);
        }
        unifiedAudioController.onNarrationEnded();
      };
      utterance.onerror = () => {
        if (isDemoMountedRef.current) {
          setIsNarrationLoading(false);
          setIsNarrationPlaying(false);
        }
        unifiedAudioController.onNarrationError("Browser TTS interrupted");
      };

      unifiedAudioController.startNarration({
        type: resolvedAudio.narrationType || "ai",
        url: resolvedAudio.audioUrl,
        sourceId: "love-letter-narration",
      });
      synth.speak(utterance);
    } catch {
      unifiedAudioController.pauseNarration();
    }
  }, [resolvedAudio.audioUrl, resolvedAudio.narrationType, message, recipientName, senderName, setIsNarrationLoading, setIsNarrationPlaying, setNarrationCurrentTime]);

  // Handle Letter Narration Playback & Ducking when letter opens
  useEffect(() => {
    if (letterState === "open" && resolvedAudio.isConfigured && resolvedAudio.audioUrl) {
      // Browser-voiced synthesized AI narration: skip <audio> fetch & duck BGM via unified controller
      if (isUsingBrowserTts) {
        startBrowserTts();
        return () => {
          stopDemoVoiceover();
          unifiedAudioController.stopNarration();
        };
      }

      if (!narrationAudioRef.current) {
        const audio = new Audio();
        audio.preload = "metadata";
        audio.src = resolvedAudio.audioUrl;
        narrationAudioRef.current = audio;
        unifiedAudioController.registerNarrationAudio(audio);

        audio.onloadedmetadata = () => {
          setNarrationDuration(audio.duration || resolvedAudio.duration || 0);
          setIsNarrationLoading(false);
        };
        audio.ontimeupdate = () => {
          if (!isSeekingNarrationRef.current) {
            setNarrationCurrentTime(audio.currentTime);
          }
        };
        audio.onwaiting = () => setIsNarrationLoading(true);
        audio.onplaying = () => {
          setIsNarrationLoading(false);
          setIsNarrationPlaying(true);
        };
        audio.onpause = () => {
          setIsNarrationPlaying(false);
        };
        audio.onended = () => {
          setIsNarrationPlaying(false);
          setNarrationCurrentTime(0);
          unifiedAudioController.onNarrationEnded();
        };
        audio.onerror = (err) => {
          setIsNarrationLoading(false);
          setIsNarrationPlaying(false);
          unifiedAudioController.onNarrationError(err);
        };
      }

      unifiedAudioController.startNarration({
        type: resolvedAudio.narrationType,
        url: resolvedAudio.audioUrl,
        sourceId: "love-letter-narration",
      });

      narrationAudioRef.current
        .play()
        .then(() => {
          setIsNarrationPlaying(true);
        })
        .catch((err) => {
          console.warn("Letter narration auto-play was prevented by browser policy:", err);
          unifiedAudioController.pauseNarration();
          setIsNarrationPlaying(false);
        });
    }

    return () => {
      if (letterState === "open") {
        stopDemoVoiceover();
        unifiedAudioController.stopNarration();
      }
    };
  }, [letterState, resolvedAudio.isConfigured, resolvedAudio.audioUrl, resolvedAudio.narrationType, resolvedAudio.duration, isUsingBrowserTts, startBrowserTts, stopDemoVoiceover]);

  // Teardown narration on component unmount
  useEffect(() => {
    isDemoMountedRef.current = true;
    return () => {
      isDemoMountedRef.current = false;
      stopDemoVoiceover();
      if (demoBlobUrlRef.current) {
        URL.revokeObjectURL(demoBlobUrlRef.current);
        demoBlobUrlRef.current = null;
      }
      unifiedAudioController.stopNarration();
      if (narrationAudioRef.current) {
        unifiedAudioController.unregisterNarrationAudio(narrationAudioRef.current);
        narrationAudioRef.current.pause();
        narrationAudioRef.current.src = "";
        narrationAudioRef.current = null;
      }
    };
  }, [stopDemoVoiceover]);

  // Fold letter back along its creases, slide into envelope, close flap & press wax seal
  const handleReseal = useCallback(() => {
    if (isTransitioning || letterState !== "open") return;
    stopDemoVoiceover();
    unifiedAudioController.stopNarration();
    if (narrationAudioRef.current) {
      narrationAudioRef.current.pause();
      narrationAudioRef.current.currentTime = 0;
    }
    setIsNarrationPlaying(false);
    setIsTransitioning(true);
    clearTransitionTimers();

    const canPlaySfx = !audioMuted && !unifiedAudioController.getState().isMuted;
    if (canPlaySfx) {
      sealAudio.playPaperFold();
    }

    if (prefersReducedMotion) {
      setLetterState("sealed");
      setIsTransitioning(false);
      return;
    }

    // Step 1: Fold the open parchment sheet back in 3D along its horizontal creases
    setLetterState("folding");

    // Step 2: Tuck folded sheet into envelope and swing top flap back down
    transitionTimersRef.current.push(
      setTimeout(() => {
        setLetterState("closing_envelope");
      }, 480)
    );

    // Step 3: Stamp wax seal back into place
    transitionTimersRef.current.push(
      setTimeout(() => {
        if (canPlaySfx) {
          sealAudio.playSealPress();
        }
        setLetterState("sealed");
        setIsTransitioning(false);
        if (!standalone) {
          requestAnimationFrame(() => {
            sealButtonRef.current?.focus();
          });
        }
      }, 1020)
    );
  }, [isTransitioning, letterState, standalone, audioMuted, prefersReducedMotion, clearTransitionTimers, stopDemoVoiceover, setIsNarrationPlaying]);

  const handleCloseLetter = useCallback(() => {
    stopDemoVoiceover();
    unifiedAudioController.stopNarration();
    if (narrationAudioRef.current) {
      narrationAudioRef.current.pause();
      narrationAudioRef.current.currentTime = 0;
    }
    if (!audioMuted && !unifiedAudioController.getState().isMuted && letterState === "open") {
      sealAudio.playPaperFold();
    }
    clearTransitionTimers();
    if (onClose) onClose();
  }, [onClose, audioMuted, letterState, clearTransitionTimers, stopDemoVoiceover]);

  const toggleNarrationPlay = useCallback(() => {
    if (!resolvedAudio.audioUrl) return;

    if (isUsingBrowserTts) {
      if (isNarrationPlaying) {
        stopDemoVoiceover();
        unifiedAudioController.pauseNarration();
        setIsNarrationPlaying(false);
      } else {
        startBrowserTts();
      }
      return;
    }

    if (!narrationAudioRef.current) return;

    if (isNarrationPlaying) {
      narrationAudioRef.current.pause();
      unifiedAudioController.pauseNarration();
      setIsNarrationPlaying(false);
    } else {
      unifiedAudioController.startNarration({
        type: resolvedAudio.narrationType,
        url: resolvedAudio.audioUrl,
        sourceId: "love-letter-narration",
      });
      narrationAudioRef.current
        .play()
        .then(() => setIsNarrationPlaying(true))
        .catch((err) => {
          console.warn("Letter narration playback failed:", err);
          unifiedAudioController.pauseNarration();
        });
    }
  }, [isNarrationPlaying, resolvedAudio.audioUrl, resolvedAudio.narrationType, isUsingBrowserTts, startBrowserTts, stopDemoVoiceover, setIsNarrationPlaying]);

  const handleNarrationSeek = (e) => {
    const newTime = parseFloat(e.target.value);
    setNarrationCurrentTime(newTime);
    if (narrationAudioRef.current) {
      narrationAudioRef.current.currentTime = newTime;
    }
  };

  // Break Wax Seal & Trigger Realistic Envelope Flap + Paper Unfold
  const handleBreakSeal = useCallback(() => {
    if (isTransitioning || letterState !== "sealed") return;
    setIsTransitioning(true);
    clearTransitionTimers();

    const canPlaySfx = !audioMuted && !unifiedAudioController.getState().isMuted;
    if (canPlaySfx) {
      sealAudio.playSealBreakChime();
    }

    if (prefersReducedMotion) {
      setLetterState("open");
      setIsTransitioning(false);
      return;
    }

    // Generate subtle golden wax & sparkle burst around the seal
    const newParticles = Array.from({ length: 16 }, (_, i) => {
      const angle = (i / 16) * 2 * Math.PI;
      const dist = Math.random() * 80 + 40;
      return {
        id: i,
        x: Math.cos(angle) * dist,
        y: Math.sin(angle) * dist,
        scale: Math.random() * 0.7 + 0.6,
        rotate: Math.random() * 90 - 45,
        color: i % 2 === 0 ? "rgba(251, 191, 36, 0.9)" : "rgba(244, 114, 182, 0.9)",
      };
    });
    setParticles(newParticles);
    setLetterState("breaking");

    // Step 1: Flap rotates open & inner parchment slides upward with realistic paper rustle
    transitionTimersRef.current.push(
      setTimeout(() => {
        if (canPlaySfx) {
          sealAudio.playPaperUnfold();
        }
        setLetterState("unfolding");
      }, 420)
    );

    // Step 2: Transition to unfolded 3D parchment letter
    transitionTimersRef.current.push(
      setTimeout(() => {
        setLetterState("open");
        setIsTransitioning(false);
        setParticles([]);
      }, 1220)
    );
  }, [isTransitioning, letterState, audioMuted, prefersReducedMotion, clearTransitionTimers]);

  // Initial focus management: capture trigger & move focus to wax seal button
  useEffect(() => {
    if (!isOpen || standalone) return;

    if (typeof document !== "undefined" && document.activeElement && !previousActiveElementRef.current) {
      previousActiveElementRef.current = document.activeElement;
    }

    const frameId = requestAnimationFrame(() => {
      if (sealButtonRef.current && typeof sealButtonRef.current.focus === "function") {
        sealButtonRef.current.focus();
      } else if (dialogRef.current && typeof dialogRef.current.focus === "function") {
        dialogRef.current.focus();
      }
    });

    return () => cancelAnimationFrame(frameId);
  }, [isOpen, standalone]);

  // Focus restoration on unmount / exit
  useEffect(() => {
    if (standalone) return;
    return () => {
      restoreFocus();
    };
  }, [standalone, restoreFocus]);

  // Keep latest state in ref to avoid rebinding window event listener
  const keyStateRef = useRef({ letterState, standalone, handleCloseLetter, handleReseal });
  useEffect(() => {
    keyStateRef.current = { letterState, standalone, handleCloseLetter, handleReseal };
  });

  // Coordinated keyboard management: Escape handling & Modal Focus Trap
  useEffect(() => {
    if (!isOpen) return;

    const handleKeyDown = (e) => {
      const { letterState: curState, standalone: isStandalone, handleCloseLetter: curClose, handleReseal: curReseal } = keyStateRef.current;

      // Escape key handling
      if (e.key === "Escape") {
        e.preventDefault();
        e.stopPropagation();
        if (curState === "open" && isStandalone) {
          curReseal();
        } else if (curClose) {
          curClose();
        }
        return;
      }

      // Modal focus trap (active only in modal dialog mode)
      if (e.key === "Tab" && !isStandalone) {
        const dialogNode = dialogRef.current;
        if (!dialogNode) return;

        const focusable = Array.from(
          dialogNode.querySelectorAll(
            'button:not([disabled]), [href], input:not([disabled]), select:not([disabled]), textarea:not([disabled]), [tabindex]:not([tabindex="-1"]):not([disabled])'
          )
        ).filter(
          (el) =>
            el.offsetWidth > 0 ||
            el.offsetHeight > 0 ||
            el.getClientRects().length > 0
        );

        if (focusable.length === 0) {
          e.preventDefault();
          dialogNode.focus();
          return;
        }

        const first = focusable[0];
        const last = focusable[focusable.length - 1];

        if (e.shiftKey) {
          // Shift + Tab (backward focus loop)
          if (document.activeElement === first || !dialogNode.contains(document.activeElement)) {
            e.preventDefault();
            last.focus();
          }
        } else {
          // Tab (forward focus loop)
          if (document.activeElement === last || !dialogNode.contains(document.activeElement)) {
            e.preventDefault();
            first.focus();
          }
        }
      }
    };

    window.addEventListener("keydown", handleKeyDown);
    return () => window.removeEventListener("keydown", handleKeyDown);
  }, [isOpen]);

  if (!isOpen) return null;

  const isEnvelopeView =
    letterState === "sealed" ||
    letterState === "breaking" ||
    letterState === "unfolding" ||
    letterState === "closing_envelope";
  const isFlapOpen = letterState === "unfolding";
  const isLetterFolding = letterState === "folding";

  const content = (
    <div
      className="relative w-full max-w-xl mx-auto flex flex-col items-center"
      style={{ perspective: "1300px" }}
    >
      <AnimatePresence mode="wait">
        {isEnvelopeView ? (
          /* ========================================================================= */
          /* STAGE 1, 2 & CLOSING: REAL 3D ENVELOPE WITH FLAP & INNER PARCHMENT SHEET  */
          /* ========================================================================= */
          <motion.div
            key="sealed-envelope"
            initial={{ opacity: 0, scale: 0.94, y: 18 }}
            animate={{ opacity: 1, scale: 1, y: 0 }}
            exit={{ opacity: 0, scale: 0.95, y: -12 }}
            transition={{ duration: 0.38, ease: [0.22, 1, 0.36, 1] }}
            className="w-full flex flex-col items-center select-none pt-14 sm:pt-16"
          >
            {/* Opening Instruction Banner */}
            <div className="mb-5 text-center">
              <span className="inline-flex items-center gap-1.5 px-4 py-1.5 rounded-full bg-white/85 backdrop-blur-md border border-pink-200/80 shadow-sm text-xs font-medium text-pink-800">
                <Sparkles className="w-3.5 h-3.5 text-pink-500" />
                <span>
                  {letterState === "unfolding"
                    ? "Unfolding your letter…"
                    : letterState === "closing_envelope"
                    ? "Tucking & sealing your letter…"
                    : "Press the wax seal to unfold your letter"}
                </span>
              </span>
            </div>

            {/* Realistic Envelope Body (overflow-visible so the 3D flap opens above the envelope!) */}
            <div
              className="relative w-full aspect-[1.48/1] max-w-[460px] rounded-2xl shadow-[0_24px_55px_rgba(190,90,125,0.24),0_6px_14px_rgba(0,0,0,0.08)] flex items-center justify-center overflow-visible"
              style={{ perspective: "1200px", transformStyle: "preserve-3d" }}
            >
              {/* Envelope Back / Interior Wall */}
              <div
                className={`absolute inset-0 rounded-2xl bg-gradient-to-b ${envelopeTokens.envelopeBody} border ${envelopeTokens.envelopeBorder} overflow-hidden`}
              >
                {/* Subtle Linen Paper Grain & Interior Pattern */}
                <div className="absolute inset-0 opacity-20 bg-[radial-gradient(#c08497_0.85px,transparent_0.85px)] [background-size:14px_14px]" />
                <div className="absolute inset-0 bg-gradient-to-t from-black/[0.04] via-transparent to-black/[0.08]" />
              </div>

              {/* Inner Folded Parchment Sheet (slides UP out of the pocket on unfold, tucks DOWN on close!) */}
              <motion.div
                aria-hidden="true"
                className={`absolute inset-x-5 sm:inset-x-6 top-3 bottom-3 rounded-xl bg-gradient-to-b ${envelopeTokens.parchmentBg} border ${envelopeTokens.parchmentBorder} shadow-[0_-6px_22px_rgba(120,60,80,0.14)] overflow-hidden`}
                style={{ zIndex: isFlapOpen ? 18 : 5 }}
                initial={
                  letterState === "closing_envelope"
                    ? { y: "-52%", scale: 0.98, opacity: 1 }
                    : { y: "4%", scale: 0.96, opacity: 0.98 }
                }
                animate={
                  letterState === "unfolding"
                    ? { y: "-58%", scale: 1, opacity: 1 }
                    : { y: "4%", scale: 0.96, opacity: 0.98 }
                }
                transition={{ duration: 0.62, ease: [0.22, 1, 0.36, 1] }}
              >
                {/* Subtle Folded Crease Lines on the Rising Letter */}
                <div className="absolute top-1/3 inset-x-4 h-px bg-pink-300/40" />
                <div className="absolute top-2/3 inset-x-4 h-px bg-pink-300/35" />
                <div className="px-5 pt-4 text-left opacity-80">
                  <div className="w-16 h-1.5 rounded-full bg-pink-300/45 mb-2" />
                  <p className={`font-script text-xl sm:text-2xl ${envelopeTokens.letterHeader} leading-none`}>
                    Dearest {recipientName},
                  </p>
                  <div className="mt-2.5 space-y-1.5">
                    <div className="w-full h-1.5 rounded-full bg-pink-200/45" />
                    <div className="w-5/6 h-1.5 rounded-full bg-pink-200/35" />
                    <div className="w-2/3 h-1.5 rounded-full bg-pink-200/30" />
                  </div>
                </div>
              </motion.div>

              {/* Bottom & Side Pocket Folds (always sits in front of the tucked letter) */}
              <div className="absolute inset-0 z-20 pointer-events-none rounded-2xl overflow-hidden">
                <svg
                  viewBox="0 0 460 310"
                  className="w-full h-full drop-shadow-[0_-3px_10px_rgba(90,40,60,0.08)]"
                  preserveAspectRatio="none"
                >
                  {/* Left flap */}
                  <polygon
                    points="0,0 210,162 0,310"
                    fill="#fff4f7"
                    fillOpacity="0.96"
                    stroke="rgba(236, 72, 153, 0.16)"
                    strokeWidth="1.2"
                  />
                  {/* Right flap */}
                  <polygon
                    points="460,0 250,162 460,310"
                    fill="#fff1f5"
                    fillOpacity="0.96"
                    stroke="rgba(236, 72, 153, 0.16)"
                    strokeWidth="1.2"
                  />
                  {/* Bottom triangular pocket fold */}
                  <polygon
                    points="0,310 460,310 230,132"
                    fill="#ffeaef"
                    stroke="rgba(236, 72, 153, 0.22)"
                    strokeWidth="1.5"
                  />
                  {/* Subtle inner fold crease highlight */}
                  <line
                    x1="2"
                    y1="308"
                    x2="230"
                    y2="134"
                    stroke="rgba(255,255,255,0.8)"
                    strokeWidth="1.5"
                  />
                </svg>
              </div>

              {/* Envelope Top Flap (True 3D hinge at top edge) */}
              <motion.div
                className="absolute inset-x-0 top-0 h-[53%] origin-top overflow-visible pointer-events-none"
                style={{
                  zIndex: isFlapOpen ? 10 : 25,
                  transformStyle: "preserve-3d",
                  backfaceVisibility: "visible",
                }}
                initial={letterState === "closing_envelope" ? { rotateX: -176 } : { rotateX: 0 }}
                animate={
                  letterState === "unfolding"
                    ? { rotateX: -176 }
                    : { rotateX: 0 }
                }
                transition={{ duration: 0.56, ease: [0.22, 1, 0.36, 1] }}
              >
                <svg
                  viewBox="0 0 460 165"
                  className="w-full h-full drop-shadow-[0_6px_12px_rgba(90,35,55,0.12)]"
                  preserveAspectRatio="none"
                >
                  <defs>
                    <linearGradient id="envTopFlapGrad" x1="0%" y1="0%" x2="0%" y2="100%">
                      <stop offset="0%" stopColor="#fff8fa" />
                      <stop offset="100%" stopColor="#fde3ea" />
                    </linearGradient>
                  </defs>
                  <polygon
                    points="0,0 460,0 230,162"
                    fill="url(#envTopFlapGrad)"
                    stroke="rgba(236, 72, 153, 0.22)"
                    strokeWidth="1.5"
                  />
                </svg>
              </motion.div>

              {/* Envelope Recipient Address (Calligraphy label on front pocket) */}
              <div className="relative z-25 text-center px-6 py-4 pointer-events-none mt-16 sm:mt-20">
                <p className="text-[10px] sm:text-xs uppercase tracking-[0.22em] text-pink-800/70 font-semibold mb-1">
                  Private &amp; Personal
                </p>
                <h3 className="font-script text-2xl sm:text-4xl text-gray-800 tracking-wide font-normal">
                  Dearest {recipientName}
                </h3>
                <div className="w-16 h-0.5 bg-gradient-to-r from-transparent via-pink-300 to-transparent mx-auto mt-2" />
              </div>

              {/* Interactive Wax Seal + Embossed Unfold Trigger */}
              <motion.div
                className="absolute z-30 top-[44%] sm:top-[46%] left-1/2 -translate-x-1/2 -translate-y-1/2 flex flex-col items-center"
                whileHover={letterState === "sealed" ? { scale: 1.06, y: -2 } : {}}
                whileTap={letterState === "sealed" ? { scale: 0.94 } : {}}
                initial={letterState === "closing_envelope" ? { scale: 0.4, opacity: 0 } : false}
                animate={
                  letterState === "breaking"
                    ? {
                        scale: [1, 1.22, 0.15],
                        rotate: [0, -10, 14],
                        opacity: [1, 1, 0],
                        transition: { duration: 0.42 },
                      }
                    : letterState === "unfolding"
                    ? { scale: 0, opacity: 0, transition: { duration: 0.15 } }
                    : letterState === "closing_envelope"
                    ? {
                        scale: [0.4, 1.08, 1],
                        opacity: [0, 1, 1],
                        transition: { duration: 0.42, delay: 0.18, ease: "easeOut" },
                      }
                    : { scale: 1, opacity: 1, rotate: 0 }
                }
              >
                <button
                  ref={sealButtonRef}
                  type="button"
                  onClick={handleBreakSeal}
                  onKeyDown={(e) => {
                    if (e.key === "Enter" || e.key === " ") {
                      e.preventDefault();
                      handleBreakSeal();
                    }
                  }}
                  disabled={isTransitioning}
                  aria-label="Break wax seal and unfold love letter"
                  className={`relative w-16 h-16 sm:w-20 sm:h-20 rounded-full bg-gradient-to-br ${envelopeTokens.sealBg} border-2 ${envelopeTokens.sealBorder} ${envelopeTokens.sealGlow} flex items-center justify-center p-2 group transition-all cursor-pointer active:translate-y-[2px] active:shadow-md focus:outline-none focus:ring-4 focus:ring-pink-300/60`}
                  style={{
                    boxShadow:
                      "0 8px 20px rgba(190, 24, 93, 0.38), inset 0 2px 3px rgba(255,255,255,0.45), inset 0 -4px 8px rgba(0,0,0,0.28)",
                  }}
                >
                  {/* Organic Double-Pressed Wax Rim Texture */}
                  <div className="absolute inset-1 rounded-full border border-white/35 opacity-80" />
                  <div className="absolute inset-2 rounded-full border border-black/15 shadow-inner" />

                  {/* Embossed Center Medallion */}
                  <div className="relative flex flex-col items-center justify-center text-white drop-shadow-[0_1px_2px_rgba(0,0,0,0.5)]">
                    <Heart className="w-6 h-6 sm:w-7 sm:h-7 fill-white/90 text-white/90 transform group-hover:scale-110 transition-transform duration-300" />
                    <Sparkles className="w-3 h-3 text-amber-200 absolute -top-1 -right-1 animate-pulse" />
                  </div>

                  {/* Gentle hover pulse ring */}
                  {letterState === "sealed" && (
                    <span className="absolute -inset-1 rounded-full border-2 border-pink-400/40 animate-ping pointer-events-none" />
                  )}
                </button>
              </motion.div>

              {/* Dynamic Sparkle / Heart Burst Particles upon seal break */}
              {particles.map((p) => (
                <motion.div
                  key={p.id}
                  className="absolute z-40 top-[46%] left-1/2 pointer-events-none"
                  initial={{ x: 0, y: 0, scale: 0, opacity: 1 }}
                  animate={{
                    x: p.x,
                    y: p.y,
                    scale: [0, p.scale, 0],
                    opacity: [1, 1, 0],
                    rotate: p.rotate,
                  }}
                  transition={{ duration: 0.65, ease: "easeOut" }}
                >
                  {p.id % 2 === 0 ? (
                    <Heart className="w-4 h-4 fill-pink-500 text-pink-500 filter drop-shadow-[0_0_6px_rgba(244,114,182,0.8)]" />
                  ) : (
                    <Sparkles className="w-4 h-4 text-amber-400 filter drop-shadow-[0_0_6px_rgba(251,191,36,0.8)]" />
                  )}
                </motion.div>
              ))}
            </div>

            {/* Tactile Paper-Tag Unfold Button below the envelope */}
            <div className="mt-6 flex flex-col items-center gap-2">
              <button
                type="button"
                onClick={handleBreakSeal}
                disabled={isTransitioning}
                className="relative group inline-flex items-center gap-2.5 px-6 py-2.5 rounded-md bg-gradient-to-b from-[#fffdf9] via-[#fff7f0] to-[#f8e8e0] text-[#5a293a] border border-[#e6c4b8] shadow-[0_3px_0_#d8b0a3,0_8px_20px_rgba(180,95,120,0.18)] hover:from-white hover:to-[#fcece5] active:translate-y-[2px] active:shadow-[0_1px_0_#d8b0a3,0_4px_10px_rgba(180,95,120,0.16)] transition-all cursor-pointer disabled:opacity-60 focus:outline-none focus:ring-2 focus:ring-pink-400"
              >
                {/* Stitched stationery border inset */}
                <span
                  aria-hidden="true"
                  className="pointer-events-none absolute inset-[3px] rounded-[4px] border border-dashed border-[#dfb5a7]/70"
                />
                {/* Tiny folded dog-ear corner */}
                <span
                  aria-hidden="true"
                  className="pointer-events-none absolute top-0 right-0 w-3 h-3 rounded-bl-sm bg-gradient-to-bl from-[#ecd1c7] to-[#fff9f3] border-l border-b border-[#e2bdb0]"
                />
                <FoldEnvelopeIcon className="w-4 h-4 text-rose-600 transition-transform duration-200 group-hover:-translate-y-0.5" />
                <span className="font-serif text-xs sm:text-sm font-semibold tracking-wide">
                  {letterState === "unfolding" ? "Unfolding…" : "Unfold Letter"}
                </span>
              </button>
              <p className="text-[11px] text-gray-500 font-light flex items-center gap-1">
                <span>Sealed with love</span>
                <Heart className="w-3 h-3 text-pink-400 fill-pink-400" />
                <span>Includes paper sound effects</span>
              </p>
            </div>
          </motion.div>
        ) : (
          /* ========================================================================= */
          /* STAGE 3 & FOLDING: 3D UNFOLDING / FOLDING PARCHMENT LOVE LETTER           */
          /* ========================================================================= */
          <motion.div
            key="open-letter"
            initial={
              prefersReducedMotion
                ? { opacity: 0 }
                : { opacity: 0, rotateX: -54, scaleY: 0.52, y: 42 }
            }
            animate={
              isLetterFolding
                ? { opacity: 0.12, rotateX: 58, scaleY: 0.36, y: 48 }
                : { opacity: 1, rotateX: 0, scaleY: 1, y: 0 }
            }
            exit={
              prefersReducedMotion
                ? { opacity: 0 }
                : { opacity: 0, rotateX: 48, scaleY: 0.42, y: 34 }
            }
            transition={{ duration: isLetterFolding ? 0.46 : 0.62, ease: [0.22, 1, 0.36, 1] }}
            style={{
              transformOrigin: "center center",
              transformStyle: "preserve-3d",
              boxShadow:
                "0 28px 65px -12px rgba(175, 85, 115, 0.32), 0 6px 14px rgba(90, 40, 55, 0.08), inset 0 1px 0 rgba(255,255,255,0.85)",
            }}
            className={`relative w-full max-w-xl rounded-2xl p-6 sm:p-10 bg-gradient-to-b ${envelopeTokens.parchmentBg} border ${envelopeTokens.parchmentBorder} text-left overflow-hidden`}
          >
            {/* Subtle Folded Paper Top Edge & Realistic Horizontal Crease Valleys */}
            <div className="absolute top-0 inset-x-0 h-1 bg-gradient-to-r from-transparent via-amber-200/70 to-transparent" />
            <motion.div
              aria-hidden="true"
              className="absolute top-1/3 inset-x-0 h-6 -translate-y-1/2 pointer-events-none"
              animate={{ opacity: isLetterFolding ? 0.85 : 0.32 }}
              transition={{ duration: 0.35 }}
              style={{
                background:
                  "linear-gradient(to bottom, transparent 0%, rgba(160,95,110,0.12) 48%, rgba(255,255,255,0.65) 52%, transparent 100%)",
              }}
            />
            <motion.div
              aria-hidden="true"
              className="absolute top-2/3 inset-x-0 h-6 -translate-y-1/2 pointer-events-none"
              animate={{ opacity: isLetterFolding ? 0.85 : 0.28 }}
              transition={{ duration: 0.35 }}
              style={{
                background:
                  "linear-gradient(to bottom, transparent 0%, rgba(160,95,110,0.12) 48%, rgba(255,255,255,0.6) 52%, transparent 100%)",
              }}
            />
            {/* Top-right realistic paper corner crease accent */}
            <div
              aria-hidden="true"
              className="pointer-events-none absolute top-0 right-0 w-7 h-7 bg-gradient-to-bl from-[#efd6cc]/80 via-[#fbf0e8]/90 to-transparent border-l border-b border-pink-200/50 rounded-bl-lg shadow-sm"
            />

            {/* Top Toolbar / Flourish */}
            <div className="flex items-center justify-between pb-4 mb-4 border-b border-pink-100/80">
              <div className="inline-flex items-center gap-2">
                <span className="w-7 h-7 rounded-full bg-pink-100/80 flex items-center justify-center text-pink-600">
                  <Sparkles className="w-4 h-4" />
                </span>
                <span className={`font-serif text-xs uppercase tracking-widest font-semibold ${envelopeTokens.letterMuted}`}>
                  Birthday Love Letter
                </span>
              </div>

              <div className="flex items-center gap-1.5">
                {/* Audio Toggle Button */}
                <button
                  type="button"
                  onClick={() => setAudioMuted(!audioMuted)}
                  title={audioMuted ? "Unmute chime" : "Mute chime"}
                  aria-label={audioMuted ? "Unmute chime" : "Mute chime"}
                  className="p-1.5 rounded-full hover:bg-pink-100/70 text-gray-400 hover:text-pink-600 transition-colors focus:outline-none focus:ring-2 focus:ring-pink-400"
                >
                  {audioMuted ? <VolumeX className="w-4 h-4" /> : <Volume2 className="w-4 h-4 text-pink-500" />}
                </button>

                {/* Reseal Envelope Button */}
                <button
                  type="button"
                  onClick={handleReseal}
                  disabled={isTransitioning}
                  title="Fold and reseal the letter"
                  aria-label="Fold and reseal the letter"
                  className="p-1.5 rounded-md bg-gradient-to-b from-[#fffdf9] to-[#f8e9e1] border border-[#e3c0b3] text-[#7c3d51] shadow-[0_1.5px_0_#d8b2a5] hover:from-white hover:to-[#fcece5] active:translate-y-[1px] active:shadow-none transition-all cursor-pointer disabled:opacity-50 focus:outline-none focus:ring-2 focus:ring-pink-400"
                >
                  <FoldEnvelopeIcon className="w-4 h-4" />
                </button>

                {/* Close Button (if modal) */}
                {onClose && (
                  <button
                    type="button"
                    onClick={handleCloseLetter}
                    title="Close letter"
                    aria-label="Close letter"
                    className="p-1.5 rounded-full hover:bg-pink-100/70 text-gray-400 hover:text-gray-700 transition-colors focus:outline-none focus:ring-2 focus:ring-pink-400"
                  >
                    <X className="w-5 h-5" />
                  </button>
                )}
              </div>
            </div>

            {/* Letter Narration Player Bar (Phase 5.5) */}
            {resolvedAudio.isConfigured && resolvedAudio.audioUrl ? (
              <div className="mb-6 p-3 sm:p-3.5 rounded-2xl bg-white/70 backdrop-blur-md border border-pink-200/70 shadow-sm flex flex-col gap-2">
                <div className="flex items-center justify-between">
                  <div className="flex items-center gap-2">
                    <span className="w-7 h-7 rounded-full bg-pink-100 flex items-center justify-center text-pink-600">
                      {resolvedAudio.narrationType === "voiceover" ? (
                        <Mic className="w-3.5 h-3.5" />
                      ) : (
                        <Headphones className="w-3.5 h-3.5 text-purple-600" />
                      )}
                    </span>
                    <div>
                      <span className="text-xs font-semibold text-gray-900 block leading-tight">
                        {resolvedAudio.narrationType === "voiceover"
                          ? `Spoken by ${senderName || "Your Loved One"}`
                          : "AI Voice Narration"}
                      </span>
                      <span className="text-[10px] text-pink-600/80 font-medium">
                        {isNarrationPlaying ? "Playing (BGM gently dimmed)" : "Spoken Love Letter"}
                      </span>
                    </div>
                  </div>

                  <div className="flex items-center gap-2">
                    <button
                      type="button"
                      onClick={toggleNarrationPlay}
                      className="px-3 py-1.5 rounded-full text-xs font-semibold bg-pink-600 hover:bg-pink-700 text-white flex items-center gap-1.5 shadow-sm transition-all cursor-pointer"
                    >
                      {isNarrationLoading ? (
                        <Loader2 className="w-3.5 h-3.5 animate-spin" />
                      ) : isNarrationPlaying ? (
                        <>
                          <Pause className="w-3.5 h-3.5" />
                          <span>Pause</span>
                        </>
                      ) : (
                        <>
                          <Play className="w-3.5 h-3.5 fill-white" />
                          <span>Listen</span>
                        </>
                      )}
                    </button>
                  </div>
                </div>

                {/* Scrubber & Time (for uploaded MP3/M4A/WAV audio files) */}
                {!isUsingBrowserTts && (
                  <div className="flex items-center gap-2 pt-1">
                    <span className="text-[10px] font-mono text-gray-500 w-8 text-left">
                      {formatTime(narrationCurrentTime)}
                    </span>
                    <input
                      type="range"
                      min="0"
                      max={narrationDuration || 100}
                      step="0.2"
                      value={narrationCurrentTime}
                      onChange={handleNarrationSeek}
                      className="w-full h-1 bg-pink-100 rounded-lg appearance-none cursor-pointer accent-pink-600 focus:outline-none"
                      aria-label="Love letter voiceover scrubber"
                    />
                    <span className="text-[10px] font-mono text-gray-500 w-8 text-right">
                      {formatTime(narrationDuration)}
                    </span>
                  </div>
                )}
              </div>
            ) : demoVoiceover ? (
              <div className="mb-6 p-3 sm:p-3.5 rounded-2xl bg-white/75 backdrop-blur-md border border-pink-200/70 shadow-sm flex flex-col gap-1.5">
                <div className="flex items-center justify-between gap-2">
                  <div className="flex items-center gap-2 min-w-0">
                    <span className="w-7 h-7 rounded-full bg-pink-100 flex items-center justify-center text-pink-600 shrink-0">
                      <Mic className="w-3.5 h-3.5" />
                    </span>
                    <div className="min-w-0">
                      <span className="text-xs font-semibold text-gray-900 block leading-tight truncate">
                        Spoken by {senderName || "Your Loved One"}
                      </span>
                      <span className="text-[10px] text-pink-600/80 font-medium block">
                        {isDemoLoading
                          ? "Preparing expressive neural voice…"
                          : isDemoSpeaking
                            ? `Playing${demoEmotionLabel ? ` • ${demoEmotionLabel}` : "…"}`
                            : "Expressive neural voice • Emojis interpreted, not spoken"}
                      </span>
                    </div>
                  </div>

                  <button
                    type="button"
                    onClick={toggleDemoVoiceover}
                    disabled={isDemoLoading}
                    aria-label={isDemoSpeaking ? "Stop letter voiceover preview" : "Listen to letter voiceover preview"}
                    className="shrink-0 px-3 py-1.5 rounded-full text-xs font-semibold bg-pink-600 hover:bg-pink-700 disabled:opacity-70 text-white flex items-center gap-1.5 shadow-sm transition-all cursor-pointer focus:outline-none focus:ring-2 focus:ring-pink-400"
                  >
                    {isDemoLoading ? (
                      <>
                        <Loader2 className="w-3.5 h-3.5 animate-spin" />
                        <span>Loading</span>
                      </>
                    ) : isDemoSpeaking ? (
                      <>
                        <Pause className="w-3.5 h-3.5" />
                        <span>Stop</span>
                      </>
                    ) : (
                      <>
                        <Play className="w-3.5 h-3.5 fill-white" />
                        <span>Listen</span>
                      </>
                    )}
                  </button>
                </div>

                {demoSpeechNotice && (
                  <p className="text-[10px] text-rose-600 pl-9" role="status">
                    {demoSpeechNotice}
                  </p>
                )}
              </div>
            ) : null}

            {/* Dearest Greeting */}
            <div className="mb-6 space-y-1">
              <h2 className={`text-2xl sm:text-3xl font-serif font-light ${envelopeTokens.letterHeader} tracking-tight`}>
                Dearest <span className="font-normal italic">{recipientName}</span>,
              </h2>
              <div className="w-12 h-0.5 bg-gradient-to-r from-pink-400 to-transparent" />
            </div>

            {/* Letter Body Text */}
            <div className="max-h-[55vh] sm:max-h-[60vh] overflow-y-auto pr-2 space-y-4">
              <div
                className={`font-sans text-sm sm:text-base leading-relaxed whitespace-pre-wrap ${envelopeTokens.letterBody} font-light tracking-wide`}
              >
                {message ? (
                  message
                ) : (
                  <span className="italic opacity-60">
                    No message was attached to this letter, but every star in this universe shines with endless love for you.
                  </span>
                )}
              </div>
            </div>

            {/* Signature & Closing */}
            <div className="mt-8 pt-6 border-t border-pink-100/80 flex flex-col items-end">
              <span className={`text-xs font-serif italic ${envelopeTokens.letterMuted}`}>
                With all my love & warmest wishes,
              </span>
              <p
                className={`text-2xl sm:text-4xl font-script font-normal ${envelopeTokens.signature} tracking-wide mt-1`}
              >
                {senderName ? senderName : "Yours Always ❤️"}
              </p>
            </div>

            {/* Bottom Tactile Paper Actions */}
            <div className="mt-8 pt-4 flex flex-col sm:flex-row items-center justify-center gap-3">
              <button
                type="button"
                onClick={handleReseal}
                disabled={isTransitioning}
                className="relative group w-full sm:w-auto inline-flex items-center justify-center gap-2.5 px-6 py-2.5 rounded-md text-xs sm:text-sm font-serif font-semibold tracking-wide text-[#5a293a] bg-gradient-to-b from-[#fffdf9] via-[#fff7f0] to-[#f7e6de] border border-[#e4c0b3] shadow-[0_3px_0_#d8b0a3,0_6px_16px_rgba(160,85,110,0.16)] hover:from-white hover:to-[#fcebe4] active:translate-y-[2px] active:shadow-[0_1px_0_#d8b0a3,0_3px_8px_rgba(160,85,110,0.12)] transition-all cursor-pointer disabled:opacity-60 focus:outline-none focus:ring-2 focus:ring-pink-400"
              >
                {/* Stitched stationery border inset */}
                <span
                  aria-hidden="true"
                  className="pointer-events-none absolute inset-[3px] rounded-[4px] border border-dashed border-[#dfb5a7]/70"
                />
                {/* Tiny folded dog-ear corner */}
                <span
                  aria-hidden="true"
                  className="pointer-events-none absolute top-0 right-0 w-3 h-3 rounded-bl-sm bg-gradient-to-bl from-[#ecd1c7] to-[#fff9f3] border-l border-b border-[#e2bdb0]"
                />
                <FoldEnvelopeIcon className="w-4 h-4 text-rose-600 transition-transform duration-200 group-hover:translate-y-0.5" />
                <span>Fold &amp; Reseal Letter</span>
              </button>

              {onClose && (
                <button
                  type="button"
                  onClick={handleCloseLetter}
                  className="w-full sm:w-auto inline-flex items-center justify-center gap-2 px-7 py-2.5 rounded-md text-xs sm:text-sm font-serif font-semibold tracking-wide text-white bg-gradient-to-b from-rose-500 to-pink-600 border border-rose-700/30 shadow-[0_3px_0_#9f1239,0_6px_16px_rgba(225,29,72,0.28)] hover:from-rose-400 hover:to-pink-500 active:translate-y-[2px] active:shadow-[0_1px_0_#9f1239] transition-all cursor-pointer focus:outline-none focus:ring-2 focus:ring-pink-400"
                >
                  <Check className="w-4 h-4" />
                  <span>Close &amp; Treasure</span>
                </button>
              )}
            </div>
          </motion.div>
        )}
      </AnimatePresence>
    </div>
  );

  // If in standalone mode (e.g. previewing on page), render container directly
  if (standalone) {
    return (
      <div className="w-full py-4 flex items-center justify-center">
        {content}
      </div>
    );
  }

  // Otherwise, render within accessible floating modal dialog
  return (
    <div
      ref={dialogRef}
      role="dialog"
      aria-modal="true"
      aria-label={`A Birthday Letter For ${recipientName}`}
      tabIndex={-1}
      className="fixed inset-0 z-50 flex items-center justify-center p-4 sm:p-6 overflow-y-auto focus:outline-none"
    >
      {/* Blurred Backdrop */}
      <motion.div
        initial={{ opacity: 0 }}
        animate={{ opacity: 1 }}
        exit={{ opacity: 0 }}
        onClick={handleCloseLetter}
        className="fixed inset-0 bg-black/45 backdrop-blur-md"
      />

      {/* Modal Dialog Content */}
      <div className="relative z-10 my-auto w-full max-w-xl">
        {content}
      </div>
    </div>
  );
}
