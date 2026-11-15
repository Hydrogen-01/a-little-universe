import { useState, useEffect } from "react";
import { useParams, Link } from "react-router-dom";
import { motion, AnimatePresence } from "framer-motion";
import {
  Sparkles,
  Heart,
  Mail,
  Volume2,
  VolumeX,
  X,
  ArrowLeft,
  Calendar,
  Share2,
  Check,
} from "lucide-react";
import FloatingParticles from "../components/FloatingParticles";
import Countdown from "../components/Countdown";
import MemoryGallery from "../components/MemoryGallery";
import { getTheme } from "../config/themes";
import platformConfig from "../config/platformConfig";
import universeApi from "../api/universeApi";

/**
 * Gentle romantic chime synthesizer using Web Audio API
 */
class ChimeSynthesizer {
  constructor() {
    this.ctx = null;
    this.isPlaying = false;
    this.timer = null;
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

  playNote(freq, time, duration = 1.3) {
    if (!this.ctx) return;
    try {
      const osc = this.ctx.createOscillator();
      const gain = this.ctx.createGain();
      osc.type = "sine";
      osc.frequency.setValueAtTime(freq, time);
      gain.gain.setValueAtTime(0.0001, time);
      gain.gain.exponentialRampToValueAtTime(0.06, time + 0.08);
      gain.gain.exponentialRampToValueAtTime(0.0001, time + duration);
      osc.connect(gain);
      gain.connect(this.ctx.destination);
      osc.start(time);
      osc.stop(time + duration);
    } catch {
      // Audio playback restrictions fallback
    }
  }

  start() {
    this.init();
    if (!this.ctx) return;
    this.isPlaying = true;
    const notes = [
      261.63, 329.63, 392.0, 493.88, 523.25, 392.0,
      349.23, 440.0, 523.25, 659.25, 523.25, 440.0,
      392.0, 493.88, 587.33, 698.46, 587.33, 493.88,
    ];
    let idx = 0;
    const loop = () => {
      if (!this.isPlaying || !this.ctx) return;
      this.playNote(notes[idx], this.ctx.currentTime, 1.4);
      idx = (idx + 1) % notes.length;
      this.timer = setTimeout(loop, 700);
    };
    loop();
  }

  stop() {
    this.isPlaying = false;
    if (this.timer) {
      clearTimeout(this.timer);
      this.timer = null;
    }
  }
}

const audioSynth = new ChimeSynthesizer();

export default function BirthdayUniversePage() {
  const { slug } = useParams();
  const [universe, setUniverse] = useState(null);
  const [media, setMedia] = useState([]);
  const [loadingMedia, setLoadingMedia] = useState(true);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState(null);
  const [isLetterOpen, setIsLetterOpen] = useState(false);
  const [isMusicPlaying, setIsMusicPlaying] = useState(false);
  const [copied, setCopied] = useState(false);

  useEffect(() => {
    let isMounted = true;

    Promise.all([
      universeApi.getUniverse(slug),
      universeApi.getUniverseMedia(slug).catch(() => []),
    ])
      .then(([uData, mData]) => {
        if (isMounted) {
          setUniverse(uData);
          setMedia(mData || []);
          setLoading(false);
          setLoadingMedia(false);
        }
      })
      .catch((err) => {
        if (isMounted) {
          setError(err.message || "Failed to load birthday universe");
          setLoading(false);
          setLoadingMedia(false);
        }
      });

    return () => {
      isMounted = false;
      audioSynth.stop();
    };
  }, [slug]);

  const toggleMusic = () => {
    if (isMusicPlaying) {
      audioSynth.stop();
      setIsMusicPlaying(false);
    } else {
      audioSynth.start();
      setIsMusicPlaying(true);
    }
  };

  const handleCopyLink = () => {
    navigator.clipboard.writeText(window.location.href);
    setCopied(true);
    setTimeout(() => setCopied(false), 2500);
  };

  if (loading) {
    return (
      <div className="min-h-screen bg-gradient-to-b from-[#fff9fa] via-[#fcf1f5] to-[#f6eefc] flex flex-col items-center justify-center p-6 text-center">
        <FloatingParticles />
        <div className="relative z-10 space-y-4">
          <div className="w-16 h-16 rounded-full bg-pink-100/80 flex items-center justify-center mx-auto text-pink-500 animate-pulse shadow-lg shadow-pink-200/50">
            <Heart className="w-8 h-8 fill-pink-400" />
          </div>
          <h2 className="text-2xl font-serif text-gray-800 font-light">
            Opening this little universe...
          </h2>
          <p className="text-xs text-pink-600/70 font-sans tracking-wide">
            Gathering stars and heartfelt wishes ✨
          </p>
        </div>
      </div>
    );
  }

  if (error || !universe) {
    return (
      <div className="min-h-screen bg-gradient-to-b from-[#fff9fa] via-[#fcf1f5] to-[#f6eefc] flex flex-col items-center justify-center p-6 text-center">
        <FloatingParticles />
        <div className="max-w-md w-full glass-panel rounded-3xl p-8 border border-pink-200 shadow-xl space-y-6 relative z-10">
          <div className="w-12 h-12 rounded-full bg-rose-100 flex items-center justify-center mx-auto text-rose-500">
            <Sparkles className="w-6 h-6" />
          </div>
          <div className="space-y-2">
            <h2 className="text-2xl font-serif text-gray-900 font-semibold">
              Universe Not Found
            </h2>
            <p className="text-sm text-gray-600 font-light">
              {error || "The requested birthday universe does not exist or may have been removed."}
            </p>
          </div>
          <div className="pt-2 flex flex-col sm:flex-row items-center justify-center gap-3">
            <Link
              to="/"
              className="w-full sm:w-auto px-6 py-2.5 rounded-full bg-gradient-to-r from-pink-500 to-rose-500 text-white text-xs font-medium shadow-md"
            >
              Back to Home
            </Link>
            <Link
              to="/create"
              className="w-full sm:w-auto px-6 py-2.5 rounded-full bg-white/80 border border-pink-200 text-gray-700 text-xs font-medium hover:bg-pink-50"
            >
              Create a Universe
            </Link>
          </div>
        </div>
      </div>
    );
  }

  const themeConfig = getTheme(universe.theme);
  const formattedDate = new Date(universe.birthday_date).toLocaleDateString(undefined, {
    month: "long",
    day: "numeric",
    year: "numeric",
  });

  return (
    <div
      className={`relative min-h-screen bg-gradient-to-b ${themeConfig.bgGradient} ${themeConfig.textColor} flex flex-col justify-between overflow-x-hidden selection:bg-pink-200 selection:text-pink-900`}
    >
      <FloatingParticles />

      {/* Floating Top Controls Header */}
      <header className="relative z-20 w-full py-4 px-4 sm:px-8 flex items-center justify-between">
        <Link
          to="/"
          className="inline-flex items-center gap-1.5 px-3.5 py-1.5 rounded-full bg-white/70 backdrop-blur-md border border-white/80 text-xs font-medium shadow-sm hover:text-pink-600 transition-colors"
        >
          <ArrowLeft className="w-3.5 h-3.5" />
          <span>A Little Universe</span>
        </Link>

        <div className="flex items-center gap-2">
          {/* Audio Chime Button */}
          <button
            type="button"
            onClick={toggleMusic}
            title={isMusicPlaying ? "Mute ambient melody" : "Play ambient melody"}
            className="p-2 rounded-full bg-white/70 backdrop-blur-md border border-white/80 text-xs shadow-sm hover:bg-white transition-all flex items-center gap-1.5 cursor-pointer"
          >
            {isMusicPlaying ? (
              <>
                <Volume2 className="w-4 h-4 text-pink-600 animate-pulse" />
                <span className="hidden sm:inline text-[11px] font-medium text-pink-700">Melody Playing</span>
              </>
            ) : (
              <>
                <VolumeX className="w-4 h-4 text-gray-500" />
                <span className="hidden sm:inline text-[11px] font-medium text-gray-600">Play Melody</span>
              </>
            )}
          </button>

          {/* Share Link Button */}
          <button
            type="button"
            onClick={handleCopyLink}
            className="p-2 rounded-full bg-white/70 backdrop-blur-md border border-white/80 text-xs shadow-sm hover:bg-white transition-all flex items-center gap-1.5 cursor-pointer"
          >
            {copied ? (
              <>
                <Check className="w-4 h-4 text-emerald-600" />
                <span className="hidden sm:inline text-[11px] font-medium text-emerald-700">Link Copied!</span>
              </>
            ) : (
              <>
                <Share2 className="w-4 h-4 text-gray-600" />
                <span className="hidden sm:inline text-[11px] font-medium text-gray-600">Share</span>
              </>
            )}
          </button>
        </div>
      </header>

      {/* Main Full-Screen Recipient Hero Section */}
      <main className="relative z-10 flex-1 flex flex-col items-center justify-center px-4 sm:px-6 py-12 sm:py-20 text-center max-w-4xl mx-auto w-full">
        <motion.div
          initial={{ opacity: 0, y: 20 }}
          animate={{ opacity: 1, y: 0 }}
          transition={{ duration: 0.8, ease: "easeOut" }}
          className="space-y-6 sm:space-y-8 w-full"
        >
          {/* Top Pill */}
          <div className="inline-flex items-center gap-2 px-4 py-2 rounded-full glass-panel-subtle border shadow-sm text-xs sm:text-sm font-medium">
            <Sparkles className="w-4 h-4 text-pink-500 animate-pulse" />
            <span>A Bespoke Universe Made Just For You</span>
            <Heart className="w-3.5 h-3.5 text-pink-500 fill-pink-400" />
          </div>

          {/* Recipient Name Heading */}
          <div className="space-y-3">
            <h1 className="text-4xl sm:text-6xl md:text-7xl font-serif font-light tracking-tight leading-tight">
              <span>Happy Birthday, </span>
              <span className={`italic font-normal text-transparent bg-clip-text bg-gradient-to-r ${themeConfig.accentGradient}`}>
                {universe.recipient_name}
              </span>
            </h1>

            <div className="flex items-center justify-center gap-2 text-xs sm:text-sm text-gray-500 font-medium">
              <Calendar className="w-3.5 h-3.5" />
              <span>Celebrating {formattedDate}</span>
            </div>
          </div>

          {/* Live Real-Time Countdown Component */}
          <div className="w-full max-w-2xl mx-auto">
            <Countdown
              targetDate={universe.birthday_date}
              recipientName={universe.recipient_name}
            />
          </div>

          {/* Primary Action: "Open Your Surprise" */}
          {universe.personal_message && (
            <div className="pt-4">
              <motion.button
                type="button"
                onClick={() => setIsLetterOpen(true)}
                whileHover={{ scale: 1.05, y: -2 }}
                whileTap={{ scale: 0.97 }}
                className={`inline-flex items-center gap-3 px-8 sm:px-10 py-4 sm:py-5 rounded-full text-base sm:text-lg font-medium shadow-xl shadow-pink-500/25 ${themeConfig.primaryButton} transition-all duration-300 cursor-pointer`}
              >
                <Mail className="w-5 h-5 text-white animate-bounce" />
                <span className="font-semibold tracking-wide">Open Your Surprise Letter</span>
                <Sparkles className="w-4 h-4 text-pink-200" />
              </motion.button>
              <p className="mt-2 text-xs text-gray-500 font-light">
                A personal message is waiting for you ✨
              </p>
            </div>
          )}
        </motion.div>
      </main>

      {/* Memory Constellation Gallery */}
      <MemoryGallery
        media={media}
        loading={loadingMedia}
        recipientName={universe.recipient_name}
        themeConfig={themeConfig}
      />

      {/* Love Letter Modal */}
      <AnimatePresence>
        {isLetterOpen && (
          <div className="fixed inset-0 z-50 flex items-center justify-center p-4 sm:p-6 overflow-y-auto">
            {/* Backdrop */}
            <motion.div
              initial={{ opacity: 0 }}
              animate={{ opacity: 1 }}
              exit={{ opacity: 0 }}
              onClick={() => setIsLetterOpen(false)}
              className="fixed inset-0 bg-black/40 backdrop-blur-md"
            />

            {/* Modal Card */}
            <motion.div
              initial={{ opacity: 0, scale: 0.9, y: 20 }}
              animate={{ opacity: 1, scale: 1, y: 0 }}
              exit={{ opacity: 0, scale: 0.9, y: 20 }}
              transition={{ type: "spring", stiffness: 300, damping: 26 }}
              className="relative w-full max-w-xl bg-gradient-to-b from-[#fffefe] via-[#fff9fa] to-[#fbf2f6] rounded-3xl p-6 sm:p-10 shadow-2xl border border-pink-100 z-10 my-auto text-left"
            >
              {/* Header */}
              <div className="flex items-center justify-between mb-6 pb-3 border-b border-pink-100">
                <div className="flex items-center gap-2">
                  <Mail className="w-4 h-4 text-pink-500" />
                  <span className="font-serif text-lg font-bold text-pink-900">
                    A Birthday Letter For {universe.recipient_name} 💌
                  </span>
                </div>
                <button
                  type="button"
                  onClick={() => setIsLetterOpen(false)}
                  className="p-1.5 rounded-full hover:bg-pink-100/70 text-gray-400 hover:text-gray-700 transition-colors"
                >
                  <X className="w-5 h-5" />
                </button>
              </div>

              {/* Message Body */}
              <div className="space-y-4 font-sans text-sm sm:text-base text-gray-700 leading-relaxed whitespace-pre-wrap">
                {universe.personal_message}
              </div>

              {/* Signature */}
              <div className="pt-6 mt-6 border-t border-pink-100/80 flex flex-col items-end">
                <span className="text-xs text-pink-800/80 italic font-serif">
                  With all my love & warmest wishes,
                </span>
                <span className="text-lg sm:text-xl font-script text-pink-600 font-semibold tracking-wide mt-1">
                  {universe.sender_name || "Yours Always ❤️"}
                </span>
              </div>

              {/* Dismiss Button */}
              <div className="mt-8 text-center">
                <button
                  type="button"
                  onClick={() => setIsLetterOpen(false)}
                  className="w-full sm:w-auto px-8 py-2.5 rounded-full bg-gradient-to-r from-pink-500 to-rose-500 text-white text-xs sm:text-sm font-medium shadow-md hover:from-pink-600 hover:to-rose-600 transition-all cursor-pointer"
                >
                  Close & Treasure This Moment ✨
                </button>
              </div>
            </motion.div>
          </div>
        )}
      </AnimatePresence>

      {/* Footer Attribution */}
      <footer className="relative z-10 w-full py-6 px-4 border-t border-white/50 bg-white/30 backdrop-blur-sm text-center text-xs">
        <div className="max-w-4xl mx-auto flex flex-col sm:flex-row items-center justify-between gap-2 text-gray-500">
          <div className="flex items-center gap-1.5">
            <span>Built on</span>
            <Link to="/" className="font-semibold text-pink-700 hover:underline">
              A Little Universe
            </Link>
          </div>

          <p className="font-medium text-pink-800/80">
            {platformConfig.brand.creator}
          </p>
        </div>
      </footer>
    </div>
  );
}
