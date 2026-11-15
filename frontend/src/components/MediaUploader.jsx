import { useState, useRef, useEffect } from "react";
import { motion, AnimatePresence } from "framer-motion";
import {
  UploadCloud,
  X,
  CheckCircle2,
  AlertCircle,
  RefreshCw,
  Loader2,
  Sparkles,
} from "lucide-react";
import { validateMediaFile, MEDIA_POLICY } from "../config/mediaConfig";
import universeApi from "../api/universeApi";

/**
 * Format bytes into human-readable string.
 */
function formatFileSize(bytes) {
  if (bytes === 0) return "0 Bytes";
  const k = 1024;
  const sizes = ["Bytes", "KB", "MB", "GB"];
  const i = Math.floor(Math.log(bytes) / Math.log(k));
  return `${parseFloat((bytes / Math.pow(k, i)).toFixed(1))} ${sizes[i]}`;
}

export default function MediaUploader({
  slug,
  editToken,
  onMediaUploaded,
  existingCount = 0,
}) {
  const [dragOver, setDragOver] = useState(false);
  const [queue, setQueue] = useState([]);
  const [globalError, setGlobalError] = useState(null);
  const [isProcessingAll, setIsProcessingAll] = useState(false);
  const fileInputRef = useRef(null);

  // Clean up object URLs on unmount to prevent memory leaks
  useEffect(() => {
    return () => {
      queue.forEach((item) => {
        if (item.previewUrl) URL.revokeObjectURL(item.previewUrl);
      });
    };
  }, [queue]);

  const handleFilesSelected = (filesList) => {
    setGlobalError(null);
    if (!filesList || filesList.length === 0) return;

    const files = Array.from(filesList);
    const newItems = [];
    const errors = [];

    const availableSlots = MEDIA_POLICY.MAX_PHOTOS_PER_UNIVERSE - (existingCount + queue.length);
    if (availableSlots <= 0) {
      setGlobalError(
        `Maximum photo limit of ${MEDIA_POLICY.MAX_PHOTOS_PER_UNIVERSE} reached for this universe.`
      );
      return;
    }

    const filesToProcess = files.slice(0, availableSlots);
    if (files.length > availableSlots) {
      errors.push(`Only ${availableSlots} more photo(s) can be added (limit: ${MEDIA_POLICY.MAX_PHOTOS_PER_UNIVERSE}).`);
    }

    filesToProcess.forEach((file) => {
      const validation = validateMediaFile(file);
      if (!validation.valid) {
        errors.push(`${file.name}: ${validation.error}`);
        return;
      }

      // Prevent exact duplicate file selection in current queue
      const isDuplicate = queue.some(
        (q) => q.file.name === file.name && q.file.size === file.size && q.file.lastModified === file.lastModified
      );
      if (isDuplicate) {
        errors.push(`${file.name} is already in the upload queue.`);
        return;
      }

      const id = `${Date.now()}-${Math.random().toString(36).substring(2, 9)}`;
      const previewUrl = URL.createObjectURL(file);

      newItems.push({
        id,
        file,
        previewUrl,
        caption: "",
        status: "ready", // ready, uploading, verifying, completed, error
        progress: 0,
        errorMessage: null,
        result: null,
      });
    });

    if (errors.length > 0) {
      setGlobalError(errors.join(" "));
    }

    if (newItems.length > 0) {
      setQueue((prev) => [...prev, ...newItems]);
    }

    // Reset input element
    if (fileInputRef.current) {
      fileInputRef.current.value = "";
    }
  };

  const handleDragOver = (e) => {
    e.preventDefault();
    e.stopPropagation();
    setDragOver(true);
  };

  const handleDragLeave = (e) => {
    e.preventDefault();
    e.stopPropagation();
    setDragOver(false);
  };

  const handleDrop = (e) => {
    e.preventDefault();
    e.stopPropagation();
    setDragOver(false);
    if (e.dataTransfer?.files) {
      handleFilesSelected(e.dataTransfer.files);
    }
  };

  const updateQueueItem = (id, updates) => {
    setQueue((prev) =>
      prev.map((item) => (item.id === id ? { ...item, ...updates } : item))
    );
  };

  const removeQueueItem = (id) => {
    setQueue((prev) => {
      const item = prev.find((i) => i.id === id);
      if (item?.previewUrl) URL.revokeObjectURL(item.previewUrl);
      return prev.filter((i) => i.id !== id);
    });
  };

  /**
   * Execute signed upload pipeline for a single queue item.
   */
  const uploadSingleItem = async (item) => {
    if (!editToken) {
      updateQueueItem(item.id, {
        status: "error",
        errorMessage: "Secret edit token is required for upload authorization.",
      });
      return;
    }

    updateQueueItem(item.id, {
      status: "uploading",
      progress: 5,
      errorMessage: null,
    });

    try {
      // Step 1: Request signed upload configuration from backend
      const signatureData = await universeApi.getMediaUploadSignature(
        slug,
        item.file.type,
        editToken
      );

      updateQueueItem(item.id, { progress: 20 });

      // Step 2: Upload file directly to Cloudinary
      const cloudinaryResponse = await universeApi.uploadToCloudinary(
        signatureData,
        item.file,
        (percent) => {
          // Map Cloudinary 0-100 to overall 20-85%
          const mapped = 20 + Math.round(percent * 0.65);
          updateQueueItem(item.id, { progress: mapped });
        }
      );

      // Step 3: Authoritative backend verification and database persistence
      updateQueueItem(item.id, { status: "verifying", progress: 90 });

      const verifiedRecord = await universeApi.verifyMedia(
        slug,
        {
          public_id: cloudinaryResponse.public_id,
          caption: item.caption.trim() || null,
          display_order: existingCount + 1,
        },
        editToken
      );

      updateQueueItem(item.id, {
        status: "completed",
        progress: 100,
        result: verifiedRecord,
      });

      if (onMediaUploaded) {
        onMediaUploaded(verifiedRecord);
      }
    } catch (err) {
      updateQueueItem(item.id, {
        status: "error",
        errorMessage: err.message || "Upload or verification failed.",
      });
    }
  };

  /**
   * Upload all pending/failed items in the queue sequentially.
   */
  const handleUploadAll = async () => {
    setIsProcessingAll(true);
    setGlobalError(null);

    const pending = queue.filter(
      (item) => item.status === "ready" || item.status === "error"
    );

    for (const item of pending) {
      await uploadSingleItem(item);
    }

    setIsProcessingAll(false);
  };

  const pendingCount = queue.filter(
    (i) => i.status === "ready" || i.status === "error"
  ).length;

  return (
    <div className="space-y-6">
      {/* Drag & Drop Upload Zone */}
      <div
        onDragOver={handleDragOver}
        onDragLeave={handleDragLeave}
        onDrop={handleDrop}
        onClick={() => fileInputRef.current?.click()}
        className={`relative border-2 border-dashed rounded-3xl p-8 sm:p-10 text-center transition-all cursor-pointer select-none ${
          dragOver
            ? "border-pink-500 bg-pink-100/60 shadow-lg shadow-pink-200/50 scale-[1.01]"
            : "border-pink-200/80 bg-white/70 hover:bg-white/90 hover:border-pink-300"
        }`}
      >
        <input
          ref={fileInputRef}
          type="file"
          multiple
          accept="image/jpeg,image/png,image/webp"
          className="hidden"
          onChange={(e) => handleFilesSelected(e.target.files)}
        />

        <div className="max-w-md mx-auto space-y-3">
          <div className="w-14 h-14 rounded-full bg-gradient-to-tr from-pink-100 to-purple-100 flex items-center justify-center mx-auto text-pink-600 shadow-inner">
            <UploadCloud className="w-7 h-7 animate-pulse" />
          </div>

          <div className="space-y-1">
            <h3 className="text-base sm:text-lg font-serif font-semibold text-gray-800">
              Pin Photographs to This Universe
            </h3>
            <p className="text-xs sm:text-sm text-gray-500 font-light">
              Drag & drop cherished relationship photos, or{" "}
              <span className="font-semibold text-pink-600 underline">browse files</span>
            </p>
          </div>

          <div className="flex items-center justify-center gap-3 text-[11px] text-gray-400 font-light pt-1">
            <span>Supports JPEG, PNG, WebP</span>
            <span>•</span>
            <span>Up to {MEDIA_POLICY.MAX_FILE_SIZE_LABEL} each</span>
            <span>•</span>
            <span>Max {MEDIA_POLICY.MAX_PHOTOS_PER_UNIVERSE} photos</span>
          </div>
        </div>
      </div>

      {/* Global Error Banner */}
      {globalError && (
        <motion.div
          initial={{ opacity: 0, y: -8 }}
          animate={{ opacity: 1, y: 0 }}
          className="p-3.5 rounded-2xl bg-rose-50 border border-rose-200 text-rose-800 text-xs flex items-start gap-2.5"
        >
          <AlertCircle className="w-4 h-4 flex-shrink-0 text-rose-600 mt-0.5" />
          <p className="flex-1 font-medium">{globalError}</p>
        </motion.div>
      )}

      {/* Upload Queue Section */}
      {queue.length > 0 && (
        <div className="space-y-4">
          <div className="flex items-center justify-between px-1">
            <div className="flex items-center gap-2">
              <Sparkles className="w-4 h-4 text-pink-600" />
              <span className="text-xs font-semibold uppercase tracking-wider text-gray-700">
                Selected Photos ({queue.length})
              </span>
            </div>

            {pendingCount > 0 && (
              <button
                type="button"
                disabled={isProcessingAll}
                onClick={handleUploadAll}
                className={`inline-flex items-center gap-2 px-5 py-2 rounded-full text-xs font-semibold text-white bg-gradient-to-r from-pink-500 via-rose-500 to-purple-500 hover:from-pink-600 hover:to-purple-600 shadow-md transition-all cursor-pointer ${
                  isProcessingAll ? "opacity-75 cursor-wait" : ""
                }`}
              >
                {isProcessingAll ? (
                  <>
                    <Loader2 className="w-3.5 h-3.5 animate-spin" />
                    <span>Uploading...</span>
                  </>
                ) : (
                  <>
                    <UploadCloud className="w-3.5 h-3.5" />
                    <span>Upload {pendingCount} {pendingCount === 1 ? "Photo" : "Photos"}</span>
                  </>
                )}
              </button>
            )}
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <AnimatePresence>
              {queue.map((item) => (
                <motion.div
                  key={item.id}
                  layout
                  initial={{ opacity: 0, scale: 0.95 }}
                  animate={{ opacity: 1, scale: 1 }}
                  exit={{ opacity: 0, scale: 0.9 }}
                  className="p-3.5 rounded-2xl bg-white/90 border border-pink-100 shadow-sm flex flex-col justify-between gap-3 text-left relative overflow-hidden"
                >
                  <div className="flex gap-3">
                    {/* Thumbnail Preview */}
                    <div className="w-16 h-16 rounded-xl overflow-hidden bg-pink-50 border border-pink-100 flex-shrink-0 relative">
                      <img
                        src={item.previewUrl}
                        alt="Preview"
                        className="w-full h-full object-cover"
                      />
                      {item.status === "completed" && (
                        <div className="absolute inset-0 bg-emerald-500/30 flex items-center justify-center backdrop-blur-[1px]">
                          <CheckCircle2 className="w-6 h-6 text-white drop-shadow" />
                        </div>
                      )}
                    </div>

                    {/* Metadata & Caption */}
                    <div className="flex-1 min-w-0 space-y-1">
                      <div className="flex items-start justify-between gap-1">
                        <p className="text-xs font-medium text-gray-800 truncate" title={item.file.name}>
                          {item.file.name}
                        </p>
                        {item.status !== "uploading" && item.status !== "verifying" && (
                          <button
                            type="button"
                            onClick={() => removeQueueItem(item.id)}
                            className="p-1 rounded-full text-gray-400 hover:text-gray-600 hover:bg-gray-100 transition-colors"
                            title="Remove"
                          >
                            <X className="w-3.5 h-3.5" />
                          </button>
                        )}
                      </div>

                      <p className="text-[10px] text-gray-400 font-light">
                        {formatFileSize(item.file.size)}
                      </p>

                      {/* Caption Input */}
                      {item.status !== "completed" ? (
                        <input
                          type="text"
                          placeholder="Add a loving memory caption..."
                          value={item.caption}
                          disabled={item.status === "uploading" || item.status === "verifying"}
                          onChange={(e) => updateQueueItem(item.id, { caption: e.target.value })}
                          className="w-full px-2.5 py-1 text-xs rounded-lg border border-pink-100 bg-pink-50/40 focus:bg-white focus:outline-none focus:ring-1 focus:ring-pink-400 text-gray-700 placeholder-gray-400 transition-all"
                        />
                      ) : (
                        <p className="text-xs text-gray-600 italic line-clamp-1">
                          {item.caption || "No caption added"}
                        </p>
                      )}
                    </div>
                  </div>

                  {/* Status & Progress Bar */}
                  <div className="space-y-1.5 pt-1 border-t border-pink-50">
                    <div className="flex items-center justify-between text-[11px]">
                      {item.status === "ready" && (
                        <span className="text-gray-500 font-medium">Ready to upload</span>
                      )}
                      {item.status === "uploading" && (
                        <span className="text-pink-600 font-medium flex items-center gap-1">
                          <Loader2 className="w-3 h-3 animate-spin" />
                          <span>Uploading directly to cloud ({item.progress}%)</span>
                        </span>
                      )}
                      {item.status === "verifying" && (
                        <span className="text-purple-600 font-medium flex items-center gap-1">
                          <Loader2 className="w-3 h-3 animate-spin" />
                          <span>Verifying asset...</span>
                        </span>
                      )}
                      {item.status === "completed" && (
                        <span className="text-emerald-600 font-semibold flex items-center gap-1">
                          <CheckCircle2 className="w-3 h-3" />
                          <span>Preserved in constellation ✨</span>
                        </span>
                      )}
                      {item.status === "error" && (
                        <span className="text-rose-600 font-medium flex items-center gap-1 truncate" title={item.errorMessage}>
                          <AlertCircle className="w-3 h-3 flex-shrink-0" />
                          <span className="truncate">{item.errorMessage || "Failed"}</span>
                        </span>
                      )}

                      {/* Retry Button */}
                      {item.status === "error" && (
                        <button
                          type="button"
                          onClick={() => uploadSingleItem(item)}
                          className="inline-flex items-center gap-1 text-[11px] font-semibold text-rose-700 hover:text-rose-900 underline ml-2"
                        >
                          <RefreshCw className="w-3 h-3" />
                          <span>Retry</span>
                        </button>
                      )}
                    </div>

                    {(item.status === "uploading" || item.status === "verifying") && (
                      <div className="w-full h-1.5 rounded-full bg-pink-100 overflow-hidden">
                        <div
                          className="h-full bg-gradient-to-r from-pink-500 to-purple-500 transition-all duration-300 rounded-full"
                          style={{ width: `${item.progress}%` }}
                        />
                      </div>
                    )}
                  </div>
                </motion.div>
              ))}
            </AnimatePresence>
          </div>
        </div>
      )}
    </div>
  );
}
