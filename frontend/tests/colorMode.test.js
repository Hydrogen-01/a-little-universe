import { describe, it } from "node:test";
import assert from "node:assert/strict";
import {
  COLOR_MODES,
  normalizeColorMode,
  resolveColorTheme,
  getNextColorMode,
} from "../src/utils/colorMode.js";

describe("colorMode utilities (Light / Dark / System)", () => {
  it("normalizes unknown or missing values safely to system", () => {
    assert.equal(normalizeColorMode("light"), "light");
    assert.equal(normalizeColorMode("dark"), "dark");
    assert.equal(normalizeColorMode("system"), "system");
    assert.equal(normalizeColorMode("invalid"), "system");
    assert.equal(normalizeColorMode(null), "system");
    assert.equal(normalizeColorMode(undefined), "system");
  });

  it("resolves system mode dynamically from OS preference", () => {
    assert.equal(resolveColorTheme("system", false), "light");
    assert.equal(resolveColorTheme("system", true), "dark");
  });

  it("honors explicit light and dark overrides regardless of system preference", () => {
    assert.equal(resolveColorTheme("light", true), "light");
    assert.equal(resolveColorTheme("light", false), "light");
    assert.equal(resolveColorTheme("dark", false), "dark");
    assert.equal(resolveColorTheme("dark", true), "dark");
  });

  it("cycles cleanly through system -> light -> dark -> system", () => {
    assert.deepEqual(COLOR_MODES, ["system", "light", "dark"]);
    assert.equal(getNextColorMode("system"), "light");
    assert.equal(getNextColorMode("light"), "dark");
    assert.equal(getNextColorMode("dark"), "system");
    assert.equal(getNextColorMode("bogus"), "light");
  });
});
