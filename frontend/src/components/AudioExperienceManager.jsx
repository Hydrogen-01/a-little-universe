import { useState, useEffect, useRef } from "react";
import {
  Music,
  Upload,
  Play,
  Pause,
  Check,
  Trash2,
  AlertCircle,
  Loader2,
  Info,
  Disc3,
} from "lucide-react";
import universeApi from "../api/universeApi";
import { AUDIO_CONFIG, AUDIO_CATEGORIES, FALLBACK_CATALOG } from "../config/audioConfig";

function formatSeconds(secs) {
  if (!secs) return "0:00";
  const m = Math.floor(secs / 60);
  const s = Math.floor(secs % 60);
  return `${m}:${s < 10 ? "0" : ""}${s}`;
}

export default function AudioExperienceManager({
  slug,
  editToken,
  currentAudio,
  onAudioUpdated,
}) {
  const [activeTab, setActiveTab] = useState("library"); // "library" | "upload"
  const [catalog, setCatalog] = useState(FALLBACK_CATALOG);
  const [selectedCategory, setSelectedCategory] = useState("all");
  const [loadingLibrary, setLoadingLibrary] = useState(true);

  // Preview player state
  const [previewTrackId, setPreviewTrackId] = useState(null);
  const [isPreviewPlaying, setIsPreviewPlaying] = useState(false);
  const previewAudioRef = useRef(null);

  // Upload state
  const [selectedFile, setSelectedFile] = useState(null);
  const [customTitle, setCustomTitle] = useState("");
  const [customArtist, setCustomArtist] = useState("");
  const [uploadProgress, setUploadProgress] = useState(0);
  const [isUploading, setIsUploading] = useState(false);
  const [uploadError, setUploadError] = useState(null);
  const [isSaving, setIsSaving] = useState(false);
  const fileInputRef = useRef(null);

  // Master enable/disable state
  const isAudioConfigured = Boolean(currentAudio?.is_configured && currentAudio?.audio_url);
  const isAudioEnabled = Boolean(currentAudio?.is_enabled);

  // Fetch catalog on mount
  useEffect(() => {
    universeApi
      .getAudioLibrary()
      .then((data) => {
        if (data?.tracks && data.tracks.length > 0) {
          setCatalog(data.tracks);
        }
        setLoadingLibrary(false);
      })
      .catch(() => {
        setLoadingLibrary(false);
      });

    return () => {
      if (previewAudioRef.current) {
        previewAudioRef.current.pause();
        previewAudioRef.current.src = "";
      }
    };
  }, []);

  // Handle inline audio preview toggle
  const togglePreview = (track) => {
    if (previewTrackId === track.id && isPreviewPlaying) {
      if (previewAudioRef.current) {
        previewAudioRef.current.pause();
      }
      setIsPreviewPlaying(false);
      return;
    }

    if (!previewAudioRef.current) {
      previewAudioRef.current = new Audio();
      previewAudioRef.current.onended = () => setIsPreviewPlaying(false);
      previewAudioRef.current.onerror = () => setIsPreviewPlaying(false);
    }

    previewAudioRef.current.src = track.preview_url || track.audio_url;
    previewAudioRef.current
      .play()
      .then(() => {
        setPreviewTrackId(track.id);
        setIsPreviewPlaying(true);
      })
      .catch(() => {
        setIsPreviewPlaying(false);
      });
  };

  // Select a track from built-in catalog
  const handleSelectBuiltin = async (track) => {
    if (!slug || !editToken) return;
    setIsSaving(true);
    try {
      const updated = await universeApi.updateUniverseAudio(
        slug,
        {
          audio_source: "builtin",
          builtin_track_id: track.id,
          is_enabled: true,
          title: track.title,
          artist: track.artist,
        },
        editToken
      );
      if (onAudioUpdated) onAudioUpdated(updated);
    } catch (err) {
      alert(err.message || "Failed to select soundtrack.");
    } finally {
      setIsSaving(false);
    }
  };

  // Master Enable / Disable Toggle
  const handleToggleEnabled = async () => {
    if (!slug || !editToken || !currentAudio) return;
    setIsSaving(true);
    try {
      const updated = await universeApi.updateUniverseAudio(
        slug,
        {
          audio_source: currentAudio.audio_source || "builtin",
          builtin_track_id: currentAudio.builtin_track_id,
          uploaded_media_id: currentAudio.uploaded_media_id,
          is_enabled: !isAudioEnabled,
          title: currentAudio.title,
          artist: currentAudio.artist,
        },
        editToken
      );
      if (onAudioUpdated) onAudioUpdated(updated);
    } catch (err) {
      alert(err.message || "Failed to toggle soundtrack state.");
    } finally {
      setIsSaving(false);
    }
  };

  // Remove / Clear Soundtrack
  const handleRemoveSoundtrack = async () => {
    if (!slug || !editToken) return;
    if (!window.confirm("Are you sure you want to remove the soundtrack from this universe?")) {
      return;
    }
    setIsSaving(true);
    try {
      await universeApi.deleteUniverseAudio(slug, editToken);
      if (onAudioUpdated) {
        onAudioUpdated({
          is_configured: false,
          is_enabled: false,
          audio_source: null,
          title: null,
          artist: null,
          duration: null,
          audio_url: null,
        });
      }
    } catch (err) {
      alert(err.message || "Failed to remove soundtrack.");
    } finally {
      setIsSaving(false);
    }
  };

  // File selection for MP3 upload
  const handleFileChange = (e) => {
    const file = e.target.files?.[0];
    if (!file) return;

    setUploadError(null);
    if (!file.name.toLowerCase().endsWith(".mp3") && file.type !== "audio/mpeg") {
      setUploadError("Only MP3 audio files (.mp3) are supported.");
      return;
    }

    if (file.size > AUDIO_CONFIG.maxFileSizeBytes) {
      setUploadError("Audio file exceeds the 15 MB size limit.");
      return;
    }

    setSelectedFile(file);
    if (!customTitle) {
      const baseName = file.name.replace(/\.[^/.]+$/, "").replace(/[-_]/g, " ");
      setCustomTitle(baseName);
    }
  };

  // Execute MP3 Upload Pipeline
  const handleUploadSubmit = async (e) => {
    e.preventDefault();
    if (!selectedFile || !slug || !editToken) return;

    setIsUploading(true);
    setUploadProgress(0);
    setUploadError(null);

    try {
      // 1. Request signed Cloudinary upload credentials
      const sigData = await universeApi.getAudioUploadSignature(
        slug,
        selectedFile.type || "audio/mpeg",
        editToken
      );

      // 2. Direct client-to-Cloudinary signed upload
      const uploadRes = await universeApi.uploadAudioToCloudinary(
        selectedFile,
        sigData,
        (percent) => setUploadProgress(percent)
      );

      // 3. Server-side verification and persistence
      const verified = await universeApi.verifyAudio(
        slug,
        {
          public_id: uploadRes.public_id,
          title: customTitle.trim() || selectedFile.name,
          artist: customArtist.trim() || "Personal Upload",
        },
        editToken
      );

      if (onAudioUpdated) onAudioUpdated(verified);
      setSelectedFile(null);
      setCustomTitle("");
      setCustomArtist("");
      setUploadProgress(0);
    } catch (err) {
      setUploadError(err.message || "Upload failed. Please verify the MP3 file and try again.");
    } finally {
      setIsUploading(false);
    }
  };

  const filteredCatalog =
    selectedCategory === "all"
      ? catalog
      : catalog.filter((t) => t.category === selectedCategory);

  return (
    <div className="space-y-6">
      {/* Top Banner / Master Toggle */}
      <div className="p-4 sm:p-6 rounded-2xl bg-white/80 backdrop-blur-md border border-pink-100/80 shadow-sm flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div className="flex items-center gap-3">
          <div className="w-12 h-12 rounded-2xl bg-pink-50 border border-pink-100 flex items-center justify-center text-pink-600 shadow-sm">
            <Music className="w-6 h-6" />
          </div>
          <div>
            <h3 className="text-base sm:text-lg font-serif font-medium text-gray-900">
              Atmospheric Birthday Soundtrack
            </h3>
            <p className="text-xs text-gray-500 font-light">
              Add a soothing melody or heartfelt personal track to accompany the celebration.
            </p>
          </div>
        </div>

        {isAudioConfigured && (
          <div className="flex items-center gap-3">
            <span className="text-xs font-medium text-gray-600">
              {isAudioEnabled ? "Music Enabled" : "Music Muted"}
            </span>
            <button
              type="button"
              onClick={handleToggleEnabled}
              disabled={isSaving}
              aria-label={isAudioEnabled ? "Disable soundtrack" : "Enable soundtrack"}
              className={`relative inline-flex h-6 w-11 flex-shrink-0 cursor-pointer rounded-full border-2 border-transparent transition-colors duration-200 ease-in-out focus:outline-none focus:ring-2 focus:ring-pink-400 ${
                isAudioEnabled ? "bg-pink-600" : "bg-gray-300"
              }`}
            >
              <span
                className={`pointer-events-none inline-block h-5 w-5 transform rounded-full bg-white shadow ring-0 transition duration-200 ease-in-out ${
                  isAudioEnabled ? "translate-x-5" : "translate-x-0"
                }`}
              />
            </button>
          </div>
        )}
      </div>

      {/* Current Active Soundtrack Card */}
      {isAudioConfigured && (
        <div className="p-4 sm:p-5 rounded-2xl bg-gradient-to-r from-pink-50/90 via-rose-50/60 to-purple-50/80 border border-pink-200/80 shadow-sm flex flex-col sm:flex-row items-start sm:items-center justify-between gap-4">
          <div className="flex items-center gap-3.5">
            <div className="w-10 h-10 rounded-full bg-pink-600 text-white flex items-center justify-center shadow-md">
              <Disc3 className="w-5 h-5 animate-spin" style={{ animationDuration: "6s" }} />
            </div>
            <div>
              <div className="flex items-center gap-2">
                <p className="text-sm font-semibold text-gray-900">
                  {currentAudio.title}
                </p>
                <span className="px-2 py-0.5 rounded-full text-[9px] font-semibold uppercase tracking-wider bg-white/80 text-pink-700 border border-pink-200/60">
                  {currentAudio.audio_source === "builtin" ? "Platform Catalog" : "Uploaded MP3"}
                </span>
              </div>
              <p className="text-xs text-gray-500 font-light">
                {currentAudio.artist} • {formatSeconds(currentAudio.duration)}
              </p>
            </div>
          </div>

          <div className="flex items-center gap-2 w-full sm:w-auto justify-end">
            <button
              type="button"
              onClick={() => togglePreview(currentAudio)}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-full bg-white text-pink-700 border border-pink-200 text-xs font-medium hover:bg-pink-50 transition-colors cursor-pointer"
            >
              {previewTrackId === currentAudio.id && isPreviewPlaying ? (
                <>
                  <Pause className="w-3.5 h-3.5" />
                  <span>Pause</span>
                </>
              ) : (
                <>
                  <Play className="w-3.5 h-3.5 fill-current" />
                  <span>Preview</span>
                </>
              )}
            </button>

            <button
              type="button"
              onClick={handleRemoveSoundtrack}
              disabled={isSaving}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-full bg-rose-50 text-rose-700 border border-rose-200 text-xs font-medium hover:bg-rose-100 transition-colors cursor-pointer"
            >
              <Trash2 className="w-3.5 h-3.5" />
              <span>Remove</span>
            </button>
          </div>
        </div>
      )}

      {/* Tabs Switcher: Built-in vs Upload */}
      <div className="flex items-center border-b border-pink-100">
        <button
          type="button"
          onClick={() => setActiveTab("library")}
          className={`pb-3 px-4 text-xs sm:text-sm font-medium border-b-2 transition-colors cursor-pointer ${
            activeTab === "library"
              ? "border-pink-600 text-pink-700"
              : "border-transparent text-gray-500 hover:text-gray-800"
          }`}
        >
          Curated Platform Music
        </button>
        <button
          type="button"
          onClick={() => setActiveTab("upload")}
          className={`pb-3 px-4 text-xs sm:text-sm font-medium border-b-2 transition-colors cursor-pointer ${
            activeTab === "upload"
              ? "border-pink-600 text-pink-700"
              : "border-transparent text-gray-500 hover:text-gray-800"
          }`}
        >
          Upload Your Own MP3
        </button>
      </div>

      {/* TAB 1: Built-in Catalog */}
      {activeTab === "library" && (
        <div className="space-y-4">
          {/* Mood filter pills */}
          <div className="flex flex-wrap items-center gap-1.5">
            {AUDIO_CATEGORIES.map((cat) => (
              <button
                key={cat.id}
                type="button"
                onClick={() => setSelectedCategory(cat.id)}
                className={`px-3 py-1 rounded-full text-xs font-medium transition-all cursor-pointer ${
                  selectedCategory === cat.id
                    ? "bg-pink-600 text-white shadow-sm"
                    : "bg-white text-gray-600 hover:bg-pink-50 border border-pink-100"
                }`}
              >
                {cat.label}
              </button>
            ))}
          </div>

          {loadingLibrary ? (
            <div className="py-12 flex flex-col items-center justify-center gap-2 text-pink-600">
              <Loader2 className="w-6 h-6 animate-spin" />
              <span className="text-xs font-medium">Loading music catalog...</span>
            </div>
          ) : (
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
              {filteredCatalog.map((track) => {
                const isSelected =
                  currentAudio?.audio_source === "builtin" &&
                  currentAudio?.builtin_track_id === track.id;
                const isThisPreviewPlaying =
                  previewTrackId === track.id && isPreviewPlaying;

                return (
                  <div
                    key={track.id}
                    className={`p-4 rounded-2xl border transition-all ${
                      isSelected
                        ? "bg-pink-50/70 border-pink-400 shadow-sm ring-1 ring-pink-400/50"
                        : "bg-white/80 border-pink-100/80 hover:border-pink-200 hover:shadow-sm"
                    } flex flex-col justify-between gap-3`}
                  >
                    <div className="flex items-start justify-between gap-2">
                      <div>
                        <div className="flex items-center gap-1.5">
                          <h4 className="text-sm font-semibold text-gray-900">
                            {track.title}
                          </h4>
                        </div>
                        <p className="text-xs text-gray-500 font-light mt-0.5">
                          {track.artist} • {formatSeconds(track.duration)}
                        </p>
                      </div>

                      <span className="px-2 py-0.5 rounded-full text-[9px] font-semibold uppercase tracking-wider bg-pink-100 text-pink-700">
                        {track.category}
                      </span>
                    </div>

                    <div className="flex items-center justify-between pt-2 border-t border-pink-100/60">
                      {/* Inline Preview Control */}
                      <button
                        type="button"
                        onClick={() => togglePreview(track)}
                        className="inline-flex items-center gap-1 text-xs font-medium text-pink-700 hover:text-pink-800"
                      >
                        {isThisPreviewPlaying ? (
                          <>
                            <Pause className="w-3.5 h-3.5" />
                            <span>Stop</span>
                          </>
                        ) : (
                          <>
                            <Play className="w-3.5 h-3.5 fill-current" />
                            <span>Preview</span>
                          </>
                        )}
                      </button>

                      {/* Select / Active Action */}
                      {isSelected ? (
                        <span className="inline-flex items-center gap-1 text-xs font-semibold text-emerald-700">
                          <Check className="w-3.5 h-3.5" />
                          <span>Selected</span>
                        </span>
                      ) : (
                        <button
                          type="button"
                          onClick={() => handleSelectBuiltin(track)}
                          disabled={isSaving}
                          className="px-3.5 py-1.5 rounded-full text-xs font-semibold text-white bg-pink-600 hover:bg-pink-700 transition-colors shadow-sm cursor-pointer disabled:opacity-50"
                        >
                          Select Track
                        </button>
                      )}
                    </div>
                  </div>
                );
              })}
            </div>
          )}

          <div className="flex items-start gap-2 p-3 rounded-xl bg-pink-50/50 border border-pink-100 text-[11px] text-gray-500">
            <Info className="w-4 h-4 text-pink-500 flex-shrink-0 mt-0.5" />
            <span>
              All catalog tracks are original platform recordings composed for A Little Universe experiences. Free to use with zero copyright strikes.
            </span>
          </div>
        </div>
      )}

      {/* TAB 2: Upload Personal MP3 */}
      {activeTab === "upload" && (
        <form onSubmit={handleUploadSubmit} className="space-y-4">
          <div
            onClick={() => fileInputRef.current?.click()}
            className="p-8 rounded-2xl border-2 border-dashed border-pink-200 hover:border-pink-400 bg-pink-50/20 hover:bg-pink-50/40 transition-all text-center cursor-pointer flex flex-col items-center justify-center gap-3"
          >
            <input
              ref={fileInputRef}
              type="file"
              accept=".mp3,audio/mpeg"
              onChange={handleFileChange}
              className="hidden"
            />
            <div className="w-12 h-12 rounded-full bg-pink-100 flex items-center justify-center text-pink-600 shadow-inner">
              <Upload className="w-6 h-6" />
            </div>
            <div>
              <p className="text-sm font-semibold text-gray-800">
                {selectedFile ? selectedFile.name : "Choose an MP3 file to upload"}
              </p>
              <p className="text-xs text-gray-500 font-light mt-1">
                Drag and drop your audio file or click to browse. MP3 only, up to 15 MB.
              </p>
            </div>
            {selectedFile && (
              <span className="text-xs font-mono text-pink-700 bg-pink-100 px-3 py-1 rounded-full">
                {(selectedFile.size / (1024 * 1024)).toFixed(2)} MB
              </span>
            )}
          </div>

          {uploadError && (
            <div className="p-3 rounded-xl bg-rose-50 border border-rose-200 text-xs text-rose-700 flex items-center gap-2">
              <AlertCircle className="w-4 h-4 flex-shrink-0" />
              <span>{uploadError}</span>
            </div>
          )}

          {selectedFile && (
            <div className="p-4 rounded-2xl bg-white border border-pink-100 space-y-3">
              <h4 className="text-xs font-semibold uppercase tracking-wider text-gray-600">
                Track Information
              </h4>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-medium text-gray-700 mb-1">
                    Track Title
                  </label>
                  <input
                    type="text"
                    value={customTitle}
                    onChange={(e) => setCustomTitle(e.target.value)}
                    placeholder="e.g. Our Song, Special Birthday Melody"
                    maxLength={150}
                    className="w-full px-3 py-2 text-xs rounded-xl border border-pink-200 focus:outline-none focus:ring-1 focus:ring-pink-500 text-gray-800"
                  />
                </div>
                <div>
                  <label className="block text-xs font-medium text-gray-700 mb-1">
                    Artist / Dedication
                  </label>
                  <input
                    type="text"
                    value={customArtist}
                    onChange={(e) => setCustomArtist(e.target.value)}
                    placeholder="e.g. Dedicated by your favorite person"
                    maxLength={150}
                    className="w-full px-3 py-2 text-xs rounded-xl border border-pink-200 focus:outline-none focus:ring-1 focus:ring-pink-500 text-gray-800"
                  />
                </div>
              </div>

              {isUploading && (
                <div className="space-y-1.5 pt-2">
                  <div className="flex items-center justify-between text-xs text-gray-500">
                    <span>Uploading & verifying with Cloudinary...</span>
                    <span>{uploadProgress}%</span>
                  </div>
                  <div className="w-full h-2 rounded-full bg-pink-100 overflow-hidden">
                    <div
                      className="h-full bg-pink-600 transition-all duration-300 rounded-full"
                      style={{ width: `${uploadProgress}%` }}
                    />
                  </div>
                </div>
              )}

              <div className="flex items-center justify-end gap-2 pt-2">
                <button
                  type="button"
                  onClick={() => setSelectedFile(null)}
                  disabled={isUploading}
                  className="px-4 py-2 rounded-full text-xs font-medium text-gray-600 hover:bg-gray-100 transition-colors cursor-pointer"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={isUploading}
                  className="inline-flex items-center gap-1.5 px-5 py-2 rounded-full text-xs font-semibold text-white bg-pink-600 hover:bg-pink-700 shadow-md transition-colors cursor-pointer disabled:opacity-50"
                >
                  {isUploading ? (
                    <>
                      <Loader2 className="w-3.5 h-3.5 animate-spin" />
                      <span>Uploading...</span>
                    </>
                  ) : (
                    <>
                      <Upload className="w-3.5 h-3.5" />
                      <span>Upload & Set as Soundtrack</span>
                    </>
                  )}
                </button>
              </div>
            </div>
          )}
        </form>
      )}
    </div>
  );
}
