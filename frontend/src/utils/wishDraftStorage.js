/**
 * Client-side storage helper for contributor self-management of their own
 * pending birthday wishes submitted from this browser.
 *
 * Stores ONLY { wish_id, draft_token, created_at } per universe slug so the
 * contributor can edit or withdraw their unapproved wish via X-Wish-Draft-Token.
 */

const STORAGE_PREFIX = "alu_my_wishes_";
const MAX_SAVED_PER_UNIVERSE = 20;

function getStorage(customStorage) {
  if (customStorage) return customStorage;
  if (typeof window !== "undefined" && window.localStorage) return window.localStorage;
  return null;
}

function keyFor(slug) {
  return `${STORAGE_PREFIX}${String(slug || "").trim().toLowerCase()}`;
}

export function loadMyWishDrafts(slug, customStorage) {
  const store = getStorage(customStorage);
  if (!store || !slug) return [];
  try {
    const raw = store.getItem(keyFor(slug));
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    if (!Array.isArray(parsed)) return [];
    return parsed.filter(
      (item) =>
        item &&
        typeof item.wish_id === "string" &&
        typeof item.draft_token === "string" &&
        item.wish_id.length > 0 &&
        item.draft_token.length > 0
    );
  } catch {
    return [];
  }
}

export function saveMyWishDraft(slug, { wish_id, draft_token, created_at }, customStorage) {
  const store = getStorage(customStorage);
  if (!store || !slug || !wish_id || !draft_token) return [];
  try {
    const current = loadMyWishDrafts(slug, store).filter((item) => item.wish_id !== wish_id);
    const next = [
      { wish_id, draft_token, created_at: created_at || new Date().toISOString() },
      ...current,
    ].slice(0, MAX_SAVED_PER_UNIVERSE);
    store.setItem(keyFor(slug), JSON.stringify(next));
    return next;
  } catch {
    return [];
  }
}

export function removeMyWishDraft(slug, wish_id, customStorage) {
  const store = getStorage(customStorage);
  if (!store || !slug || !wish_id) return [];
  try {
    const next = loadMyWishDrafts(slug, store).filter((item) => item.wish_id !== wish_id);
    if (next.length === 0) {
      store.removeItem(keyFor(slug));
    } else {
      store.setItem(keyFor(slug), JSON.stringify(next));
    }
    return next;
  } catch {
    return [];
  }
}
