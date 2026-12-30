import { useState, useEffect, useRef, useCallback, useMemo } from "react";
import { motion, AnimatePresence } from "framer-motion";
import {
  Sparkles,
  Heart,
  Star,
  Play,
  Pause,
  X,
  ChevronLeft,
  ChevronRight,
  ImageOff,
  Maximize2,
  RefreshCw,
  AlertCircle,
  MessageSquareHeart,
  Loader2,
  Link2,
  Check,
} from "lucide-react";
import universeApi from "../api/universeApi";
import { getOptimizedCloudinaryUrl } from "../config/mediaConfig";
import { formatWishDate, formatAudioDuration } from "../utils/wishFormatting";
import MyPendingWishesPanel from "./MyPendingWishesPanel";

// ---------------------------------------------------------------------------
// Single Accessible Audio Player Component with Coordinator Integration
// ---------------------------------------------------------------------------
export function WishAudioPlayer({
  audioItem,
  wishAuthor,
  isPlaying,
  onPlayToggle,
  themeConfig,
}) {
  const audioRef = useRef(null);
  const [currentTime, setCurrentTime] = useState(0);
  const [duration, setDuration] = useState(audioItem.duration_seconds || 0);
  const [hasError, setHasError] = useState(false);
  const [isLoading, setIsLoading] = useState(false);

  // Sync with global coordinator: pause if coordinator switches to another audio track
  useEffect(() => {
    if (!isPlaying && audioRef.current && !audioRef.current.paused) {
      audioRef.current.pause();
    }
  }, [isPlaying]);

  const handleTimeUpdate = () => {
    if (audioRef.current) {
      setCurrentTime(audioRef.current.currentTime);
    }
  };

  const handleLoadedMetadata = () => {
    if (audioRef.current && isFinite(audioRef.current.duration) && audioRef.current.duration > 0) {
      setDuration(Math.round(audioRef.current.duration));
    }
    setIsLoading(false);
  };

  const handleEnded = () => {
    setCurrentTime(0);
    onPlayToggle(false);
  };

  const handleError = () => {
    setHasError(true);
    setIsLoading(false);
    onPlayToggle(false);
  };

  const handleToggle = () => {
    if (hasError) return;

    if (isPlaying) {
      if (audioRef.current) audioRef.current.pause();
      onPlayToggle(false);
    } else {
      setIsLoading(true);
      if (audioRef.current) {
        audioRef.current
          .play()
          .then(() => {
            setIsLoading(false);
            onPlayToggle(true);
          })
          .catch((err) => {
            console.warn("Audio playback interrupted:", err);
            setIsLoading(false);
            setHasError(true);
            onPlayToggle(false);
          });
      }
    }
  };

  const handleSeek = (e) => {
    const newTime = parseFloat(e.target.value);
    setCurrentTime(newTime);
    if (audioRef.current) {
      audioRef.current.currentTime = newTime;
    }
  };

  const progressPercent = duration > 0 ? Math.min(100, (currentTime / duration) * 100) : 0;
  const durationLabel = formatAudioDuration(duration) || (audioItem.duration_seconds ? `${audioItem.duration_seconds}s` : "Audio Clip");
  const currentLabel = formatAudioDuration(currentTime) || "0:00";

  if (hasError) {
    return (
      <div className="flex items-center gap-2 px-3 py-2 rounded-xl bg-gray-100/80 text-gray-400 text-xs border border-gray-200/60">
        <AlertCircle className="w-4 h-4 shrink-0 text-gray-400" />
        <span>Voice note unavailable</span>
      </div>
    );
  }

  const isDark = themeConfig?.id === "midnight-starlight";

  return (
    <div
      className={`w-full rounded-xl p-3 border transition-all ${
        isDark
          ? "bg-purple-950/40 border-purple-800/40"
          : "bg-white/80 border-pink-100/80 shadow-sm"
      }`}
    >
      <audio
        ref={audioRef}
        src={audioItem.url}
        preload="metadata"
        onTimeUpdate={handleTimeUpdate}
        onLoadedMetadata={handleLoadedMetadata}
        onEnded={handleEnded}
        onError={handleError}
      />

      <div className="flex items-center gap-3">
        {/* Play / Pause Circular Button */}
        <button
          type="button"
          onClick={handleToggle}
          aria-label={isPlaying ? `Pause voice note from ${wishAuthor}` : `Play voice note from ${wishAuthor}`}
          className={`w-10 h-10 rounded-full flex items-center justify-center shrink-0 shadow-md transition-transform hover:scale-105 active:scale-95 focus:outline-none focus:ring-2 focus:ring-offset-2 focus:ring-pink-400 ${
            themeConfig?.primaryButton || "bg-gradient-to-r from-pink-500 to-rose-500 text-white"
          }`}
        >
          {isLoading ? (
            <Loader2 className="w-4 h-4 animate-spin" />
          ) : isPlaying ? (
            <Pause className="w-4 h-4 fill-current" />
          ) : (
            <Play className="w-4 h-4 fill-current ml-0.5" />
          )}
        </button>

        {/* Scrubber & Waveform Information */}
        <div className="flex-1 min-w-0">
          <div className="flex items-center justify-between gap-2 mb-1.5 text-[11px] font-mono">
            <span className={isDark ? "text-purple-200" : "text-gray-700 font-medium"}>
              {isPlaying ? currentLabel : "Voice Note"}
            </span>
            <div className="flex items-center gap-1.5">
              {/* Equalizer animation when playing */}
              {isPlaying && (
                <div className="flex items-end gap-0.5 h-3">
                  <span className="w-0.5 bg-pink-500 rounded-full animate-bounce [animation-duration:600ms]" style={{ height: "60%" }} />
                  <span className="w-0.5 bg-pink-500 rounded-full animate-bounce [animation-duration:800ms] [animation-delay:150ms]" style={{ height: "100%" }} />
                  <span className="w-0.5 bg-pink-500 rounded-full animate-bounce [animation-duration:500ms] [animation-delay:300ms]" style={{ height: "40%" }} />
                  <span className="w-0.5 bg-pink-500 rounded-full animate-bounce [animation-duration:750ms] [animation-delay:75ms]" style={{ height: "80%" }} />
                </div>
              )}
              <span className={isDark ? "text-purple-300/70" : "text-gray-500"}>
                {durationLabel}
              </span>
            </div>
          </div>

          {/* Interactive Range Progress Bar */}
          <div className="relative w-full h-1.5 bg-gray-200/70 rounded-full overflow-hidden flex items-center">
            <div
              className={`absolute left-0 top-0 bottom-0 rounded-full transition-all duration-100 ${
                themeConfig?.accentGradient ? `bg-gradient-to-r ${themeConfig.accentGradient}` : "bg-pink-500"
              }`}
              style={{ width: `${progressPercent}%` }}
            />
            <input
              type="range"
              min="0"
              max={duration || 1}
              step="0.1"
              value={currentTime}
              onChange={handleSeek}
              aria-label={`Voice note progress for ${wishAuthor}`}
              className="absolute inset-0 w-full h-full opacity-0 cursor-pointer"
            />
          </div>
        </div>
      </div>
    </div>
  );
}

// ---------------------------------------------------------------------------
// Attached Photo Gallery Thumbnail Grid
// ---------------------------------------------------------------------------
export function WishPhotoGallery({ photos = [], wishAuthor, onPhotoClick }) {
  const [loadedMap, setLoadedMap] = useState({});
  const [errorMap, setErrorMap] = useState({});

  if (!photos || photos.length === 0) return null;

  const count = photos.length;

  return (
    <div
      className={`grid gap-2 my-2 ${
        count === 1 ? "grid-cols-1" : count === 2 ? "grid-cols-2" : "grid-cols-3"
      }`}
    >
      {photos.map((photo, idx) => {
        const isLoaded = loadedMap[photo.id];
        const isError = errorMap[photo.id];
        const optimizedUrl = getOptimizedCloudinaryUrl(photo.url, {
          width: count === 1 ? 800 : 450,
          quality: "auto",
        });

        return (
          <div
            key={photo.id || idx}
            onClick={() => !isError && onPhotoClick(idx)}
            className={`group relative overflow-hidden rounded-xl bg-gray-100/80 border border-black/5 cursor-pointer transition-transform duration-200 hover:scale-[1.02] ${
              count === 1 ? "aspect-[4/3] max-h-64" : "aspect-square"
            }`}
          >
            {/* Shimmer skeleton while loading */}
            {!isLoaded && !isError && (
              <div className="absolute inset-0 animate-pulse bg-gradient-to-r from-gray-200/60 via-pink-100/40 to-gray-200/60" />
            )}

            {isError ? (
              <div className="absolute inset-0 flex flex-col items-center justify-center p-2 text-center text-gray-400 bg-gray-50">
                <ImageOff className="w-5 h-5 mb-1 opacity-50" />
                <span className="text-[10px]">Photo unavailable</span>
              </div>
            ) : (
              <>
                <img
                  src={optimizedUrl}
                  alt={`Memory photo ${idx + 1} from ${wishAuthor}`}
                  loading="lazy"
                  onLoad={() => setLoadedMap((prev) => ({ ...prev, [photo.id]: true }))}
                  onError={() => setErrorMap((prev) => ({ ...prev, [photo.id]: true }))}
                  className={`w-full h-full object-cover transition-opacity duration-300 ${
                    isLoaded ? "opacity-100" : "opacity-0"
                  }`}
                />
                {/* Hover zoom overlay indicator */}
                <div className="absolute inset-0 bg-black/25 opacity-0 group-hover:opacity-100 transition-opacity flex items-center justify-center">
                  <span className="p-2 rounded-full bg-white/90 text-gray-800 shadow-sm backdrop-blur-sm">
                    <Maximize2 className="w-3.5 h-3.5" />
                  </span>
                </div>
              </>
            )}
          </div>
        );
      })}
    </div>
  );
}

// ---------------------------------------------------------------------------
// Fullscreen Lightbox Modal for Photo Inspection
// ---------------------------------------------------------------------------
export function WishLightbox({ active, onClose, onNext, onPrev }) {
  const { photos, index, wishAuthor } = active || {};

  const handleKeyDown = useCallback(
    (e) => {
      if (e.key === "Escape") onClose();
      else if (e.key === "ArrowLeft") onPrev();
      else if (e.key === "ArrowRight") onNext();
    },
    [onClose, onNext, onPrev]
  );

  useEffect(() => {
    if (active) {
      window.addEventListener("keydown", handleKeyDown);
      document.body.style.overflow = "hidden";
    }
    return () => {
      window.removeEventListener("keydown", handleKeyDown);
      document.body.style.overflow = "";
    };
  }, [active, handleKeyDown]);

  if (!active || !photos || photos.length === 0) return null;

  const currentPhoto = photos[index];
  const highResUrl = getOptimizedCloudinaryUrl(currentPhoto?.url, {
    width: 1400,
    quality: "auto",
  });

  return (
    <AnimatePresence>
      <motion.div
        initial={{ opacity: 0 }}
        animate={{ opacity: 1 }}
        exit={{ opacity: 0 }}
        className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/90 backdrop-blur-md"
        onClick={onClose}
      >
        {/* Header toolbar */}
        <div
          className="absolute top-4 left-4 right-4 flex items-center justify-between text-white z-10"
          onClick={(e) => e.stopPropagation()}
        >
          <div className="flex items-center gap-2">
            <span className="text-xs sm:text-sm font-medium tracking-wide text-white/90">
              Shared by {wishAuthor}
            </span>
            {photos.length > 1 && (
              <span className="px-2.5 py-0.5 rounded-full bg-white/20 text-[11px] font-mono text-white/80">
                {index + 1} / {photos.length}
              </span>
            )}
          </div>

          <button
            type="button"
            onClick={onClose}
            aria-label="Close photo preview"
            className="p-2 rounded-full bg-white/10 hover:bg-white/25 text-white transition-colors cursor-pointer"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        {/* Previous Image Arrow */}
        {photos.length > 1 && (
          <button
            type="button"
            onClick={(e) => {
              e.stopPropagation();
              onPrev();
            }}
            aria-label="View previous photo"
            className="absolute left-3 sm:left-6 p-2.5 rounded-full bg-white/10 hover:bg-white/25 text-white transition-all cursor-pointer z-10"
          >
            <ChevronLeft className="w-6 h-6" />
          </button>
        )}

        {/* Active Enlarge Image */}
        <motion.div
          key={currentPhoto?.id || index}
          initial={{ scale: 0.95, opacity: 0 }}
          animate={{ scale: 1, opacity: 1 }}
          exit={{ scale: 0.95, opacity: 0 }}
          transition={{ duration: 0.2 }}
          className="max-w-4xl max-h-[82vh] relative flex items-center justify-center"
          onClick={(e) => e.stopPropagation()}
        >
          <img
            src={highResUrl}
            alt={`Memory photo from ${wishAuthor}`}
            className="max-w-full max-h-[82vh] object-contain rounded-xl shadow-2xl"
          />
        </motion.div>

        {/* Next Image Arrow */}
        {photos.length > 1 && (
          <button
            type="button"
            onClick={(e) => {
              e.stopPropagation();
              onNext();
            }}
            aria-label="View next photo"
            className="absolute right-3 sm:right-6 p-2.5 rounded-full bg-white/10 hover:bg-white/25 text-white transition-all cursor-pointer z-10"
          >
            <ChevronRight className="w-6 h-6" />
          </button>
        )}
      </motion.div>
    </AnimatePresence>
  );
}

// ---------------------------------------------------------------------------
// Individual Wish Card Component
// ---------------------------------------------------------------------------
export function WishCard({
  wish,
  themeConfig,
  activePlayingAudioId,
  onToggleAudio,
  onOpenLightbox,
}) {
  const isDark = themeConfig?.id === "midnight-starlight";
  const photos = (wish.media || []).filter((m) => m.media_type === "photo");
  const voiceNote = (wish.media || []).find((m) => m.media_type === "audio");
  const isVoicePlaying = voiceNote ? activePlayingAudioId === voiceNote.id : false;

  const formattedDate = formatWishDate(wish.created_at);

  return (
    <article
      className={`break-inside-avoid mb-6 rounded-2xl p-5 sm:p-6 transition-all duration-300 hover:shadow-xl relative flex flex-col justify-between border ${
        isDark
          ? "bg-[#1f1733]/75 border-purple-800/40 text-[#f8f5ff] shadow-[0_12px_30px_rgba(0,0,0,0.35)]"
          : `${themeConfig?.cardBg || "bg-white/85 shadow-[0_12px_36px_rgba(224,122,153,0.12)]"} ${
              themeConfig?.cardBorder || "border-pink-100"
            } text-gray-800`
      }`}
    >
      {/* Subtle celestial sparkle accent in corner */}
      <div className="absolute top-4 right-4 pointer-events-none opacity-40">
        <Sparkles className={`w-3.5 h-3.5 ${isDark ? "text-amber-300" : "text-pink-400"}`} />
      </div>

      <div>
        {/* Contributor Header */}
        <div className="flex items-center gap-3 mb-3.5 pr-6">
          {wish.is_anonymous ? (
            <div
              className={`w-9 h-9 rounded-full flex items-center justify-center shrink-0 shadow-inner ${
                isDark
                  ? "bg-gradient-to-br from-purple-800 to-indigo-900 text-purple-200"
                  : "bg-gradient-to-br from-pink-100 to-purple-100 text-pink-600"
              }`}
            >
              <Star className="w-4 h-4 fill-current opacity-80" />
            </div>
          ) : (
            <div
              className={`w-9 h-9 rounded-full flex items-center justify-center shrink-0 font-serif font-bold text-sm shadow-inner ${
                themeConfig?.primaryButton
                  ? themeConfig.primaryButton
                  : "bg-gradient-to-r from-pink-500 to-purple-500 text-white"
              }`}
            >
              {(wish.display_name || "W")[0].toUpperCase()}
            </div>
          )}

          <div className="min-w-0 flex-1">
            <div className="flex items-center gap-2 flex-wrap">
              <h4 className="font-medium text-sm truncate leading-tight">
                {wish.display_name}
              </h4>
              {wish.is_anonymous && (
                <span
                  className={`text-[10px] px-2 py-0.5 rounded-full font-medium ${
                    isDark
                      ? "bg-purple-900/60 text-purple-200 border border-purple-700/50"
                      : "bg-pink-50 text-pink-700 border border-pink-200/60"
                  }`}
                >
                  Anonymous
                </span>
              )}
            </div>

            {formattedDate && (
              <time
                dateTime={wish.created_at}
                className={`text-[11px] block mt-0.5 ${
                  isDark ? "text-purple-300/70" : themeConfig?.textMuted || "text-gray-500"
                }`}
              >
                {formattedDate}
              </time>
            )}
          </div>
        </div>

        {/* Wish Message Text */}
        <p
          className={`text-sm leading-relaxed whitespace-pre-wrap break-words font-light mb-3 ${
            isDark ? "text-purple-100/90" : "text-gray-700"
          }`}
        >
          {wish.message}
        </p>

        {/* Attached Photos */}
        {photos.length > 0 && (
          <WishPhotoGallery
            photos={photos}
            wishAuthor={wish.display_name}
            onPhotoClick={(idx) => onOpenLightbox(photos, idx, wish.display_name)}
          />
        )}
      </div>

      {/* Attached Voice Note */}
      {voiceNote && (
        <div className="mt-3 pt-3 border-t border-black/5 dark:border-white/5">
          <WishAudioPlayer
            audioItem={voiceNote}
            wishAuthor={wish.display_name}
            isPlaying={isVoicePlaying}
            onPlayToggle={(playing) => onToggleAudio(playing ? voiceNote.id : null)}
            themeConfig={themeConfig}
          />
        </div>
      )}
    </article>
  );
}

// ---------------------------------------------------------------------------
// Main Public Wishes Wall Container Component
// ---------------------------------------------------------------------------
export default function WishesWall({
  slug,
  recipientName = "Loved One",
  themeConfig = null,
  allowWishes = true,
  onOpenComposer = () => {},
  refreshTrigger = 0,
}) {
  const [wishes, setWishes] = useState([]);
  const [totalCount, setTotalCount] = useState(0);
  const [isLoading, setIsLoading] = useState(true);
  const [errorMessage, setErrorMessage] = useState("");
  const [activePlayingAudioId, setActivePlayingAudioId] = useState(null);
  const [activeLightbox, setActiveLightbox] = useState(null);
  const [copiedWishLink, setCopiedWishLink] = useState(false);

  const handleCopyWishLink = async () => {
    const url =
      typeof window !== "undefined"
        ? `${window.location.origin}/birthday/${slug}#wishes`
        : `/birthday/${slug}#wishes`;
    try {
      if (typeof navigator !== "undefined" && navigator.clipboard?.writeText) {
        await navigator.clipboard.writeText(url);
      } else if (typeof document !== "undefined") {
        const input = document.createElement("textarea");
        input.value = url;
        input.setAttribute("readonly", "");
        input.style.position = "absolute";
        input.style.left = "-9999px";
        document.body.appendChild(input);
        input.select();
        document.execCommand("copy");
        document.body.removeChild(input);
      }
      setCopiedWishLink(true);
      setTimeout(() => setCopiedWishLink(false), 2500);
    } catch {
      // Safe no-op if clipboard is blocked
    }
  };

  const isDark = themeConfig?.id === "midnight-starlight";

  const [retryCount, setRetryCount] = useState(0);

  // Fetch published wishes from the backend
  useEffect(() => {
    let isMounted = true;
    if (!slug) return;

    const loadWishes = async () => {
      setIsLoading(true);
      setErrorMessage("");
      try {
        const data = await universeApi.getPublishedWishes(slug, 100);
        if (isMounted) {
          setWishes(data.items || []);
          setTotalCount(data.total_count || (data.items || []).length);
        }
      } catch (err) {
        if (isMounted) {
          console.warn("Could not load community wishes:", err);
          setErrorMessage("Unable to connect with the celestial wishes wall.");
        }
      } finally {
        if (isMounted) {
          setIsLoading(false);
        }
      }
    };

    loadWishes();

    return () => {
      isMounted = false;
    };
  }, [slug, refreshTrigger, retryCount]);

  const handleRetry = () => {
    setRetryCount((c) => c + 1);
  };

  const publishedIds = useMemo(() => wishes.map((w) => String(w.id)), [wishes]);

  // Audio coordinator: Ensure only one audio player plays at a time
  const handleToggleAudio = (audioId) => {
    setActivePlayingAudioId(audioId);
  };

  // Lightbox handlers
  const handleOpenLightbox = (photos, index, wishAuthor) => {
    setActiveLightbox({ photos, index, wishAuthor });
  };

  const handleNextPhoto = () => {
    if (!activeLightbox) return;
    const { photos, index } = activeLightbox;
    setActiveLightbox((prev) => ({
      ...prev,
      index: (index + 1) % photos.length,
    }));
  };

  const handlePrevPhoto = () => {
    if (!activeLightbox) return;
    const { photos, index } = activeLightbox;
    setActiveLightbox((prev) => ({
      ...prev,
      index: (index - 1 + photos.length) % photos.length,
    }));
  };

  return (
    <section
      id="community-wishes-wall"
      aria-label="Community Birthday Wishes Wall"
      className="relative z-10 w-full py-12 sm:py-16 px-4 sm:px-6 lg:px-8 max-w-7xl mx-auto"
    >
      <span id="wishes" className="block scroll-mt-8" aria-hidden="true" />
      {/* Wall Header & Actions */}
      <div className="max-w-3xl mx-auto text-center space-y-4 mb-10 sm:mb-12">
        <div className="inline-flex items-center gap-2 px-4 py-1.5 rounded-full bg-white/70 backdrop-blur-md border border-white/80 shadow-sm text-xs font-medium text-pink-700">
          <Sparkles className="w-3.5 h-3.5 text-pink-500" />
          <span>
            {totalCount > 0
              ? `${totalCount} ${totalCount === 1 ? "Wish" : "Wishes"} Illuminated`
              : "Community Birthday Wishes"}
          </span>
        </div>

        <h3 className="text-2xl sm:text-3xl lg:text-4xl font-serif font-light tracking-tight">
          Community Wishes for {recipientName}
        </h3>

        <p
          className={`text-xs sm:text-sm font-light max-w-lg mx-auto leading-relaxed ${
            isDark ? "text-purple-200/80" : themeConfig?.textMuted || "text-gray-600"
          }`}
        >
          Heartfelt notes, photographs, and spoken memories contributed by friends and family to brighten their day.
        </p>

        {/* Call to action button to submit a wish */}
        {allowWishes ? (
          <div className="pt-2 space-y-2.5">
            <div className="flex flex-col sm:flex-row items-center justify-center gap-2.5">
              <motion.button
                type="button"
                onClick={onOpenComposer}
                whileHover={{ scale: 1.04, y: -2 }}
                whileTap={{ scale: 0.97 }}
                className={`inline-flex items-center gap-2.5 px-7 py-3 rounded-full text-sm font-semibold shadow-lg shadow-pink-500/20 ${
                  themeConfig?.primaryButton || "bg-gradient-to-r from-pink-500 to-purple-500 text-white"
                } transition-all cursor-pointer`}
              >
                <Sparkles className="w-4 h-4 text-pink-200" />
                <span>Leave a Birthday Wish</span>
                <Heart className="w-3.5 h-3.5 text-white/90" />
              </motion.button>

              <button
                type="button"
                onClick={handleCopyWishLink}
                aria-label="Copy shareable link to invite birthday wishes"
                className={`inline-flex items-center gap-2 px-5 py-3 rounded-full text-xs sm:text-sm font-medium border backdrop-blur-md shadow-sm transition-all cursor-pointer focus:outline-none focus:ring-2 focus:ring-pink-400 ${
                  isDark
                    ? "bg-white/10 border-purple-400/35 text-purple-100 hover:bg-white/20"
                    : "bg-white/80 border-pink-200/80 text-pink-800 hover:bg-white"
                }`}
              >
                {copiedWishLink ? (
                  <>
                    <Check className="w-4 h-4 text-emerald-500" />
                    <span>Wish Link Copied!</span>
                  </>
                ) : (
                  <>
                    <Link2 className="w-4 h-4" />
                    <span>Invite Wishes</span>
                  </>
                )}
              </button>
            </div>
            <p
              className={`text-[11px] font-medium ${
                isDark ? "text-purple-200/70" : "text-pink-700/75"
              }`}
            >
              No login needed — share the link so friends can wish with their name or anonymously.
            </p>
          </div>
        ) : (
          <div className="pt-2">
            <span className="inline-flex items-center gap-1.5 px-4 py-1.5 rounded-full bg-gray-100/80 border border-gray-200 text-xs font-medium text-gray-500">
              Wish submissions are currently paused for this universe
            </span>
          </div>
        )}
      </div>

      {/* Contributor Self-Management: Edit or Withdraw their own pending wishes from this browser */}
      <MyPendingWishesPanel
        slug={slug}
        refreshTrigger={refreshTrigger}
        publishedIds={publishedIds}
        isDark={isDark}
      />

      {/* State 1: Loading Skeleton */}
      {isLoading && (
        <div className="columns-1 sm:columns-2 lg:columns-3 gap-6 max-w-6xl mx-auto">
          {[1, 2, 3, 4, 5, 6].map((idx) => (
            <div
              key={idx}
              className={`break-inside-avoid mb-6 rounded-2xl p-5 border animate-pulse ${
                isDark ? "bg-[#1f1733]/50 border-purple-800/30" : "bg-white/70 border-pink-100"
              }`}
            >
              <div className="flex items-center gap-3 mb-4">
                <div className="w-9 h-9 rounded-full bg-gray-200 dark:bg-purple-900/40" />
                <div className="space-y-1.5 flex-1">
                  <div className="h-3.5 bg-gray-200 dark:bg-purple-900/40 rounded w-28" />
                  <div className="h-2.5 bg-gray-200 dark:bg-purple-900/30 rounded w-16" />
                </div>
              </div>
              <div className="space-y-2 mb-3">
                <div className="h-3 bg-gray-200 dark:bg-purple-900/30 rounded w-full" />
                <div className="h-3 bg-gray-200 dark:bg-purple-900/30 rounded w-5/6" />
                <div className="h-3 bg-gray-200 dark:bg-purple-900/30 rounded w-2/3" />
              </div>
              {idx % 2 === 0 && (
                <div className="h-36 rounded-xl bg-gray-200 dark:bg-purple-900/40 mt-3" />
              )}
            </div>
          ))}
        </div>
      )}

      {/* State 2: Error with Retry */}
      {!isLoading && errorMessage && (
        <div className="max-w-md mx-auto text-center p-6 rounded-2xl bg-white/70 dark:bg-purple-950/40 border border-red-200 dark:border-red-800/40 shadow-sm space-y-3">
          <AlertCircle className="w-8 h-8 text-rose-500 mx-auto" />
          <h4 className="text-sm font-semibold text-gray-800 dark:text-purple-100">
            {errorMessage}
          </h4>
          <p className="text-xs text-gray-500 dark:text-purple-300/70">
            We couldn’t reach the stars right now. Please try again in a moment.
          </p>
          <button
            type="button"
            onClick={handleRetry}
            className="inline-flex items-center gap-1.5 px-4 py-2 rounded-full text-xs font-semibold bg-gray-100 hover:bg-gray-200 text-gray-700 dark:bg-purple-900/60 dark:text-purple-200 transition-colors cursor-pointer"
          >
            <RefreshCw className="w-3.5 h-3.5" />
            <span>Try Again</span>
          </button>
        </div>
      )}

      {/* State 3: Empty Wall State */}
      {!isLoading && !errorMessage && wishes.length === 0 && (
        <div className="max-w-lg mx-auto text-center p-8 sm:p-12 rounded-3xl bg-white/60 dark:bg-purple-950/30 border border-pink-100 dark:border-purple-800/30 backdrop-blur-sm space-y-4">
          <div className="w-14 h-14 rounded-full bg-pink-100/70 dark:bg-purple-900/50 flex items-center justify-center mx-auto text-pink-500 dark:text-purple-300">
            <MessageSquareHeart className="w-7 h-7" />
          </div>

          <div className="space-y-1.5">
            <h4 className="text-lg font-serif font-light text-gray-800 dark:text-purple-100">
              The stars are quiet for now
            </h4>
            <p className="text-xs sm:text-sm text-gray-500 dark:text-purple-300/70 max-w-sm mx-auto leading-relaxed">
              No approved wishes have been shared yet. Be the first star in {recipientName}’s constellation of well-wishers!
            </p>
          </div>

          {allowWishes && (
            <div className="pt-2">
              <button
                type="button"
                onClick={onOpenComposer}
                className={`inline-flex items-center gap-2 px-6 py-2.5 rounded-full text-xs font-semibold shadow-md ${
                  themeConfig?.primaryButton || "bg-gradient-to-r from-pink-500 to-purple-500 text-white"
                } transition-all cursor-pointer hover:scale-105`}
              >
                <Sparkles className="w-3.5 h-3.5" />
                <span>Send the First Wish</span>
              </button>
            </div>
          )}
        </div>
      )}

      {/* State 4: Responsive Masonry Waterfall Grid */}
      {!isLoading && !errorMessage && wishes.length > 0 && (
        <div className="columns-1 sm:columns-2 lg:columns-3 gap-6 max-w-6xl mx-auto">
          {wishes.map((wish) => (
            <WishCard
              key={wish.id}
              wish={wish}
              themeConfig={themeConfig}
              activePlayingAudioId={activePlayingAudioId}
              onToggleAudio={handleToggleAudio}
              onOpenLightbox={handleOpenLightbox}
            />
          ))}
        </div>
      )}

      {/* Fullscreen Photo Lightbox */}
      <WishLightbox
        active={activeLightbox}
        onClose={() => setActiveLightbox(null)}
        onNext={handleNextPhoto}
        onPrev={handlePrevPhoto}
      />
    </section>
  );
}
