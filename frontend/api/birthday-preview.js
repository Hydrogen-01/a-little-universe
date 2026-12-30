/* global process */
/**
 * Vercel Serverless Function: Dynamic Open Graph / WhatsApp Link Preview Card
 *
 * Only invoked for social/chat link crawlers (WhatsApp, Telegram, Twitter, etc.)
 * via bot-only rewrite in vercel.json. Human visitors load the instant React SPA.
 *
 * Strictly uses public fields only (recipient_name, sender_name, first gallery photo).
 * Never exposes personal_message, emails, edit tokens, or unapproved wishes.
 */

const SLUG_RE = /^[a-z0-9-]{3,120}$/;

function escapeHtml(value) {
  return String(value || "")
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&#39;");
}

function optimizeOgImage(url) {
  if (!url || typeof url !== "string" || !url.startsWith("https://")) return "";
  if (url.includes("res.cloudinary.com") && url.includes("/upload/")) {
    return url.replace("/upload/", "/upload/f_jpg,q_auto,w_1200,h_630,c_fill/");
  }
  return url;
}

export default async function handler(req, res) {
  const rawSlug = Array.isArray(req.query?.slug) ? req.query.slug[0] : req.query?.slug;
  const slug = String(rawSlug || "").trim().toLowerCase();

  const origin = `https://${req.headers.host || "a-little-universe-teal.vercel.app"}`;
  const apiBase = (
    process.env.VITE_API_BASE_URL ||
    process.env.API_BASE_URL ||
    "https://a-little-universe-api.onrender.com"
  ).replace(/\/+$/, "");

  let title = "A Little Universe — Personalized Birthday Experience";
  let description =
    "A private little birthday universe filled with memories, music, a sealed letter, and birthday wishes.";
  let imageUrl = "";
  const pageUrl = SLUG_RE.test(slug) ? `${origin}/birthday/${slug}` : origin;

  if (SLUG_RE.test(slug)) {
    try {
      const [uResp, mResp] = await Promise.all([
        fetch(`${apiBase}/api/v1/universes/${slug}`, { signal: AbortSignal.timeout(4500) }),
        fetch(`${apiBase}/api/v1/universes/${slug}/media`, { signal: AbortSignal.timeout(4500) }).catch(
          () => null
        ),
      ]);

      if (uResp.ok) {
        const universe = await uResp.json();
        const recipient = (universe.recipient_name || "Someone Special").trim();
        const sender = (universe.sender_name || "").trim();
        title = `Happy Birthday, ${recipient}! A little universe awaits you`;
        description = sender
          ? `${sender} made a private birthday universe for ${recipient} with memories, music, a wax-sealed letter, and community wishes.`
          : `Open this private birthday universe made for ${recipient} — memories, music, a wax-sealed letter, and birthday wishes.`;
      }

      if (mResp && mResp.ok) {
        const media = await mResp.json();
        const firstPhoto = Array.isArray(media)
          ? media.find((item) => {
              const candidate = item?.storage_path || item?.url;
              return typeof candidate === "string" && candidate.startsWith("https://");
            })
          : null;
        if (firstPhoto) {
          imageUrl = optimizeOgImage(firstPhoto.storage_path || firstPhoto.url);
        }
      }
    } catch {
      // Safe fallback to generic celestial metadata if backend is waking up
    }
  }

  const escTitle = escapeHtml(title);
  const escDesc = escapeHtml(description);
  const escUrl = escapeHtml(pageUrl);
  const escImg = escapeHtml(imageUrl);

  const imageMeta = escImg
    ? `<meta property="og:image" content="${escImg}" />
    <meta property="og:image:width" content="1200" />
    <meta property="og:image:height" content="630" />
    <meta name="twitter:image" content="${escImg}" />
    <meta name="twitter:card" content="summary_large_image" />`
    : `<meta name="twitter:card" content="summary" />`;

  const html = `<!DOCTYPE html>
<html lang="en">
  <head>
    <meta charset="utf-8" />
    <title>${escTitle}</title>
    <meta name="description" content="${escDesc}" />
    <meta name="robots" content="noindex, nofollow, noarchive" />
    <meta property="og:type" content="website" />
    <meta property="og:site_name" content="A Little Universe" />
    <meta property="og:title" content="${escTitle}" />
    <meta property="og:description" content="${escDesc}" />
    <meta property="og:url" content="${escUrl}" />
    ${imageMeta}
    <meta name="twitter:title" content="${escTitle}" />
    <meta name="twitter:description" content="${escDesc}" />
    <meta http-equiv="refresh" content="0; url=${escUrl}" />
  </head>
  <body>
    <p><a href="${escUrl}">${escTitle}</a></p>
  </body>
</html>`;

  res.setHeader("Content-Type", "text/html; charset=utf-8");
  res.setHeader("Cache-Control", "public, s-maxage=300, stale-while-revalidate=600");
  res.status(200).send(html);
}
