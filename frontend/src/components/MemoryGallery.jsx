import { useState, useEffect, useCallback } from "react";
import { motion, AnimatePresence } from "framer-motion";
import {
  Sparkles,
  Heart,
  ChevronLeft,
  ChevronRight,
  X,
  Calendar,
} from "lucide-react";
import { getOptimizedCloudinaryUrl } from "../config/mediaConfig";

export default function MemoryGallery({
  media = [],
  loading = false,
  recipientName = "Loved One",
  themeConfig = null,
}) {
  const photoList = (media || []).filter(
    (item) => !item.media_type || item.media_type === "photo"
  );
  const [activePhotoIndex, setActivePhotoIndex] = useState(null);
  const accentGradient = themeConfig?.accentGradient || "from-pink-600 via-rose-500 to-purple-600";

  // Keyboard navigation for lightbox
  const handleKeyDown = useCallback(
    (e) => {
      if (activePhotoIndex === null) return;
      if (e.key === "Escape") {
        setActivePhotoIndex(null);
      } else if (e.key === "ArrowLeft") {
        setActivePhotoIndex((prev) => (prev > 0 ? prev - 1 : photoList.length - 1));
      } else if (e.key === "ArrowRight") {
        setActivePhotoIndex((prev) => (prev < photoList.length - 1 ? prev + 1 : 0));
      }
    },
    [activePhotoIndex, photoList.length]
  );

  useEffect(() => {
    window.addEventListener("keydown", handleKeyDown);
    return () => window.removeEventListener("keydown", handleKeyDown);
  }, [handleKeyDown]);

  const activePhoto = activePhotoIndex !== null ? photoList[activePhotoIndex] : null;

  // Loading Skeleton State
  if (loading) {
    return (
      <section className="w-full max-w-5xl mx-auto px-4 sm:px-6 py-12 sm:py-16 text-center">
        <div className="space-y-3 mb-8">
          <div className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full bg-pink-100/60 text-pink-700 text-xs font-semibold uppercase tracking-wider animate-pulse">
            <Sparkles className="w-3.5 h-3.5" />
            <span>Gathering Memories...</span>
          </div>
          <h2 className="text-2xl sm:text-3xl font-serif text-gray-800 font-light">
            Illuminating The Memory Constellation
          </h2>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 md:grid-cols-3 gap-6">
          {[1, 2, 3].map((n) => (
            <div
              key={n}
              className="rounded-3xl bg-white/50 border border-pink-100/70 p-4 shadow-sm animate-pulse space-y-3"
            >
              <div className="w-full aspect-[4/3] rounded-2xl bg-pink-100/50" />
              <div className="h-4 bg-pink-100/60 rounded-full w-3/4 mx-auto" />
            </div>
          ))}
        </div>
      </section>
    );
  }

  // Thoughtful Empty State (Zero Fabricated Content)
  if (!photoList || photoList.length === 0) {
    return (
      <section className="w-full max-w-3xl mx-auto px-4 sm:px-6 py-12 sm:py-16 text-center">
        <motion.div
          initial={{ opacity: 0, y: 15 }}
          whileInView={{ opacity: 1, y: 0 }}
          viewport={{ once: true }}
          className="rounded-3xl glass-panel-subtle border border-pink-100/80 p-8 sm:p-12 shadow-sm space-y-4"
        >
          <div className="w-14 h-14 rounded-full bg-gradient-to-tr from-pink-100 via-rose-100 to-purple-100 flex items-center justify-center mx-auto text-pink-500 shadow-inner">
            <Sparkles className="w-7 h-7" />
          </div>

          <div className="space-y-2">
            <h3 className="text-xl sm:text-2xl font-serif text-gray-800 font-medium">
              A Constellation of Memories
            </h3>
            <p className="text-xs sm:text-sm text-gray-500 font-light max-w-md mx-auto leading-relaxed">
              Photographs pinned to this universe will shine here like luminous stars in {recipientName}&apos;s constellation.
            </p>
          </div>

          <div className="pt-2 flex items-center justify-center gap-1.5 text-xs text-pink-600/70 font-serif italic">
            <Heart className="w-3.5 h-3.5 fill-pink-300 text-pink-400" />
            <span>Ready to hold your most cherished moments</span>
          </div>
        </motion.div>
      </section>
    );
  }

  return (
    <section className="w-full max-w-5xl mx-auto px-4 sm:px-6 py-12 sm:py-20 text-center relative z-10">
      {/* Section Header */}
      <motion.div
        initial={{ opacity: 0, y: 16 }}
        whileInView={{ opacity: 1, y: 0 }}
        viewport={{ once: true }}
        transition={{ duration: 0.6 }}
        className="space-y-3 mb-10 sm:mb-14"
      >
        <div className="inline-flex items-center gap-2 px-4 py-1.5 rounded-full bg-white/70 backdrop-blur-md border border-white text-xs font-semibold uppercase tracking-wider text-pink-700 shadow-sm">
          <Sparkles className="w-3.5 h-3.5 text-pink-500" />
          <span>Memory Constellation</span>
          <Heart className="w-3 h-3 text-pink-500 fill-pink-400" />
        </div>

        <h2 className="text-3xl sm:text-4xl md:text-5xl font-serif text-gray-900 font-light tracking-tight">
          <span>Moments Treasured In </span>
          <span className={`italic font-normal text-transparent bg-clip-text bg-gradient-to-r ${accentGradient}`}>
            Time
          </span>
        </h2>
        <p className="text-xs sm:text-sm text-gray-500 font-light max-w-lg mx-auto">
          Every photograph is a constellation star holding warmth, laughter, and affection for {recipientName}.
        </p>
      </motion.div>

      {/* Photo Cards Grid */}
      <motion.div
        layout
        className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-6 sm:gap-8 text-left"
      >
        {photoList.map((item, index) => {
          const cardOptimizedUrl = getOptimizedCloudinaryUrl(
            item.secure_url || item.storage_path,
            { width: 800, quality: "auto" }
          );

          return (
            <motion.div
              key={item.id}
              initial={{ opacity: 0, y: 25 }}
              whileInView={{ opacity: 1, y: 0 }}
              viewport={{ once: true, margin: "-50px" }}
              transition={{ duration: 0.5, delay: index * 0.08 }}
              whileHover={{ y: -6, scale: 1.02 }}
              onClick={() => setActivePhotoIndex(index)}
              className="group cursor-pointer rounded-3xl bg-white/85 backdrop-blur-md border border-white/90 p-3.5 sm:p-4 shadow-[0_10px_30px_rgba(224,122,153,0.12)] hover:shadow-[0_16px_40px_rgba(224,122,153,0.22)] transition-all flex flex-col justify-between"
            >
              {/* Polaroid-Inspired Image Frame */}
              <div className="relative aspect-[4/3] rounded-2xl overflow-hidden bg-gradient-to-tr from-pink-50 to-purple-50 border border-pink-100/60">
                <img
                  src={cardOptimizedUrl}
                  alt={item.caption || `Memory of ${recipientName} #${index + 1}`}
                  loading="lazy"
                  className="w-full h-full object-cover transition-transform duration-700 ease-out group-hover:scale-108"
                />

                {/* Subtle Star Accent Pill */}
                <div className="absolute top-2.5 right-2.5 px-2.5 py-1 rounded-full bg-black/45 backdrop-blur-md text-white text-[10px] font-mono tracking-wider opacity-0 group-hover:opacity-100 transition-opacity">
                  Memory #{index + 1}
                </div>
              </div>

              {/* Romantic Caption & Date */}
              <div className="pt-3.5 pb-1 px-1 space-y-1.5 flex-1 flex flex-col justify-between">
                <p className="text-sm font-serif text-gray-800 line-clamp-2 italic leading-relaxed group-hover:text-pink-700 transition-colors">
                  {item.caption || (
                    <span className="text-gray-400 not-italic font-sans text-xs">
                      Cherished memory ✨
                    </span>
                  )}
                </p>

                {item.created_at && (
                  <div className="flex items-center gap-1.5 text-[11px] text-gray-400 font-light pt-1 border-t border-pink-50">
                    <Calendar className="w-3 h-3 text-pink-400" />
                    <span>
                      {new Date(item.created_at).toLocaleDateString(undefined, {
                        month: "long",
                        day: "numeric",
                        year: "numeric",
                      })}
                    </span>
                  </div>
                )}
              </div>
            </motion.div>
          );
        })}
      </motion.div>

      {/* Lightbox Modal */}
      <AnimatePresence>
        {activePhoto && (
          <div className="fixed inset-0 z-50 flex items-center justify-center p-3 sm:p-6">
            {/* Backdrop */}
            <motion.div
              initial={{ opacity: 0 }}
              animate={{ opacity: 1 }}
              exit={{ opacity: 0 }}
              onClick={() => setActivePhotoIndex(null)}
              className="fixed inset-0 bg-black/85 backdrop-blur-md"
            />

            {/* Lightbox Container */}
            <motion.div
              initial={{ opacity: 0, scale: 0.92 }}
              animate={{ opacity: 1, scale: 1 }}
              exit={{ opacity: 0, scale: 0.92 }}
              transition={{ type: "spring", stiffness: 300, damping: 28 }}
              className="relative max-w-4xl w-full max-h-[92vh] flex flex-col rounded-3xl bg-white/95 backdrop-blur-xl border border-white/40 shadow-2xl overflow-hidden z-10 my-auto text-left"
            >
              {/* Top Controls Bar */}
              <div className="flex items-center justify-between px-5 py-3.5 border-b border-pink-100 bg-white/80">
                <div className="flex items-center gap-2">
                  <Sparkles className="w-4 h-4 text-pink-600" />
                  <span className="font-serif text-sm font-semibold text-gray-800">
                    Memory {activePhotoIndex + 1} of {photoList.length}
                  </span>
                </div>

                <button
                  type="button"
                  onClick={() => setActivePhotoIndex(null)}
                  className="p-1.5 rounded-full hover:bg-pink-100 text-gray-500 hover:text-gray-900 transition-colors cursor-pointer"
                  title="Close (Esc)"
                >
                  <X className="w-5 h-5" />
                </button>
              </div>

              {/* Main Image Stage */}
              <div className="relative flex-1 bg-black/95 flex items-center justify-center min-h-[300px] sm:min-h-[460px] max-h-[68vh] overflow-hidden">
                <img
                  src={getOptimizedCloudinaryUrl(
                    activePhoto.secure_url || activePhoto.storage_path,
                    { width: 1800, quality: "auto" }
                  )}
                  alt={activePhoto.caption || "Full resolution memory"}
                  className="max-w-full max-h-[68vh] object-contain select-none"
                />

                {/* Left Arrow Button */}
                {photoList.length > 1 && (
                  <button
                    type="button"
                    onClick={(e) => {
                      e.stopPropagation();
                      setActivePhotoIndex((prev) =>
                        prev > 0 ? prev - 1 : photoList.length - 1
                      );
                    }}
                    className="absolute left-3 top-1/2 -translate-y-1/2 p-2.5 rounded-full bg-black/50 hover:bg-black/75 text-white backdrop-blur-sm transition-all cursor-pointer"
                    title="Previous memory (ArrowLeft)"
                  >
                    <ChevronLeft className="w-6 h-6" />
                  </button>
                )}

                {/* Right Arrow Button */}
                {photoList.length > 1 && (
                  <button
                    type="button"
                    onClick={(e) => {
                      e.stopPropagation();
                      setActivePhotoIndex((prev) =>
                        prev < photoList.length - 1 ? prev + 1 : 0
                      );
                    }}
                    className="absolute right-3 top-1/2 -translate-y-1/2 p-2.5 rounded-full bg-black/50 hover:bg-black/75 text-white backdrop-blur-sm transition-all cursor-pointer"
                    title="Next memory (ArrowRight)"
                  >
                    <ChevronRight className="w-6 h-6" />
                  </button>
                )}
              </div>

              {/* Bottom Caption Bar */}
              <div className="p-4 sm:p-5 bg-gradient-to-r from-pink-50/80 via-white to-purple-50/80 border-t border-pink-100 flex flex-col sm:flex-row items-start sm:items-center justify-between gap-3">
                <div className="space-y-1 flex-1">
                  <p className="text-sm sm:text-base font-serif text-gray-800 italic">
                    {activePhoto.caption || "An unspoken memory filled with love."}
                  </p>
                  {activePhoto.created_at && (
                    <p className="text-[11px] text-gray-400 font-sans">
                      Preserved on{" "}
                      {new Date(activePhoto.created_at).toLocaleDateString(undefined, {
                        month: "long",
                        day: "numeric",
                        year: "numeric",
                      })}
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
      </AnimatePresence>
    </section>
  );
}
