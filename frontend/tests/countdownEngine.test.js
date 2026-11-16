import { test, describe } from "node:test";
import assert from "node:assert/strict";

const {
  isLeapYear,
  getZonedParts,
  getTargetInstantInTimezone,
  getCelebrationDateForYear,
  formatCalendarDate,
  calculateBirthdayCountdown,
} = await import("../src/utils/countdownEngine.js");

describe("Birthday Countdown Calculation Engine", () => {
  test("1. CRITICAL REGRESSION: November 16, 2026 with February 10, 1972 birthday is UPCOMING (not today)", () => {
    // Current date: November 16, 2026
    // Recipient birthday: February 10, 1972
    // Recipient timezone: Asia/Kolkata
    const result = calculateBirthdayCountdown({
      birthdayDate: "1972-02-10",
      recipientTimezone: "Asia/Kolkata",
      currentInstant: "2026-11-16T12:00:00+05:30",
    });

    assert.equal(result.state, "upcoming");
    assert.equal(result.isBirthdayToday, false);
    assert.equal(result.nextBirthdayDate, "2027-02-10");
    assert.equal(result.timeRemaining.days, 85);
    assert.ok(result.timeRemaining.totalMs > 0);
  });

  test("2. Birthday upcoming in the same calendar year counts down to this year's date", () => {
    // Current: June 1, 2026
    // Birthday: November 16, 2006
    const result = calculateBirthdayCountdown({
      birthdayDate: "2006-11-16",
      recipientTimezone: "Asia/Kolkata",
      currentInstant: "2026-06-01T00:00:00+05:30",
    });

    assert.equal(result.state, "upcoming");
    assert.equal(result.isBirthdayToday, false);
    assert.equal(result.nextBirthdayDate, "2026-11-16");
    assert.equal(result.timeRemaining.days, 168);
  });

  test("3. Day before birthday countdown displays accurate hours, minutes, and seconds", () => {
    // Current: Nov 15, 2026 at 12:00:00 IST
    // Birthday: Nov 16, 2006
    const result = calculateBirthdayCountdown({
      birthdayDate: "2006-11-16",
      recipientTimezone: "Asia/Kolkata",
      currentInstant: "2026-11-15T12:00:00+05:30",
    });

    assert.equal(result.state, "upcoming");
    assert.equal(result.timeRemaining.days, 0);
    assert.equal(result.timeRemaining.hours, 12);
    assert.equal(result.timeRemaining.minutes, 0);
    assert.equal(result.timeRemaining.seconds, 0);
  });

  test("4. Immediately before midnight (1 second remaining) evaluates as upcoming", () => {
    // Current: Nov 15, 2026 at 23:59:59 IST
    // Birthday: Nov 16, 2006
    const result = calculateBirthdayCountdown({
      birthdayDate: "2006-11-16",
      recipientTimezone: "Asia/Kolkata",
      currentInstant: "2026-11-15T23:59:59+05:30",
    });

    assert.equal(result.state, "upcoming");
    assert.equal(result.timeRemaining.days, 0);
    assert.equal(result.timeRemaining.hours, 0);
    assert.equal(result.timeRemaining.minutes, 0);
    assert.equal(result.timeRemaining.seconds, 1);
  });

  test("5. Birthday at exact recipient midnight (00:00:00) activates celebration state", () => {
    // Current: Nov 16, 2026 at 00:00:00 IST
    // Birthday: Nov 16, 2006
    const result = calculateBirthdayCountdown({
      birthdayDate: "2006-11-16",
      recipientTimezone: "Asia/Kolkata",
      currentInstant: "2026-11-16T00:00:00+05:30",
    });

    assert.equal(result.state, "today");
    assert.equal(result.isBirthdayToday, true);
    assert.equal(result.nextBirthdayDate, "2026-11-16");
  });

  test("6. Birthday celebration remains active throughout the 24-hour birthday window", () => {
    // Current: Nov 16, 2026 at 18:30:00 IST
    // Birthday: Nov 16, 2006
    const result = calculateBirthdayCountdown({
      birthdayDate: "2006-11-16",
      recipientTimezone: "Asia/Kolkata",
      currentInstant: "2026-11-16T18:30:00+05:30",
    });

    assert.equal(result.state, "today");
    assert.equal(result.isBirthdayToday, true);
    assert.equal(result.timeRemaining.hours, 5);
    assert.equal(result.timeRemaining.minutes, 30);
  });

  test("7. Immediately after midnight (day after birthday) rolls over to next annual occurrence", () => {
    // Current: Nov 17, 2026 at 00:00:01 IST
    // Birthday: Nov 16, 2006
    const result = calculateBirthdayCountdown({
      birthdayDate: "2006-11-16",
      recipientTimezone: "Asia/Kolkata",
      currentInstant: "2026-11-17T00:00:01+05:30",
    });

    assert.equal(result.state, "upcoming");
    assert.equal(result.isBirthdayToday, false);
    assert.equal(result.nextBirthdayDate, "2027-11-16");
    assert.equal(result.timeRemaining.days, 363);
  });

  test("8. Visitor timezone independence: Recipient in Tokyo vs Visitor in Honolulu", () => {
    // Recipient is in Asia/Tokyo (UTC+9)
    // Recipient birthday is February 10
    // Instant: 2027-02-09T16:00:00Z
    // In Honolulu (UTC-10): Feb 9, 06:00:00
    // In Tokyo (UTC+9): Feb 10, 01:00:00 (recipient's birthday is active!)
    const result = calculateBirthdayCountdown({
      birthdayDate: "2000-02-10",
      recipientTimezone: "Asia/Tokyo",
      currentInstant: "2027-02-09T16:00:00Z",
    });

    assert.equal(result.state, "today");
    assert.equal(result.isBirthdayToday, true);
    assert.equal(result.nextBirthdayDate, "2027-02-10");

    // Later instant: 2027-02-10T16:00:00Z
    // In Honolulu: Feb 10, 06:00:00
    // In Tokyo: Feb 11, 01:00:00 (recipient's birthday is OVER in Tokyo)
    const resultAfter = calculateBirthdayCountdown({
      birthdayDate: "2000-02-10",
      recipientTimezone: "Asia/Tokyo",
      currentInstant: "2027-02-10T16:00:00Z",
    });

    assert.equal(resultAfter.state, "upcoming");
    assert.equal(resultAfter.isBirthdayToday, false);
    assert.equal(resultAfter.nextBirthdayDate, "2028-02-10");
  });

  test("9. February 29 leap-year rule: Celebrated on March 1 in non-leap year (2027)", () => {
    // Birth: 2004-02-29
    // Year: 2027 (non-leap)
    const resultUpcoming = calculateBirthdayCountdown({
      birthdayDate: "2004-02-29",
      recipientTimezone: "Asia/Kolkata",
      currentInstant: "2027-01-15T12:00:00+05:30",
    });

    assert.equal(resultUpcoming.nextBirthdayDate, "2027-03-01");

    // On March 1, 2027 in non-leap year -> is today!
    const resultToday = calculateBirthdayCountdown({
      birthdayDate: "2004-02-29",
      recipientTimezone: "Asia/Kolkata",
      currentInstant: "2027-03-01T12:00:00+05:30",
    });

    assert.equal(resultToday.state, "today");
    assert.equal(resultToday.isBirthdayToday, true);
    assert.equal(resultToday.nextBirthdayDate, "2027-03-01");
  });

  test("10. February 29 leap-year rule: Celebrated on February 29 in leap year (2028)", () => {
    // Birth: 2004-02-29
    // Year: 2028 (leap year)
    const resultUpcoming = calculateBirthdayCountdown({
      birthdayDate: "2004-02-29",
      recipientTimezone: "Asia/Kolkata",
      currentInstant: "2028-01-15T12:00:00+05:30",
    });

    assert.equal(resultUpcoming.nextBirthdayDate, "2028-02-29");

    // On February 29, 2028 in leap year -> is today!
    const resultToday = calculateBirthdayCountdown({
      birthdayDate: "2004-02-29",
      recipientTimezone: "Asia/Kolkata",
      currentInstant: "2028-02-29T12:00:00+05:30",
    });

    assert.equal(resultToday.state, "today");
    assert.equal(resultToday.isBirthdayToday, true);
    assert.equal(resultToday.nextBirthdayDate, "2028-02-29");
  });

  test("11. Handles Daylight Saving Time (DST) spring-forward transitions with exact physical hours", () => {
    // America/New_York spring-forward 2027 is on March 14 (at 02:00 -> 03:00, 23-hour day)
    // Target Birthday: March 15, 2027 00:00:00 EDT
    // Current Instant: March 13, 2027 12:00:00 EST
    const result = calculateBirthdayCountdown({
      birthdayDate: "2000-03-15",
      recipientTimezone: "America/New_York",
      currentInstant: "2027-03-13T17:00:00Z", // 12:00 EST
    });

    assert.equal(result.state, "upcoming");
    assert.equal(result.nextBirthdayDate, "2027-03-15");
    // 35 physical hours elapsed = 1 day + 11 hours
    assert.equal(result.timeRemaining.days, 1);
    assert.equal(result.timeRemaining.hours, 11);
    assert.equal(result.timeRemaining.totalMs, 35 * 60 * 60 * 1000);
  });

  test("12. Handles Daylight Saving Time (DST) fall-back transitions with exact physical hours", () => {
    // America/New_York fall-back 2027 is on November 7 (at 02:00 -> 01:00, 25-hour day)
    // Target Birthday: November 8, 2027 00:00:00 EST
    // Current Instant: November 6, 2027 12:00:00 EDT
    const result = calculateBirthdayCountdown({
      birthdayDate: "2000-11-08",
      recipientTimezone: "America/New_York",
      currentInstant: "2027-11-06T16:00:00Z", // 12:00 EDT
    });

    assert.equal(result.state, "upcoming");
    assert.equal(result.nextBirthdayDate, "2027-11-08");
    // 37 physical hours elapsed = 1 day + 13 hours
    assert.equal(result.timeRemaining.days, 1);
    assert.equal(result.timeRemaining.hours, 13);
    assert.equal(result.timeRemaining.totalMs, 37 * 60 * 60 * 1000);
  });

  test("13. Handles Year Boundary (New Year Birthday January 1)", () => {
    // Birthday: January 1
    // Current Instant: Dec 31, 2026 23:59:50 UTC
    const result = calculateBirthdayCountdown({
      birthdayDate: "2000-01-01",
      recipientTimezone: "UTC",
      currentInstant: "2026-12-31T23:59:50Z",
    });

    assert.equal(result.state, "upcoming");
    assert.equal(result.nextBirthdayDate, "2027-01-01");
    assert.equal(result.timeRemaining.seconds, 10);
    assert.equal(result.timeRemaining.minutes, 0);
    assert.equal(result.timeRemaining.hours, 0);
    assert.equal(result.timeRemaining.days, 0);

    // Strike midnight
    const resultMidnight = calculateBirthdayCountdown({
      birthdayDate: "2000-01-01",
      recipientTimezone: "UTC",
      currentInstant: "2027-01-01T00:00:00Z",
    });

    assert.equal(resultMidnight.state, "today");
    assert.equal(resultMidnight.isBirthdayToday, true);
  });

  test("14. Gracefully rejects invalid inputs without throwing", () => {
    // Missing birthday
    const noDate = calculateBirthdayCountdown({ birthdayDate: "", recipientTimezone: "UTC" });
    assert.equal(noDate.state, "invalid");
    assert.ok(noDate.error);

    // Missing timezone
    const noTz = calculateBirthdayCountdown({ birthdayDate: "2000-01-01", recipientTimezone: "" });
    assert.equal(noTz.state, "invalid");
    assert.ok(noTz.error);

    // Invalid IANA timezone
    const badTz = calculateBirthdayCountdown({ birthdayDate: "2000-01-01", recipientTimezone: "Mars/Crater" });
    assert.equal(badTz.state, "invalid");
    assert.ok(badTz.error.includes("Invalid IANA timezone identifier"));

    // Invalid date format
    const badDate = calculateBirthdayCountdown({ birthdayDate: "invalid-date", recipientTimezone: "UTC" });
    assert.equal(badDate.state, "invalid");

    // Out of range date
    const outOfRange = calculateBirthdayCountdown({ birthdayDate: "1850-01-01", recipientTimezone: "UTC" });
    assert.equal(outOfRange.state, "invalid");

    // Invalid Feb 29 on non-leap birth year
    const invalidLeapBirth = calculateBirthdayCountdown({ birthdayDate: "1900-02-29", recipientTimezone: "UTC" });
    assert.equal(invalidLeapBirth.state, "invalid");
  });

  test("15. formatCalendarDate formats date without visitor timezone shifting", () => {
    assert.equal(formatCalendarDate("2006-11-16"), "November 16, 2006");
    assert.equal(formatCalendarDate("1972-02-10"), "February 10, 1972");
    assert.equal(formatCalendarDate("2004-02-29"), "February 29, 2004");
  });

  test("16. Helper utilities: isLeapYear, getZonedParts, getTargetInstantInTimezone, getCelebrationDateForYear", () => {
    // Leap year rules
    assert.equal(isLeapYear(2024), true);
    assert.equal(isLeapYear(2026), false);
    assert.equal(isLeapYear(2000), true); // 400-year rule
    assert.equal(isLeapYear(1900), false); // 100-year rule

    // getZonedParts
    const parts = getZonedParts(new Date("2026-11-16T12:00:00Z"), "Asia/Kolkata");
    assert.equal(parts.year, 2026);
    assert.equal(parts.month, 11);
    assert.equal(parts.day, 16);
    assert.equal(parts.hour, 17);
    assert.equal(parts.minute, 30);

    // getTargetInstantInTimezone
    const instant = getTargetInstantInTimezone(2026, 11, 16, 0, 0, 0, "Asia/Kolkata");
    assert.equal(instant.toISOString(), "2026-11-15T18:30:00.000Z");

    // getCelebrationDateForYear
    assert.deepEqual(getCelebrationDateForYear(2, 29, 2028), { month: 2, day: 29 });
    assert.deepEqual(getCelebrationDateForYear(2, 29, 2027), { month: 3, day: 1 });
    assert.deepEqual(getCelebrationDateForYear(11, 16, 2026), { month: 11, day: 16 });
  });
});
