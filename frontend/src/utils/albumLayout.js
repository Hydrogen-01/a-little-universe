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
 * Each album intentionally contrasts with & complements its website theme
 * like a handcrafted museum-grade linen photobook resting on the page.
 */
const ALBUM_MATERIALS = {
  // Blush pink site → Deep Velvet Bordeaux linen + antique gold foil + warm ivory pages
  "celestial-blush": {
    coverOuter: "from-[#5e2438] via-[#4c1b2c] to-[#381220]",
    coverTrim: "border-[#8c435b]/60",
    coverFoilBorder: "border-[#f3d59b]/45",
    coverFoilText: "text-[#f8e7c4]",
    coverFoilMuted: "text-[#edd0a4]/75",
    spineBand: "from-[#2c0d18] via-[#6e2d43] to-[#2c0d18]",
    pageBg: "bg-[#faf4ea]",
    pageSurface: "from-[#fdfaf4] via-[#faf3e8] to-[#f0e5d5]",
    matBg: "bg-[#fffdf9]",
    matBorder: "border-[#e6dac8]",
    inkPrimary: "text-[#3b2029]",
    inkMuted: "text-[#6f4b56]",
    inkFaint: "text-[#9c7d85]",
    edgeColor: "#dfd2be",
    edgeHighlight: "#fbf6ec",
    accentLine: "bg-gradient-to-r from-[#d4a36a] via-[#f0cf9e] to-[#d4a36a]",
    accentText: "text-[#7a2e47]",
    chipBg: "bg-white/85 text-[#5e2438] border-[#e6c9d2]",
    stageGlow: "from-[#5e2438]/18 via-[#d4a36a]/18 to-[#5e2438]/12",
    surfaceShadow: "shadow-[0_36px_72px_-22px_rgba(56,18,32,0.5),0_16px_32px_-16px_rgba(94,36,56,0.3)]",
    isDark: false,
  },
  // Lavender site → Deep Midnight Navy linen + champagne foil + warm cream pages
  "lavender-dream": {
    coverOuter: "from-[#1e2a4a] via-[#17213b] to-[#10182b]",
    coverTrim: "border-[#3c4f7a]/60",
    coverFoilBorder: "border-[#e8dec8]/45",
    coverFoilText: "text-[#f3ead6]",
    coverFoilMuted: "text-[#ded3bd]/75",
    spineBand: "from-[#0c1221] via-[#2b3c66] to-[#0c1221]",
    pageBg: "bg-[#f9f5ee]",
    pageSurface: "from-[#fdfbf7] via-[#f8f3ea] to-[#ede5d8]",
    matBg: "bg-[#fffdf9]",
    matBorder: "border-[#e3dbce]",
    inkPrimary: "text-[#1f2940]",
    inkMuted: "text-[#515d78]",
    inkFaint: "text-[#858fa6]",
    edgeColor: "#dbd3c5",
    edgeHighlight: "#faf6ef",
    accentLine: "bg-gradient-to-r from-[#c4a97d] via-[#e6d5b8] to-[#c4a97d]",
    accentText: "text-[#24345c]",
    chipBg: "bg-white/85 text-[#1e2a4a] border-[#ccd4e6]",
    stageGlow: "from-[#1e2a4a]/20 via-[#c4a97d]/18 to-[#1e2a4a]/12",
    surfaceShadow: "shadow-[0_36px_72px_-22px_rgba(16,24,43,0.52),0_16px_32px_-16px_rgba(30,42,74,0.3)]",
    isDark: false,
  },
  // Warm Rose site → Deep Forest Emerald linen + warm brass foil + archival cream pages
  "rose-quartz": {
    coverOuter: "from-[#1f3b32] via-[#182e27] to-[#11211c]",
    coverTrim: "border-[#3b6657]/60",
    coverFoilBorder: "border-[#ebd09a]/45",
    coverFoilText: "text-[#f5e3be]",
    coverFoilMuted: "text-[#e3c998]/75",
    spineBand: "from-[#0c1714] via-[#2c5245] to-[#0c1714]",
    pageBg: "bg-[#faf5ec]",
    pageSurface: "from-[#fdfaf4] via-[#f9f3e7] to-[#efe6d6]",
    matBg: "bg-[#fffdf9]",
    matBorder: "border-[#e4dac8]",
    inkPrimary: "text-[#1c332b]",
    inkMuted: "text-[#4c695f]",
    inkFaint: "text-[#7d968d]",
    edgeColor: "#ddd3c0",
    edgeHighlight: "#faf6ed",
    accentLine: "bg-gradient-to-r from-[#c8a263] via-[#ebd09a] to-[#c8a263]",
    accentText: "text-[#1f3b32]",
    chipBg: "bg-white/85 text-[#1f3b32] border-[#c8dbd4]",
    stageGlow: "from-[#1f3b32]/20 via-[#c8a263]/18 to-[#1f3b32]/12",
    surfaceShadow: "shadow-[0_36px_72px_-22px_rgba(17,33,28,0.52),0_16px_32px_-16px_rgba(31,59,50,0.3)]",
    isDark: false,
  },
  // Dark Midnight Starlight site → Rich Warm Cognac Leather + bright cream museum pages (stunning warm contrast!)
  "midnight-starlight": {
    coverOuter: "from-[#6b3f2b] via-[#543020] to-[#3b2116]",
    coverTrim: "border-[#a66d4f]/55",
    coverFoilBorder: "border-[#f5dbb0]/50",
    coverFoilText: "text-[#fcead0]",
    coverFoilMuted: "text-[#efd0a3]/80",
    spineBand: "from-[#2d1810] via-[#7c4b34] to-[#2d1810]",
    pageBg: "bg-[#faf4ea]",
    pageSurface: "from-[#fdfaf4] via-[#f9f2e6] to-[#eee3d1]",
    matBg: "bg-[#fffdf8]",
    matBorder: "border-[#e3d6c1]",
    inkPrimary: "text-[#38231a]",
    inkMuted: "text-[#6e4f40]",
    inkFaint: "text-[#9c7f70]",
    edgeColor: "#dcd0bc",
    edgeHighlight: "#fbf5ea",
    accentLine: "bg-gradient-to-r from-[#d4a36a] via-[#f5dbb0] to-[#d4a36a]",
    accentText: "text-[#7a4630]",
    chipBg: "bg-[#fdf6ec]/92 text-[#4a2b1d] border-[#e6caa5]/60",
    stageGlow: "from-[#d4a36a]/28 via-[#f5dbb0]/18 to-[#8b5cf6]/20",
    surfaceShadow: "shadow-[0_40px_84px_-22px_rgba(0,0,0,0.75),0_18px_36px_-16px_rgba(166,109,79,0.28)]",
    isDark: false,
  },
};

export function getAlbumMaterial(themeId) {
  return ALBUM_MATERIALS[themeId] || ALBUM_MATERIALS["celestial-blush"];
}
