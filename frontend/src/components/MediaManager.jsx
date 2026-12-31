import { useState, useMemo, useEffect, useRef } from "react";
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
  BookOpen,
  X,
  Move,
  Maximize,
  Minimize,
  Type,
  ZoomIn,
  RotateCcw,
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
import MemoryGallery from "./MemoryGallery";

function getPhotoKey(item, idx) {
  return String(item?.id ?? item?.storage_path ?? idx);
}

/**
 * Direct-drag editable archival album frame card inside Creator Studio.
 * Upload → see the exact cream album frame with caption → drag photo to adjust → auto-saved!
 */
function EditableAlbumFrameCard({
  item,
  index,
  totalCount,
  slug,
  material,
  framePref,
  onPrefChange,
  isEditing,
  captionDraft,
  setCaptionDraft,
  isSavingCaption,
  onStartEdit,
  onCancelEdit,
  onSaveCaption,
  isReordering,
  onMove,
  onDelete,
}) {
  const frameRef = useRef(null);
  const dragRef = useRef(null);
  const [savedFlash, setSavedFlash] = useState(false);
  const savedTimerRef = useRef(null);

  const normalizedPref = normalizeFramePref(framePref);
  const imgStyle = getFrameImageStyle(normalizedPref);
  const thumbnailUrl = getOptimizedCloudinaryUrl(item.secure_url || item.storage_path, {
    width: 750,
    quality: "auto",
  });

  useEffect(() => {
    return () => {
      if (savedTimerRef.current) clearTimeout(savedTimerRef.current);
    };
  }, []);

  const flashSaved = () => {
    setSavedFlash(true);
    if (savedTimerRef.current) clearTimeout(savedTimerRef.current);
    savedTimerRef.current = setTimeout(() => setSavedFlash(false), 1200);
  };

  const commitPref = (nextPref, shouldFlash = true) => {
    onPrefChange(nextPref);
    if (shouldFlash) flashSaved();
  };

  const handlePointerDown = (e) => {
    e.preventDefault();
    frameRef.current?.setPointerCapture?.(e.pointerId);
    dragRef.current = {
      startX: e.clientX,
      startY: e.clientY,
      origPosX: normalizedPref.posX,
      origPosY: normalizedPref.posY,
      moved: false,
    };
  };

  const handlePointerMove = (e) => {
    if (!dragRef.current || !frameRef.current) return;
    const rect = frameRef.current.getBoundingClientRect();
    const dxPct = ((e.clientX - dragRef.current.startX) / Math.max(rect.width, 1)) * 100;
    const dyPct = ((e.clientY - dragRef.current.startY) / Math.max(rect.height, 1)) * 100;
    if (Math.abs(dxPct) > 0.5 || Math.abs(dyPct) > 0.5) {
      dragRef.current.moved = true;
    }
    const nextX = Math.max(0, Math.min(100, Math.round(dragRef.current.origPosX - dxPct)));
    const nextY = Math.max(0, Math.min(100, Math.round(dragRef.current.origPosY - dyPct)));
    onPrefChange({ ...normalizedPref, posX: nextX, posY: nextY });
  };

  const handlePointerUp = () => {
    if (!dragRef.current) return;
    if (dragRef.current.moved) {
      flashSaved();
    }
    dragRef.current = null;
  };

  const isOverlay = normalizedPref.captionStyle === "overlay";
  const isCustom =
    normalizedPref.fit !== DEFAULT_FRAME_PREF.fit ||
    normalizedPref.zoom !== DEFAULT_FRAME_PREF.zoom ||
    normalizedPref.posX !== DEFAULT_FRAME_PREF.posX ||
    normalizedPref.posY !== DEFAULT_FRAME_PREF.posY ||
    normalizedPref.captionStyle !== DEFAULT_FRAME_PREF.captionStyle;

  return (
    <motion.div
      key={`${slug}-${item.id}`}
      layout
      initial={{ opacity: 0, scale: 0.96 }}
      animate={{ opacity: 1, scale: 1 }}
      exit={{ opacity: 0, scale: 0.92 }}
      className={`rounded-2xl ${material.pageBg} border ${material.matBorder} p-3 shadow-[0_8px_24px_-12px_rgba(45,25,35,0.22)] flex flex-col gap-2.5 text-left`}
    >
      {/* Top Row: Index, Auto-Save Feedback, Reorder & Delete */}
      <div className="flex items-center justify-between gap-2">
        <div className="flex items-center gap-1.5">
          <span className={`px-2 py-0.5 rounded-full text-[10px] font-mono font-semibold bg-white border ${material.matBorder} ${material.inkPrimary}`}>
            #{index + 1}
          </span>
          <AnimatePresence>
            {savedFlash && (
              <motion.span
                initial={{ opacity: 0, scale: 0.9 }}
                animate={{ opacity: 1, scale: 1 }}
                exit={{ opacity: 0 }}
                className="inline-flex items-center gap-0.5 px-2 py-0.5 rounded-full text-[10px] font-medium bg-emerald-100 text-emerald-700"
              >
                <Check className="w-2.5 h-2.5" />
                Saved
              </motion.span>
            )}
          </AnimatePresence>
        </div>

        <div className="flex items-center gap-1">
          <button
            type="button"
            disabled={index === 0 || isReordering}
            onClick={() => onMove(index, -1)}
            title="Move earlier"
            className="p-1 rounded-md bg-white/80 hover:bg-white disabled:opacity-30 text-gray-700 border border-black/5 cursor-pointer"
          >
            <ArrowUp className="w-3 h-3" />
          </button>
          <button
            type="button"
            disabled={index === totalCount - 1 || isReordering}
            onClick={() => onMove(index, 1)}
            title="Move later"
            className="p-1 rounded-md bg-white/80 hover:bg-white disabled:opacity-30 text-gray-700 border border-black/5 cursor-pointer"
          >
            <ArrowDown className="w-3 h-3" />
          </button>
          <button
            type="button"
            onClick={() => onDelete(item)}
            title="Delete photo"
            className="p-1 rounded-md bg-white/80 hover:bg-rose-50 text-gray-400 hover:text-rose-600 border border-black/5 cursor-pointer"
          >
            <Trash2 className="w-3 h-3" />
          </button>
        </div>
      </div>

      {/* ACTUAL Cream Archival Album Frame (drag directly to frame & auto-save!) */}
      <div className={`${material.matBg} border ${material.matBorder} p-2 shadow-[0_4px_12px_rgba(32,18,26,0.1)]`}>
        <div
          ref={frameRef}
          onPointerDown={handlePointerDown}
          onPointerMove={handlePointerMove}
          onPointerUp={handlePointerUp}
          onPointerCancel={handlePointerUp}
          title="Drag inside the frame to adjust what part of the photo is shown"
          className="relative aspect-[4/3] w-full overflow-hidden bg-[#f2e9df] cursor-grab active:cursor-grabbing touch-none select-none"
        >
          <img
            src={thumbnailUrl}
            alt={item.caption || `Memory ${index + 1}`}
            loading="eager"
            decoding="async"
            draggable="false"
            style={imgStyle}
            className="absolute inset-0 w-full h-full pointer-events-none"
          />

          {/* Tiny Drag Hint Badge */}
          <div className="absolute top-1.5 right-1.5 inline-flex items-center gap-1 px-1.5 py-0.5 rounded-full bg-black/48 text-white text-[9px] font-medium backdrop-blur-sm pointer-events-none">
            <Move className="w-2.5 h-2.5" />
            <span>Drag</span>
          </div>

          {/* Overlay Caption Preview */}
          {isOverlay && (
            <div className="absolute inset-x-0 bottom-0 px-2 pt-5 pb-1.5 bg-gradient-to-t from-black/78 via-black/40 to-transparent pointer-events-none">
              <p className="font-serif italic text-[11px] text-white line-clamp-2 leading-tight">
                {item.caption || `Cherished memory #${index + 1}`}
              </p>
            </div>
          )}
        </div>

        {/* Classic On-Frame Caption (editable inline) */}
        {!isOverlay && (
          <div className="pt-2 pb-0.5 px-0.5">
            {isEditing ? (
              <div className="space-y-1.5">
                <input
                  type="text"
                  value={captionDraft}
                  placeholder="Write a caption for this frame..."
                  maxLength={250}
                  autoFocus
                  onChange={(e) => setCaptionDraft(e.target.value)}
                  onKeyDown={(e) => {
                    if (e.key === "Enter") onSaveCaption(item);
                    if (e.key === "Escape") onCancelEdit();
                  }}
                  className="w-full px-2 py-1 text-xs rounded-md border border-pink-300 bg-white focus:outline-none focus:ring-1 focus:ring-pink-400 text-gray-800"
                />
                <div className="flex items-center justify-end gap-1">
                  <button
                    type="button"
                    onClick={onCancelEdit}
                    disabled={isSavingCaption}
                    className="px-2 py-0.5 text-[10px] rounded text-gray-500 hover:bg-gray-100 cursor-pointer"
                  >
                    Cancel
                  </button>
                  <button
                    type="button"
                    onClick={() => onSaveCaption(item)}
                    disabled={isSavingCaption}
                    className="inline-flex items-center gap-1 px-2.5 py-0.5 text-[10px] font-medium rounded bg-pink-600 hover:bg-pink-700 text-white cursor-pointer"
                  >
                    {isSavingCaption ? <Loader2 className="w-2.5 h-2.5 animate-spin" /> : <Check className="w-2.5 h-2.5" />}
                    Save
                  </button>
                </div>
              </div>
            ) : (
              <div className="flex items-start justify-between gap-1.5">
                <p
                  onClick={() => onStartEdit(item)}
                  title="Click to edit caption"
                  className={`font-serif italic text-xs leading-snug line-clamp-2 flex-1 cursor-pointer hover:opacity-75 ${material.inkPrimary}`}
                >
                  {item.caption || (
                    <span className={`not-italic font-sans text-[11px] ${material.inkFaint}`}>
                      + Add caption on frame...
                    </span>
                  )}
                </p>
                <button
                  type="button"
                  onClick={() => onStartEdit(item)}
                  title="Edit caption"
                  className="p-0.5 text-gray-400 hover:text-pink-600 shrink-0 cursor-pointer"
                >
                  <Edit3 className="w-3 h-3" />
                </button>
              </div>
            )}
          </div>
        )}

        {/* Quick Caption Edit Button when in Overlay Mode */}
        {isOverlay && (
          <div className="pt-1.5 flex items-center justify-between gap-1.5">
            {isEditing ? (
              <div className="w-full space-y-1.5">
                <input
                  type="text"
                  value={captionDraft}
                  placeholder="Write a caption..."
                  maxLength={250}
                  autoFocus
                  onChange={(e) => setCaptionDraft(e.target.value)}
                  onKeyDown={(e) => {
                    if (e.key === "Enter") onSaveCaption(item);
                    if (e.key === "Escape") onCancelEdit();
                  }}
                  className="w-full px-2 py-1 text-xs rounded-md border border-pink-300 bg-white focus:outline-none text-gray-800"
                />
                <div className="flex justify-end gap-1">
                  <button type="button" onClick={onCancelEdit} className="px-2 py-0.5 text-[10px] text-gray-500 cursor-pointer">
                    Cancel
                  </button>
                  <button
                    type="button"
                    onClick={() => onSaveCaption(item)}
                    className="px-2.5 py-0.5 text-[10px] font-medium rounded bg-pink-600 text-white cursor-pointer"
                  >
                    Save
                  </button>
                </div>
              </div>
            ) : (
              <button
                type="button"
                onClick={() => onStartEdit(item)}
                className={`inline-flex items-center gap-1 text-[10px] ${material.inkMuted} hover:underline cursor-pointer`}
              >
                <Edit3 className="w-2.5 h-2.5" />
                <span>{item.caption ? "Edit caption" : "Add caption"}</span>
              </button>
            )}
          </div>
        )}
      </div>

      {/* Inline Frame Controls (Auto-Save Instantly!) */}
      <div className="space-y-1.5 pt-0.5">
        <div className="flex items-center justify-between gap-1.5">
          {/* Fill / Full Toggle */}
          <button
            type="button"
            onClick={() =>
              commitPref({
                ...normalizedPref,
                fit: normalizedPref.fit === "cover" ? "contain" : "cover",
              })
            }
            className="inline-flex items-center gap-1 px-2 py-1 rounded-lg bg-white border border-black/10 text-[10px] font-medium text-gray-700 hover:bg-gray-50 cursor-pointer"
          >
            {normalizedPref.fit === "cover" ? (
              <>
                <Minimize className="w-2.5 h-2.5" />
                <span>Fill</span>
              </>
            ) : (
              <>
                <Maximize className="w-2.5 h-2.5" />
                <span>Full</span>
              </>
            )}
          </button>

          {/* On Frame / Over Photo Caption Toggle */}
          <button
            type="button"
            onClick={() =>
              commitPref({
                ...normalizedPref,
                captionStyle: isOverlay ? "frame" : "overlay",
              })
            }
            className="inline-flex items-center gap-1 px-2 py-1 rounded-lg bg-white border border-black/10 text-[10px] font-medium text-gray-700 hover:bg-gray-50 cursor-pointer"
          >
            <Type className="w-2.5 h-2.5" />
            <span>{isOverlay ? "Over Photo" : "On Frame"}</span>
          </button>

          {isCustom && (
            <button
              type="button"
              onClick={() => commitPref(DEFAULT_FRAME_PREF)}
              title="Reset frame adjustment"
              className="p-1 rounded-lg text-gray-400 hover:text-gray-700 hover:bg-white cursor-pointer"
            >
              <RotateCcw className="w-3 h-3" />
            </button>
          )}
        </div>

        {/* Inline Zoom Slider */}
        <label className="flex items-center gap-2 text-[10px] text-gray-500">
          <ZoomIn className="w-3 h-3 shrink-0 opacity-75" />
          <input
            type="range"
            min={1}
            max={2.2}
            step={0.04}
            value={normalizedPref.zoom}
            onChange={(e) =>
              commitPref({ ...normalizedPref, zoom: parseFloat(e.target.value) }, false)
            }
            onMouseUp={flashSaved}
            onTouchEnd={flashSaved}
            aria-label={`Zoom for memory ${index + 1}`}
            className="flex-1 h-1 accent-[#5e2438] cursor-pointer"
          />
          <span className="font-mono w-8 text-right">{Math.round(normalizedPref.zoom * 100)}%</span>
        </label>

        {item.created_at && (
          <div className="flex items-center justify-end text-[9px] text-gray-400 pt-0.5">
            <span className="inline-flex items-center gap-1">
              <Calendar className="w-2.5 h-2.5" />
              {new Date(item.created_at).toLocaleDateString(undefined, {
                month: "short",
                day: "numeric",
                year: "numeric",
              })}
            </span>
          </div>
        )}
      </div>
    </motion.div>
  );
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
  const [showAlbumPreview, setShowAlbumPreview] = useState(false);
  const [framePrefsMap, setFramePrefsMap] = useState(() => loadFramePrefs(slug));

  const themeConfig = useMemo(() => getTheme(themeId), [themeId]);
  const material = useMemo(() => getAlbumMaterial(themeId), [themeId]);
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
    };
  }, [showAlbumPreview]);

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
      if (onMediaReordered) onMediaReordered(updated);
    } catch (err) {
      setActionError(err.message || "Failed to reorder photos");
    } finally {
      setIsReordering(false);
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
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2 px-1">
        <div className="flex items-center gap-2">
          <Sparkles className="w-4 h-4 text-pink-600" />
          <h4 className="text-xs font-semibold uppercase tracking-wider text-gray-700">
            Album Frames ({safeMediaList.length})
          </h4>
        </div>

        <div className="flex items-center gap-3 flex-wrap">
          <span className="text-[11px] text-gray-500">
            Drag directly on any frame to adjust • Auto-saves instantly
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

      {/* Grid of Direct-Drag Cream Album Frames (exact match to the album!) */}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4">
        <AnimatePresence>
          {safeMediaList.map((item, index) => (
            <EditableAlbumFrameCard
              key={item.id}
              item={item}
              index={index}
              totalCount={safeMediaList.length}
              slug={slug}
              material={material}
              framePref={getPrefForPhoto(item, index)}
              onPrefChange={(next) => handleSaveFramePref(index, next)}
              isEditing={editingId === item.id}
              captionDraft={captionDraft}
              setCaptionDraft={setCaptionDraft}
              isSavingCaption={isSavingCaption}
              onStartEdit={startEditCaption}
              onCancelEdit={cancelEditCaption}
              onSaveCaption={saveCaption}
              isReordering={isReordering}
              onMove={moveItem}
              onDelete={setDeleteCandidate}
            />
          ))}
        </AnimatePresence>
      </div>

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
                  <div className="sticky top-0 z-30 flex items-center justify-between px-5 py-3 border-b border-pink-100/60 bg-white/92">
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
