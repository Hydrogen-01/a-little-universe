import { Sparkles, Heart } from "lucide-react";
import platformConfig from "../config/platformConfig";

export default function CreatorAttribution() {
  return (
    <section id="creator" className="py-20 sm:py-28 relative z-10 bg-gradient-to-b from-transparent via-pink-50/50 to-transparent">
      <div className="max-w-4xl mx-auto px-4 sm:px-6 lg:px-8">
        <div className="rounded-3xl p-8 sm:p-12 glass-panel border border-pink-200/80 shadow-xl text-center relative overflow-hidden">
          {/* Subtle Ambient Glow */}
          <div className="absolute -top-12 -right-12 w-48 h-48 rounded-full bg-pink-300/20 blur-2xl pointer-events-none" />
          <div className="absolute -bottom-12 -left-12 w-48 h-48 rounded-full bg-purple-300/20 blur-2xl pointer-events-none" />

          <div className="relative z-10 space-y-6">
            <div className="inline-flex items-center gap-2 px-4 py-1.5 rounded-full bg-pink-100/70 text-xs font-semibold text-pink-800 tracking-wider uppercase border border-pink-200/60">
              <Sparkles className="w-3.5 h-3.5 text-pink-600" />
              <span>The Architect & Craftsman</span>
            </div>

            <h2 className="text-3xl sm:text-5xl font-serif text-gray-900 font-light tracking-tight">
              {platformConfig.brand.creator}
            </h2>

            <p className="max-w-2xl mx-auto text-sm sm:text-base text-gray-600/90 font-light leading-relaxed">
              "We often scramble for gifts that fade, but words, memories, and dedicated spaces stay etched forever.
              I built <em>A Little Universe</em> so that anyone in the world can build an enduring, poetic sanctuary for the person they love most."
            </p>

            <div className="pt-4 flex flex-col items-center justify-center">
              <span className="font-script text-2xl sm:text-3xl text-pink-600 font-semibold tracking-wide">
                Sudip Saha
              </span>
              <span className="text-xs uppercase tracking-widest text-gray-400 font-semibold mt-1">
                Founder & Full-Stack Architect
              </span>
            </div>

            <div className="pt-6 border-t border-pink-100/80 flex items-center justify-center gap-2 text-xs text-pink-700/80">
              <span>Made with heartfelt passion</span>
              <Heart className="w-3.5 h-3.5 text-pink-500 fill-pink-400" />
              <span>for loved ones across the globe</span>
            </div>
          </div>
        </div>
      </div>
    </section>
  );
}
