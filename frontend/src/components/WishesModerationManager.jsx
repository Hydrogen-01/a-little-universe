import { useState, useEffect, useRef, useMemo, useCallback } from "react";
import { motion, AnimatePresence } from "framer-motion";
import {
  Check,
  X,
  Eye,
  EyeOff,
  Trash2,
  AlertCircle,
  AlertTriangle,
  Loader2,
  Sparkles,
  Heart,
  Search,
  RefreshCw,
  Play,
  Pause,
  Image as ImageIcon,
  Music,
  MessageSquareHeart,
  ChevronLeft,
  ChevronRight,
  RotateCcw,
  Calendar,
  Link2,
} from "lucide-react";
import universeApi from "../api/universeApi";
import { getOptimizedCloudinaryUrl } from "../config/mediaConfig";
import { formatWishDate, formatAudioDuration } from "../utils/wishFormatting";

// ---------------------------------------------------------------------------
// Moderation Audio Player with Single-Audio Coordination
// ---------------------------------------------------------------------------
function ModerationAudioPlayer({ audioItem, authorName, isPlaying, onTogglePlay }) {
  const audioRef = useRef(null);
  const [currentTime, setCurrentTime] = useState(0);
  const [duration, setDuration] = useState(audioItem.duration_seconds || 0);
  const [hasError, setHasError] = useState(false);
  const [isLoading, setIsLoading] = useState(false);

  // Pause if coordinator switches active audio to another wish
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
    onTogglePlay(false);
  };

  const handleError = () => {
    setHasError(true);
    setIsLoading(false);
    onTogglePlay(false);
  };

  const handlePlayPause = () => {
    if (hasError) return;

    if (isPlaying) {
      if (audioRef.current) audioRef.current.pause();
      onTogglePlay(false);
    } else {
      setIsLoading(true);
      if (audioRef.current) {
        audioRef.current
          .play()
          .then(() => {
            setIsLoading(false);
            onTogglePlay(true);
          })
          .catch((err) => {
            console.warn("Moderation audio playback failed:", err);
            setIsLoading(false);
            setHasError(true);
            onTogglePlay(false);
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
  const durationLabel = formatAudioDuration(duration) || (audioItem.duration_seconds ? `${audioItem.duration_seconds}s` : "Voice Note");
  const currentLabel = formatAudioDuration(currentTime) || "0:00";

  if (hasError) {
    return (
      <div className="flex items-center gap-2 px-3 py-2 rounded-xl bg-gray-100 text-gray-500 text-xs border border-gray-200">
        <AlertCircle className="w-3.5 h-3.5 shrink-0 text-gray-400" />
        <span>Voice note unavailable for preview</span>
      </div>
    );
  }

  return (
    <div className="w-full rounded-2xl p-3 bg-pink-50/70 border border-pink-100/90 shadow-xs space-y-2">
      <audio
        ref={audioRef}
        src={audioItem.url}
        preload="metadata"
        onTimeUpdate={handleTimeUpdate}
        onLoadedMetadata={handleLoadedMetadata}
        onEnded={handleEnded}
        onError={handleError}
      />
      <div className="flex items-center justify-between gap-3">
        <div className="flex items-center gap-2 min-w-0">
          <button
            type="button"
            onClick={handlePlayPause}
            disabled={isLoading}
            aria-label={isPlaying ? `Pause voice note from ${authorName}` : `Play voice note from ${authorName}`}
            className="w-8 h-8 rounded-full flex items-center justify-center shrink-0 bg-pink-600 hover:bg-pink-700 text-white shadow-xs transition-transform active:scale-95 cursor-pointer"
          >
            {isLoading ? (
              <Loader2 className="w-4 h-4 animate-spin" />
            ) : isPlaying ? (
              <Pause className="w-4 h-4 fill-current" />
            ) : (
              <Play className="w-4 h-4 fill-current ml-0.5" />
            )}
          </button>
          <div className="min-w-0">
            <p className="text-xs font-semibold text-gray-800 truncate flex items-center gap-1.5">
              <Music className="w-3 h-3 text-pink-600 shrink-0" />
              <span>Voice Note</span>
            </p>
            <p className="text-[10px] text-gray-500 tabular-nums">
              {currentLabel} / {durationLabel}
            </p>
          </div>
        </div>
      </div>

      {/* Progress Bar Scrubber */}
      <div className="relative flex items-center group cursor-pointer pt-0.5">
        <div className="w-full h-1.5 rounded-full bg-pink-200/60 overflow-hidden">
          <div
            className="h-full bg-pink-600 rounded-full transition-all duration-100"
            style={{ width: `${progressPercent}%` }}
          />
        </div>
        <input
          type="range"
          min="0"
          max={duration || 1}
          step="0.1"
          value={currentTime}
          onChange={handleSeek}
          aria-label="Seek voice note position"
          className="absolute inset-0 w-full h-full opacity-0 cursor-pointer"
        />
      </div>
    </div>
  );
}

// ---------------------------------------------------------------------------
// Main Creator Moderation Manager Component
// ---------------------------------------------------------------------------
export default function WishesModerationManager({
  slug,
  editToken,
  recipientName = "Your Loved One",
  onStatsUpdate,
}) {
  const [wishes, setWishes] = useState([]);
  const [stats, setStats] = useState({
    total_wishes: 0,
    pending_approval: 0,
    published: 0,
    rejected: 0,
    hidden: 0,
  });
  const [allowWishes, setAllowWishes] = useState(true);
  const [wishAutoPublish, setWishAutoPublish] = useState(false);
  const [isTogglingAutoPublish, setIsTogglingAutoPublish] = useState(false);
  const [isLoading, setIsLoading] = useState(true);
  const [isRefreshing, setIsRefreshing] = useState(false);
  const [apiError, setApiError] = useState(null);
  const [successToast, setSuccessToast] = useState(null);

  // Filters & Search
  const [activeTab, setActiveTab] = useState("pending"); // "pending" | "published" | "rejected" | "hidden" | "all"
  const [searchQuery, setSearchQuery] = useState("");
  const [mediaFilter, setMediaFilter] = useState("all"); // "all" | "photos" | "audio"

  // Action states
  const [actionLoadingId, setActionLoadingId] = useState(null);
  const [isTogglingSubmissions, setIsTogglingSubmissions] = useState(false);
  const [deleteCandidate, setDeleteCandidate] = useState(null);
  const [isDeleting, setIsDeleting] = useState(false);

  // Single-Audio Playback Coordinator
  const [activeAudioWishId, setActiveAudioWishId] = useState(null);

  // Photo Lightbox modal
  const [lightboxState, setLightboxState] = useState(null); // { photos: [], currentIndex: 0, author: "" }

  const toastTimerRef = useRef(null);
  const [copiedWishLink, setCopiedWishLink] = useState(false);

  const showToast = useCallback((message) => {
    if (toastTimerRef.current) clearTimeout(toastTimerRef.current);
    setSuccessToast(message);
    toastTimerRef.current = setTimeout(() => {
      setSuccessToast(null);
    }, 4000);
  }, []);

  const handleCopyWishLink = useCallback(async () => {
    const wishUrl =
      typeof window !== "undefined"
        ? `${window.location.origin}/birthday/${slug}#wishes`
        : `/birthday/${slug}#wishes`;
    try {
      if (typeof navigator !== "undefined" && navigator.clipboard?.writeText) {
        await navigator.clipboard.writeText(wishUrl);
      } else if (typeof document !== "undefined") {
        const input = document.createElement("textarea");
        input.value = wishUrl;
        input.setAttribute("readonly", "");
        input.style.position = "absolute";
        input.style.left = "-9999px";
        document.body.appendChild(input);
        input.select();
        document.execCommand("copy");
        document.body.removeChild(input);
      }
      setCopiedWishLink(true);
      showToast("Wish wall link copied — anyone with it can wish without login (named or anonymous)!");
      setTimeout(() => setCopiedWishLink(false), 2500);
    } catch {
      setApiError("Could not copy link automatically. Share /birthday/" + slug + "#wishes");
    }
  }, [slug, showToast]);

  // Initial load
  useEffect(() => {
    let isCancelled = false;

    async function initialLoad() {
      if (!slug || !editToken) {
        setIsLoading(false);
        return;
      }
      try {
        const response = await universeApi.getCreatorWishes(
          slug,
          { status: "all", limit: 200 },
          editToken
        );
        if (isCancelled) return;

        const items = response.items || [];
        setWishes(items);
        setAllowWishes(response.allow_wishes ?? true);
        setWishAutoPublish(Boolean(response.wish_auto_publish));

        const newStats = {
          total_wishes: response.total_count ?? items.length,
          pending_approval:
            response.pending_count ??
            items.filter((w) => w.publication_status === "pending_approval").length,
          published:
            response.published_count ??
            items.filter((w) => w.publication_status === "published").length,
          rejected:
            response.rejected_count ??
            items.filter((w) => w.publication_status === "rejected").length,
          hidden:
            response.hidden_count ??
            items.filter((w) => w.publication_status === "hidden").length,
        };

        setStats(newStats);
        if (onStatsUpdate) {
          onStatsUpdate({
            ...newStats,
            allow_wishes: response.allow_wishes ?? true,
          });
        }
      } catch (err) {
        if (!isCancelled) {
          setApiError(err.message || "Failed to load community wishes.");
        }
      } finally {
        if (!isCancelled) {
          setIsLoading(false);
        }
      }
    }

    initialLoad();

    return () => {
      isCancelled = true;
      if (toastTimerRef.current) clearTimeout(toastTimerRef.current);
    };
  }, [slug, editToken, onStatsUpdate]);

  // Refresh handler
  const handleRefresh = async () => {
    if (!slug || !editToken || isRefreshing) return;
    setIsRefreshing(true);
    setApiError(null);

    try {
      const response = await universeApi.getCreatorWishes(
        slug,
        { status: "all", limit: 200 },
        editToken
      );

      const items = response.items || [];
      setWishes(items);
      setAllowWishes(response.allow_wishes ?? true);
      setWishAutoPublish(Boolean(response.wish_auto_publish));

      const newStats = {
        total_wishes: response.total_count ?? items.length,
        pending_approval:
          response.pending_count ??
          items.filter((w) => w.publication_status === "pending_approval").length,
        published:
          response.published_count ??
          items.filter((w) => w.publication_status === "published").length,
        rejected:
          response.rejected_count ??
          items.filter((w) => w.publication_status === "rejected").length,
        hidden:
          response.hidden_count ??
          items.filter((w) => w.publication_status === "hidden").length,
      };

      setStats(newStats);
      if (onStatsUpdate) {
        onStatsUpdate({
          ...newStats,
          allow_wishes: response.allow_wishes ?? true,
        });
      }
    } catch (err) {
      setApiError(err.message || "Failed to refresh community wishes.");
    } finally {
      setIsRefreshing(false);
    }
  };

  // Toggle Instant Auto-Publish Mode
  const handleToggleAutoPublish = async () => {
    if (isTogglingAutoPublish) return;
    const nextState = !wishAutoPublish;
    setIsTogglingAutoPublish(true);
    setWishAutoPublish(nextState); // Optimistic

    try {
      await universeApi.toggleWishAutoPublish(slug, nextState, editToken);
      showToast(
        nextState
          ? "Auto-publish enabled — new wishes will appear on the public wall immediately!"
          : "Moderation mode restored — new wishes will wait for your approval."
      );
    } catch (err) {
      setWishAutoPublish(!nextState); // Rollback
      setApiError(err.message || "Failed to update auto-publish mode.");
    } finally {
      setIsTogglingAutoPublish(false);
    }
  };

  // Toggle Submissions Acceptance
  const handleToggleSubmissions = async () => {
    if (isTogglingSubmissions) return;
    const nextState = !allowWishes;
    setIsTogglingSubmissions(true);
    setAllowWishes(nextState); // Optimistic

    try {
      await universeApi.toggleWishSubmissions(slug, nextState, editToken);
      showToast(
        nextState
          ? "Wish submissions are now open for this universe."
          : "Wish submissions are paused. Visitors can read approved wishes but cannot submit new ones."
      );
    } catch (err) {
      setAllowWishes(!nextState); // Rollback
      setApiError(err.message || "Failed to toggle wish submissions.");
    } finally {
      setIsTogglingSubmissions(false);
    }
  };

  // Update Status (Approve, Reject, Hide, Restore)
  const handleUpdateStatus = async (wishId, targetStatus) => {
    if (actionLoadingId) return;
    setActionLoadingId(wishId);
    setApiError(null);

    const prevWishes = [...wishes];
    const prevStats = { ...stats };

    // Optimistically update wish in list
    const updatedWishes = wishes.map((w) => {
      if (w.id === wishId) {
        return {
          ...w,
          publication_status: targetStatus,
          published_at: targetStatus === "published" ? new Date().toISOString() : w.published_at,
        };
      }
      return w;
    });

    setWishes(updatedWishes);

    // Recalculate stats
    const recalculatedStats = {
      total_wishes: updatedWishes.length,
      pending_approval: updatedWishes.filter((w) => w.publication_status === "pending_approval").length,
      published: updatedWishes.filter((w) => w.publication_status === "published").length,
      rejected: updatedWishes.filter((w) => w.publication_status === "rejected").length,
      hidden: updatedWishes.filter((w) => w.publication_status === "hidden").length,
    };
    setStats(recalculatedStats);
    if (onStatsUpdate) onStatsUpdate({ ...recalculatedStats, allow_wishes: allowWishes });

    try {
      await universeApi.updateWishStatus(slug, wishId, targetStatus, editToken);

      const statusLabels = {
        published: "Wish approved! It is now shining on the public wall.",
        rejected: "Wish rejected. It will not appear on the public wall.",
        hidden: "Wish hidden from the public wall.",
        pending_approval: "Wish moved back to pending review.",
      };
      showToast(statusLabels[targetStatus] || "Wish updated successfully.");
    } catch (err) {
      // Rollback on error
      setWishes(prevWishes);
      setStats(prevStats);
      if (onStatsUpdate) onStatsUpdate({ ...prevStats, allow_wishes: allowWishes });
      setApiError(err.message || "Failed to update wish status.");
    } finally {
      setActionLoadingId(null);
    }
  };

  // Permanently Delete Wish
  const handleConfirmDelete = async () => {
    if (!deleteCandidate || isDeleting) return;
    setIsDeleting(true);
    setApiError(null);

    const targetWish = deleteCandidate;
    const targetId = targetWish.id;

    try {
      await universeApi.deleteCreatorWish(slug, targetId, editToken);

      const remaining = wishes.filter((w) => w.id !== targetId);
      setWishes(remaining);

      const recalculatedStats = {
        total_wishes: remaining.length,
        pending_approval: remaining.filter((w) => w.publication_status === "pending_approval").length,
        published: remaining.filter((w) => w.publication_status === "published").length,
        rejected: remaining.filter((w) => w.publication_status === "rejected").length,
        hidden: remaining.filter((w) => w.publication_status === "hidden").length,
      };
      setStats(recalculatedStats);
      if (onStatsUpdate) onStatsUpdate({ ...recalculatedStats, allow_wishes: allowWishes });

      showToast("Wish and attached media permanently deleted.");
      setDeleteCandidate(null);
    } catch (err) {
      setApiError(err.message || "Failed to delete wish.");
    } finally {
      setIsDeleting(false);
    }
  };

  // Coordinated Lightbox Keyboard Controls
  useEffect(() => {
    if (!lightboxState) return;

    const handleKeyDown = (e) => {
      if (e.key === "Escape") {
        setLightboxState(null);
      } else if (e.key === "ArrowLeft") {
        setLightboxState((prev) => {
          if (!prev) return null;
          const nextIndex = (prev.currentIndex - 1 + prev.photos.length) % prev.photos.length;
          return { ...prev, currentIndex: nextIndex };
        });
      } else if (e.key === "ArrowRight") {
        setLightboxState((prev) => {
          if (!prev) return null;
          const nextIndex = (prev.currentIndex + 1) % prev.photos.length;
          return { ...prev, currentIndex: nextIndex };
        });
      }
    };

    window.addEventListener("keydown", handleKeyDown);
    return () => window.removeEventListener("keydown", handleKeyDown);
  }, [lightboxState]);

  // Filtered & Searched Wishes
  const filteredWishes = useMemo(() => {
    return wishes.filter((wish) => {
      // 1. Status Filter
      if (activeTab === "pending" && wish.publication_status !== "pending_approval") return false;
      if (activeTab === "published" && wish.publication_status !== "published") return false;
      if (activeTab === "rejected" && wish.publication_status !== "rejected") return false;
      if (activeTab === "hidden" && wish.publication_status !== "hidden") return false;

      // 2. Media Filter
      if (mediaFilter === "photos") {
        const hasPhotos = wish.media?.some((m) => m.media_type === "photo");
        if (!hasPhotos) return false;
      } else if (mediaFilter === "audio") {
        const hasAudio = wish.media?.some((m) => m.media_type === "audio");
        if (!hasAudio) return false;
      }

      // 3. Search Query Filter
      if (searchQuery.trim()) {
        const q = searchQuery.toLowerCase().trim();
        const authorMatch = (wish.display_name || "").toLowerCase().includes(q);
        const messageMatch = (wish.message || "").toLowerCase().includes(q);
        if (!authorMatch && !messageMatch) return false;
      }

      return true;
    });
  }, [wishes, activeTab, mediaFilter, searchQuery]);

  return (
    <div className="space-y-6">
      {/* Toast Feedback Notification */}
      <AnimatePresence>
        {successToast && (
          <motion.div
            initial={{ opacity: 0, y: -10 }}
            animate={{ opacity: 1, y: 0 }}
            exit={{ opacity: 0, y: -10 }}
            className="p-3.5 rounded-2xl bg-emerald-50 border border-emerald-200 text-emerald-800 text-xs sm:text-sm flex items-center justify-between gap-3 shadow-sm"
          >
            <div className="flex items-center gap-2">
              <Check className="w-4 h-4 text-emerald-600 shrink-0" />
              <span>{successToast}</span>
            </div>
            <button
              type="button"
              onClick={() => setSuccessToast(null)}
              className="text-emerald-600 hover:text-emerald-800 cursor-pointer"
            >
              <X className="w-4 h-4" />
            </button>
          </motion.div>
        )}
      </AnimatePresence>

      {/* Error Banner */}
      {apiError && (
        <div className="p-4 rounded-2xl bg-rose-50 border border-rose-200 text-rose-800 text-xs sm:text-sm flex items-start gap-3">
          <AlertCircle className="w-5 h-5 shrink-0 text-rose-600 mt-0.5" />
          <div className="flex-1">
            <p className="font-semibold">Notice</p>
            <p>{apiError}</p>
          </div>
          <button
            type="button"
            onClick={() => setApiError(null)}
            className="text-rose-600 hover:text-rose-800 cursor-pointer"
          >
            <X className="w-4 h-4" />
          </button>
        </div>
      )}

      {/* Header and Controls */}
      <div className="glass-panel rounded-3xl p-6 sm:p-8 border border-white shadow-xl space-y-6">
        <div className="flex flex-col md:flex-row md:items-center justify-between gap-4">
          <div className="space-y-1">
            <div className="inline-flex items-center gap-1.5 text-xs font-semibold uppercase tracking-wider text-pink-600">
              <MessageSquareHeart className="w-3.5 h-3.5" />
              <span>Community Wishes Moderation</span>
            </div>
            <h2 className="text-2xl sm:text-3xl font-serif text-gray-900 font-bold">
              Birthday Wishes for {recipientName}
            </h2>
            <p className="text-xs sm:text-sm text-gray-600 font-light max-w-2xl">
              Every message is a little star. Review wishes shared by friends and family before they join this universe. Only approved wishes will appear on the public wall.
            </p>
          </div>

          {/* Quick Submissions Toggle, Share Wish Link & Refresh */}
          <div className="flex flex-wrap items-center gap-2.5 self-start md:self-auto shrink-0">
            {/* Copy Direct Wish Wall Link */}
            <button
              type="button"
              onClick={handleCopyWishLink}
              aria-label="Copy shareable wish wall link"
              title="Copy link so anyone can wish without login (named or anonymous)"
              className="inline-flex items-center gap-1.5 px-3.5 py-2.5 rounded-2xl bg-gradient-to-r from-pink-500 to-rose-500 hover:from-pink-600 hover:to-rose-600 text-white text-xs font-semibold shadow-sm transition-all cursor-pointer focus:outline-none focus:ring-2 focus:ring-pink-400"
            >
              {copiedWishLink ? (
                <>
                  <Check className="w-3.5 h-3.5" />
                  <span>Copied!</span>
                </>
              ) : (
                <>
                  <Link2 className="w-3.5 h-3.5" />
                  <span>Copy Wish Link</span>
                </>
              )}
            </button>

            {/* Toggle Switch */}
            <div className="flex items-center gap-2 bg-white/90 border border-pink-100 rounded-2xl px-3.5 py-2 shadow-xs">
              <div className="text-right">
                <p className="text-[11px] font-semibold text-gray-800">
                  {allowWishes ? "Accepting Wishes" : "Submissions Paused"}
                </p>
                <p className="text-[9px] text-gray-500">
                  {allowWishes ? "Visitors can post" : "Read-only wall"}
                </p>
              </div>
              <button
                type="button"
                role="switch"
                aria-checked={allowWishes}
                disabled={isTogglingSubmissions}
                onClick={handleToggleSubmissions}
                className={`relative inline-flex h-6 w-11 shrink-0 cursor-pointer rounded-full border-2 border-transparent transition-colors duration-200 ease-in-out focus:outline-hidden ${
                  allowWishes ? "bg-emerald-500" : "bg-gray-300"
                }`}
              >
                <span
                  className={`pointer-events-none inline-block h-5 w-5 transform rounded-full bg-white shadow-md ring-0 transition duration-200 ease-in-out ${
                    allowWishes ? "translate-x-5" : "translate-x-0"
                  }`}
                />
              </button>
            </div>

            {/* Auto-Publish Toggle Switch */}
            <div className="flex items-center gap-2 bg-white/90 border border-purple-100 rounded-2xl px-3.5 py-2 shadow-xs">
              <div className="text-right">
                <p className="text-[11px] font-semibold text-gray-800">
                  {wishAutoPublish ? "Auto-Publish On" : "Review First"}
                </p>
                <p className="text-[9px] text-gray-500">
                  {wishAutoPublish ? "Live instantly" : "Hold for approval"}
                </p>
              </div>
              <button
                type="button"
                role="switch"
                aria-checked={wishAutoPublish}
                aria-label="Toggle automatic publishing of new birthday wishes"
                disabled={isTogglingAutoPublish}
                onClick={handleToggleAutoPublish}
                className={`relative inline-flex h-6 w-11 shrink-0 cursor-pointer rounded-full border-2 border-transparent transition-colors duration-200 ease-in-out focus:outline-hidden ${
                  wishAutoPublish ? "bg-purple-600" : "bg-gray-300"
                }`}
              >
                <span
                  className={`pointer-events-none inline-block h-5 w-5 transform rounded-full bg-white shadow-md ring-0 transition duration-200 ease-in-out ${
                    wishAutoPublish ? "translate-x-5" : "translate-x-0"
                  }`}
                />
              </button>
            </div>

            {/* Refresh Button */}
            <button
              type="button"
              onClick={handleRefresh}
              disabled={isRefreshing}
              aria-label="Refresh wishes list"
              title="Refresh moderation list"
              className="p-2.5 rounded-2xl bg-white/90 border border-pink-100 hover:bg-pink-50 text-gray-600 hover:text-pink-600 transition-colors shadow-xs cursor-pointer"
            >
              <RefreshCw className={`w-4 h-4 ${isRefreshing ? "animate-spin text-pink-600" : ""}`} />
            </button>
          </div>
        </div>

        {/* Metric Stat Pills */}
        <div className="grid grid-cols-2 sm:grid-cols-5 gap-2.5 pt-2">
          {/* Pending Card */}
          <button
            type="button"
            onClick={() => setActiveTab("pending")}
            className={`p-3.5 rounded-2xl border text-left transition-all cursor-pointer ${
              activeTab === "pending"
                ? "bg-amber-500/10 border-amber-300 ring-2 ring-amber-400/30"
                : "bg-white/80 border-gray-200 hover:border-amber-200"
            }`}
          >
            <div className="flex items-center justify-between text-amber-600 mb-1">
              <span className="text-[11px] font-semibold uppercase tracking-wider">Pending</span>
              {stats.pending_approval > 0 && (
                <span className="w-2 h-2 rounded-full bg-amber-500 animate-pulse" />
              )}
            </div>
            <p className="text-xl sm:text-2xl font-bold text-gray-900 tabular-nums">
              {stats.pending_approval}
            </p>
            <p className="text-[10px] text-gray-500">Requires review</p>
          </button>

          {/* Published Card */}
          <button
            type="button"
            onClick={() => setActiveTab("published")}
            className={`p-3.5 rounded-2xl border text-left transition-all cursor-pointer ${
              activeTab === "published"
                ? "bg-emerald-500/10 border-emerald-300 ring-2 ring-emerald-400/30"
                : "bg-white/80 border-gray-200 hover:border-emerald-200"
            }`}
          >
            <div className="flex items-center justify-between text-emerald-600 mb-1">
              <span className="text-[11px] font-semibold uppercase tracking-wider">Published</span>
              <Check className="w-3.5 h-3.5" />
            </div>
            <p className="text-xl sm:text-2xl font-bold text-gray-900 tabular-nums">
              {stats.published}
            </p>
            <p className="text-[10px] text-gray-500">Visible on wall</p>
          </button>

          {/* Rejected Card */}
          <button
            type="button"
            onClick={() => setActiveTab("rejected")}
            className={`p-3.5 rounded-2xl border text-left transition-all cursor-pointer ${
              activeTab === "rejected"
                ? "bg-rose-500/10 border-rose-300 ring-2 ring-rose-400/30"
                : "bg-white/80 border-gray-200 hover:border-rose-200"
            }`}
          >
            <div className="flex items-center justify-between text-rose-600 mb-1">
              <span className="text-[11px] font-semibold uppercase tracking-wider">Rejected</span>
              <X className="w-3.5 h-3.5" />
            </div>
            <p className="text-xl sm:text-2xl font-bold text-gray-900 tabular-nums">
              {stats.rejected}
            </p>
            <p className="text-[10px] text-gray-500">Declined wishes</p>
          </button>

          {/* Hidden Card */}
          <button
            type="button"
            onClick={() => setActiveTab("hidden")}
            className={`p-3.5 rounded-2xl border text-left transition-all cursor-pointer ${
              activeTab === "hidden"
                ? "bg-slate-500/10 border-slate-300 ring-2 ring-slate-400/30"
                : "bg-white/80 border-gray-200 hover:border-slate-200"
            }`}
          >
            <div className="flex items-center justify-between text-slate-600 mb-1">
              <span className="text-[11px] font-semibold uppercase tracking-wider">Hidden</span>
              <EyeOff className="w-3.5 h-3.5" />
            </div>
            <p className="text-xl sm:text-2xl font-bold text-gray-900 tabular-nums">
              {stats.hidden}
            </p>
            <p className="text-[10px] text-gray-500">Archived from wall</p>
          </button>

          {/* Total Wishes Card */}
          <button
            type="button"
            onClick={() => setActiveTab("all")}
            className={`p-3.5 rounded-2xl border text-left transition-all col-span-2 sm:col-span-1 cursor-pointer ${
              activeTab === "all"
                ? "bg-pink-500/10 border-pink-300 ring-2 ring-pink-400/30"
                : "bg-white/80 border-gray-200 hover:border-pink-200"
            }`}
          >
            <div className="flex items-center justify-between text-pink-600 mb-1">
              <span className="text-[11px] font-semibold uppercase tracking-wider">Total</span>
              <Heart className="w-3.5 h-3.5" />
            </div>
            <p className="text-xl sm:text-2xl font-bold text-gray-900 tabular-nums">
              {stats.total_wishes}
            </p>
            <p className="text-[10px] text-gray-500">All submissions</p>
          </button>
        </div>

        {/* Filter Navigation & Search Bar */}
        <div className="pt-2 flex flex-col md:flex-row gap-3 items-stretch md:items-center justify-between border-t border-pink-100">
          {/* Status Tabs */}
          <div className="flex items-center p-1 rounded-2xl bg-pink-50/70 border border-pink-100 text-xs overflow-x-auto">
            <button
              type="button"
              onClick={() => setActiveTab("pending")}
              className={`px-3 py-1.5 rounded-xl font-medium transition-all flex items-center gap-1.5 whitespace-nowrap cursor-pointer ${
                activeTab === "pending"
                  ? "bg-white text-gray-900 shadow-xs font-semibold"
                  : "text-gray-600 hover:text-gray-900"
              }`}
            >
              <span>Pending</span>
              {stats.pending_approval > 0 && (
                <span className="px-1.5 py-0.2 rounded-full bg-amber-500 text-white text-[10px] font-bold">
                  {stats.pending_approval}
                </span>
              )}
            </button>
            <button
              type="button"
              onClick={() => setActiveTab("published")}
              className={`px-3 py-1.5 rounded-xl font-medium transition-all flex items-center gap-1.5 whitespace-nowrap cursor-pointer ${
                activeTab === "published"
                  ? "bg-white text-gray-900 shadow-xs font-semibold"
                  : "text-gray-600 hover:text-gray-900"
              }`}
            >
              <span>Published</span>
              <span className="text-[10px] text-gray-500 tabular-nums">({stats.published})</span>
            </button>
            <button
              type="button"
              onClick={() => setActiveTab("rejected")}
              className={`px-3 py-1.5 rounded-xl font-medium transition-all flex items-center gap-1.5 whitespace-nowrap cursor-pointer ${
                activeTab === "rejected"
                  ? "bg-white text-gray-900 shadow-xs font-semibold"
                  : "text-gray-600 hover:text-gray-900"
              }`}
            >
              <span>Rejected</span>
              <span className="text-[10px] text-gray-500 tabular-nums">({stats.rejected})</span>
            </button>
            <button
              type="button"
              onClick={() => setActiveTab("hidden")}
              className={`px-3 py-1.5 rounded-xl font-medium transition-all flex items-center gap-1.5 whitespace-nowrap cursor-pointer ${
                activeTab === "hidden"
                  ? "bg-white text-gray-900 shadow-xs font-semibold"
                  : "text-gray-600 hover:text-gray-900"
              }`}
            >
              <span>Hidden</span>
              <span className="text-[10px] text-gray-500 tabular-nums">({stats.hidden})</span>
            </button>
            <button
              type="button"
              onClick={() => setActiveTab("all")}
              className={`px-3 py-1.5 rounded-xl font-medium transition-all whitespace-nowrap cursor-pointer ${
                activeTab === "all"
                  ? "bg-white text-gray-900 shadow-xs font-semibold"
                  : "text-gray-600 hover:text-gray-900"
              }`}
            >
              <span>All ({stats.total_wishes})</span>
            </button>
          </div>

          {/* Search & Media Filter Controls */}
          <div className="flex items-center gap-2">
            {/* Media Filter Selector */}
            <select
              value={mediaFilter}
              onChange={(e) => setMediaFilter(e.target.value)}
              aria-label="Filter wishes by attached media"
              className="py-1.5 px-3 rounded-2xl bg-white border border-pink-100 text-xs text-gray-700 focus:outline-hidden focus:ring-2 focus:ring-pink-400 cursor-pointer"
            >
              <option value="all">All Media</option>
              <option value="photos">📷 With Photos</option>
              <option value="audio">🎙️ With Voice Note</option>
            </select>

            {/* Search Input */}
            <div className="relative flex-1 md:w-56">
              <Search className="w-3.5 h-3.5 absolute left-3 top-1/2 -translate-y-1/2 text-gray-400 pointer-events-none" />
              <input
                type="text"
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                placeholder="Search wishes or names..."
                className="w-full pl-8 pr-7 py-1.5 rounded-2xl bg-white border border-pink-100 text-xs placeholder:text-gray-400 focus:outline-hidden focus:ring-2 focus:ring-pink-400"
              />
              {searchQuery && (
                <button
                  type="button"
                  onClick={() => setSearchQuery("")}
                  className="absolute right-2.5 top-1/2 -translate-y-1/2 text-gray-400 hover:text-gray-600 cursor-pointer"
                >
                  <X className="w-3.5 h-3.5" />
                </button>
              )}
            </div>
          </div>
        </div>
      </div>

      {/* Moderation Queue / Cards Grid */}
      {isLoading ? (
        <div className="glass-panel rounded-3xl p-12 text-center border border-white shadow-xl space-y-3">
          <Loader2 className="w-8 h-8 animate-spin text-pink-600 mx-auto" />
          <p className="text-sm font-medium text-gray-700">Loading community wishes...</p>
          <p className="text-xs text-gray-500">Connecting to secure moderation hub</p>
        </div>
      ) : filteredWishes.length === 0 ? (
        <div className="glass-panel rounded-3xl p-12 text-center border border-white shadow-xl space-y-3">
          <div className="w-12 h-12 rounded-full bg-pink-100 text-pink-600 flex items-center justify-center mx-auto">
            {searchQuery ? (
              <Search className="w-6 h-6" />
            ) : activeTab === "pending" ? (
              <Check className="w-6 h-6" />
            ) : (
              <MessageSquareHeart className="w-6 h-6" />
            )}
          </div>
          <h3 className="text-lg font-serif font-bold text-gray-900">
            {searchQuery
              ? "No wishes match your search"
              : activeTab === "pending"
              ? "You're all caught up! ✨"
              : activeTab === "published"
              ? "No wishes published yet"
              : activeTab === "rejected"
              ? "No rejected wishes"
              : activeTab === "hidden"
              ? "No hidden wishes"
              : "No community wishes yet"}
          </h3>
          <p className="text-xs sm:text-sm text-gray-500 max-w-md mx-auto font-light">
            {searchQuery
              ? "Try clearing your search query or media filter to see all submissions."
              : activeTab === "pending"
              ? "There are no wishes currently awaiting creator moderation."
              : activeTab === "published"
              ? "Approved wishes will appear here and on the public birthday universe page."
              : "Wishes submitted by friends and family will appear here for your review."}
          </p>
          {searchQuery && (
            <button
              type="button"
              onClick={() => {
                setSearchQuery("");
                setMediaFilter("all");
              }}
              className="mt-2 inline-flex items-center gap-1.5 px-4 py-2 rounded-full bg-pink-100 text-pink-700 text-xs font-semibold hover:bg-pink-200 transition-colors cursor-pointer"
            >
              Clear Search Filters
            </button>
          )}
        </div>
      ) : (
        <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
          <AnimatePresence mode="popLayout">
            {filteredWishes.map((wish) => {
              const isPending = wish.publication_status === "pending_approval";
              const isPublished = wish.publication_status === "published";
              const isRejected = wish.publication_status === "rejected";
              const isHidden = wish.publication_status === "hidden";
              const isActionLoading = actionLoadingId === wish.id;

              const photos = (wish.media || []).filter((m) => m.media_type === "photo");
              const audioItem = (wish.media || []).find((m) => m.media_type === "audio");
              const isAudioPlaying = activeAudioWishId === wish.id;

              return (
                <motion.div
                  key={wish.id}
                  layout
                  initial={{ opacity: 0, scale: 0.98 }}
                  animate={{ opacity: 1, scale: 1 }}
                  exit={{ opacity: 0, scale: 0.96 }}
                  className={`rounded-3xl p-5 sm:p-6 border transition-all flex flex-col justify-between gap-4 shadow-sm ${
                    isPending
                      ? "bg-white/95 border-amber-200 shadow-amber-500/5 hover:border-amber-300 ring-1 ring-amber-400/20"
                      : isPublished
                      ? "bg-white/90 border-emerald-100 hover:border-emerald-200"
                      : isRejected
                      ? "bg-white/80 border-rose-100 hover:border-rose-200 opacity-90"
                      : "bg-white/70 border-gray-200 opacity-80"
                  }`}
                >
                  {/* Card Header: Contributor & Status */}
                  <div className="space-y-3">
                    <div className="flex items-start justify-between gap-3">
                      <div className="flex items-center gap-2.5 min-w-0">
                        {/* Avatar */}
                        <div
                          className={`w-9 h-9 rounded-2xl flex items-center justify-center shrink-0 font-serif font-bold text-sm shadow-xs ${
                            wish.is_anonymous
                              ? "bg-gradient-to-br from-purple-500 to-indigo-600 text-white"
                              : "bg-gradient-to-br from-pink-500 to-rose-500 text-white"
                          }`}
                        >
                          {wish.is_anonymous ? (
                            <Sparkles className="w-4 h-4" />
                          ) : (
                            (wish.display_name || "A").charAt(0).toUpperCase()
                          )}
                        </div>

                        {/* Name and Meta */}
                        <div className="min-w-0">
                          <div className="flex items-center gap-1.5 flex-wrap">
                            <span className="font-semibold text-sm text-gray-900 truncate">
                              {wish.display_name || "A Kind Soul"}
                            </span>
                            {wish.is_anonymous && (
                              <span className="inline-flex items-center gap-0.5 px-2 py-0.5 rounded-full text-[10px] font-semibold bg-purple-100 text-purple-700 border border-purple-200">
                                <Sparkles className="w-2.5 h-2.5" />
                                Anonymous
                              </span>
                            )}
                          </div>
                          <p className="text-[11px] text-gray-500 flex items-center gap-1">
                            <Calendar className="w-3 h-3 text-gray-400 shrink-0" />
                            <span>{formatWishDate(wish.created_at)}</span>
                          </p>
                        </div>
                      </div>

                      {/* Status Badge */}
                      <span
                        className={`px-2.5 py-1 rounded-full text-[11px] font-semibold uppercase tracking-wider shrink-0 border ${
                          isPending
                            ? "bg-amber-100 text-amber-800 border-amber-200"
                            : isPublished
                            ? "bg-emerald-100 text-emerald-800 border-emerald-200"
                            : isRejected
                            ? "bg-rose-100 text-rose-800 border-rose-200"
                            : "bg-gray-100 text-gray-700 border-gray-200"
                        }`}
                      >
                        {isPending
                          ? "Pending"
                          : isPublished
                          ? "Published"
                          : isRejected
                          ? "Rejected"
                          : "Hidden"}
                      </span>
                    </div>

                    {/* Message Body */}
                    <div className="p-3.5 rounded-2xl bg-pink-50/40 border border-pink-100/60">
                      <p className="text-xs sm:text-sm text-gray-800 whitespace-pre-wrap break-words leading-relaxed font-serif">
                        "{wish.message}"
                      </p>
                    </div>

                    {/* Attached Photos Thumbnail Gallery */}
                    {photos.length > 0 && (
                      <div className="space-y-1.5">
                        <p className="text-[11px] font-semibold text-gray-500 flex items-center gap-1">
                          <ImageIcon className="w-3 h-3 text-pink-600" />
                          <span>Attached Photos ({photos.length}/3)</span>
                        </p>
                        <div className="grid grid-cols-3 gap-2">
                          {photos.map((photo, idx) => (
                            <button
                              key={photo.id || idx}
                              type="button"
                              onClick={() =>
                                setLightboxState({
                                  photos: photos.map((p) => p.url),
                                  currentIndex: idx,
                                  author: wish.display_name || "A Kind Soul",
                                })
                              }
                              className="relative aspect-square rounded-xl overflow-hidden border border-pink-100 bg-gray-100 group cursor-pointer"
                            >
                              <img
                                src={getOptimizedCloudinaryUrl(photo.url, {
                                  width: 300,
                                  height: 300,
                                  crop: "fill",
                                  quality: "auto",
                                })}
                                alt={`Attachment ${idx + 1} from ${wish.display_name || "contributor"}`}
                                className="w-full h-full object-cover group-hover:scale-105 transition-transform duration-200"
                                loading="lazy"
                              />
                              <div className="absolute inset-0 bg-black/20 opacity-0 group-hover:opacity-100 transition-opacity flex items-center justify-center text-white">
                                <Eye className="w-4 h-4" />
                              </div>
                            </button>
                          ))}
                        </div>
                      </div>
                    )}

                    {/* Attached Voice Note */}
                    {audioItem && (
                      <ModerationAudioPlayer
                        audioItem={audioItem}
                        authorName={wish.display_name || "Contributor"}
                        isPlaying={isAudioPlaying}
                        onTogglePlay={(playing) => {
                          setActiveAudioWishId(playing ? wish.id : null);
                        }}
                      />
                    )}
                  </div>

                  {/* Card Action Buttons */}
                  <div className="pt-3 border-t border-gray-100 flex items-center justify-between gap-2">
                    {/* Primary Action Button Group */}
                    <div className="flex items-center gap-2 flex-wrap flex-1">
                      {isPending && (
                        <>
                          <button
                            type="button"
                            disabled={isActionLoading}
                            onClick={() => handleUpdateStatus(wish.id, "published")}
                            className="inline-flex items-center gap-1.5 px-3.5 py-1.5 rounded-full text-xs font-semibold text-white bg-emerald-600 hover:bg-emerald-700 shadow-xs transition-colors cursor-pointer disabled:opacity-50"
                          >
                            {isActionLoading ? (
                              <Loader2 className="w-3.5 h-3.5 animate-spin" />
                            ) : (
                              <Check className="w-3.5 h-3.5" />
                            )}
                            <span>Approve</span>
                          </button>
                          <button
                            type="button"
                            disabled={isActionLoading}
                            onClick={() => handleUpdateStatus(wish.id, "rejected")}
                            className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-full text-xs font-semibold text-rose-700 bg-rose-50 hover:bg-rose-100 border border-rose-200 transition-colors cursor-pointer disabled:opacity-50"
                          >
                            <X className="w-3.5 h-3.5" />
                            <span>Reject</span>
                          </button>
                        </>
                      )}

                      {isPublished && (
                        <>
                          <button
                            type="button"
                            disabled={isActionLoading}
                            onClick={() => handleUpdateStatus(wish.id, "hidden")}
                            className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-full text-xs font-semibold text-amber-700 bg-amber-50 hover:bg-amber-100 border border-amber-200 transition-colors cursor-pointer disabled:opacity-50"
                          >
                            {isActionLoading ? (
                              <Loader2 className="w-3.5 h-3.5 animate-spin" />
                            ) : (
                              <EyeOff className="w-3.5 h-3.5" />
                            )}
                            <span>Hide from Wall</span>
                          </button>
                        </>
                      )}

                      {isRejected && (
                        <>
                          <button
                            type="button"
                            disabled={isActionLoading}
                            onClick={() => handleUpdateStatus(wish.id, "published")}
                            className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-full text-xs font-semibold text-emerald-700 bg-emerald-50 hover:bg-emerald-100 border border-emerald-200 transition-colors cursor-pointer disabled:opacity-50"
                          >
                            <Check className="w-3.5 h-3.5" />
                            <span>Approve & Publish</span>
                          </button>
                          <button
                            type="button"
                            disabled={isActionLoading}
                            onClick={() => handleUpdateStatus(wish.id, "pending_approval")}
                            className="inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-full text-xs font-medium text-gray-600 hover:bg-gray-100 transition-colors cursor-pointer disabled:opacity-50"
                          >
                            <RotateCcw className="w-3 h-3" />
                            <span>Re-queue</span>
                          </button>
                        </>
                      )}

                      {isHidden && (
                        <>
                          <button
                            type="button"
                            disabled={isActionLoading}
                            onClick={() => handleUpdateStatus(wish.id, "published")}
                            className="inline-flex items-center gap-1.5 px-3.5 py-1.5 rounded-full text-xs font-semibold text-white bg-emerald-600 hover:bg-emerald-700 shadow-xs transition-colors cursor-pointer disabled:opacity-50"
                          >
                            <Eye className="w-3.5 h-3.5" />
                            <span>Restore to Wall</span>
                          </button>
                        </>
                      )}
                    </div>

                    {/* Permanent Delete Trigger */}
                    <button
                      type="button"
                      disabled={isActionLoading}
                      onClick={() => setDeleteCandidate(wish)}
                      aria-label={`Permanently delete wish from ${wish.display_name || "contributor"}`}
                      title="Permanently delete wish"
                      className="p-1.5 rounded-xl text-gray-400 hover:text-rose-600 hover:bg-rose-50 transition-colors cursor-pointer"
                    >
                      <Trash2 className="w-4 h-4" />
                    </button>
                  </div>
                </motion.div>
              );
            })}
          </AnimatePresence>
        </div>
      )}

      {/* Fullscreen Photo Lightbox Modal */}
      <AnimatePresence>
        {lightboxState && (
          <div className="fixed inset-0 z-50 flex items-center justify-center p-4">
            <motion.div
              initial={{ opacity: 0 }}
              animate={{ opacity: 1 }}
              exit={{ opacity: 0 }}
              onClick={() => setLightboxState(null)}
              className="fixed inset-0 bg-black/85 backdrop-blur-md"
            />

            <motion.div
              initial={{ opacity: 0, scale: 0.95 }}
              animate={{ opacity: 1, scale: 1 }}
              exit={{ opacity: 0, scale: 0.95 }}
              className="relative z-10 max-w-2xl w-full flex flex-col items-center gap-3"
            >
              <div className="w-full flex items-center justify-between text-white/90 px-2">
                <span className="text-xs font-medium">
                  Photo {lightboxState.currentIndex + 1} of {lightboxState.photos.length} by{" "}
                  {lightboxState.author}
                </span>
                <button
                  type="button"
                  onClick={() => setLightboxState(null)}
                  className="p-1.5 rounded-full bg-white/20 hover:bg-white/30 text-white transition-colors cursor-pointer"
                >
                  <X className="w-5 h-5" />
                </button>
              </div>

              <div className="relative rounded-2xl overflow-hidden max-h-[75vh] bg-black/50 shadow-2xl flex items-center justify-center">
                <img
                  src={lightboxState.photos[lightboxState.currentIndex]}
                  alt="Wish attachment in full preview"
                  className="max-h-[75vh] w-auto object-contain rounded-2xl"
                />

                {lightboxState.photos.length > 1 && (
                  <>
                    <button
                      type="button"
                      onClick={() =>
                        setLightboxState((prev) => ({
                          ...prev,
                          currentIndex:
                            (prev.currentIndex - 1 + prev.photos.length) % prev.photos.length,
                        }))
                      }
                      className="absolute left-3 top-1/2 -translate-y-1/2 p-2 rounded-full bg-black/60 hover:bg-black/80 text-white transition-colors cursor-pointer"
                      aria-label="Previous photo"
                    >
                      <ChevronLeft className="w-5 h-5" />
                    </button>
                    <button
                      type="button"
                      onClick={() =>
                        setLightboxState((prev) => ({
                          ...prev,
                          currentIndex: (prev.currentIndex + 1) % prev.photos.length,
                        }))
                      }
                      className="absolute right-3 top-1/2 -translate-y-1/2 p-2 rounded-full bg-black/60 hover:bg-black/80 text-white transition-colors cursor-pointer"
                      aria-label="Next photo"
                    >
                      <ChevronRight className="w-5 h-5" />
                    </button>
                  </>
                )}
              </div>
            </motion.div>
          </div>
        )}
      </AnimatePresence>

      {/* Destructive Delete Confirmation Modal */}
      <AnimatePresence>
        {deleteCandidate && (
          <div className="fixed inset-0 z-50 flex items-center justify-center p-4">
            <motion.div
              initial={{ opacity: 0 }}
              animate={{ opacity: 1 }}
              exit={{ opacity: 0 }}
              onClick={() => !isDeleting && setDeleteCandidate(null)}
              className="fixed inset-0 bg-black/40 backdrop-blur-sm"
            />

            <motion.div
              initial={{ opacity: 0, scale: 0.9, y: 15 }}
              animate={{ opacity: 1, scale: 1, y: 0 }}
              exit={{ opacity: 0, scale: 0.9, y: 15 }}
              className="relative w-full max-w-sm rounded-3xl bg-white p-6 shadow-2xl border border-rose-100 z-10 space-y-4 text-center"
            >
              <div className="w-12 h-12 rounded-full bg-rose-100 text-rose-600 flex items-center justify-center mx-auto shadow-inner">
                <AlertTriangle className="w-6 h-6" />
              </div>

              <div className="space-y-1">
                <h4 className="text-base font-serif font-bold text-gray-900">
                  Permanently Delete Wish?
                </h4>
                <p className="text-xs text-gray-600 font-light">
                  This will permanently remove this birthday wish and delete all associated photos and voice notes from cloud storage. This action cannot be undone.
                </p>
              </div>

              {deleteCandidate.message && (
                <div className="p-3 rounded-xl bg-rose-50/70 border border-rose-100 text-xs italic text-rose-900 line-clamp-3 text-left">
                  "{deleteCandidate.message}"
                </div>
              )}

              <div className="pt-2 flex items-center justify-center gap-2">
                <button
                  type="button"
                  disabled={isDeleting}
                  onClick={() => setDeleteCandidate(null)}
                  className="w-1/2 py-2.5 rounded-full text-xs font-medium text-gray-600 hover:bg-gray-100 transition-colors cursor-pointer"
                >
                  Cancel
                </button>
                <button
                  type="button"
                  disabled={isDeleting}
                  onClick={handleConfirmDelete}
                  className="w-1/2 py-2.5 rounded-full text-xs font-semibold text-white bg-rose-600 hover:bg-rose-700 shadow-md transition-colors flex items-center justify-center gap-1.5 cursor-pointer disabled:opacity-50"
                >
                  {isDeleting ? (
                    <>
                      <Loader2 className="w-3.5 h-3.5 animate-spin" />
                      <span>Deleting...</span>
                    </>
                  ) : (
                    <>
                      <Trash2 className="w-3.5 h-3.5" />
                      <span>Delete</span>
                    </>
                  )}
                </button>
              </div>
            </motion.div>
          </div>
        )}
      </AnimatePresence>
    </div>
  );
}
