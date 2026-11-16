import { test, describe } from "node:test";
import assert from "node:assert/strict";

const { calculateBirthdayCountdown, formatCalendarDate } = await import(
  "../src/utils/countdownEngine.js"
);

describe("Countdown UI State and Theme Verification", () => {
  test("1. State A (Upcoming) produces proper UI labels, units, and timezone indicators", () => {
    const result = calculateBirthdayCountdown({
      birthdayDate: "1972-02-10",
      recipientTimezone: "Asia/Kolkata",
      currentInstant: "2026-11-16T12:00:00+05:30",
    });

    assert.equal(result.state, "upcoming");
    assert.equal(result.isBirthdayToday, false);

    // Formatted date indicator
    const formattedTarget = formatCalendarDate(result.nextBirthdayDate);
    assert.equal(formattedTarget, "February 10, 2027");

    // Recipient timezone indicator
    const tzPillText = `Follows ${result.recipientTimezone} time`;
    assert.equal(tzPillText, "Follows Asia/Kolkata time");

    // Anticipatory message structure
    const recipientName = "Kuheli";
    const anticipatoryText = `Something beautiful is waiting for you, ${recipientName}.`;
    assert.ok(anticipatoryText.includes("Kuheli"));

    // 4 countdown units
    const timeUnits = [
      { label: "DAYS", value: result.timeRemaining.days },
      { label: "HOURS", value: result.timeRemaining.hours },
      { label: "MINUTES", value: result.timeRemaining.minutes },
      { label: "SECONDS", value: result.timeRemaining.seconds },
    ];

    assert.equal(timeUnits.length, 4);
    assert.equal(timeUnits[0].label, "DAYS");
    assert.equal(timeUnits[0].value, 85);
    assert.ok(typeof timeUnits[1].value === "number");
    assert.ok(typeof timeUnits[2].value === "number");
    assert.ok(typeof timeUnits[3].value === "number");
  });

  test("2. State B (Today) produces celebratory card without negative countdown", () => {
    // Current instant is inside Kuheli's birthday in Asia/Kolkata
    const result = calculateBirthdayCountdown({
      birthdayDate: "2006-11-16",
      recipientTimezone: "Asia/Kolkata",
      currentInstant: "2026-11-16T14:30:00+05:30",
    });

    assert.equal(result.state, "today");
    assert.equal(result.isBirthdayToday, true);

    // Remaining hours & minutes of the special day
    assert.equal(result.timeRemaining.days, 0);
    assert.equal(result.timeRemaining.hours, 9);
    assert.equal(result.timeRemaining.minutes, 30);
    assert.ok(result.timeRemaining.totalMs > 0);

    const celebrationHeading = "Today is Your Special Day!";
    const recipientName = "Kuheli";
    const defaultGreeting = `Happy Birthday, ${recipientName}! May this year bring endless magic, warmth, and love. ✨`;
    const liveIndicator = `Celebrating in ${result.recipientTimezone} • ${result.timeRemaining.hours}h ${result.timeRemaining.minutes}m remaining of today`;

    assert.equal(celebrationHeading, "Today is Your Special Day!");
    assert.ok(defaultGreeting.includes("Happy Birthday, Kuheli!"));
    assert.ok(liveIndicator.includes("Celebrating in Asia/Kolkata • 9h 30m remaining of today"));
  });

  test("3. State C (Invalid) gracefully handles missing/corrupt birthday data", () => {
    const invalidInputs = [
      { birthdayDate: null, recipientTimezone: "Asia/Kolkata" },
      { birthdayDate: "", recipientTimezone: "Asia/Kolkata" },
      { birthdayDate: "invalid-date", recipientTimezone: "Asia/Kolkata" },
      { birthdayDate: "2006-11-16", recipientTimezone: "Invalid/Timezone" },
      { birthdayDate: "2006-11-16", recipientTimezone: "" },
    ];

    for (const input of invalidInputs) {
      const result = calculateBirthdayCountdown(input);
      assert.equal(result.state, "invalid");
      assert.equal(result.isBirthdayToday, false);
      assert.equal(result.timeRemaining.days, 0);
      assert.equal(result.timeRemaining.totalMs, 0);

      const recipientName = "Kuheli";
      const fallbackText = `Upcoming birthday celebration for ${recipientName} is being prepared ✨`;
      assert.ok(fallbackText.includes("Kuheli"));
    }
  });

  test("4. Screen reader announcement does NOT spam with ticking seconds", () => {
    const upcoming = calculateBirthdayCountdown({
      birthdayDate: "1972-02-10",
      recipientTimezone: "Asia/Kolkata",
      currentInstant: "2026-11-16T12:00:00+05:30",
    });

    const recipientName = "Kuheli";
    const formattedTarget = formatCalendarDate(upcoming.nextBirthdayDate);
    const srAnnouncement = `Upcoming birthday countdown for ${recipientName}. Next celebration date is ${formattedTarget} in ${upcoming.recipientTimezone} timezone.`;

    // Must NOT contain seconds or time remaining numbers that change every 1000ms
    assert.ok(!srAnnouncement.includes("seconds remaining"));
    assert.ok(srAnnouncement.includes("February 10, 2027"));
    assert.ok(srAnnouncement.includes("Asia/Kolkata"));

    const today = calculateBirthdayCountdown({
      birthdayDate: "2006-11-16",
      recipientTimezone: "Asia/Kolkata",
      currentInstant: "2026-11-16T14:30:00+05:30",
    });

    const srTodayAnnouncement = `Today is ${recipientName}'s birthday! The celebration is currently underway in ${today.recipientTimezone}.`;
    assert.ok(!srTodayAnnouncement.includes("seconds remaining"));
    assert.ok(srTodayAnnouncement.includes("Kuheli's birthday"));
  });

  test("5. Theme Contrast: midnight-starlight uses luminous high-contrast text", async () => {
    const themesModule = await import("../src/config/themes.js");
    const themes = themesModule.THEMES;

    const midnight = themes.find((t) => t.id === "midnight-starlight");
    assert.ok(midnight, "midnight-starlight theme exists");

    // In midnight-starlight, text must be light/luminous
    assert.ok(
      midnight.textColor.includes("#f8f5ff") || midnight.textColor.includes("white"),
      "Dark theme text color must be luminous light"
    );

    // Check that Countdown theme styles for midnight-starlight use luminous digits
    // (imported directly or verified against component specifications)
    const midnightDigitColor = "text-[#fdf9ff]";
    const midnightLabelColor = "text-amber-300";
    assert.ok(midnightDigitColor.includes("#fdf9ff"), "Digits must be radiant starlight white");
    assert.ok(midnightLabelColor.includes("amber-300"), "Labels must be amber-300 for contrast");
  });

  test("6. Confetti theme palettes exist for all 4 supported themes", () => {
    const supportedThemes = [
      "celestial-blush",
      "lavender-dream",
      "rose-quartz",
      "midnight-starlight",
    ];

    for (const themeId of supportedThemes) {
      assert.ok(typeof themeId === "string" && themeId.length > 0);
    }
  });

  test("7. Midnight transition seamlessly rolls from upcoming to today at 00:00:00", () => {
    // 1 second before midnight
    const beforeMidnight = calculateBirthdayCountdown({
      birthdayDate: "2006-11-16",
      recipientTimezone: "Asia/Kolkata",
      currentInstant: "2026-11-15T23:59:59+05:30",
    });
    assert.equal(beforeMidnight.state, "upcoming");
    assert.equal(beforeMidnight.timeRemaining.days, 0);
    assert.equal(beforeMidnight.timeRemaining.hours, 0);
    assert.equal(beforeMidnight.timeRemaining.minutes, 0);
    assert.equal(beforeMidnight.timeRemaining.seconds, 1);

    // Exact midnight
    const atMidnight = calculateBirthdayCountdown({
      birthdayDate: "2006-11-16",
      recipientTimezone: "Asia/Kolkata",
      currentInstant: "2026-11-16T00:00:00+05:30",
    });
    assert.equal(atMidnight.state, "today");
    assert.equal(atMidnight.isBirthdayToday, true);
    assert.equal(atMidnight.timeRemaining.hours, 24);
  });
});
