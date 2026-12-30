import { useState, useEffect, useRef, useCallback } from "react";
import { motion, AnimatePresence, useReducedMotion } from "framer-motion";
import {
  Sparkles,
  Heart,
  X,
  RotateCcw,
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
 * Romantic harp chime synthesizer using Web Audio API for seal breaking feedback
 */
class SealChimeAudio {
  constructor() {
    this.ctx = null;
  }

  init() {
    if (!this.ctx && typeof window !== "undefined") {
      const AudioCtx = window.AudioContext || window.webkitAudioContext;
      if (AudioCtx) this.ctx = new AudioCtx();
    }
    if (this.ctx && this.ctx.state === "suspended") {
      this.ctx.resume();
    }
  }

  playSealBreakChime() {
    this.init();
    if (!this.ctx) return;
    try {
      const now = this.ctx.currentTime;
      // Arpeggiated angelic chime (E5, G#5, B5, E6)
      const notes = [659.25, 830.61, 987.77, 1318.51];
      notes.forEach((freq, idx) => {
        const osc = this.ctx.createOscillator();
        const gain = this.ctx.createGain();
        osc.type = "sine";
        osc.frequency.setValueAtTime(freq, now + idx * 0.08);

        gain.gain.setValueAtTime(0.0001, now + idx * 0.08);
        gain.gain.exponentialRampToValueAtTime(0.07, now + idx * 0.08 + 0.04);
        gain.gain.exponentialRampToValueAtTime(0.0001, now + idx * 0.08 + 1.2);

        osc.connect(gain);
        gain.connect(this.ctx.destination);

        osc.start(now + idx * 0.08);
        osc.stop(now + idx * 0.08 + 1.25);
      });
    } catch {
      // Audio playback restrictions fallback
    }
  }
}

const sealAudio = new SealChimeAudio();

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

  // Interaction state: "sealed" -> "breaking" -> "unfolding" -> "open"
  const [letterState, setLetterState] = useState("sealed");
  const [isTransitioning, setIsTransitioning] = useState(false);
  const [particles, setParticles] = useState([]);
  const [audioMuted, setAudioMuted] = useState(false);
  const sealButtonRef = useRef(null);
  const dialogRef = useRef(null);
  const previousActiveElementRef = useRef(null);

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

  // Reseal Letter to allow repeating the experience
  const handleReseal = useCallback(() => {
    if (isTransitioning) return;
    stopDemoVoiceover();
    unifiedAudioController.stopNarration();
    if (narrationAudioRef.current) {
      narrationAudioRef.current.pause();
      narrationAudioRef.current.currentTime = 0;
    }
    setIsNarrationPlaying(false);
    setIsTransitioning(true);
    setLetterState("sealed");
    setTimeout(() => {
      setIsTransitioning(false);
      if (!standalone) {
        requestAnimationFrame(() => {
          sealButtonRef.current?.focus();
        });
      }
    }, 400);
  }, [isTransitioning, standalone, stopDemoVoiceover, setIsNarrationPlaying]);

  const handleCloseLetter = useCallback(() => {
    stopDemoVoiceover();
    unifiedAudioController.stopNarration();
    if (narrationAudioRef.current) {
      narrationAudioRef.current.pause();
      narrationAudioRef.current.currentTime = 0;
    }
    if (onClose) onClose();
  }, [onClose, stopDemoVoiceover]);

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

  // Break Wax Seal & Trigger Unfolding
  const handleBreakSeal = useCallback(() => {
    if (isTransitioning || letterState !== "sealed") return;
    setIsTransitioning(true);

    if (!audioMuted && !unifiedAudioController.getState().isMuted) {
      sealAudio.playSealBreakChime();
    }

    if (prefersReducedMotion) {
      setLetterState("open");
      setIsTransitioning(false);
      return;
    }

    // Generate burst particles around the wax seal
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

    // Transition to unfolding
    setTimeout(() => {
      setLetterState("unfolding");
    }, 450);

    // Transition to fully opened letter
    setTimeout(() => {
      setLetterState("open");
      setIsTransitioning(false);
      setParticles([]);
    }, 1100);
  }, [isTransitioning, letterState, audioMuted, prefersReducedMotion]);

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

  const content = (
    <div className="relative w-full max-w-xl mx-auto flex flex-col items-center">
      <AnimatePresence mode="wait">
        {letterState !== "open" ? (
          /* ========================================================================= */
          /* STAGE 1 & 2: CLOSED / UNSEALING ENVELOPE                                  */
          /* ========================================================================= */
          <motion.div
            key="sealed-envelope"
            initial={{ opacity: 0, scale: 0.92, y: 15 }}
            animate={{ opacity: 1, scale: 1, y: 0 }}
            exit={{ opacity: 0, scale: 0.9, y: -20 }}
            transition={{ duration: 0.45, ease: "easeOut" }}
            className="w-full flex flex-col items-center select-none"
          >
            {/* Opening Instruction Banner */}
            <div className="mb-4 text-center">
              <span className="inline-flex items-center gap-1.5 px-4 py-1.5 rounded-full bg-white/80 backdrop-blur-md border border-pink-200/80 shadow-sm text-xs font-medium text-pink-800 animate-pulse">
                <Sparkles className="w-3.5 h-3.5 text-pink-500" />
                <span>Tap the wax seal to open your letter</span>
              </span>
            </div>

            {/* Realistic Envelope Body */}
            <div className="relative w-full aspect-[1.48/1] max-w-[460px] rounded-2xl shadow-[0_20px_50px_rgba(224,122,153,0.22)] border border-white/60 p-1 flex items-center justify-center overflow-hidden">
              {/* Envelope Back / Interior Wall */}
              <div
                className={`absolute inset-0 rounded-2xl bg-gradient-to-b ${envelopeTokens.envelopeBody} border ${envelopeTokens.envelopeBorder}`}
              >
                {/* Subtle Interior Pattern / Shading */}
                <div className="absolute inset-0 opacity-15 bg-[radial-gradient(#ec4899_1px,transparent_1px)] [background-size:16px_16px]" />
              </div>

              {/* Top Flap (Triangular fold that flips open) */}
              <motion.div
                className="absolute inset-x-0 top-0 h-1/2 z-20 origin-top overflow-visible"
                style={{
                  perspective: 1000,
                  transformStyle: "preserve-3d",
                }}
                animate={
                  letterState === "unfolding"
                    ? { rotateX: -160, transition: { duration: 0.6, ease: "easeInOut" } }
                    : { rotateX: 0 }
                }
              >
                <svg
                  viewBox="0 0 460 160"
                  className="w-full h-full drop-shadow-[0_4px_8px_rgba(0,0,0,0.06)]"
                  preserveAspectRatio="none"
                >
                  <polygon
                    points="0,0 460,0 230,155"
                    className="fill-current text-[#fff0f3]/95 stroke-pink-200/60"
                    strokeWidth="1.5"
                  />
                </svg>
              </motion.div>

              {/* Bottom & Side Pocket Folds */}
              <div className="absolute inset-0 z-10 pointer-events-none">
                <svg
                  viewBox="0 0 460 310"
                  className="w-full h-full drop-shadow-[0_-2px_10px_rgba(0,0,0,0.04)]"
                  preserveAspectRatio="none"
                >
                  {/* Left flap */}
                  <polygon
                    points="0,0 200,165 0,310"
                    className="fill-current text-[#fff3f6]/90 stroke-pink-200/50"
                    strokeWidth="1"
                  />
                  {/* Right flap */}
                  <polygon
                    points="460,0 260,165 460,310"
                    className="fill-current text-[#fff3f6]/90 stroke-pink-200/50"
                    strokeWidth="1"
                  />
                  {/* Bottom triangular pocket fold */}
                  <polygon
                    points="0,310 460,310 230,135"
                    className="fill-current text-[#ffedf1] stroke-pink-200/70"
                    strokeWidth="1.5"
                  />
                </svg>
              </div>

              {/* Envelope Recipient Address (Calligraphy label on front) */}
              <div className="relative z-15 text-center px-6 py-4 pointer-events-none mt-12 sm:mt-16">
                <p className="text-[10px] sm:text-xs uppercase tracking-[0.2em] text-pink-700/70 font-semibold mb-1">
                  Private & Personal
                </p>
                <h3 className="font-script text-2xl sm:text-4xl text-gray-800 tracking-wide font-normal">
                  Dearest {recipientName}
                </h3>
                <div className="w-16 h-0.5 bg-gradient-to-r from-transparent via-pink-300 to-transparent mx-auto mt-2" />
              </div>

              {/* Interactive Wax Seal Button */}
              <motion.div
                className="absolute z-30 cursor-pointer top-[44%] sm:top-[46%] left-1/2 -translate-x-1/2 -translate-y-1/2"
                whileHover={letterState === "sealed" ? { scale: 1.08, y: -2 } : {}}
                whileTap={letterState === "sealed" ? { scale: 0.94 } : {}}
                animate={
                  letterState === "breaking"
                    ? {
                        scale: [1, 1.25, 0],
                        rotate: [0, -10, 15, 0],
                        opacity: [1, 1, 0],
                        transition: { duration: 0.45 },
                      }
                    : {}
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
                  aria-label="Break wax seal and open love letter"
                  className={`relative w-16 h-16 sm:w-20 sm:h-20 rounded-full bg-gradient-to-br ${envelopeTokens.sealBg} border-2 ${envelopeTokens.sealBorder} ${envelopeTokens.sealGlow} flex items-center justify-center p-2 group transition-transform focus:outline-none focus:ring-4 focus:ring-pink-300/60`}
                >
                  {/* Organic Wavy Wax Rim Texture */}
                  <div className="absolute inset-1 rounded-full border border-white/40 opacity-70" />
                  <div className="absolute inset-2 rounded-full border border-black/15 shadow-inner" />

                  {/* Embossed Center Medallion */}
                  <div className="relative flex flex-col items-center justify-center text-white drop-shadow-[0_1px_2px_rgba(0,0,0,0.5)]">
                    <Heart className="w-6 h-6 sm:w-7 sm:h-7 fill-white/90 text-white/90 transform group-hover:scale-110 transition-transform duration-300" />
                    <Sparkles className="w-3 h-3 text-amber-200 absolute -top-1 -right-1 animate-pulse" />
                  </div>

                  {/* Gentle hover pulse indicator */}
                  <span className="absolute -inset-1 rounded-full border-2 border-pink-400/40 animate-ping pointer-events-none" />
                </button>
              </motion.div>

              {/* Dynamic Sparkle / Heart Burst Particles upon seal break */}
              {particles.map((p) => (
                <motion.div
                  key={p.id}
                  className="absolute z-40 top-1/2 left-1/2 pointer-events-none"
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

            {/* Instruction footnote */}
            <p className="mt-4 text-xs text-gray-500 font-light flex items-center gap-1">
              <span>Sealed with love</span>
              <Heart className="w-3 h-3 text-pink-400 fill-pink-400" />
              <span>Click the seal to read</span>
            </p>
          </motion.div>
        ) : (
          /* ========================================================================= */
          /* STAGE 3: FULLY UNFOLDED PARCHMENT LOVE LETTER                             */
          /* ========================================================================= */
          <motion.div
            key="open-letter"
            initial={{ opacity: 0, y: 30, scale: 0.94 }}
            animate={{ opacity: 1, y: 0, scale: 1 }}
            exit={{ opacity: 0, y: 20, scale: 0.95 }}
            transition={{ duration: 0.55, ease: [0.16, 1, 0.3, 1] }}
            className={`relative w-full max-w-xl rounded-3xl p-6 sm:p-10 shadow-[0_25px_65px_-12px_rgba(224,122,153,0.3)] bg-gradient-to-b ${envelopeTokens.parchmentBg} border ${envelopeTokens.parchmentBorder} text-left overflow-hidden`}
          >
            {/* Subtle Parchment Paper Crease & Watermark Lines */}
            <div className="absolute top-0 inset-x-0 h-1 bg-gradient-to-r from-transparent via-pink-200/60 to-transparent" />
            <div className="absolute top-1/3 inset-x-8 h-px bg-pink-100/40 pointer-events-none" />
            <div className="absolute top-2/3 inset-x-8 h-px bg-pink-100/40 pointer-events-none" />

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
                  title="Fold and reseal the letter"
                  aria-label="Fold and reseal the letter"
                  className="p-1.5 rounded-full hover:bg-pink-100/70 text-gray-400 hover:text-pink-600 transition-colors focus:outline-none focus:ring-2 focus:ring-pink-400"
                >
                  <RotateCcw className="w-4 h-4" />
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

            {/* Bottom Actions */}
            <div className="mt-8 pt-4 flex flex-col sm:flex-row items-center justify-center gap-3">
              <button
                type="button"
                onClick={handleReseal}
                className="w-full sm:w-auto inline-flex items-center justify-center gap-2 px-6 py-2.5 rounded-full text-xs font-medium text-pink-700 bg-pink-50 hover:bg-pink-100/80 border border-pink-200 transition-all cursor-pointer focus:outline-none focus:ring-2 focus:ring-pink-400"
              >
                <RotateCcw className="w-3.5 h-3.5" />
                <span>Fold & Reseal Envelope</span>
              </button>

              {onClose && (
                <button
                  type="button"
                  onClick={handleCloseLetter}
                  className="w-full sm:w-auto inline-flex items-center justify-center gap-2 px-7 py-2.5 rounded-full text-xs font-semibold text-white bg-gradient-to-r from-pink-500 to-rose-500 hover:from-pink-600 hover:to-rose-600 shadow-md transition-all cursor-pointer focus:outline-none focus:ring-2 focus:ring-pink-400"
                >
                  <Check className="w-3.5 h-3.5" />
                  <span>Close & Treasure</span>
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
