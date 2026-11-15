import { motion } from "framer-motion";
import {
  UserCheck,
  Globe,
  Key,
  Clock,
  Mail,
  Smartphone,
  CheckCircle,
} from "lucide-react";
import platformConfig from "../config/platformConfig";

const ICONS = {
  UserCheck,
  Globe,
  Key,
  Clock,
  Mail,
  Smartphone,
};

export default function FeaturesGrid() {
  return (
    <section id="features" className="py-20 sm:py-28 relative z-10">
      <div className="max-w-6xl mx-auto px-4 sm:px-6 lg:px-8">
        {/* Section Header */}
        <div className="text-center max-w-2xl mx-auto mb-16 space-y-3">
          <div className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full bg-pink-50 border border-pink-200/60 text-xs font-semibold text-pink-700 uppercase tracking-widest">
            <CheckCircle className="w-3.5 h-3.5 text-pink-500" />
            <span>Platform Features</span>
          </div>
          <h2 className="text-3xl sm:text-5xl font-serif text-gray-900 font-light tracking-tight">
            Designed for intimate emotion.
          </h2>
          <p className="text-gray-600 text-sm sm:text-base font-light">
            Every feature is architected to bring warmth, surprise, and enduring sentiment to your loved one’s birthday.
          </p>
        </div>

        {/* Features 3x2 Grid */}
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-6 sm:gap-8">
          {platformConfig.features.map((feat) => {
            const Icon = ICONS[feat.icon] || Globe;

            return (
              <motion.div
                key={feat.title}
                whileHover={{ y: -5, transition: { duration: 0.2 } }}
                className="rounded-3xl p-6 sm:p-7 glass-panel border border-white/90 shadow-sm flex flex-col justify-between group transition-all duration-300 hover:shadow-lg hover:border-pink-200"
              >
                <div>
                  <div className="flex items-center justify-between mb-4">
                    <div className="w-10 h-10 rounded-xl bg-pink-50 text-pink-600 flex items-center justify-center group-hover:bg-gradient-to-tr group-hover:from-pink-500 group-hover:to-rose-500 group-hover:text-white transition-all">
                      <Icon className="w-5 h-5" />
                    </div>
                    <span className="text-[11px] font-semibold uppercase tracking-wider text-pink-600/80 bg-pink-50/80 px-2.5 py-0.5 rounded-full border border-pink-100">
                      {feat.tag}
                    </span>
                  </div>

                  <h3 className="text-lg sm:text-xl font-serif text-gray-900 font-medium mb-2 group-hover:text-pink-800 transition-colors">
                    {feat.title}
                  </h3>

                  <p className="text-xs sm:text-sm text-gray-600 font-light leading-relaxed">
                    {feat.description}
                  </p>
                </div>
              </motion.div>
            );
          })}
        </div>
      </div>
    </section>
  );
}
