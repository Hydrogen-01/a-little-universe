import { useState, useMemo, useEffect } from "react";
import { createPortal } from "react-dom";
import { motion, AnimatePresence } from "framer-motion";
import {
  Trash2,
  Edit3,
  Check,
  ArrowUp,
  ArrowDown,
  Loader2,
  AlertTriangle,
  Sparkles,
  BookOpen,
  X,
  Image as ImageIcon,
  Sun,
  Moon,
} from "lucide-react";
import universeApi from "../api/universeApi";
import { getTheme } from "../config/themes";
import { loadFramePrefs } from "../utils/albumLayout";
import MemoryGallery from "./MemoryGallery";

function getPhotoDisplayName(item, index) {
  if (item?.original_filename) return item.original_filename;
  const raw = item?.cloudinary_public_id || item?.storage_path || "";
  const last = raw.split("/").pop()?.split("?")[0] || "";
  const decoded = (() => {
    try {
      return decodeURIComponent(last);
    } catch {
      return last;
    }
  })();
  const cleaned = decoded.replace(/^[a-f0-9-]{8,}_/i, "");
  return cleaned || `photo-${index + 1}.${item?.format || "jpg"}`;
}

function getPhotoKey(item, idx) {
  return String(item?.id ?? item?.storage_path ?? idx);
}

/**
 * Clean file-name upload list for Creator Studio (no mismatched preview cards!).
 * Creators upload photos, see clean file names & captions, and click
 * "Preview & Frame Album" to drag-adjust photos directly on the REAL album frames.
 */
export default function MediaManager({
  slug,
  editToken,
  mediaList = [],
  recipientName = "Loved One",
  themeId = "celestial-blush",
  onMediaUpdated,
  onMediaDeleted,
  onMediaReordered,
}) {
  const [editingId, setEditingId] = useState(null);
  const [captionDraft, setCaptionDraft] = useState("");
  const [isSavingCaption, setIsSavingCaption] = useState(false);
  const [deleteCandidate, setDeleteCandidate] = useState(null);
  const [isDeleting, setIsDeleting] = useState(false);
  const [isReordering, setIsReordering] = useState(false);
  const [actionError, setActionError] = useState(null);
  const [showAlbumPreview, setShowAlbumPreview] = useState(false);
  const [previewDarkBg, setPreviewDarkBg] = useState(themeId === "midnight-starlight");
  const [savedPrefsSnapshot, setSavedPrefsSnapshot] = useState(() => loadFramePrefs(slug));

  const themeConfig = useMemo(() => getTheme(themeId), [themeId]);
  const previewThemeConfig = useMemo(() => {
    if (previewDarkBg) {
      return getTheme("midnight-starlight");
    }
    return themeId === "midnight-starlight" ? getTheme("celestial-blush") : themeConfig;
  }, [previewDarkBg, themeId, themeConfig]);

  const accentGradient =
    themeConfig?.accentGradient || "from-pink-500 via-rose-500 to-purple-500";

  useEffect(() => {
    if (!showAlbumPreview) return;
    const prevOverflow = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    const onKeyDown = (e) => {
      if (e.key === "Escape") setShowAlbumPreview(false);
    };
    window.addEventListener("keydown", onKeyDown);
    return () => {
      document.body.style.overflow = prevOverflow;
      window.removeEventListener("keydown", onKeyDown);
      // Refresh adjusted-status badges when closing preview modal
      setSavedPrefsSnapshot(loadFramePrefs(slug));
    };
  }, [showAlbumPreview, slug]);

  const startEditCaption = (item) => {
    setActionError(null);
    setEditingId(item.id);
    setCaptionDraft(item.caption || "");
  };

  const cancelEditCaption = () => {
    setEditingId(null);
    setCaptionDraft("");
  };

  const saveCaption = async (item) => {
    if (!editToken) {
      setActionError("Secret edit token missing.");
      return;
    }

    setIsSavingCaption(true);
    setActionError(null);

    try {
      const updated = await universeApi.updateMedia(
        slug,
        item.id,
        { caption: captionDraft.trim() || null },
        editToken
      );
      if (onMediaUpdated) onMediaUpdated(updated);
      setEditingId(null);
    } catch (err) {
      setActionError(err.message || "Failed to update caption");
    } finally {
      setIsSavingCaption(false);
    }
  };

  const safeMediaList = mediaList.filter(
    (item) => !item.media_type || item.media_type === "photo"
  );

  const moveItem = async (index, direction) => {
    if (!editToken || isReordering) return;
    const targetIndex = index + direction;
    if (targetIndex < 0 || targetIndex >= safeMediaList.length) return;

    setIsReordering(true);
    setActionError(null);

    const newList = [...safeMediaList];
    const [moved] = newList.splice(index, 1);
    newList.splice(targetIndex, 0, moved);

    const reorderPayload = newList.map((item, idx) => ({
      id: item.id,
      display_order: idx,
    }));

    try {
      const updated = await universeApi.reorderMedia(slug, reorderPayload, editToken);
      if (onMediaReordered) onMediaReordered(updated);
    } catch (err) {
      setActionError(err.message || "Failed to reorder photos");
    } finally {
      setIsReordering(false);
    }
  };

  // Swap two photos directly from inside Preview & Frame Album (persists to DB!)
  const handleSwapPhotos = async (fromIndex, toIndex) => {
    if (
      !editToken ||
      fromIndex === toIndex ||
      fromIndex < 0 ||
      toIndex < 0 ||
      fromIndex >= safeMediaList.length ||
      toIndex >= safeMediaList.length
    ) {
      return;
    }

    const newList = [...safeMediaList];
    const temp = newList[fromIndex];
    newList[fromIndex] = newList[toIndex];
    newList[toIndex] = temp;

    const reorderPayload = newList.map((item, idx) => ({
      id: item.id,
      display_order: idx,
    }));

    // Update UI immediately via parent callback, then persist cleanly
    if (onMediaReordered) onMediaReordered(newList.map((item, idx) => ({ ...item, display_order: idx })));

    try {
      const updated = await universeApi.reorderMedia(slug, reorderPayload, editToken);
      if (onMediaReordered) onMediaReordered(updated);
    } catch (err) {
      setActionError(err.message || "Failed to save new photo order");
      // Revert on failure
      if (onMediaReordered) onMediaReordered(safeMediaList);
    }
  };

  const confirmDelete = async () => {
    if (!deleteCandidate || !editToken) return;

    setIsDeleting(true);
    setActionError(null);

    try {
      await universeApi.deleteMedia(slug, deleteCandidate.id, editToken);
      if (onMediaDeleted) onMediaDeleted(deleteCandidate.id);
      setDeleteCandidate(null);
    } catch (err) {
      setActionError(err.message || "Failed to delete photograph");
    } finally {
      setIsDeleting(false);
    }
  };

  if (!safeMediaList || safeMediaList.length === 0) {
    return null;
  }

  return (
    <div className="space-y-4">
      {/* Header & Primary Action: Open Real Album Preview & Framing */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 px-1">
        <div className="flex items-center gap-2">
          <Sparkles className="w-4 h-4 text-pink-600" />
          <h4 className="text-xs font-semibold uppercase tracking-wider text-gray-800">
            Uploaded Photos ({safeMediaList.length})
          </h4>
        </div>

        <button
          type="button"
          onClick={() => {
            setPreviewDarkBg(themeId === "midnight-starlight");
            setShowAlbumPreview(true);
          }}
          className={`inline-flex items-center justify-center gap-2 px-5 py-2.5 rounded-full text-xs sm:text-sm font-semibold text-white bg-gradient-to-r ${accentGradient} shadow-md hover:opacity-95 transition-all cursor-pointer`}
        >
          <BookOpen className="w-4 h-4" />
          <span>Preview &amp; Frame Album</span>
        </button>
      </div>

      <p className="text-xs text-gray-500 px-1">
        Add captions and reorder photos below. Then click{" "}
        <span className="font-semibold text-gray-700">Preview &amp; Frame Album</span> to drag each photo directly inside its real album frame — adjustments auto-save.
      </p>

      {actionError && (
        <div className="p-3 rounded-xl bg-rose-50 border border-rose-200 text-rose-800 text-xs">
          {actionError}
        </div>
      )}

      {/* Clean File-Name List (zero mismatched thumbnails!) */}
      <div className="rounded-2xl bg-white/90 border border-pink-100/90 divide-y divide-pink-100/70 overflow-hidden shadow-sm">
        <AnimatePresence>
          {safeMediaList.map((item, index) => {
            const isEditing = editingId === item.id;
            const fileName = getPhotoDisplayName(item, index);
            const hasCustomFrame = Boolean(savedPrefsSnapshot[getPhotoKey(item, index)]);

            return (
              <motion.div
                key={item.id}
                layout
                initial={{ opacity: 0, y: 8 }}
                animate={{ opacity: 1, y: 0 }}
                exit={{ opacity: 0, y: -8 }}
                className="px-3.5 sm:px-4 py-3 flex flex-col sm:flex-row sm:items-center justify-between gap-2.5 text-left hover:bg-pink-50/40 transition-colors"
              >
                {/* Left: Index + File Icon + Filename + Caption */}
                <div className="flex items-start sm:items-center gap-3 min-w-0 flex-1">
                  <span className="w-7 h-7 rounded-lg bg-pink-100/80 text-pink-800 text-[11px] font-mono font-semibold flex items-center justify-center shrink-0">
                    {index + 1}
                  </span>

                  <div className="w-8 h-8 rounded-lg bg-gray-100 text-gray-500 flex items-center justify-center shrink-0">
                    <ImageIcon className="w-4 h-4" />
                  </div>

                  <div className="min-w-0 flex-1 space-y-0.5">
                    <div className="flex items-center gap-2 flex-wrap">
                      <p
                        title={fileName}
                        className="text-xs sm:text-sm font-medium text-gray-900 truncate max-w-[260px] sm:max-w-[340px]"
                      >
                        {fileName}
                      </p>
                      <span className="px-1.5 py-0.5 rounded bg-gray-100 text-gray-600 text-[9px] font-mono uppercase">
                        {item.format || "IMG"}
                      </span>
                      {hasCustomFrame && (
                        <span className="px-1.5 py-0.5 rounded-full bg-emerald-100 text-emerald-700 text-[9px] font-medium">
                          Framed ✓
                        </span>
                      )}
                    </div>

                    {isEditing ? (
                      <div className="flex items-center gap-1.5 pt-1">
                        <input
                          type="text"
                          value={captionDraft}
                          placeholder="Write caption shown on frame..."
                          maxLength={250}
                          autoFocus
                          onChange={(e) => setCaptionDraft(e.target.value)}
                          onKeyDown={(e) => {
                            if (e.key === "Enter") saveCaption(item);
                            if (e.key === "Escape") cancelEditCaption();
                          }}
                          className="flex-1 min-w-0 px-2.5 py-1 text-xs rounded-lg border border-pink-300 bg-white focus:outline-none focus:ring-1 focus:ring-pink-400 text-gray-900"
                        />
                        <button
                          type="button"
                          onClick={cancelEditCaption}
                          disabled={isSavingCaption}
                          className="px-2 py-1 text-[11px] rounded-md text-gray-500 hover:bg-gray-100 cursor-pointer"
                        >
                          Cancel
                        </button>
                        <button
                          type="button"
                          onClick={() => saveCaption(item)}
                          disabled={isSavingCaption}
                          className="inline-flex items-center gap-1 px-2.5 py-1 text-[11px] font-medium rounded-md bg-pink-600 hover:bg-pink-700 text-white cursor-pointer"
                        >
                          {isSavingCaption ? (
                            <Loader2 className="w-3 h-3 animate-spin" />
                          ) : (
                            <Check className="w-3 h-3" />
                          )}
                          <span>Save</span>
                        </button>
                      </div>
                    ) : (
                      <button
                        type="button"
                        onClick={() => startEditCaption(item)}
                        className="text-xs italic text-gray-600 hover:text-pink-700 truncate max-w-full block text-left cursor-pointer"
                      >
                        {item.caption || (
                          <span className="not-italic text-gray-400">+ Add caption for frame...</span>
                        )}
                      </button>
                    )}
                  </div>
                </div>

                {/* Right: Reorder, Edit Caption, Delete */}
                <div className="flex items-center gap-1 self-end sm:self-center shrink-0">
                  <button
                    type="button"
                    disabled={index === 0 || isReordering}
                    onClick={() => moveItem(index, -1)}
                    title="Move earlier"
                    aria-label={`Move ${fileName} earlier`}
                    className="p-1.5 rounded-lg hover:bg-pink-100 disabled:opacity-30 text-gray-600 transition-colors cursor-pointer"
                  >
                    <ArrowUp className="w-3.5 h-3.5" />
                  </button>
                  <button
                    type="button"
                    disabled={index === safeMediaList.length - 1 || isReordering}
                    onClick={() => moveItem(index, 1)}
                    title="Move later"
                    aria-label={`Move ${fileName} later`}
                    className="p-1.5 rounded-lg hover:bg-pink-100 disabled:opacity-30 text-gray-600 transition-colors cursor-pointer"
                  >
                    <ArrowDown className="w-3.5 h-3.5" />
                  </button>
                  <button
                    type="button"
                    onClick={() => startEditCaption(item)}
                    title="Edit caption"
                    aria-label={`Edit caption for ${fileName}`}
                    className="p-1.5 rounded-lg hover:bg-pink-100 text-gray-500 hover:text-pink-700 transition-colors cursor-pointer"
                  >
                    <Edit3 className="w-3.5 h-3.5" />
                  </button>
                  <button
                    type="button"
                    onClick={() => setDeleteCandidate(item)}
                    title="Delete photo"
                    aria-label={`Delete ${fileName}`}
                    className="p-1.5 rounded-lg hover:bg-rose-50 text-gray-400 hover:text-rose-600 transition-colors cursor-pointer"
                  >
                    <Trash2 className="w-3.5 h-3.5" />
                  </button>
                </div>
              </motion.div>
            );
          })}
        </AnimatePresence>
      </div>

      {/* Bottom shortcut button for long lists */}
      {safeMediaList.length >= 4 && (
        <div className="flex justify-center pt-1">
          <button
            type="button"
            onClick={() => {
              setPreviewDarkBg(themeId === "midnight-starlight");
              setShowAlbumPreview(true);
            }}
            className={`inline-flex items-center gap-2 px-5 py-2.5 rounded-full text-xs sm:text-sm font-semibold text-white bg-gradient-to-r ${accentGradient} shadow-md hover:opacity-95 transition-all cursor-pointer`}
          >
            <BookOpen className="w-4 h-4" />
            <span>Preview &amp; Frame Album</span>
          </button>
        </div>
      )}

      {/* Full Interactive Album Preview & Direct Drag-to-Frame Modal (portaled to document.body) */}
      {typeof document !== "undefined" &&
        createPortal(
          <AnimatePresence>
            {showAlbumPreview && (
              <div className="fixed inset-0 z-[100] flex items-center justify-center p-2 sm:p-4">
                <motion.div
                  initial={{ opacity: 0 }}
                  animate={{ opacity: 1 }}
                  exit={{ opacity: 0 }}
                  onClick={() => setShowAlbumPreview(false)}
                  className="fixed inset-0 bg-black/70 backdrop-blur-sm"
                />
                <motion.div
                  initial={{ opacity: 0, scale: 0.96, y: 10 }}
                  animate={{ opacity: 1, scale: 1, y: 0 }}
                  exit={{ opacity: 0, scale: 0.96, y: 10 }}
                  transition={{ duration: 0.22, ease: "easeOut" }}
                  className={`relative z-10 w-full max-w-[1160px] max-h-[94vh] overflow-y-auto rounded-3xl bg-gradient-to-b ${previewThemeConfig.bgGradient} border border-white/40 shadow-2xl`}
                >
                  <div
                    className={`sticky top-0 z-30 flex items-center justify-between gap-2 px-4 sm:px-5 py-3 border-b ${
                      previewDarkBg
                        ? "bg-[#140e24]/92 border-purple-400/25 text-purple-50"
                        : "bg-white/95 border-pink-100 text-gray-900"
                    }`}
                  >
                    <div className="flex items-center gap-2 min-w-0">
                      <BookOpen className={`w-4 h-4 shrink-0 ${previewDarkBg ? "text-amber-300" : "text-pink-600"}`} />
                      <span className="font-serif text-sm font-semibold truncate">
                        Album Preview &amp; Framing · Drag any photo to adjust (auto-saves)
                      </span>
                    </div>

                    <div className="flex items-center gap-2 shrink-0">
                      {/* Test Light & Dark mode contrast right inside preview! */}
                      <button
                        type="button"
                        onClick={() => setPreviewDarkBg((prev) => !prev)}
                        title={previewDarkBg ? "Preview on Light background" : "Preview on Dark background"}
                        className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-full text-xs font-medium border transition-colors cursor-pointer ${
                          previewDarkBg
                            ? "bg-purple-900/60 border-purple-400/40 text-amber-200 hover:bg-purple-800/70"
                            : "bg-gray-100 border-gray-200 text-gray-800 hover:bg-gray-200"
                        }`}
                      >
                        {previewDarkBg ? (
                          <>
                            <Sun className="w-3.5 h-3.5" />
                            <span className="hidden sm:inline">Light</span>
                          </>
                        ) : (
                          <>
                            <Moon className="w-3.5 h-3.5" />
                            <span className="hidden sm:inline">Dark</span>
                          </>
                        )}
                      </button>

                      <button
                        type="button"
                        onClick={() => setShowAlbumPreview(false)}
                        aria-label="Close album preview"
                        className={`p-1.5 rounded-full transition-colors cursor-pointer ${
                          previewDarkBg
                            ? "hover:bg-white/10 text-purple-100"
                            : "hover:bg-pink-100 text-gray-600 hover:text-gray-900"
                        }`}
                      >
                        <X className="w-5 h-5" />
                      </button>
                    </div>
                  </div>

                  <div className="px-2 sm:px-4 pb-4">
                    <MemoryGallery
                      key={`preview-${slug}-${previewDarkBg ? "dark" : "light"}`}
                      media={safeMediaList}
                      loading={false}
                      recipientName={recipientName}
                      themeConfig={previewThemeConfig}
                      universeSlug={slug}
                      editable={true}
                      onSwapPhotos={handleSwapPhotos}
                    />
                  </div>
                </motion.div>
              </div>
            )}
          </AnimatePresence>,
          document.body
        )}

      {/* Destructive Delete Confirmation Modal */}
      {typeof document !== "undefined" &&
        createPortal(
          <AnimatePresence>
            {deleteCandidate && (
              <div className="fixed inset-0 z-[110] flex items-center justify-center p-4">
                <motion.div
                  initial={{ opacity: 0 }}
                  animate={{ opacity: 1 }}
                  exit={{ opacity: 0 }}
                  onClick={() => !isDeleting && setDeleteCandidate(null)}
                  className="fixed inset-0 bg-black/45 backdrop-blur-sm"
                />

                <motion.div
                  initial={{ opacity: 0, scale: 0.94, y: 12 }}
                  animate={{ opacity: 1, scale: 1, y: 0 }}
                  exit={{ opacity: 0, scale: 0.94, y: 12 }}
                  className="relative w-full max-w-sm rounded-3xl bg-white p-6 shadow-2xl border border-rose-100 z-10 space-y-4 text-center"
                >
                  <div className="w-12 h-12 rounded-full bg-rose-100 text-rose-600 flex items-center justify-center mx-auto shadow-inner">
                    <AlertTriangle className="w-6 h-6" />
                  </div>

                  <div className="space-y-1">
                    <h4 className="text-base font-serif font-bold text-gray-900">
                      Remove This Memory?
                    </h4>
                    <p className="text-xs text-gray-600 font-light">
                      This will permanently delete this photograph from your birthday universe and cloud storage. This action cannot be undone.
                    </p>
                  </div>

                  {deleteCandidate.caption && (
                    <div className="p-2.5 rounded-xl bg-pink-50/70 text-xs italic text-pink-800 line-clamp-2">
                      &ldquo;{deleteCandidate.caption}&rdquo;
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
                      onClick={confirmDelete}
                      className="w-1/2 py-2.5 rounded-full text-xs font-semibold text-white bg-rose-600 hover:bg-rose-700 shadow-md transition-colors flex items-center justify-center gap-1.5 cursor-pointer"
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
          </AnimatePresence>,
          document.body
        )}
    </div>
  );
}
