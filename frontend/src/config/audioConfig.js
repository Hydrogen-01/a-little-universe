/**
 * Audio Experience Configuration & Constants for A Little Universe
 */

export const AUDIO_CONFIG = {
  maxFileSizeBytes: 15 * 1024 * 1024, // 15 MB
  maxDurationSeconds: 600, // 10 minutes
  allowedMimeTypes: ["audio/mpeg", "audio/mp3"],
  allowedExtensions: [".mp3"],
  defaultVolume: 0.7,
};

export const AUDIO_CATEGORIES = [
  { id: "all", label: "All Moods" },
  { id: "romantic", label: "Romantic" },
  { id: "dreamy", label: "Dreamy" },
  { id: "peaceful", label: "Peaceful" },
  { id: "emotional", label: "Emotional" },
  { id: "cinematic", label: "Cinematic" },
  { id: "celebration", label: "Celebration" },
];

export const FALLBACK_CATALOG = [
  {
    id: "celestial-blush-waltz",
    title: "Celestial Blush Waltz",
    artist: "Sudip Saha",
    category: "romantic",
    mood: "Romantic & Gentle",
    duration: 124,
    preview_url: "/audio/library/celestial-blush-waltz.m4a",
    audio_url: "/audio/library/celestial-blush-waltz.m4a",
    license: "Platform Original — Royalty-Free for A Little Universe experiences",
    attribution: "Composed by Sudip Saha",
  },
  {
    id: "lavender-twilight",
    title: "Lavender Twilight",
    artist: "Sudip Saha",
    category: "dreamy",
    mood: "Dreamy & Ethereal",
    duration: 132,
    preview_url: "/audio/library/lavender-twilight.m4a",
    audio_url: "/audio/library/lavender-twilight.m4a",
    license: "Platform Original — Royalty-Free for A Little Universe experiences",
    attribution: "Composed by Sudip Saha",
  },
  {
    id: "starlight-serenade",
    title: "Starlight Serenade",
    artist: "Sudip Saha",
    category: "peaceful",
    mood: "Peaceful & Ambient",
    duration: 115,
    preview_url: "/audio/library/starlight-serenade.m4a",
    audio_url: "/audio/library/starlight-serenade.m4a",
    license: "Platform Original — Royalty-Free for A Little Universe experiences",
    attribution: "Composed by Sudip Saha",
  },
  {
    id: "heartbeat-constellation",
    title: "Heartbeat Constellation",
    artist: "Sudip Saha",
    category: "emotional",
    mood: "Emotional & Heartfelt",
    duration: 140,
    preview_url: "/audio/library/heartbeat-constellation.m4a",
    audio_url: "/audio/library/heartbeat-constellation.m4a",
    license: "Platform Original — Royalty-Free for A Little Universe experiences",
    attribution: "Composed by Sudip Saha",
  },
  {
    id: "midnight-reverie",
    title: "Midnight Reverie",
    artist: "Sudip Saha",
    category: "cinematic",
    mood: "Cinematic & Deep",
    duration: 128,
    preview_url: "/audio/library/midnight-reverie.m4a",
    audio_url: "/audio/library/midnight-reverie.m4a",
    license: "Platform Original — Royalty-Free for A Little Universe experiences",
    attribution: "Composed by Sudip Saha",
  },
  {
    id: "golden-celebration",
    title: "Golden Stardust Celebration",
    artist: "Sudip Saha",
    category: "celebration",
    mood: "Joyful Celebration",
    duration: 108,
    preview_url: "/audio/library/golden-celebration.m4a",
    audio_url: "/audio/library/golden-celebration.m4a",
    license: "Platform Original — Royalty-Free for A Little Universe experiences",
    attribution: "Composed by Sudip Saha",
  },
];

export default AUDIO_CONFIG;
