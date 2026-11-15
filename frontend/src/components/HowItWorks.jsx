import { motion } from "framer-motion";
import { Sparkles, Heart, Share2, ArrowRight } from "lucide-react";
import platformConfig from "../config/platformConfig";

const ICONS = {
  Sparkles,
  Heart,
  Share2,
};

export default function HowItWorks() {
  return (
    <section id="how-it-works" className="py-20 sm:py-28 relative z-10 bg-white/40 backdrop-blur-sm border-y border-pink-100/60">
      <div className="max-w-6xl mx-auto px-4 sm:px-6 lg:px-8">
        {/* Section Header */}
        <div className="text-center max-w-2xl mx-auto mb-16 space-y-3">
          <div className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full bg-pink-50 border border-pink-200/60 text-xs font-semibold text-pink-700 uppercase tracking-widest">
            <Sparkles className="w-3.5 h-3.5 text-pink-500" />
            <span>Effortless Creation</span>
          </div>
          <h2 className="text-3xl sm:text-5xl font-serif text-gray-900 font-light tracking-tight">
            How it works in three simple steps.
          </h2>
          <p className="text-gray-600 text-sm sm:text-base font-light">
            No accounts to create, no passwords to remember. You get a secret link to edit and a permanent link to share.
          </p>
        </div>

        {/* Steps Grid */}
        <div className="grid grid-cols-1 md:grid-cols-3 gap-8 relative">
          {platformConfig.howItWorksSteps.map((step, idx) => {
            const Icon = ICONS[step.icon] || Sparkles;

            return (
              <motion.div
                key={step.step}
                whileHover={{ y: -6, transition: { duration: 0.2 } }}
                className="relative rounded-3xl p-8 glass-panel border border-white/80 shadow-md flex flex-col justify-between group transition-shadow duration-300 hover:shadow-[0_16px_36px_rgba(224,122,153,0.18)]"
              >
                {/* Step Number Watermark */}
                <span className="absolute top-6 right-6 font-serif text-5xl font-bold text-pink-200/60 group-hover:text-pink-300/80 transition-colors select-none">
                  {step.step}
                </span>

                <div>
                  <div className="w-12 h-12 rounded-2xl bg-gradient-to-tr from-pink-400 to-purple-400 flex items-center justify-center text-white mb-6 shadow-md shadow-pink-300/40 group-hover:scale-110 transition-transform">
                    <Icon className="w-6 h-6" />
                  </div>

                  <span className="text-xs font-semibold uppercase tracking-wider text-pink-600">
                    {step.subtitle}
                  </span>

                  <h3 className="text-xl sm:text-2xl font-serif text-gray-900 font-medium mt-1 mb-3">
                    {step.title}
                  </h3>

                  <p className="text-xs sm:text-sm text-gray-600 font-light leading-relaxed">
                    {step.description}
                  </p>
                </div>

                <div className="pt-6 mt-6 border-t border-pink-100/60 flex items-center gap-1 text-xs font-medium text-pink-600 group-hover:text-pink-800 transition-colors">
                  <span>Step {step.step}</span>
                  <ArrowRight className="w-3.5 h-3.5 group-hover:translate-x-1 transition-transform" />
                </div>
              </motion.div>
            );
          })}
        </div>
      </div>
    </section>
  );
}
