/**
 * Pure Light / Dark / System theme utilities (Node-testable, zero DOM dependencies).
 */

export const COLOR_MODES = Object.freeze(["system", "light", "dark"]);
export const COLOR_MODE_STORAGE_KEY = "alu_color_mode_v1";

/**
 * Normalize an arbitrary value into a valid color mode ("system" | "light" | "dark").
 */
export function normalizeColorMode(value) {
  return COLOR_MODES.includes(value) ? value : "system";
}

/**
 * Resolve the effective visual theme ("light" | "dark") given the selected mode
 * and the operating system's dark-mode preference.
 */
export function resolveColorTheme(mode, systemPrefersDark = false) {
  const normalized = normalizeColorMode(mode);
  if (normalized === "dark") return "dark";
  if (normalized === "light") return "light";
  return systemPrefersDark ? "dark" : "light";
}

/**
 * Cycle cleanly through: system -> light -> dark -> system.
 */
export function getNextColorMode(currentMode) {
  const normalized = normalizeColorMode(currentMode);
  const idx = COLOR_MODES.indexOf(normalized);
  return COLOR_MODES[(idx + 1) % COLOR_MODES.length];
}

/**
 * Safely read persisted color mode from localStorage.
 */
export function readStoredColorMode() {
  if (typeof window === "undefined" || !window.localStorage) return "system";
  try {
    return normalizeColorMode(window.localStorage.getItem(COLOR_MODE_STORAGE_KEY));
  } catch {
    return "system";
  }
}

/**
 * Safely persist color mode to localStorage.
 */
export function saveColorMode(mode) {
  if (typeof window === "undefined" || !window.localStorage) return;
  try {
    window.localStorage.setItem(COLOR_MODE_STORAGE_KEY, normalizeColorMode(mode));
  } catch {
    // Ignore storage quota or private browsing restrictions
  }
}
