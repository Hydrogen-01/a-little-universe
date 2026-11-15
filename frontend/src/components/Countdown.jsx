import { useState, useEffect } from "react";
import { motion, AnimatePresence } from "framer-motion";

/**
 * Calculates remaining time until target date string
 */
function calculateTimeRemaining(targetIsoString) {
  const targetTime = new Date(targetIsoString).getTime();
  const now = Date.now();
  const total = targetTime - now;

  if (isNaN(total) || total <= 0) {
    return {
      total: 0,
      days: 0,
      hours: 0,
      minutes: 0,
      seconds: 0,
      isExpired: true,
    };
  }

  const seconds = Math.floor((total / 1000) % 60);
  const minutes = Math.floor((total / 1000 / 60) % 60);
  const hours = Math.floor((total / (1000 * 60 * 60)) % 24);
  const days = Math.floor(total / (1000 * 60 * 60 * 24));

  return {
    total,
    days,
    hours,
    minutes,
    seconds,
    isExpired: false,
  };
}

export default function Countdown({ targetDate, recipientName }) {
  const [timeLeft, setTimeLeft] = useState(() => calculateTimeRemaining(targetDate));

  useEffect(() => {
    // Initial immediate calculation
    setTimeLeft(calculateTimeRemaining(targetDate));

    const interval = setInterval(() => {
      setTimeLeft(calculateTimeRemaining(targetDate));
    }, 1000);

    return () => clearInterval(interval);
  }, [targetDate]);

  const timeUnits = [
    { label: "DAYS", value: timeLeft.days },
    { label: "HOURS", value: timeLeft.hours },
    { label: "MINUTES", value: timeLeft.minutes },
    { label: "SECONDS", value: timeLeft.seconds },
  ];

  return (
    <div className="w-full max-w-2xl mx-auto my-6 px-4">
      {timeLeft.isExpired ? (
        <motion.div
          initial={{ opacity: 0, scale: 0.9 }}
          animate={{ opacity: 1, scale: 1 }}
          transition={{ duration: 0.8, ease: "easeOut" }}
          className="glass-panel rounded-3xl p-6 sm:p-8 text-center border border-pink-200 shadow-xl"
        >
          <span className="text-3xl sm:text-4xl mb-2 inline-block animate-bounce">🎂</span>
          <h3 className="text-2xl sm:text-3xl font-serif text-pink-700 font-semibold tracking-wide">
            Today is Your Special Day!
          </h3>
          <p className="text-pink-600/80 text-sm sm:text-base mt-2 font-light">
            Happy Birthday, {recipientName}! May this year bring endless magic, warmth, and love. ✨
          </p>
        </motion.div>
      ) : (
        <div className="flex flex-col items-center">
          <p className="text-xs uppercase tracking-[0.25em] text-pink-700/70 font-semibold mb-4 text-center">
            Countdown to Your Special Day
          </p>

          <div className="grid grid-cols-4 gap-2.5 sm:gap-4 md:gap-6 w-full">
            {timeUnits.map((unit) => (
              <motion.div
                key={unit.label}
                whileHover={{ y: -4, transition: { duration: 0.2 } }}
                className="glass-countdown-card rounded-2xl sm:rounded-3xl p-3 sm:p-5 flex flex-col items-center justify-center relative overflow-hidden group transition-shadow duration-300 hover:shadow-[0_12px_28px_rgba(224,122,153,0.22)]"
              >
                {/* Subtle top light highlight */}
                <div className="absolute inset-x-0 top-0 h-[2px] bg-gradient-to-r from-transparent via-pink-300 to-transparent opacity-60" />

                <div className="relative h-10 sm:h-14 flex items-center justify-center overflow-hidden">
                  <AnimatePresence mode="popLayout">
                    <motion.span
                      key={unit.value}
                      initial={{ y: 12, opacity: 0 }}
                      animate={{ y: 0, opacity: 1 }}
                      exit={{ y: -12, opacity: 0 }}
                      transition={{ duration: 0.35, ease: "easeOut" }}
                      className="text-2xl sm:text-4xl md:text-5xl font-sans font-bold text-gray-800 tracking-tight tabular-nums"
                    >
                      {String(unit.value).padStart(2, "0")}
                    </motion.span>
                  </AnimatePresence>
                </div>

                <span className="mt-1 text-[10px] sm:text-xs font-semibold tracking-[0.18em] text-pink-600/80 uppercase">
                  {unit.label}
                </span>
              </motion.div>
            ))}
          </div>
        </div>
      )}
    </div>
  );
}
