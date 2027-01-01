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
  X,
  Music,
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

/**
 * Animated 3-bar equalizer showing live playback pulse inside the pop-up card.
 */
function EqualizerBars({ isDark }) {
  const barClass = isDark ? "bg-amber-300" : "bg-pink-500";
  return (
    <span aria-hidden="true" className="inline-flex items-end gap-[2px] h-3 shrink-0">
      <motion.span
        animate={{ height: ["35%", "100%", "50%", "85%", "35%"] }}
        transition={{ duration: 0.9, repeat: Infinity, ease: "easeInOut" }}
        className={`w-[2.5px] rounded-full ${barClass}`}
      />
      <motion.span
        animate={{ height: ["80%", "30%", "100%", "40%", "80%"] }}
        transition={{ duration: 0.78, repeat: Infinity, ease: "easeInOut", delay: 0.12 }}
        className={`w-[2.5px] rounded-full ${barClass}`}
      />
      <motion.span
        animate={{ height: ["45%", "90%", "35%", "95%", "45%"] }}
        transition={{ duration: 1.02, repeat: Infinity, ease: "easeInOut", delay: 0.24 }}
        className={`w-[2.5px] rounded-full ${barClass}`}
      />
    </span>
  );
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
  const [isMinimized, setIsMinimized] = useState(false);

  const audioRef = useRef(null);
  const isSeekingRef = useRef(false);
  const isDark = themeConfig?.id === "midnight-starlight";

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
      setIsMinimized(false); // Smoothly pop up the player when music starts!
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

  const startPlayback = useCallback(() => {
    if (!audioRef.current || !soundtrack?.audio_url) return;
    setHasError(false);
    setIsLoading(true);
    setIsMinimized(false);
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

  const toggleMute = useCallback(() => {
    unifiedAudioController.toggleGlobalMute();
  }, []);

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

  const handleSeekChange = (e) => {
    setCurrentTime(parseFloat(e.target.value));
  };

  const handleSeekStart = () => {
    isSeekingRef.current = true;
  };

  const handleSeekEnd = (e) => {
    isSeekingRef.current = false;
    if (audioRef.current) {
      audioRef.current.currentTime = parseFloat(e.target.value);
    }
  };

  if (!soundtrack || !soundtrack.is_enabled || !soundtrack.audio_url) {
    return null;
  }

  const trackTitle = soundtrack.title || "Atmospheric Soundtrack";
  const trackArtist = soundtrack.artist || "A Little Universe";
  const progressPct = duration > 0 ? Math.min(100, (currentTime / duration) * 100) : 0;

  return (
    <div
      aria-label="Birthday Soundtrack Player"
      className={`fixed bottom-3 right-3 sm:bottom-6 sm:right-6 z-40 max-w-[calc(100vw-1.5rem)] ${className}`}
    >
      <AnimatePresence mode="wait">
        {isMinimized ? (
          /* Minimized Floating Music Bubble */
          <motion.button
            key="music-bubble"
            type="button"
            initial={{ opacity: 0, scale: 0.7, y: 12 }}
            animate={{ opacity: 1, scale: 1, y: 0 }}
            exit={{ opacity: 0, scale: 0.7, y: 12 }}
            transition={{ type: "spring", stiffness: 360, damping: 24 }}
            onClick={() => setIsMinimized(false)}
            aria-label={`Open music player pop-up: ${trackTitle}`}
            className={`group relative w-13 h-13 rounded-full flex items-center justify-center backdrop-blur-2xl border shadow-[0_14px_34px_rgba(176,50,86,0.28)] cursor-pointer hover:scale-105 transition-transform ${
              isDark
                ? "bg-[#1d1433]/90 border-purple-400/40 text-amber-200"
                : "bg-white/88 border-pink-200/90 text-pink-600"
            }`}
          >
            {isPlaying ? (
              <Disc3 className="w-6 h-6 animate-spin" style={{ animationDuration: "3s" }} />
            ) : (
              <Music className="w-5 h-5" />
            )}
            {isPlaying && (
              <span className="absolute -top-0.5 -right-0.5 w-3 h-3 rounded-full bg-emerald-400 border-2 border-white animate-pulse" />
            )}
          </motion.button>
        ) : (
          /* Sleek Pop-Up Now Playing Card */
          <motion.div
            key="music-popup"
            initial={{ opacity: 0, scale: 0.86, y: 24 }}
            animate={{ opacity: 1, scale: 1, y: 0 }}
            exit={{ opacity: 0, scale: 0.86, y: 20 }}
            transition={{ type: "spring", stiffness: 320, damping: 26 }}
            className={`relative w-[min(calc(100vw-1.5rem),320px)] sm:w-[340px] rounded-[22px] sm:rounded-[24px] p-3 sm:p-3.5 backdrop-blur-2xl border overflow-hidden shadow-[0_22px_52px_-12px_rgba(45,18,35,0.3),0_0_0_1px_rgba(255,255,255,0.28)_inset] ${
              isDark
                ? "bg-[#1a1230]/88 border-purple-400/35 text-purple-50"
                : "bg-white/84 border-white/90 text-gray-900"
            }`}
          >
            {/* Subtle Ambient Top Progress Hairline */}
            <div className="absolute top-0 inset-x-0 h-[2.5px] bg-pink-200/30">
              <div
                className={`h-full bg-gradient-to-r ${themeConfig?.accentGradient || "from-pink-500 to-purple-500"} transition-all duration-300`}
                style={{ width: `${progressPct}%` }}
              />
            </div>

            {/* Now Playing Eyebrow + Minimize */}
            <div className="flex items-center justify-between gap-2 pb-2 mb-2 border-b border-current/10">
              <div className="flex items-center gap-1.5 text-[10px] font-semibold uppercase tracking-[0.18em]">
                {isPlaying ? (
                  <EqualizerBars isDark={isDark} />
                ) : (
                  <Music className={`w-3 h-3 ${isDark ? "text-amber-300" : "text-pink-500"}`} />
                )}
                <span className={isDark ? "text-amber-200/90" : "text-pink-700"}>
                  {isPlaying ? (isMuted ? "Playing (Muted)" : "Now Playing") : "Soundtrack Paused"}
                </span>
              </div>

              <button
                type="button"
                onClick={() => setIsMinimized(true)}
                aria-label="Minimize music pop-up"
                title="Minimize player"
                className={`p-1 rounded-full transition-colors cursor-pointer ${
                  isDark
                    ? "text-purple-200/70 hover:text-white hover:bg-white/10"
                    : "text-gray-400 hover:text-gray-700 hover:bg-pink-50"
                }`}
              >
                <X className="w-3.5 h-3.5" />
              </button>
            </div>

            {/* Core Track Row */}
            <div className="flex items-center justify-between gap-3">
              {/* Spinning Vinyl Disc */}
              <div className="relative shrink-0">
                <div
                  className={`w-11 h-11 rounded-full flex items-center justify-center shadow-inner ${
                    isDark
                      ? "bg-gradient-to-tr from-purple-900 via-indigo-900 to-purple-700 border border-purple-400/30"
                      : "bg-gradient-to-tr from-pink-100 via-rose-100 to-purple-100 border border-pink-200/70"
                  }`}
                >
                  <Disc3
                    className={`w-6 h-6 ${
                      isPlaying
                        ? `animate-spin ${isDark ? "text-amber-300" : "text-pink-600"}`
                        : isDark
                          ? "text-purple-300/70"
                          : "text-gray-400"
                    }`}
                    style={{ animationDuration: "3.2s" }}
                  />
                </div>
                {isPlaying && (
                  <span className="absolute -bottom-0.5 -right-0.5 w-3 h-3 rounded-full bg-emerald-400 border-2 border-white" />
                )}
              </div>

              {/* Track Info */}
              <div
                className="flex-1 min-w-0 cursor-pointer select-none text-left"
                onClick={() => setIsExpanded(!isExpanded)}
              >
                <p
                  title={trackTitle}
                  className={`text-xs sm:text-sm font-semibold truncate ${
                    isDark ? "text-white" : "text-gray-900"
                  }`}
                >
                  {trackTitle}
                </p>
                <p
                  className={`text-[11px] truncate font-light ${
                    isDark ? "text-purple-200/75" : "text-gray-500"
                  }`}
                >
                  {trackArtist}
                </p>
              </div>

              {/* Quick Controls */}
              <div className="flex items-center gap-1 shrink-0">
                <button
                  type="button"
                  onClick={toggleMute}
                  aria-label={isMuted ? "Unmute audio" : "Mute audio"}
                  className={`p-1.5 rounded-full transition-colors cursor-pointer ${
                    isDark
                      ? "hover:bg-white/10 text-purple-200"
                      : "hover:bg-pink-50 text-gray-500 hover:text-pink-600"
                  }`}
                >
                  {isMuted || volume === 0 ? (
                    <VolumeX className="w-4 h-4 opacity-70" />
                  ) : (
                    <Volume2 className="w-4 h-4" />
                  )}
                </button>

                <button
                  type="button"
                  onClick={togglePlay}
                  disabled={isLoading && !isPlaying}
                  aria-label={isPlaying ? "Pause soundtrack" : "Play soundtrack"}
                  className={`p-2.5 rounded-full text-white shadow-md transition-all active:scale-95 focus:outline-none focus:ring-2 focus:ring-pink-400 cursor-pointer ${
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

                <button
                  type="button"
                  onClick={() => setIsExpanded(!isExpanded)}
                  aria-label={isExpanded ? "Collapse audio controls" : "Expand audio controls"}
                  className={`p-1 rounded-full transition-colors cursor-pointer ${
                    isDark
                      ? "hover:bg-white/10 text-purple-200/75"
                      : "hover:bg-pink-50 text-gray-400 hover:text-gray-700"
                  }`}
                >
                  {isExpanded ? (
                    <ChevronDown className="w-4 h-4" />
                  ) : (
                    <ChevronUp className="w-4 h-4" />
                  )}
                </button>
              </div>
            </div>

            {/* Playback Error Banner */}
            {hasError && (
              <div className="mt-2.5 text-[11px] text-rose-700 bg-rose-50/90 px-2.5 py-1.5 rounded-xl flex items-center gap-1.5">
                <AlertCircle className="w-3.5 h-3.5 flex-shrink-0" />
                <span className="truncate">Unable to play track. Tap play to retry.</span>
              </div>
            )}

            {/* Expanded Scrubber & Volume */}
            <AnimatePresence>
              {isExpanded && (
                <motion.div
                  initial={{ height: 0, opacity: 0 }}
                  animate={{ height: "auto", opacity: 1 }}
                  exit={{ height: 0, opacity: 0 }}
                  transition={{ duration: 0.24 }}
                  className="overflow-hidden mt-3 pt-2.5 border-t border-current/10 space-y-2.5"
                >
                  <div className="space-y-1">
                    <div
                      className={`flex items-center justify-between text-[10px] font-mono ${
                        isDark ? "text-purple-200/75" : "text-gray-500"
                      }`}
                    >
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
                      className="w-full h-1.5 bg-pink-200/50 rounded-lg appearance-none cursor-pointer accent-pink-500 focus:outline-none"
                    />
                  </div>

                  <div className="flex items-center gap-2 pt-0.5">
                    <Volume2 className={`w-3.5 h-3.5 shrink-0 ${isDark ? "text-purple-200/80" : "text-pink-600"}`} />
                    <input
                      type="range"
                      min="0"
                      max="1"
                      step="0.05"
                      value={isMuted ? 0 : volume}
                      onChange={handleVolumeChange}
                      aria-label="Soundtrack volume"
                      className="w-full h-1 bg-pink-200/50 rounded-lg appearance-none cursor-pointer accent-pink-500 focus:outline-none"
                    />
                    <span
                      className={`text-[10px] font-mono w-8 text-right ${
                        isDark ? "text-purple-200/75" : "text-gray-400"
                      }`}
                    >
                      {Math.round((isMuted ? 0 : volume) * 100)}%
                    </span>
                  </div>

                  {controllerState.isDucked && (
                    <div className="flex items-center justify-between text-[10px] text-pink-700 bg-pink-50/95 border border-pink-200/70 px-2.5 py-1 rounded-xl font-medium">
                      <span>Ducked for voice narration</span>
                      <span>{Math.round(controllerState.activeBgmVolume * 100)}% active</span>
                    </div>
                  )}
                </motion.div>
              )}
            </AnimatePresence>
          </motion.div>
        )}
      </AnimatePresence>
    </div>
  );
});

export default BirthdayAudioPlayer;
