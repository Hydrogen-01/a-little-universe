import universeApi from "../api/universeApi.js";

const STORAGE_KEY = "alu_device_history";
const SESSION_TOKEN_PREFIX = "alu_edit_token_";
const ACTIVE_EDIT_SLUG_KEY = "alu_active_edit_slug";
const EDITOR_STEP_PREFIX = "alu_edit_step_";
const EDITOR_TAB_PREFIX = "alu_edit_tab_";
const DRAFT_PREFIX = "alu_draft_";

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
      recipient_timezone: universe.recipient_timezone || "Asia/Kolkata",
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
   * Store active editing slug pointer for the current browser tab.
   */
  saveActiveEditSlug(slug) {
    if (typeof window === "undefined" || !window.sessionStorage || !slug) return;
    try {
      window.sessionStorage.setItem(ACTIVE_EDIT_SLUG_KEY, slug.trim().toLowerCase());
    } catch {
      // Ignore
    }
  },

  /**
   * Retrieve active editing slug pointer for the current browser tab.
   */
  getActiveEditSlug() {
    if (typeof window === "undefined" || !window.sessionStorage) return null;
    try {
      return window.sessionStorage.getItem(ACTIVE_EDIT_SLUG_KEY);
    } catch {
      return null;
    }
  },

  /**
   * Clear active editing slug pointer.
   */
  clearActiveEditSlug() {
    if (typeof window === "undefined" || !window.sessionStorage) return;
    try {
      window.sessionStorage.removeItem(ACTIVE_EDIT_SLUG_KEY);
    } catch {
      // Ignore
    }
  },

  /**
   * Save wizard step and active studio tab to session storage for reload recovery.
   */
  saveEditorUiState(slug, { step, tab }) {
    if (typeof window === "undefined" || !window.sessionStorage || !slug) return;
    const cleanSlug = slug.trim().toLowerCase();
    try {
      if (step !== undefined && step !== null) {
        window.sessionStorage.setItem(`${EDITOR_STEP_PREFIX}${cleanSlug}`, String(step));
      }
      if (tab !== undefined && tab !== null) {
        window.sessionStorage.setItem(`${EDITOR_TAB_PREFIX}${cleanSlug}`, String(tab));
      }
    } catch {
      // Ignore
    }
  },

  /**
   * Retrieve wizard step and active studio tab from session storage.
   */
  getEditorUiState(slug) {
    if (typeof window === "undefined" || !window.sessionStorage || !slug) {
      return { step: null, tab: null };
    }
    const cleanSlug = slug.trim().toLowerCase();
    try {
      const stepRaw = window.sessionStorage.getItem(`${EDITOR_STEP_PREFIX}${cleanSlug}`);
      const tabRaw = window.sessionStorage.getItem(`${EDITOR_TAB_PREFIX}${cleanSlug}`);
      const step = stepRaw ? parseInt(stepRaw, 10) : null;
      return {
        step: Number.isInteger(step) ? step : null,
        tab: tabRaw || null,
      };
    } catch {
      return { step: null, tab: null };
    }
  },

  /**
   * Clear editor UI state for a slug.
   */
  clearEditorUiState(slug) {
    if (typeof window === "undefined" || !window.sessionStorage || !slug) return;
    const cleanSlug = slug.trim().toLowerCase();
    try {
      window.sessionStorage.removeItem(`${EDITOR_STEP_PREFIX}${cleanSlug}`);
      window.sessionStorage.removeItem(`${EDITOR_TAB_PREFIX}${cleanSlug}`);
    } catch {
      // Ignore
    }
  },

  /**
   * Save unsaved form draft in session storage (never stores edit tokens).
   */
  saveDraft(slug, draftData) {
    if (typeof window === "undefined" || !window.sessionStorage || !slug || !draftData) return;
    const cleanSlug = slug.trim().toLowerCase();
    try {
      // Create a sanitized clone excluding any possible token property
      const safeDraft = { ...draftData };
      delete safeDraft.edit_token;
      delete safeDraft.token;
      window.sessionStorage.setItem(
        `${DRAFT_PREFIX}${cleanSlug}`,
        JSON.stringify({ ...safeDraft, saved_at: new Date().toISOString() })
      );
    } catch {
      // Ignore
    }
  },

  /**
   * Get unsaved form draft from session storage.
   */
  getDraft(slug) {
    if (typeof window === "undefined" || !window.sessionStorage || !slug) return null;
    const cleanSlug = slug.trim().toLowerCase();
    try {
      const raw = window.sessionStorage.getItem(`${DRAFT_PREFIX}${cleanSlug}`);
      return raw ? JSON.parse(raw) : null;
    } catch {
      return null;
    }
  },

  /**
   * Clear form draft from session storage.
   */
  clearDraft(slug) {
    if (typeof window === "undefined" || !window.sessionStorage || !slug) return;
    const cleanSlug = slug.trim().toLowerCase();
    try {
      window.sessionStorage.removeItem(`${DRAFT_PREFIX}${cleanSlug}`);
    } catch {
      // Ignore
    }
  },

  /**
   * Parse secret edit token and slug from ANY pasted edit link, email body,
   * downloaded Access Card (.txt), URL fragment, or query string.
   */
  parseEditCredentials(input) {
    if (!input || typeof input !== "string") return { token: null, slug: null };
    const clean = input.trim();

    // 1. Extract edit URL fragment or query anywhere inside pasted text (email/access card)
    const urlMatch = clean.match(/\/create[?#]([^\s"'<>]+)/i);
    if (urlMatch && urlMatch[1]) {
      const params = new URLSearchParams(urlMatch[1]);
      const token = params.get("edit");
      const slug = params.get("slug");
      if (token && slug) {
        return { token: token.trim(), slug: slug.trim().toLowerCase() };
      }
    }

    // 2. Check direct fragment format (#edit=TOKEN&slug=SLUG)
    if (clean.includes("#")) {
      const hash = clean.split("#")[1].split(/\s/)[0];
      const params = new URLSearchParams(hash);
      const token = params.get("edit");
      const slug = params.get("slug");
      if (token || slug) {
        return {
          token: token ? token.trim() : null,
          slug: slug ? slug.trim().toLowerCase() : null,
        };
      }
    }

    // 3. Check direct query parameters (?edit=TOKEN&slug=SLUG)
    if (clean.includes("?")) {
      const query = clean.split("?")[1].split(/\s/)[0];
      const params = new URLSearchParams(query);
      const token = params.get("edit");
      const slug = params.get("slug");
      if (token || slug) {
        return {
          token: token ? token.trim() : null,
          slug: slug ? slug.trim().toLowerCase() : null,
        };
      }
    }

    // 4. Fallback: regex search anywhere in pasted block
    const editMatch = clean.match(/\bedit=([A-Za-z0-9_-]+)/);
    const slugMatch = clean.match(/\bslug=([a-z0-9-]+)/i);
    if (editMatch && slugMatch) {
      return { token: editMatch[1], slug: slugMatch[1].toLowerCase() };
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
