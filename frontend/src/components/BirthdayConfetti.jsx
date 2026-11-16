import { useEffect, useRef } from "react";

const THEME_PALETTES = {
  "celestial-blush": [
    "#f472b6",
    "#fb7185",
    "#fda4af",
    "#fef08a",
    "#e879f9",
    "#fce7ec",
  ],
  "lavender-dream": [
    "#c084fc",
    "#a855f7",
    "#818cf8",
    "#e9d5ff",
    "#d8b4fe",
    "#f3e8ff",
  ],
  "rose-quartz": [
    "#f43f5e",
    "#fb7185",
    "#fda4af",
    "#ffe4e6",
    "#fde047",
    "#e11d48",
  ],
  "midnight-starlight": [
    "#fbbf24",
    "#f59e0b",
    "#c084fc",
    "#ffffff",
    "#38bdf8",
    "#fde68a",
  ],
};

export default function BirthdayConfetti({
  themeId = "celestial-blush",
  durationMs = 7000,
  particleCount = 65,
}) {
  const canvasRef = useRef(null);

  useEffect(() => {
    // Respect user's motion preferences
    if (
      typeof window !== "undefined" &&
      window.matchMedia?.("(prefers-reduced-motion: reduce)")?.matches
    ) {
      return;
    }

    const canvas = canvasRef.current;
    if (!canvas) return;

    const ctx = canvas.getContext("2d");
    if (!ctx) return;

    let width = (canvas.width = window.innerWidth);
    let height = (canvas.height = window.innerHeight);

    const handleResize = () => {
      if (!canvas) return;
      width = canvas.width = window.innerWidth;
      height = canvas.height = window.innerHeight;
    };

    window.addEventListener("resize", handleResize);

    const palette = THEME_PALETTES[themeId] || THEME_PALETTES["celestial-blush"];

    const particles = [];
    for (let i = 0; i < particleCount; i++) {
      particles.push({
        x: Math.random() * width,
        y: Math.random() * (height * 0.4) - height * 0.2,
        w: Math.random() * 8 + 4,
        h: Math.random() * 6 + 4,
        color: palette[Math.floor(Math.random() * palette.length)],
        vx: (Math.random() - 0.5) * 3,
        vy: Math.random() * 2.5 + 1.5,
        rotation: Math.random() * 360,
        rotationSpeed: (Math.random() - 0.5) * 6,
        wobble: Math.random() * Math.PI * 2,
        wobbleSpeed: Math.random() * 0.05 + 0.02,
        opacity: 1,
      });
    }

    const startTime = Date.now();
    let animationId;

    const render = () => {
      const elapsed = Date.now() - startTime;
      ctx.clearRect(0, 0, width, height);

      let aliveCount = 0;

      for (let i = 0; i < particles.length; i++) {
        const p = particles[i];

        // Physics update
        p.wobble += p.wobbleSpeed;
        p.x += p.vx + Math.sin(p.wobble) * 0.8;
        p.y += p.vy;
        p.rotation += p.rotationSpeed;

        // Fade out near end of duration
        if (elapsed > durationMs - 2000) {
          p.opacity = Math.max(0, (durationMs - elapsed) / 2000);
        }

        if (p.y < height + 20 && p.opacity > 0) {
          aliveCount++;
          ctx.save();
          ctx.translate(p.x, p.y);
          ctx.rotate((p.rotation * Math.PI) / 180);
          ctx.globalAlpha = p.opacity;
          ctx.fillStyle = p.color;
          ctx.fillRect(-p.w / 2, -p.h / 2, p.w, p.h);
          ctx.restore();
        }
      }

      if (elapsed < durationMs && aliveCount > 0) {
        animationId = requestAnimationFrame(render);
      } else {
        ctx.clearRect(0, 0, width, height);
      }
    };

    animationId = requestAnimationFrame(render);

    return () => {
      if (animationId) cancelAnimationFrame(animationId);
      window.removeEventListener("resize", handleResize);
    };
  }, [themeId, durationMs, particleCount]);

  return (
    <canvas
      ref={canvasRef}
      aria-hidden="true"
      className="fixed inset-0 pointer-events-none z-40 w-full h-full"
    />
  );
}
