import { useState } from "react";
import { Link } from "react-router-dom";
import { motion, AnimatePresence } from "framer-motion";
import {
  Sparkles,
  Heart,
  Clock,
  Mail,
  Image,
  Eye,
  Lock,
  MessageSquareHeart,
  Mic,
  Send,
  ShieldCheck,
} from "lucide-react";
import InteractiveLoveLetter from "./InteractiveLoveLetter";

export default function ExperiencePreview() {
  const [activeTab, setActiveTab] = useState("countdown");

  return (
    <section id="preview" className="py-20 sm:py-28 relative z-10">
      <div className="max-w-6xl mx-auto px-4 sm:px-6 lg:px-8">
        {/* Section Header */}
        <div className="text-center max-w-2xl mx-auto mb-12 sm:mb-16 space-y-3">
          <div className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full bg-pink-50 border border-pink-200/60 text-xs font-semibold text-pink-700 uppercase tracking-widest">
            <Eye className="w-3.5 h-3.5 text-pink-500" />
            <span>Recipient Experience Preview</span>
          </div>
          <h2 className="text-3xl sm:text-5xl font-serif text-gray-900 font-light tracking-tight">
            What your loved one will receive.
          </h2>
          <p className="text-gray-600 text-sm sm:text-base font-light">
            An enchanting, responsive digital universe crafted by you. Every element adapts to your personal messages, memories, and choices.
          </p>

          {/* Interactive Preview Tabs */}
          <div className="flex flex-wrap items-center justify-center gap-2 pt-4">
            <button
              type="button"
              onClick={() => setActiveTab("countdown")}
              className={`px-4 py-2 rounded-full text-xs sm:text-sm font-medium transition-all ${
                activeTab === "countdown"
                  ? "bg-pink-600 text-white shadow-md shadow-pink-500/20"
                  : "glass-panel-subtle text-gray-600 hover:text-pink-600"
              }`}
            >
              <Clock className="w-3.5 h-3.5 inline mr-1.5" />
              Live Countdown & Hero
            </button>
            <button
              type="button"
              onClick={() => setActiveTab("letter")}
              className={`px-4 py-2 rounded-full text-xs sm:text-sm font-medium transition-all ${
                activeTab === "letter"
                  ? "bg-pink-600 text-white shadow-md shadow-pink-500/20"
                  : "glass-panel-subtle text-gray-600 hover:text-pink-600"
              }`}
            >
              <Mail className="w-3.5 h-3.5 inline mr-1.5" />
              Interactive Love Letter
            </button>
            <button
              type="button"
              onClick={() => setActiveTab("memories")}
              className={`px-4 py-2 rounded-full text-xs sm:text-sm font-medium transition-all cursor-pointer ${
                activeTab === "memories"
                  ? "bg-pink-600 text-white shadow-md shadow-pink-500/20"
                  : "glass-panel-subtle text-gray-600 hover:text-pink-600"
              }`}
            >
              <Image className="w-3.5 h-3.5 inline mr-1.5" />
              Memory Gallery
            </button>
            <button
              type="button"
              onClick={() => setActiveTab("wishes")}
              className={`px-4 py-2 rounded-full text-xs sm:text-sm font-medium transition-all cursor-pointer ${
                activeTab === "wishes"
                  ? "bg-pink-600 text-white shadow-md shadow-pink-500/20"
                  : "glass-panel-subtle text-gray-600 hover:text-pink-600"
              }`}
            >
              <MessageSquareHeart className="w-3.5 h-3.5 inline mr-1.5" />
              Community Wishes
            </button>
          </div>
        </div>

        {/* Mock Browser Window Showcase */}
        <div className="relative rounded-3xl p-3 sm:p-5 glass-panel shadow-[0_20px_60px_-15px_rgba(224,122,153,0.25)] border border-white max-w-4xl mx-auto">
          {/* Top Browser Bar */}
          <div className="flex items-center justify-between pb-4 border-b border-pink-100/80 mb-4 px-2">
            <div className="flex items-center gap-2">
              <span className="w-3 h-3 rounded-full bg-rose-300 inline-block" />
              <span className="w-3 h-3 rounded-full bg-amber-200 inline-block" />
              <span className="w-3 h-3 rounded-full bg-emerald-200 inline-block" />
            </div>
            <div className="flex items-center gap-1.5 px-3 sm:px-4 py-1 rounded-full bg-pink-50/80 border border-pink-100 text-[10px] sm:text-[11px] text-pink-700/80 font-mono min-w-0 max-w-[180px] sm:max-w-none">
              <Lock className="w-3 h-3 text-pink-500 shrink-0" />
              <span className="truncate">alittleuniverse.com/b/your-unique-slug</span>
            </div>
            <div className="hidden sm:block w-12 text-right">
              <span className="text-[10px] text-pink-600 font-semibold uppercase tracking-wider">Public</span>
            </div>
          </div>

          {/* Tab Content Display */}
          <div className="relative min-h-[380px] sm:min-h-[420px] rounded-2xl bg-gradient-to-b from-[#fffefe] via-[#fff5f8] to-[#fbf2f8] p-6 sm:p-10 flex flex-col items-center justify-center text-center overflow-hidden border border-pink-100/50">
            {/* Subtle background ambient blur */}
            <div className="absolute top-0 right-1/4 w-48 h-48 rounded-full bg-pink-200/40 blur-2xl pointer-events-none" />
            <div className="absolute bottom-0 left-1/4 w-48 h-48 rounded-full bg-purple-200/40 blur-2xl pointer-events-none" />

            <AnimatePresence mode="wait">
              {activeTab === "countdown" && (
                <motion.div
                  key="countdown"
                  initial={{ opacity: 0, scale: 0.96 }}
                  animate={{ opacity: 1, scale: 1 }}
                  exit={{ opacity: 0, scale: 0.96 }}
                  transition={{ duration: 0.35 }}
                  className="w-full max-w-xl space-y-6"
                >
                  <div className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full bg-pink-100/70 text-xs text-pink-800 font-medium">
                    <Sparkles className="w-3 h-3 text-pink-600" />
                    <span>A Little Universe Made For Someone Special</span>
                  </div>

                  <h3 className="text-3xl sm:text-5xl font-serif text-gray-900 font-light">
                    Happy Birthday,{" "}
                    <span className="italic text-transparent bg-clip-text bg-gradient-to-r from-pink-600 to-purple-600">
                      [Recipient Name]
                    </span>
                  </h3>

                  <p className="text-xs sm:text-sm text-gray-600 font-light max-w-md mx-auto">
                    Your personalized custom subtitle and loving greeting appears here, celebrating every cherished moment.
                  </p>

                  {/* Mock Countdown Cards */}
                  <div className="grid grid-cols-4 gap-2 sm:gap-4 max-w-md mx-auto pt-2">
                    {[
                      { val: "04", lbl: "DAYS" },
                      { val: "12", lbl: "HOURS" },
                      { val: "48", lbl: "MINUTES" },
                      { val: "30", lbl: "SECONDS" },
                    ].map((c) => (
                      <div
                        key={c.lbl}
                        className="glass-countdown-card rounded-2xl p-3 sm:p-4 border border-pink-100 text-center"
                      >
                        <p className="text-2xl sm:text-3xl font-bold font-sans text-gray-800 tabular-nums">
                          {c.val}
                        </p>
                        <p className="text-[9px] sm:text-[10px] font-semibold text-pink-600 tracking-wider uppercase mt-0.5">
                          {c.lbl}
                        </p>
                      </div>
                    ))}
                  </div>

                  {/* Mock CTA Button */}
                  <div className="pt-2 space-y-2.5">
                    <div className="inline-flex items-center gap-2 px-6 py-2.5 rounded-full bg-gradient-to-r from-pink-500 to-rose-500 text-white text-xs sm:text-sm font-medium shadow-md shadow-pink-500/20">
                      <Heart className="w-4 h-4 fill-white text-white" />
                      <span>Open Your Surprise</span>
                    </div>
                    <div className="flex flex-wrap items-center justify-center gap-1.5 text-[10px] sm:text-[11px] text-pink-700/80 font-medium">
                      <Send className="w-3 h-3 text-emerald-600" />
                      <span>At midnight: 1-click forward via WhatsApp, Email, SMS & Telegram</span>
                    </div>
                  </div>
                </motion.div>
              )}

              {activeTab === "letter" && (
                <motion.div
                  key="letter"
                  initial={{ opacity: 0, scale: 0.96 }}
                  animate={{ opacity: 1, scale: 1 }}
                  exit={{ opacity: 0, scale: 0.96 }}
                  transition={{ duration: 0.35 }}
                  className="w-full flex flex-col items-center justify-center gap-2"
                >
                  <div className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full bg-pink-100/80 border border-pink-200/70 text-[11px] text-pink-800 font-medium">
                    <Mic className="w-3 h-3 text-pink-600" />
                    <span>Break the wax seal to reveal &amp; listen to the letter voiceover</span>
                  </div>
                  <InteractiveLoveLetter
                    recipientName="Elena"
                    senderName="Julian ✨"
                    message={"Happy Birthday my dearest Elena!\n\nEvery day with you is a gift more precious than all the constellations in the sky. May your year ahead be as radiant, joyful, and magical as the light you bring into my life."}
                    themeId="celestial-blush"
                    isOpen={true}
                    standalone={true}
                    demoVoiceover={true}
                  />
                </motion.div>
              )}

              {activeTab === "memories" && (
                <motion.div
                  key="memories"
                  initial={{ opacity: 0, scale: 0.96 }}
                  animate={{ opacity: 1, scale: 1 }}
                  exit={{ opacity: 0, scale: 0.96 }}
                  transition={{ duration: 0.35 }}
                  className="w-full max-w-lg space-y-4 text-center"
                >
                  <div className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full bg-purple-50 text-xs text-purple-800 font-medium border border-purple-200/50">
                    <Image className="w-3.5 h-3.5 text-purple-600" />
                    <span>Curated Memory Constellation</span>
                  </div>

                  <h4 className="text-xl sm:text-2xl font-serif text-gray-900 font-medium">
                    Cherished Moments, Cleanly Preserved
                  </h4>

                  <p className="text-xs sm:text-sm text-gray-600 max-w-md mx-auto">
                    Upload and display your favorite snapshots with customized captions and dates. Stored securely on Cloudinary until you decide to change them.
                  </p>

                  {/* Illustrative Polaroid Placeholders (Abstract, No Real Relationship Photos) */}
                  <div className="grid grid-cols-3 gap-3 pt-3">
                    {["The Day We Met", "Our First Trip", "Under The Stars"].map((title, i) => (
                      <div
                        key={i}
                        className="bg-white rounded-xl p-2 pb-3 shadow-md border border-pink-100/80 flex flex-col items-center group hover:scale-105 transition-transform"
                      >
                        <div className="w-full aspect-square rounded-lg bg-gradient-to-br from-pink-100 via-rose-50 to-purple-100 flex items-center justify-center text-pink-400">
                          <Heart className="w-6 h-6 stroke-[1.5]" />
                        </div>
                        <span className="mt-2 text-[10px] font-medium text-gray-700 truncate w-full">
                          {title}
                        </span>
                      </div>
                    ))}
                  </div>
                </motion.div>
              )}

              {activeTab === "wishes" && (
                <motion.div
                  key="wishes"
                  initial={{ opacity: 0, scale: 0.96 }}
                  animate={{ opacity: 1, scale: 1 }}
                  exit={{ opacity: 0, scale: 0.96 }}
                  transition={{ duration: 0.35 }}
                  className="w-full max-w-2xl space-y-4 text-center"
                >
                  <div className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full bg-purple-50 text-xs text-purple-800 font-medium border border-purple-200/60">
                    <MessageSquareHeart className="w-3.5 h-3.5 text-purple-600" />
                    <span>Community Wishes Wall Preview</span>
                  </div>

                  <h4 className="text-xl sm:text-2xl font-serif text-gray-900 font-medium">
                    Heartfelt Birthday Notes from Friends &amp; Family
                  </h4>

                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 text-left pt-1">
                    <div className="bg-white/95 rounded-2xl p-4 shadow-md border border-pink-100/90 space-y-2">
                      <div className="flex items-center justify-between">
                        <span className="text-xs font-semibold text-gray-900">Aarav</span>
                        <span className="text-[10px] px-2 py-0.5 rounded-full bg-pink-50 text-pink-700 font-medium border border-pink-100">
                          Named Wish
                        </span>
                      </div>
                      <p className="text-xs text-gray-600 font-light leading-relaxed">
                        Happy Birthday! May your year shine with unforgettable memories, adventure, and endless laughter.
                      </p>
                      <span className="inline-flex items-center gap-1 text-[10px] text-pink-600 font-medium">
                        <Image className="w-3 h-3" />
                        Photo memory attached
                      </span>
                    </div>

                    <div className="bg-white/95 rounded-2xl p-4 shadow-md border border-purple-100/90 space-y-2">
                      <div className="flex items-center justify-between">
                        <span className="text-xs font-semibold text-gray-900">A Starlight Well-Wisher</span>
                        <span className="text-[10px] px-2 py-0.5 rounded-full bg-purple-50 text-purple-700 font-medium border border-purple-100">
                          Anonymous
                        </span>
                      </div>
                      <p className="text-xs text-gray-600 font-light leading-relaxed">
                        You make every ordinary day feel extraordinary. Wishing you peace, love, and bright skies ahead!
                      </p>
                      <span className="inline-flex items-center gap-1 text-[10px] text-purple-600 font-medium">
                        <Mic className="w-3 h-3" />
                        Voice note attached (up to 60s)
                      </span>
                    </div>
                  </div>

                  <div className="flex flex-col sm:flex-row items-center justify-center gap-3 pt-2">
                    <span className="inline-flex items-center gap-1.5 text-[11px] text-gray-500">
                      <ShieldCheck className="w-3.5 h-3.5 text-emerald-600" />
                      Every wish awaits creator approval before going live
                    </span>
                    <Link
                      to="/create"
                      className="inline-flex items-center gap-1.5 px-5 py-2 rounded-full bg-gradient-to-r from-pink-500 to-purple-500 text-white text-xs font-semibold shadow-md shadow-pink-500/20 hover:from-pink-600 hover:to-purple-600 transition-all"
                    >
                      <MessageSquareHeart className="w-3.5 h-3.5" />
                      <span>Create a Wishes Wall</span>
                    </Link>
                  </div>
                </motion.div>
              )}
            </AnimatePresence>
          </div>
        </div>
      </div>
    </section>
  );
}
