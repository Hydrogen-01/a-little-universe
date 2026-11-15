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

export default function FloatingParticles() {
  const shouldReduceMotion = useReducedMotion();
  const [particles] = useState(() => {
    // Generate gentle drifting celestial stars and soft floating particles
    // Reduce particle count on mobile screens for 60fps smoothness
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
        duration: Math.random() * 12 + 16, // graceful slow drift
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
      {/* Dreamy Ambient Gradient Glows in Background */}
      <div className="absolute -top-32 -left-32 w-[32rem] h-[32rem] rounded-full bg-pink-200/35 blur-3xl" />
      <div className="absolute top-1/4 -right-32 w-[34rem] h-[34rem] rounded-full bg-purple-200/30 blur-3xl" />
      <div className="absolute top-2/3 -left-20 w-[28rem] h-[28rem] rounded-full bg-rose-200/30 blur-3xl" />
      <div className="absolute -bottom-20 right-1/4 w-[30rem] h-[30rem] rounded-full bg-amber-100/40 blur-3xl" />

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
              /* 4-point Celestial Star */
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
              /* Delicate Heart */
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
              /* Soft Glowing Stardust Orb */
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
