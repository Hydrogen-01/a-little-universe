/**
 * Pure Birthday Countdown Calculation Engine
 *
 * Implements recipient-timezone-aware annual birthday recurrence,
 * accurate midnight celebration state, February 29 leap-year handling,
 * and DST-safe countdown mathematics.
 */

/**
 * Check if a calendar year is a leap year in the Gregorian calendar.
 */
export function isLeapYear(year) {
  return (year % 4 === 0 && year % 100 !== 0) || (year % 400 === 0);
}

/**
 * Extract zoned calendar date and time parts for an instant in a target IANA timezone.
 * Returns { year, month, day, hour, minute, second }
 */
export function getZonedParts(date, timeZone) {
  const formatter = new Intl.DateTimeFormat("en-US", {
    timeZone,
    year: "numeric",
    month: "numeric",
    day: "numeric",
    hour: "numeric",
    minute: "numeric",
    second: "numeric",
    hour12: false,
  });
  const parts = formatter.formatToParts(date);
  const map = {};
  for (const p of parts) {
    if (p.type !== "literal") {
      map[p.type] = parseInt(p.value, 10);
    }
  }
  // Some JavaScript engines return 24 for midnight in hour12: false
  if (map.hour === 24) {
    map.hour = 0;
  }
  return map;
}

/**
 * Resolve the exact UTC Date corresponding to a local calendar date and time
 * in a target IANA timezone (handles DST transitions and arbitrary offsets).
 */
export function getTargetInstantInTimezone(
  year,
  month,
  day,
  hour = 0,
  minute = 0,
  second = 0,
  timeZone
) {
  let utcGuess = Date.UTC(year, month - 1, day, hour, minute, second);
  for (let i = 0; i < 4; i++) {
    const zoned = getZonedParts(new Date(utcGuess), timeZone);
    const zonedAsUtc = Date.UTC(
      zoned.year,
      zoned.month - 1,
      zoned.day,
      zoned.hour,
      zoned.minute,
      zoned.second
    );
    const targetAsUtc = Date.UTC(year, month - 1, day, hour, minute, second);
    const diff = targetAsUtc - zonedAsUtc;
    if (diff === 0) break;
    utcGuess += diff;
  }
  return new Date(utcGuess);
}

/**
 * Resolve the celebrated calendar month and day for a given year.
 * Rule: February 29 birthdays celebrate on March 1 in non-leap years.
 */
export function getCelebrationDateForYear(birthMonth, birthDay, targetYear) {
  if (birthMonth === 2 && birthDay === 29) {
    if (isLeapYear(targetYear)) {
      return { month: 2, day: 29 };
    }
    return { month: 3, day: 1 };
  }
  return { month: birthMonth, day: birthDay };
}

/**
 * Format a calendar date string (YYYY-MM-DD) into a human-readable string
 * without visitor timezone shifting.
 */
export function formatCalendarDate(
  birthdayDateStr,
  options = { month: "long", day: "numeric", year: "numeric" }
) {
  if (!birthdayDateStr) return "";
  const clean = String(birthdayDateStr).slice(0, 10);
  const match = clean.match(/^(\d{4})-(\d{2})-(\d{2})$/);
  if (!match) return birthdayDateStr;
  const year = parseInt(match[1], 10);
  const month = parseInt(match[2], 10);
  const day = parseInt(match[3], 10);
  const utcDate = new Date(Date.UTC(year, month - 1, day, 12, 0, 0));
  return utcDate.toLocaleDateString("en-US", { ...options, timeZone: "UTC" });
}

/**
 * Calculate the pure birthday countdown state.
 *
 * @param {Object} params
 * @param {string|Date} params.birthdayDate - The historical birth date (e.g. "1972-02-10" or "2006-11-16")
 * @param {string} params.recipientTimezone - The recipient's IANA timezone (e.g. "Asia/Kolkata")
 * @param {Date|string|number} [params.currentInstant=new Date()] - The current instant (injectable for testing)
 *
 * @returns {Object} Countdown calculation result:
 *   - state: "upcoming" | "today" | "invalid"
 *   - isBirthdayToday: boolean
 *   - timeRemaining: { days, hours, minutes, seconds, totalMs }
 *   - nextBirthdayDate: string (YYYY-MM-DD)
 *   - targetBirthdayInstant: Date | null
 *   - recipientTimezone: string
 *   - error?: string
 */
export function calculateBirthdayCountdown({
  birthdayDate,
  recipientTimezone,
  currentInstant = new Date(),
}) {
  const invalidResult = (errorMsg) => ({
    state: "invalid",
    isBirthdayToday: false,
    timeRemaining: { days: 0, hours: 0, minutes: 0, seconds: 0, totalMs: 0 },
    nextBirthdayDate: "",
    targetBirthdayInstant: null,
    recipientTimezone: recipientTimezone || "",
    error: errorMsg,
  });

  if (!birthdayDate) {
    return invalidResult("Birthday date is required.");
  }
  if (!recipientTimezone || typeof recipientTimezone !== "string" || !recipientTimezone.trim()) {
    return invalidResult("Recipient timezone is required.");
  }

  const tz = recipientTimezone.trim();
  try {
    new Intl.DateTimeFormat(undefined, { timeZone: tz });
  } catch {
    return invalidResult(`Invalid IANA timezone identifier: '${tz}'.`);
  }

  const dateStr =
    birthdayDate instanceof Date
      ? birthdayDate.toISOString().slice(0, 10)
      : String(birthdayDate).trim().slice(0, 10);

  const match = dateStr.match(/^(\d{4})-(\d{2})-(\d{2})$/);
  if (!match) {
    return invalidResult(`Invalid birthday date format '${dateStr}'. Expected YYYY-MM-DD.`);
  }

  const birthYear = parseInt(match[1], 10);
  const birthMonth = parseInt(match[2], 10);
  const birthDay = parseInt(match[3], 10);

  if (
    birthYear < 1900 ||
    birthYear > 2200 ||
    birthMonth < 1 ||
    birthMonth > 12 ||
    birthDay < 1 ||
    birthDay > 31
  ) {
    return invalidResult("Birthday date values are out of range.");
  }

  // Handle Feb 29 birth validation (must be a valid leap year)
  if (birthMonth === 2 && birthDay === 29 && !isLeapYear(birthYear)) {
    return invalidResult(`Year ${birthYear} is not a leap year. February 29 is invalid.`);
  }

  const now = new Date(currentInstant);
  if (isNaN(now.getTime())) {
    return invalidResult("Invalid current instant provided.");
  }

  // Get current calendar date in the recipient's timezone
  const currentZoned = getZonedParts(now, tz);
  const curYear = currentZoned.year;
  const curMonth = currentZoned.month;
  const curDay = currentZoned.day;

  // Determine the celebration date for the recipient's current calendar year
  const thisYearDate = getCelebrationDateForYear(birthMonth, birthDay, curYear);

  // 1. Check if TODAY is the birthday in the recipient's timezone
  if (curMonth === thisYearDate.month && curDay === thisYearDate.day) {
    // Celebration begins at 00:00:00 and ends at tomorrow's midnight in recipient timezone
    const tomorrowInstant = new Date(now.getTime() + 24 * 60 * 60 * 1000);
    const tomorrowZoned = getZonedParts(tomorrowInstant, tz);
    const birthdayEndInstant = getTargetInstantInTimezone(
      tomorrowZoned.year,
      tomorrowZoned.month,
      tomorrowZoned.day,
      0,
      0,
      0,
      tz
    );
    const celebrationRemainingMs = Math.max(0, birthdayEndInstant.getTime() - now.getTime());

    const nextDateFormatted = `${curYear}-${String(thisYearDate.month).padStart(2, "0")}-${String(
      thisYearDate.day
    ).padStart(2, "0")}`;

    return {
      state: "today",
      isBirthdayToday: true,
      nextBirthdayDate: nextDateFormatted,
      targetBirthdayInstant: getTargetInstantInTimezone(
        curYear,
        thisYearDate.month,
        thisYearDate.day,
        0,
        0,
        0,
        tz
      ),
      timeRemaining: {
        totalMs: celebrationRemainingMs,
        days: 0,
        hours: Math.floor((celebrationRemainingMs / (1000 * 60 * 60)) % 24),
        minutes: Math.floor((celebrationRemainingMs / (1000 * 60)) % 60),
        seconds: Math.floor((celebrationRemainingMs / 1000) % 60),
      },
      recipientTimezone: tz,
    };
  }

  // 2. Not today: Determine whether birthday is upcoming this year or next year
  let targetYear = curYear;
  if (
    curMonth > thisYearDate.month ||
    (curMonth === thisYearDate.month && curDay > thisYearDate.day)
  ) {
    // Birthday has already passed in the recipient's timezone this year -> calculate next annual occurrence
    targetYear = curYear + 1;
  }

  const targetDate = getCelebrationDateForYear(birthMonth, birthDay, targetYear);
  const targetBirthdayInstant = getTargetInstantInTimezone(
    targetYear,
    targetDate.month,
    targetDate.day,
    0,
    0,
    0,
    tz
  );

  let totalMs = targetBirthdayInstant.getTime() - now.getTime();

  // Edge case safety: if clock ticked exactly into midnight, clamp or re-evaluate
  if (totalMs < 0) {
    totalMs = 0;
  }

  const seconds = Math.floor((totalMs / 1000) % 60);
  const minutes = Math.floor((totalMs / (1000 * 60)) % 60);
  const hours = Math.floor((totalMs / (1000 * 60 * 60)) % 24);
  const days = Math.floor(totalMs / (1000 * 60 * 60 * 24));

  const targetFormatted = `${targetYear}-${String(targetDate.month).padStart(2, "0")}-${String(
    targetDate.day
  ).padStart(2, "0")}`;

  return {
    state: "upcoming",
    isBirthdayToday: false,
    nextBirthdayDate: targetFormatted,
    targetBirthdayInstant,
    timeRemaining: {
      totalMs,
      days,
      hours,
      minutes,
      seconds,
    },
    recipientTimezone: tz,
  };
}
