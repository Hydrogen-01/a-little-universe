import { useState, useEffect, useCallback, useMemo, useRef } from "react";
import { createPortal } from "react-dom";
import { motion, AnimatePresence, useReducedMotion } from "framer-motion";
import {
  Sparkles,
  Heart,
  ChevronLeft,
  ChevronRight,
  X,
  Calendar,
  BookOpen,
  LayoutGrid,
  Volume2,
  VolumeX,
  Maximize2,
  SlidersHorizontal,
  Maximize,
  Minimize,
  Check,
  Move,
  Type,
  RotateCcw,
  ZoomIn,
  ZoomOut,
  ArrowLeftRight,
} from "lucide-react";
import { getOptimizedCloudinaryUrl } from "../config/mediaConfig";
import { albumSound } from "../utils/albumSound";
import {
  buildAlbumSpreads,
  getStackThickness,
  formatSpreadRange,
  getAlbumMaterial,
  DEFAULT_FRAME_PREF,
  normalizeFramePref,
  getFrameImageStyle,
  loadFramePrefs,
  saveFramePrefs,
} from "../utils/albumLayout";
import AlbumFrameAdjusterModal from "./AlbumFrameAdjusterModal";

const pageTurnAudio = albumSound;

function formatMemoryDate(dateStr) {
  if (!dateStr) return "";
  try {
    return new Date(dateStr).toLocaleDateString(undefined, {
      month: "long",
      day: "numeric",
      year: "numeric",
    });
  } catch {
    return "";
  }
}

function getPhotoKey(photo, fallbackIndex) {
  return String(photo?.id ?? photo?.storage_path ?? fallbackIndex);
}

/**
 * Single archival matted photograph tile used inside album spreads & mobile pages.
 * In `editable` mode (inside Creator Studio's Preview & Frame Album modal),
 * users drag directly on this EXACT final frame to adjust & auto-save!
 */
function AlbumPhotoFrame({
  entry,
  recipientName,
  material,
  framePref,
  onSelect,
  onUpdatePref,
  editable = false,
  swapEnabled = false,
  isSwapSource = false,
  isDropTarget = false,
  onSwapPointerDown,
  variant = "compact", // "hero" | "wide" | "compact" | "split"
  width = 900,
}) {
  const { photo, photoIndex } = entry;
  const imgUrl = getOptimizedCloudinaryUrl(
    photo.secure_url || photo.storage_path,
    { width, quality: "auto" }
  );
  const formattedDate = formatMemoryDate(photo.created_at);
  const normalizedPref = normalizeFramePref(framePref);
  const imgStyle = getFrameImageStyle(normalizedPref);
  const isOverlayCaption = normalizedPref.captionStyle === "overlay";
  const captionText = photo.caption || `Cherished memory #${photoIndex + 1}`;
  const altText = photo.caption || `Memory of ${recipientName} #${photoIndex + 1}`;

  const viewportRef = useRef(null);
  const dragRef = useRef(null);
  const savedTimerRef = useRef(null);
  const [savedFlash, setSavedFlash] = useState(false);

  useEffect(() => {
    return () => {
      if (savedTimerRef.current) clearTimeout(savedTimerRef.current);
    };
  }, []);

  const flashSaved = () => {
    setSavedFlash(true);
    if (savedTimerRef.current) clearTimeout(savedTimerRef.current);
    savedTimerRef.current = setTimeout(() => setSavedFlash(false), 1100);
  };

  const commitPref = (nextPref) => {
    if (!onUpdatePref) return;
    onUpdatePref(photoIndex, nextPref);
    flashSaved();
  };

  const handlePointerDown = (e) => {
    if (!editable || !onUpdatePref) return;
    e.preventDefault();
    e.stopPropagation();
    viewportRef.current?.setPointerCapture?.(e.pointerId);
    dragRef.current = {
      startX: e.clientX,
      startY: e.clientY,
      origPosX: normalizedPref.posX,
      origPosY: normalizedPref.posY,
      moved: false,
    };
  };

  const handlePointerMove = (e) => {
    if (!dragRef.current || !viewportRef.current || !onUpdatePref) return;
    e.stopPropagation();
    const rect = viewportRef.current.getBoundingClientRect();
    const dxPct = ((e.clientX - dragRef.current.startX) / Math.max(rect.width, 1)) * 100;
    const dyPct = ((e.clientY - dragRef.current.startY) / Math.max(rect.height, 1)) * 100;
    if (Math.abs(dxPct) > 0.4 || Math.abs(dyPct) > 0.4) {
      dragRef.current.moved = true;
    }
    const nextX = Math.max(0, Math.min(100, Math.round(dragRef.current.origPosX - dxPct)));
    const nextY = Math.max(0, Math.min(100, Math.round(dragRef.current.origPosY - dyPct)));
    onUpdatePref(photoIndex, { ...normalizedPref, posX: nextX, posY: nextY });
  };

  const handlePointerUp = (e) => {
    if (!dragRef.current) return;
    e.stopPropagation();
    if (dragRef.current.moved) {
      flashSaved();
    }
    dragRef.current = null;
  };

  // Native non-passive wheel listener so scrolling on a photo zooms ONLY
  // the photo and NEVER scrolls the page or modal behind it!
  const latestStateRef = useRef({
    pref: normalizedPref,
    onUpdatePref,
    photoIndex,
    editable,
  });

  useEffect(() => {
    latestStateRef.current = {
      pref: normalizedPref,
      onUpdatePref,
      photoIndex,
      editable,
    };
  }, [normalizedPref, onUpdatePref, photoIndex, editable]);

  useEffect(() => {
    const el = viewportRef.current;
    if (!el || !editable) return;

    const handleNativeWheel = (e) => {
      const { pref, onUpdatePref: updateFn, photoIndex: idx } = latestStateRef.current;
      if (!updateFn) return;
      e.preventDefault();
      e.stopPropagation();
      const delta = e.deltaY < 0 ? 0.08 : -0.08;
      const nextZoom = Math.max(
        1,
        Math.min(2.2, Math.round((pref.zoom + delta) * 100) / 100)
      );
      if (nextZoom !== pref.zoom) {
        updateFn(idx, { ...pref, zoom: nextZoom });
        setSavedFlash(true);
        if (savedTimerRef.current) clearTimeout(savedTimerRef.current);
        savedTimerRef.current = setTimeout(() => setSavedFlash(false), 1100);
      }
    };

    el.addEventListener("wheel", handleNativeWheel, { passive: false });
    return () => {
      el.removeEventListener("wheel", handleNativeWheel);
    };
  }, [editable]);

  // Double-click toggles quick 100% ↔ 150% zoom
  const handleDoubleClick = (e) => {
    if (!editable || !onUpdatePref) return;
    e.preventDefault();
    e.stopPropagation();
    const nextZoom = normalizedPref.zoom > 1.1 ? 1 : 1.5;
    commitPref({ ...normalizedPref, zoom: nextZoom });
  };

  const isCustom =
    normalizedPref.fit !== DEFAULT_FRAME_PREF.fit ||
    normalizedPref.zoom !== DEFAULT_FRAME_PREF.zoom ||
    normalizedPref.posX !== DEFAULT_FRAME_PREF.posX ||
    normalizedPref.posY !== DEFAULT_FRAME_PREF.posY ||
    normalizedPref.captionStyle !== DEFAULT_FRAME_PREF.captionStyle;

  return (
    <div
      data-album-photo-index={photoIndex}
      className={`group relative w-full h-full flex flex-col text-left ${material.matBg} border-2 ${isDropTarget
          ? "border-amber-500 ring-2 ring-amber-400 scale-[1.02] border-dashed"
          : isSwapSource
            ? "border-pink-500 ring-2 ring-pink-400/85 opacity-80"
            : `${material.matBorder} border`
        } p-2 sm:p-2.5 shadow-[0_3px_12px_rgba(32,18,26,0.12)] hover:shadow-[0_10px_24px_rgba(32,18,26,0.18)] transition-all duration-150 overflow-hidden`}
    >
      {/* Photo Viewport: Directly draggable + wheel-zoomable (page scroll locked!) */}
      {editable ? (
        <div
          ref={viewportRef}
          onPointerDown={handlePointerDown}
          onPointerMove={handlePointerMove}
          onPointerUp={handlePointerUp}
          onPointerCancel={handlePointerUp}
          onDoubleClick={handleDoubleClick}
          title="Drag to move • Scroll or use slider to zoom • Double-click for quick zoom (auto-saves)"
          className="relative block w-full flex-1 min-h-0 overflow-hidden cursor-grab active:cursor-grabbing touch-none select-none overscroll-contain bg-[#ede4d8]"
        >
          <img
            src={imgUrl}
            alt={altText}
            loading="eager"
            decoding="async"
            draggable="false"
            style={imgStyle}
            className="absolute inset-0 w-full h-full pointer-events-none"
          />

          {/* Overlay Caption Mode */}
          {isOverlayCaption && (
            <div className="absolute inset-x-0 bottom-0 px-2.5 pt-6 pb-8 bg-gradient-to-t from-black/88 via-black/58 to-transparent text-left pointer-events-none">
              <p
                className={`font-serif font-semibold italic text-white drop-shadow ${variant === "hero"
                    ? "text-sm sm:text-[15px] leading-snug line-clamp-2"
                    : "text-[11px] sm:text-xs leading-tight line-clamp-2"
                  }`}
              >
                {captionText}
              </p>
            </div>
          )}

          {/* Top-left: Swap/Reorder handle (drag or click to swap between ANY frames!) + Saved indicator */}
          <div className="absolute top-1.5 left-1.5 z-20 flex items-center gap-1">
            {swapEnabled && (
              <button
                type="button"
                onPointerDown={(e) => {
                  e.preventDefault();
                  e.stopPropagation();
                  onSwapPointerDown?.(e, photoIndex);
                }}
                title="Drag onto another frame (or click two frames) to swap photos"
                aria-label={`Drag or click to swap photo #${photoIndex + 1} with another frame`}
                className={`inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[9px] font-semibold shadow-sm cursor-grab active:cursor-grabbing touch-none select-none transition-colors ${isSwapSource
                    ? "bg-pink-600 text-white"
                    : "bg-black/72 hover:bg-amber-600 text-white backdrop-blur-sm"
                  }`}
              >
                <ArrowLeftRight className="w-2.5 h-2.5" />
                <span>#{photoIndex + 1}</span>
              </button>
            )}

            {savedFlash ? (
              <span className="inline-flex items-center gap-0.5 px-2 py-0.5 rounded-full bg-emerald-600/95 text-white text-[9px] font-semibold shadow-sm pointer-events-none">
                <Check className="w-2.5 h-2.5" />
                Saved · {Math.round(normalizedPref.zoom * 100)}%
              </span>
            ) : (
              <span className="inline-flex items-center gap-1 px-1.5 py-0.5 rounded-full bg-black/58 text-white text-[9px] font-medium backdrop-blur-sm pointer-events-none">
                <Move className="w-2.5 h-2.5" />
                {Math.round(normalizedPref.zoom * 100)}%
              </span>
            )}
          </div>

          {/* Expand to Lightbox icon */}
          <button
            type="button"
            onPointerDown={(e) => e.stopPropagation()}
            onClick={(e) => {
              e.stopPropagation();
              onSelect(photoIndex);
            }}
            aria-label={`Open full preview of memory ${photoIndex + 1}`}
            title="View full photo"
            className="absolute top-1.5 right-1.5 w-6 h-6 rounded-full bg-black/60 hover:bg-black/85 text-white flex items-center justify-center cursor-pointer transition-colors"
          >
            <Maximize2 className="w-3 h-3" />
          </button>

          {/* Always-visible compact Zoom + Frame controls bar */}
          <div
            onPointerDown={(e) => e.stopPropagation()}
            onClick={(e) => e.stopPropagation()}
            className="absolute inset-x-1.5 bottom-1.5 z-20 flex items-center gap-1 px-2 py-1 rounded-full bg-black/74 text-white backdrop-blur-md shadow-md"
          >
            <button
              type="button"
              onClick={() =>
                commitPref({
                  ...normalizedPref,
                  fit: normalizedPref.fit === "cover" ? "contain" : "cover",
                })
              }
              title={normalizedPref.fit === "cover" ? "Show Full Photo" : "Fill Frame"}
              className="p-0.5 rounded-full hover:bg-white/20 cursor-pointer shrink-0"
            >
              {normalizedPref.fit === "cover" ? (
                <Minimize className="w-3 h-3" />
              ) : (
                <Maximize className="w-3 h-3" />
              )}
            </button>

            <button
              type="button"
              onClick={() =>
                commitPref({
                  ...normalizedPref,
                  zoom: Math.max(1, Math.round((normalizedPref.zoom - 0.15) * 100) / 100),
                })
              }
              title="Zoom out"
              aria-label="Zoom out"
              className="p-0.5 rounded-full hover:bg-white/20 cursor-pointer shrink-0"
            >
              <ZoomOut className="w-3 h-3" />
            </button>

            <input
              type="range"
              min={1}
              max={2.2}
              step={0.02}
              value={normalizedPref.zoom}
              onChange={(e) =>
                onUpdatePref?.(photoIndex, {
                  ...normalizedPref,
                  zoom: parseFloat(e.target.value),
                })
              }
              onMouseUp={flashSaved}
              onTouchEnd={flashSaved}
              aria-label={`Zoom level for memory ${photoIndex + 1}`}
              className="flex-1 min-w-[36px] h-1 accent-amber-300 cursor-pointer"
            />

            <button
              type="button"
              onClick={() =>
                commitPref({
                  ...normalizedPref,
                  zoom: Math.min(2.2, Math.round((normalizedPref.zoom + 0.15) * 100) / 100),
                })
              }
              title="Zoom in"
              aria-label="Zoom in"
              className="p-0.5 rounded-full hover:bg-white/20 cursor-pointer shrink-0"
            >
              <ZoomIn className="w-3 h-3" />
            </button>

            <button
              type="button"
              onClick={() =>
                commitPref({
                  ...normalizedPref,
                  captionStyle: isOverlayCaption ? "frame" : "overlay",
                })
              }
              title={isOverlayCaption ? "Place caption on white frame" : "Place caption over photo"}
              className="p-0.5 rounded-full hover:bg-white/20 cursor-pointer shrink-0"
            >
              <Type className="w-3 h-3" />
            </button>

            {isCustom && (
              <button
                type="button"
                onClick={() => commitPref(DEFAULT_FRAME_PREF)}
                title="Reset framing"
                className="p-0.5 rounded-full hover:bg-white/20 cursor-pointer text-amber-200 shrink-0"
              >
                <RotateCcw className="w-3 h-3" />
              </button>
            )}
          </div>
        </div>
      ) : (
        <button
          type="button"
          onClick={() => onSelect(photoIndex)}
          aria-label={`View memory ${photoIndex + 1}${photo.caption ? `: ${photo.caption}` : ""}`}
          className="relative block w-full flex-1 min-h-0 overflow-hidden cursor-pointer focus:outline-none focus-visible:ring-2 focus-visible:ring-pink-400/80 bg-[#ede4d8]"
        >
          <img
            src={imgUrl}
            alt={altText}
            loading="eager"
            decoding="async"
            draggable="false"
            style={imgStyle}
            className="absolute inset-0 w-full h-full transition-transform duration-300 ease-out"
          />

          {/* Overlay Caption Mode */}
          {isOverlayCaption && (
            <div className="absolute inset-x-0 bottom-0 px-2.5 pt-6 pb-2 bg-gradient-to-t from-black/82 via-black/48 to-transparent text-left pointer-events-none">
              <p
                className={`font-serif font-medium italic text-white drop-shadow ${variant === "hero"
                    ? "text-sm sm:text-[15px] leading-snug line-clamp-2"
                    : "text-[11px] sm:text-xs leading-tight line-clamp-2"
                  }`}
              >
                {captionText}
              </p>
            </div>
          )}

          {/* Subtle Zoom Indicator on Hover */}
          <div className="absolute top-2 right-2 w-7 h-7 rounded-full bg-black/52 text-white flex items-center justify-center opacity-0 group-hover:opacity-100 transition-opacity duration-200 pointer-events-none">
            <Maximize2 className="w-3.5 h-3.5" />
          </div>

          {/* Tiny Index Stamp */}
          <div className="absolute top-2 left-2 px-2 py-0.5 rounded-full bg-black/52 text-white text-[9px] font-mono tracking-wider opacity-0 group-hover:opacity-100 transition-opacity duration-200 pointer-events-none">
            #{photoIndex + 1}
          </div>
        </button>
      )}

      {/* High-Contrast Archival Caption Strip ON the frame */}
      {!isOverlayCaption && (
        <div
          className={`${variant === "hero" ? "pt-2.5 pb-1 px-1" : "pt-1.5 pb-0.5 px-0.5"
            } flex flex-col justify-center gap-0.5 shrink-0`}
        >
          <p
            className={`font-serif font-semibold italic ${material.inkPrimary} ${variant === "hero"
                ? "text-sm sm:text-base leading-snug line-clamp-2"
                : "text-xs leading-tight line-clamp-1"
              }`}
          >
            {captionText}
          </p>

          {variant === "hero" && formattedDate && (
            <div className={`flex items-center gap-1 text-[10px] ${material.inkFaint} font-sans tracking-wide`}>
              <Calendar className="w-2.5 h-2.5 opacity-80" />
              <span>{formattedDate}</span>
            </div>
          )}
        </div>
      )}
    </div>
  );
}

/**
 * Renders one side (left or right page) of an open physical album spread.
 */
function AlbumPageContent({
  page,
  side,
  recipientName,
  material,
  getEffectivePref,
  onSelectPhoto,
  onUpdatePref,
  editable = false,
  swapProps = {},
  spreadNumber,
  totalSpreads,
}) {
  const pageNum = side === "left" ? spreadNumber * 2 - 1 : spreadNumber * 2;
  if (!page) return null;

  const getFrameSwapProps = (entry) => ({
    swapEnabled: Boolean(swapProps.enabled),
    isSwapSource: swapProps.sourceIndex === entry.photoIndex,
    isDropTarget: swapProps.dropTargetIndex === entry.photoIndex,
    onSwapPointerDown: swapProps.onPointerDown,
  });

  return (
    <div
      className={`relative w-full h-full flex flex-col justify-between p-4 sm:p-6 lg:p-7 bg-gradient-to-br ${material.pageSurface} album-page-paper select-none`}
    >
      {/* Page Content Area */}
      <div className="relative z-10 flex-1 min-h-0 flex flex-col">
        {page.layout === "collage-3" && (
          <div className="h-full grid grid-rows-[minmax(0,1.35fr)_minmax(0,1fr)] gap-3 min-h-0">
            <div className="min-h-0 flex">
              <AlbumPhotoFrame
                entry={page.items[0]}
                recipientName={recipientName}
                material={material}
                framePref={getEffectivePref(page.items[0].photo, page.items[0].photoIndex)}
                onSelect={onSelectPhoto}
                onUpdatePref={onUpdatePref}
                editable={editable}
                {...getFrameSwapProps(page.items[0])}
                variant="wide"
                width={900}
              />
            </div>

            <div className="min-h-0 grid grid-cols-2 gap-3">
              {page.items.slice(1, 3).map((entry) => (
                <div key={entry.photo.id ?? entry.photoIndex} className="min-h-0 flex">
                  <AlbumPhotoFrame
                    entry={entry}
                    recipientName={recipientName}
                    material={material}
                    framePref={getEffectivePref(entry.photo, entry.photoIndex)}
                    onSelect={onSelectPhoto}
                    onUpdatePref={onUpdatePref}
                    editable={editable}
                    {...getFrameSwapProps(entry)}
                    variant="compact"
                    width={650}
                  />
                </div>
              ))}
            </div>
          </div>
        )}

        {page.layout === "split-2" && (
          <div className="h-full grid grid-rows-2 gap-3 min-h-0">
            {page.items.map((entry) => (
              <div key={entry.photo.id ?? entry.photoIndex} className="min-h-0 flex">
                <AlbumPhotoFrame
                  entry={entry}
                  recipientName={recipientName}
                  material={material}
                  framePref={getEffectivePref(entry.photo, entry.photoIndex)}
                  onSelect={onSelectPhoto}
                  onUpdatePref={onUpdatePref}
                  editable={editable}
                  {...getFrameSwapProps(entry)}
                  variant="split"
                  width={900}
                />
              </div>
            ))}
          </div>
        )}

        {page.layout === "hero-1" && (
          <div className="h-full flex flex-col justify-center min-h-0">
            <AlbumPhotoFrame
              entry={page.items[0]}
              recipientName={recipientName}
              material={material}
              framePref={getEffectivePref(page.items[0].photo, page.items[0].photoIndex)}
              onSelect={onSelectPhoto}
              onUpdatePref={onUpdatePref}
              editable={editable}
              {...getFrameSwapProps(page.items[0])}
              variant="hero"
              width={1200}
            />
          </div>
        )}

        {(page.layout === "dedication" || page.layout === "closing") && (
          <div className="h-full flex flex-col items-center justify-center text-center px-4 sm:px-8 space-y-5">
            <div className={`w-12 h-[1.5px] ${material.accentLine} rounded-full`} />
            <div className="space-y-2.5">
              <p className={`text-[11px] font-semibold uppercase tracking-[0.26em] font-sans ${material.inkMuted}`}>
                {page.layout === "dedication" ? "Keepsake Album" : "Always & Forever"}
              </p>
              <h3 className={`text-2xl sm:text-3xl font-serif italic font-semibold ${material.inkPrimary}`}>
                {page.layout === "dedication"
                  ? `Moments with ${recipientName}`
                  : "More Memories Ahead"}
              </h3>
              <p className={`text-xs sm:text-sm font-serif font-medium ${material.inkMuted} leading-relaxed max-w-xs mx-auto`}>
                {page.layout === "dedication"
                  ? "A single cherished frame held carefully in ink and light — may many more pages follow."
                  : "Every captured smile becomes a permanent constellation in this little universe."}
              </p>
            </div>
            <Heart className={`w-4 h-4 ${material.accentText} fill-current opacity-85`} />
            <div className={`w-12 h-[1.5px] ${material.accentLine} rounded-full`} />
          </div>
        )}
      </div>

      {/* High-Contrast Printed Folio Page Footer */}
      <div
        className={`relative z-10 pt-2.5 flex items-center ${side === "left" ? "justify-between" : "justify-between flex-row-reverse"
          } text-[11px] font-serif font-semibold tracking-widest ${material.inkMuted}`}
      >
        <span>{String(pageNum).padStart(2, "0")}</span>
        <span className="uppercase tracking-[0.2em] text-[10px] font-sans font-medium">
          {side === "left" ? recipientName : `${spreadNumber}/${totalSpreads}`}
        </span>
      </div>
    </div>
  );
}

/**
 * Realistic closed hardcover keepsake photo album cover with recessed preview
 * cameo window showing the first photograph + caption directly on its frame.
 */
/**
 * Vintage antique filigree brass corner bracket for the ring-bound leather album cover.
 */
function OrnateCorner({ position = "tl" }) {
  const rotateClass =
    position === "tr"
      ? "rotate-90"
      : position === "br"
        ? "rotate-180"
        : position === "bl"
          ? "-rotate-90"
          : "";
  const posClass =
    position === "tl"
      ? "top-0 left-0"
      : position === "tr"
        ? "top-0 right-0"
        : position === "br"
          ? "bottom-0 right-0"
          : "bottom-0 left-0";

  return (
    <svg
      aria-hidden="true"
      viewBox="0 0 64 64"
      className={`absolute ${posClass} ${rotateClass} w-11 h-11 sm:w-14 sm:h-14 pointer-events-none z-20 drop-shadow-[0_1px_2px_rgba(0,0,0,0.55)]`}
    >
      <defs>
        <linearGradient id={`brass-${position}`} x1="0" y1="0" x2="1" y2="1">
          <stop offset="0%" stopColor="#d9c6a3" />
          <stop offset="48%" stopColor="#a68a5c" />
          <stop offset="100%" stopColor="#695232" />
        </linearGradient>
      </defs>
      <path
        d="M2,2 L52,2 C44,12 36,12 28,20 C20,28 20,36 10,44 L2,52 Z"
        fill={`url(#brass-${position})`}
        stroke="#4f3c22"
        strokeWidth="1.2"
      />
      <path
        d="M8,8 L36,8 M8,8 L8,36 M12,18 C18,16 20,14 22,10 M16,26 C22,22 24,18 28,14"
        fill="none"
        stroke="#f3e4c3"
        strokeOpacity="0.65"
        strokeWidth="1.1"
        strokeLinecap="round"
      />
      <circle cx="11" cy="11" r="2.2" fill="#f3e4c3" opacity="0.7" />
    </svg>
  );
}

/**
 * Vintage leather ring-bound keepsake scrapbook cover (zero photos on cover —
 * ALL photos live strictly inside the album pages!).
 */
function ClosedAlbumCover({
  photoCount,
  spreadCount,
  recipientName,
  material,
  accentGradient,
  onOpen,
  isCompleted,
}) {
  return (
    <div className="relative py-3 sm:py-5">
      {/* Lightweight ambient radial shadow glow */}
      <div
        aria-hidden="true"
        className="absolute inset-0 pointer-events-none"
        style={{
          background:
            "radial-gradient(ellipse 46% 52% at 50% 52%, rgba(92,48,30,0.28), transparent 72%)",
        }}
      />

      <div className="relative w-full max-w-[340px] sm:max-w-[390px] mx-auto pl-6 pr-3" style={{ perspective: "1800px" }}>
        <motion.div
          whileHover={{ y: -4 }}
          whileTap={{ scale: 0.99 }}
          transition={{ duration: 0.22, ease: "easeOut" }}
          onClick={onOpen}
          role="button"
          tabIndex={0}
          onKeyDown={(e) => {
            if (e.key === "Enter" || e.key === " ") {
              e.preventDefault();
              onOpen();
            }
          }}
          aria-label={`Open photo album for ${recipientName}`}
          className={`group relative flex items-stretch cursor-pointer select-none focus:outline-none focus-visible:ring-2 focus-visible:ring-amber-300 rounded-[12px] ${material.surfaceShadow}`}
        >
          {/* Three Antique Brass Binder Rings Protruding from Left Spine */}
          <div
            aria-hidden="true"
            className="absolute left-0 inset-y-0 w-8 flex flex-col justify-between py-12 -translate-x-4 z-30 pointer-events-none"
          >
            {[0, 1, 2].map((ring) => (
              <div key={ring} className="relative flex items-center">
                <div
                  className="w-7 h-3 rounded-full border-[3px] border-[#b59763] bg-transparent shadow-[0_3px_6px_rgba(0,0,0,0.48)]"
                  style={{
                    transform: "rotate(-16deg)",
                    background:
                      "linear-gradient(180deg, rgba(242,222,182,0.28) 0%, rgba(70,50,26,0.4) 100%)",
                  }}
                />
                <div className="absolute right-0 w-3.5 h-3.5 rounded-full bg-gradient-to-br from-[#e2cda2] via-[#a3834f] to-[#523d20] border border-[#3c2a12] shadow-inner flex items-center justify-center">
                  <div className="w-1.5 h-1.5 rounded-full bg-[#24160d]" />
                </div>
              </div>
            ))}
          </div>

          {/* Textured Vintage Leather Front Hardcover — explicit 4:5 height so Safari never collapses! */}
          <div
            className={`relative flex-1 h-[410px] sm:h-[450px] rounded-[10px] bg-gradient-to-br ${material.coverOuter} border-2 ${material.coverTrim} album-linen-cover px-6 py-7 flex flex-col items-center justify-between overflow-hidden`}
            style={{ backgroundColor: "#4a1c2b" }}
          >
            {/* Subtle Leather Grain & Warm Vignette */}
            <div
              aria-hidden="true"
              className="absolute inset-0 pointer-events-none"
              style={{
                background:
                  "radial-gradient(ellipse 75% 70% at 32% 24%, rgba(255,228,196,0.14) 0%, transparent 56%), radial-gradient(ellipse 85% 80% at 70% 82%, rgba(0,0,0,0.34) 0%, transparent 64%)",
              }}
            />

            {/* Four Ornate Filigree Brass Corner Protectors */}
            <OrnateCorner position="tl" />
            <OrnateCorner position="tr" />
            <OrnateCorner position="bl" />
            <OrnateCorner position="br" />

            {/* Top Foil Title (High-Contrast Embossed Gold on Dark Leather) */}
            <div className="relative z-10 text-center space-y-1.5 pt-2 px-4 py-2 rounded-xl bg-black/22 border border-[#f5dfa8]/25 drop-shadow-[0_2px_4px_rgba(0,0,0,0.65)]">
              <p className="text-[10px] font-semibold uppercase tracking-[0.3em] text-[#fceac6]">
                Keepsake Scrapbook
              </p>
              <h3 className="text-2xl sm:text-[32px] font-serif italic font-semibold tracking-wide text-[#fff9ec]">
                For {recipientName}
              </h3>
            </div>

            {/* Center Deeply Embossed Ornamental Filigree Heart (no photo on cover!) */}
            <div className="relative z-10 my-4 flex items-center justify-center">
              <svg
                aria-hidden="true"
                viewBox="0 0 220 200"
                className="w-40 h-36 sm:w-48 sm:h-44 drop-shadow-[0_2px_3px_rgba(0,0,0,0.55)]"
              >
                {/* Outer debossed filigree heart */}
                <path
                  d="M110,182 C110,182 22,126 22,64 C22,32 48,14 74,14 C91,14 104,24 110,36 C116,24 129,14 146,14 C172,14 198,32 198,64 C198,126 110,182 110,182 Z"
                  fill="rgba(28,12,8,0.34)"
                  stroke="#3b1d12"
                  strokeWidth="3.5"
                />
                {/* Inner embossed metallic rim highlight */}
                <path
                  d="M110,173 C110,173 30,121 30,65 C30,38 52,22 74,22 C91,22 103,33 110,46 C117,33 129,22 146,22 C168,22 190,38 190,65 C190,121 110,173 110,173 Z"
                  fill="none"
                  stroke="#e7c694"
                  strokeOpacity="0.48"
                  strokeWidth="1.4"
                />
                {/* Ornamental filigree flourishes inside heart */}
                <g fill="none" stroke="#e9cca0" strokeOpacity="0.46" strokeWidth="1.4" strokeLinecap="round">
                  <path d="M110,56 C96,38 66,40 58,64 C52,82 72,96 86,88 C94,83 94,70 84,68" />
                  <path d="M110,56 C124,38 154,40 162,64 C168,82 148,96 134,88 C126,83 126,70 136,68" />
                  <path d="M110,72 C94,90 70,96 68,116 C66,132 90,136 102,122" />
                  <path d="M110,72 C126,90 150,96 152,116 C154,132 130,136 118,122" />
                  <path d="M110,56 L110,152" strokeOpacity="0.35" />
                  <path d="M88,144 C98,136 104,140 110,154 C116,140 122,136 132,144" />
                  <circle cx="110" cy="96" r="6" fill="rgba(233,204,160,0.2)" />
                  <circle cx="76" cy="58" r="3" />
                  <circle cx="144" cy="58" r="3" />
                </g>
              </svg>
            </div>

            {/* Bottom Meta & Open Button */}
            <div className="relative z-10 text-center space-y-3 drop-shadow-[0_1px_3px_rgba(0,0,0,0.5)]">
              <p className="text-xs font-serif font-medium italic tracking-wide text-[#f7e2bc]">
                {isCompleted
                  ? `Closed · ${photoCount} cherished ${photoCount === 1 ? "memory" : "memories"} inside`
                  : `${photoCount} ${photoCount === 1 ? "memory" : "memories"} · ${spreadCount} ${spreadCount === 1 ? "spread" : "spreads"} inside`}
              </p>

              <span
                className={`inline-flex items-center gap-2 px-6 py-2.5 rounded-full text-xs sm:text-sm font-semibold text-white bg-gradient-to-r ${accentGradient} shadow-lg shadow-black/40 border border-white/25 group-hover:scale-[1.03] transition-transform`}
              >
                <BookOpen className="w-4 h-4" />
                <span>{isCompleted ? "Open Album Again" : "Open Album"}</span>
              </span>
            </div>
          </div>

          {/* Right Stacked Thick Paper Edges Showing Physical Book Thickness */}
          <div
            aria-hidden="true"
            className="w-[14px] sm:w-[16px] shrink-0 rounded-r-[4px] my-[7px]"
            style={{
              backgroundImage: `repeating-linear-gradient(90deg, ${material.edgeColor} 0px, ${material.edgeColor} 1px, ${material.edgeHighlight} 1px, ${material.edgeHighlight} 2px)`,
              boxShadow: "inset 2px 0 5px rgba(0,0,0,0.28), 2px 0 6px rgba(0,0,0,0.2)",
            }}
          />
        </motion.div>

        {/* Bottom Hardcover Lip & Stacked Paper Edge */}
        <div
          aria-hidden="true"
          className="ml-3 mr-6 h-[5px] rounded-b-[4px] opacity-90"
          style={{
            backgroundImage: `repeating-linear-gradient(180deg, ${material.edgeColor} 0px, ${material.edgeColor} 1px, ${material.edgeHighlight} 1px, ${material.edgeHighlight} 2px)`,
          }}
        />
      </div>
    </div>
  );
}

export default function MemoryGallery({
  media = [],
  loading = false,
  recipientName = "Loved One",
  themeConfig = null,
  universeSlug = "default",
  editable = false,
  onSwapPhotos = null,
}) {
  const shouldReduceMotion = useReducedMotion();
  const photoList = useMemo(
    () => (media || []).filter((item) => !item.media_type || item.media_type === "photo"),
    [media]
  );

  const [viewMode, setViewMode] = useState("album"); // "album" | "grid"
  const [bookStage, setBookStage] = useState("closed"); // "closed" | "opening" | "open" | "closing"
  const isBookOpen = bookStage === "open" || bookStage === "opening";
  const [hasFinishedBook, setHasFinishedBook] = useState(false);
  const [spreadIndex, setSpreadIndex] = useState(0);
  const [mobilePageIndex, setMobilePageIndex] = useState(0);
  const [soundEnabled, setSoundEnabled] = useState(true);
  const [activePhotoIndex, setActivePhotoIndex] = useState(null);
  const [adjustingPhotoIndex, setAdjustingPhotoIndex] = useState(null);
  const [globalFit, setGlobalFit] = useState("cover"); // "cover" | "contain"
  const [framePrefsMap, setFramePrefsMap] = useState(() => loadFramePrefs(universeSlug));

  // Active 3D page flip transition state (frame-synced via onAnimationComplete)
  const [flipState, setFlipState] = useState(null);
  const touchStartXRef = useRef(null);
  const edgeDragRef = useRef(null);

  // Bulletproof pointer-event drag-and-swap inside editable album preview
  // (works reliably in Safari, Chrome, Firefox, touch, AND inside preserve-3d!)
  const [swapSourceIndex, setSwapSourceIndex] = useState(null);
  const [dropTargetIndex, setDropTargetIndex] = useState(null);
  const [dragGhost, setDragGhost] = useState(null); // { index, x, y }
  const [swapNotice, setSwapNotice] = useState(null);
  const swapNoticeTimerRef = useRef(null);
  const swapDragRef = useRef(null);
  const swapSourceRef = useRef(null);

  useEffect(() => {
    swapSourceRef.current = swapSourceIndex;
  }, [swapSourceIndex]);

  useEffect(() => {
    return () => {
      if (swapNoticeTimerRef.current) clearTimeout(swapNoticeTimerRef.current);
    };
  }, []);

  const performSwap = useCallback(
    (fromIdx, toIdx) => {
      if (
        !onSwapPhotos ||
        !Number.isInteger(fromIdx) ||
        !Number.isInteger(toIdx) ||
        fromIdx === toIdx ||
        fromIdx < 0 ||
        toIdx < 0 ||
        fromIdx >= photoList.length ||
        toIdx >= photoList.length
      ) {
        return;
      }
      onSwapPhotos(fromIdx, toIdx);
      setSwapSourceIndex(null);
      setDropTargetIndex(null);
      setSwapNotice(`Swapped #${fromIdx + 1} ↔ #${toIdx + 1}`);
      if (swapNoticeTimerRef.current) clearTimeout(swapNoticeTimerRef.current);
      swapNoticeTimerRef.current = setTimeout(() => setSwapNotice(null), 2000);
    },
    [onSwapPhotos, photoList.length]
  );

  // Start pointer drag from any frame's ⇄ #N handle
  const handleSwapPointerDown = useCallback(
    (e, fromIdx) => {
      if (!editable || !onSwapPhotos) return;
      const startX = e.clientX;
      const startY = e.clientY;
      swapDragRef.current = { fromIdx, startX, startY, isDragging: false };

      const findTargetIndex = (clientX, clientY) => {
        const el = document.elementFromPoint(clientX, clientY);
        const card = el?.closest?.("[data-album-photo-index]");
        if (!card) return null;
        const parsed = parseInt(card.getAttribute("data-album-photo-index"), 10);
        return Number.isInteger(parsed) ? parsed : null;
      };

      const onMove = (moveEvt) => {
        const state = swapDragRef.current;
        if (!state) return;
        const dist = Math.hypot(moveEvt.clientX - state.startX, moveEvt.clientY - state.startY);
        if (!state.isDragging && dist > 6) {
          state.isDragging = true;
          setSwapSourceIndex(state.fromIdx);
        }
        if (state.isDragging) {
          setDragGhost({ index: state.fromIdx, x: moveEvt.clientX, y: moveEvt.clientY });
          const targetIdx = findTargetIndex(moveEvt.clientX, moveEvt.clientY);
          setDropTargetIndex(targetIdx !== null && targetIdx !== state.fromIdx ? targetIdx : null);
        }
      };

      const onUp = (upEvt) => {
        window.removeEventListener("pointermove", onMove);
        window.removeEventListener("pointerup", onUp);
        window.removeEventListener("pointercancel", onUp);
        const state = swapDragRef.current;
        swapDragRef.current = null;
        setDragGhost(null);
        setDropTargetIndex(null);

        if (!state) return;
        if (state.isDragging) {
          const targetIdx = findTargetIndex(upEvt.clientX, upEvt.clientY);
          if (targetIdx !== null && targetIdx !== state.fromIdx) {
            performSwap(state.fromIdx, targetIdx);
          } else {
            setSwapSourceIndex(null);
          }
        } else {
          // Quick tap/click without dragging → tap-to-swap fallback (works across spreads!)
          const prev = swapSourceRef.current;
          if (prev === null) {
            setSwapSourceIndex(state.fromIdx);
          } else if (prev === state.fromIdx) {
            setSwapSourceIndex(null);
          } else {
            performSwap(prev, state.fromIdx);
          }
        }
      };

      window.addEventListener("pointermove", onMove);
      window.addEventListener("pointerup", onUp);
      window.addEventListener("pointercancel", onUp);
    },
    [editable, onSwapPhotos, performSwap]
  );

  const swapProps = useMemo(
    () => ({
      enabled: Boolean(editable && onSwapPhotos && photoList.length > 1),
      sourceIndex: swapSourceIndex,
      dropTargetIndex,
      onPointerDown: handleSwapPointerDown,
    }),
    [editable, onSwapPhotos, photoList.length, swapSourceIndex, dropTargetIndex, handleSwapPointerDown]
  );

  const themeId = themeConfig?.id || "celestial-blush";
  const isPageDark = themeId === "midnight-starlight";
  const material = useMemo(() => getAlbumMaterial(themeId), [themeId]);
  const accentGradient =
    themeConfig?.accentGradient || "from-pink-600 via-rose-500 to-purple-600";
  const headingTextClass = isPageDark ? "text-[#faf5ff]" : "text-gray-900";
  const mutedTextClass = isPageDark ? "text-[#e5dbf7]" : "text-gray-600";

  const spreads = useMemo(() => buildAlbumSpreads(photoList), [photoList]);
  const safeSpreadIndex =
    spreads.length > 0 ? Math.min(spreadIndex, spreads.length - 1) : 0;
  const safeMobileIndex =
    photoList.length > 0 ? Math.min(mobilePageIndex, photoList.length - 1) : 0;

  const isOnLastSpread = spreads.length > 0 && safeSpreadIndex === spreads.length - 1;
  const isOnLastMobilePage = photoList.length > 0 && safeMobileIndex === photoList.length - 1;

  // Resolve effective frame preference: individual saved adjustment overrides global toggle
  const getEffectivePref = useCallback(
    (photo, index) => {
      const key = getPhotoKey(photo, index);
      if (framePrefsMap[key]) {
        return framePrefsMap[key];
      }
      return { ...DEFAULT_FRAME_PREF, fit: globalFit };
    },
    [framePrefsMap, globalFit]
  );

  const handleSaveFramePref = useCallback(
    (photoIndex, nextPref) => {
      const photo = photoList[photoIndex];
      if (!photo) return;
      const key = getPhotoKey(photo, photoIndex);
      setFramePrefsMap((prev) => {
        const updated = { ...prev, [key]: normalizeFramePref(nextPref) };
        saveFramePrefs(universeSlug, updated);
        return updated;
      });
    },
    [photoList, universeSlug]
  );

  const toggleGlobalFit = () => {
    setGlobalFit((prev) => (prev === "cover" ? "contain" : "cover"));
  };

  // Open & close hardcover book with real physical hinge swing + real WAV SFX
  const openAlbum = useCallback(() => {
    if (bookStage !== "closed") return;
    if (soundEnabled) pageTurnAudio.playCover(true);
    setSpreadIndex(0);
    setMobilePageIndex(0);
    if (shouldReduceMotion) {
      setBookStage("open");
    } else {
      setBookStage("opening");
    }
  }, [bookStage, soundEnabled, shouldReduceMotion]);

  const closeAlbum = useCallback(
    (markFinished = false) => {
      if (bookStage !== "open") return;
      setFlipState(null);
      if (soundEnabled) pageTurnAudio.playCover(false);
      if (markFinished) setHasFinishedBook(true);
      if (shouldReduceMotion) {
        setBookStage("closed");
      } else {
        setBookStage("closing");
      }
    },
    [bookStage, soundEnabled, shouldReduceMotion]
  );

  const handleCoverSwingComplete = useCallback(() => {
    setBookStage((curr) => {
      if (curr === "opening") return "open";
      if (curr === "closing") return "closed";
      return curr;
    });
  }, []);

  // Preload all album photos into cache so page flips never flash blank
  useEffect(() => {
    if (typeof window === "undefined" || photoList.length === 0) return;
    photoList.forEach((item) => {
      const url = getOptimizedCloudinaryUrl(item.secure_url || item.storage_path, {
        width: 1000,
        quality: "auto",
      });
      if (url) {
        const img = new window.Image();
        img.src = url;
      }
    });
  }, [photoList]);

  const finishFlip = useCallback(() => {
    setFlipState((current) => {
      if (current) {
        setSpreadIndex(current.toIndex);
      }
      return null;
    });
  }, []);

  // Desktop spread turn with realistic, frame-synced 3D flip animation (zero setTimeout glitches!)
  const turnSpread = useCallback(
    (direction) => {
      if (flipState || spreads.length === 0) return;
      const target = safeSpreadIndex + direction;
      if (direction > 0 && target >= spreads.length) {
        closeAlbum(true);
        return;
      }
      if (target < 0) return;

      if (soundEnabled) pageTurnAudio.playFlip(direction);

      if (shouldReduceMotion) {
        setSpreadIndex(target);
        return;
      }

      setFlipState({
        direction,
        fromIndex: safeSpreadIndex,
        toIndex: target,
      });
    },
    [flipState, spreads.length, safeSpreadIndex, soundEnabled, shouldReduceMotion, closeAlbum]
  );

  const jumpToSpread = useCallback(
    (target) => {
      if (flipState || target === safeSpreadIndex || target < 0 || target >= spreads.length) {
        return;
      }
      const direction = target > safeSpreadIndex ? 1 : -1;
      if (soundEnabled) pageTurnAudio.playFlip(direction);
      if (shouldReduceMotion) {
        setSpreadIndex(target);
        return;
      }
      setFlipState({
        direction,
        fromIndex: safeSpreadIndex,
        toIndex: target,
      });
    },
    [flipState, safeSpreadIndex, spreads.length, soundEnabled, shouldReduceMotion]
  );

  const turnMobilePage = useCallback(
    (direction) => {
      if (photoList.length === 0) return;
      const target = safeMobileIndex + direction;
      if (direction > 0 && target >= photoList.length) {
        closeAlbum(true);
        return;
      }
      if (target < 0) return;
      if (soundEnabled) pageTurnAudio.playFlip(direction);
      setMobilePageIndex(target);
    },
    [photoList.length, safeMobileIndex, soundEnabled, closeAlbum]
  );

  // Lightbox keyboard navigation
  const handleLightboxKeyDown = useCallback(
    (e) => {
      if (activePhotoIndex === null || adjustingPhotoIndex !== null) return;
      if (e.key === "Escape") {
        setActivePhotoIndex(null);
      } else if (e.key === "ArrowLeft") {
        setActivePhotoIndex((prev) => (prev > 0 ? prev - 1 : photoList.length - 1));
      } else if (e.key === "ArrowRight") {
        setActivePhotoIndex((prev) => (prev < photoList.length - 1 ? prev + 1 : 0));
      }
    },
    [activePhotoIndex, adjustingPhotoIndex, photoList.length]
  );

  useEffect(() => {
    window.addEventListener("keydown", handleLightboxKeyDown);
    return () => window.removeEventListener("keydown", handleLightboxKeyDown);
  }, [handleLightboxKeyDown]);

  // Scoped keyboard navigation inside the open album region
  const handleAlbumKeyDown = (e) => {
    if (activePhotoIndex !== null || adjustingPhotoIndex !== null || viewMode !== "album" || !isBookOpen) {
      return;
    }
    if (e.key === "ArrowRight") {
      e.preventDefault();
      if (typeof window !== "undefined" && window.innerWidth < 768) {
        turnMobilePage(1);
      } else {
        turnSpread(1);
      }
    } else if (e.key === "ArrowLeft") {
      e.preventDefault();
      if (typeof window !== "undefined" && window.innerWidth < 768) {
        turnMobilePage(-1);
      } else {
        turnSpread(-1);
      }
    }
  };

  const handleTouchStart = (e) => {
    touchStartXRef.current = e.touches?.[0]?.clientX ?? null;
  };

  const handleTouchEnd = (e, isMobile) => {
    if (touchStartXRef.current === null) return;
    const endX = e.changedTouches?.[0]?.clientX;
    if (typeof endX !== "number") return;
    const delta = endX - touchStartXRef.current;
    touchStartXRef.current = null;
    if (Math.abs(delta) < 42) return;
    const dir = delta < 0 ? 1 : -1;
    if (isMobile) {
      turnMobilePage(dir);
    } else {
      turnSpread(dir);
    }
  };

  // Drag-to-turn on the outer left/right edges of the open spread
  const handleEdgePointerDown = (e, edge) => {
    e.stopPropagation();
    e.currentTarget?.setPointerCapture?.(e.pointerId);
    edgeDragRef.current = { edge, startX: e.clientX, triggered: false };
  };

  const handleEdgePointerMove = (e) => {
    if (!edgeDragRef.current || edgeDragRef.current.triggered) return;
    const deltaX = e.clientX - edgeDragRef.current.startX;
    // Left edge: drag inward (right) OR pull past 24px -> turn back;
    // Right edge: drag inward (left) OR pull past 24px -> turn forward!
    if (edgeDragRef.current.edge === "left" && Math.abs(deltaX) >= 24) {
      edgeDragRef.current.triggered = true;
      turnSpread(-1);
    } else if (edgeDragRef.current.edge === "right" && Math.abs(deltaX) >= 24) {
      edgeDragRef.current.triggered = true;
      turnSpread(1);
    }
  };

  const handleEdgePointerUp = () => {
    if (!edgeDragRef.current) return;
    const { edge, triggered } = edgeDragRef.current;
    edgeDragRef.current = null;
    if (!triggered) {
      turnSpread(edge === "left" ? -1 : 1);
    }
  };

  const activePhoto = activePhotoIndex !== null ? photoList[activePhotoIndex] : null;
  const activePhotoPref = activePhoto ? getEffectivePref(activePhoto, activePhotoIndex) : null;
  const adjustingPhoto = adjustingPhotoIndex !== null ? photoList[adjustingPhotoIndex] : null;

  // Loading Skeleton State
  if (loading) {
    return (
      <section className="w-full max-w-5xl mx-auto px-4 sm:px-6 py-12 sm:py-16 text-center">
        <div className="space-y-3 mb-8">
          <div className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full glass-panel-subtle text-xs font-semibold uppercase tracking-wider animate-pulse">
            <Sparkles className="w-3.5 h-3.5 text-pink-500" />
            <span className={mutedTextClass}>Binding Memory Album...</span>
          </div>
          <h2 className={`text-2xl sm:text-3xl font-serif font-light ${headingTextClass}`}>
            Preparing Your Keepsake Book
          </h2>
        </div>

        <div className="max-w-md mx-auto rounded-2xl p-6 glass-panel animate-pulse">
          <div className="aspect-[3/4] rounded-xl bg-pink-200/30" />
        </div>
      </section>
    );
  }

  // Empty State
  if (!photoList || photoList.length === 0) {
    return (
      <section className="w-full max-w-3xl mx-auto px-4 sm:px-6 py-12 sm:py-16 text-center relative z-10">
        <motion.div
          initial={{ opacity: 0, y: 15 }}
          whileInView={{ opacity: 1, y: 0 }}
          viewport={{ once: true }}
          className="rounded-3xl glass-panel-subtle border border-pink-100/80 p-8 sm:p-12 shadow-sm space-y-4"
        >
          <div className="w-14 h-14 rounded-full bg-gradient-to-tr from-pink-100 via-rose-100 to-purple-100 flex items-center justify-center mx-auto text-pink-500 shadow-inner">
            <BookOpen className="w-7 h-7" />
          </div>

          <div className="space-y-2">
            <h3 className={`text-xl sm:text-2xl font-serif font-medium ${headingTextClass}`}>
              A Keepsake Photo Album
            </h3>
            <p className={`text-xs sm:text-sm font-light max-w-md mx-auto leading-relaxed ${mutedTextClass}`}>
              Photographs pinned to this universe will rest here inside a hardcover lay-flat album filled with memories for {recipientName}.
            </p>
          </div>

          <div className="pt-2 flex items-center justify-center gap-1.5 text-xs text-pink-600/80 font-serif italic">
            <Heart className="w-3.5 h-3.5 fill-pink-300 text-pink-400" />
            <span>Ready to hold your most cherished pages</span>
          </div>
        </motion.div>
      </section>
    );
  }

  const isFlippingForward = flipState?.direction === 1;
  const isFlippingBackward = flipState?.direction === -1;

  const baseLeftSpread = isFlippingForward
    ? spreads[flipState.fromIndex]
    : isFlippingBackward
      ? spreads[flipState.toIndex]
      : spreads[safeSpreadIndex];

  const baseRightSpread = isFlippingForward
    ? spreads[flipState.toIndex]
    : isFlippingBackward
      ? spreads[flipState.fromIndex]
      : spreads[safeSpreadIndex];

  const activeSpread = spreads[safeSpreadIndex];
  const stackThickness = getStackThickness(
    flipState ? flipState.toIndex : safeSpreadIndex,
    spreads.length,
    4,
    14
  );
  const mobileStack = getStackThickness(safeMobileIndex, photoList.length, 3, 10);
  const currentMobilePhoto = photoList[safeMobileIndex];

  return (
    <section
      id="memories"
      className="w-full max-w-6xl mx-auto px-3 sm:px-6 py-10 sm:py-18 text-center relative z-10"
    >
      {/* Section Header */}
      <motion.div
        initial={{ opacity: 0, y: 16 }}
        whileInView={{ opacity: 1, y: 0 }}
        viewport={{ once: true }}
        transition={{ duration: 0.6 }}
        className="space-y-2.5 sm:space-y-3 mb-6 sm:mb-10"
      >
        <div
          className={`inline-flex items-center gap-2 px-3.5 sm:px-4 py-1.5 rounded-full backdrop-blur-md border text-[11px] sm:text-xs font-semibold uppercase tracking-wider shadow-sm ${material.chipBg}`}
        >
          <BookOpen className="w-3.5 h-3.5" />
          <span>Keepsake Photo Album</span>
          <Heart className="w-3 h-3 fill-current opacity-80" />
        </div>

        <h2 className={`text-3xl sm:text-4xl md:text-5xl font-serif font-semibold tracking-tight ${headingTextClass}`}>
          <span>Moments Bound In </span>
          <span className={isPageDark ? "italic font-semibold text-[#fde6b8]" : "italic font-semibold text-[#7a2845]"}>
            Time
          </span>
        </h2>
        <p className={`text-xs sm:text-sm font-light max-w-lg mx-auto px-2 ${mutedTextClass}`}>
          {isBookOpen
            ? `Adjust how much of each photo is framed, drag or swipe pages to turn, and close the album when finished.`
            : `Tap the hardcover keepsake below to open ${recipientName}'s album, view every photo with captions, and close it when you finish.`}
        </p>

        {/* Controls Toolbar */}
        <div className="pt-1.5 flex items-center justify-center gap-1.5 sm:gap-2.5 flex-wrap">
          <div
            role="tablist"
            aria-label="Gallery view mode"
            className={`inline-flex items-center p-1 rounded-full border backdrop-blur-md shadow-sm ${material.chipBg}`}
          >
            <button
              type="button"
              role="tab"
              aria-selected={viewMode === "album"}
              onClick={() => setViewMode("album")}
              className={`inline-flex items-center gap-1.5 px-3.5 py-1.5 rounded-full text-xs font-medium transition-all cursor-pointer ${viewMode === "album"
                  ? `bg-gradient-to-r ${themeConfig?.accentGradient || "from-pink-500 to-rose-500"} text-white shadow-sm`
                  : "opacity-75 hover:opacity-100"
                }`}
            >
              <BookOpen className="w-3.5 h-3.5" />
              <span>Album</span>
            </button>

            <button
              type="button"
              role="tab"
              aria-selected={viewMode === "grid"}
              onClick={() => setViewMode("grid")}
              className={`inline-flex items-center gap-1.5 px-3.5 py-1.5 rounded-full text-xs font-medium transition-all cursor-pointer ${viewMode === "grid"
                  ? `bg-gradient-to-r ${themeConfig?.accentGradient || "from-pink-500 to-rose-500"} text-white shadow-sm`
                  : "opacity-75 hover:opacity-100"
                }`}
            >
              <LayoutGrid className="w-3.5 h-3.5" />
              <span>Grid ({photoList.length})</span>
            </button>
          </div>

          {/* Global Fill / Full Photo Fit Toggle */}
          <button
            type="button"
            onClick={toggleGlobalFit}
            title={
              globalFit === "cover"
                ? "Switch all unadjusted photos to show full image"
                : "Switch all unadjusted photos to fill frame"
            }
            className={`inline-flex items-center gap-1.5 px-3.5 py-2 rounded-full border backdrop-blur-md text-xs font-medium shadow-sm transition-all cursor-pointer hover:scale-[1.03] ${material.chipBg}`}
          >
            {globalFit === "cover" ? (
              <>
                <Minimize className="w-3.5 h-3.5" />
                <span>Show Full Photo</span>
              </>
            ) : (
              <>
                <Maximize className="w-3.5 h-3.5" />
                <span>Fill Frame</span>
              </>
            )}
          </button>

          {viewMode === "album" && (
            <>
              <button
                type="button"
                onClick={() => setSoundEnabled((prev) => !prev)}
                aria-label={soundEnabled ? "Mute page-turn sound" : "Enable page-turn sound"}
                title={soundEnabled ? "Mute page-turn sound" : "Enable page-turn sound"}
                className={`inline-flex items-center gap-1.5 px-3.5 py-2 rounded-full border backdrop-blur-md text-xs font-medium shadow-sm transition-all cursor-pointer hover:scale-[1.03] ${material.chipBg}`}
              >
                {soundEnabled ? (
                  <>
                    <Volume2 className="w-3.5 h-3.5" />
                    <span className="hidden sm:inline">Sound</span>
                  </>
                ) : (
                  <>
                    <VolumeX className="w-3.5 h-3.5 opacity-65" />
                    <span className="hidden sm:inline opacity-75">Muted</span>
                  </>
                )}
              </button>

              {isBookOpen && (
                <button
                  type="button"
                  onClick={() => closeAlbum(false)}
                  className={`inline-flex items-center gap-1.5 px-3.5 py-2 rounded-full border backdrop-blur-md text-xs font-medium shadow-sm transition-all cursor-pointer hover:scale-[1.03] ${material.chipBg}`}
                >
                  <X className="w-3.5 h-3.5" />
                  <span>Close Album</span>
                </button>
              )}
            </>
          )}
        </div>
      </motion.div>

      <AnimatePresence mode="wait">
        {viewMode === "album" ? (
          <motion.div
            key="physical-album-stage"
            initial={{ opacity: 0, y: 12 }}
            animate={{ opacity: 1, y: 0 }}
            exit={{ opacity: 0, y: -12 }}
            transition={{ duration: 0.25 }}
            tabIndex={0}
            onKeyDown={handleAlbumKeyDown}
            aria-label={`Photo album for ${recipientName}. Use left and right arrow keys to turn pages.`}
            className="focus:outline-none focus-visible:ring-2 focus-visible:ring-pink-400/50 rounded-3xl"
          >
            {/* ================================================================
             * DESKTOP & TABLET: TRUE PHYSICAL HINGED HARDCOVER BOOK (md+)
             * The ornate leather heart cover sits over the RIGHT half when closed
             * (book shifted -25% to center), physically swings LEFT (0° -> -180°)
             * around the center spine on OPEN while book glides to center (0%),
             * and swings RIGHT (-180° -> 0°) over the pages on CLOSE!
             * ================================================================ */}
            <div className="hidden md:block relative py-4 overflow-x-clip">
              <div
                aria-hidden="true"
                className="absolute inset-0 pointer-events-none"
                style={{
                  background: isPageDark
                    ? "radial-gradient(ellipse 68% 60% at 50% 50%, rgba(212,163,106,0.22), transparent 72%)"
                    : "radial-gradient(ellipse 68% 60% at 50% 50%, rgba(94,36,56,0.16), transparent 72%)",
                }}
              />

              <div
                className="relative max-w-[832px] lg:max-w-[928px] mx-auto px-8"
                style={{ perspective: "2200px" }}
                onTouchStart={handleTouchStart}
                onTouchEnd={(e) => handleTouchEnd(e, false)}
              >
                {/* Sliding Physical Book Chassis: explicit 16:10 height (768x480 / 864x540 -> exact 4:5 per page & cover!) */}
                <motion.div
                  initial={false}
                  animate={{
                    x: bookStage === "closed" || bookStage === "closing" ? "-25%" : "0%",
                  }}
                  transition={{ duration: shouldReduceMotion ? 0 : 0.82, ease: [0.645, 0.045, 0.355, 1] }}
                  className="relative w-full h-[480px] lg:h-[540px]"
                  style={{ transformStyle: "preserve-3d" }}
                >
                  {/* Open Hardcover Back Board & Spine (pinned absolute inset-0 so it NEVER outgrows cover!) */}
                  <motion.div
                    initial={false}
                    animate={{ opacity: bookStage === "closed" ? 0 : 1 }}
                    transition={{ duration: bookStage === "closed" ? 0.18 : 0.35 }}
                    className={`absolute inset-0 w-full h-full rounded-[14px] p-[10px] pb-[12px] bg-gradient-to-br ${material.coverOuter} border ${material.coverTrim} album-linen-cover overflow-hidden ${material.surfaceShadow}`}
                    style={{
                      backgroundColor: "#4a1c2b",
                      pointerEvents: bookStage === "open" ? "auto" : "none",
                    }}
                  >
                    <div
                      aria-hidden="true"
                      className={`absolute top-0 bottom-0 left-1/2 -translate-x-1/2 w-[50px] bg-gradient-to-r ${material.spineBand} opacity-95 pointer-events-none z-10`}
                    />
                    <div
                      aria-hidden="true"
                      className="absolute top-[2px] left-1/2 -translate-x-1/2 w-[42px] h-[2px] bg-black/50 rounded-full pointer-events-none z-10"
                    />
                    <div
                      aria-hidden="true"
                      className="absolute bottom-[2px] left-1/2 -translate-x-1/2 w-[42px] h-[2px] bg-black/50 rounded-full pointer-events-none z-10"
                    />

                    <div className="relative z-20 flex items-stretch w-full h-full">
                      {/* Left Stacked Page Edges */}
                      <div
                        aria-hidden="true"
                        className="shrink-0 rounded-l-[3px] transition-all duration-500"
                        style={{
                          width: `${stackThickness.left}px`,
                          marginTop: "2px",
                          marginBottom: "2px",
                          backgroundImage: `repeating-linear-gradient(90deg, ${material.edgeHighlight} 0px, ${material.edgeHighlight} 1px, ${material.edgeColor} 1px, ${material.edgeColor} 2px)`,
                          boxShadow: "inset -2px 0 4px rgba(0,0,0,0.22)",
                        }}
                      />

                      {/* Spread Canvas */}
                      <div
                        className={`relative flex-1 grid grid-cols-2 rounded-[2px] overflow-visible ${material.pageBg}`}
                        style={{ transformStyle: "preserve-3d" }}
                      >
                        {/* Left Static Page */}
                        <div className="relative h-full overflow-hidden rounded-l-[2px]">
                          <AlbumPageContent
                            page={baseLeftSpread?.left}
                            side="left"
                            recipientName={recipientName}
                            material={material}
                            getEffectivePref={getEffectivePref}
                            onSelectPhoto={setActivePhotoIndex}
                            onUpdatePref={handleSaveFramePref}
                            editable={editable}
                            swapProps={swapProps}
                            spreadNumber={baseLeftSpread?.spreadNumber || 1}
                            totalSpreads={spreads.length}
                          />
                          <div aria-hidden="true" className="absolute inset-0 pointer-events-none album-page-curve-left" />
                          <div aria-hidden="true" className="absolute inset-y-0 right-0 w-16 pointer-events-none album-spine-gutter-left" />
                          {safeSpreadIndex > 0 && !flipState && (
                            <div
                              role="button"
                              tabIndex={0}
                              onPointerDown={(e) => handleEdgePointerDown(e, "left")}
                              onPointerMove={handleEdgePointerMove}
                              onPointerUp={handleEdgePointerUp}
                              onPointerCancel={() => {
                                edgeDragRef.current = null;
                              }}
                              onKeyDown={(e) => {
                                if (e.key === "Enter" || e.key === " ") {
                                  e.preventDefault();
                                  turnSpread(-1);
                                }
                              }}
                              aria-label="Drag or click left edge to turn back"
                              title="Drag or click edge to turn back"
                              className="group/edge absolute inset-y-0 left-0 w-8 sm:w-10 z-20 cursor-grab active:cursor-grabbing flex items-end justify-start touch-none focus:outline-none hover:bg-gradient-to-r hover:from-black/10 hover:to-transparent transition-colors"
                            >
                              <span
                                className="w-10 h-10 opacity-0 group-hover/edge:opacity-100 transition-opacity duration-200 pointer-events-none"
                                style={{
                                  background:
                                    "linear-gradient(45deg, rgba(0,0,0,0.14) 0%, rgba(255,255,255,0.9) 46%, transparent 50%)",
                                }}
                              />
                            </div>
                          )}
                        </div>

                        {/* Right Static Page */}
                        <div className="relative h-full overflow-hidden rounded-r-[2px]">
                          <AlbumPageContent
                            page={baseRightSpread?.right}
                            side="right"
                            recipientName={recipientName}
                            material={material}
                            getEffectivePref={getEffectivePref}
                            onSelectPhoto={setActivePhotoIndex}
                            onUpdatePref={handleSaveFramePref}
                            editable={editable}
                            swapProps={swapProps}
                            spreadNumber={baseRightSpread?.spreadNumber || 1}
                            totalSpreads={spreads.length}
                          />
                          <div aria-hidden="true" className="absolute inset-0 pointer-events-none album-page-curve-right" />
                          <div aria-hidden="true" className="absolute inset-y-0 left-0 w-16 pointer-events-none album-spine-gutter-right" />
                          {!flipState && (
                            <div
                              role="button"
                              tabIndex={0}
                              onPointerDown={(e) => handleEdgePointerDown(e, "right")}
                              onPointerMove={handleEdgePointerMove}
                              onPointerUp={handleEdgePointerUp}
                              onPointerCancel={() => {
                                edgeDragRef.current = null;
                              }}
                              onKeyDown={(e) => {
                                if (e.key === "Enter" || e.key === " ") {
                                  e.preventDefault();
                                  turnSpread(1);
                                }
                              }}
                              aria-label={isOnLastSpread ? "Drag or click right edge to close album" : "Drag or click right edge to turn page"}
                              title={isOnLastSpread ? "Drag or click edge to finish & close" : "Drag or click edge to turn page"}
                              className="group/edge absolute inset-y-0 right-0 w-8 sm:w-10 z-20 cursor-grab active:cursor-grabbing flex items-end justify-end touch-none focus:outline-none hover:bg-gradient-to-l hover:from-black/10 hover:to-transparent transition-colors"
                            >
                              <span
                                className="w-10 h-10 opacity-0 group-hover/edge:opacity-100 transition-opacity duration-200 pointer-events-none"
                                style={{
                                  background:
                                    "linear-gradient(315deg, rgba(0,0,0,0.14) 0%, rgba(255,255,255,0.9) 46%, transparent 50%)",
                                }}
                              />
                            </div>
                          )}
                        </div>

                        {/* Center Spine Crease */}
                        <div
                          aria-hidden="true"
                          className={`absolute inset-y-0 left-1/2 -translate-x-1/2 w-[2px] pointer-events-none z-20 ${material.isDark ? "bg-black/75" : "bg-[#2a1921]/28"
                            }`}
                        />

                        {/* 3D Turning Sheet (Forward: Right -> Left, frame-synced with onAnimationComplete) */}
                        {isFlippingForward && (
                          <motion.div
                            key={`flip-fwd-${flipState.fromIndex}-${flipState.toIndex}`}
                            initial={{ rotateY: 0, z: 2 }}
                            animate={{ rotateY: -180, z: 2 }}
                            transition={{ duration: 0.62, ease: [0.645, 0.045, 0.355, 1] }}
                            onAnimationComplete={finishFlip}
                            style={{
                              position: "absolute",
                              top: 0,
                              bottom: 0,
                              left: "50%",
                              width: "50%",
                              transformOrigin: "left center",
                              transformStyle: "preserve-3d",
                              willChange: "transform",
                              zIndex: 30,
                            }}
                            className="pointer-events-none"
                          >
                            {/* Front face: outgoing right page */}
                            <div
                              className="absolute inset-0 overflow-hidden rounded-r-[2px]"
                              style={{
                                backfaceVisibility: "hidden",
                                WebkitBackfaceVisibility: "hidden",
                                transform: "translateZ(1px)",
                              }}
                            >
                              <AlbumPageContent
                                page={spreads[flipState.fromIndex]?.right}
                                side="right"
                                recipientName={recipientName}
                                material={material}
                                getEffectivePref={getEffectivePref}
                                onSelectPhoto={() => { }}
                                spreadNumber={spreads[flipState.fromIndex]?.spreadNumber || 1}
                                totalSpreads={spreads.length}
                              />
                              <div className="absolute inset-y-0 left-0 w-16 album-spine-gutter-right" />
                              {/* Dynamic shadow + glossy light sweep as paper curves upward */}
                              <motion.div
                                initial={{ opacity: 0 }}
                                animate={{ opacity: [0, 0.28, 0.42] }}
                                transition={{ duration: 0.62, times: [0, 0.55, 1], ease: "easeInOut" }}
                                className="absolute inset-0 bg-gradient-to-l from-[#1c0e14]/55 via-[#1c0e14]/18 to-transparent"
                              />
                            </div>
                            {/* Back face: incoming left page */}
                            <div
                              className="absolute inset-0 overflow-hidden rounded-l-[2px]"
                              style={{
                                backfaceVisibility: "hidden",
                                WebkitBackfaceVisibility: "hidden",
                                transform: "rotateY(180deg) translateZ(1px)",
                              }}
                            >
                              <AlbumPageContent
                                page={spreads[flipState.toIndex]?.left}
                                side="left"
                                recipientName={recipientName}
                                material={material}
                                getEffectivePref={getEffectivePref}
                                onSelectPhoto={() => { }}
                                spreadNumber={spreads[flipState.toIndex]?.spreadNumber || 1}
                                totalSpreads={spreads.length}
                              />
                              <div className="absolute inset-y-0 right-0 w-16 album-spine-gutter-left" />
                              <motion.div
                                initial={{ opacity: 0.36 }}
                                animate={{ opacity: [0.36, 0.16, 0] }}
                                transition={{ duration: 0.62, times: [0, 0.55, 1], ease: "easeInOut" }}
                                className="absolute inset-0 bg-gradient-to-r from-[#1c0e14]/45 via-[#1c0e14]/12 to-transparent"
                              />
                            </div>
                          </motion.div>
                        )}

                        {/* 3D Turning Sheet (Backward: Left -> Right, frame-synced with onAnimationComplete) */}
                        {isFlippingBackward && (
                          <motion.div
                            key={`flip-bwd-${flipState.fromIndex}-${flipState.toIndex}`}
                            initial={{ rotateY: 0, z: 2 }}
                            animate={{ rotateY: 180, z: 2 }}
                            transition={{ duration: 0.62, ease: [0.645, 0.045, 0.355, 1] }}
                            onAnimationComplete={finishFlip}
                            style={{
                              position: "absolute",
                              top: 0,
                              bottom: 0,
                              left: 0,
                              width: "50%",
                              transformOrigin: "right center",
                              transformStyle: "preserve-3d",
                              willChange: "transform",
                              zIndex: 30,
                            }}
                            className="pointer-events-none"
                          >
                            {/* Front face: outgoing left page */}
                            <div
                              className="absolute inset-0 overflow-hidden rounded-l-[2px]"
                              style={{
                                backfaceVisibility: "hidden",
                                WebkitBackfaceVisibility: "hidden",
                                transform: "translateZ(1px)",
                              }}
                            >
                              <AlbumPageContent
                                page={spreads[flipState.fromIndex]?.left}
                                side="left"
                                recipientName={recipientName}
                                material={material}
                                getEffectivePref={getEffectivePref}
                                onSelectPhoto={() => { }}
                                spreadNumber={spreads[flipState.fromIndex]?.spreadNumber || 1}
                                totalSpreads={spreads.length}
                              />
                              <div className="absolute inset-y-0 right-0 w-16 album-spine-gutter-left" />
                              <motion.div
                                initial={{ opacity: 0 }}
                                animate={{ opacity: [0, 0.28, 0.42] }}
                                transition={{ duration: 0.62, times: [0, 0.55, 1], ease: "easeInOut" }}
                                className="absolute inset-0 bg-gradient-to-r from-[#1c0e14]/55 via-[#1c0e14]/18 to-transparent"
                              />
                            </div>
                            {/* Back face: incoming right page */}
                            <div
                              className="absolute inset-0 overflow-hidden rounded-r-[2px]"
                              style={{
                                backfaceVisibility: "hidden",
                                WebkitBackfaceVisibility: "hidden",
                                transform: "rotateY(180deg) translateZ(1px)",
                              }}
                            >
                              <AlbumPageContent
                                page={spreads[flipState.toIndex]?.right}
                                side="right"
                                recipientName={recipientName}
                                material={material}
                                getEffectivePref={getEffectivePref}
                                onSelectPhoto={() => { }}
                                spreadNumber={spreads[flipState.toIndex]?.spreadNumber || 1}
                                totalSpreads={spreads.length}
                              />
                              <div className="absolute inset-y-0 left-0 w-16 album-spine-gutter-right" />
                              <motion.div
                                initial={{ opacity: 0.36 }}
                                animate={{ opacity: [0.36, 0.16, 0] }}
                                transition={{ duration: 0.62, times: [0, 0.55, 1], ease: "easeInOut" }}
                                className="absolute inset-0 bg-gradient-to-l from-[#1c0e14]/45 via-[#1c0e14]/12 to-transparent"
                              />
                            </div>
                          </motion.div>
                        )}
                      </div>

                      {/* Right Stacked Page Edges */}
                      <div
                        aria-hidden="true"
                        className="shrink-0 rounded-r-[3px] transition-all duration-500"
                        style={{
                          width: `${stackThickness.right}px`,
                          marginTop: "2px",
                          marginBottom: "2px",
                          backgroundImage: `repeating-linear-gradient(90deg, ${material.edgeColor} 0px, ${material.edgeColor} 1px, ${material.edgeHighlight} 1px, ${material.edgeHighlight} 2px)`,
                          boxShadow: "inset 2px 0 4px rgba(0,0,0,0.22)",
                        }}
                      />
                    </div>
                  </motion.div>

                  {/* TRUE PHYSICAL HINGED FRONT HARDCOVER (unmounted when fully open so Safari NEVER bleeds/mirrors!) */}
                  {bookStage !== "open" && (
                    <motion.div
                      initial={false}
                      animate={{
                        rotateY: bookStage === "closed" || bookStage === "closing" ? 0 : -180,
                      }}
                      transition={{
                        rotateY: { duration: shouldReduceMotion ? 0 : 0.78, ease: [0.645, 0.045, 0.355, 1] },
                      }}
                      onAnimationComplete={() => {
                        if (bookStage === "opening" || bookStage === "closing") {
                          handleCoverSwingComplete();
                        }
                      }}
                      style={{
                        position: "absolute",
                        top: 0,
                        bottom: 0,
                        left: "50%",
                        width: "50%",
                        transformOrigin: "left center",
                        transformStyle: "preserve-3d",
                        zIndex: 50,
                        pointerEvents: bookStage === "closed" ? "auto" : "none",
                        willChange: "transform",
                      }}
                    >
                      {/* Front Face: Ornate Embossed Leather Heart Cover (instant 90° midpoint cut) */}
                      <motion.div
                        role="button"
                        tabIndex={bookStage === "closed" ? 0 : -1}
                        onClick={openAlbum}
                        onKeyDown={(e) => {
                          if (e.key === "Enter" || e.key === " ") {
                            e.preventDefault();
                            openAlbum();
                          }
                        }}
                        initial={false}
                        animate={
                          bookStage === "opening"
                            ? { opacity: [1, 1, 0, 0] }
                            : bookStage === "closing"
                              ? { opacity: [0, 0, 1, 1] }
                              : { opacity: 1 }
                        }
                        transition={{
                          duration: bookStage === "closed" ? 0 : 0.78,
                          times: [0, 0.49, 0.5, 1],
                        }}
                        aria-label={`Open photo album for ${recipientName}`}
                        className={`group absolute inset-0 rounded-r-[12px] rounded-l-[4px] bg-gradient-to-br ${material.coverOuter} border-2 ${material.coverTrim} album-linen-cover px-7 py-9 flex flex-col items-center justify-between cursor-pointer select-none ${material.surfaceShadow}`}
                        style={{
                          backgroundColor: "#4a1c2b",
                          backfaceVisibility: "hidden",
                          WebkitBackfaceVisibility: "hidden",
                          transform: "translateZ(3px)",
                          isolation: "isolate",
                        }}
                      >
                      {/* Brass Ring Binder Spine */}
                      <div
                        aria-hidden="true"
                        className="absolute left-0 inset-y-0 w-9 flex flex-col justify-between py-12 -translate-x-5 z-30 pointer-events-none"
                      >
                        {[0, 1, 2].map((ring) => (
                          <div key={ring} className="relative flex items-center">
                            <div
                              className="w-8 h-3.5 rounded-full border-[3px] border-[#b59763] shadow-[0_3px_6px_rgba(0,0,0,0.48)]"
                              style={{
                                transform: "rotate(-16deg)",
                                background:
                                  "linear-gradient(180deg, rgba(242,222,182,0.28) 0%, rgba(70,50,26,0.4) 100%)",
                              }}
                            />
                            <div className="absolute right-0 w-4 h-4 rounded-full bg-gradient-to-br from-[#e2cda2] via-[#a3834f] to-[#523d20] border border-[#3c2a12] shadow-inner flex items-center justify-center">
                              <div className="w-1.5 h-1.5 rounded-full bg-[#24160d]" />
                            </div>
                          </div>
                        ))}
                      </div>

                      {/* Subtle leather sheen */}
                      <div
                        aria-hidden="true"
                        className="absolute inset-0 rounded-[10px] pointer-events-none"
                        style={{
                          background:
                            "radial-gradient(ellipse 75% 70% at 32% 24%, rgba(255,228,196,0.14) 0%, transparent 56%), radial-gradient(ellipse 85% 80% at 70% 82%, rgba(0,0,0,0.34) 0%, transparent 64%)",
                        }}
                      />

                      <OrnateCorner position="tl" />
                      <OrnateCorner position="tr" />
                      <OrnateCorner position="bl" />
                      <OrnateCorner position="br" />

                      {/* Crisp Foil Title */}
                      <div className="relative z-10 text-center space-y-1 px-4 py-2 rounded-xl bg-black/22 border border-[#f5dfa8]/25 drop-shadow-[0_2px_4px_rgba(0,0,0,0.65)]">
                        <p className="text-[9px] font-semibold uppercase tracking-[0.28em] text-[#fceac6]">
                          Keepsake Scrapbook
                        </p>
                        <h3 className="text-xl lg:text-[26px] font-serif italic font-semibold tracking-wide text-[#fff9ec] leading-tight">
                          For {recipientName}
                        </h3>
                      </div>

                      {/* Center Embossed Filigree Heart */}
                      <svg
                        aria-hidden="true"
                        viewBox="0 0 220 200"
                        className="relative z-10 w-36 h-32 lg:w-44 lg:h-40 drop-shadow-[0_2px_3px_rgba(0,0,0,0.55)]"
                      >
                        <path
                          d="M110,182 C110,182 22,126 22,64 C22,32 48,14 74,14 C91,14 104,24 110,36 C116,24 129,14 146,14 C172,14 198,32 198,64 C198,126 110,182 110,182 Z"
                          fill="rgba(28,12,8,0.34)"
                          stroke="#3b1d12"
                          strokeWidth="3.5"
                        />
                        <path
                          d="M110,173 C110,173 30,121 30,65 C30,38 52,22 74,22 C91,22 103,33 110,46 C117,33 129,22 146,22 C168,22 190,38 190,65 C190,121 110,173 110,173 Z"
                          fill="none"
                          stroke="#e7c694"
                          strokeOpacity="0.52"
                          strokeWidth="1.4"
                        />
                        <g fill="none" stroke="#e9cca0" strokeOpacity="0.5" strokeWidth="1.4" strokeLinecap="round">
                          <path d="M110,56 C96,38 66,40 58,64 C52,82 72,96 86,88 C94,83 94,70 84,68" />
                          <path d="M110,56 C124,38 154,40 162,64 C168,82 148,96 134,88 C126,83 126,70 136,68" />
                          <path d="M110,72 C94,90 70,96 68,116 C66,132 90,136 102,122" />
                          <path d="M110,72 C126,90 150,96 152,116 C154,132 130,136 118,122" />
                          <path d="M110,56 L110,152" strokeOpacity="0.38" />
                          <path d="M88,144 C98,136 104,140 110,154 C116,140 122,136 132,144" />
                          <circle cx="110" cy="96" r="6" fill="rgba(233,204,160,0.22)" />
                          <circle cx="76" cy="58" r="3" />
                          <circle cx="144" cy="58" r="3" />
                        </g>
                      </svg>

                      {/* Bottom Count & Open CTA */}
                      <div className="relative z-10 text-center space-y-2 drop-shadow-[0_1px_3px_rgba(0,0,0,0.5)]">
                        <p className="text-[11px] font-serif font-medium italic text-[#f7e2bc]">
                          {hasFinishedBook
                            ? `Closed · ${photoList.length} ${photoList.length === 1 ? "memory" : "memories"} inside`
                            : `${photoList.length} ${photoList.length === 1 ? "memory" : "memories"} · ${spreads.length} ${spreads.length === 1 ? "spread" : "spreads"} inside`}
                        </p>
                        <span
                          className={`inline-flex items-center gap-2 px-5 py-2 rounded-full text-xs font-semibold text-white bg-gradient-to-r ${accentGradient} shadow-lg shadow-black/40 border border-white/25 group-hover:scale-[1.03] transition-transform`}
                        >
                          <BookOpen className="w-3.5 h-3.5" />
                          <span>{hasFinishedBook ? "Open Album Again" : "Open Album"}</span>
                        </span>
                      </div>

                      {/* Right Stacked Thick Paper Edges Showing Closed Book Depth */}
                      <div
                        aria-hidden="true"
                        className="absolute top-[7px] bottom-[7px] -right-[14px] w-[14px] rounded-r-[4px]"
                        style={{
                          backgroundImage: `repeating-linear-gradient(90deg, ${material.edgeColor} 0px, ${material.edgeColor} 1px, ${material.edgeHighlight} 1px, ${material.edgeHighlight} 2px)`,
                          boxShadow: "inset 2px 0 5px rgba(0,0,0,0.28), 3px 0 8px rgba(0,0,0,0.25)",
                        }}
                      />
                    </motion.div>

                    {/* Back Face: Warm Ivory Inside Endpaper (instant 90° midpoint cut so zero mirrored bleed!) */}
                    <motion.div
                      aria-hidden="true"
                      initial={false}
                      animate={
                        bookStage === "opening"
                          ? { opacity: [0, 0, 1, 1] }
                          : bookStage === "closing"
                            ? { opacity: [1, 1, 0, 0] }
                            : { opacity: 0 }
                      }
                      transition={{
                        duration: bookStage === "closed" ? 0 : 0.78,
                        times: [0, 0.49, 0.5, 1],
                      }}
                      className={`absolute inset-0 rounded-l-[12px] rounded-r-[4px] bg-gradient-to-br ${material.pageSurface} border ${material.matBorder} flex flex-col items-center justify-center p-8 text-center shadow-inner`}
                      style={{
                        backgroundColor: "#faf4ea",
                        backfaceVisibility: "hidden",
                        WebkitBackfaceVisibility: "hidden",
                        transform: "rotateY(180deg) translateZ(3px)",
                        isolation: "isolate",
                      }}
                    >
                      <div className="space-y-2">
                        <p className={`text-[10px] uppercase tracking-[0.28em] font-sans font-semibold ${material.inkMuted}`}>
                          Ex Libris
                        </p>
                        <p className={`text-lg font-serif italic font-semibold ${material.inkPrimary}`}>
                          {recipientName}&apos;s Keepsake Album
                        </p>
                      </div>
                      <div className="absolute inset-y-0 right-0 w-12 album-spine-gutter-left pointer-events-none" />
                    </motion.div>
                  </motion.div>
                  )}
                </motion.div>

                {/* Floating Side Arrows (only visible when book is fully open) */}
                {bookStage === "open" && (
                  <>
                    <button
                      type="button"
                      onClick={() => turnSpread(-1)}
                      disabled={safeSpreadIndex === 0 || Boolean(flipState)}
                      aria-label="Previous album spread"
                      className={`absolute -left-2 lg:-left-4 top-1/2 -translate-y-1/2 w-11 h-11 rounded-full backdrop-blur-xl border shadow-lg flex items-center justify-center transition-all cursor-pointer z-40 disabled:opacity-30 disabled:cursor-not-allowed hover:scale-105 ${material.chipBg}`}
                    >
                      <ChevronLeft className="w-5 h-5" />
                    </button>

                    <button
                      type="button"
                      onClick={() => turnSpread(1)}
                      disabled={Boolean(flipState)}
                      aria-label={isOnLastSpread ? "Finish and close album" : "Next album spread"}
                      title={isOnLastSpread ? "Finish & close album" : "Next spread"}
                      className={`absolute -right-2 lg:-right-4 top-1/2 -translate-y-1/2 w-11 h-11 rounded-full backdrop-blur-xl border shadow-lg flex items-center justify-center transition-all cursor-pointer z-40 disabled:opacity-30 disabled:cursor-not-allowed hover:scale-105 ${isOnLastSpread
                          ? `bg-gradient-to-r ${accentGradient} text-white border-white/40`
                          : material.chipBg
                        }`}
                    >
                      {isOnLastSpread ? (
                        <Check className="w-5 h-5" />
                      ) : (
                        <ChevronRight className="w-5 h-5" />
                      )}
                    </button>
                  </>
                )}
              </div>

              {/* Spread Progress & Finish Prompt (only visible when book is open) */}
              {bookStage === "open" && (
                <div className="mt-8 flex flex-col items-center gap-3">
                  <div className="flex items-center gap-2">
                    {spreads.map((sp, i) => {
                      const isActive = i === safeSpreadIndex;
                      return (
                        <button
                          key={sp.id}
                          type="button"
                          onClick={() => jumpToSpread(i)}
                          aria-label={`Go to spread ${i + 1} (${formatSpreadRange(sp, photoList.length)})`}
                          className={`h-2 rounded-full transition-all duration-300 cursor-pointer ${isActive
                              ? `w-8 bg-gradient-to-r ${themeConfig?.accentGradient || "from-pink-500 to-purple-500"} shadow-sm`
                              : isPageDark
                                ? "w-2 bg-purple-300/45 hover:bg-purple-200/75"
                                : "w-2 bg-pink-300/70 hover:bg-pink-400/90"
                            }`}
                        />
                      );
                    })}
                  </div>

                  <p className={`text-xs font-serif italic ${mutedTextClass}`}>
                    Spread {safeSpreadIndex + 1} of {spreads.length} ·{" "}
                    {formatSpreadRange(activeSpread, photoList.length)}
                  </p>

                  {editable && (swapNotice || swapSourceIndex !== null) && (
                    <div className="inline-flex items-center gap-2 px-3.5 py-1.5 rounded-full text-xs font-medium bg-amber-100 text-amber-900 border border-amber-300 shadow-sm">
                      <ArrowLeftRight className="w-3.5 h-3.5" />
                      <span>
                        {swapNotice
                          ? swapNotice
                          : `Selected photo #${swapSourceIndex + 1} — click another frame's ⇄ button to swap`}
                      </span>
                      {swapSourceIndex !== null && !swapNotice && (
                        <button
                          type="button"
                          onClick={() => setSwapSourceIndex(null)}
                          className="ml-1 underline cursor-pointer"
                        >
                          Cancel
                        </button>
                      )}
                    </div>
                  )}

                  {isOnLastSpread && (
                    <button
                      type="button"
                      onClick={() => closeAlbum(true)}
                      className={`mt-1 inline-flex items-center gap-2 px-5 py-2 rounded-full text-xs font-semibold text-white bg-gradient-to-r ${accentGradient} shadow-md hover:opacity-95 transition-all cursor-pointer`}
                    >
                      <Check className="w-3.5 h-3.5" />
                      <span>Finish &amp; Close Album</span>
                    </button>
                  )}
                </div>
              )}
            </div>

            {/* MOBILE (< md): Closed Cover or Single-Page Physical Album Leaf (identical 4:5 aspect ratio!) */}
            <div className="md:hidden" style={{ perspective: "1600px" }}>
              <AnimatePresence mode="wait">
                {!isBookOpen ? (
                  <motion.div
                    key="mobile-closed"
                    initial={shouldReduceMotion ? { opacity: 0 } : { opacity: 0.25, rotateY: 75, transformOrigin: "left center" }}
                    animate={shouldReduceMotion ? { opacity: 1 } : { opacity: 1, rotateY: 0, transformOrigin: "left center" }}
                    exit={shouldReduceMotion ? { opacity: 0 } : { opacity: 0.25, rotateY: -75, transformOrigin: "left center" }}
                    transition={{ duration: 0.34, ease: [0.45, 0, 0.55, 1] }}
                  >
                    <ClosedAlbumCover
                      photoCount={photoList.length}
                      spreadCount={spreads.length}
                      recipientName={recipientName}
                      material={material}
                      accentGradient={accentGradient}
                      onOpen={openAlbum}
                      isCompleted={hasFinishedBook}
                    />
                  </motion.div>
                ) : (
                  <motion.div
                    key="mobile-open"
                    initial={shouldReduceMotion ? { opacity: 0 } : { opacity: 0.25, rotateY: -75, transformOrigin: "left center" }}
                    animate={shouldReduceMotion ? { opacity: 1 } : { opacity: 1, rotateY: 0, transformOrigin: "left center" }}
                    exit={shouldReduceMotion ? { opacity: 0 } : { opacity: 0.25, rotateY: 75, transformOrigin: "left center" }}
                    transition={{ duration: 0.34, ease: [0.45, 0, 0.55, 1] }}
                    className="relative w-full max-w-[340px] mx-auto pt-2"
                    onTouchStart={handleTouchStart}
                    onTouchEnd={(e) => handleTouchEnd(e, true)}
                  >
                    <div
                      className={`relative rounded-[14px] p-[8px] pb-[10px] bg-gradient-to-br ${material.coverOuter} border ${material.coverTrim} album-linen-cover ${material.surfaceShadow}`}
                      style={{ backgroundColor: "#4a1c2b", perspective: "1200px" }}
                    >
                      <div className="relative flex items-stretch h-[410px]">
                        <div
                          aria-hidden="true"
                          className="shrink-0 rounded-l-[3px]"
                          style={{
                            width: `${mobileStack.left}px`,
                            backgroundImage: `repeating-linear-gradient(90deg, ${material.edgeHighlight} 0px, ${material.edgeHighlight} 1px, ${material.edgeColor} 1px, ${material.edgeColor} 2px)`,
                          }}
                        />

                        <div className={`relative flex-1 overflow-hidden rounded-[2px] ${material.pageBg}`}>
                          <AnimatePresence mode="wait">
                            <motion.div
                              key={currentMobilePhoto.id ?? safeMobileIndex}
                              initial={
                                shouldReduceMotion
                                  ? { opacity: 0 }
                                  : { opacity: 0.4, rotateY: -22, transformOrigin: "left center" }
                              }
                              animate={
                                shouldReduceMotion
                                  ? { opacity: 1 }
                                  : { opacity: 1, rotateY: 0, transformOrigin: "left center" }
                              }
                              exit={
                                shouldReduceMotion
                                  ? { opacity: 0 }
                                  : { opacity: 0.2, rotateY: 18, transformOrigin: "left center" }
                              }
                              transition={{ duration: 0.35, ease: [0.22, 1, 0.36, 1] }}
                              className={`h-full flex flex-col justify-between p-3.5 bg-gradient-to-br ${material.pageSurface} album-page-paper`}
                            >
                              <div className="flex-1 min-h-0 flex">
                                <AlbumPhotoFrame
                                  entry={{ photo: currentMobilePhoto, photoIndex: safeMobileIndex }}
                                  recipientName={recipientName}
                                  material={material}
                                  framePref={getEffectivePref(currentMobilePhoto, safeMobileIndex)}
                                  onSelect={setActivePhotoIndex}
                                  onUpdatePref={handleSaveFramePref}
                                  editable={editable}
                                  swapEnabled={Boolean(editable && onSwapPhotos && photoList.length > 1)}
                                  isSwapSource={swapSourceIndex === safeMobileIndex}
                                  isDropTarget={dropTargetIndex === safeMobileIndex}
                                  onSwapPointerDown={handleSwapPointerDown}
                                  variant="hero"
                                  width={900}
                                />
                              </div>

                              <div
                                className={`pt-2 flex items-center justify-between text-[10px] font-serif font-semibold tracking-widest ${material.inkMuted}`}
                              >
                                <span>
                                  {String(safeMobileIndex + 1).padStart(2, "0")} /{" "}
                                  {String(photoList.length).padStart(2, "0")}
                                </span>
                                <span className="uppercase tracking-[0.16em] text-[9px] font-sans">
                                  {editable ? "Drag to frame" : "Swipe page"}
                                </span>
                              </div>
                            </motion.div>
                          </AnimatePresence>

                          <div
                            aria-hidden="true"
                            className="absolute inset-y-0 left-0 w-7 pointer-events-none album-spine-gutter-right opacity-65"
                          />
                        </div>

                        <div
                          aria-hidden="true"
                          className="shrink-0 rounded-r-[3px] transition-all duration-300"
                          style={{
                            width: `${mobileStack.right}px`,
                            backgroundImage: `repeating-linear-gradient(90deg, ${material.edgeColor} 0px, ${material.edgeColor} 1px, ${material.edgeHighlight} 1px, ${material.edgeHighlight} 2px)`,
                          }}
                        />
                      </div>
                    </div>

                    {/* Mobile Controls */}
                    <div className="mt-5 flex items-center justify-center gap-4">
                      <button
                        type="button"
                        onClick={() => turnMobilePage(-1)}
                        disabled={safeMobileIndex === 0}
                        aria-label="Previous photo page"
                        className={`w-11 h-11 rounded-full border backdrop-blur-md shadow-sm flex items-center justify-center cursor-pointer disabled:opacity-30 ${material.chipBg}`}
                      >
                        <ChevronLeft className="w-5 h-5" />
                      </button>

                      <span className={`text-xs font-serif italic ${mutedTextClass}`}>
                        Page {safeMobileIndex + 1} of {photoList.length}
                      </span>

                      <button
                        type="button"
                        onClick={() => turnMobilePage(1)}
                        aria-label={isOnLastMobilePage ? "Finish and close album" : "Next photo page"}
                        className={`w-11 h-11 rounded-full border backdrop-blur-md shadow-sm flex items-center justify-center cursor-pointer ${
                          isOnLastMobilePage
                            ? `bg-gradient-to-r ${accentGradient} text-white border-white/40`
                            : material.chipBg
                        }`}
                      >
                        {isOnLastMobilePage ? (
                          <Check className="w-4 h-4" />
                        ) : (
                          <ChevronRight className="w-5 h-5" />
                        )}
                      </button>
                    </div>

                    {isOnLastMobilePage && (
                      <button
                        type="button"
                        onClick={() => closeAlbum(true)}
                        className={`mt-3 inline-flex items-center gap-2 px-5 py-2.5 rounded-full text-xs font-semibold text-white bg-gradient-to-r ${accentGradient} shadow-md cursor-pointer`}
                      >
                        <Check className="w-3.5 h-3.5" />
                        <span>Finish &amp; Close Album</span>
                      </button>
                    )}
                  </motion.div>
                )}
              </AnimatePresence>
            </div>
          </motion.div>
        ) : (
          /* ================================================================
           * GRID OVERVIEW MODE
           * ================================================================ */
          <motion.div
            key="grid-view"
            initial={{ opacity: 0, y: 16 }}
            animate={{ opacity: 1, y: 0 }}
            exit={{ opacity: 0, y: -12 }}
            transition={{ duration: 0.4 }}
            className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-6 sm:gap-8 text-left"
          >
            {photoList.map((item, index) => {
              const cardOptimizedUrl = getOptimizedCloudinaryUrl(
                item.secure_url || item.storage_path,
                { width: 800, quality: "auto" }
              );
              const pref = getEffectivePref(item, index);
              const imgStyle = getFrameImageStyle(pref);

              return (
                <motion.div
                  key={item.id ?? index}
                  initial={{ opacity: 0, y: 20 }}
                  whileInView={{ opacity: 1, y: 0 }}
                  viewport={{ once: true, margin: "-40px" }}
                  transition={{ duration: 0.45, delay: Math.min(index * 0.05, 0.35) }}
                  whileHover={{ y: -6, scale: 1.015 }}
                  onClick={() => setActivePhotoIndex(index)}
                  className={`group cursor-pointer rounded-3xl text-left ${material.isDark
                      ? "bg-[#1f1733]/75 border border-purple-400/25 shadow-[0_14px_38px_rgba(0,0,0,0.4)]"
                      : "glass-panel"
                    } p-3.5 sm:p-4 transition-all flex flex-col justify-between`}
                >
                  <div className={`relative aspect-[4/3] rounded-2xl overflow-hidden border ${material.matBorder} ${material.isDark ? "bg-[#140f20]" : "bg-[#f6eef2]"}`}>
                    <img
                      src={cardOptimizedUrl}
                      alt={item.caption || `Memory of ${recipientName} #${index + 1}`}
                      loading="lazy"
                      style={imgStyle}
                      className="w-full h-full transition-transform duration-700 ease-out"
                    />
                    <div className="absolute top-2.5 right-2.5 px-2.5 py-1 rounded-full bg-black/45 backdrop-blur-md text-white text-[10px] font-mono tracking-wider opacity-0 group-hover:opacity-100 transition-opacity">
                      Memory #{index + 1}
                    </div>
                    <button
                      type="button"
                      onClick={(e) => {
                        e.stopPropagation();
                        setAdjustingPhotoIndex(index);
                      }}
                      className="absolute bottom-2.5 right-2.5 inline-flex items-center gap-1 px-2.5 py-1 rounded-full bg-black/58 hover:bg-black/80 text-white text-[10px] font-medium opacity-0 group-hover:opacity-100 transition-opacity cursor-pointer"
                    >
                      <SlidersHorizontal className="w-3 h-3" />
                      <span>Frame</span>
                    </button>
                  </div>

                  <div className="pt-3.5 pb-1 px-1 space-y-1.5 flex-1 flex flex-col justify-between">
                    <p className={`text-sm font-serif italic line-clamp-2 leading-relaxed ${material.inkPrimary}`}>
                      {item.caption || (
                        <span className={`not-italic font-sans text-xs ${material.inkFaint}`}>
                          Cherished memory ✨
                        </span>
                      )}
                    </p>

                    {item.created_at && (
                      <div className={`flex items-center gap-1.5 text-[11px] font-light pt-1 border-t ${material.isDark ? "border-purple-400/15" : "border-pink-100/70"} ${material.inkFaint}`}>
                        <Calendar className="w-3 h-3 opacity-80" />
                        <span>{formatMemoryDate(item.created_at)}</span>
                      </div>
                    )}
                  </div>
                </motion.div>
              );
            })}
          </motion.div>
        )}
      </AnimatePresence>

      {/* Lightbox Modal (portaled to document.body so it escapes blurred/transformed parents) */}
      {typeof document !== "undefined" &&
        createPortal(
          <AnimatePresence>
            {activePhoto && (
              <div className="fixed inset-0 z-[120] flex items-center justify-center p-3 sm:p-6">
                <motion.div
                  initial={{ opacity: 0 }}
                  animate={{ opacity: 1 }}
                  exit={{ opacity: 0 }}
                  onClick={() => setActivePhotoIndex(null)}
                  className="fixed inset-0 bg-black/82 backdrop-blur-sm"
                />

                <motion.div
                  initial={{ opacity: 0, scale: 0.94 }}
                  animate={{ opacity: 1, scale: 1 }}
                  exit={{ opacity: 0, scale: 0.94 }}
                  transition={{ duration: 0.22, ease: "easeOut" }}
                  className="relative max-w-4xl w-full max-h-[92vh] flex flex-col rounded-3xl bg-white border border-white/50 shadow-2xl overflow-hidden z-10 my-auto text-left"
                >
                  <div className="flex items-center justify-between px-5 py-3.5 border-b border-pink-100/80 bg-white gap-2">
                    <div className="flex items-center gap-2">
                      <Sparkles className="w-4 h-4 text-pink-600" />
                      <span className="font-serif text-sm font-semibold text-gray-800">
                        Memory {activePhotoIndex + 1} of {photoList.length}
                      </span>
                    </div>

                    <div className="flex items-center gap-2">
                      <button
                        type="button"
                        onClick={() => {
                          const targetIdx = activePhotoIndex;
                          setActivePhotoIndex(null);
                          setAdjustingPhotoIndex(targetIdx);
                        }}
                        className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-full bg-pink-50 hover:bg-pink-100 text-pink-700 border border-pink-200/70 text-xs font-medium transition-colors cursor-pointer"
                      >
                        <SlidersHorizontal className="w-3.5 h-3.5" />
                        <span className="hidden sm:inline">Adjust Frame</span>
                      </button>

                      <button
                        type="button"
                        onClick={() => setActivePhotoIndex(null)}
                        className="p-1.5 rounded-full hover:bg-pink-100 text-gray-500 hover:text-gray-900 transition-colors cursor-pointer"
                        title="Close (Esc)"
                        aria-label="Close photo lightbox"
                      >
                        <X className="w-5 h-5" />
                      </button>
                    </div>
                  </div>

                  <div className="relative flex-1 bg-black/95 flex items-center justify-center min-h-[280px] sm:min-h-[420px] max-h-[68vh] overflow-hidden">
                    <img
                      src={getOptimizedCloudinaryUrl(
                        activePhoto.secure_url || activePhoto.storage_path,
                        { width: 1800, quality: "auto" }
                      )}
                      alt={activePhoto.caption || "Full resolution memory"}
                      style={{
                        objectPosition: `${activePhotoPref?.posX ?? 50}% ${activePhotoPref?.posY ?? 50}%`,
                      }}
                      className="max-w-full max-h-[68vh] object-contain select-none"
                    />

                    {photoList.length > 1 && (
                      <button
                        type="button"
                        onClick={(e) => {
                          e.stopPropagation();
                          setActivePhotoIndex((prev) =>
                            prev > 0 ? prev - 1 : photoList.length - 1
                          );
                        }}
                        className="absolute left-3 top-1/2 -translate-y-1/2 p-2.5 rounded-full bg-black/55 hover:bg-black/80 text-white transition-all cursor-pointer"
                        title="Previous memory (ArrowLeft)"
                        aria-label="Previous memory"
                      >
                        <ChevronLeft className="w-6 h-6" />
                      </button>
                    )}

                    {photoList.length > 1 && (
                      <button
                        type="button"
                        onClick={(e) => {
                          e.stopPropagation();
                          setActivePhotoIndex((prev) =>
                            prev < photoList.length - 1 ? prev + 1 : 0
                          );
                        }}
                        className="absolute right-3 top-1/2 -translate-y-1/2 p-2.5 rounded-full bg-black/55 hover:bg-black/80 text-white transition-all cursor-pointer"
                        title="Next memory (ArrowRight)"
                        aria-label="Next memory"
                      >
                        <ChevronRight className="w-6 h-6" />
                      </button>
                    )}
                  </div>

                  <div className="p-4 sm:p-5 bg-gradient-to-r from-pink-50/85 via-white to-purple-50/85 border-t border-pink-100/80 flex flex-col sm:flex-row items-start sm:items-center justify-between gap-3">
                    <div className="space-y-1 flex-1">
                      <p className="text-sm sm:text-base font-serif text-gray-800 italic">
                        {activePhoto.caption || "An unspoken memory filled with love."}
                      </p>
                      {activePhoto.created_at && (
                        <p className="text-[11px] text-gray-400 font-sans">
                          Preserved on {formatMemoryDate(activePhoto.created_at)}
                        </p>
                      )}
                    </div>

                    <div className="flex items-center gap-2 self-end sm:self-center">
                      <span className="text-xs text-pink-700 font-medium">
                        A Little Universe
                      </span>
                      <Heart className="w-3.5 h-3.5 text-pink-500 fill-pink-400" />
                    </div>
                  </div>
                </motion.div>
              </div>
            )}
          </AnimatePresence>,
          document.body
        )}

      {/* Floating Pointer Drag Ghost Card (follows cursor smoothly above all layers) */}
      {typeof document !== "undefined" &&
        dragGhost &&
        photoList[dragGhost.index] &&
        createPortal(
          <div
            aria-hidden="true"
            className="fixed z-[200] pointer-events-none rounded-lg bg-white border-2 border-amber-500 shadow-2xl p-1 w-24"
            style={{
              left: `${dragGhost.x}px`,
              top: `${dragGhost.y}px`,
              transform: "translate(-50%, -50%) rotate(-3deg)",
            }}
          >
            <div className="relative aspect-[4/3] w-full overflow-hidden rounded bg-[#ede4d8]">
              <img
                src={getOptimizedCloudinaryUrl(
                  photoList[dragGhost.index].secure_url || photoList[dragGhost.index].storage_path,
                  { width: 240, quality: "auto" }
                )}
                alt=""
                className="w-full h-full object-cover"
              />
            </div>
            <p className="text-[10px] font-semibold text-center text-gray-800 pt-0.5">
              ⇄ #{dragGhost.index + 1}
            </p>
          </div>,
          document.body
        )}

      {/* Interactive Frame Preview & Crop/Zoom Adjuster Modal */}
      {adjustingPhoto && (
        <AlbumFrameAdjusterModal
          key={getPhotoKey(adjustingPhoto, adjustingPhotoIndex)}
          photo={adjustingPhoto}
          photoIndex={adjustingPhotoIndex}
          initialPref={getEffectivePref(adjustingPhoto, adjustingPhotoIndex)}
          material={material}
          accentGradient={accentGradient}
          isOpen={Boolean(adjustingPhoto)}
          onClose={() => setAdjustingPhotoIndex(null)}
          onSave={(nextPref) => handleSaveFramePref(adjustingPhotoIndex, nextPref)}
        />
      )}
    </section>
  );
}
