import { useState, useEffect, useRef } from "react";
import { motion } from "framer-motion";
import { useNavigate } from "react-router-dom";
import {
  Mic,
  Play,
  Square,
  Loader2,
  MessageSquareHeart,
  Sparkles,
  Heart,
  ArrowRight,
  Image,
  Volume2,
  ShieldCheck,
  Send,
} from "lucide-react";
import universeApi from "../api/universeApi";

const SAMPLE_VOICEOVER_TEXT =
  "Happy Birthday! Every day with you feels like a little universe filled with warmth, laughter, and starlight. Here is to all our memories behind us and every magical moment still waiting ahead.";

const SAMPLE_WISHES = [
  {
    id: "sample-1",
    author: "Aarav",
    isAnonymous: false,
    message:
      "Wishing you a year full of spontaneous road trips, midnight laughter, and dreams coming true!",
    hasPhoto: true,
    hasAudio: false,
    date: "Featured Wish",
  },
  {
    id: "sample-2",
    author: "A Starlight Well-Wisher",
    isAnonymous: true,
    message:
      "You brighten every room you walk into. May this birthday bring you all the calm and joy you give others.",
    hasPhoto: false,
    hasAudio: true,
    date: "Anonymous Wish",
  },
];

export default function CommunityAndVoiceoverShowcase() {
  const navigate = useNavigate();
  const [isSpeaking, setIsSpeaking] = useState(false);
  const [isLoadingAudio, setIsLoadingAudio] = useState(false);
  const [detectedTone, setDetectedTone] = useState("");
  const [speechNotice, setSpeechNotice] = useState("");
  const audioRef = useRef(null);
  const cachedBlobUrlRef = useRef(null);
  const isMountedRef = useRef(true);

  useEffect(() => {
    isMountedRef.current = true;
    return () => {
      isMountedRef.current = false;
      if (audioRef.current) {
        audioRef.current.pause();
        audioRef.current.src = "";
      }
      if (cachedBlobUrlRef.current) {
        URL.revokeObjectURL(cachedBlobUrlRef.current);
        cachedBlobUrlRef.current = null;
      }
    };
  }, []);

  const handleToggleSampleVoiceover = async () => {
    setSpeechNotice("");

    if (isSpeaking) {
      if (audioRef.current) {
        audioRef.current.pause();
        audioRef.current.currentTime = 0;
      }
      setIsSpeaking(false);
      return;
    }

    try {
      let url = cachedBlobUrlRef.current;
      if (!url) {
        setIsLoadingAudio(true);
        const preview = await universeApi.previewAIVoice({
          voiceId: "en-US-Neural2-F",
          text: SAMPLE_VOICEOVER_TEXT,
        });
        if (!isMountedRef.current) {
          URL.revokeObjectURL(preview.blobUrl);
          return;
        }
        cachedBlobUrlRef.current = preview.blobUrl;
        url = preview.blobUrl;
        setDetectedTone(preview.emotionLabel);
      }

      if (!audioRef.current) {
        const audio = new Audio();
        audio.onended = () => {
          if (isMountedRef.current) setIsSpeaking(false);
        };
        audio.onerror = () => {
          if (isMountedRef.current) {
            setIsSpeaking(false);
            setIsLoadingAudio(false);
            setSpeechNotice("Audio preview failed to play. Please try again.");
          }
        };
        audioRef.current = audio;
      }

      audioRef.current.src = url;
      await audioRef.current.play();
      if (isMountedRef.current) {
        setIsLoadingAudio(false);
        setIsSpeaking(true);
      }
    } catch {
      if (isMountedRef.current) {
        setIsLoadingAudio(false);
        setIsSpeaking(false);
        setSpeechNotice("Voice preview could not load right now. Make sure the backend is running.");
      }
    }
  };

  return (
    <section
      id="community-and-voiceover"
      className="py-16 sm:py-24 relative z-10"
      aria-label="Letter Voiceover and Community Wishes"
    >
      <div className="max-w-6xl mx-auto px-4 sm:px-6 lg:px-8">
        {/* Section Header */}
        <div className="text-center max-w-2xl mx-auto mb-12 sm:mb-14 space-y-3">
          <div className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full bg-purple-50 border border-purple-200/70 text-xs font-semibold text-purple-700 uppercase tracking-widest">
            <Sparkles className="w-3.5 h-3.5 text-purple-500" />
            <span>Voice & Community</span>
          </div>
          <h2 className="text-3xl sm:text-5xl font-serif text-gray-900 font-light tracking-tight">
            Read in your voice. Filled with their wishes.
          </h2>
          <p className="text-gray-600 text-sm sm:text-base font-light">
            Record or upload a personal letter voiceover, invite friends to leave heartfelt wishes, and forward the celebration link the instant the countdown hits zero.
          </p>
        </div>

        {/* Two-Column Feature Showcase */}
        <div className="grid grid-cols-1 lg:grid-cols-2 gap-6 sm:gap-8">
          {/* Card 1: Voiceover on the Love Letter */}
          <motion.div
            whileHover={{ y: -4, transition: { duration: 0.2 } }}
            className="rounded-3xl p-6 sm:p-8 glass-panel border border-white/90 shadow-[0_16px_45px_-15px_rgba(224,122,153,0.25)] flex flex-col justify-between gap-6"
          >
            <div className="space-y-4">
              <div className="flex items-center justify-between gap-2">
                <div className="w-11 h-11 rounded-2xl bg-gradient-to-tr from-pink-500 to-rose-500 text-white flex items-center justify-center shadow-md shadow-pink-500/20">
                  <Mic className="w-5 h-5" />
                </div>
                <span className="inline-flex items-center gap-1 text-[11px] font-semibold uppercase tracking-wider text-pink-700 bg-pink-50 px-2.5 py-1 rounded-full border border-pink-200/70">
                  <Volume2 className="w-3 h-3" />
                  <span>BGM Ducked to 20%</span>
                </span>
              </div>

              <div className="space-y-2">
                <h3 className="text-2xl sm:text-3xl font-serif text-gray-900 font-medium">
                  Voiceover on the Letter
                </h3>
                <p className="text-xs sm:text-sm text-gray-600 font-light leading-relaxed">
                  Let your loved one hear your own voice as they break the wax seal. Upload an MP3, M4A, or WAV recording — background music automatically softens while your letter plays and restores seamlessly after.
                </p>
              </div>

              {/* Interactive Sample Voiceover Player */}
              <div className="rounded-2xl p-4 bg-white/80 border border-pink-200/70 shadow-sm space-y-3">
                <div className="flex items-center justify-between gap-3">
                  <div className="flex items-center gap-2.5 min-w-0">
                    <span className="w-8 h-8 rounded-full bg-pink-100 text-pink-600 flex items-center justify-center shrink-0">
                      <Mic className="w-4 h-4" />
                    </span>
                    <div className="min-w-0">
                      <p className="text-xs font-semibold text-gray-900 truncate">
                        Spoken Birthday Letter Preview
                      </p>
                      <p className="text-[11px] text-pink-600/80 font-medium">
                        {isLoadingAudio
                          ? "Preparing expressive neural voice..."
                          : isSpeaking
                            ? `Playing${detectedTone ? ` • ${detectedTone}` : "..."}`
                            : "Expressive neural voice • Emojis interpreted, not spoken"}
                      </p>
                    </div>
                  </div>

                  <button
                    type="button"
                    onClick={handleToggleSampleVoiceover}
                    disabled={isLoadingAudio}
                    className="shrink-0 inline-flex items-center gap-1.5 px-4 py-2 rounded-full text-xs font-semibold bg-pink-600 hover:bg-pink-700 disabled:opacity-70 text-white shadow-sm transition-colors cursor-pointer focus:outline-none focus:ring-2 focus:ring-pink-400"
                    aria-label={isSpeaking ? "Stop sample letter voiceover" : "Play sample letter voiceover"}
                  >
                    {isLoadingAudio ? (
                      <>
                        <Loader2 className="w-3 h-3 animate-spin" />
                        <span>Loading</span>
                      </>
                    ) : isSpeaking ? (
                      <>
                        <Square className="w-3 h-3 fill-white" />
                        <span>Stop</span>
                      </>
                    ) : (
                      <>
                        <Play className="w-3 h-3 fill-white" />
                        <span>Listen</span>
                      </>
                    )}
                  </button>
                </div>

                <p className="text-xs italic font-serif text-gray-600 leading-relaxed border-l-2 border-pink-300 pl-3">
                  &ldquo;{SAMPLE_VOICEOVER_TEXT}&rdquo;
                </p>

                {speechNotice && (
                  <p className="text-[11px] text-rose-600" role="status">
                    {speechNotice}
                  </p>
                )}
              </div>
            </div>

            <div className="flex flex-wrap items-center justify-between gap-3 pt-1">
              <span className="text-[11px] text-gray-500 font-medium">
                MP3 • M4A • WAV • AI narration fallback
              </span>
              <button
                type="button"
                onClick={() => navigate("/create")}
                className="inline-flex items-center gap-1.5 px-5 py-2.5 rounded-full text-xs font-semibold text-white bg-gradient-to-r from-pink-500 to-rose-500 hover:from-pink-600 hover:to-rose-600 shadow-md shadow-pink-500/20 transition-all cursor-pointer"
              >
                <span>Add Your Voiceover</span>
                <ArrowRight className="w-3.5 h-3.5" />
              </button>
            </div>
          </motion.div>

          {/* Card 2: Community Wishes Wall */}
          <motion.div
            whileHover={{ y: -4, transition: { duration: 0.2 } }}
            className="rounded-3xl p-6 sm:p-8 glass-panel border border-white/90 shadow-[0_16px_45px_-15px_rgba(139,92,246,0.22)] flex flex-col justify-between gap-6"
          >
            <div className="space-y-4">
              <div className="flex items-center justify-between gap-2">
                <div className="w-11 h-11 rounded-2xl bg-gradient-to-tr from-purple-500 to-pink-500 text-white flex items-center justify-center shadow-md shadow-purple-500/20">
                  <MessageSquareHeart className="w-5 h-5" />
                </div>
                <span className="inline-flex items-center gap-1 text-[11px] font-semibold uppercase tracking-wider text-purple-700 bg-purple-50 px-2.5 py-1 rounded-full border border-purple-200/70">
                  <ShieldCheck className="w-3 h-3" />
                  <span>Creator Moderated</span>
                </span>
              </div>

              <div className="space-y-2">
                <h3 className="text-2xl sm:text-3xl font-serif text-gray-900 font-medium">
                  Community Wishes Wall
                </h3>
                <p className="text-xs sm:text-sm text-gray-600 font-light leading-relaxed">
                  Share your universe link with friends and family so they can add named or anonymous birthday notes, photos, and voice notes. Every wish waits for your approval before appearing publicly.
                </p>
              </div>

              {/* Sample Wishes Preview */}
              <div className="space-y-3">
                {SAMPLE_WISHES.map((wish) => (
                  <div
                    key={wish.id}
                    className="rounded-2xl p-3.5 bg-white/85 border border-purple-100/90 shadow-sm space-y-2"
                  >
                    <div className="flex items-center justify-between gap-2">
                      <div className="flex items-center gap-2 min-w-0">
                        <span className="w-6 h-6 rounded-full bg-gradient-to-tr from-pink-100 to-purple-100 text-pink-600 flex items-center justify-center shrink-0">
                          {wish.isAnonymous ? (
                            <Sparkles className="w-3 h-3 text-purple-600" />
                          ) : (
                            <Heart className="w-3 h-3 fill-pink-400 text-pink-500" />
                          )}
                        </span>
                        <span className="text-xs font-semibold text-gray-900 truncate">
                          {wish.author}
                        </span>
                      </div>
                      <span className="text-[10px] font-medium px-2 py-0.5 rounded-full bg-purple-50 text-purple-700 border border-purple-100 shrink-0">
                        {wish.date}
                      </span>
                    </div>

                    <p className="text-xs text-gray-600 font-light leading-relaxed">
                      {wish.message}
                    </p>

                    <div className="flex items-center gap-2 pt-0.5 text-[10px] font-medium text-pink-700/80">
                      {wish.hasPhoto && (
                        <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full bg-pink-50 border border-pink-100">
                          <Image className="w-2.5 h-2.5" />
                          Photo attached
                        </span>
                      )}
                      {wish.hasAudio && (
                        <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full bg-purple-50 border border-purple-100 text-purple-700">
                          <Mic className="w-2.5 h-2.5" />
                          Voice note (up to 60s)
                        </span>
                      )}
                    </div>
                  </div>
                ))}
              </div>
            </div>

            <div className="flex flex-wrap items-center justify-between gap-3 pt-1">
              <span className="text-[11px] text-gray-500 font-medium">
                Zero login required for contributors
              </span>
              <button
                type="button"
                onClick={() => navigate("/create")}
                className="inline-flex items-center gap-1.5 px-5 py-2.5 rounded-full text-xs font-semibold text-white bg-gradient-to-r from-purple-500 to-pink-500 hover:from-purple-600 hover:to-pink-600 shadow-md shadow-purple-500/20 transition-all cursor-pointer"
              >
                <span>Start a Wishes Wall</span>
                <ArrowRight className="w-3.5 h-3.5" />
              </button>
            </div>
          </motion.div>
        </div>

        {/* Countdown-End Message Forwarding Strip */}
        <div className="mt-6 sm:mt-8 rounded-3xl px-6 py-4 sm:py-5 glass-panel-subtle border border-pink-200/70 flex flex-col sm:flex-row items-start sm:items-center justify-between gap-4">
          <div className="flex items-center gap-3">
            <div className="w-10 h-10 rounded-2xl bg-emerald-50 text-emerald-600 border border-emerald-200/70 flex items-center justify-center shrink-0">
              <Send className="w-4 h-4" />
            </div>
            <div>
              <p className="text-sm font-semibold text-gray-900">
                1-Click Message Forwarding When the Countdown Ends
              </p>
              <p className="text-xs text-gray-600 font-light">
                At midnight, your celebration card unlocks instant forwarding via WhatsApp, Email, SMS, Telegram, or Copy Link — 100% free with zero accounts.
              </p>
            </div>
          </div>

          <a
            href="#preview"
            className="shrink-0 inline-flex items-center gap-1.5 px-4 py-2 rounded-full text-xs font-semibold text-pink-700 bg-white/90 hover:bg-pink-50 border border-pink-200/80 shadow-sm transition-colors"
          >
            <span>See Preview</span>
            <ArrowRight className="w-3.5 h-3.5" />
          </a>
        </div>
      </div>
    </section>
  );
}
