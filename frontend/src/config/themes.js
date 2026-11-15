/**
 * Predefined visual themes for A Little Universe birthday experiences.
 */

export const THEMES = [
  {
    id: "celestial-blush",
    name: "Celestial Blush",
    tag: "Romantic Classic",
    description: "Dreamy blush pinks, warm cream, delicate rose, and soft starlight.",
    bgGradient: "from-[#fff9fa] via-[#fcf1f5] to-[#f6eefc]",
    textColor: "text-[#4a2835]",
    textMuted: "text-[#7a4e60]",
    accentGradient: "from-pink-600 via-rose-500 to-purple-600",
    primaryButton: "bg-gradient-to-r from-pink-500 via-rose-500 to-purple-500 hover:from-pink-600 hover:to-purple-600 text-white",
    cardBg: "bg-white/75 border-pink-150 shadow-[0_12px_36px_rgba(224,122,153,0.15)]",
    cardBorder: "border-pink-200/70",
    badgeBg: "bg-pink-100/70 text-pink-800 border-pink-200/80",
    previewColor: "#fce7ec",
  },
  {
    id: "lavender-dream",
    name: "Lavender Dream",
    tag: "Ethereal & Calm",
    description: "Soft lavender twilight, purple mist, and silver celestial dust.",
    bgGradient: "from-[#faf8ff] via-[#f3effe] to-[#ebe5fc]",
    textColor: "text-[#34284d]",
    textMuted: "text-[#655582]",
    accentGradient: "from-purple-600 via-violet-500 to-indigo-600",
    primaryButton: "bg-gradient-to-r from-purple-500 via-violet-500 to-indigo-500 hover:from-purple-600 hover:to-indigo-600 text-white",
    cardBg: "bg-white/80 border-purple-100 shadow-[0_12px_36px_rgba(139,92,246,0.14)]",
    cardBorder: "border-purple-200/70",
    badgeBg: "bg-purple-100/70 text-purple-800 border-purple-200/80",
    previewColor: "#ede9fe",
  },
  {
    id: "rose-quartz",
    name: "Rose Quartz",
    tag: "Warm Passion",
    description: "Deep romantic rose, velvet coral tones, and warm twilight.",
    bgGradient: "from-[#fff5f6] via-[#fdebed] to-[#f9dde3]",
    textColor: "text-[#4c1e2d]",
    textMuted: "text-[#87455b]",
    accentGradient: "from-rose-600 via-pink-600 to-red-500",
    primaryButton: "bg-gradient-to-r from-rose-500 via-pink-500 to-red-500 hover:from-rose-600 hover:to-pink-600 text-white",
    cardBg: "bg-white/80 border-rose-100 shadow-[0_12px_36px_rgba(244,63,94,0.14)]",
    cardBorder: "border-rose-200/70",
    badgeBg: "bg-rose-100/70 text-rose-800 border-rose-200/80",
    previewColor: "#fecdd3",
  },
  {
    id: "midnight-starlight",
    name: "Midnight Starlight",
    tag: "Enchanted Night",
    description: "Deep celestial twilight sky, shimmering starlight, and luminous nebula glow.",
    bgGradient: "from-[#0f0b18] via-[#171126] to-[#120a1f]",
    textColor: "text-[#f8f5ff]",
    textMuted: "text-[#c2b9d6]",
    accentGradient: "from-pink-400 via-purple-300 to-amber-200",
    primaryButton: "bg-gradient-to-r from-purple-600 via-pink-600 to-amber-500 hover:from-purple-500 hover:to-pink-500 text-white",
    cardBg: "bg-[#1f1733]/70 border-purple-800/50 shadow-[0_16px_40px_rgba(0,0,0,0.4)]",
    cardBorder: "border-purple-500/30",
    badgeBg: "bg-purple-900/60 text-purple-200 border-purple-700/60",
    previewColor: "#2e1065",
  },
];

export function getTheme(themeId) {
  return THEMES.find((t) => t.id === themeId) || THEMES[0];
}

export default THEMES;
