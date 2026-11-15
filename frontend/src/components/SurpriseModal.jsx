import { useEffect, useState, useCallback } from "react";
import { motion, AnimatePresence } from "framer-motion";
import { X, Heart, Sparkles, Volume2, VolumeX, Mail } from "lucide-react";

/**
 * Romantic gentle chime synthesizer using Web Audio API
 */
class RomanticChimePlayer {
  constructor() {
    this.ctx = null;
    this.isPlaying = false;
    this.timer = null;
  }

  init() {
    if (!this.ctx && typeof window !== "undefined") {
      const AudioCtx = window.AudioContext || window.webkitAudioContext;
      if (AudioCtx) {
        this.ctx = new AudioCtx();
      }
    }
    if (this.ctx && this.ctx.state === "suspended") {
      this.ctx.resume();
    }
  }

  playNote(freq, time, duration = 1.2) {
    if (!this.ctx) return;
    try {
      const osc = this.ctx.createOscillator();
      const gain = this.ctx.createGain();

      osc.type = "sine";
      osc.frequency.setValueAtTime(freq, time);

      gain.gain.setValueAtTime(0.0001, time);
      gain.gain.exponentialRampToValueAtTime(0.08, time + 0.08);
      gain.gain.exponentialRampToValueAtTime(0.0001, time + duration);

      osc.connect(gain);
      gain.connect(this.ctx.destination);

      osc.start(time);
      osc.stop(time + duration);
    } catch {
      // Audio playback fails gracefully if browser restricts
    }
  }

  startMelody() {
    this.init();
    if (!this.ctx) return;
    this.isPlaying = true;

    // Romantic arpeggiated chords (Cmaj7 & Fmaj7 dreamy frequencies)
    const notes = [
      261.63, 329.63, 392.0, 493.88, 523.25, 392.0, // C4, E4, G4, B4, C5, G4
      349.23, 440.0, 523.25, 659.25, 523.25, 440.0, // F4, A4, C5, E5, C5, A4
      392.0, 493.88, 587.33, 698.46, 587.33, 493.88, // G4, B4, D5, F5, D5, B4
    ];

    let noteIdx = 0;
    const playNext = () => {
      if (!this.isPlaying || !this.ctx) return;
      const now = this.ctx.currentTime;
      this.playNote(notes[noteIdx], now, 1.4);
      noteIdx = (noteIdx + 1) % notes.length;
      this.timer = setTimeout(playNext, 650);
    };

    playNext();
  }

  stopMelody() {
    this.isPlaying = false;
    if (this.timer) {
      clearTimeout(this.timer);
      this.timer = null;
    }
  }
}

// Global player instance
const audioSynthesizer = new RomanticChimePlayer();

export default function SurpriseModal({ isOpen, onClose, config }) {
  const [isMusicPlaying, setIsMusicPlaying] = useState(false);
  const [burstHearts, setBurstHearts] = useState([]);

  // Generate little confetti hearts burst when opened
  useEffect(() => {
    if (isOpen) {
      const timer = setTimeout(() => {
        const hearts = Array.from({ length: 14 }, (_, i) => ({
          id: i,
          x: (Math.random() - 0.5) * 320,
          y: -(Math.random() * 220 + 80),
          scale: Math.random() * 0.6 + 0.6,
          rotate: Math.random() * 60 - 30,
        }));
        setBurstHearts(hearts);
      }, 0);
      return () => clearTimeout(timer);
    } else {
      audioSynthesizer.stopMelody();
      const timer = setTimeout(() => {
        setBurstHearts([]);
        setIsMusicPlaying(false);
      }, 0);
      return () => clearTimeout(timer);
    }
  }, [isOpen]);

  // Handle ESC key to close
  useEffect(() => {
    const handleKeyDown = (e) => {
      if (e.key === "Escape" && isOpen) {
        onClose();
      }
    };
    window.addEventListener("keydown", handleKeyDown);
    return () => window.removeEventListener("keydown", handleKeyDown);
  }, [isOpen, onClose]);

  const toggleMusic = useCallback(() => {
    if (isMusicPlaying) {
      audioSynthesizer.stopMelody();
      setIsMusicPlaying(false);
    } else {
      audioSynthesizer.startMelody();
      setIsMusicPlaying(true);
    }
  }, [isMusicPlaying]);

  const modalData = config?.surpriseModal || {
    heading: "To My Dearest Love 💌",
    letterParagraphs: [
      "On this special countdown to your birthday, every second is a reminder of how much light and warmth you bring into my world.",
    ],
    signoff: "Forever yours,",
    senderSignature: "With all my love ❤️",
    teaserNote: "A secret memory gallery will unlock soon!",
  };

  return (
    <AnimatePresence>
      {isOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 sm:p-6 overflow-y-auto">
          {/* Backdrop */}
          <motion.div
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            transition={{ duration: 0.3 }}
            onClick={onClose}
            className="fixed inset-0 bg-pink-950/40 backdrop-blur-md"
          />

          {/* Burst Hearts Celebration */}
          {burstHearts.map((h) => (
            <motion.div
              key={h.id}
              initial={{ x: 0, y: 0, opacity: 1, scale: 0 }}
              animate={{
                x: h.x,
                y: h.y,
                opacity: 0,
                scale: h.scale,
                rotate: h.rotate,
              }}
              transition={{ duration: 1.6, ease: "easeOut" }}
              className="absolute pointer-events-none z-50 text-pink-500"
            >
              <Heart className="w-6 h-6 fill-pink-400/80 stroke-pink-500" />
            </motion.div>
          ))}

          {/* Modal Container */}
          <motion.div
            initial={{ opacity: 0, scale: 0.88, y: 24 }}
            animate={{ opacity: 1, scale: 1, y: 0 }}
            exit={{ opacity: 0, scale: 0.9, y: 16 }}
            transition={{ type: "spring", stiffness: 300, damping: 26 }}
            className="relative w-full max-w-xl bg-gradient-to-b from-[#fffefe] via-[#fff8fa] to-[#fbf2f6] rounded-3xl p-6 sm:p-10 shadow-[0_25px_60px_-15px_rgba(224,122,153,0.35)] border border-pink-100 z-10 my-auto text-left"
          >
            {/* Top decorative gold/rose bar */}
            <div className="absolute top-0 inset-x-0 h-1.5 bg-gradient-to-r from-pink-300 via-rose-400 to-purple-300 rounded-t-3xl" />

            {/* Header Controls */}
            <div className="flex items-center justify-between mb-6">
              <div className="flex items-center gap-2 px-3 py-1 rounded-full bg-pink-50 border border-pink-200/60 text-xs font-medium text-pink-700">
                <Mail className="w-3.5 h-3.5 text-pink-500" />
                <span>Special Surprise Preview</span>
              </div>

              <div className="flex items-center gap-2">
                {/* Audio Melody Toggle */}
                <button
                  type="button"
                  onClick={toggleMusic}
                  title={isMusicPlaying ? "Mute romantic melody" : "Play romantic melody"}
                  className="p-2 rounded-full bg-pink-50 hover:bg-pink-100 text-pink-600 transition-colors border border-pink-200/50 flex items-center gap-1.5 text-xs"
                >
                  {isMusicPlaying ? (
                    <>
                      <Volume2 className="w-4 h-4 text-pink-600 animate-pulse" />
                      <span className="hidden sm:inline">Melody On</span>
                    </>
                  ) : (
                    <>
                      <VolumeX className="w-4 h-4 text-pink-400" />
                      <span className="hidden sm:inline">Play Melody</span>
                    </>
                  )}
                </button>

                {/* Close Button */}
                <button
                  type="button"
                  onClick={onClose}
                  className="p-2 rounded-full hover:bg-pink-100/70 text-gray-400 hover:text-gray-700 transition-colors"
                  aria-label="Close surprise"
                >
                  <X className="w-5 h-5" />
                </button>
              </div>
            </div>

            {/* Letter Content */}
            <div className="space-y-4 font-serif text-gray-700">
              <div className="flex items-center gap-2">
                <Sparkles className="w-5 h-5 text-amber-400 flex-shrink-0" />
                <h3 className="text-2xl sm:text-3xl text-pink-900 font-bold tracking-tight">
                  {modalData.heading}
                </h3>
              </div>

              <div className="text-sm sm:text-base leading-relaxed text-gray-600 space-y-3 font-sans pt-1">
                {modalData.letterParagraphs.map((paragraph, idx) => (
                  <p key={idx}>{paragraph}</p>
                ))}
              </div>

              {/* Signoff */}
              <div className="pt-4 border-t border-pink-100/80">
                <p className="text-xs sm:text-sm text-pink-800/80 italic font-serif">
                  {modalData.signoff}
                </p>
                <p className="text-base sm:text-lg font-script text-pink-600 font-semibold tracking-wide mt-1">
                  {modalData.senderSignature}
                </p>
              </div>

              {/* Teaser Pill */}
              {modalData.teaserNote && (
                <div className="mt-4 p-3.5 rounded-2xl bg-gradient-to-r from-pink-50 to-purple-50 border border-pink-200/60 flex items-start gap-3 text-xs sm:text-sm text-pink-800">
                  <Heart className="w-4 h-4 text-pink-500 fill-pink-300 flex-shrink-0 mt-0.5" />
                  <p className="font-sans">{modalData.teaserNote}</p>
                </div>
              )}
            </div>

            {/* Bottom Actions */}
            <div className="mt-6 pt-4 flex flex-col sm:flex-row items-center justify-end gap-3">
              <button
                type="button"
                onClick={onClose}
                className="w-full sm:w-auto px-6 py-2.5 rounded-full bg-gradient-to-r from-pink-500 to-rose-500 hover:from-pink-600 hover:to-rose-600 text-white font-medium text-sm shadow-md shadow-pink-500/20 transition-all transform hover:-translate-y-0.5"
              >
                Close & Keep Anticipating ✨
              </button>
            </div>
          </motion.div>
        </div>
      )}
    </AnimatePresence>
  );
}
