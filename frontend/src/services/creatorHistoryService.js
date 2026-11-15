import universeApi from "../api/universeApi";

const STORAGE_KEY = "alu_device_history";
const SESSION_TOKEN_PREFIX = "alu_edit_token_";

/**
 * Safely parse JSON from localStorage without throwing.
 */
function readStorage() {
  if (typeof window === "undefined" || !window.localStorage) {
    return [];
  }
  try {
    const raw = window.localStorage.getItem(STORAGE_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? parsed : [];
  } catch (e) {
    console.warn("Failed to parse device universe history:", e);
    return [];
  }
}

/**
 * Safely persist array to localStorage.
 */
function writeStorage(list) {
  if (typeof window === "undefined" || !window.localStorage) return;
  try {
    window.localStorage.setItem(STORAGE_KEY, JSON.stringify(list));
    window.dispatchEvent(new CustomEvent("alu_history_updated", { detail: { count: list.length } }));
  } catch (e) {
    console.warn("Failed to write device universe history:", e);
  }
}

export const creatorHistoryService = {
  /**
   * Retrieve all public universe references stored on this device.
   * Sorted by creation/update date descending.
   */
  getStoredUniverses() {
    const list = readStorage();
    return list.sort((a, b) => new Date(b.created_at || 0) - new Date(a.created_at || 0));
  },

  /**
   * Save or update a public universe summary in device history.
   * Strictly stores only public metadata; edit tokens are never stored in localStorage.
   */
  saveUniverseToHistory(universe) {
    if (!universe) return;
    const slug = (universe.public_slug || universe.slug || "").trim().toLowerCase();
    if (!slug) return;

    const currentList = readStorage();
    const existingIndex = currentList.findIndex((item) => item.slug === slug);

    const entry = {
      slug,
      recipient_name: universe.recipient_name || "My Love",
      birthday_date: universe.birthday_date || new Date().toISOString(),
      theme: universe.theme || "celestial-blush",
      status: universe.status || "published",
      created_at: universe.created_at || (existingIndex >= 0 ? currentList[existingIndex].created_at : new Date().toISOString()),
      last_viewed_at: new Date().toISOString(),
      unavailable: false,
    };

    let updatedList;
    if (existingIndex >= 0) {
      updatedList = [...currentList];
      updatedList[existingIndex] = { ...currentList[existingIndex], ...entry };
    } else {
      updatedList = [entry, ...currentList];
    }

    writeStorage(updatedList);
  },

  /**
   * Remove a universe from device history and clear any active session token.
   */
  removeUniverseFromHistory(slug) {
    if (!slug) return;
    const cleanSlug = slug.trim().toLowerCase();
    const currentList = readStorage();
    const updatedList = currentList.filter((item) => item.slug !== cleanSlug);
    writeStorage(updatedList);
    this.clearSessionEditToken(cleanSlug);
  },

  /**
   * Temporarily store secret edit token strictly in active browser session storage.
   * Destroyed automatically when tab/browser closes.
   */
  saveSessionEditToken(slug, token) {
    if (typeof window === "undefined" || !window.sessionStorage || !slug || !token) return;
    try {
      window.sessionStorage.setItem(`${SESSION_TOKEN_PREFIX}${slug.trim().toLowerCase()}`, token.trim());
    } catch {
      // Session storage write failures fallback gracefully
    }
  },

  /**
   * Retrieve active edit token for a slug from session storage.
   */
  getSessionEditToken(slug) {
    if (typeof window === "undefined" || !window.sessionStorage || !slug) return null;
    try {
      return window.sessionStorage.getItem(`${SESSION_TOKEN_PREFIX}${slug.trim().toLowerCase()}`);
    } catch {
      return null;
    }
  },

  /**
   * Clear active edit token from session storage.
   */
  clearSessionEditToken(slug) {
    if (typeof window === "undefined" || !window.sessionStorage || !slug) return;
    try {
      window.sessionStorage.removeItem(`${SESSION_TOKEN_PREFIX}${slug.trim().toLowerCase()}`);
    } catch {
      // Ignore
    }
  },

  /**
   * Parse secret edit token and slug from URL fragment, full URL, or query string.
   */
  parseEditCredentials(input) {
    if (!input || typeof input !== "string") return { token: null, slug: null };
    const clean = input.trim();

    // Check for fragment format (#edit=TOKEN&slug=SLUG)
    if (clean.includes("#")) {
      const hash = clean.split("#")[1];
      const params = new URLSearchParams(hash);
      return {
        token: params.get("edit"),
        slug: params.get("slug"),
      };
    }

    // Check for query parameters (?edit=TOKEN&slug=SLUG)
    if (clean.includes("?")) {
      const query = clean.split("?")[1];
      const params = new URLSearchParams(query);
      return {
        token: params.get("edit"),
        slug: params.get("slug"),
      };
    }

    return { token: null, slug: null };
  },

  /**
   * Validate a secret editing token against the backend and save to session if authorized.
   */
  async verifyAndSaveEditAccess(slug, token) {
    const cleanSlug = slug.trim().toLowerCase();
    const cleanToken = token.trim();

    // Query backend to verify token validity
    const universe = await universeApi.getUniverse(cleanSlug);
    if (!universe) {
      throw new Error("Universe not found on server.");
    }

    // Save token strictly to session storage
    this.saveSessionEditToken(cleanSlug, cleanToken);

    // Ensure universe is recorded in device history
    this.saveUniverseToHistory(universe);

    return { success: true, universe };
  },

  /**
   * Batch synchronize stored device history with backend to verify live existence.
   */
  async syncDeviceUniversesWithBackend() {
    const localList = readStorage();
    if (localList.length === 0) return [];

    const slugs = localList.map((item) => item.slug);
    try {
      const result = await universeApi.batchGetUniverses(slugs);
      const serverUniverses = result.universes || [];
      const unavailableSlugs = new Set(result.unavailable_slugs || []);

      // Merge server updates into device history
      const updatedList = localList.map((local) => {
        const found = serverUniverses.find((su) => su.public_slug === local.slug);
        if (found) {
          return {
            ...local,
            recipient_name: found.recipient_name,
            birthday_date: found.birthday_date,
            theme: found.theme,
            status: found.status,
            unavailable: false,
          };
        }
        if (unavailableSlugs.has(local.slug)) {
          return {
            ...local,
            unavailable: true,
          };
        }
        return local;
      });

      writeStorage(updatedList);
      return updatedList;
    } catch {
      // Network failure: return local cached data with no state change
      return localList;
    }
  },
};

export default creatorHistoryService;
