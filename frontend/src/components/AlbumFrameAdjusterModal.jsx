import { useState, useRef, useEffect } from "react";
import { createPortal } from "react-dom";
import { motion, AnimatePresence } from "framer-motion";
import {
  X,
  Maximize,
  Minimize,
  RotateCcw,
  Check,
  Move,
  ZoomIn,
  Type,
  Sparkles,
} from "lucide-react";
import { getOptimizedCloudinaryUrl } from "../config/mediaConfig";
import {
  DEFAULT_FRAME_PREF,
  normalizeFramePref,
  getFrameImageStyle,
} from "../utils/albumLayout";

/**
 * Interactive WYSIWYG modal where users can preview a photo WITH its caption
 * directly on the archival frame, drag to reposition the focal area, zoom in/out,
 * toggle Full Photo vs Fill Frame, and choose caption placement.
 */
export default function AlbumFrameAdjusterModal({
  photo,
  photoIndex = 0,
  initialPref,
  material,
  accentGradient = "from-pink-500 via-rose-500 to-purple-500",
  isOpen,
  onClose,
  onSave,
}) {
  const [draft, setDraft] = useState(() => normalizeFramePref(initialPref));
  const dragRef = useRef(null);
  const frameRef = useRef(null);

  useEffect(() => {
    if (!isOpen) return;
    const onKeyDown = (e) => {
      if (e.key === "Escape") onClose();
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [isOpen, onClose]);

  if (!isOpen || !photo) return null;

  const imgUrl = getOptimizedCloudinaryUrl(photo.secure_url || photo.storage_path, {
    width: 1400,
    quality: "auto",
  });
  const captionText = photo.caption || `Cherished memory #${photoIndex + 1}`;
  const imgStyle = getFrameImageStyle(draft);

  const handlePointerDown = (e) => {
    e.preventDefault();
    frameRef.current?.setPointerCapture?.(e.pointerId);
    dragRef.current = {
      startX: e.clientX,
      startY: e.clientY,
      origPosX: draft.posX,
      origPosY: draft.posY,
    };
  };

  const handlePointerMove = (e) => {
    if (!dragRef.current || !frameRef.current) return;
    const rect = frameRef.current.getBoundingClientRect();
    const dxPct = ((e.clientX - dragRef.current.startX) / Math.max(rect.width, 1)) * 100;
    const dyPct = ((e.clientY - dragRef.current.startY) / Math.max(rect.height, 1)) * 100;
    // Dragging photo right moves focal point left (natural grab feel)
    const nextX = Math.max(0, Math.min(100, Math.round(dragRef.current.origPosX - dxPct)));
    const nextY = Math.max(0, Math.min(100, Math.round(dragRef.current.origPosY - dyPct)));
    setDraft((prev) => ({ ...prev, posX: nextX, posY: nextY }));
  };

  const handlePointerUp = () => {
    dragRef.current = null;
  };

  const handleReset = () => {
    setDraft(normalizeFramePref(DEFAULT_FRAME_PREF));
  };

  const handleApply = () => {
    onSave(normalizeFramePref(draft));
    onClose();
  };

  if (typeof document === "undefined") return null;

  return createPortal(
    <AnimatePresence>
      <div className="fixed inset-0 z-[110] flex items-center justify-center p-3 sm:p-6">
        {/* Backdrop */}
        <motion.div
          initial={{ opacity: 0 }}
          animate={{ opacity: 1 }}
          exit={{ opacity: 0 }}
          onClick={onClose}
          className="fixed inset-0 bg-black/68 backdrop-blur-sm"
        />

        {/* Modal Card */}
        <motion.div
          initial={{ opacity: 0, scale: 0.95, y: 10 }}
          animate={{ opacity: 1, scale: 1, y: 0 }}
          exit={{ opacity: 0, scale: 0.95, y: 10 }}
          transition={{ duration: 0.2, ease: "easeOut" }}
          role="dialog"
          aria-modal="true"
          aria-label="Adjust photo framing and preview caption"
          className="relative z-10 w-full max-w-2xl max-h-[92vh] overflow-y-auto rounded-3xl bg-white border border-pink-100/80 shadow-2xl text-left"
        >
          {/* Header */}
          <div className="flex items-center justify-between px-5 py-4 border-b border-pink-100/80 sticky top-0 bg-white/90 backdrop-blur-md z-20">
            <div className="flex items-center gap-2">
              <Sparkles className="w-4 h-4 text-pink-600" />
              <div>
                <h3 className="font-serif text-base font-semibold text-gray-900 leading-tight">
                  Preview &amp; Adjust Frame
                </h3>
                <p className="text-[11px] text-gray-500">
                  Memory #{photoIndex + 1} · Drag inside photo or use sliders to frame
                </p>
              </div>
            </div>

            <button
              type="button"
              onClick={onClose}
              aria-label="Close frame adjuster"
              className="p-1.5 rounded-full hover:bg-pink-100 text-gray-500 hover:text-gray-900 transition-colors cursor-pointer"
            >
              <X className="w-5 h-5" />
            </button>
          </div>

          <div className="p-5 sm:p-6 space-y-5">
            {/* Live WYSIWYG Album Frame Preview */}
            <div className="rounded-2xl p-4 sm:p-6 bg-gradient-to-br from-[#f6eff2] via-[#faf7f8] to-[#f1ecf7] border border-pink-100/80 shadow-inner flex justify-center">
              <div
                className={`w-full max-w-md ${material?.matBg || "bg-white"} border ${
                  material?.matBorder || "border-[#ebe4de]"
                } p-3 sm:p-3.5 shadow-[0_18px_40px_-14px_rgba(32,18,26,0.28)]`}
              >
                <div
                  ref={frameRef}
                  onPointerDown={handlePointerDown}
                  onPointerMove={handlePointerMove}
                  onPointerUp={handlePointerUp}
                  onPointerCancel={handlePointerUp}
                  className={`relative w-full aspect-[4/3] overflow-hidden cursor-grab active:cursor-grabbing touch-none select-none ${
                    material?.isDark ? "bg-[#140f20]" : "bg-[#f3ece8]"
                  }`}
                >
                  <img
                    src={imgUrl}
                    alt={captionText}
                    loading="eager"
                    decoding="async"
                    draggable="false"
                    style={imgStyle}
                    className="absolute inset-0 w-full h-full pointer-events-none transition-[transform,object-position] duration-75"
                  />

                  {/* Subtle Drag Hint Chip */}
                  <div className="absolute top-2.5 right-2.5 inline-flex items-center gap-1 px-2 py-0.5 rounded-full bg-black/45 backdrop-blur-sm text-white text-[10px] font-medium pointer-events-none">
                    <Move className="w-3 h-3" />
                    <span>Drag</span>
                  </div>

                  {/* Overlay Caption Mode Preview */}
                  {draft.captionStyle === "overlay" && (
                    <div className="absolute inset-x-0 bottom-0 px-3 pt-6 pb-2.5 bg-gradient-to-t from-black/75 via-black/40 to-transparent pointer-events-none">
                      <p className="font-serif italic text-sm text-white drop-shadow-sm leading-snug">
                        {captionText}
                      </p>
                    </div>
                  )}
                </div>

                {/* Classic On-Frame Archival Caption */}
                {draft.captionStyle === "frame" && (
                  <div className="pt-3 pb-1 px-1 text-center">
                    <p
                      className={`font-serif italic text-sm sm:text-base leading-snug ${
                        material?.inkPrimary || "text-[#35222a]"
                      }`}
                    >
                      {captionText}
                    </p>
                  </div>
                )}
              </div>
            </div>

            {/* Adjustment Controls */}
            <div className="space-y-4">
              {/* Fit Mode + Caption Placement */}
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div className="space-y-1.5">
                  <span className="text-[11px] font-semibold uppercase tracking-wider text-gray-500 flex items-center gap-1.5">
                    <Maximize className="w-3 h-3 text-pink-500" />
                    Photo Fit
                  </span>
                  <div className="grid grid-cols-2 gap-1.5 p-1 rounded-xl bg-pink-50/70 border border-pink-100">
                    <button
                      type="button"
                      onClick={() => setDraft((prev) => ({ ...prev, fit: "cover" }))}
                      className={`inline-flex items-center justify-center gap-1.5 py-1.5 px-2.5 rounded-lg text-xs font-medium transition-all cursor-pointer ${
                        draft.fit === "cover"
                          ? "bg-white text-pink-700 shadow-sm border border-pink-200/70"
                          : "text-gray-600 hover:text-gray-900"
                      }`}
                    >
                      <Maximize className="w-3 h-3" />
                      <span>Fill Frame</span>
                    </button>
                    <button
                      type="button"
                      onClick={() => setDraft((prev) => ({ ...prev, fit: "contain" }))}
                      className={`inline-flex items-center justify-center gap-1.5 py-1.5 px-2.5 rounded-lg text-xs font-medium transition-all cursor-pointer ${
                        draft.fit === "contain"
                          ? "bg-white text-pink-700 shadow-sm border border-pink-200/70"
                          : "text-gray-600 hover:text-gray-900"
                      }`}
                    >
                      <Minimize className="w-3 h-3" />
                      <span>Full Photo</span>
                    </button>
                  </div>
                </div>

                <div className="space-y-1.5">
                  <span className="text-[11px] font-semibold uppercase tracking-wider text-gray-500 flex items-center gap-1.5">
                    <Type className="w-3 h-3 text-pink-500" />
                    Caption Placement
                  </span>
                  <div className="grid grid-cols-2 gap-1.5 p-1 rounded-xl bg-pink-50/70 border border-pink-100">
                    <button
                      type="button"
                      onClick={() => setDraft((prev) => ({ ...prev, captionStyle: "frame" }))}
                      className={`py-1.5 px-2.5 rounded-lg text-xs font-medium transition-all cursor-pointer ${
                        draft.captionStyle === "frame"
                          ? "bg-white text-pink-700 shadow-sm border border-pink-200/70"
                          : "text-gray-600 hover:text-gray-900"
                      }`}
                    >
                      On Frame
                    </button>
                    <button
                      type="button"
                      onClick={() => setDraft((prev) => ({ ...prev, captionStyle: "overlay" }))}
                      className={`py-1.5 px-2.5 rounded-lg text-xs font-medium transition-all cursor-pointer ${
                        draft.captionStyle === "overlay"
                          ? "bg-white text-pink-700 shadow-sm border border-pink-200/70"
                          : "text-gray-600 hover:text-gray-900"
                      }`}
                    >
                      Over Photo
                    </button>
                  </div>
                </div>
              </div>

              {/* Zoom Slider */}
              <label className="block space-y-1.5">
                <div className="flex items-center justify-between text-xs">
                  <span className="font-medium text-gray-700 flex items-center gap-1.5">
                    <ZoomIn className="w-3.5 h-3.5 text-pink-500" />
                    Zoom (how much photo is shown)
                  </span>
                  <span className="font-mono text-[11px] text-pink-700 bg-pink-50 px-2 py-0.5 rounded-full">
                    {Math.round(draft.zoom * 100)}%
                  </span>
                </div>
                <input
                  type="range"
                  min={1}
                  max={2.2}
                  step={0.02}
                  value={draft.zoom}
                  onChange={(e) =>
                    setDraft((prev) => ({ ...prev, zoom: parseFloat(e.target.value) }))
                  }
                  className="w-full accent-pink-500 cursor-pointer"
                />
              </label>

              {/* Horizontal & Vertical Focus Sliders */}
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                <label className="block space-y-1">
                  <div className="flex items-center justify-between text-[11px] text-gray-600">
                    <span>Left ↔ Right</span>
                    <span className="font-mono">{draft.posX}%</span>
                  </div>
                  <input
                    type="range"
                    min={0}
                    max={100}
                    step={1}
                    value={draft.posX}
                    onChange={(e) =>
                      setDraft((prev) => ({ ...prev, posX: parseInt(e.target.value, 10) }))
                    }
                    className="w-full accent-pink-500 cursor-pointer"
                  />
                </label>

                <label className="block space-y-1">
                  <div className="flex items-center justify-between text-[11px] text-gray-600">
                    <span>Top ↕ Bottom</span>
                    <span className="font-mono">{draft.posY}%</span>
                  </div>
                  <input
                    type="range"
                    min={0}
                    max={100}
                    step={1}
                    value={draft.posY}
                    onChange={(e) =>
                      setDraft((prev) => ({ ...prev, posY: parseInt(e.target.value, 10) }))
                    }
                    className="w-full accent-pink-500 cursor-pointer"
                  />
                </label>
              </div>
            </div>

            {/* Action Footer */}
            <div className="pt-2 border-t border-pink-100/80 flex items-center justify-between gap-3 flex-wrap">
              <button
                type="button"
                onClick={handleReset}
                className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-full text-xs font-medium text-gray-600 hover:text-gray-900 hover:bg-gray-100 transition-colors cursor-pointer"
              >
                <RotateCcw className="w-3.5 h-3.5" />
                <span>Reset</span>
              </button>

              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={onClose}
                  className="px-4 py-2 rounded-full text-xs font-medium text-gray-600 hover:bg-gray-100 transition-colors cursor-pointer"
                >
                  Cancel
                </button>
                <button
                  type="button"
                  onClick={handleApply}
                  className={`inline-flex items-center gap-1.5 px-5 py-2 rounded-full text-xs font-semibold text-white bg-gradient-to-r ${accentGradient} shadow-md shadow-pink-500/20 hover:opacity-95 transition-all cursor-pointer`}
                >
                  <Check className="w-3.5 h-3.5" />
                  <span>Apply to Frame</span>
                </button>
              </div>
            </div>
          </div>
        </motion.div>
      </div>
    </AnimatePresence>,
    document.body
  );
}
