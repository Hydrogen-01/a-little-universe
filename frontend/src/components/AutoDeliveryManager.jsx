import { useState, useEffect } from "react";
import {
  Mail,
  Clock,
  Send,
  Trash2,
  Check,
  AlertCircle,
  Loader2,
  ShieldCheck,
  Sparkles,
  Info,
} from "lucide-react";
import universeApi from "../api/universeApi";

const PROVIDER_LABELS = {
  resend: "Resend (Live Free Tier)",
  brevo: "Brevo (Live Free Tier)",
  smtp: "SMTP Server (Live)",
  mock: "Mock Preview Mode (No Email Key Set)",
};

const STATUS_STYLES = {
  pending: "bg-amber-50 text-amber-800 border-amber-200",
  sending: "bg-sky-50 text-sky-800 border-sky-200",
  sent: "bg-emerald-50 text-emerald-800 border-emerald-200",
  failed: "bg-rose-50 text-rose-800 border-rose-200",
  cancelled: "bg-gray-100 text-gray-600 border-gray-200",
};

export default function AutoDeliveryManager({
  slug,
  editToken,
  recipientName = "",
  recipientTimezone = "Asia/Kolkata",
}) {
  const [loading, setLoading] = useState(true);
  const [items, setItems] = useState([]);
  const [activeProvider, setActiveProvider] = useState("mock");
  const [isLiveProvider, setIsLiveProvider] = useState(false);
  const [maxAllowed, setMaxAllowed] = useState(3);
  const [resolvedTz, setResolvedTz] = useState(recipientTimezone);
  const [error, setError] = useState("");
  const [success, setSuccess] = useState("");

  // Form state
  const [email, setEmail] = useState("");
  const [label, setLabel] = useState(recipientName || "");
  const [sendTime, setSendTime] = useState("00:00");
  const [customMessage, setCustomMessage] = useState("");
  const [consentConfirmed, setConsentConfirmed] = useState(false);
  const [isSaving, setIsSaving] = useState(false);
  const [busyId, setBusyId] = useState(null);

  useEffect(() => {
    let isCancelled = false;
    if (!slug || !editToken) return undefined;

    universeApi
      .getScheduledDeliveries(slug, editToken)
      .then((data) => {
        if (isCancelled) return;
        setItems(data.items || []);
        setActiveProvider(data.active_provider || "mock");
        setIsLiveProvider(Boolean(data.is_live_provider));
        setMaxAllowed(data.max_active_deliveries || 3);
        if (data.recipient_timezone) setResolvedTz(data.recipient_timezone);
        setError("");
      })
      .catch((err) => {
        if (isCancelled) return;
        setError(
          err.message ||
            "Scheduled email deliveries could not load yet. Confirm the latest database migration is applied."
        );
      })
      .finally(() => {
        if (!isCancelled) setLoading(false);
      });

    return () => {
      isCancelled = true;
    };
  }, [slug, editToken]);

  const handleSchedule = async (e) => {
    e.preventDefault();
    setError("");
    setSuccess("");

    if (!email.trim()) {
      setError("Please enter the recipient's email address.");
      return;
    }
    if (!consentConfirmed) {
      setError("Please confirm you have permission to email this recipient.");
      return;
    }

    setIsSaving(true);
    try {
      const created = await universeApi.createScheduledDelivery(
        slug,
        {
          destination: email.trim(),
          recipient_label: label.trim() || recipientName || undefined,
          custom_message: customMessage.trim() || undefined,
          send_time_local: sendTime || "00:00",
          consent_confirmed: true,
        },
        editToken
      );
      setItems((prev) => [...prev, created]);
      setEmail("");
      setCustomMessage("");
      setConsentConfirmed(false);
      setSuccess(
        `Scheduled birthday email to ${created.masked_destination} for ${created.send_time_local} (${resolvedTz}).`
      );
    } catch (err) {
      setError(err.message || "Could not schedule birthday email.");
    } finally {
      setIsSaving(false);
    }
  };

  const handleTestSend = async (deliveryId) => {
    setBusyId(deliveryId);
    setError("");
    setSuccess("");
    try {
      const res = await universeApi.testSendScheduledDelivery(slug, deliveryId, editToken);
      setSuccess(
        res.provider === "mock"
          ? `Simulated test email to ${res.masked_destination} (mock mode — add RESEND_API_KEY or BREVO_API_KEY to send to a real inbox).`
          : `Test email sent to ${res.masked_destination} via ${res.provider}!`
      );
    } catch (err) {
      setError(err.message || "Test email failed.");
    } finally {
      setBusyId(null);
    }
  };

  const handleDelete = async (deliveryId) => {
    if (!confirm("Cancel and remove this scheduled birthday email?")) return;
    setBusyId(deliveryId);
    setError("");
    setSuccess("");
    try {
      await universeApi.deleteScheduledDelivery(slug, deliveryId, editToken);
      setItems((prev) => prev.filter((item) => item.id !== deliveryId));
      setSuccess("Scheduled email cancelled.");
    } catch (err) {
      setError(err.message || "Could not cancel scheduled email.");
    } finally {
      setBusyId(null);
    }
  };

  if (loading) {
    return (
      <div className="flex flex-col items-center justify-center p-12 space-y-3">
        <Loader2 className="w-7 h-7 text-pink-600 animate-spin" />
        <p className="text-sm text-gray-500 font-medium">Loading scheduled email delivery…</p>
      </div>
    );
  }

  return (
    <div className="space-y-6">
      {/* Header */}
      <div className="flex flex-col sm:flex-row sm:items-start justify-between gap-4 pb-5 border-b border-pink-100">
        <div className="space-y-1.5">
          <div className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full bg-pink-50 border border-pink-200 text-pink-700 text-xs font-semibold">
            <Mail className="w-3.5 h-3.5" />
            <span>Automated Midnight Email Delivery</span>
          </div>
          <h2 className="text-xl sm:text-2xl font-serif font-bold text-gray-900">
            Deliver This Universe Automatically
          </h2>
          <p className="text-xs sm:text-sm text-gray-600 max-w-2xl">
            Schedule a private birthday email that automatically arrives right at midnight (or your chosen time) in{" "}
            <strong className="font-semibold text-gray-800">{resolvedTz}</strong> — even if nobody has the site open.
          </p>
        </div>

        <span
          className={`shrink-0 inline-flex items-center gap-1.5 px-3 py-1.5 rounded-full text-[11px] font-semibold border ${
            isLiveProvider
              ? "bg-emerald-50 text-emerald-800 border-emerald-200"
              : "bg-amber-50 text-amber-800 border-amber-200"
          }`}
        >
          <Sparkles className="w-3.5 h-3.5" />
          <span>{PROVIDER_LABELS[activeProvider] || activeProvider}</span>
        </span>
      </div>

      {/* Feedback Banners */}
      {error && (
        <div className="p-3.5 rounded-2xl bg-rose-50 border border-rose-200 text-rose-800 text-xs flex items-start gap-2">
          <AlertCircle className="w-4 h-4 shrink-0 mt-0.5 text-rose-600" />
          <span>{error}</span>
        </div>
      )}
      {success && (
        <div
          role="status"
          className="p-3.5 rounded-2xl bg-emerald-50 border border-emerald-200 text-emerald-800 text-xs flex items-start gap-2"
        >
          <Check className="w-4 h-4 shrink-0 mt-0.5 text-emerald-600" />
          <span>{success}</span>
        </div>
      )}

      {/* Free Provider Setup Note when in Mock Mode */}
      {!isLiveProvider && (
        <div className="p-4 rounded-2xl bg-purple-50/70 border border-purple-200/80 text-xs text-purple-900 flex items-start gap-2.5">
          <Info className="w-4 h-4 shrink-0 text-purple-600 mt-0.5" />
          <div className="space-y-1">
            <p className="font-semibold">Currently in safe preview mode (no external account required yet)</p>
            <p className="text-purple-800/85 leading-relaxed">
              You can schedule &amp; test deliveries now. To send real emails to an inbox for free, add{" "}
              <code className="px-1 py-0.5 rounded bg-white/80 font-mono text-[11px]">RESEND_API_KEY</code> (or{" "}
              <code className="px-1 py-0.5 rounded bg-white/80 font-mono text-[11px]">BREVO_API_KEY</code>),{" "}
              <code className="px-1 py-0.5 rounded bg-white/80 font-mono text-[11px]">EMAIL_FROM</code>, and{" "}
              <code className="px-1 py-0.5 rounded bg-white/80 font-mono text-[11px]">CRON_SECRET</code> in your backend environment.
            </p>
          </div>
        </div>
      )}

      {/* Schedule Form */}
      <form
        onSubmit={handleSchedule}
        className="p-5 sm:p-6 rounded-2xl bg-white/85 border border-pink-100 shadow-sm space-y-4"
      >
        <div className="flex items-center justify-between gap-2">
          <h3 className="text-sm font-bold text-gray-900">Schedule a Birthday Email</h3>
          <span className="text-[11px] text-gray-500">
            Up to {maxAllowed} active per universe
          </span>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-3 gap-3.5">
          <div className="sm:col-span-2 space-y-1">
            <label htmlFor="delivery-email" className="block text-xs font-medium text-gray-700">
              Recipient Email Address
            </label>
            <input
              id="delivery-email"
              type="email"
              required
              value={email}
              onChange={(e) => setEmail(e.target.value)}
              placeholder="name@example.com"
              className="w-full px-3.5 py-2.5 rounded-xl border border-gray-200 text-sm bg-white focus:outline-none focus:ring-2 focus:ring-pink-400"
            />
          </div>

          <div className="space-y-1">
            <label htmlFor="delivery-time" className="block text-xs font-medium text-gray-700">
              Send Time ({resolvedTz})
            </label>
            <input
              id="delivery-time"
              type="time"
              value={sendTime}
              onChange={(e) => setSendTime(e.target.value)}
              className="w-full px-3.5 py-2.5 rounded-xl border border-gray-200 text-sm bg-white focus:outline-none focus:ring-2 focus:ring-pink-400"
            />
          </div>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
          <div className="space-y-1">
            <label htmlFor="delivery-label" className="block text-xs font-medium text-gray-700">
              Recipient Name (optional)
            </label>
            <input
              id="delivery-label"
              type="text"
              maxLength={100}
              value={label}
              onChange={(e) => setLabel(e.target.value)}
              placeholder={recipientName || "e.g. Kuheli"}
              className="w-full px-3.5 py-2 rounded-xl border border-gray-200 text-sm bg-white focus:outline-none focus:ring-2 focus:ring-pink-400"
            />
          </div>
          <div className="flex items-end pb-1">
            <p className="text-[11px] text-gray-500 flex items-center gap-1.5">
              <ShieldCheck className="w-4 h-4 text-emerald-600 shrink-0" />
              <span>Private &amp; masked — never exposed on the public birthday page.</span>
            </p>
          </div>
        </div>

        <div className="space-y-1">
          <label htmlFor="delivery-message" className="block text-xs font-medium text-gray-700">
            Short Note Inside the Email (optional)
          </label>
          <textarea
            id="delivery-message"
            rows={2}
            maxLength={1500}
            value={customMessage}
            onChange={(e) => setCustomMessage(e.target.value)}
            placeholder="Leave blank to use a warm default invitation linking straight to their birthday universe."
            className="w-full px-3.5 py-2 rounded-xl border border-gray-200 text-sm bg-white focus:outline-none focus:ring-2 focus:ring-pink-400 resize-none"
          />
        </div>

        <label className="flex items-start gap-2.5 text-xs text-gray-600 cursor-pointer select-none">
          <input
            type="checkbox"
            checked={consentConfirmed}
            onChange={(e) => setConsentConfirmed(e.target.checked)}
            className="mt-0.5 rounded text-pink-600 accent-pink-600 cursor-pointer"
          />
          <span>I confirm I have permission to send a birthday surprise email to this address.</span>
        </label>

        <button
          type="submit"
          disabled={isSaving}
          className="inline-flex items-center justify-center gap-2 px-6 py-2.5 rounded-full bg-gradient-to-r from-pink-500 via-rose-500 to-purple-500 hover:from-pink-600 hover:to-purple-600 text-white text-xs sm:text-sm font-semibold shadow-sm transition-all cursor-pointer disabled:opacity-60"
        >
          {isSaving ? <Loader2 className="w-4 h-4 animate-spin" /> : <Clock className="w-4 h-4" />}
          <span>{isSaving ? "Scheduling…" : "Schedule Midnight Email"}</span>
        </button>
      </form>

      {/* Scheduled List */}
      <div className="space-y-3">
        <h3 className="text-xs font-bold uppercase tracking-wider text-gray-500 px-1">
          Scheduled Deliveries ({items.length})
        </h3>
        {items.length === 0 ? (
          <div className="p-6 rounded-2xl border border-dashed border-pink-200 bg-white/60 text-center text-xs text-gray-500">
            No automated emails scheduled yet. Free 1-click WhatsApp, SMS, and Telegram forwarding buttons still appear on the birthday page when the countdown ends.
          </div>
        ) : (
          <div className="space-y-2.5">
            {items.map((item) => (
              <div
                key={item.id}
                className="p-4 rounded-2xl bg-white/90 border border-pink-100 shadow-xs flex flex-col sm:flex-row sm:items-center justify-between gap-3"
              >
                <div className="space-y-1 min-w-0">
                  <div className="flex flex-wrap items-center gap-2">
                    <span className="text-sm font-semibold text-gray-900 truncate">
                      {item.masked_destination}
                    </span>
                    <span
                      className={`px-2 py-0.5 rounded-full text-[10px] font-semibold border uppercase tracking-wider ${
                        STATUS_STYLES[item.status] || STATUS_STYLES.pending
                      }`}
                    >
                      {item.status}
                    </span>
                    {item.provider && (
                      <span className="text-[10px] text-gray-400 font-mono">
                        via {item.provider}
                      </span>
                    )}
                  </div>
                  <p className="text-xs text-gray-500 flex items-center gap-1.5">
                    <Clock className="w-3.5 h-3.5 text-pink-500 shrink-0" />
                    <span>
                      Scheduled for {new Date(item.send_at_utc).toLocaleString()} ({item.send_time_local} {resolvedTz})
                    </span>
                  </p>
                  {item.last_error && (
                    <p className="text-[11px] text-rose-600">{item.last_error}</p>
                  )}
                </div>

                <div className="flex items-center gap-2 shrink-0">
                  <button
                    type="button"
                    disabled={busyId === item.id}
                    onClick={() => handleTestSend(item.id)}
                    className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl text-xs font-medium bg-pink-50 hover:bg-pink-100 text-pink-700 border border-pink-200 transition-colors cursor-pointer disabled:opacity-50"
                  >
                    {busyId === item.id ? (
                      <Loader2 className="w-3.5 h-3.5 animate-spin" />
                    ) : (
                      <Send className="w-3.5 h-3.5" />
                    )}
                    <span>Send Test</span>
                  </button>
                  <button
                    type="button"
                    disabled={busyId === item.id}
                    onClick={() => handleDelete(item.id)}
                    aria-label="Cancel scheduled delivery"
                    className="inline-flex items-center gap-1 px-3 py-1.5 rounded-xl text-xs font-medium text-rose-600 hover:bg-rose-50 border border-rose-200 transition-colors cursor-pointer disabled:opacity-50"
                  >
                    <Trash2 className="w-3.5 h-3.5" />
                    <span>Cancel</span>
                  </button>
                </div>
              </div>
            ))}
          </div>
        )}
      </div>
    </div>
  );
}
