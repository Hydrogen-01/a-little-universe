import { useState, useMemo } from "react";
import {
  Send,
  Mail,
  MessageCircle,
  Smartphone,
  Share2,
  Copy,
  Check,
  Pencil,
  ChevronDown,
  ChevronUp,
  Sparkles,
} from "lucide-react";
import {
  buildBirthdayForwardMessage,
  buildForwardingLinks,
  canUseWebShare,
} from "../utils/messageForwarding";

const FORWARD_THEME_STYLES = {
  "celestial-blush": {
    container: "bg-pink-50/75 border-pink-200/80 text-pink-950",
    heading: "text-pink-800",
    muted: "text-pink-700/75",
    textarea:
      "bg-white/90 border-pink-200 text-pink-950 placeholder:text-pink-400 focus:ring-pink-400",
    secondaryBtn:
      "bg-white/90 hover:bg-pink-100/70 text-pink-800 border-pink-200/90",
    toggleBtn: "text-pink-700 hover:text-pink-900",
  },
  "lavender-dream": {
    container: "bg-purple-50/75 border-purple-200/80 text-purple-950",
    heading: "text-purple-800",
    muted: "text-purple-700/75",
    textarea:
      "bg-white/90 border-purple-200 text-purple-950 placeholder:text-purple-400 focus:ring-purple-400",
    secondaryBtn:
      "bg-white/90 hover:bg-purple-100/70 text-purple-800 border-purple-200/90",
    toggleBtn: "text-purple-700 hover:text-purple-900",
  },
  "rose-quartz": {
    container: "bg-rose-50/75 border-rose-200/80 text-rose-950",
    heading: "text-rose-800",
    muted: "text-rose-700/75",
    textarea:
      "bg-white/90 border-rose-200 text-rose-950 placeholder:text-rose-400 focus:ring-rose-400",
    secondaryBtn:
      "bg-white/90 hover:bg-rose-100/70 text-rose-800 border-rose-200/90",
    toggleBtn: "text-rose-700 hover:text-rose-900",
  },
  "midnight-starlight": {
    container: "bg-purple-950/60 border-purple-500/40 text-purple-50",
    heading: "text-amber-200",
    muted: "text-purple-200/80",
    textarea:
      "bg-[#140d24]/90 border-purple-500/50 text-purple-50 placeholder:text-purple-400 focus:ring-amber-300",
    secondaryBtn:
      "bg-purple-900/70 hover:bg-purple-800/80 text-purple-100 border-purple-500/50",
    toggleBtn: "text-amber-200 hover:text-amber-100",
  },
};

export default function CountdownMessageForwarder({
  recipientName = "",
  senderName = "",
  personalMessage = "",
  shareUrl = "",
  themeId = "celestial-blush",
}) {
  const styles =
    FORWARD_THEME_STYLES[themeId] || FORWARD_THEME_STYLES["celestial-blush"];

  const defaultMessage = useMemo(
    () =>
      buildBirthdayForwardMessage({
        recipientName,
        senderName,
        personalMessage,
        shareUrl,
      }),
    [recipientName, senderName, personalMessage, shareUrl]
  );

  const [customMessage, setCustomMessage] = useState("");
  const [isEditing, setIsEditing] = useState(false);
  const [copied, setCopied] = useState(false);
  const [shareError, setShareError] = useState("");

  const activeMessage = customMessage.trim() ? customMessage : defaultMessage;
  const links = useMemo(
    () =>
      buildForwardingLinks({
        recipientName,
        senderName,
        personalMessage,
        shareUrl,
        customMessage: activeMessage,
      }),
    [recipientName, senderName, personalMessage, shareUrl, activeMessage]
  );

  const webShareAvailable = canUseWebShare();

  const handleCopy = async () => {
    setShareError("");
    try {
      if (typeof navigator !== "undefined" && navigator.clipboard?.writeText) {
        await navigator.clipboard.writeText(links.message);
      } else if (typeof document !== "undefined") {
        const textarea = document.createElement("textarea");
        textarea.value = links.message;
        textarea.setAttribute("readonly", "");
        textarea.style.position = "absolute";
        textarea.style.left = "-9999px";
        document.body.appendChild(textarea);
        textarea.select();
        document.execCommand("copy");
        document.body.removeChild(textarea);
      }
      setCopied(true);
      setTimeout(() => setCopied(false), 2500);
    } catch {
      setShareError("Could not copy automatically. You can edit and copy manually below.");
      setIsEditing(true);
    }
  };

  const handleNativeShare = async () => {
    setShareError("");
    if (!webShareAvailable) return;
    try {
      await navigator.share({
        title: links.subject,
        text: links.message,
        ...(links.shareUrl ? { url: links.shareUrl } : {}),
      });
    } catch (err) {
      // Ignore user-cancelled share sheets
      if (err?.name !== "AbortError") {
        setShareError("Native share could not open. Try one of the direct forward buttons.");
      }
    }
  };

  return (
    <div
      className={`mt-6 rounded-2xl border p-4 sm:p-5 text-left backdrop-blur-sm transition-all ${styles.container}`}
      role="region"
      aria-label="Forward birthday message"
    >
      {/* Header Row */}
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-2 mb-3">
        <div className="flex items-center gap-2">
          <Sparkles className="w-4 h-4 text-amber-500 shrink-0" />
          <h3 className={`text-sm font-semibold tracking-tight ${styles.heading}`}>
            The countdown ended — forward this birthday message
          </h3>
        </div>

        <button
          type="button"
          onClick={() => setIsEditing((prev) => !prev)}
          aria-expanded={isEditing}
          className={`inline-flex items-center gap-1 text-xs font-medium cursor-pointer focus:outline-none focus:ring-2 focus:ring-pink-400 rounded-md px-1.5 py-0.5 self-start sm:self-auto ${styles.toggleBtn}`}
        >
          <Pencil className="w-3.5 h-3.5" />
          <span>{isEditing ? "Hide message" : "Customize message"}</span>
          {isEditing ? (
            <ChevronUp className="w-3.5 h-3.5" />
          ) : (
            <ChevronDown className="w-3.5 h-3.5" />
          )}
        </button>
      </div>

      {/* Collapsible Editable Message Box */}
      {isEditing && (
        <div className="mb-3.5 space-y-1.5">
          <label htmlFor="countdown-forward-message" className="sr-only">
            Birthday message to forward
          </label>
          <textarea
            id="countdown-forward-message"
            rows={4}
            value={customMessage || defaultMessage}
            onChange={(e) => setCustomMessage(e.target.value)}
            className={`w-full rounded-xl border px-3 py-2 text-xs sm:text-sm leading-relaxed focus:outline-none focus:ring-2 resize-y ${styles.textarea}`}
            placeholder="Write a birthday message to forward..."
          />
          {customMessage && customMessage !== defaultMessage && (
            <button
              type="button"
              onClick={() => setCustomMessage("")}
              className={`text-[11px] font-medium underline cursor-pointer ${styles.muted}`}
            >
              Reset to default message
            </button>
          )}
        </div>
      )}

      {/* 1-Click Forwarding Action Buttons */}
      <div className="grid grid-cols-2 sm:grid-cols-3 gap-2">
        <a
          href={links.whatsappUrl}
          target="_blank"
          rel="noopener noreferrer"
          aria-label="Forward birthday message on WhatsApp"
          className="inline-flex items-center justify-center gap-1.5 px-3 py-2 rounded-xl text-xs font-semibold bg-emerald-600 hover:bg-emerald-700 text-white shadow-sm transition-colors focus:outline-none focus:ring-2 focus:ring-emerald-400"
        >
          <MessageCircle className="w-3.5 h-3.5 shrink-0" />
          <span>WhatsApp</span>
        </a>

        <a
          href={links.emailUrl}
          aria-label="Forward birthday message via Email"
          className={`inline-flex items-center justify-center gap-1.5 px-3 py-2 rounded-xl text-xs font-semibold border shadow-sm transition-colors focus:outline-none focus:ring-2 focus:ring-pink-400 ${styles.secondaryBtn}`}
        >
          <Mail className="w-3.5 h-3.5 shrink-0" />
          <span>Email</span>
        </a>

        <a
          href={links.smsUrl}
          aria-label="Forward birthday message via SMS"
          className={`inline-flex items-center justify-center gap-1.5 px-3 py-2 rounded-xl text-xs font-semibold border shadow-sm transition-colors focus:outline-none focus:ring-2 focus:ring-pink-400 ${styles.secondaryBtn}`}
        >
          <Smartphone className="w-3.5 h-3.5 shrink-0" />
          <span>SMS</span>
        </a>

        <a
          href={links.telegramUrl}
          target="_blank"
          rel="noopener noreferrer"
          aria-label="Forward birthday message on Telegram"
          className="inline-flex items-center justify-center gap-1.5 px-3 py-2 rounded-xl text-xs font-semibold bg-sky-600 hover:bg-sky-700 text-white shadow-sm transition-colors focus:outline-none focus:ring-2 focus:ring-sky-400"
        >
          <Send className="w-3.5 h-3.5 shrink-0" />
          <span>Telegram</span>
        </a>

        <button
          type="button"
          onClick={handleCopy}
          aria-label="Copy birthday message and link"
          className={`inline-flex items-center justify-center gap-1.5 px-3 py-2 rounded-xl text-xs font-semibold border shadow-sm transition-colors cursor-pointer focus:outline-none focus:ring-2 focus:ring-pink-400 ${styles.secondaryBtn}`}
        >
          {copied ? (
            <>
              <Check className="w-3.5 h-3.5 shrink-0 text-emerald-600" />
              <span>Copied!</span>
            </>
          ) : (
            <>
              <Copy className="w-3.5 h-3.5 shrink-0" />
              <span>Copy Message</span>
            </>
          )}
        </button>

        {webShareAvailable && (
          <button
            type="button"
            onClick={handleNativeShare}
            aria-label="Open device share sheet to forward birthday message"
            className="inline-flex items-center justify-center gap-1.5 px-3 py-2 rounded-xl text-xs font-semibold bg-gradient-to-r from-pink-500 to-rose-500 hover:from-pink-600 hover:to-rose-600 text-white shadow-sm transition-colors cursor-pointer focus:outline-none focus:ring-2 focus:ring-pink-400"
          >
            <Share2 className="w-3.5 h-3.5 shrink-0" />
            <span>Share…</span>
          </button>
        )}
      </div>

      {shareError && (
        <p className="mt-2 text-[11px] font-medium text-rose-500" role="alert">
          {shareError}
        </p>
      )}

      <p className={`mt-2.5 text-[11px] ${styles.muted}`}>
        Opens your own app directly — no phone numbers or emails are collected or stored.
      </p>
    </div>
  );
}
