import { describe, it } from "node:test";
import assert from "node:assert/strict";
import {
  sanitizeShareUrl,
  buildBirthdayForwardMessage,
  buildForwardingLinks,
  canUseWebShare,
} from "../src/utils/messageForwarding.js";

describe("Countdown-End Message Forwarding Utilities", () => {
  it("1. sanitizeShareUrl allows http/https and rejects unsafe protocols", () => {
    assert.equal(
      sanitizeShareUrl("https://alittleuniverse.app/birthday/elena"),
      "https://alittleuniverse.app/birthday/elena"
    );
    assert.equal(
      sanitizeShareUrl("http://localhost:5173/birthday/test-slug"),
      "http://localhost:5173/birthday/test-slug"
    );
    assert.equal(sanitizeShareUrl("javascript:alert(1)"), "");
    assert.equal(sanitizeShareUrl("data:text/html,hi"), "");
    assert.equal(sanitizeShareUrl("not-a-url"), "");
    assert.equal(sanitizeShareUrl(""), "");
    assert.equal(sanitizeShareUrl(null), "");
  });

  it("2. buildBirthdayForwardMessage formats recipient, body, sender, and link cleanly", () => {
    const msg = buildBirthdayForwardMessage({
      recipientName: "Elena",
      senderName: "Julian",
      personalMessage: "Wishing you starlight and laughter always!",
      shareUrl: "https://alittleuniverse.app/birthday/elena",
    });

    assert.ok(msg.includes("Happy Birthday, Elena!"));
    assert.ok(msg.includes("Wishing you starlight and laughter always!"));
    assert.ok(msg.includes("With love, Julian"));
    assert.ok(msg.includes("https://alittleuniverse.app/birthday/elena"));
  });

  it("3. buildBirthdayForwardMessage provides warm defaults when optional fields are absent", () => {
    const msg = buildBirthdayForwardMessage({});
    assert.ok(msg.startsWith("Happy Birthday, you!"));
    assert.ok(msg.includes("Today is your special day"));
    assert.ok(!msg.includes("With love,"));
    assert.ok(!msg.includes("Open your birthday universe:"));
  });

  it("4. buildBirthdayForwardMessage truncates very long personal messages cleanly", () => {
    const longBody = "Happy birthday! ".repeat(40);
    const msg = buildBirthdayForwardMessage({
      recipientName: "Maya",
      personalMessage: longBody,
      maxMessageLength: 100,
    });

    assert.ok(msg.includes("…"));
    assert.ok(msg.length < longBody.length);
  });

  it("5. buildForwardingLinks produces properly encoded WhatsApp, Email, SMS, and Telegram URLs", () => {
    const shareUrl = "https://alittleuniverse.app/birthday/maya-2026?from=hero";
    const links = buildForwardingLinks({
      recipientName: "Maya & Co",
      senderName: "Sudip",
      personalMessage: "Cheers to a magical year! 🎉",
      shareUrl,
    });

    assert.equal(links.subject, "Happy Birthday, Maya & Co!");
    assert.ok(links.whatsappUrl.startsWith("https://wa.me/?text="));
    assert.ok(links.emailUrl.startsWith("mailto:?subject="));
    assert.ok(links.emailUrl.includes("&body="));
    assert.ok(links.smsUrl.startsWith("sms:?body="));
    assert.ok(links.telegramUrl.startsWith("https://t.me/share/url?url="));

    // Verify decoding recovers exact original values including emojis and query chars
    const waText = decodeURIComponent(links.whatsappUrl.split("?text=")[1]);
    assert.equal(waText, links.message);
    assert.ok(waText.includes("Cheers to a magical year! 🎉"));
    assert.ok(waText.includes(shareUrl));

    const tgParams = new URL(links.telegramUrl).searchParams;
    assert.equal(tgParams.get("url"), shareUrl);
    assert.ok(tgParams.get("text").includes("Happy Birthday, Maya & Co!"));
  });

  it("6. buildForwardingLinks respects customMessage overrides and strips unsafe shareUrl", () => {
    const links = buildForwardingLinks({
      recipientName: "Aarav",
      customMessage: "Surprise! Open your gift right now.",
      shareUrl: "javascript:void(0)",
    });

    assert.equal(links.shareUrl, "");
    assert.equal(links.message, "Surprise! Open your gift right now.");
    assert.equal(
      links.telegramUrl,
      `https://t.me/share/url?text=${encodeURIComponent("Surprise! Open your gift right now.")}`
    );
  });

  it("7. canUseWebShare returns false safely in Node environment without navigator.share", () => {
    assert.equal(canUseWebShare(), false);
  });
});
