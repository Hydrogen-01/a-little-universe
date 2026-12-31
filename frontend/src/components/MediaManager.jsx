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
  Calendar,
  SlidersHorizontal,
  BookOpen,
  X,
} from "lucide-react";
import universeApi from "../api/universeApi";
import { getOptimizedCloudinaryUrl } from "../config/mediaConfig";
import { getTheme } from "../config/themes";
import {
  DEFAULT_FRAME_PREF,
  normalizeFramePref,
  getFrameImageStyle,
  getAlbumMaterial,
  loadFramePrefs,
  saveFramePrefs,
} from "../utils/albumLayout";
import AlbumFrameAdjusterModal from "./AlbumFrameAdjusterModal";
import MemoryGallery from "./MemoryGallery";

function getPhotoKey(item, idx) {
  return String(item?.id ?? item?.storage_path ?? idx);
}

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
  const [adjustingIndex, setAdjustingIndex] = useState(null);
  const [showAlbumPreview, setShowAlbumPreview] = useState(false);
  const [framePrefsMap, setFramePrefsMap] = useState(() => loadFramePrefs(slug));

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
    };
  }, [showAlbumPreview]);

  const themeConfig = useMemo(() => getTheme(themeId), [themeId]);
  const material = useMemo(() => getAlbumMaterial(themeId), [themeId]);
  const accentGradient =
    themeConfig?.accentGradient || "from-pink-500 via-rose-500 to-purple-500";

  // Caption Editing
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

      if (onMediaUpdated) {
        onMediaUpdated(updated);
      }
      setEditingId(null);
    } catch (err) {
      setActionError(err.message || "Failed to update caption");
    } finally {
      setIsSavingCaption(false);
    }
  };

  // Reordering: Move item up (earlier) or down (later)
  const safeMediaList = mediaList.filter(
    (item) => !item.media_type || item.media_type === "photo"
  );

  const getPrefForPhoto = (item, idx) => {
    const key = getPhotoKey(item, idx);
    return framePrefsMap[key] || DEFAULT_FRAME_PREF;
  };

  const handleSaveFramePref = (idx, nextPref) => {
    const item = safeMediaList[idx];
    if (!item) return;
    const key = getPhotoKey(item, idx);
    setFramePrefsMap((prev) => {
      const updated = { ...prev, [key]: normalizeFramePref(nextPref) };
      saveFramePrefs(slug, updated);
      return updated;
    });
  };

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
      if (onMediaReordered) {
        onMediaReordered(updated);
      }
    } catch (err) {
      setActionError(err.message || "Failed to reorder photos");
    } finally {
      setIsReordering(false);
    }
  };

  // Destructive deletion confirmation
  const confirmDelete = async () => {
    if (!deleteCandidate || !editToken) return;

    setIsDeleting(true);
    setActionError(null);

    try {
      await universeApi.deleteMedia(slug, deleteCandidate.id, editToken);
      if (onMediaDeleted) {
        onMediaDeleted(deleteCandidate.id);
      }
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

  const adjustingItem = adjustingIndex !== null ? safeMediaList[adjustingIndex] : null;

  return (
    <div className="space-y-4">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2 px-1">
        <div className="flex items-center gap-2">
          <Sparkles className="w-4 h-4 text-pink-600" />
          <h4 className="text-xs font-semibold uppercase tracking-wider text-gray-700">
            Album Memories ({safeMediaList.length})
          </h4>
        </div>

        <div className="flex items-center gap-3 flex-wrap">
          <span className="text-[11px] text-gray-400">
            Reorder • Click Frame to adjust crop &amp; caption
          </span>
          <button
            type="button"
            onClick={() => setShowAlbumPreview(true)}
            className={`inline-flex items-center gap-1.5 px-3.5 py-1.5 rounded-full text-xs font-semibold text-white bg-gradient-to-r ${accentGradient} shadow-sm hover:opacity-95 transition-all cursor-pointer`}
          >
            <BookOpen className="w-3.5 h-3.5" />
            <span>Preview Album</span>
          </button>
        </div>
      </div>

      {actionError && (
        <div className="p-3 rounded-xl bg-rose-50 border border-rose-200 text-rose-800 text-xs">
          {actionError}
        </div>
      )}

      {/* Grid of Manageable Media Cards */}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3.5">
        <AnimatePresence>
          {safeMediaList.map((item, index) => {
            const isEditing = editingId === item.id;
            const thumbnailUrl = getOptimizedCloudinaryUrl(item.secure_url || item.storage_path, {
              width: 600,
              quality: "auto",
            });
            const framePref = getPrefForPhoto(item, index);
            const imgStyle = getFrameImageStyle(framePref);

            return (
              <motion.div
                key={item.id}
                layout
                initial={{ opacity: 0, scale: 0.95 }}
                animate={{ opacity: 1, scale: 1 }}
                exit={{ opacity: 0, scale: 0.9 }}
                className="p-3 rounded-2xl bg-white/95 border border-pink-100/90 shadow-sm flex flex-col justify-between gap-3 text-left relative overflow-hidden group hover:border-pink-300 transition-all"
              >
                {/* Photo Image Card (reflects live crop/zoom/caption preview!) */}
                <div className="relative aspect-[4/3] rounded-xl overflow-hidden bg-pink-50 border border-pink-100/70">
                  <img
                    src={thumbnailUrl}
                    alt={item.caption || `Memory ${index + 1}`}
                    loading="lazy"
                    style={imgStyle}
                    className="w-full h-full transition-transform duration-500"
                  />

                  {/* Ordering Index Badge */}
                  <div className="absolute top-2 left-2 px-2 py-0.5 rounded-full bg-black/60 backdrop-blur-md text-white text-[10px] font-mono font-medium">
                    #{index + 1}
                  </div>

                  {/* Overlay Caption Preview if creator selected Overlay mode */}
                  {framePref.captionStyle === "overlay" && item.caption && (
                    <div className="absolute inset-x-0 bottom-0 px-2.5 pt-5 pb-1.5 bg-gradient-to-t from-black/75 via-black/35 to-transparent pointer-events-none">
                      <p className="font-serif italic text-[11px] text-white line-clamp-1">
                        {item.caption}
                      </p>
                    </div>
                  )}

                  {/* Move Up/Down Controls Overlay */}
                  <div className="absolute top-2 right-2 flex items-center gap-1 bg-white/90 backdrop-blur-md rounded-lg p-0.5 shadow-sm">
                    <button
                      type="button"
                      disabled={index === 0 || isReordering}
                      onClick={() => moveItem(index, -1)}
                      title="Move earlier"
                      className="p-1 rounded hover:bg-pink-100 disabled:opacity-30 disabled:hover:bg-transparent text-gray-700 transition-colors cursor-pointer"
                    >
                      <ArrowUp className="w-3.5 h-3.5" />
                    </button>
                    <button
                      type="button"
                      disabled={index === safeMediaList.length - 1 || isReordering}
                      onClick={() => moveItem(index, 1)}
                      title="Move later"
                      className="p-1 rounded hover:bg-pink-100 disabled:opacity-30 disabled:hover:bg-transparent text-gray-700 transition-colors cursor-pointer"
                    >
                      <ArrowDown className="w-3.5 h-3.5" />
                    </button>
                  </div>

                  {/* Frame Preview & Adjust Button */}
                  <button
                    type="button"
                    onClick={() => setAdjustingIndex(index)}
                    title="Preview & adjust photo framing on album frame"
                    className="absolute bottom-2 right-2 inline-flex items-center gap-1 px-2.5 py-1 rounded-full bg-black/62 hover:bg-black/82 text-white backdrop-blur-md text-[10px] font-medium shadow-sm transition-all cursor-pointer"
                  >
                    <SlidersHorizontal className="w-3 h-3" />
                    <span>Frame</span>
                  </button>
                </div>

                {/* Caption & Controls */}
                <div className="space-y-2 flex-1 flex flex-col justify-between">
                  {isEditing ? (
                    <div className="space-y-2">
                      <input
                        type="text"
                        value={captionDraft}
                        placeholder="Memory caption..."
                        maxLength={250}
                        autoFocus
                        onChange={(e) => setCaptionDraft(e.target.value)}
                        onKeyDown={(e) => {
                          if (e.key === "Enter") saveCaption(item);
                          if (e.key === "Escape") cancelEditCaption();
                        }}
                        className="w-full px-2.5 py-1 text-xs rounded-lg border border-pink-300 focus:outline-none focus:ring-1 focus:ring-pink-500 text-gray-800"
                      />
                      <div className="flex items-center justify-end gap-1.5">
                        <button
                          type="button"
                          onClick={cancelEditCaption}
                          disabled={isSavingCaption}
                          className="px-2.5 py-1 text-[11px] rounded-md text-gray-500 hover:bg-gray-100 cursor-pointer"
                        >
                          Cancel
                        </button>
                        <button
                          type="button"
                          onClick={() => saveCaption(item)}
                          disabled={isSavingCaption}
                          className="inline-flex items-center gap-1 px-3 py-1 text-[11px] font-medium rounded-md bg-pink-600 hover:bg-pink-700 text-white shadow-sm cursor-pointer"
                        >
                          {isSavingCaption ? (
                            <Loader2 className="w-3 h-3 animate-spin" />
                          ) : (
                            <Check className="w-3 h-3" />
                          )}
                          <span>Save</span>
                        </button>
                      </div>
                    </div>
                  ) : (
                    <div className="flex items-start justify-between gap-2">
                      <p
                        onClick={() => startEditCaption(item)}
                        title="Click to edit caption"
                        className="text-xs text-gray-700 italic cursor-pointer hover:text-pink-600 transition-colors flex-1 line-clamp-2"
                      >
                        {item.caption || (
                          <span className="text-gray-400 font-light not-italic">
                            + Add a caption...
                          </span>
                        )}
                      </p>

                      <div className="flex items-center gap-1 flex-shrink-0">
                        <button
                          type="button"
                          onClick={() => startEditCaption(item)}
                          title="Edit caption"
                          className="p-1 text-gray-400 hover:text-pink-600 hover:bg-pink-50 rounded transition-colors cursor-pointer"
                        >
                          <Edit3 className="w-3.5 h-3.5" />
                        </button>
                        <button
                          type="button"
                          onClick={() => setDeleteCandidate(item)}
                          title="Delete photo"
                          className="p-1 text-gray-400 hover:text-rose-600 hover:bg-rose-50 rounded transition-colors cursor-pointer"
                        >
                          <Trash2 className="w-3.5 h-3.5" />
                        </button>
                      </div>
                    </div>
                  )}

                  {/* Format, Fit Status & Date */}
                  <div className="flex items-center justify-between text-[10px] text-gray-400 pt-1 border-t border-pink-50 font-mono">
                    <span>
                      {framePref.fit === "contain" ? "FULL" : "FILL"}
                      {framePref.zoom > 1 ? ` ${Math.round(framePref.zoom * 100)}%` : ""}
                      {" • "}
                      {framePref.captionStyle === "overlay" ? "OVER" : "FRAME"}
                    </span>
                    {item.created_at && (
                      <span className="font-sans flex items-center gap-1">
                        <Calendar className="w-2.5 h-2.5" />
                        {new Date(item.created_at).toLocaleDateString(undefined, {
                          month: "short",
                          day: "numeric",
                        })}
                      </span>
                    )}
                  </div>
                </div>
              </motion.div>
            );
          })}
        </AnimatePresence>
      </div>

      {/* Live Frame Preview & Crop/Zoom Adjuster Modal (Creator Studio) */}
      {adjustingItem && (
        <AlbumFrameAdjusterModal
          key={getPhotoKey(adjustingItem, adjustingIndex)}
          photo={adjustingItem}
          photoIndex={adjustingIndex}
          initialPref={getPrefForPhoto(adjustingItem, adjustingIndex)}
          material={material}
          accentGradient={accentGradient}
          isOpen={Boolean(adjustingItem)}
          onClose={() => setAdjustingIndex(null)}
          onSave={(nextPref) => handleSaveFramePref(adjustingIndex, nextPref)}
        />
      )}

      {/* Full Interactive Album Preview Modal (portaled cleanly to document.body) */}
      {typeof document !== "undefined" &&
        createPortal(
          <AnimatePresence>
            {showAlbumPreview && (
              <div className="fixed inset-0 z-[100] flex items-center justify-center p-2 sm:p-5">
                <motion.div
                  initial={{ opacity: 0 }}
                  animate={{ opacity: 1 }}
                  exit={{ opacity: 0 }}
                  onClick={() => setShowAlbumPreview(false)}
                  className="fixed inset-0 bg-black/68 backdrop-blur-sm"
                />
                <motion.div
                  initial={{ opacity: 0, scale: 0.96, y: 10 }}
                  animate={{ opacity: 1, scale: 1, y: 0 }}
                  exit={{ opacity: 0, scale: 0.96, y: 10 }}
                  transition={{ duration: 0.22, ease: "easeOut" }}
                  className={`relative z-10 w-full max-w-[1160px] max-h-[94vh] overflow-y-auto rounded-3xl bg-gradient-to-b ${themeConfig.bgGradient} border border-white/60 shadow-2xl`}
                >
                  <div className="sticky top-0 z-30 flex items-center justify-between px-5 py-3 border-b border-pink-100/60 bg-white/90">
                    <div className="flex items-center gap-2 text-gray-800">
                      <BookOpen className="w-4 h-4 text-pink-600" />
                      <span className="font-serif text-sm font-semibold">
                        Live Keepsake Album Preview · {recipientName}
                      </span>
                    </div>
                    <button
                      type="button"
                      onClick={() => setShowAlbumPreview(false)}
                      aria-label="Close album preview"
                      className="p-1.5 rounded-full hover:bg-pink-100 text-gray-600 hover:text-gray-900 transition-colors cursor-pointer"
                    >
                      <X className="w-5 h-5" />
                    </button>
                  </div>

                  <div className="px-2 sm:px-4 pb-4">
                    <MemoryGallery
                      key={`preview-${slug}`}
                      media={safeMediaList}
                      loading={false}
                      recipientName={recipientName}
                      themeConfig={themeConfig}
                      universeSlug={slug}
                    />
                  </div>
                </motion.div>
              </div>
            )}
          </AnimatePresence>,
          document.body
        )}

      {/* Destructive Delete Confirmation Modal (portaled cleanly to document.body) */}
      {typeof document !== "undefined" &&
        createPortal(
          <AnimatePresence>
            {deleteCandidate && (
              <div className="fixed inset-0 z-[105] flex items-center justify-center p-4">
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
