/**
 * Timezone Utility for A Little Universe
 *
 * Provides IANA timezone validation, browser detection with fallback,
 * offset calculations, and searchable timezone list generation.
 */

// Curated list of major world timezones covering primary global regions
export const POPULAR_TIMEZONES = [
  "Asia/Kolkata",
  "America/New_York",
  "America/Los_Angeles",
  "America/Chicago",
  "America/Toronto",
  "Europe/London",
  "Europe/Paris",
  "Europe/Berlin",
  "Asia/Dubai",
  "Asia/Singapore",
  "Asia/Tokyo",
  "Australia/Sydney",
  "Pacific/Auckland",
  "UTC",
];

// Fallback list of common IANA timezones used when Intl.supportedValuesOf is unavailable
const FALLBACK_TIMEZONES = [
  "Africa/Cairo",
  "Africa/Johannesburg",
  "Africa/Lagos",
  "Africa/Nairobi",
  "America/Anchorage",
  "America/Argentina/Buenos_Aires",
  "America/Bogota",
  "America/Chicago",
  "America/Denver",
  "America/Halifax",
  "America/Los_Angeles",
  "America/Mexico_City",
  "America/New_York",
  "America/Phoenix",
  "America/Santiago",
  "America/Sao_Paulo",
  "America/Toronto",
  "America/Vancouver",
  "Asia/Bangkok",
  "Asia/Calcutta",
  "Asia/Colombo",
  "Asia/Dhaka",
  "Asia/Dubai",
  "Asia/Hong_Kong",
  "Asia/Jakarta",
  "Asia/Karachi",
  "Asia/Kathmandu",
  "Asia/Kolkata",
  "Asia/Kuala_Lumpur",
  "Asia/Manila",
  "Asia/Seoul",
  "Asia/Shanghai",
  "Asia/Singapore",
  "Asia/Taipei",
  "Asia/Tokyo",
  "Australia/Adelaide",
  "Australia/Brisbane",
  "Australia/Melbourne",
  "Australia/Perth",
  "Australia/Sydney",
  "Europe/Amsterdam",
  "Europe/Athens",
  "Europe/Berlin",
  "Europe/Brussels",
  "Europe/Dublin",
  "Europe/Helsinki",
  "Europe/Istanbul",
  "Europe/Lisbon",
  "Europe/London",
  "Europe/Madrid",
  "Europe/Paris",
  "Europe/Rome",
  "Europe/Stockholm",
  "Europe/Vienna",
  "Europe/Warsaw",
  "Europe/Zurich",
  "Pacific/Auckland",
  "Pacific/Fiji",
  "Pacific/Honolulu",
  "UTC",
];

/**
 * Validate that an input string is a valid IANA timezone identifier.
 * Uses Intl.DateTimeFormat which throws RangeError on invalid timezones.
 */
export function isValidTimezone(tz) {
  if (!tz || typeof tz !== "string" || !tz.trim()) {
    return false;
  }
  try {
    new Intl.DateTimeFormat(undefined, { timeZone: tz.trim() });
    return true;
  } catch {
    return false;
  }
}

/**
 * Detect creator's IANA timezone using browser Intl API.
 * Returns { timezone, isDetected, error }.
 * Never claims success if detection fails or returns an invalid timezone.
 */
export function detectUserTimezone() {
  try {
    if (
      typeof Intl === "undefined" ||
      typeof Intl.DateTimeFormat !== "function"
    ) {
      return {
        timezone: null,
        isDetected: false,
        error: "Intl API is not supported in this environment.",
      };
    }

    const resolved = Intl.DateTimeFormat().resolvedOptions().timeZone;
    if (!resolved || !isValidTimezone(resolved)) {
      return {
        timezone: null,
        isDetected: false,
        error: `Detected timezone '${resolved}' is not a valid IANA identifier.`,
      };
    }

    return {
      timezone: resolved,
      isDetected: true,
      error: null,
    };
  } catch (err) {
    return {
      timezone: null,
      isDetected: false,
      error: err.message || "Failed to resolve browser timezone.",
    };
  }
}

/**
 * Calculate current UTC offset in format: UTC±HH:MM and offset in minutes.
 */
export function formatTimezoneOffset(tz) {
  try {
    const now = new Date();
    const utcDate = new Date(now.toLocaleString("en-US", { timeZone: "UTC" }));
    const tzDate = new Date(now.toLocaleString("en-US", { timeZone: tz }));
    const diffMinutes = Math.round((tzDate - utcDate) / 60000);
    const sign = diffMinutes >= 0 ? "+" : "-";
    const absMin = Math.abs(diffMinutes);
    const hours = String(Math.floor(absMin / 60)).padStart(2, "0");
    const mins = String(absMin % 60).padStart(2, "0");
    return {
      offsetStr: `UTC${sign}${hours}:${mins}`,
      offsetMinutes: diffMinutes,
    };
  } catch {
    return {
      offsetStr: "UTC+00:00",
      offsetMinutes: 0,
    };
  }
}

/**
 * Split IANA identifier into clean city, region, and formatted display label.
 */
export function parseTimezoneLabel(tz) {
  const parts = tz.split("/");
  const city = (parts[parts.length - 1] || tz).replace(/_/g, " ");
  const region = parts.length > 1 ? parts[0].replace(/_/g, " ") : "Global";
  const { offsetStr, offsetMinutes } = formatTimezoneOffset(tz);

  return {
    value: tz,
    city,
    region,
    offsetStr,
    offsetMinutes,
    displayLabel: `(${offsetStr}) ${tz.replace(/_/g, " ")}`,
  };
}

let cachedTimezoneList = null;

/**
 * Retrieve all supported IANA timezones, ensuring popular aliases
 * (such as Asia/Kolkata and UTC) are present and sorted.
 */
export function getAllTimezones() {
  if (cachedTimezoneList) {
    return cachedTimezoneList;
  }

  let rawList;
  if (typeof Intl !== "undefined" && typeof Intl.supportedValuesOf === "function") {
    try {
      rawList = Intl.supportedValuesOf("timeZone");
    } catch {
      rawList = FALLBACK_TIMEZONES;
    }
  } else {
    rawList = FALLBACK_TIMEZONES;
  }

  // Ensure key aliases and popular timezones are present
  const mergedSet = new Set([...rawList, ...POPULAR_TIMEZONES, "Asia/Kolkata", "UTC"]);
  const validZones = Array.from(mergedSet).filter((z) => isValidTimezone(z));

  cachedTimezoneList = validZones.map(parseTimezoneLabel);
  return cachedTimezoneList;
}
