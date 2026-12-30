/**
 * Zero-cost private access backup helpers so creators never have to memorize
 * or manually copy a 256-bit Secret Edit Key.
 */

export function buildAccessCardText({ recipientName = "Loved One", publicUrl = "", editUrl = "" }) {
  const safeName = String(recipientName || "Loved One").trim();
  const createdDate = new Date().toLocaleDateString("en-US", {
    year: "numeric",
    month: "long",
    day: "numeric",
  });
  return [
    "================================================",
    "  A LITTLE UNIVERSE — PRIVATE ACCESS CARD",
    "================================================",
    "",
    `Universe for: ${safeName}`,
    `Saved on:     ${createdDate}`,
    "",
    "1. SHARE WITH FRIENDS & RECIPIENT (Public Link):",
    publicUrl,
    "",
    "2. EDIT, MODERATE WISHES & MANAGE AUDIO (PRIVATE!):",
    editUrl,
    "",
    "HOW TO RESTORE ON ANY DEVICE:",
    "Open My Universes -> Restore Universe, then either",
    "upload this .txt file or paste the private link above.",
    "",
    "Keep this file private — anyone with link #2 can edit",
    "this universe.",
    "================================================",
    "",
  ].join("\n");
}

export function downloadAccessCard({ recipientName, slug, publicUrl, editUrl }) {
  if (typeof document === "undefined" || typeof URL === "undefined") return false;
  const content = buildAccessCardText({ recipientName, publicUrl, editUrl });
  const blob = new Blob([content], { type: "text/plain;charset=utf-8" });
  const url = URL.createObjectURL(blob);
  const link = document.createElement("a");
  link.href = url;
  const safeSlug = String(slug || "birthday").replace(/[^a-z0-9-]/gi, "-");
  link.download = `a-little-universe-${safeSlug}-private-access.txt`;
  document.body.appendChild(link);
  link.click();
  document.body.removeChild(link);
  setTimeout(() => URL.revokeObjectURL(url), 1000);
  return true;
}

export function buildEmailSelfEditLinkUrl({ recipientName = "Loved One", publicUrl = "", editUrl = "" }) {
  const safeName = String(recipientName || "Loved One").trim();
  const subject = `[PRIVATE] My Edit Link — ${safeName}'s Birthday Universe`;
  const body = buildAccessCardText({ recipientName: safeName, publicUrl, editUrl });
  return `mailto:?subject=${encodeURIComponent(subject)}&body=${encodeURIComponent(body)}`;
}
