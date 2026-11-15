import { motion } from "framer-motion";
import { useNavigate } from "react-router-dom";
import { Sparkles, ArrowRight, Heart, Star, ShieldCheck, Clock } from "lucide-react";
import platformConfig from "../config/platformConfig";

export default function HeroSection() {
  const navigate = useNavigate();

  const containerVariants = {
    hidden: { opacity: 0 },
    visible: {
      opacity: 1,
      transition: {
        staggerChildren: 0.16,
        delayChildren: 0.1,
      },
    },
  };

  const itemVariants = {
    hidden: { opacity: 0, y: 22 },
    visible: {
      opacity: 1,
      y: 0,
      transition: { duration: 0.8, ease: [0.22, 1, 0.36, 1] },
    },
  };

  return (
    <section className="relative pt-32 pb-20 sm:pt-40 sm:pb-28 overflow-hidden">
      <div className="max-w-5xl mx-auto px-4 sm:px-6 lg:px-8 text-center relative z-10">
        <motion.div
          variants={containerVariants}
          initial="hidden"
          animate="visible"
          className="flex flex-col items-center space-y-6 sm:space-y-8"
        >
          {/* Top Pill Badge */}
          <motion.div variants={itemVariants}>
            <div className="inline-flex items-center gap-2 px-4 py-2 rounded-full glass-panel-subtle border border-pink-200/80 shadow-sm text-xs sm:text-sm font-medium text-pink-800">
              <Sparkles className="w-4 h-4 text-pink-500 animate-pulse" />
              <span>A Public Birthday Experience Platform</span>
              <span className="w-1 h-1 rounded-full bg-pink-400" />
              <span className="font-semibold text-pink-900">Created by Sudip Saha</span>
            </div>
          </motion.div>

          {/* Main Headline */}
          <motion.div variants={itemVariants} className="space-y-3 sm:space-y-5 max-w-4xl">
            <h1 className="text-4xl sm:text-6xl md:text-7xl font-serif text-gray-900 font-light tracking-tight leading-[1.12]">
              Every person deserves their own{" "}
              <span className="italic font-normal text-transparent bg-clip-text bg-gradient-to-r from-pink-600 via-rose-500 to-purple-600">
                little universe.
              </span>
            </h1>

            <p className="max-w-2xl mx-auto text-base sm:text-lg md:text-xl text-gray-600/90 font-light leading-relaxed">
              Craft a personalized, romantic birthday website for someone you love.
              Featuring live countdowns, intimate love letters, photo memories, and secret surprises — with zero account required.
            </p>
          </motion.div>

          {/* Action CTAs */}
          <motion.div
            variants={itemVariants}
            className="flex flex-col sm:flex-row items-center gap-3 sm:gap-4 w-full sm:w-auto pt-2"
          >
            <button
              type="button"
              onClick={() => navigate("/create")}
              className="w-full sm:w-auto inline-flex items-center justify-center gap-3 px-8 sm:px-10 py-4 rounded-full text-base sm:text-lg font-medium text-white shadow-xl shadow-pink-500/25 bg-gradient-to-r from-pink-500 via-rose-500 to-purple-500 hover:from-pink-600 hover:via-rose-600 hover:to-purple-600 transition-all duration-300 transform hover:-translate-y-0.5 cursor-pointer group"
            >
              <Heart className="w-5 h-5 fill-white text-white group-hover:scale-110 transition-transform" />
              <span className="font-semibold tracking-wide">Create Your Birthday Surprise</span>
              <ArrowRight className="w-5 h-5 group-hover:translate-x-1 transition-transform" />
            </button>

            <a
              href="#preview"
              className="w-full sm:w-auto inline-flex items-center justify-center gap-2 px-7 py-4 rounded-full text-sm sm:text-base font-medium text-gray-700 glass-panel-subtle hover:bg-white/90 border border-pink-200/60 shadow-sm transition-all"
            >
              <span>See Live Preview</span>
              <Star className="w-4 h-4 text-amber-500" />
            </a>
          </motion.div>

          {/* Trust & Platform Guarantee Badges */}
          <motion.div
            variants={itemVariants}
            className="pt-8 sm:pt-12 grid grid-cols-2 sm:grid-cols-4 gap-3 sm:gap-6 w-full max-w-3xl"
          >
            {platformConfig.stats.map((stat, i) => (
              <div
                key={i}
                className="glass-panel-subtle rounded-2xl p-3.5 sm:p-4 text-center border border-pink-100/80"
              >
                <p className="text-xl sm:text-2xl font-bold font-sans text-pink-700">
                  {stat.value}
                </p>
                <p className="text-xs text-gray-500 font-medium mt-0.5">
                  {stat.label}
                </p>
              </div>
            ))}
          </motion.div>
        </motion.div>
      </div>
    </section>
  );
}
