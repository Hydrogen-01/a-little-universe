import { useState, useEffect, useRef, useCallback, forwardRef, useImperativeHandle } from "react";
import { motion, AnimatePresence } from "framer-motion";
import {
  Play,
  Pause,
  Volume2,
  VolumeX,
  Disc3,
  AlertCircle,
  Loader2,
  ChevronUp,
  ChevronDown,
} from "lucide-react";
import { unifiedAudioController } from "../services/unifiedAudioController";

/**
 * Format seconds into mm:ss display string.
 */
function formatTime(seconds) {
  if (isNaN(seconds) || seconds === null || seconds === undefined) return "0:00";
  const mins = Math.floor(seconds / 60);
  const secs = Math.floor(seconds % 60);
  return `${mins}:${secs < 10 ? "0" : ""}${secs}`;
}

const BirthdayAudioPlayer = forwardRef(function BirthdayAudioPlayer(
  { soundtrack, themeConfig, className = "" },
  ref
) {
  const [isPlaying, setIsPlaying] = useState(false);
  const [controllerState, setControllerState] = useState(() => unifiedAudioController.getState());
  const [isMuted, setIsMuted] = useState(() => unifiedAudioController.getState().isMuted);
  const [volume, setVolume] = useState(() => unifiedAudioController.getState().baseBgmVolume);
  const [currentTime, setCurrentTime] = useState(0);
  const [duration, setDuration] = useState(soundtrack?.duration || 0);
  const [isLoading, setIsLoading] = useState(false);
  const [hasError, setHasError] = useState(false);
  const [isExpanded, setIsExpanded] = useState(false);

  const audioRef = useRef(null);
  const isSeekingRef = useRef(false);

  // Subscribe to Unified Audio Controller for ducking and global mute
  useEffect(() => {
    const unsub = unifiedAudioController.subscribe((newState) => {
      setControllerState(newState);
      setIsMuted(newState.isMuted);
      setVolume(newState.baseBgmVolume);
    });
    return unsub;
  }, []);

  // Initialize audio element when soundtrack changes
  useEffect(() => {
    if (!soundtrack?.audio_url) {
      if (audioRef.current) {
        unifiedAudioController.unregisterBgmAudio(audioRef.current);
        audioRef.current.pause();
        audioRef.current.src = "";
      }
      return;
    }

    const audio = new Audio();
    audio.preload = "auto";
    audio.loop = true;
    audio.src = soundtrack.audio_url;
    audioRef.current = audio;
    unifiedAudioController.registerBgmAudio(audio);

    const handleLoadedMetadata = () => {
      setDuration(audio.duration || soundtrack.duration || 0);
      setIsLoading(false);
      setHasError(false);
    };

    const handleTimeUpdate = () => {
      if (!isSeekingRef.current) {
        setCurrentTime(audio.currentTime);
      }
    };

    const handleWaiting = () => setIsLoading(true);
    const handlePlaying = () => {
      setIsLoading(false);
      setIsPlaying(true);
      setHasError(false);
    };

    const handlePause = () => setIsPlaying(false);

    const handleEnded = () => {
      setIsPlaying(false);
      setCurrentTime(0);
    };

    const handleError = () => {
      setIsLoading(false);
      setIsPlaying(false);
      setHasError(true);
    };

    audio.addEventListener("loadedmetadata", handleLoadedMetadata);
    audio.addEventListener("timeupdate", handleTimeUpdate);
    audio.addEventListener("waiting", handleWaiting);
    audio.addEventListener("playing", handlePlaying);
    audio.addEventListener("pause", handlePause);
    audio.addEventListener("ended", handleEnded);
    audio.addEventListener("error", handleError);

    return () => {
      audio.removeEventListener("loadedmetadata", handleLoadedMetadata);
      audio.removeEventListener("timeupdate", handleTimeUpdate);
      audio.removeEventListener("waiting", handleWaiting);
      audio.removeEventListener("playing", handlePlaying);
      audio.removeEventListener("pause", handlePause);
      audio.removeEventListener("ended", handleEnded);
      audio.removeEventListener("error", handleError);
      unifiedAudioController.unregisterBgmAudio(audio);
      audio.pause();
      audio.src = "";
    };
  }, [soundtrack?.audio_url, soundtrack?.duration]);

  // Handle Play / Pause toggle
  const startPlayback = useCallback(() => {
    if (!audioRef.current || !soundtrack?.audio_url) return;
    setHasError(false);
    setIsLoading(true);
    const playPromise = audioRef.current.play();
    if (playPromise && typeof playPromise.then === "function") {
      playPromise
        .then(() => {
          setIsPlaying(true);
          setIsLoading(false);
        })
        .catch((err) => {
          console.warn("Audio playback interrupted or blocked:", err);
          setIsPlaying(false);
          setIsLoading(false);
        });
    }
  }, [soundtrack?.audio_url]);

  const pausePlayback = useCallback(() => {
    if (!audioRef.current) return;
    audioRef.current.pause();
    setIsPlaying(false);
    setIsLoading(false);
  }, []);

  useImperativeHandle(
    ref,
    () => ({
      play: startPlayback,
      pause: pausePlayback,
      isPlaying,
    }),
    [startPlayback, pausePlayback, isPlaying]
  );

  const togglePlay = useCallback(() => {
    if (!audioRef.current || !soundtrack?.audio_url) return;
    if (isPlaying) {
      pausePlayback();
    } else {
      startPlayback();
    }
  }, [isPlaying, soundtrack?.audio_url, pausePlayback, startPlayback]);

  // Handle Mute toggle
  const toggleMute = useCallback(() => {
    unifiedAudioController.toggleGlobalMute();
  }, []);

  // Handle Volume change
  const handleVolumeChange = (e) => {
    const newVol = parseFloat(e.target.value);
    setVolume(newVol);
    unifiedAudioController.setBaseBgmVolume(newVol);
    if (newVol === 0) {
      unifiedAudioController.setGlobalMute(true);
    } else if (controllerState.isMuted) {
      unifiedAudioController.setGlobalMute(false);
    }
  };

  // Handle Scrubber Seek
  const handleSeekChange = (e) => {
    const newTime = parseFloat(e.target.value);
    setCurrentTime(newTime);
  };

  const handleSeekStart = () => {
    isSeekingRef.current = true;
  };

  const handleSeekEnd = (e) => {
    isSeekingRef.current = false;
    const newTime = parseFloat(e.target.value);
    if (audioRef.current) {
      audioRef.current.currentTime = newTime;
    }
  };

  if (!soundtrack || !soundtrack.is_enabled || !soundtrack.audio_url) {
    return null;
  }

  const trackTitle = soundtrack.title || "Atmospheric Soundtrack";
  const trackArtist = soundtrack.artist || "A Little Universe";

  return (
    <div
      aria-label="Birthday Soundtrack Player"
      className={`fixed bottom-4 right-4 sm:bottom-6 sm:right-6 z-40 max-w-[calc(100vw-2rem)] sm:max-w-sm transition-all duration-300 ${className}`}
    >
      <div
        className={`rounded-3xl p-3 sm:p-4 backdrop-blur-xl border shadow-[0_16px_40px_rgba(224,122,153,0.22)] ${
          themeConfig?.cardBg || "bg-white/85"
        } ${themeConfig?.cardBorder || "border-pink-200/80"} flex flex-col gap-2`}
      >
        {/* Main Floating Pill Header */}
        <div className="flex items-center justify-between gap-3">
          {/* Animated Vinyl / Music Icon */}
          <div className="relative flex items-center justify-center">
            <div
              className={`w-10 h-10 rounded-full flex items-center justify-center ${
                themeConfig?.badgeBg || "bg-pink-100 text-pink-700"
              } shadow-inner`}
            >
              <Disc3
                className={`w-5 h-5 ${
                  isPlaying ? "animate-spin text-pink-600" : "text-gray-500"
                }`}
                style={{ animationDuration: "3s" }}
              />
            </div>
            {isPlaying && (
              <span className="absolute -top-1 -right-1 w-2.5 h-2.5 rounded-full bg-pink-500 animate-ping" />
            )}
          </div>

          {/* Track Info (Clicking toggles expanded controls on mobile) */}
          <div
            className="flex-1 min-w-0 cursor-pointer select-none"
            onClick={() => setIsExpanded(!isExpanded)}
          >
            <div className="flex items-center gap-1.5">
              <p
                title={trackTitle}
                className="text-xs sm:text-sm font-semibold truncate text-gray-800"
              >
                {trackTitle}
              </p>
              {soundtrack.category && (
                <span className="hidden sm:inline-block px-2 py-0.5 rounded-full text-[9px] font-semibold uppercase tracking-wider bg-pink-100/70 text-pink-700">
                  {soundtrack.category}
                </span>
              )}
            </div>
            <p className="text-[10px] sm:text-xs text-gray-500 truncate font-light">
              {trackArtist}
            </p>
          </div>

          {/* Core Quick Action Buttons */}
          <div className="flex items-center gap-1.5">
            {/* Play/Pause Button */}
            <button
              type="button"
              onClick={togglePlay}
              disabled={isLoading && !isPlaying}
              aria-label={isPlaying ? "Pause soundtrack" : "Play soundtrack"}
              className={`p-2.5 rounded-full text-white shadow-md transition-all transform active:scale-95 focus:outline-none focus:ring-2 focus:ring-pink-400 cursor-pointer ${
                themeConfig?.primaryButton || "bg-pink-600 hover:bg-pink-700"
              }`}
            >
              {isLoading ? (
                <Loader2 className="w-4 h-4 animate-spin" />
              ) : isPlaying ? (
                <Pause className="w-4 h-4 fill-white" />
              ) : (
                <Play className="w-4 h-4 fill-white ml-0.5" />
              )}
            </button>

            {/* Expand / Collapse Details Button */}
            <button
              type="button"
              onClick={() => setIsExpanded(!isExpanded)}
              aria-label={isExpanded ? "Collapse audio controls" : "Expand audio controls"}
              className="p-1.5 rounded-full hover:bg-pink-50 text-gray-400 hover:text-gray-700 transition-colors focus:outline-none focus:ring-1 focus:ring-pink-300"
            >
              {isExpanded ? (
                <ChevronDown className="w-4 h-4" />
              ) : (
                <ChevronUp className="w-4 h-4" />
              )}
            </button>
          </div>
        </div>

        {/* Error notification if playback failed */}
        {hasError && (
          <div className="text-[11px] text-rose-600 bg-rose-50/80 px-2.5 py-1 rounded-xl flex items-center gap-1.5">
            <AlertCircle className="w-3.5 h-3.5 flex-shrink-0" />
            <span className="truncate">Unable to play track. Tap play to retry.</span>
          </div>
        )}

        {/* Expanded Controls: Scrubber & Volume */}
        <AnimatePresence>
          {isExpanded && (
            <motion.div
              initial={{ height: 0, opacity: 0 }}
              animate={{ height: "auto", opacity: 1 }}
              exit={{ height: 0, opacity: 0 }}
              transition={{ duration: 0.25 }}
              className="overflow-hidden pt-2 border-t border-pink-100/60 space-y-2.5"
            >
              {/* Progress Scrubber */}
              <div className="space-y-1">
                <div className="flex items-center justify-between text-[10px] text-gray-500 font-mono">
                  <span>{formatTime(currentTime)}</span>
                  <span>{formatTime(duration)}</span>
                </div>
                <input
                  type="range"
                  min="0"
                  max={duration || 100}
                  step="0.5"
                  value={currentTime}
                  onChange={handleSeekChange}
                  onMouseDown={handleSeekStart}
                  onMouseUp={handleSeekEnd}
                  onTouchStart={handleSeekStart}
                  onTouchEnd={handleSeekEnd}
                  aria-label="Track playback progress"
                  className="w-full h-1.5 bg-pink-100 rounded-lg appearance-none cursor-pointer accent-pink-600 focus:outline-none focus:ring-1 focus:ring-pink-400"
                />
              </div>

              {/* Volume Slider & Mute Toggle */}
              <div className="flex items-center gap-2 pt-1">
                <button
                  type="button"
                  onClick={toggleMute}
                  aria-label={isMuted ? "Unmute audio" : "Mute audio"}
                  className="p-1 rounded-full text-gray-500 hover:text-pink-600 focus:outline-none focus:ring-1 focus:ring-pink-300"
                >
                  {isMuted || volume === 0 ? (
                    <VolumeX className="w-4 h-4 text-gray-400" />
                  ) : (
                    <Volume2 className="w-4 h-4 text-pink-600" />
                  )}
                </button>
                <input
                  type="range"
                  min="0"
                  max="1"
                  step="0.05"
                  value={isMuted ? 0 : volume}
                  onChange={handleVolumeChange}
                  aria-label="Soundtrack volume"
                  className="w-full h-1 bg-pink-100 rounded-lg appearance-none cursor-pointer accent-pink-600 focus:outline-none"
                />
                <span className="text-[10px] font-mono text-gray-400 w-8 text-right">
                  {Math.round((isMuted ? 0 : volume) * 100)}%
                </span>
              </div>

              {/* Automatic Audio Ducking Status Indicator */}
              {controllerState.isDucked && (
                <div className="flex items-center justify-between text-[10px] text-pink-700 bg-pink-50/90 border border-pink-200/60 px-2 py-1 rounded-xl font-medium animate-pulse">
                  <span>Ducked for voice narration</span>
                  <span>{Math.round(controllerState.activeBgmVolume * 100)}% active</span>
                </div>
              )}
            </motion.div>
          )}
        </AnimatePresence>
      </div>
    </div>
  );
});

export default BirthdayAudioPlayer;
