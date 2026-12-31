/**
 * Pure editorial layout & frame-adjustment helpers for the physical lay-flat photo album.
 * Groups an ordered list of photos into realistic two-page spreads
 * (e.g., 3-photo collage facing a full featured hero photo, alternating sides)
 * while guaranteeing every photo appears exactly once in its original order.
 */

export const DEFAULT_FRAME_PREF = Object.freeze({
  fit: "cover", // "cover" (fill frame) | "contain" (show full uncropped photo)
  zoom: 1, // 1.0 .. 2.2
  posX: 50, // 0 .. 100 (% horizontal focal point)
  posY: 50, // 0 .. 100 (% vertical focal point)
  captionStyle: "frame", // "frame" (caption on white mat border) | "overlay" (subtle dark bar over photo)
});

function clampNumber(value, min, max, fallback) {
  const num = Number(value);
  if (!Number.isFinite(num)) return fallback;
  return Math.min(max, Math.max(min, num));
}

/**
 * Safely normalize a photo frame preference object into bounded values.
 */
export function normalizeFramePref(pref = {}) {
  const src = pref && typeof pref === "object" ? pref : {};
  return {
    fit: src.fit === "contain" ? "contain" : "cover",
    zoom: Math.round(clampNumber(src.zoom, 1, 2.2, DEFAULT_FRAME_PREF.zoom) * 100) / 100,
    posX: Math.round(clampNumber(src.posX, 0, 100, DEFAULT_FRAME_PREF.posX)),
    posY: Math.round(clampNumber(src.posY, 0, 100, DEFAULT_FRAME_PREF.posY)),
    captionStyle: src.captionStyle === "overlay" ? "overlay" : "frame",
  };
}

/**
 * Compute inline image styling for a photo inside an album frame so that
 * live preview, album pages, and mobile cards all match identically.
 */
export function getFrameImageStyle(pref) {
  const normalized = normalizeFramePref(pref);
  return {
    objectFit: normalized.fit,
    objectPosition: `${normalized.posX}% ${normalized.posY}%`,
    transform: normalized.zoom > 1 ? `scale(${normalized.zoom})` : undefined,
    transformOrigin: `${normalized.posX}% ${normalized.posY}%`,
  };
}

function getStorageKey(slug) {
  return `alu_album_frame_prefs_v1:${slug || "default"}`;
}

/**
 * Load saved per-photo frame adjustments from localStorage safely.
 */
export function loadFramePrefs(slug) {
  if (typeof window === "undefined" || !window.localStorage) return {};
  try {
    const raw = window.localStorage.getItem(getStorageKey(slug));
    if (!raw) return {};
    const parsed = JSON.parse(raw);
    if (!parsed || typeof parsed !== "object") return {};
    const out = {};
    for (const [key, val] of Object.entries(parsed)) {
      out[key] = normalizeFramePref(val);
    }
    return out;
  } catch {
    return {};
  }
}

/**
 * Persist per-photo frame adjustments to localStorage safely.
 */
export function saveFramePrefs(slug, prefsMap) {
  if (typeof window === "undefined" || !window.localStorage) return;
  try {
    window.localStorage.setItem(getStorageKey(slug), JSON.stringify(prefsMap || {}));
  } catch {
    // Ignore storage quota or private browsing restrictions
  }
}

/**
 * Normalize an item list into annotated entries that preserve original indices
 * for accurate Lightbox opening and "Memory #N" numbering.
 */
function annotatePhotos(photos = []) {
  return (Array.isArray(photos) ? photos : []).map((photo, index) => ({
    photo,
    photoIndex: index,
  }));
}

/**
 * Split a flat array of annotated photos into balanced two-page spreads.
 */
export function buildAlbumSpreads(photos = []) {
  const entries = annotatePhotos(photos);
  const total = entries.length;

  if (total === 0) return [];

  if (total === 1) {
    return [
      {
        id: "spread-0",
        spreadNumber: 1,
        startPhoto: 1,
        endPhoto: 1,
        left: { layout: "dedication", items: [] },
        right: { layout: "hero-1", items: [entries[0]] },
      },
    ];
  }

  const spreads = [];
  let cursor = 0;
  let spreadIdx = 0;

  while (cursor < total) {
    const remaining = total - cursor;
    const isEvenSpread = spreadIdx % 2 === 0;
    let left;
    let right;

    if (remaining >= 4) {
      const collageItems = isEvenSpread
        ? entries.slice(cursor, cursor + 3)
        : entries.slice(cursor + 1, cursor + 4);
      const heroItem = isEvenSpread ? entries[cursor + 3] : entries[cursor];

      left = isEvenSpread
        ? { layout: "collage-3", items: collageItems }
        : { layout: "hero-1", items: [heroItem] };
      right = isEvenSpread
        ? { layout: "hero-1", items: [heroItem] }
        : { layout: "collage-3", items: collageItems };
      cursor += 4;
    } else if (remaining === 3) {
      const pairItems = isEvenSpread
        ? entries.slice(cursor, cursor + 2)
        : entries.slice(cursor + 1, cursor + 3);
      const heroItem = isEvenSpread ? entries[cursor + 2] : entries[cursor];

      left = isEvenSpread
        ? { layout: "split-2", items: pairItems }
        : { layout: "hero-1", items: [heroItem] };
      right = isEvenSpread
        ? { layout: "hero-1", items: [heroItem] }
        : { layout: "split-2", items: pairItems };
      cursor += 3;
    } else if (remaining === 2) {
      left = { layout: "hero-1", items: [entries[cursor]] };
      right = { layout: "hero-1", items: [entries[cursor + 1]] };
      cursor += 2;
    } else {
      left = { layout: "closing", items: [] };
      right = { layout: "hero-1", items: [entries[cursor]] };
      cursor += 1;
    }

    const spreadItems = [...left.items, ...right.items];
    const indices = spreadItems.map((e) => e.photoIndex);
    const startPhoto = Math.min(...indices) + 1;
    const endPhoto = Math.max(...indices) + 1;

    spreads.push({
      id: `spread-${spreadIdx}`,
      spreadNumber: spreadIdx + 1,
      startPhoto,
      endPhoto,
      left,
      right,
    });
    spreadIdx += 1;
  }

  return spreads;
}

/**
 * Compute normalized left/right stacked paper thickness (in px) so the physical
 * album subtly shifts weight as you turn through its pages.
 */
export function getStackThickness(currentIndex, totalCount, minPx = 3, maxPx = 14) {
  if (totalCount <= 1) {
    return { left: minPx, right: minPx };
  }
  const ratio = Math.max(0, Math.min(1, currentIndex / (totalCount - 1)));
  const left = Math.round((minPx + ratio * (maxPx - minPx)) * 10) / 10;
  const right = Math.round((maxPx - ratio * (maxPx - minPx)) * 10) / 10;
  return { left, right };
}

/**
 * Human-friendly spread label, e.g., "Photos 1–4 of 11"
 */
export function formatSpreadRange(spread, totalPhotos) {
  if (!spread || totalPhotos <= 0) return "";
  if (spread.startPhoto === spread.endPhoto) {
    return `Photo ${spread.startPhoto} of ${totalPhotos}`;
  }
  return `Photos ${spread.startPhoto}–${spread.endPhoto} of ${totalPhotos}`;
}

/**
 * Theme-matched physical album material tokens across all 4 supported themes.
 */
const ALBUM_MATERIALS = {
  "celestial-blush": {
    coverOuter: "from-[#2d262b] via-[#3a2f36] to-[#231d21]",
    coverTrim: "border-[#56454f]/70",
    coverFoilBorder: "border-rose-200/35",
    coverFoilText: "text-rose-100",
    coverFoilMuted: "text-rose-200/70",
    spineBand: "from-[#1e181c] via-[#4a3b44] to-[#1e181c]",
    pageBg: "bg-[#fcfaf8]",
    pageSurface: "from-[#fefdfc] via-[#fcfaf7] to-[#f4eee9]",
    matBg: "bg-white",
    matBorder: "border-[#ebe4de]",
    inkPrimary: "text-[#35222a]",
    inkMuted: "text-[#7c616c]",
    inkFaint: "text-[#a9939b]",
    edgeColor: "#e6ddd6",
    edgeHighlight: "#fbf8f4",
    accentLine: "bg-gradient-to-r from-pink-300 via-rose-300 to-purple-300",
    accentText: "text-pink-700",
    chipBg: "bg-white/80 text-[#6e3b50] border-pink-200/70",
    stageGlow: "from-pink-300/25 via-rose-200/20 to-purple-300/25",
    surfaceShadow: "shadow-[0_38px_80px_-24px_rgba(45,25,35,0.42),0_18px_36px_-18px_rgba(176,50,86,0.22)]",
    isDark: false,
  },
  "lavender-dream": {
    coverOuter: "from-[#272336] via-[#342e47] to-[#1f1b2c]",
    coverTrim: "border-[#4f4769]/70",
    coverFoilBorder: "border-purple-200/35",
    coverFoilText: "text-purple-100",
    coverFoilMuted: "text-purple-200/70",
    spineBand: "from-[#191624] via-[#443b5e] to-[#191624]",
    pageBg: "bg-[#fbfaff]",
    pageSurface: "from-[#fdfcff] via-[#f9f7fe] to-[#efebf7]",
    matBg: "bg-white",
    matBorder: "border-[#e6e1f0]",
    inkPrimary: "text-[#2c2242]",
    inkMuted: "text-[#675b82]",
    inkFaint: "text-[#9c92b3]",
    edgeColor: "#dfd9ec",
    edgeHighlight: "#f9f7fd",
    accentLine: "bg-gradient-to-r from-purple-300 via-violet-300 to-indigo-300",
    accentText: "text-purple-700",
    chipBg: "bg-white/80 text-[#4c3778] border-purple-200/70",
    stageGlow: "from-purple-300/25 via-violet-200/20 to-indigo-300/25",
    surfaceShadow: "shadow-[0_38px_80px_-24px_rgba(32,22,58,0.42),0_18px_36px_-18px_rgba(124,58,237,0.22)]",
    isDark: false,
  },
  "rose-quartz": {
    coverOuter: "from-[#301e24] via-[#412830] to-[#24151a]",
    coverTrim: "border-[#633c48]/70",
    coverFoilBorder: "border-rose-200/35",
    coverFoilText: "text-rose-100",
    coverFoilMuted: "text-rose-200/70",
    spineBand: "from-[#1f1216] via-[#53333d] to-[#1f1216]",
    pageBg: "bg-[#fdfafa]",
    pageSurface: "from-[#fffdfd] via-[#fbf6f6] to-[#f2e8e9]",
    matBg: "bg-white",
    matBorder: "border-[#ebdfe0]",
    inkPrimary: "text-[#3f1c27]",
    inkMuted: "text-[#805260]",
    inkFaint: "text-[#b08d97]",
    edgeColor: "#e6d8da",
    edgeHighlight: "#fcf8f8",
    accentLine: "bg-gradient-to-r from-rose-300 via-pink-300 to-red-300",
    accentText: "text-rose-700",
    chipBg: "bg-white/80 text-[#7d2c43] border-rose-200/70",
    stageGlow: "from-rose-300/28 via-pink-200/22 to-red-200/25",
    surfaceShadow: "shadow-[0_38px_80px_-24px_rgba(52,18,28,0.45),0_18px_36px_-18px_rgba(225,29,72,0.22)]",
    isDark: false,
  },
  "midnight-starlight": {
    coverOuter: "from-[#0c0814] via-[#171126] to-[#0a0711]",
    coverTrim: "border-purple-400/25",
    coverFoilBorder: "border-amber-200/35",
    coverFoilText: "text-amber-100",
    coverFoilMuted: "text-purple-200/70",
    spineBand: "from-[#06040b] via-[#2b2042] to-[#06040b]",
    pageBg: "bg-[#1a1428]",
    pageSurface: "from-[#211a33] via-[#1b152a] to-[#140f20]",
    matBg: "bg-[#251d38]",
    matBorder: "border-purple-300/20",
    inkPrimary: "text-[#f7f2ff]",
    inkMuted: "text-[#bfb4d8]",
    inkFaint: "text-[#8478a1]",
    edgeColor: "#2c2240",
    edgeHighlight: "#493b66",
    accentLine: "bg-gradient-to-r from-amber-300/80 via-pink-300/80 to-purple-300/80",
    accentText: "text-amber-300",
    chipBg: "bg-[#241b38]/85 text-purple-100 border-purple-400/30",
    stageGlow: "from-purple-500/25 via-pink-500/18 to-amber-300/18",
    surfaceShadow: "shadow-[0_42px_90px_-22px_rgba(0,0,0,0.78),0_18px_40px_-16px_rgba(139,92,246,0.3)]",
    isDark: true,
  },
};

export function getAlbumMaterial(themeId) {
  return ALBUM_MATERIALS[themeId] || ALBUM_MATERIALS["celestial-blush"];
}
