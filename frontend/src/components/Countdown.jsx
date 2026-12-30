import { useState, useEffect } from "react";
import { motion, AnimatePresence, useReducedMotion } from "framer-motion";
import { Globe, Sparkles, Cake } from "lucide-react";
import {
  calculateBirthdayCountdown,
  formatCalendarDate,
} from "../utils/countdownEngine";
import BirthdayConfetti from "./BirthdayConfetti";
import CountdownMessageForwarder from "./CountdownMessageForwarder";

const THEME_STYLES = {
  "celestial-blush": {
    cardBg:
      "bg-white/80 border-pink-200/80 shadow-[0_10px_28px_rgba(224,122,153,0.18)]",
    cardHoverShadow: "hover:shadow-[0_16px_36px_rgba(224,122,153,0.28)]",
    topHighlight:
      "bg-gradient-to-r from-transparent via-pink-300 to-transparent opacity-60",
    digitColor: "text-pink-950",
    labelColor: "text-pink-700/80",
    pillBg: "bg-pink-100/80 text-pink-800 border-pink-200",
    celebrationCard:
      "bg-white/90 border-pink-200/90 shadow-[0_20px_50px_rgba(224,122,153,0.25)]",
    celebrationTitle: "text-pink-700",
    celebrationMessage: "text-pink-800/80",
    headerSubtitle: "text-pink-700/70",
    anticipatoryMsg: "text-pink-800/75",
    fallbackCard: "bg-white/70 border-pink-100 text-pink-800/60",
  },
  "lavender-dream": {
    cardBg:
      "bg-white/80 border-purple-200/80 shadow-[0_10px_28px_rgba(139,92,246,0.16)]",
    cardHoverShadow: "hover:shadow-[0_16px_36px_rgba(139,92,246,0.25)]",
    topHighlight:
      "bg-gradient-to-r from-transparent via-purple-300 to-transparent opacity-60",
    digitColor: "text-purple-950",
    labelColor: "text-purple-700/80",
    pillBg: "bg-purple-100/80 text-purple-800 border-purple-200",
    celebrationCard:
      "bg-white/90 border-purple-200/90 shadow-[0_20px_50px_rgba(139,92,246,0.22)]",
    celebrationTitle: "text-purple-800",
    celebrationMessage: "text-purple-900/80",
    headerSubtitle: "text-purple-700/70",
    anticipatoryMsg: "text-purple-800/75",
    fallbackCard: "bg-white/70 border-purple-100 text-purple-800/60",
  },
  "rose-quartz": {
    cardBg:
      "bg-white/80 border-rose-200/80 shadow-[0_10px_28px_rgba(244,63,94,0.16)]",
    cardHoverShadow: "hover:shadow-[0_16px_36px_rgba(244,63,94,0.25)]",
    topHighlight:
      "bg-gradient-to-r from-transparent via-rose-300 to-transparent opacity-60",
    digitColor: "text-rose-950",
    labelColor: "text-rose-700/80",
    pillBg: "bg-rose-100/80 text-rose-800 border-rose-200",
    celebrationCard:
      "bg-white/90 border-rose-200/90 shadow-[0_20px_50px_rgba(244,63,94,0.22)]",
    celebrationTitle: "text-rose-800",
    celebrationMessage: "text-rose-900/80",
    headerSubtitle: "text-rose-700/70",
    anticipatoryMsg: "text-rose-800/75",
    fallbackCard: "bg-white/70 border-rose-100 text-rose-800/60",
  },
  "midnight-starlight": {
    cardBg:
      "bg-[#1c142d]/85 border-purple-500/40 shadow-[0_12px_36px_rgba(0,0,0,0.5)] backdrop-blur-md",
    cardHoverShadow:
      "hover:shadow-[0_18px_45px_rgba(168,85,247,0.3)] hover:border-purple-400/60",
    topHighlight:
      "bg-gradient-to-r from-transparent via-amber-300/80 to-transparent opacity-80",
    digitColor:
      "text-[#fdf9ff] drop-shadow-[0_2px_12px_rgba(245,158,11,0.35)]",
    labelColor: "text-amber-300 font-semibold",
    pillBg: "bg-purple-900/70 text-purple-200 border-purple-600/50",
    celebrationCard:
      "bg-[#1b132e]/90 border-purple-400/50 shadow-[0_24px_60px_rgba(0,0,0,0.7)] backdrop-blur-md",
    celebrationTitle:
      "text-transparent bg-clip-text bg-gradient-to-r from-amber-200 via-pink-200 to-purple-200",
    celebrationMessage: "text-purple-100/90",
    headerSubtitle: "text-purple-300/80",
    anticipatoryMsg: "text-purple-200/85",
    fallbackCard: "bg-[#1f1733]/70 border-purple-800/40 text-purple-300/70",
  },
};

export default function Countdown({
  targetDate,
  recipientTimezone = "Asia/Kolkata",
  recipientName = "My Love",
  senderName = "",
  themeId = "celestial-blush",
  themeConfig,
  personalMessage,
  shareUrl,
}) {
  const [now, setNow] = useState(() => Date.now());
  const shouldReduceMotion = useReducedMotion();

  const activeThemeId = themeConfig?.id || themeId || "celestial-blush";
  const theme = THEME_STYLES[activeThemeId] || THEME_STYLES["celestial-blush"];

  useEffect(() => {
    const interval = setInterval(() => {
      setNow(Date.now());
    }, 1000);

    const handleVisibilityChange = () => {
      if (document.visibilityState === "visible") {
        setNow(Date.now());
      }
    };

    document.addEventListener("visibilitychange", handleVisibilityChange);

    return () => {
      clearInterval(interval);
      document.removeEventListener("visibilitychange", handleVisibilityChange);
    };
  }, []);

  const countdown = calculateBirthdayCountdown({
    birthdayDate: targetDate,
    recipientTimezone,
    currentInstant: now,
  });

  // Screen-reader announcement text derived directly (does not tick every second to prevent reader spam)
  let screenReaderAnnouncement;
  if (countdown.state === "upcoming") {
    const formattedTarget = formatCalendarDate(countdown.nextBirthdayDate);
    screenReaderAnnouncement = `Upcoming birthday countdown for ${recipientName}. Next celebration date is ${formattedTarget} in ${recipientTimezone} timezone.`;
  } else if (countdown.state === "today") {
    screenReaderAnnouncement = `Today is ${recipientName}'s birthday! The celebration is currently underway in ${recipientTimezone}.`;
  } else {
    screenReaderAnnouncement = `Birthday countdown for ${recipientName} is being prepared.`;
  }

  // State C: Invalid / Missing Birthday Data
  if (countdown.state === "invalid") {
    return (
      <section
        aria-label="Birthday Countdown"
        className="w-full max-w-2xl mx-auto my-6 px-4"
      >
        <div
          className={`glass-panel rounded-3xl p-6 text-center border text-xs sm:text-sm font-medium ${theme.fallbackCard}`}
        >
          Upcoming birthday celebration for {recipientName} is being prepared ✨
        </div>
        <div className="sr-only" aria-live="polite" aria-atomic="true">
          {screenReaderAnnouncement}
        </div>
      </section>
    );
  }

  // State B: Birthday Today
  if (countdown.state === "today") {
    const hoursLeft = countdown.timeRemaining.hours;
    const minutesLeft = countdown.timeRemaining.minutes;

    return (
      <section
        aria-label="Birthday Celebration"
        className="w-full max-w-2xl mx-auto my-6 px-4 relative"
      >
        <BirthdayConfetti themeId={activeThemeId} />

        <div className="sr-only" aria-live="polite" aria-atomic="true">
          {screenReaderAnnouncement}
        </div>

        <motion.div
          key="celebration-today-card"
          initial={{ opacity: 0, scale: 0.94, y: 12 }}
          animate={{ opacity: 1, scale: 1, y: 0 }}
          transition={{ duration: 0.8, ease: "easeOut" }}
          className={`glass-panel rounded-3xl p-6 sm:p-10 text-center border relative overflow-hidden ${theme.celebrationCard}`}
        >
          {/* Subtle top light highlight */}
          <div
            className={`absolute inset-x-0 top-0 h-[2px] ${theme.topHighlight}`}
          />

          <div className="flex items-center justify-center mb-3">
            <span className="p-3 rounded-2xl bg-pink-500/10 inline-flex items-center justify-center text-pink-500">
              <Cake className="w-8 h-8 sm:w-10 sm:h-10 animate-bounce" />
            </span>
          </div>

          <h2
            className={`text-2xl sm:text-4xl font-serif font-bold tracking-tight mb-3 ${theme.celebrationTitle}`}
          >
            Today is Your Special Day!
          </h2>

          <p
            className={`text-sm sm:text-base max-w-lg mx-auto font-light leading-relaxed mb-6 ${theme.celebrationMessage}`}
          >
            {personalMessage
              ? personalMessage
              : `Happy Birthday, ${recipientName}! May this year bring endless magic, warmth, and love. ✨`}
          </p>

          {/* Recipient timezone celebration indicator */}
          <div className="inline-flex items-center gap-2 px-3.5 py-1.5 rounded-full border text-[11px] sm:text-xs font-medium backdrop-blur-sm shadow-sm transition-all">
            <Sparkles className="w-3.5 h-3.5 text-amber-400 animate-spin" />
            <span>
              Celebrating in {recipientTimezone} • {hoursLeft}h {minutesLeft}m remaining of today
            </span>
          </div>

          {/* Zero-Cost 1-Click Message Forwarding Panel (shown automatically when countdown ends) */}
          <CountdownMessageForwarder
            recipientName={recipientName}
            senderName={senderName}
            personalMessage={personalMessage}
            shareUrl={
              shareUrl !== undefined
                ? shareUrl
                : typeof window !== "undefined"
                  ? window.location.href
                  : ""
            }
            themeId={activeThemeId}
          />
        </motion.div>
      </section>
    );
  }

  // State A: Upcoming Birthday
  const { days, hours, minutes, seconds } = countdown.timeRemaining;
  const formattedNextDate = formatCalendarDate(countdown.nextBirthdayDate);

  const timeUnits = [
    { label: "DAYS", value: days },
    { label: "HOURS", value: hours },
    { label: "MINUTES", value: minutes },
    { label: "SECONDS", value: seconds },
  ];

  return (
    <section
      aria-label="Birthday Countdown"
      className="w-full max-w-2xl mx-auto my-6 px-4"
    >
      <div className="sr-only" aria-live="polite" aria-atomic="true">
        {screenReaderAnnouncement}
      </div>

      <div className="flex flex-col items-center">
        {/* Recipient Timezone and Target Date Indicators */}
        <div className="flex flex-wrap items-center justify-center gap-2 mb-3">
          <div
            className={`inline-flex items-center gap-1.5 px-3 py-1 rounded-full border text-[11px] font-medium backdrop-blur-sm ${theme.pillBg}`}
          >
            <Globe className="w-3.5 h-3.5 opacity-75" />
            <span>Follows {recipientTimezone} time</span>
          </div>

          {formattedNextDate && (
            <div
              className={`inline-flex items-center gap-1.5 px-3 py-1 rounded-full border text-[11px] font-medium backdrop-blur-sm ${theme.pillBg}`}
            >
              <Sparkles className="w-3.5 h-3.5 opacity-75" />
              <span>Next celebration: {formattedNextDate}</span>
            </div>
          )}
        </div>

        {/* Anticipatory Message */}
        <p
          className={`text-xs sm:text-sm italic font-serif text-center mb-5 max-w-md ${theme.anticipatoryMsg}`}
        >
          Something beautiful is waiting for you, {recipientName}.
        </p>

        {/* 4 Themed Countdown Cards */}
        <div className="grid grid-cols-4 gap-2.5 sm:gap-4 md:gap-6 w-full max-w-xl">
          {timeUnits.map((unit) => (
            <motion.div
              key={unit.label}
              whileHover={{ y: -4, transition: { duration: 0.2 } }}
              className={`rounded-2xl sm:rounded-3xl p-3 sm:p-5 flex flex-col items-center justify-center relative overflow-hidden group transition-all duration-300 border ${theme.cardBg} ${theme.cardHoverShadow}`}
            >
              {/* Subtle top light highlight */}
              <div
                className={`absolute inset-x-0 top-0 h-[2px] ${theme.topHighlight}`}
              />

              <div className="relative h-10 sm:h-14 w-full flex items-center justify-center overflow-hidden select-none">
                <AnimatePresence initial={false}>
                  <motion.span
                    key={unit.value}
                    initial={
                      shouldReduceMotion
                        ? { opacity: 0 }
                        : { y: "100%", opacity: 0 }
                    }
                    animate={
                      shouldReduceMotion
                        ? { opacity: 1 }
                        : { y: "0%", opacity: 1 }
                    }
                    exit={
                      shouldReduceMotion
                        ? { opacity: 0 }
                        : { y: "-100%", opacity: 0 }
                    }
                    transition={{
                      duration: shouldReduceMotion ? 0.15 : 0.22,
                      ease: "easeOut",
                    }}
                    className={`absolute inset-0 flex items-center justify-center text-2xl sm:text-4xl md:text-5xl font-sans font-bold tracking-tight tabular-nums ${theme.digitColor}`}
                  >
                    {String(unit.value).padStart(2, "0")}
                  </motion.span>
                </AnimatePresence>
              </div>

              <span
                className={`mt-1.5 text-[10px] sm:text-xs tracking-[0.18em] uppercase ${theme.labelColor}`}
              >
                {unit.label}
              </span>
            </motion.div>
          ))}
        </div>
      </div>
    </section>
  );
}
