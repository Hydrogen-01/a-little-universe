import { useState, useEffect, useRef } from "react";
import { useParams, Link } from "react-router-dom";
import { motion, AnimatePresence } from "framer-motion";
import {
  Sparkles,
  Heart,
  Mail,
  Volume2,
  VolumeX,
  ArrowLeft,
  Calendar,
  Share2,
  Check,
} from "lucide-react";
import FloatingParticles from "../components/FloatingParticles";
import Countdown from "../components/Countdown";
import MemoryGallery from "../components/MemoryGallery";
import InteractiveLoveLetter from "../components/InteractiveLoveLetter";
import BirthdayAudioPlayer from "../components/BirthdayAudioPlayer";
import CupidEntranceOverlay from "../components/CupidEntranceOverlay";
import WishComposer from "../components/WishComposer";
import WishesWall from "../components/WishesWall";
import { getTheme } from "../config/themes";
import platformConfig from "../config/platformConfig";
import universeApi from "../api/universeApi";
import { formatCalendarDate } from "../utils/countdownEngine";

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
  const [soundtrack, setSoundtrack] = useState(null);
  const [letterAudio, setLetterAudio] = useState(null);
  const [loadingMedia, setLoadingMedia] = useState(true);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState(null);
  const [isLetterOpen, setIsLetterOpen] = useState(false);
  const [isMusicPlaying, setIsMusicPlaying] = useState(false);
  const [copied, setCopied] = useState(false);
  const [isComposerOpen, setIsComposerOpen] = useState(false);
  const [wishRefreshTrigger, setWishRefreshTrigger] = useState(0);
  const [showEntrance, setShowEntrance] = useState(true);
  const audioPlayerRef = useRef(null);

  useEffect(() => {
    let isMounted = true;

    Promise.all([
      universeApi.getUniverse(slug),
      universeApi.getUniverseMedia(slug).catch(() => []),
      universeApi.getUniverseAudio(slug).catch(() => null),
      universeApi.getPublicLetterAudio(slug).catch(() => null),
    ])
      .then(([uData, mData, aData, laData]) => {
        if (isMounted) {
          setUniverse(uData);
          setMedia(mData || []);
          setSoundtrack(aData);
          setLetterAudio(laData);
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

  // Triggered synchronously inside the user's "Enter Universe" / "Skip" click gesture
  // so Safari, iOS, and Chrome reliably unlock and autoplay BGM immediately.
  const handleEnterUniverse = () => {
    const hasCustomSoundtrack = Boolean(
      soundtrack && soundtrack.is_enabled && soundtrack.audio_url
    );
    if (hasCustomSoundtrack) {
      audioPlayerRef.current?.play();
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
        <FloatingParticles themeId={universe?.theme} />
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
        <FloatingParticles themeId={universe?.theme} />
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
  const formattedDate = formatCalendarDate(universe.birthday_date);
  const activeSoundtrackTitle =
    soundtrack && soundtrack.is_enabled && soundtrack.audio_url
      ? soundtrack.title || "Birthday Soundtrack"
      : "";

  const handleEntranceComplete = () => {
    setShowEntrance(false);
    if (typeof window !== "undefined" && window.location.hash === "#wishes") {
      requestAnimationFrame(() => {
        document.getElementById("wishes")?.scrollIntoView({ behavior: "smooth", block: "start" });
      });
    }
  };

  return (
    <div
      className={`relative min-h-screen bg-gradient-to-b ${themeConfig.bgGradient} ${themeConfig.textColor} flex flex-col justify-between overflow-x-hidden selection:bg-pink-200 selection:text-pink-900`}
    >
      {/* Cupid & Heart Entrance Portal (launches arrow & unlocks BGM autoplay on click) */}
      {showEntrance && (
        <CupidEntranceOverlay
          key={slug}
          recipientName={universe.recipient_name}
          senderName={universe.sender_name}
          themeId={universe.theme}
          themeConfig={themeConfig}
          soundtrackTitle={activeSoundtrackTitle}
          onEnter={handleEnterUniverse}
          onComplete={handleEntranceComplete}
        />
      )}

      <FloatingParticles themeId={universe?.theme} />

      {/* Floating Top Controls Header */}
      <header className="relative z-20 w-full py-3 sm:py-4 px-3 sm:px-8 flex items-center justify-between gap-2">
        <Link
          to="/"
          className={`inline-flex items-center gap-1.5 px-3 sm:px-3.5 py-1.5 rounded-full backdrop-blur-md border text-xs font-medium shadow-sm transition-colors shrink-0 ${
            universe.theme === "midnight-starlight"
              ? "bg-[#1f1733]/85 border-purple-400/30 text-purple-100 hover:text-amber-200"
              : "bg-white/75 border-white/80 text-gray-800 hover:text-pink-600"
          }`}
        >
          <ArrowLeft className="w-3.5 h-3.5" />
          <span className="hidden xs:inline sm:inline">A Little Universe</span>
          <span className="xs:hidden sm:hidden">Home</span>
        </Link>

        <div className="flex items-center gap-1.5 sm:gap-2">
          {/* Audio Chime Button (active when custom soundtrack is not configured) */}
          {(!soundtrack || !soundtrack.is_enabled || !soundtrack.audio_url) && (
            <button
              type="button"
              onClick={toggleMusic}
              title={isMusicPlaying ? "Mute ambient melody" : "Play ambient melody"}
              className={`p-2 rounded-full backdrop-blur-md border text-xs shadow-sm transition-all flex items-center gap-1.5 cursor-pointer ${
                universe.theme === "midnight-starlight"
                  ? "bg-[#1f1733]/85 border-purple-400/30 text-purple-100 hover:bg-[#2a2042]"
                  : "bg-white/75 border-white/80 hover:bg-white"
              }`}
            >
              {isMusicPlaying ? (
                <>
                  <Volume2 className="w-4 h-4 text-pink-500 animate-pulse" />
                  <span className="hidden sm:inline text-[11px] font-medium text-pink-600">Melody Playing</span>
                </>
              ) : (
                <>
                  <VolumeX className="w-4 h-4 opacity-70" />
                  <span className="hidden sm:inline text-[11px] font-medium opacity-80">Play Melody</span>
                </>
              )}
            </button>
          )}

          {/* Replay Cupid Entrance Button */}
          <button
            type="button"
            onClick={() => setShowEntrance(true)}
            title="Replay Cupid entrance"
            aria-label="Replay Cupid entrance animation"
            className={`p-2 rounded-full backdrop-blur-md border text-xs shadow-sm transition-all flex items-center gap-1.5 cursor-pointer ${
              universe.theme === "midnight-starlight"
                ? "bg-[#1f1733]/85 border-purple-400/30 text-purple-100 hover:bg-[#2a2042]"
                : "bg-white/75 border-white/80 text-gray-700 hover:bg-white"
            }`}
          >
            <Heart className="w-4 h-4 text-rose-500 fill-rose-400/70" />
            <span className="hidden sm:inline text-[11px] font-medium">Replay</span>
          </button>

          {/* Share Link Button */}
          <button
            type="button"
            onClick={handleCopyLink}
            aria-label="Copy share link"
            className={`p-2 rounded-full backdrop-blur-md border text-xs shadow-sm transition-all flex items-center gap-1.5 cursor-pointer ${
              universe.theme === "midnight-starlight"
                ? "bg-[#1f1733]/85 border-purple-400/30 text-purple-100 hover:bg-[#2a2042]"
                : "bg-white/75 border-white/80 text-gray-700 hover:bg-white"
            }`}
          >
            {copied ? (
              <>
                <Check className="w-4 h-4 text-emerald-500" />
                <span className="hidden sm:inline text-[11px] font-medium text-emerald-600">Link Copied!</span>
              </>
            ) : (
              <>
                <Share2 className="w-4 h-4" />
                <span className="hidden sm:inline text-[11px] font-medium">Share</span>
              </>
            )}
          </button>
        </div>
      </header>

      {/* Main Full-Screen Recipient Hero Section */}
      <main className="relative z-10 flex-1 flex flex-col items-center justify-center px-4 sm:px-6 py-6 sm:py-16 text-center max-w-4xl mx-auto w-full">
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

            <div className={`flex items-center justify-center gap-2 text-xs sm:text-sm ${themeConfig.textMuted} font-medium`}>
              <Calendar className="w-3.5 h-3.5" />
              <span>Celebrating {formattedDate}</span>
            </div>
          </div>

          {/* Live Real-Time Countdown Component */}
          <div className="w-full max-w-2xl mx-auto">
            <Countdown
              targetDate={universe.birthday_date}
              recipientTimezone={universe.recipient_timezone}
              recipientName={universe.recipient_name}
              senderName={universe.sender_name}
              themeId={universe.theme}
              themeConfig={themeConfig}
              personalMessage={universe.personal_message}
              shareUrl={typeof window !== "undefined" ? window.location.href : ""}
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
              <p className={`mt-2 text-xs ${themeConfig.textMuted} font-light`}>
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
        universeSlug={slug}
      />

      {/* Community Birthday Wishes Wall */}
      <WishesWall
        slug={slug}
        recipientName={universe.recipient_name}
        themeConfig={themeConfig}
        allowWishes={universe.allow_wishes !== false}
        onOpenComposer={() => setIsComposerOpen(true)}
        refreshTrigger={wishRefreshTrigger}
      />

      {/* Birthday Wishes Composer Modal */}
      <WishComposer
        slug={slug}
        recipientName={universe.recipient_name}
        themeConfig={themeConfig}
        isOpen={isComposerOpen}
        onClose={() => setIsComposerOpen(false)}
        onWishSubmitted={() => setWishRefreshTrigger((prev) => prev + 1)}
      />

      {/* Interactive Wax-Sealed Love Letter Experience */}
      <AnimatePresence>
        {isLetterOpen && (
          <InteractiveLoveLetter
            recipientName={universe.recipient_name}
            senderName={universe.sender_name}
            message={universe.personal_message}
            themeId={universe.theme}
            isOpen={isLetterOpen}
            onClose={() => setIsLetterOpen(false)}
            standalone={false}
            letterAudio={letterAudio}
          />
        )}
      </AnimatePresence>

      {/* Recipient Birthday Music Player (stays mounted so ref unlocks BGM on entrance click) */}
      <BirthdayAudioPlayer
        ref={audioPlayerRef}
        soundtrack={soundtrack}
        themeConfig={themeConfig}
      />

      {/* Footer Attribution */}
      <footer
        className={`relative z-10 w-full py-6 px-4 border-t backdrop-blur-xl text-center text-xs ${
          universe.theme === "midnight-starlight"
            ? "border-purple-400/20 bg-[#140e24]/55 text-purple-200/80"
            : "border-white/60 bg-white/40 text-gray-500"
        }`}
      >
        <div className="max-w-4xl mx-auto flex flex-col sm:flex-row items-center justify-between gap-2">
          <div className="flex items-center gap-1.5">
            <span>Built on</span>
            <Link
              to="/"
              className={`font-semibold hover:underline ${
                universe.theme === "midnight-starlight" ? "text-amber-200" : "text-pink-700"
              }`}
            >
              A Little Universe
            </Link>
          </div>

          <p
            className={`font-medium ${
              universe.theme === "midnight-starlight" ? "text-purple-200" : "text-pink-800/80"
            }`}
          >
            {platformConfig.brand.creator}
          </p>
        </div>
      </footer>
    </div>
  );
}
