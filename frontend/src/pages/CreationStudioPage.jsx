import { useState } from "react";
import { Link, useNavigate } from "react-router-dom";
import { motion } from "framer-motion";
import {
  Sparkles,
  ArrowLeft,
  Heart,
  Clock,
  Mail,
  Image,
  Key,
  ShieldCheck,
  CheckCircle2,
} from "lucide-react";
import FloatingParticles from "../components/FloatingParticles";
import platformConfig from "../config/platformConfig";
import BackendStatus from "../components/BackendStatus";

export default function CreationStudioPage() {
  const navigate = useNavigate();
  const [recipientPreview, setRecipientPreview] = useState("");

  const stepsPreview = [
    {
      num: "01",
      icon: Clock,
      title: "Recipient & Horizon",
      desc: "Specify your loved one's name, choose their birthdate, and generate the live countdown timer.",
    },
    {
      num: "02",
      icon: Mail,
      title: "The Love Letter",
      desc: "Write your intimate love letter, personalized signoff, and configure the interactive envelope reveal.",
    },
    {
      num: "03",
      icon: Image,
      title: "Memories & Melody",
      desc: "Upload cherished photographs to Supabase Storage and pick an ambient celestial soundscape.",
    },
    {
      num: "04",
      icon: Key,
      title: "Secret Key & Launch",
      desc: "Receive your private 256-bit editing link and share the permanent public universe URL with your love.",
    },
  ];

  return (
    <div className="relative min-h-screen bg-gradient-to-b from-[#fff9fa] via-[#fcf1f5] to-[#f6eefc] text-[#4a2835] overflow-x-hidden flex flex-col justify-between selection:bg-pink-200 selection:text-pink-900">
      <FloatingParticles />

      {/* Top Simple Navigation */}
      <header className="relative z-20 py-6 px-4 sm:px-8 border-b border-pink-100/70 bg-white/60 backdrop-blur-md">
        <div className="max-w-6xl mx-auto flex items-center justify-between">
          <Link
            to="/"
            className="inline-flex items-center gap-2 text-sm font-medium text-gray-600 hover:text-pink-600 transition-colors"
          >
            <ArrowLeft className="w-4 h-4" />
            <span>Back to Homepage</span>
          </Link>

          <div className="flex items-center gap-2">
            <span className="font-serif text-lg font-semibold text-gray-900">
              {platformConfig.brand.name}
            </span>
            <span className="text-xs px-2 py-0.5 rounded-full bg-pink-100 text-pink-700 font-semibold uppercase tracking-wider">
              Studio
            </span>
          </div>

          <div className="hidden sm:block">
            <BackendStatus apiConfig={platformConfig.api} />
          </div>
        </div>
      </header>

      {/* Main Studio Container */}
      <main className="relative z-10 flex-1 max-w-4xl mx-auto px-4 sm:px-6 lg:px-8 py-12 sm:py-16">
        <motion.div
          initial={{ opacity: 0, y: 16 }}
          animate={{ opacity: 1, y: 0 }}
          transition={{ duration: 0.6 }}
          className="space-y-10"
        >
          {/* Header Banner */}
          <div className="text-center space-y-4">
            <div className="inline-flex items-center gap-2 px-4 py-1.5 rounded-full bg-pink-100/70 text-xs font-semibold text-pink-800 tracking-wide uppercase border border-pink-200/80">
              <Sparkles className="w-3.5 h-3.5 text-pink-600" />
              <span>Creation Studio Blueprint • Phase 2</span>
            </div>

            <h1 className="text-3xl sm:text-5xl font-serif text-gray-900 font-light tracking-tight">
              Crafting a personalized universe is coming next.
            </h1>

            <p className="max-w-2xl mx-auto text-sm sm:text-base text-gray-600 font-light leading-relaxed">
              Phase 1 establishes the product foundation, branding, and public homepage.
              In Phase 2, this studio will allow you to generate a permanent universe URL, configure interactive countdowns, and receive your secret editing link.
            </p>
          </div>

          {/* Interactive Mock Input Preview */}
          <div className="glass-panel rounded-3xl p-6 sm:p-8 border border-white shadow-xl space-y-6">
            <div className="flex items-center justify-between border-b border-pink-100 pb-4">
              <div className="flex items-center gap-2 text-pink-900 font-serif font-bold text-lg">
                <Heart className="w-5 h-5 text-pink-500 fill-pink-300" />
                <span>Interactive Studio Teaser</span>
              </div>
              <span className="text-[11px] font-semibold text-pink-600 bg-pink-50 px-3 py-1 rounded-full border border-pink-100">
                Live Preview Tester
              </span>
            </div>

            <div className="space-y-3">
              <label
                htmlFor="recipient-input"
                className="block text-xs font-semibold uppercase tracking-wider text-gray-700"
              >
                Try typing who you want to celebrate:
              </label>
              <input
                id="recipient-input"
                type="text"
                placeholder="e.g. Maya, Alex, Sophia..."
                value={recipientPreview}
                onChange={(e) => setRecipientPreview(e.target.value)}
                className="w-full px-5 py-3.5 rounded-2xl bg-white/90 border border-pink-200 text-gray-800 placeholder-gray-400 focus:outline-none focus:ring-2 focus:ring-pink-400 font-sans text-sm shadow-sm transition-all"
              />
            </div>

            {/* Generated Universe Preview Pill */}
            <div className="p-4 rounded-2xl bg-gradient-to-r from-pink-50 to-purple-50 border border-pink-200/70 space-y-2">
              <p className="text-xs font-medium text-pink-900">
                Your future permanent public URL will look like:
              </p>
              <div className="flex items-center gap-2 font-mono text-xs text-pink-700 bg-white/80 px-3.5 py-2 rounded-xl border border-pink-200 overflow-x-auto">
                <span className="text-gray-400">https://</span>
                <span className="font-semibold text-pink-600">alittleuniverse.com/b/</span>
                <span className="text-purple-600 font-bold">
                  {recipientPreview ? recipientPreview.trim().toLowerCase().replace(/\s+/g, "-") : "your-loved-one"}
                  -birthday
                </span>
              </div>
              <p className="text-[11px] text-gray-500">
                Protected by a 256-bit secret edit link with zero account required.
              </p>
            </div>
          </div>

          {/* Workflow Steps Overview */}
          <div className="space-y-4">
            <h3 className="text-lg sm:text-xl font-serif text-gray-900 font-medium text-center">
              What you will configure in Phase 2:
            </h3>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              {stepsPreview.map((s) => {
                const Icon = s.icon;
                return (
                  <div
                    key={s.num}
                    className="glass-panel-subtle rounded-2xl p-5 border border-pink-100 flex items-start gap-4"
                  >
                    <div className="w-10 h-10 rounded-xl bg-pink-100/80 text-pink-600 flex items-center justify-center flex-shrink-0">
                      <Icon className="w-5 h-5" />
                    </div>
                    <div>
                      <div className="flex items-center gap-2">
                        <span className="text-[10px] font-bold text-pink-600 uppercase">
                          Step {s.num}
                        </span>
                        <h4 className="text-sm font-semibold text-gray-900">
                          {s.title}
                        </h4>
                      </div>
                      <p className="text-xs text-gray-600 font-light mt-1 leading-relaxed">
                        {s.desc}
                      </p>
                    </div>
                  </div>
                );
              })}
            </div>
          </div>

          {/* Bottom Actions */}
          <div className="pt-6 flex flex-col sm:flex-row items-center justify-center gap-4">
            <button
              type="button"
              onClick={() => navigate("/")}
              className="w-full sm:w-auto px-8 py-3.5 rounded-full text-sm font-medium text-white bg-gradient-to-r from-pink-500 to-rose-500 hover:from-pink-600 hover:to-rose-600 shadow-md transition-all cursor-pointer"
            >
              Return to Homepage
            </button>

            <a
              href="/#preview"
              className="w-full sm:w-auto px-6 py-3.5 rounded-full text-sm font-medium text-gray-700 glass-panel hover:bg-white/90 border border-pink-200 text-center"
            >
              Explore Sample Preview
            </a>
          </div>
        </motion.div>
      </main>

      {/* Footer */}
      <footer className="relative z-20 py-6 px-4 border-t border-pink-100/70 bg-white/40 text-center text-xs text-gray-500">
        <p>
          {platformConfig.brand.name} • {platformConfig.brand.creator}
        </p>
      </footer>
    </div>
  );
}
