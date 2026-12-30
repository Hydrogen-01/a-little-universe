/**
 * Zero-cost client-side message forwarding utilities for when a birthday countdown ends.
 *
 * Generates safe, properly URL-encoded deep links for WhatsApp, Email, SMS,
 * and Telegram without storing phone numbers, email addresses, or requiring paid APIs.
 */

export const DEFAULT_FORWARD_MESSAGE_MAX_LENGTH = 360;

/**
 * Validate that a share URL uses an allowed http(s) protocol.
 * Rejects unsafe schemes such as javascript:, data:, or malformed strings.
 */
export function sanitizeShareUrl(rawUrl) {
  if (!rawUrl || typeof rawUrl !== "string") return "";
  const trimmed = rawUrl.trim();
  if (!trimmed) return "";

  try {
    const parsed = new URL(trimmed);
    if (parsed.protocol === "http:" || parsed.protocol === "https:") {
      return parsed.toString();
    }
    return "";
  } catch {
    return "";
  }
}

/**
 * Truncate text cleanly at a word boundary when exceeding maxLength.
 */
function truncateText(text, maxLength) {
  if (!text || text.length <= maxLength) return text;
  const sliced = text.slice(0, maxLength).trimEnd();
  const lastSpace = sliced.lastIndexOf(" ");
  if (lastSpace > maxLength * 0.6) {
    return `${sliced.slice(0, lastSpace).trimEnd()}…`;
  }
  return `${sliced}…`;
}

/**
 * Build a warm, ready-to-forward birthday message for the celebration screen.
 */
export function buildBirthdayForwardMessage({
  recipientName = "",
  senderName = "",
  personalMessage = "",
  shareUrl = "",
  maxMessageLength = DEFAULT_FORWARD_MESSAGE_MAX_LENGTH,
} = {}) {
  const safeRecipient = (recipientName || "").trim() || "you";
  const safeSender = (senderName || "").trim();
  const safeBody = (personalMessage || "").trim().replace(/\r\n/g, "\n");
  const safeUrl = sanitizeShareUrl(shareUrl);

  const lines = [`Happy Birthday, ${safeRecipient}!`];

  if (safeBody) {
    lines.push("", truncateText(safeBody, maxMessageLength));
  } else {
    lines.push(
      "",
      "Today is your special day — wishing you endless joy, warmth, and bright moments ahead."
    );
  }

  if (safeSender) {
    lines.push("", `With love, ${safeSender}`);
  }

  if (safeUrl) {
    lines.push("", `Open your birthday universe: ${safeUrl}`);
  }

  return lines.join("\n");
}

/**
 * Build all zero-cost 1-click forwarding links (WhatsApp, Email, SMS, Telegram).
 */
export function buildForwardingLinks({
  recipientName = "",
  senderName = "",
  personalMessage = "",
  shareUrl = "",
  customMessage = "",
} = {}) {
  const safeRecipient = (recipientName || "").trim();
  const safeUrl = sanitizeShareUrl(shareUrl);
  const subject = safeRecipient
    ? `Happy Birthday, ${safeRecipient}!`
    : "Happy Birthday! A Little Universe Awaits";

  const trimmedCustom = typeof customMessage === "string" ? customMessage.trim() : "";
  const message =
    trimmedCustom ||
    buildBirthdayForwardMessage({
      recipientName,
      senderName,
      personalMessage,
      shareUrl: safeUrl,
    });

  // For Telegram, pass the URL separately when available so Telegram renders a rich preview card
  const telegramText = safeUrl
    ? message.replace(`\n\nOpen your birthday universe: ${safeUrl}`, "").trim() || subject
    : message;

  const encodedMessage = encodeURIComponent(message);
  const encodedSubject = encodeURIComponent(subject);

  return {
    subject,
    message,
    shareUrl: safeUrl,
    whatsappUrl: `https://wa.me/?text=${encodedMessage}`,
    emailUrl: `mailto:?subject=${encodedSubject}&body=${encodedMessage}`,
    smsUrl: `sms:?body=${encodedMessage}`,
    telegramUrl: safeUrl
      ? `https://t.me/share/url?url=${encodeURIComponent(safeUrl)}&text=${encodeURIComponent(telegramText)}`
      : `https://t.me/share/url?text=${encodedMessage}`,
  };
}

/**
 * Safely check whether the current browser supports the native Web Share API.
 */
export function canUseWebShare() {
  return typeof navigator !== "undefined" && typeof navigator.share === "function";
}
