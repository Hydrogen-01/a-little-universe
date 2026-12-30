/**
 * Utility functions for Community Birthday Wishes formatting and display.
 */

/**
 * Format ISO datetime string into readable localized date.
 * E.g., "2026-11-17T00:55:00Z" -> "Nov 17, 2026".
 * Returns empty string for invalid or missing date strings.
 */
export function formatWishDate(dateString) {
  if (!dateString) return "";
  try {
    const d = new Date(dateString);
    if (isNaN(d.getTime())) return "";
    return new Intl.DateTimeFormat("en-US", {
      month: "short",
      day: "numeric",
      year: "numeric",
    }).format(d);
  } catch {
    return "";
  }
}

/**
 * Honest duration formatting in M:SS format.
 * Strictly returns null for invalid, <= 0, or unresolved duration values.
 * E.g., 42 -> "0:42", 60 -> "1:00", 75 -> "1:15", 0 -> null, null -> null.
 */
export function formatAudioDuration(seconds) {
  if (typeof seconds !== "number" || isNaN(seconds) || seconds <= 0) return null;
  const rounded = Math.round(seconds);
  if (rounded <= 0) return null;
  const mins = Math.floor(rounded / 60);
  const secs = Math.floor(rounded % 60);
  return `${mins}:${secs < 10 ? "0" : ""}${secs}`;
}
