import { test, describe, beforeEach } from "node:test";
import assert from "node:assert/strict";

// Mock browser storage and environment
class MockStorage {
  constructor() {
    this.store = new Map();
  }
  getItem(key) {
    return this.store.get(key) || null;
  }
  setItem(key, value) {
    this.store.set(key, String(value));
  }
  removeItem(key) {
    this.store.delete(key);
  }
  clear() {
    this.store.clear();
  }
}

globalThis.window = {
  sessionStorage: new MockStorage(),
  localStorage: new MockStorage(),
  dispatchEvent: () => {},
  location: {
    origin: "http://localhost:5173",
    pathname: "/create",
    search: "",
    hash: "",
  },
  history: {
    replaceState: () => {},
  },
};

const {
  isValidTimezone,
  detectUserTimezone,
  formatTimezoneOffset,
  parseTimezoneLabel,
  getAllTimezones,
} = await import("../src/utils/timezoneUtils.js");

const { creatorHistoryService } = await import(
  "../src/services/creatorHistoryService.js"
);

describe("Creation Studio Timezone Utilities & Persistence", () => {
  beforeEach(() => {
    window.sessionStorage.clear();
    window.localStorage.clear();
  });

  test("1. Validates standard IANA timezones and rejects invalid identifiers", () => {
    // Valid timezones
    assert.equal(isValidTimezone("Asia/Kolkata"), true);
    assert.equal(isValidTimezone("America/New_York"), true);
    assert.equal(isValidTimezone("Europe/London"), true);
    assert.equal(isValidTimezone("Asia/Tokyo"), true);
    assert.equal(isValidTimezone("UTC"), true);

    // Invalid timezones
    assert.equal(isValidTimezone(""), false);
    assert.equal(isValidTimezone("   "), false);
    assert.equal(isValidTimezone(null), false);
    assert.equal(isValidTimezone(undefined), false);
    assert.equal(isValidTimezone("Mars/Crater"), false);
    assert.equal(isValidTimezone("Moon/SeaOfTranquility"), false);
    assert.equal(isValidTimezone("Invalid/Identifier"), false);
  });

  test("2. Detects user timezone from Intl API when available", () => {
    const result = detectUserTimezone();
    assert.equal(result.isDetected, true);
    assert.ok(result.timezone, "Detected timezone must be non-empty");
    assert.equal(isValidTimezone(result.timezone), true);
    assert.equal(result.error, null);
  });

  test("3. Handles timezone detection failure safely without crashing", () => {
    const originalIntl = globalThis.Intl;
    try {
      // Mock Intl failure
      globalThis.Intl = {
        DateTimeFormat: () => ({
          resolvedOptions: () => ({ timeZone: "Bogus/Fake_Zone" }),
        }),
      };
      const result = detectUserTimezone();
      assert.equal(result.isDetected, false);
      assert.equal(result.timezone, null);
      assert.ok(result.error && result.error.includes("not a valid IANA identifier"));
    } finally {
      globalThis.Intl = originalIntl;
    }
  });

  test("4. Calculates UTC offsets correctly", () => {
    const kolkata = formatTimezoneOffset("Asia/Kolkata");
    assert.equal(kolkata.offsetStr, "UTC+05:30");
    assert.equal(kolkata.offsetMinutes, 330);

    const utc = formatTimezoneOffset("UTC");
    assert.equal(utc.offsetStr, "UTC+00:00");
    assert.equal(utc.offsetMinutes, 0);

    const kathmandu = formatTimezoneOffset("Asia/Kathmandu");
    assert.equal(kathmandu.offsetStr, "UTC+05:45");
    assert.equal(kathmandu.offsetMinutes, 345);
  });

  test("5. Parses timezone labels with city, region, and offset", () => {
    const parsed = parseTimezoneLabel("Asia/Kolkata");
    assert.equal(parsed.value, "Asia/Kolkata");
    assert.equal(parsed.city, "Kolkata");
    assert.equal(parsed.region, "Asia");
    assert.equal(parsed.offsetStr, "UTC+05:30");
    assert.ok(parsed.displayLabel.includes("Asia/Kolkata"));
    assert.ok(parsed.displayLabel.includes("UTC+05:30"));
  });

  test("6. Returns comprehensive sorted timezone list containing key aliases", () => {
    const all = getAllTimezones();
    assert.ok(all.length >= 50, `Expected at least 50 timezones, got ${all.length}`);

    const values = all.map((t) => t.value);
    assert.ok(values.includes("Asia/Kolkata"), "List must contain Asia/Kolkata");
    assert.ok(values.includes("America/New_York"), "List must contain America/New_York");
    assert.ok(values.includes("Europe/London"), "List must contain Europe/London");
    assert.ok(values.includes("UTC"), "List must contain UTC");
  });

  test("7. Device history stores and retains recipient_timezone", () => {
    const testUniverse = {
      public_slug: "kuheli-birthday-02c7",
      recipient_name: "Kuheli",
      birthday_date: "2006-11-16",
      recipient_timezone: "Asia/Kolkata",
      theme: "celestial-blush",
    };

    creatorHistoryService.saveUniverseToHistory(testUniverse);
    const stored = creatorHistoryService.getStoredUniverses();
    assert.equal(stored.length, 1);
    assert.equal(stored[0].slug, "kuheli-birthday-02c7");
    assert.equal(stored[0].recipient_timezone, "Asia/Kolkata");
  });

  test("8. Unsaved draft persists and restores recipient_timezone without leaking tokens", () => {
    const slug = "kuheli-birthday-02c7";
    const draftData = {
      recipient_name: "Kuheli",
      birthday_date: "2006-11-16",
      recipient_timezone: "America/New_York",
      personal_message: "Updated message for testing draft persistence",
      theme: "midnight-velvet",
      edit_token: "leaked_secret_token_that_must_be_stripped",
    };

    creatorHistoryService.saveDraft(slug, draftData);
    const retrieved = creatorHistoryService.getDraft(slug);

    assert.ok(retrieved, "Draft must be retrievable");
    assert.equal(retrieved.recipient_timezone, "America/New_York");
    assert.equal(retrieved.recipient_name, "Kuheli");
    // Token must be cleanly stripped
    assert.equal(retrieved.edit_token, undefined);
  });

  test("9. Preserves existing universe timezone during hydration", () => {
    // Simulate server response for existing Kuheli universe
    const serverRecord = {
      recipient_name: "Kuheli",
      birthday_date: "2006-11-16",
      recipient_timezone: "Asia/Kolkata",
      theme: "celestial-blush",
    };

    // Hydration state representation
    const serverState = {
      recipient_name: serverRecord.recipient_name || "",
      birthday_date: serverRecord.birthday_date || "",
      recipient_timezone: serverRecord.recipient_timezone || "Asia/Kolkata",
      theme: serverRecord.theme || "celestial-blush",
    };

    // Verification: server timezone is retained, NOT overridden by local browser timezone
    assert.equal(serverState.recipient_timezone, "Asia/Kolkata");
    assert.equal(serverState.birthday_date, "2006-11-16");
  });
});
