import { useState, useEffect, useRef } from "react";
import { motion, AnimatePresence, useReducedMotion } from "framer-motion";
import { Heart, Music, Sparkles, Volume2, X } from "lucide-react";

const BURST_PARTICLES = [
  { id: 1, x: -78, y: -62, scale: 0.9, rotate: -22, delay: 0.02, kind: "heart" },
  { id: 2, x: 82, y: -58, scale: 1.0, rotate: 24, delay: 0.04, kind: "heart" },
  { id: 3, x: -98, y: 12, scale: 0.72, rotate: -35, delay: 0.06, kind: "sparkle" },
  { id: 4, x: 96, y: 18, scale: 0.78, rotate: 30, delay: 0.05, kind: "sparkle" },
  { id: 5, x: -52, y: -92, scale: 0.7, rotate: -14, delay: 0.08, kind: "sparkle" },
  { id: 6, x: 54, y: -90, scale: 0.68, rotate: 16, delay: 0.07, kind: "heart" },
  { id: 7, x: -68, y: 68, scale: 0.85, rotate: -18, delay: 0.06, kind: "heart" },
  { id: 8, x: 70, y: 66, scale: 0.8, rotate: 18, delay: 0.09, kind: "heart" },
  { id: 9, x: 0, y: -102, scale: 0.82, rotate: 0, delay: 0.03, kind: "sparkle" },
  { id: 10, x: 0, y: 92, scale: 0.66, rotate: 8, delay: 0.1, kind: "sparkle" },
  { id: 11, x: -112, y: -28, scale: 0.6, rotate: -28, delay: 0.09, kind: "heart" },
  { id: 12, x: 114, y: -24, scale: 0.62, rotate: 26, delay: 0.08, kind: "heart" },
];

const THEME_ACCENTS = {
  "celestial-blush": {
    heartFill: "#f43f5e",
    heartHighlight: "#fda4af",
    heartGlow: "rgba(244, 63, 94, 0.45)",
    cupidFill: "#ec4899",
    cupidWing: "#fce7f3",
    bowColor: "#d97706",
    arrowColor: "#f59e0b",
    ringColor: "rgba(244, 63, 94, 0.35)",
    skipClass: "bg-white/75 text-[#6b3b4c] border-pink-200/80 hover:bg-white",
    subtextClass: "text-[#7a4e60]",
    titleClass: "text-[#4a2835]",
    badgeClass: "bg-white/75 border-pink-200/80 text-pink-700",
    isDark: false,
  },
  "lavender-dream": {
    heartFill: "#a855f7",
    heartHighlight: "#e9d5ff",
    heartGlow: "rgba(168, 85, 247, 0.45)",
    cupidFill: "#8b5cf6",
    cupidWing: "#f3e8ff",
    bowColor: "#d97706",
    arrowColor: "#f59e0b",
    ringColor: "rgba(168, 85, 247, 0.35)",
    skipClass: "bg-white/75 text-[#4c3870] border-purple-200/80 hover:bg-white",
    subtextClass: "text-[#655582]",
    titleClass: "text-[#34284d]",
    badgeClass: "bg-white/75 border-purple-200/80 text-purple-700",
    isDark: false,
  },
  "rose-quartz": {
    heartFill: "#e11d48",
    heartHighlight: "#fecdd3",
    heartGlow: "rgba(225, 29, 72, 0.48)",
    cupidFill: "#f43f5e",
    cupidWing: "#ffe4e6",
    bowColor: "#d97706",
    arrowColor: "#fbbf24",
    ringColor: "rgba(225, 29, 72, 0.36)",
    skipClass: "bg-white/75 text-[#6e2d41] border-rose-200/80 hover:bg-white",
    subtextClass: "text-[#87455b]",
    titleClass: "text-[#4c1e2d]",
    badgeClass: "bg-white/75 border-rose-200/80 text-rose-700",
    isDark: false,
  },
  "midnight-starlight": {
    heartFill: "#fb7185",
    heartHighlight: "#fde68a",
    heartGlow: "rgba(251, 113, 133, 0.55)",
    cupidFill: "#f472b6",
    cupidWing: "#ede9fe",
    bowColor: "#fbbf24",
    arrowColor: "#fde68a",
    ringColor: "rgba(251, 191, 36, 0.42)",
    skipClass: "bg-white/10 text-purple-100 border-purple-400/30 hover:bg-white/20",
    subtextClass: "text-[#c2b9d6]",
    titleClass: "text-[#f8f5ff]",
    badgeClass: "bg-purple-900/60 border-purple-400/40 text-purple-100",
    isDark: true,
  },
};

export default function CupidEntranceOverlay({
  recipientName,
  senderName,
  themeId = "celestial-blush",
  themeConfig,
  soundtrackTitle = "",
  onEnter,
  onComplete,
}) {
  const prefersReducedMotion = useReducedMotion();
  const [phase, setPhase] = useState("aiming"); // aiming | firing | struck | exiting
  const timersRef = useRef([]);
  const hasTriggeredRef = useRef(false);

  const palette = THEME_ACCENTS[themeId] || THEME_ACCENTS["celestial-blush"];

  const clearTimers = () => {
    timersRef.current.forEach((id) => clearTimeout(id));
    timersRef.current = [];
  };

  useEffect(() => {
    return () => clearTimers();
  }, []);

  const finishEntrance = () => {
    clearTimers();
    if (onComplete) onComplete();
  };

  const triggerCupidShot = () => {
    if (hasTriggeredRef.current) return;
    hasTriggeredRef.current = true;

    // Call onEnter synchronously inside the click/key gesture so browsers (Safari/iOS/Chrome)
    // reliably unlock and start background music playback immediately.
    if (onEnter) onEnter();

    if (prefersReducedMotion) {
      setPhase("exiting");
      timersRef.current.push(setTimeout(finishEntrance, 260));
      return;
    }

    setPhase("firing");
    timersRef.current.push(
      setTimeout(() => {
        setPhase("struck");
      }, 500)
    );
    timersRef.current.push(
      setTimeout(() => {
        setPhase("exiting");
      }, 1480)
    );
    timersRef.current.push(
      setTimeout(() => {
        finishEntrance();
      }, 1980)
    );
  };

  const handleSkip = (e) => {
    e.stopPropagation();
    if (hasTriggeredRef.current) return;
    hasTriggeredRef.current = true;
    if (onEnter) onEnter();
    setPhase("exiting");
    timersRef.current.push(setTimeout(finishEntrance, 220));
  };

  useEffect(() => {
    const handleKeyDown = (e) => {
      if (e.key === "Escape") {
        e.preventDefault();
        if (!hasTriggeredRef.current) {
          hasTriggeredRef.current = true;
          if (onEnter) onEnter();
          setPhase("exiting");
          timersRef.current.push(setTimeout(finishEntrance, 220));
        }
      }
    };
    window.addEventListener("keydown", handleKeyDown);
    return () => window.removeEventListener("keydown", handleKeyDown);
  });

  const isArrowLaunched = phase === "firing" || phase === "struck" || phase === "exiting";
  const isStruck = phase === "struck" || phase === "exiting";

  return (
    <AnimatePresence>
      <motion.div
        key="cupid-entrance-overlay"
        role="dialog"
        aria-modal="true"
        aria-label={`Enter ${recipientName || "this"}'s birthday universe`}
        initial={{ opacity: 1 }}
        animate={{
          opacity: phase === "exiting" ? 0 : 1,
          scale: phase === "exiting" ? 1.04 : 1,
        }}
        transition={{ duration: prefersReducedMotion ? 0.25 : 0.5, ease: "easeInOut" }}
        className={`fixed inset-0 z-50 flex flex-col items-center justify-center px-5 py-8 bg-gradient-to-b ${
          themeConfig?.bgGradient || "from-[#fff9fa] via-[#fcf1f5] to-[#f6eefc]"
        } overflow-hidden select-none`}
      >
        {/* Soft Ambient Radial Glow */}
        <div
          aria-hidden="true"
          className="pointer-events-none absolute inset-0"
          style={{
            background: `radial-gradient(circle at 50% 44%, ${palette.heartGlow} 0%, transparent 56%)`,
            opacity: isStruck ? 0.55 : 0.28,
            transition: "opacity 0.5s ease",
          }}
        />

        {/* Subtle Twinkling Stars Background */}
        <div aria-hidden="true" className="pointer-events-none absolute inset-0 overflow-hidden">
          {[
            { top: "12%", left: "14%", size: 14, delay: 0 },
            { top: "18%", left: "82%", size: 18, delay: 0.6 },
            { top: "74%", left: "16%", size: 12, delay: 1.1 },
            { top: "78%", left: "84%", size: 16, delay: 0.3 },
            { top: "30%", left: "24%", size: 10, delay: 0.9 },
            { top: "62%", left: "72%", size: 12, delay: 1.4 },
          ].map((star, idx) => (
            <motion.span
              key={idx}
              className="absolute"
              style={{ top: star.top, left: star.left, color: palette.arrowColor }}
              animate={prefersReducedMotion ? undefined : { opacity: [0.25, 0.85, 0.25], scale: [0.85, 1.15, 0.85] }}
              transition={{ duration: 2.8, repeat: Infinity, delay: star.delay, ease: "easeInOut" }}
            >
              <Sparkles style={{ width: star.size, height: star.size }} />
            </motion.span>
          ))}
        </div>

        {/* Discreet Skip Button */}
        <button
          type="button"
          onClick={handleSkip}
          className={`absolute top-5 right-5 z-20 inline-flex items-center gap-1 px-3.5 py-1.5 rounded-full border text-xs font-medium backdrop-blur-md transition-all cursor-pointer focus:outline-none focus:ring-2 focus:ring-pink-400 ${palette.skipClass}`}
        >
          <span>Skip</span>
          <X className="w-3.5 h-3.5" />
        </button>

        {/* Main Animated Content */}
        <div className="relative z-10 w-full max-w-2xl flex flex-col items-center text-center">
          {/* Top Celestial Pill */}
          <motion.div
            initial={{ opacity: 0, y: -10 }}
            animate={{ opacity: 1, y: 0 }}
            transition={{ duration: 0.5 }}
            className={`inline-flex items-center gap-2 px-4 py-1.5 rounded-full border backdrop-blur-md text-xs font-medium shadow-sm mb-4 sm:mb-6 ${palette.badgeClass}`}
          >
            <Sparkles className="w-3.5 h-3.5" />
            <span>A Special Surprise Is Waiting</span>
          </motion.div>

          {/* Cupid & Heart Animated Stage */}
          <div className="relative w-full max-w-[580px] aspect-[16/8] sm:aspect-[16/7] flex items-center justify-center">
            <svg
              viewBox="0 0 640 280"
              className="w-full h-full overflow-visible"
              aria-hidden="true"
            >
              <defs>
                <radialGradient id="cupidHeartGlow" cx="50%" cy="50%" r="50%">
                  <stop offset="0%" stopColor={palette.heartFill} stopOpacity="0.55" />
                  <stop offset="65%" stopColor={palette.heartHighlight} stopOpacity="0.18" />
                  <stop offset="100%" stopColor={palette.heartFill} stopOpacity="0" />
                </radialGradient>
                <linearGradient id="cupidHeartGrad" x1="0%" y1="0%" x2="100%" y2="100%">
                  <stop offset="0%" stopColor={palette.heartHighlight} />
                  <stop offset="45%" stopColor={palette.heartFill} />
                  <stop offset="100%" stopColor={palette.heartFill} />
                </linearGradient>
                <linearGradient id="goldenArrowGrad" x1="0%" y1="0%" x2="100%" y2="0%">
                  <stop offset="0%" stopColor="#f59e0b" />
                  <stop offset="55%" stopColor="#fde68a" />
                  <stop offset="100%" stopColor="#f59e0b" />
                </linearGradient>
              </defs>

              {/* Soft Dashed Trajectory Arc (fades gently when aiming) */}
              <motion.path
                d="M 192 138 Q 332 98 468 140"
                fill="none"
                stroke={palette.arrowColor}
                strokeWidth="2"
                strokeDasharray="6 8"
                strokeLinecap="round"
                initial={{ opacity: 0.25 }}
                animate={{ opacity: phase === "aiming" ? 0.38 : 0 }}
                transition={{ duration: 0.25 }}
              />

              {/* Cupid (Left Side) */}
              <motion.g
                initial={{ x: 0, y: 0 }}
                animate={
                  prefersReducedMotion
                    ? { x: 0, y: 0 }
                    : phase === "firing"
                    ? { x: -10, y: -4 }
                    : { y: [0, -7, 0] }
                }
                transition={
                  phase === "firing"
                    ? { duration: 0.25, ease: "easeOut" }
                    : { duration: 3.0, repeat: Infinity, ease: "easeInOut" }
                }
              >
                {/* Back Wing */}
                <motion.path
                  d="M 105 112 C 62 72, 34 94, 58 134 C 72 154, 96 146, 114 134 Z"
                  fill={palette.cupidWing}
                  stroke={palette.arrowColor}
                  strokeWidth="1.4"
                  opacity="0.9"
                  animate={prefersReducedMotion ? undefined : { rotate: [0, -10, 0] }}
                  transition={{ duration: 1.5, repeat: Infinity, ease: "easeInOut" }}
                  style={{ transformOrigin: "108px 132px" }}
                />

                {/* Golden Halo */}
                <ellipse
                  cx="126"
                  cy="76"
                  rx="18"
                  ry="5"
                  fill="none"
                  stroke={palette.arrowColor}
                  strokeWidth="2.4"
                  opacity="0.9"
                />

                {/* Cupid Body / Flowing Ribbon */}
                <path
                  d="M 100 182 C 80 188, 66 206, 80 212 C 94 218, 108 198, 118 186"
                  fill="none"
                  stroke={palette.cupidFill}
                  strokeWidth="5"
                  strokeLinecap="round"
                  opacity="0.7"
                />
                {/* Head */}
                <circle cx="126" cy="99" r="19" fill={palette.cupidFill} />
                {/* Cute Cheek Highlight */}
                <circle cx="134" cy="103" r="4" fill={palette.heartHighlight} opacity="0.65" />
                {/* Eye (smiling gently toward the heart) */}
                <path
                  d="M 134 95 Q 137 92 140 95"
                  fill="none"
                  stroke={palette.isDark ? "#1e1538" : "#fff"}
                  strokeWidth="2"
                  strokeLinecap="round"
                />
                {/* Torso */}
                <path
                  d="M 110 120 C 102 142, 102 164, 112 182 C 122 192, 138 186, 144 172 C 148 156, 144 134, 138 120 Z"
                  fill={palette.cupidFill}
                />
                {/* Legs drifting gracefully */}
                <path
                  d="M 114 180 C 108 198, 96 206, 88 214"
                  fill="none"
                  stroke={palette.cupidFill}
                  strokeWidth="10"
                  strokeLinecap="round"
                />
                <path
                  d="M 130 180 C 124 196, 116 208, 112 218"
                  fill="none"
                  stroke={palette.cupidFill}
                  strokeWidth="9.5"
                  strokeLinecap="round"
                />

                {/* Front Wing */}
                <motion.path
                  d="M 114 122 C 74 90, 50 118, 72 150 C 86 168, 108 158, 120 142 Z"
                  fill="#ffffff"
                  stroke={palette.arrowColor}
                  strokeWidth="1.4"
                  opacity="0.92"
                  animate={prefersReducedMotion ? undefined : { rotate: [0, 12, 0] }}
                  transition={{ duration: 1.5, repeat: Infinity, ease: "easeInOut" }}
                  style={{ transformOrigin: "116px 138px" }}
                />

                {/* Extended Arm holding Bow */}
                <path
                  d="M 136 130 L 178 134"
                  fill="none"
                  stroke={palette.cupidFill}
                  strokeWidth="9"
                  strokeLinecap="round"
                />

                {/* Golden Curved Bow */}
                <path
                  d="M 168 82 C 204 112, 204 162, 168 192"
                  fill="none"
                  stroke={palette.bowColor}
                  strokeWidth="5"
                  strokeLinecap="round"
                />
                <path
                  d="M 171 86 C 201 114, 201 160, 171 188"
                  fill="none"
                  stroke="#fde68a"
                  strokeWidth="1.6"
                  strokeLinecap="round"
                />

                {/* Bowstring (pulled taut when aiming, snaps straight on fire) */}
                <motion.path
                  fill="none"
                  stroke="#fef3c7"
                  strokeWidth="2"
                  animate={{
                    d:
                      phase === "aiming"
                        ? "M 168 84 L 144 137 L 168 190"
                        : "M 168 84 L 168 137 L 168 190",
                  }}
                  transition={{ duration: 0.14, ease: "easeOut" }}
                />
              </motion.g>

              {/* Expanding Impact Shockwave Rings */}
              {isStruck && (
                <>
                  <motion.circle
                    cx="476"
                    cy="140"
                    r="24"
                    fill="none"
                    stroke={palette.ringColor}
                    strokeWidth="4"
                    initial={{ r: 22, opacity: 0.9 }}
                    animate={{ r: 122, opacity: 0 }}
                    transition={{ duration: 0.85, ease: "easeOut" }}
                  />
                  <motion.circle
                    cx="476"
                    cy="140"
                    r="20"
                    fill="none"
                    stroke={palette.arrowColor}
                    strokeWidth="2.5"
                    initial={{ r: 18, opacity: 0.9 }}
                    animate={{ r: 92, opacity: 0 }}
                    transition={{ duration: 0.72, delay: 0.08, ease: "easeOut" }}
                  />
                </>
              )}

              {/* Target Heart Aura */}
              <motion.circle
                cx="476"
                cy="140"
                r="86"
                fill="url(#cupidHeartGlow)"
                animate={
                  prefersReducedMotion
                    ? undefined
                    : isStruck
                    ? { scale: [1, 1.38, 1.15], opacity: [0.6, 1, 0.75] }
                    : { scale: [1, 1.12, 1], opacity: [0.55, 0.85, 0.55] }
                }
                transition={{
                  duration: isStruck ? 0.6 : 2.1,
                  repeat: isStruck ? 0 : Infinity,
                  ease: "easeInOut",
                }}
                style={{ transformOrigin: "476px 140px" }}
              />

              {/* Heart Burst Mini-Hearts & Sparkles on Impact */}
              {isStruck &&
                BURST_PARTICLES.map((p) => (
                  <motion.g
                    key={p.id}
                    initial={{ x: 476, y: 140, scale: 0, opacity: 1, rotate: 0 }}
                    animate={{
                      x: 476 + p.x,
                      y: 140 + p.y,
                      scale: [0, p.scale, 0],
                      opacity: [1, 1, 0],
                      rotate: p.rotate,
                    }}
                    transition={{ duration: 0.85, delay: p.delay, ease: "easeOut" }}
                  >
                    {p.kind === "heart" ? (
                      <path
                        d="M 0 6 C -8 0, -10 -7, -4 -10 C -1 -11, 0 -8, 0 -7 C 0 -8, 1 -11, 4 -10 C 10 -7, 8 0, 0 6 Z"
                        fill={palette.heartFill}
                      />
                    ) : (
                      <path
                        d="M 0 -9 L 2.2 -2.2 L 9 0 L 2.2 2.2 L 0 9 L -2.2 2.2 L -9 0 L -2.2 -2.2 Z"
                        fill={palette.arrowColor}
                      />
                    )}
                  </motion.g>
                ))}

              {/* Target Heart (Right Side) */}
              <motion.g
                style={{ transformOrigin: "476px 140px" }}
                animate={
                  prefersReducedMotion
                    ? { scale: 1 }
                    : isStruck
                    ? { scale: [1, 1.24, 0.96, 1.09, 1.03] }
                    : { scale: [1, 1.07, 1, 1.04, 1] }
                }
                transition={{
                  duration: isStruck ? 0.65 : 1.7,
                  repeat: isStruck ? 0 : Infinity,
                  ease: "easeInOut",
                }}
              >
                <path
                  d="M 476 206 C 476 206, 408 164, 408 118 C 408 92, 428 74, 451 74 C 466 74, 473 83, 476 91 C 479 83, 486 74, 501 74 C 524 74, 544 92, 544 118 C 544 164, 476 206, 476 206 Z"
                  fill="url(#cupidHeartGrad)"
                  stroke="#fff"
                  strokeWidth="2.5"
                  opacity="0.96"
                />
                {/* Glossy highlight curve */}
                <path
                  d="M 426 116 C 426 100, 436 90, 450 90"
                  fill="none"
                  stroke="#ffffff"
                  strokeWidth="5"
                  strokeLinecap="round"
                  opacity="0.45"
                />
              </motion.g>

              {/* Golden Cupid Arrow (flies from bowstring directly into heart center) */}
              <motion.g
                initial={{ x: 0, y: 0, rotate: -3 }}
                animate={
                  isArrowLaunched
                    ? {
                        x: phase === "firing" ? [0, 150, 294] : 294,
                        y: phase === "firing" ? [0, -24, 2] : 2,
                        rotate: phase === "firing" ? [-6, -2, 4] : [4, 1, 4],
                      }
                    : prefersReducedMotion
                    ? { x: 0, y: 0, rotate: -3 }
                    : { x: [0, -5, 0], y: [0, -7, 0], rotate: -3 }
                }
                transition={
                  phase === "firing"
                    ? { duration: 0.48, ease: [0.22, 1, 0.36, 1] }
                    : isStruck
                    ? { duration: 0.45, ease: "easeOut" }
                    : { duration: 3.0, repeat: Infinity, ease: "easeInOut" }
                }
                style={{ transformOrigin: "184px 137px" }}
              >
                {/* Arrow Shaft */}
                <line
                  x1="138"
                  y1="137"
                  x2="226"
                  y2="137"
                  stroke="url(#goldenArrowGrad)"
                  strokeWidth="5"
                  strokeLinecap="round"
                />
                {/* Feathered Fletching */}
                <path
                  d="M 140 137 L 128 125 L 146 128 L 154 137 L 146 146 L 128 149 Z"
                  fill={palette.heartHighlight}
                  stroke={palette.heartFill}
                  strokeWidth="1.2"
                />
                {/* Heart-Shaped Arrowhead */}
                <path
                  d="M 244 137 L 222 125 L 227 137 L 222 149 Z"
                  fill="#fbbf24"
                  stroke="#d97706"
                  strokeWidth="1.2"
                />
                {/* Glowing Trail when flying */}
                {phase === "firing" && (
                  <motion.line
                    x1="60"
                    y1="137"
                    x2="132"
                    y2="137"
                    stroke={palette.arrowColor}
                    strokeWidth="4"
                    strokeLinecap="round"
                    initial={{ opacity: 0.85 }}
                    animate={{ opacity: 0 }}
                    transition={{ duration: 0.45 }}
                  />
                )}
              </motion.g>
            </svg>
          </div>

          {/* Copy & Interactive Enter Button */}
          <motion.div
            initial={{ opacity: 0, y: 12 }}
            animate={{ opacity: 1, y: 0 }}
            transition={{ duration: 0.5, delay: 0.1 }}
            className="space-y-4 mt-2 sm:mt-4"
          >
            <div className="space-y-1.5">
              <h2 className={`text-2xl sm:text-4xl font-serif font-light tracking-tight ${palette.titleClass}`}>
                {isStruck ? (
                  <span>Welcome to your universe, </span>
                ) : (
                  <span>Happy Birthday, </span>
                )}
                <span
                  className={`italic font-normal text-transparent bg-clip-text bg-gradient-to-r ${
                    themeConfig?.accentGradient || "from-pink-600 via-rose-500 to-purple-600"
                  }`}
                >
                  {recipientName || "Starlight"}
                </span>
              </h2>
              <p className={`text-xs sm:text-sm font-light ${palette.subtextClass}`}>
                {isStruck
                  ? senderName
                    ? `Crafted with love by ${senderName} ✨`
                    : "Your little universe is opening… ✨"
                  : senderName
                  ? `From ${senderName}, with a song and a secret letter waiting inside`
                  : "Tap below to release Cupid's arrow and start the music"}
              </p>
            </div>

            {phase === "aiming" ? (
              <div className="pt-2 flex flex-col items-center gap-2.5">
                <motion.button
                  type="button"
                  onClick={triggerCupidShot}
                  whileHover={{ scale: 1.05, y: -2 }}
                  whileTap={{ scale: 0.97 }}
                  autoFocus
                  className={`inline-flex items-center gap-2.5 px-8 py-3.5 sm:px-10 sm:py-4 rounded-full text-sm sm:text-base font-semibold shadow-xl transition-all cursor-pointer focus:outline-none focus:ring-2 focus:ring-offset-2 focus:ring-pink-400 ${
                    themeConfig?.primaryButton ||
                    "bg-gradient-to-r from-pink-500 via-rose-500 to-purple-500 text-white"
                  }`}
                >
                  <Heart className="w-4 h-4 fill-white" />
                  <span>Enter Universe</span>
                  <Volume2 className="w-4 h-4 opacity-90" />
                </motion.button>

                <p className={`inline-flex items-center gap-1.5 text-[11px] font-medium ${palette.subtextClass}`}>
                  <Music className="w-3 h-3" />
                  <span>
                    {soundtrackTitle
                      ? `Plays “${soundtrackTitle}” — pause anytime`
                      : "Starts romantic background melody — pause anytime"}
                  </span>
                </p>
              </div>
            ) : (
              <motion.div
                initial={{ opacity: 0 }}
                animate={{ opacity: 1 }}
                className={`pt-3 inline-flex items-center gap-2 text-xs font-medium ${palette.subtextClass}`}
              >
                <Sparkles className="w-3.5 h-3.5 animate-pulse" />
                <span>{isStruck ? "Opening memories & music…" : "Sending Cupid's arrow…"}</span>
              </motion.div>
            )}
          </motion.div>
        </div>
      </motion.div>
    </AnimatePresence>
  );
}
