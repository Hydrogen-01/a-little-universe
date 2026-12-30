import { useState, useEffect, useRef } from "react";
import {
  Mic,
  Sparkles,
  Upload,
  Play,
  Pause,
  Square,
  Trash2,
  RotateCcw,
  AlertCircle,
  Check,
  Loader2,
  Info,
  Headphones,
  FileAudio,
  Volume2,
} from "lucide-react";
import universeApi from "../api/universeApi";
import {
  getVoicePreviewProfile,
  selectMatchingSpeechVoice,
  isBrowserTtsUrl,
  buildFullNarrationText,
} from "../utils/voicePreview";

function formatSeconds(secs) {
  if (!secs || isNaN(secs)) return "0:00";
  const m = Math.floor(secs / 60);
  const s = Math.floor(secs % 60);
  return `${m}:${s < 10 ? "0" : ""}${s}`;
}

function formatBytes(bytes) {
  if (!bytes || isNaN(bytes)) return "";
  if (bytes < 1024 * 1024) {
    return `${Math.round(bytes / 1024)} KB`;
  }
  return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
}

export default function LetterAudioManager({
  slug,
  editToken,
  personalMessage = "",
  onLetterAudioUpdated,
}) {
  const [loading, setLoading] = useState(true);
  const [letterAudio, setLetterAudio] = useState(null);
  const [voices, setVoices] = useState([]);
  const [selectedVoiceId, setSelectedVoiceId] = useState("en-US-Neural2-F");

  // Inline Audio Audition Player State
  const [playingChannel, setPlayingChannel] = useState(null); // 'voiceover' | 'ai' | null
  const [previewingVoiceId, setPreviewingVoiceId] = useState(null);
  const [loadingPreviewVoiceId, setLoadingPreviewVoiceId] = useState(null);
  const [previewEmotionLabel, setPreviewEmotionLabel] = useState("");
  const [voicePreviewNotice, setVoicePreviewNotice] = useState("");
  const previewAudioRef = useRef(null);
  const voicePreviewAudioRef = useRef(null);
  const previewBlobCacheRef = useRef(new Map());
  const previewInFlightRef = useRef(new Map());
  const isMountedRef = useRef(true);

  // Upload state
  const [isUploading, setIsUploading] = useState(false);
  const [uploadProgress, setUploadProgress] = useState(0);
  const [uploadError, setUploadError] = useState(null);
  const fileInputRef = useRef(null);

  // AI synthesis state
  const [isSynthesizing, setIsSynthesizing] = useState(false);
  const [aiError, setAiError] = useState(null);
  const [aiSuccess, setAiSuccess] = useState("");

  // Preferences state
  const [isUpdatingPrefs, setIsUpdatingPrefs] = useState(false);

  // Initial load (fetch audio config & voice catalog independently so voices always render)
  useEffect(() => {
    let isMounted = true;
    isMountedRef.current = true;
    if (!slug || !editToken) return;

    Promise.allSettled([
      universeApi.getCreatorLetterAudio(slug, editToken),
      universeApi.getAIVoiceCatalog(),
    ]).then(([audioResult, voiceResult]) => {
      if (!isMounted) return;

      const audioData = audioResult.status === "fulfilled" ? audioResult.value : null;
      const voiceCatalog = voiceResult.status === "fulfilled" ? voiceResult.value : { voices: [] };

      if (audioResult.status === "rejected") {
        console.warn("Failed to load letter audio configuration:", audioResult.reason);
        setAiError(
          audioResult.reason?.message ||
            "Letter audio settings could not load from the server. Check that the database migration is applied."
        );
      } else {
        setLetterAudio(audioData);
      }

      if (voiceCatalog?.voices?.length > 0) {
        setVoices(voiceCatalog.voices);
        if (audioData?.ai_narration?.voice_id) {
          setSelectedVoiceId(audioData.ai_narration.voice_id);
        } else {
          setSelectedVoiceId(voiceCatalog.voices[0].voice_id);
        }
      }

      setLoading(false);
    });

    const previewBlobCache = previewBlobCacheRef.current;
    const previewInFlight = previewInFlightRef.current;

    return () => {
      isMounted = false;
      isMountedRef.current = false;
      if (typeof window !== "undefined" && "speechSynthesis" in window) {
        window.speechSynthesis.cancel();
      }
      if (previewAudioRef.current) {
        previewAudioRef.current.pause();
        previewAudioRef.current.src = "";
      }
      if (voicePreviewAudioRef.current) {
        voicePreviewAudioRef.current.pause();
        voicePreviewAudioRef.current.src = "";
      }
      previewBlobCache.forEach((entry) => {
        if (entry?.blobUrl) URL.revokeObjectURL(entry.blobUrl);
      });
      previewBlobCache.clear();
      previewInFlight.clear();
    };
  }, [slug, editToken]);

  // Refresh letter audio after mutations
  const refreshData = async () => {
    if (!slug || !editToken) return;
    try {
      const audioData = await universeApi.getCreatorLetterAudio(slug, editToken);
      setLetterAudio(audioData);
    } catch (err) {
      console.warn("Failed to refresh letter audio configuration:", err);
    }
  };

  // Handle Audition Play/Pause
  const stopVoiceSamplePreview = () => {
    if (typeof window !== "undefined" && "speechSynthesis" in window) {
      window.speechSynthesis.cancel();
    }
    if (voicePreviewAudioRef.current) {
      voicePreviewAudioRef.current.pause();
      voicePreviewAudioRef.current.currentTime = 0;
    }
    setPreviewingVoiceId(null);
    setLoadingPreviewVoiceId(null);
  };

  // Preview how a specific expressive neural voice sounds (emojis stripped & tone analyzed server-side)
  const handlePreviewVoice = async (voice, e) => {
    if (e) e.stopPropagation();
    setVoicePreviewNotice("");

    // Select the voice card immediately
    setSelectedVoiceId(voice.voice_id);

    // Stop any uploaded audio audition to prevent overlapping playback
    if (previewAudioRef.current) {
      previewAudioRef.current.pause();
    }
    setPlayingChannel(null);

    if (previewingVoiceId === voice.voice_id) {
      stopVoiceSamplePreview();
      return;
    }

    stopVoiceSamplePreview();

    // Send a crisp raw letter excerpt (<=160 chars, keeping emojis intact so backend analyzes emotion)
    const rawSample = (personalMessage || "").trim().slice(0, 160);
    const cacheKey = `${voice.voice_id}::${rawSample}`;

    try {
      let cached = previewBlobCacheRef.current.get(cacheKey);
      if (!cached) {
        setLoadingPreviewVoiceId(voice.voice_id);
        let inFlight = previewInFlightRef.current.get(cacheKey);
        if (!inFlight) {
          inFlight = universeApi
            .previewAIVoice({
              voiceId: voice.voice_id,
              text: rawSample || undefined,
            })
            .then((result) => {
              if (!isMountedRef.current) {
                URL.revokeObjectURL(result.blobUrl);
                return null;
              }
              previewBlobCacheRef.current.set(cacheKey, result);
              return result;
            })
            .finally(() => {
              previewInFlightRef.current.delete(cacheKey);
            });
          previewInFlightRef.current.set(cacheKey, inFlight);
        }
        cached = await inFlight;
        if (!cached || !isMountedRef.current) {
          if (isMountedRef.current) setLoadingPreviewVoiceId(null);
          return;
        }
      }

      if (!voicePreviewAudioRef.current) {
        const audio = new Audio();
        audio.onended = () => {
          if (isMountedRef.current) setPreviewingVoiceId(null);
        };
        audio.onerror = () => {
          if (isMountedRef.current) {
            setPreviewingVoiceId(null);
            setLoadingPreviewVoiceId(null);
            setVoicePreviewNotice("Neural voice preview failed to play. Please try again.");
          }
        };
        voicePreviewAudioRef.current = audio;
      }

      setPreviewEmotionLabel(cached.emotionLabel || "");
      setLoadingPreviewVoiceId(null);
      voicePreviewAudioRef.current.src = cached.blobUrl;
      await voicePreviewAudioRef.current.play();
      if (isMountedRef.current) {
        setPreviewingVoiceId(voice.voice_id);
      }
    } catch {
      if (isMountedRef.current) {
        setLoadingPreviewVoiceId(null);
        setPreviewingVoiceId(null);
        setVoicePreviewNotice(
          "Could not stream the expressive neural preview right now. Please try again in a moment."
        );
      }
    }
  };

  const playSynthesizedChannelSpeech = (voiceId) => {
    setVoicePreviewNotice("");
    if (typeof window === "undefined" || !("speechSynthesis" in window)) {
      setPlayingChannel(null);
      setVoicePreviewNotice(
        "Audio preview isn't supported in this browser, though uploaded MP3/M4A/WAV files play everywhere."
      );
      return;
    }

    try {
      const synth = window.speechSynthesis;
      synth.cancel();

      const matchedVoiceMeta = voices.find((v) => v.voice_id === voiceId) || {
        voice_id: voiceId || selectedVoiceId,
      };
      const profile = getVoicePreviewProfile(matchedVoiceMeta);
      const fullText = buildFullNarrationText({ personalMessage });
      const utterance = new SpeechSynthesisUtterance(fullText);
      utterance.rate = profile.rate;
      utterance.pitch = profile.pitch;
      utterance.lang = matchedVoiceMeta.language_code || "en-US";

      const browserVoices = synth.getVoices ? synth.getVoices() : [];
      const matchedVoice = selectMatchingSpeechVoice(browserVoices, matchedVoiceMeta);
      if (matchedVoice) {
        utterance.voice = matchedVoice;
      }

      utterance.onstart = () => {
        if (isMountedRef.current) setPlayingChannel("ai");
      };
      utterance.onend = () => {
        if (isMountedRef.current) setPlayingChannel(null);
      };
      utterance.onerror = () => {
        if (isMountedRef.current) {
          setPlayingChannel(null);
          setVoicePreviewNotice(
            "Synthesized narration playback was interrupted or blocked by browser settings."
          );
        }
      };

      setPlayingChannel("ai");
      synth.speak(utterance);
    } catch {
      setPlayingChannel(null);
      setVoicePreviewNotice("Synthesized narration could not start in this browser.");
    }
  };

  const resetPreviewAudio = () => {
    if (typeof window !== "undefined" && "speechSynthesis" in window) {
      window.speechSynthesis.cancel();
    }
    if (previewAudioRef.current) {
      previewAudioRef.current.onended = null;
      previewAudioRef.current.onerror = null;
      previewAudioRef.current.pause();
      previewAudioRef.current.removeAttribute("src");
      previewAudioRef.current.load();
    }
    setPlayingChannel(null);
  };

  const togglePlay = (channel, url) => {
    if (!url) return;
    stopVoiceSamplePreview();

    if (playingChannel === channel) {
      if (typeof window !== "undefined" && "speechSynthesis" in window) {
        window.speechSynthesis.cancel();
      }
      if (previewAudioRef.current) {
        previewAudioRef.current.pause();
      }
      setPlayingChannel(null);
      return;
    }

    // Play browser-voiced synthesized AI narration directly without triggering a broken 404 request
    if (channel === "ai" && isBrowserTtsUrl(url)) {
      if (previewAudioRef.current) {
        previewAudioRef.current.pause();
      }
      playSynthesizedChannelSpeech(letterAudio?.ai_narration?.voice_id || selectedVoiceId);
      return;
    }

    if (!previewAudioRef.current) {
      previewAudioRef.current = new Audio();
    }

    const audio = previewAudioRef.current;
    // Reassign handlers on every play call to avoid stale closures across channel/voice changes
    audio.onended = () => {
      if (isMountedRef.current) {
        setPlayingChannel(null);
      }
    };
    audio.onerror = () => {
      if (!isMountedRef.current) return;
      setPlayingChannel(null);
      if (channel === "ai") {
        setAiError("Could not play the synthesized neural MP3. Please click Regenerate to create a fresh audio file.");
      } else {
        setUploadError("Could not play the uploaded voiceover audio. Please verify the file and try again.");
      }
    };

    if (channel === "ai") {
      setAiError(null);
    } else {
      setUploadError(null);
    }

    audio.pause();
    audio.src = url;
    audio.load();
    audio
      .play()
      .then(() => {
        if (isMountedRef.current) {
          setPlayingChannel(channel);
        }
      })
      .catch((err) => {
        console.warn("Audio preview playback blocked or failed:", err);
        if (!isMountedRef.current) return;
        setPlayingChannel(null);
        if (channel === "ai") {
          setAiError("Playback could not start right now. Please click Play again or Regenerate.");
        }
      });
  };

  // Upload Voiceover
  const handleVoiceoverFileSelected = async (e) => {
    const file = e.target.files?.[0];
    if (!file) return;

    setUploadError(null);
    const maxBytes = 25 * 1024 * 1024;
    if (file.size > maxBytes) {
      setUploadError("Audio file exceeds the 25MB limit. Please upload a shorter or compressed audio clip.");
      return;
    }

    const validMimes = ["audio/mpeg", "audio/mp3", "audio/wav", "audio/x-wav", "audio/m4a", "audio/x-m4a", "audio/aac", "audio/ogg"];
    const fileExt = file.name.split(".").pop()?.toLowerCase();
    const isExtensionValid = ["mp3", "wav", "m4a", "aac", "ogg"].includes(fileExt);

    if (!validMimes.includes(file.type) && !isExtensionValid) {
      setUploadError("Please upload an MP3, M4A, WAV, or AAC audio recording.");
      return;
    }

    setIsUploading(true);
    setUploadProgress(0);

    try {
      // 1. Request signed upload signature
      const sigData = await universeApi.getVoiceoverUploadSignature(
        slug,
        { fileSize: file.size, mimeType: file.type || "audio/mpeg" },
        editToken
      );

      // 2. Direct upload to Cloudinary
      const uploadRes = await universeApi.uploadVoiceoverToCloudinary(
        file,
        sigData,
        (progress) => setUploadProgress(progress)
      );

      // 3. Server-side verification
      const verifyRes = await universeApi.verifyVoiceover(
        slug,
        {
          public_id: uploadRes.public_id,
          file_size_bytes: uploadRes.bytes || file.size,
          duration_seconds: uploadRes.duration || null,
        },
        editToken
      );

      setLetterAudio(verifyRes);
      if (onLetterAudioUpdated) onLetterAudioUpdated(verifyRes);
    } catch (err) {
      setUploadError(err.message || "Failed to upload letter voiceover recording.");
    } finally {
      setIsUploading(false);
      setUploadProgress(0);
      if (fileInputRef.current) fileInputRef.current.value = "";
    }
  };

  // Delete Voiceover
  const handleDeleteVoiceover = async () => {
    if (!confirm("Are you sure you want to remove your personal voiceover?")) return;
    try {
      if (playingChannel === "voiceover" && previewAudioRef.current) {
        previewAudioRef.current.pause();
        setPlayingChannel(null);
      }
      await universeApi.deleteVoiceover(slug, editToken);
      await refreshData();
    } catch (err) {
      alert(err.message || "Failed to delete voiceover.");
    }
  };

  // Generate AI Narration (pass forceRegenerate=true when clicking Regenerate to bypass cache)
  const handleGenerateAI = async (forceRegenerate = false) => {
    if (!personalMessage || !personalMessage.trim()) {
      setAiError("Please write your personal letter in the 'Universe Details' tab first before generating AI narration.");
      return;
    }

    stopVoiceSamplePreview();
    resetPreviewAudio();
    setAiError(null);
    setAiSuccess("");
    setIsSynthesizing(true);

    try {
      const res = await universeApi.generateAINarration(
        slug,
        {
          voiceId: selectedVoiceId,
          provider: "edge-tts",
          forceRegenerate,
        },
        editToken
      );
      resetPreviewAudio();
      setLetterAudio(res);
      if (res?.ai_narration?.voice_id) {
        setSelectedVoiceId(res.ai_narration.voice_id);
      }
      if (onLetterAudioUpdated) onLetterAudioUpdated(res);
      const voiceLabel =
        voices.find((v) => v.voice_id === res?.ai_narration?.voice_id)?.display_name ||
        res?.ai_narration?.voice_id ||
        "selected voice";
      const durLabel = res?.ai_narration?.duration_seconds
        ? ` (~${formatSeconds(res.ai_narration.duration_seconds)})`
        : "";
      setAiSuccess(
        forceRegenerate
          ? `Narration regenerated with ${voiceLabel}${durLabel}.`
          : `Narration generated with ${voiceLabel}${durLabel}!`
      );
    } catch (err) {
      setAiError(err.message || "Failed to generate AI narration.");
    } finally {
      setIsSynthesizing(false);
    }
  };

  // Delete AI Narration
  const handleDeleteAI = async () => {
    if (!confirm("Remove AI-generated narration?")) return;
    try {
      stopVoiceSamplePreview();
      if (playingChannel === "ai") {
        resetPreviewAudio();
      }
      setAiError(null);
      setAiSuccess("");
      await universeApi.deleteAINarration(slug, editToken);
      await refreshData();
    } catch (err) {
      setAiError(err.message || "Failed to delete AI narration.");
    }
  };

  // Update Preferred Source
  const handlePreferenceChange = async (source) => {
    setIsUpdatingPrefs(true);
    try {
      const res = await universeApi.updateLetterAudioPreferences(
        slug,
        { preferred_source: source },
        editToken
      );
      setLetterAudio(res);
      if (onLetterAudioUpdated) onLetterAudioUpdated(res);
    } catch (err) {
      alert(err.message || "Failed to update audio preferences.");
    } finally {
      setIsUpdatingPrefs(false);
    }
  };

  if (loading) {
    return (
      <div className="flex flex-col items-center justify-center p-12 space-y-3">
        <Loader2 className="w-8 h-8 text-pink-600 animate-spin" />
        <p className="text-sm text-gray-500 font-medium">Loading love letter audio settings...</p>
      </div>
    );
  }

  const hasVoiceover = Boolean(letterAudio?.voiceover?.url);
  const hasAi = Boolean(letterAudio?.ai_narration?.url);
  const isStale = Boolean(letterAudio?.ai_narration?.is_stale);
  const preferredSource = letterAudio?.preferred_source || "voiceover";
  const selectedVoiceMeta = voices.find((v) => v.voice_id === selectedVoiceId);
  const selectedDiffersFromGenerated =
    hasAi &&
    Boolean(selectedVoiceId) &&
    selectedVoiceId !== letterAudio?.ai_narration?.voice_id;

  return (
    <div className="space-y-8">
      {/* Header and Experience Info */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 pb-6 border-b border-pink-100">
        <div>
          <div className="inline-flex items-center gap-2 px-3 py-1 rounded-full bg-pink-50 border border-pink-200 text-pink-700 text-xs font-semibold mb-2">
            <Mic className="w-3.5 h-3.5" />
            <span>Interactive Love Letter Narration</span>
          </div>
          <h2 className="text-xl sm:text-2xl font-serif font-bold text-gray-900 tracking-tight">
            Give Your Love Letter a Voice
          </h2>
          <p className="text-sm text-gray-600 mt-1 max-w-2xl">
            Surprise your recipient with your own voice when they break the wax seal. If you prefer, let our expressive AI narrator read your letter with warm, angelic cadence.
          </p>
        </div>

        {/* Audio Ducking Indicator */}
        <div className="p-3.5 rounded-2xl bg-gradient-to-br from-amber-50 to-pink-50 border border-amber-200/80 flex items-start gap-3 sm:max-w-xs shadow-sm">
          <Sparkles className="w-4 h-4 text-amber-600 shrink-0 mt-0.5" />
          <p className="text-xs text-amber-900 leading-relaxed">
            <strong className="font-semibold">Automatic Audio Ducking:</strong> When your letter unfolds, background music smoothly ducks to 20% volume so your spoken words shine clearly.
          </p>
        </div>
      </div>

      {/* Primary Preference Mode Selector */}
      <div className="glass-panel p-5 rounded-2xl border border-pink-100 space-y-3">
        <label className="text-xs font-bold uppercase tracking-wider text-gray-600 block">
          Active Narration Mode
        </label>
        <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
          <button
            type="button"
            onClick={() => handlePreferenceChange("voiceover")}
            disabled={isUpdatingPrefs}
            className={`p-3.5 rounded-xl border text-left transition-all flex flex-col gap-1 cursor-pointer ${
              preferredSource === "voiceover"
                ? "bg-pink-50/90 border-pink-400 ring-2 ring-pink-300/40 shadow-sm"
                : "bg-white/60 border-gray-200 hover:bg-gray-50/80"
            }`}
          >
            <div className="flex items-center justify-between">
              <span className="font-semibold text-xs text-gray-900 flex items-center gap-1.5">
                <Mic className="w-3.5 h-3.5 text-pink-600" />
                Personal Voiceover
              </span>
              {preferredSource === "voiceover" && <Check className="w-4 h-4 text-pink-600" />}
            </div>
            <p className="text-[11px] text-gray-500 leading-snug">
              Plays your personal recording. Automatically falls back to AI if unavailable.
            </p>
          </button>

          <button
            type="button"
            onClick={() => handlePreferenceChange("ai")}
            disabled={isUpdatingPrefs}
            className={`p-3.5 rounded-xl border text-left transition-all flex flex-col gap-1 cursor-pointer ${
              preferredSource === "ai"
                ? "bg-pink-50/90 border-pink-400 ring-2 ring-pink-300/40 shadow-sm"
                : "bg-white/60 border-gray-200 hover:bg-gray-50/80"
            }`}
          >
            <div className="flex items-center justify-between">
              <span className="font-semibold text-xs text-gray-900 flex items-center gap-1.5">
                <Headphones className="w-3.5 h-3.5 text-purple-600" />
                AI Narration
              </span>
              {preferredSource === "ai" && <Check className="w-4 h-4 text-purple-600" />}
            </div>
            <p className="text-[11px] text-gray-500 leading-snug">
              Always narrates using the selected AI voice, even if personal recording exists.
            </p>
          </button>

          <button
            type="button"
            onClick={() => handlePreferenceChange("none")}
            disabled={isUpdatingPrefs}
            className={`p-3.5 rounded-xl border text-left transition-all flex flex-col gap-1 cursor-pointer ${
              preferredSource === "none"
                ? "bg-pink-50/90 border-pink-400 ring-2 ring-pink-300/40 shadow-sm"
                : "bg-white/60 border-gray-200 hover:bg-gray-50/80"
            }`}
          >
            <div className="flex items-center justify-between">
              <span className="font-semibold text-xs text-gray-900 flex items-center gap-1.5">
                <Volume2 className="w-3.5 h-3.5 text-gray-500" />
                Silent Letter
              </span>
              {preferredSource === "none" && <Check className="w-4 h-4 text-gray-600" />}
            </div>
            <p className="text-[11px] text-gray-500 leading-snug">
              Quiet reading mode. BGM soundtrack continues at full volume without narration.
            </p>
          </button>
        </div>
      </div>

      {/* Channel 1: Personal Voiceover Upload */}
      <div className="p-6 rounded-2xl bg-white border border-pink-100 shadow-sm space-y-4">
        <div className="flex items-center justify-between">
          <div className="flex items-center gap-2">
            <span className="w-8 h-8 rounded-full bg-pink-100 flex items-center justify-center text-pink-600">
              <Mic className="w-4 h-4" />
            </span>
            <div>
              <h3 className="text-sm font-bold text-gray-900">Personal Voice Recording</h3>
              <p className="text-xs text-gray-500">Upload your voice recording (MP3, M4A, WAV up to 25MB)</p>
            </div>
          </div>
          {hasVoiceover && (
            <span className="px-2.5 py-1 rounded-full text-[11px] font-semibold bg-emerald-100 text-emerald-800 flex items-center gap-1">
              <Check className="w-3 h-3" /> Active Recording
            </span>
          )}
        </div>

        {uploadError && (
          <div className="p-3 rounded-xl bg-rose-50 border border-rose-200 text-rose-700 text-xs flex items-center gap-2">
            <AlertCircle className="w-4 h-4 shrink-0" />
            <span>{uploadError}</span>
          </div>
        )}

        {hasVoiceover ? (
          <div className="p-4 rounded-xl bg-pink-50/60 border border-pink-200 flex flex-col sm:flex-row items-center justify-between gap-4">
            <div className="flex items-center gap-3 w-full sm:w-auto">
              <button
                type="button"
                onClick={() => togglePlay("voiceover", letterAudio.voiceover.url)}
                className="w-10 h-10 rounded-full bg-pink-600 hover:bg-pink-700 text-white flex items-center justify-center shadow-md transition-all shrink-0 cursor-pointer"
                title={playingChannel === "voiceover" ? "Pause" : "Listen to recording"}
              >
                {playingChannel === "voiceover" ? <Pause className="w-4 h-4" /> : <Play className="w-4 h-4 ml-0.5" />}
              </button>
              <div>
                <p className="text-xs font-semibold text-gray-900 flex items-center gap-1.5">
                  <FileAudio className="w-3.5 h-3.5 text-pink-500" />
                  Personal Voiceover Audio
                </p>
                <p className="text-[11px] text-gray-500">
                  Duration: {formatSeconds(letterAudio.voiceover.duration_seconds)} • {formatBytes(letterAudio.voiceover.file_size_bytes)} • {letterAudio.voiceover.format?.toUpperCase() || "MP3"}
                </p>
              </div>
            </div>

            <div className="flex items-center gap-2 w-full sm:w-auto justify-end">
              <button
                type="button"
                onClick={() => fileInputRef.current?.click()}
                disabled={isUploading}
                className="px-3.5 py-1.5 rounded-lg text-xs font-medium bg-white hover:bg-pink-100/60 text-gray-700 border border-pink-200 transition-all flex items-center gap-1.5 cursor-pointer"
              >
                <Upload className="w-3.5 h-3.5 text-pink-600" />
                <span>Replace</span>
              </button>
              <button
                type="button"
                onClick={handleDeleteVoiceover}
                className="px-3.5 py-1.5 rounded-lg text-xs font-medium text-rose-600 hover:bg-rose-50 border border-rose-200 transition-all flex items-center gap-1.5 cursor-pointer"
              >
                <Trash2 className="w-3.5 h-3.5" />
                <span>Remove</span>
              </button>
            </div>
          </div>
        ) : (
          <div
            onClick={() => fileInputRef.current?.click()}
            className="border-2 border-dashed border-pink-200 hover:border-pink-400 rounded-2xl p-6 text-center cursor-pointer transition-all bg-pink-50/20 hover:bg-pink-50/50 flex flex-col items-center justify-center space-y-2"
          >
            {isUploading ? (
              <div className="space-y-3 w-full max-w-xs">
                <Loader2 className="w-8 h-8 text-pink-600 animate-spin mx-auto" />
                <p className="text-xs font-medium text-gray-700">Uploading and processing recording...</p>
                <div className="w-full h-1.5 bg-gray-200 rounded-full overflow-hidden">
                  <div
                    className="h-full bg-pink-600 transition-all duration-300"
                    style={{ width: `${uploadProgress}%` }}
                  />
                </div>
              </div>
            ) : (
              <>
                <div className="w-12 h-12 rounded-full bg-pink-100 flex items-center justify-center text-pink-600">
                  <Upload className="w-5 h-5" />
                </div>
                <div>
                  <p className="text-xs font-semibold text-gray-800">Click or drag voice recording here</p>
                  <p className="text-[11px] text-gray-500 mt-0.5">MP3, M4A, WAV, or AAC (Max 25MB)</p>
                </div>
              </>
            )}
          </div>
        )}

        <input
          ref={fileInputRef}
          type="file"
          accept="audio/mp3,audio/mpeg,audio/wav,audio/x-wav,audio/m4a,audio/x-m4a,audio/aac,audio/ogg"
          onChange={handleVoiceoverFileSelected}
          className="hidden"
        />
      </div>

      {/* Channel 2: AI Narration Fallback */}
      <div className="p-6 rounded-2xl bg-white border border-pink-100 shadow-sm space-y-4">
        <div className="flex items-center justify-between">
          <div className="flex items-center gap-2">
            <span className="w-8 h-8 rounded-full bg-purple-100 flex items-center justify-center text-purple-600">
              <Sparkles className="w-4 h-4" />
            </span>
            <div>
              <h3 className="text-sm font-bold text-gray-900">AI Speech Narration Fallback</h3>
              <p className="text-xs text-gray-500">Synthesizes your letter text into natural, emotional spoken audio</p>
            </div>
          </div>
          {hasAi && (
            <span className="px-2.5 py-1 rounded-full text-[11px] font-semibold bg-purple-100 text-purple-800 flex items-center gap-1">
              <Check className="w-3 h-3" /> Ready
            </span>
          )}
        </div>

        {aiError && (
          <div className="p-3 rounded-xl bg-rose-50 border border-rose-200 text-rose-700 text-xs flex items-center gap-2">
            <AlertCircle className="w-4 h-4 shrink-0" />
            <span>{aiError}</span>
          </div>
        )}

        {aiSuccess && (
          <div className="p-3 rounded-xl bg-emerald-50 border border-emerald-200 text-emerald-800 text-xs flex items-center gap-2" role="status">
            <Check className="w-4 h-4 shrink-0 text-emerald-600" />
            <span>{aiSuccess}</span>
          </div>
        )}

        {isStale && (
          <div className="p-3 rounded-xl bg-amber-50 border border-amber-200 text-amber-800 text-xs flex items-center gap-2">
            <Info className="w-4 h-4 shrink-0 text-amber-600" />
            <span>Your personal letter text has been modified since this audio was synthesized. Click Regenerate to update the narration.</span>
          </div>
        )}

        <div className="space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <label className="text-xs font-semibold text-gray-700 block">
              Select Narration Voice &amp; Tone
            </label>
            <span className="text-[11px] text-purple-600/80 font-medium">
              Every tone includes both Female &amp; Male voices — tap Preview to listen
            </span>
          </div>

          <div className="space-y-3">
            {Object.entries(
              voices.reduce((groups, v) => {
                const key = v.tone_group || "Narration Voices";
                if (!groups[key]) {
                  groups[key] = {
                    description: v.tone_description || "",
                    items: [],
                  };
                }
                groups[key].items.push(v);
                return groups;
              }, {})
            ).map(([toneName, group]) => (
              <div
                key={toneName}
                className="rounded-2xl border border-purple-100/90 bg-gradient-to-br from-white via-purple-50/20 to-pink-50/20 p-3.5 space-y-2.5"
              >
                <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-1 px-0.5">
                  <span className="text-xs font-bold text-gray-900 tracking-tight">
                    {toneName}
                  </span>
                  {group.description && (
                    <span className="text-[11px] text-gray-500">
                      {group.description}
                    </span>
                  )}
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                  {group.items.map((v) => {
                    const isSelected = selectedVoiceId === v.voice_id;
                    const isPreviewing = previewingVoiceId === v.voice_id;
                    const isLoadingPrev = loadingPreviewVoiceId === v.voice_id;
                    const displayName = v.display_name || v.name;
                    const isFemale = (v.gender || "").toLowerCase() === "female";

                    return (
                      <div
                        key={v.voice_id}
                        onClick={() => setSelectedVoiceId(v.voice_id)}
                        onKeyDown={(e) => {
                          if (e.key === "Enter" || e.key === " ") {
                            e.preventDefault();
                            setSelectedVoiceId(v.voice_id);
                          }
                        }}
                        role="button"
                        tabIndex={0}
                        aria-pressed={isSelected}
                        className={`p-3 rounded-xl border cursor-pointer transition-all flex flex-col justify-between gap-2 focus:outline-none focus:ring-2 focus:ring-purple-300 ${
                          isSelected
                            ? "bg-purple-50/90 border-purple-400 ring-2 ring-purple-200 shadow-sm"
                            : "bg-white border-gray-200 hover:bg-gray-50"
                        }`}
                      >
                        <div>
                          <div className="flex items-center justify-between gap-2">
                            <span className="text-xs font-semibold text-gray-900 flex items-center gap-1.5 min-w-0">
                              {isSelected && <Check className="w-3.5 h-3.5 text-purple-600 shrink-0" />}
                              <span className="truncate">{displayName}</span>
                            </span>
                            <span
                              className={`text-[10px] uppercase font-bold px-2 py-0.5 rounded-full tracking-wider shrink-0 ${
                                isFemale
                                  ? "bg-pink-100 text-pink-700"
                                  : "bg-sky-100 text-sky-700"
                              }`}
                            >
                              {v.gender}
                            </span>
                          </div>
                          <p className="text-[11px] text-gray-500 mt-1 leading-relaxed">
                            {v.description}
                          </p>
                        </div>

                        <div className="flex items-center justify-between gap-2 pt-1.5 border-t border-purple-100/70">
                          <span className="text-[10px] text-gray-400 font-medium">
                            {isPreviewing
                              ? "Playing sample…"
                              : v.language_code || "en-US"}
                          </span>
                          <button
                            type="button"
                            onClick={(e) => handlePreviewVoice(v, e)}
                            disabled={isLoadingPrev}
                            aria-label={isPreviewing ? `Stop preview of ${displayName}` : `Preview ${displayName} voice`}
                            className={`inline-flex items-center gap-1.5 px-3 py-1 rounded-full text-[11px] font-semibold transition-all cursor-pointer disabled:opacity-70 focus:outline-none focus:ring-2 focus:ring-purple-400 ${
                              isPreviewing
                                ? "bg-purple-700 text-white shadow-sm"
                                : "bg-purple-100/90 hover:bg-purple-200 text-purple-800"
                            }`}
                          >
                            {isLoadingPrev ? (
                              <>
                                <Loader2 className="w-2.5 h-2.5 animate-spin" />
                                <span>Loading</span>
                              </>
                            ) : isPreviewing ? (
                              <>
                                <Square className="w-2.5 h-2.5 fill-white" />
                                <span>Stop</span>
                              </>
                            ) : (
                              <>
                                <Play className="w-2.5 h-2.5 fill-purple-800" />
                                <span>Preview</span>
                              </>
                            )}
                          </button>
                        </div>
                      </div>
                    );
                  })}
                </div>
              </div>
            ))}
          </div>
          <p className="text-[11px] text-gray-500">
            Powered by expressive multilingual neural voices — emojis and stickers are <strong className="font-semibold text-purple-700">never read aloud</strong>, only analyzed for emotional tone and pacing.
            {previewEmotionLabel && (
              <span className="ml-1.5 inline-flex items-center px-2 py-0.5 rounded-full bg-purple-50 text-purple-700 border border-purple-200 text-[10px] font-semibold">
                Detected tone: {previewEmotionLabel}
              </span>
            )}
          </p>
          {voicePreviewNotice && (
            <p className="text-[11px] text-amber-700 bg-amber-50 border border-amber-200 rounded-lg px-3 py-2" role="status">
              {voicePreviewNotice}
            </p>
          )}
        </div>

        {hasAi ? (
          <div className="p-4 rounded-xl bg-purple-50/60 border border-purple-200 flex flex-col sm:flex-row items-center justify-between gap-4">
            <div className="flex items-center gap-3 w-full sm:w-auto">
              <button
                type="button"
                onClick={() => togglePlay("ai", letterAudio.ai_narration.url)}
                className="w-10 h-10 rounded-full bg-purple-600 hover:bg-purple-700 text-white flex items-center justify-center shadow-md transition-all shrink-0 cursor-pointer"
                title={playingChannel === "ai" ? "Pause" : "Listen to AI voice"}
              >
                {playingChannel === "ai" ? <Pause className="w-4 h-4" /> : <Play className="w-4 h-4 ml-0.5" />}
              </button>
              <div>
                <p className="text-xs font-semibold text-gray-900 flex items-center gap-1.5">
                  <Headphones className="w-3.5 h-3.5 text-purple-600" />
                  Synthesized AI Narration
                </p>
                <p className="text-[11px] text-gray-500">
                  Voice: {voices.find((v) => v.voice_id === letterAudio.ai_narration.voice_id)?.display_name || letterAudio.ai_narration.voice_id} • Duration: ~{formatSeconds(letterAudio.ai_narration.duration_seconds)}
                  {isBrowserTtsUrl(letterAudio.ai_narration.url)
                    ? " • Click Regenerate for expressive neural audio"
                    : " • Expressive neural voice (emojis interpreted)"}
                </p>
                {selectedDiffersFromGenerated && (
                  <p className="text-[11px] text-purple-700 font-medium mt-0.5">
                    Selected: {selectedVoiceMeta?.display_name || selectedVoiceId} — click Regenerate to replace current audio.
                  </p>
                )}
              </div>
            </div>

            <div className="flex items-center gap-2 w-full sm:w-auto justify-end">
              <button
                type="button"
                onClick={() => handleGenerateAI(true)}
                disabled={isSynthesizing}
                className={`px-3.5 py-1.5 rounded-lg text-xs font-medium transition-all flex items-center gap-1.5 cursor-pointer disabled:opacity-50 ${
                  selectedDiffersFromGenerated
                    ? "bg-purple-600 hover:bg-purple-700 text-white border border-purple-600 shadow-sm"
                    : "bg-white hover:bg-purple-100/60 text-purple-700 border border-purple-200"
                }`}
              >
                {isSynthesizing ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <RotateCcw className="w-3.5 h-3.5" />}
                <span>
                  {isSynthesizing
                    ? "Regenerating…"
                    : selectedDiffersFromGenerated
                    ? `Regenerate (${selectedVoiceMeta?.display_name || "New Voice"})`
                    : "Regenerate"}
                </span>
              </button>
              <button
                type="button"
                onClick={handleDeleteAI}
                className="px-3.5 py-1.5 rounded-lg text-xs font-medium text-rose-600 hover:bg-rose-50 border border-rose-200 transition-all flex items-center gap-1.5 cursor-pointer"
              >
                <Trash2 className="w-3.5 h-3.5" />
                <span>Remove</span>
              </button>
            </div>
          </div>
        ) : (
          <button
            type="button"
            onClick={() => handleGenerateAI(false)}
            disabled={isSynthesizing}
            className="w-full py-3 px-4 rounded-xl bg-purple-600 hover:bg-purple-700 text-white font-medium text-xs flex items-center justify-center gap-2 transition-all shadow-sm cursor-pointer disabled:opacity-50"
          >
            {isSynthesizing ? (
              <>
                <Loader2 className="w-4 h-4 animate-spin" />
                <span>Synthesizing narration with AI...</span>
              </>
            ) : (
              <>
                <Sparkles className="w-4 h-4" />
                <span>Synthesize Narration from Love Letter Text</span>
              </>
            )}
          </button>
        )}
      </div>
    </div>
  );
}
