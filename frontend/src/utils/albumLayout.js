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
  // Blush pink site (light) → Deep Velvet Bordeaux linen + crisp champagne-gold foil + warm ivory pages
  "celestial-blush": {
    coverOuter: "from-[#5e2438] via-[#4c1b2c] to-[#381220]",
    coverTrim: "border-[#9e526b]/65",
    coverFoilBorder: "border-[#f8dfa8]/55",
    coverFoilText: "text-[#fff4dc]",
    coverFoilMuted: "text-[#f5deb8]",
    spineBand: "from-[#2c0d18] via-[#6e2d43] to-[#2c0d18]",
    pageBg: "bg-[#faf4ea]",
    pageSurface: "from-[#fffcf6] via-[#faf3e8] to-[#f0e5d5]",
    matBg: "bg-[#ffffff]",
    matBorder: "border-[#dfd0bc]",
    inkPrimary: "text-[#220e15]",
    inkMuted: "text-[#4a2b35]",
    inkFaint: "text-[#5f404a]",
    edgeColor: "#d9cab4",
    edgeHighlight: "#fbf6ec",
    accentLine: "bg-gradient-to-r from-[#d4a36a] via-[#f2d3a0] to-[#d4a36a]",
    accentText: "text-[#6b2139]",
    chipBg: "bg-white/95 text-[#4a1828] border-[#dfc0ca]",
    stageGlow: "from-[#5e2438]/18 via-[#d4a36a]/18 to-[#5e2438]/12",
    surfaceShadow: "shadow-[0_36px_72px_-22px_rgba(56,18,32,0.52),0_16px_32px_-16px_rgba(94,36,56,0.3)]",
    isDark: false,
  },
  // Lavender site (light) → Deep Midnight Navy linen + crisp champagne foil + warm cream pages
  "lavender-dream": {
    coverOuter: "from-[#1c2848] via-[#15203a] to-[#0e1629]",
    coverTrim: "border-[#4b6090]/65",
    coverFoilBorder: "border-[#f2e6ce]/55",
    coverFoilText: "text-[#fff8ea]",
    coverFoilMuted: "text-[#ece0c6]",
    spineBand: "from-[#0a1020] via-[#2b3c66] to-[#0a1020]",
    pageBg: "bg-[#f9f5ee]",
    pageSurface: "from-[#fffdf9] via-[#f8f3ea] to-[#ece3d5]",
    matBg: "bg-[#ffffff]",
    matBorder: "border-[#dbd1c0]",
    inkPrimary: "text-[#11192e]",
    inkMuted: "text-[#33405c]",
    inkFaint: "text-[#4a5773]",
    edgeColor: "#d6cdbc",
    edgeHighlight: "#faf6ef",
    accentLine: "bg-gradient-to-r from-[#c4a97d] via-[#ead9ba] to-[#c4a97d]",
    accentText: "text-[#1e2c52]",
    chipBg: "bg-white/95 text-[#182240] border-[#c4cde0]",
    stageGlow: "from-[#1e2a4a]/20 via-[#c4a97d]/18 to-[#1e2a4a]/12",
    surfaceShadow: "shadow-[0_36px_72px_-22px_rgba(16,24,43,0.52),0_16px_32px_-16px_rgba(30,42,74,0.3)]",
    isDark: false,
  },
  // Warm Rose site (light) → Deep Forest Emerald linen + crisp warm brass foil + archival cream pages
  "rose-quartz": {
    coverOuter: "from-[#1c382f] via-[#152b24] to-[#0f1f1a]",
    coverTrim: "border-[#457363]/65",
    coverFoilBorder: "border-[#f5dca6]/55",
    coverFoilText: "text-[#fff5dc]",
    coverFoilMuted: "text-[#f0dcb4]",
    spineBand: "from-[#0a1612] via-[#2c5245] to-[#0a1612]",
    pageBg: "bg-[#faf5ec]",
    pageSurface: "from-[#fffdf7] via-[#f9f3e7] to-[#ede3d2]",
    matBg: "bg-[#ffffff]",
    matBorder: "border-[#dcd0bc]",
    inkPrimary: "text-[#0e211b]",
    inkMuted: "text-[#2c473e]",
    inkFaint: "text-[#415f55]",
    edgeColor: "#d8ccb8",
    edgeHighlight: "#faf6ed",
    accentLine: "bg-gradient-to-r from-[#c8a263] via-[#efd5a1] to-[#c8a263]",
    accentText: "text-[#18332a]",
    chipBg: "bg-white/95 text-[#162d25] border-[#bed4cb]",
    stageGlow: "from-[#1f3b32]/20 via-[#c8a263]/18 to-[#1f3b32]/12",
    surfaceShadow: "shadow-[0_36px_72px_-22px_rgba(17,33,28,0.52),0_16px_32px_-16px_rgba(31,59,50,0.3)]",
    isDark: false,
  },
  // Dark Midnight Starlight site → Rich Warm Cognac Leather + bright cream museum pages
  "midnight-starlight": {
    coverOuter: "from-[#6b3d28] via-[#542e1d] to-[#3a1e13]",
    coverTrim: "border-[#ba7f5e]/60",
    coverFoilBorder: "border-[#fbe2b6]/60",
    coverFoilText: "text-[#fff6e5]",
    coverFoilMuted: "text-[#f7dfc0]",
    spineBand: "from-[#29140c] via-[#7f4b32] to-[#29140c]",
    pageBg: "bg-[#faf4ea]",
    pageSurface: "from-[#fffcf6] via-[#f9f2e6] to-[#ede1ce]",
    matBg: "bg-[#ffffff]",
    matBorder: "border-[#dccdb7]",
    inkPrimary: "text-[#22120a]",
    inkMuted: "text-[#4a2e20]",
    inkFaint: "text-[#5f4030]",
    edgeColor: "#d6c8b2",
    edgeHighlight: "#fbf5ea",
    accentLine: "bg-gradient-to-r from-[#d4a36a] via-[#f7ddb2] to-[#d4a36a]",
    accentText: "text-[#633622]",
    chipBg: "bg-[#2a2042]/92 text-[#f7effe] border-purple-300/35",
    stageGlow: "from-[#d4a36a]/28 via-[#f5dbb0]/18 to-[#8b5cf6]/20",
    surfaceShadow: "shadow-[0_40px_84px_-22px_rgba(0,0,0,0.78),0_18px_36px_-16px_rgba(166,109,79,0.28)]",
    isDark: false,
  },
};

export function getAlbumMaterial(themeId) {
  return ALBUM_MATERIALS[themeId] || ALBUM_MATERIALS["celestial-blush"];
}
