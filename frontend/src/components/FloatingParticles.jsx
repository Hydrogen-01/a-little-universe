import { useState } from "react";
import { motion, useReducedMotion } from "framer-motion";

const PARTICLE_COLORS = [
  "rgba(224, 122, 153, 0.45)", // Blush Rose
  "rgba(244, 181, 199, 0.55)", // Soft Pink
  "rgba(196, 181, 253, 0.45)", // Lavender
  "rgba(167, 139, 250, 0.35)", // Ethereal Violet
  "rgba(254, 215, 226, 0.6)",  // Pale Cream-Rose
  "rgba(253, 230, 138, 0.4)",  // Warm Gold Starlight
];

const THEME_ORB_PALETTES = {
  "celestial-blush": [
    "radial-gradient(circle, rgba(244, 114, 182, 0.36) 0%, rgba(251, 207, 232, 0.14) 55%, transparent 78%)",
    "radial-gradient(circle, rgba(167, 139, 250, 0.32) 0%, rgba(221, 214, 254, 0.12) 55%, transparent 78%)",
    "radial-gradient(circle, rgba(251, 113, 133, 0.28) 0%, rgba(254, 205, 211, 0.1) 55%, transparent 78%)",
    "radial-gradient(circle, rgba(253, 210, 148, 0.32) 0%, rgba(254, 243, 199, 0.1) 55%, transparent 78%)",
    "radial-gradient(circle, rgba(192, 132, 252, 0.24) 0%, rgba(245, 208, 254, 0.08) 55%, transparent 78%)",
  ],
  "lavender-dream": [
    "radial-gradient(circle, rgba(139, 92, 246, 0.34) 0%, rgba(221, 214, 254, 0.14) 55%, transparent 78%)",
    "radial-gradient(circle, rgba(99, 102, 241, 0.28) 0%, rgba(199, 210, 254, 0.12) 55%, transparent 78%)",
    "radial-gradient(circle, rgba(217, 70, 239, 0.22) 0%, rgba(245, 208, 254, 0.1) 55%, transparent 78%)",
    "radial-gradient(circle, rgba(165, 180, 252, 0.3) 0%, rgba(238, 242, 255, 0.1) 55%, transparent 78%)",
    "radial-gradient(circle, rgba(244, 114, 182, 0.2) 0%, rgba(252, 231, 243, 0.08) 55%, transparent 78%)",
  ],
  "rose-quartz": [
    "radial-gradient(circle, rgba(244, 63, 94, 0.3) 0%, rgba(254, 205, 211, 0.14) 55%, transparent 78%)",
    "radial-gradient(circle, rgba(236, 72, 153, 0.26) 0%, rgba(251, 207, 232, 0.12) 55%, transparent 78%)",
    "radial-gradient(circle, rgba(251, 146, 60, 0.22) 0%, rgba(254, 215, 170, 0.1) 55%, transparent 78%)",
    "radial-gradient(circle, rgba(190, 24, 93, 0.16) 0%, rgba(253, 164, 175, 0.08) 55%, transparent 78%)",
    "radial-gradient(circle, rgba(216, 180, 254, 0.22) 0%, rgba(243, 232, 255, 0.08) 55%, transparent 78%)",
  ],
  "midnight-starlight": [
    "radial-gradient(circle, rgba(139, 92, 246, 0.42) 0%, rgba(88, 28, 135, 0.16) 55%, transparent 78%)",
    "radial-gradient(circle, rgba(236, 72, 153, 0.3) 0%, rgba(131, 24, 67, 0.12) 55%, transparent 78%)",
    "radial-gradient(circle, rgba(245, 158, 11, 0.22) 0%, rgba(120, 53, 15, 0.08) 55%, transparent 78%)",
    "radial-gradient(circle, rgba(59, 130, 246, 0.26) 0%, rgba(30, 58, 138, 0.1) 55%, transparent 78%)",
    "radial-gradient(circle, rgba(192, 132, 252, 0.28) 0%, rgba(76, 29, 149, 0.1) 55%, transparent 78%)",
  ],
};

export default function FloatingParticles({ themeId = "celestial-blush" }) {
  const shouldReduceMotion = useReducedMotion();
  const orbPalette = THEME_ORB_PALETTES[themeId] || THEME_ORB_PALETTES["celestial-blush"];

  const [particles] = useState(() => {
    const isMobile = typeof window !== "undefined" && window.innerWidth < 640;
    const count = isMobile ? 12 : 24;
    return Array.from({ length: count }, (_, i) => {
      const type = i % 3; // 0: star, 1: heart, 2: stardust dot
      return {
        id: i,
        type,
        size: type === 0 ? Math.random() * 12 + 10 : type === 1 ? Math.random() * 14 + 12 : Math.random() * 6 + 3,
        x: Math.random() * 100,
        startY: Math.random() * 100,
        duration: Math.random() * 12 + 16,
        delay: Math.random() * 8,
        driftX: (Math.random() - 0.5) * 50,
        color: PARTICLE_COLORS[i % PARTICLE_COLORS.length],
        rotate: Math.random() * 60 - 30,
      };
    });
  });

  return (
    <div
      aria-hidden="true"
      className="fixed inset-0 pointer-events-none overflow-hidden z-0 select-none"
    >
      {/* Multi-Plane Atmospheric Gradient Blur Depth Mesh */}
      <div
        className="absolute -top-44 -left-40 w-[38rem] sm:w-[46rem] h-[38rem] sm:h-[46rem] rounded-full blur-[90px] sm:blur-[110px] animate-depth-a"
        style={{ background: orbPalette[0] }}
      />
      <div
        className="absolute top-[16%] -right-44 w-[36rem] sm:w-[48rem] h-[36rem] sm:h-[48rem] rounded-full blur-[95px] sm:blur-[120px] animate-depth-b"
        style={{ background: orbPalette[1] }}
      />
      <div
        className="absolute top-[52%] -left-32 w-[32rem] sm:w-[42rem] h-[32rem] sm:h-[42rem] rounded-full blur-[85px] sm:blur-[110px] animate-depth-c"
        style={{ background: orbPalette[2] }}
      />
      <div
        className="absolute -bottom-36 right-[14%] w-[34rem] sm:w-[44rem] h-[34rem] sm:h-[44rem] rounded-full blur-[95px] sm:blur-[120px] animate-depth-a"
        style={{ background: orbPalette[3] }}
      />
      <div
        className="absolute top-[38%] left-[38%] -translate-x-1/2 -translate-y-1/2 w-[26rem] sm:w-[34rem] h-[26rem] sm:h-[34rem] rounded-full blur-[100px] sm:blur-[130px] opacity-70 animate-depth-b"
        style={{ background: orbPalette[4] }}
      />

      {/* Soft Radial Vignette for Foreground/Background Depth Separation */}
      <div
        className="absolute inset-0"
        style={{
          background:
            themeId === "midnight-starlight"
              ? "radial-gradient(ellipse 80% 70% at 50% 35%, transparent 45%, rgba(8, 5, 16, 0.55) 100%)"
              : "radial-gradient(ellipse 85% 75% at 50% 30%, rgba(255, 255, 255, 0.25) 0%, transparent 58%, rgba(176, 50, 86, 0.05) 100%)",
        }}
      />

      {/* Floating Animated Celestial Elements (hidden if user prefers reduced motion) */}
      {!shouldReduceMotion &&
        particles.map((p) => (
          <motion.div
            key={p.id}
            className="absolute"
            style={{
              left: `${p.x}%`,
              bottom: "-30px",
            }}
            initial={{
              opacity: 0,
              y: 0,
              x: 0,
              scale: 0.6,
            }}
            animate={{
              opacity: [0, 0.75, 0.85, 0],
              y: [0, -1100],
              x: [0, p.driftX, -p.driftX / 2, p.driftX],
              scale: [0.6, 1, 1, 0.8],
              rotate: [p.rotate, p.rotate + 30, p.rotate - 15, p.rotate],
            }}
            transition={{
              duration: p.duration,
              delay: p.delay,
              repeat: Infinity,
              ease: "easeInOut",
            }}
          >
            {p.type === 0 ? (
              <svg
                width={p.size}
                height={p.size}
                viewBox="0 0 24 24"
                fill={p.color}
                className="filter drop-shadow-[0_0_8px_rgba(253,230,138,0.5)]"
              >
                <path d="M12 0L14.59 9.41L24 12L14.59 14.59L12 24L9.41 14.59L0 12L9.41 9.41L12 0Z" />
              </svg>
            ) : p.type === 1 ? (
              <svg
                width={p.size}
                height={p.size}
                viewBox="0 0 24 24"
                fill={p.color}
                stroke="rgba(255, 255, 255, 0.6)"
                strokeWidth="0.75"
                className="filter drop-shadow-[0_2px_8px_rgba(224,122,153,0.3)]"
              >
                <path d="M12 21.35l-1.45-1.32C5.4 15.36 2 12.28 2 8.5 2 5.42 4.42 3 7.5 3c1.74 0 3.41.81 4.5 2.09C13.09 3.81 14.76 3 16.5 3 19.58 3 22 5.42 22 8.5c0 3.78-3.4 6.86-8.55 11.54L12 21.35z" />
              </svg>
            ) : (
              <div
                style={{
                  width: `${p.size}px`,
                  height: `${p.size}px`,
                  backgroundColor: p.color,
                  borderRadius: "50%",
                  boxShadow: `0 0 10px ${p.color}`,
                }}
                className="animate-pulse"
              />
            )}
          </motion.div>
        ))}
    </div>
  );
}
