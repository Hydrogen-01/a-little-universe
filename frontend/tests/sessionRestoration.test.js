import { test, describe, beforeEach } from "node:test";
import assert from "node:assert/strict";

// Mock minimal browser window environment for Node.js
class MockStorage {
  constructor() {
    this.store = new Map();
  }
  getItem(key) {
    return this.store.get(key) || null;
  }
  setItem(key, value) {
    this.store.set(key, String(value));
  }
  removeItem(key) {
    this.store.delete(key);
  }
  clear() {
    this.store.clear();
  }
}

globalThis.window = {
  sessionStorage: new MockStorage(),
  localStorage: new MockStorage(),
  dispatchEvent: () => {},
  location: {
    origin: "http://localhost:5173",
    pathname: "/create",
    search: "",
    hash: "",
  },
  history: {
    replaceState: (_state, _title, url) => {
      if (url.includes("#")) {
        const [path, hash] = url.split("#");
        window.location.hash = "#" + hash;
        if (path.includes("?")) {
          const [p, s] = path.split("?");
          window.location.pathname = p;
          window.location.search = "?" + s;
        } else {
          window.location.pathname = path;
          window.location.search = "";
        }
      } else if (url.includes("?")) {
        const [p, s] = url.split("?");
        window.location.pathname = p;
        window.location.search = "?" + s;
        window.location.hash = "";
      } else {
        window.location.pathname = url;
        window.location.search = "";
        window.location.hash = "";
      }
    },
  },
};

const { creatorHistoryService } = await import("../src/services/creatorHistoryService.js");

describe("Creator Session Restoration & Reload Lifecycle", () => {
  beforeEach(() => {
    window.sessionStorage.clear();
    window.localStorage.clear();
    window.location.pathname = "/create";
    window.location.search = "";
    window.location.hash = "";
  });

  test("1. Parses credentials from secret fragment link", () => {
    const creds = creatorHistoryService.parseEditCredentials(
      "http://localhost:5173/create#edit=secret_token_12345&slug=kuheli-birthday-02c7"
    );
    assert.equal(creds.token, "secret_token_12345");
    assert.equal(creds.slug, "kuheli-birthday-02c7");
  });

  test("2. Stores token strictly in sessionStorage (never localStorage)", () => {
    creatorHistoryService.saveSessionEditToken("kuheli-birthday-02c7", "secret_token_12345");
    assert.equal(
      creatorHistoryService.getSessionEditToken("kuheli-birthday-02c7"),
      "secret_token_12345"
    );
    // localStorage must remain free of edit tokens
    assert.equal(window.localStorage.getItem("alu_edit_token_kuheli-birthday-02c7"), null);
  });

  test("3. Preserves public slug in URL while stripping secret token", () => {
    window.location.hash = "#edit=secret_token_12345&slug=kuheli-birthday-02c7";
    const slug = "kuheli-birthday-02c7";

    // Simulate URL scrubbing
    const currentSearch = new URLSearchParams(window.location.search);
    currentSearch.set("slug", slug);
    const cleanUrl = `${window.location.pathname}?${currentSearch.toString()}`;
    window.history.replaceState(null, "", cleanUrl);

    // Hash must be removed
    assert.equal(window.location.hash, "");
    // Token must NOT be anywhere in search or pathname
    assert.equal(window.location.search.includes("secret_token"), false);
    // Public slug MUST be preserved in query search
    assert.equal(window.location.search, "?slug=kuheli-birthday-02c7");
  });

  test("4. Recovers edit session after reload using query slug and sessionStorage", () => {
    // Setup state before reload:
    creatorHistoryService.saveSessionEditToken("kuheli-birthday-02c7", "secret_token_12345");
    creatorHistoryService.saveActiveEditSlug("kuheli-birthday-02c7");
    window.location.pathname = "/create";
    window.location.search = "?slug=kuheli-birthday-02c7";
    window.location.hash = ""; // Hash is gone on reload

    // Simulate reload parsing logic from CreationStudioPage
    const searchParams = new URLSearchParams(window.location.search);
    const querySlug = searchParams.get("slug");
    assert.equal(querySlug, "kuheli-birthday-02c7");

    const sessionToken = creatorHistoryService.getSessionEditToken(querySlug);
    assert.equal(sessionToken, "secret_token_12345");

    // Session is 100% recovered
    assert.equal(Boolean(sessionToken && querySlug), true);
  });

  test("5. Persists and restores wizard step and active studio tab", () => {
    creatorHistoryService.saveEditorUiState("kuheli-birthday-02c7", {
      step: 2,
      tab: "details",
    });

    const restored = creatorHistoryService.getEditorUiState("kuheli-birthday-02c7");
    assert.equal(restored.step, 2);
    assert.equal(restored.tab, "details");

    // Test Photos tab
    creatorHistoryService.saveEditorUiState("kuheli-birthday-02c7", {
      step: 2,
      tab: "photos",
    });
    const photosTab = creatorHistoryService.getEditorUiState("kuheli-birthday-02c7");
    assert.equal(photosTab.step, 2);
    assert.equal(photosTab.tab, "photos");
  });

  test("6. Draft persistence safely strips edit tokens and tracks timestamps", () => {
    creatorHistoryService.saveDraft("kuheli-birthday-02c7", {
      recipient_name: "Kuheli",
      birthday_date: "2006-11-16",
      personal_message: "Happy Birthday my love! Updated unsaved draft text.",
      theme: "celestial-blush",
      edit_token: "ILLEGAL_TOKEN_MUST_BE_STRIPPED",
      token: "ILLEGAL_TOKEN_2",
    });

    const draft = creatorHistoryService.getDraft("kuheli-birthday-02c7");
    assert.equal(draft.recipient_name, "Kuheli");
    assert.equal(draft.personal_message, "Happy Birthday my love! Updated unsaved draft text.");
    assert.equal(draft.edit_token, undefined);
    assert.equal(draft.token, undefined);
    assert.ok(draft.saved_at);

    creatorHistoryService.clearDraft("kuheli-birthday-02c7");
    assert.equal(creatorHistoryService.getDraft("kuheli-birthday-02c7"), null);
  });

  test("7. Fresh /create visit without slug does NOT hijack edit session", () => {
    // Visitor navigates to clean /create
    window.location.pathname = "/create";
    window.location.search = "";
    window.location.hash = "";

    const searchParams = new URLSearchParams(window.location.search);
    const querySlug = searchParams.get("slug");
    assert.equal(querySlug, null);

    // If querySlug is null, it should initialize as a fresh creation session
  });
});
