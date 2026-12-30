import { describe, it } from "node:test";
import assert from "node:assert/strict";
import {
  loadMyWishDrafts,
  saveMyWishDraft,
  removeMyWishDraft,
} from "../src/utils/wishDraftStorage.js";

function createMemoryStorage() {
  const map = new Map();
  return {
    getItem: (k) => (map.has(k) ? map.get(k) : null),
    setItem: (k, v) => map.set(k, String(v)),
    removeItem: (k) => map.delete(k),
  };
}

describe("Contributor Pending Wish Draft Storage", () => {
  it("saves, loads, deduplicates, and isolates drafts per universe slug", () => {
    const store = createMemoryStorage();
    saveMyWishDraft("kuheli-123", { wish_id: "w1", draft_token: "tok1" }, store);
    saveMyWishDraft("kuheli-123", { wish_id: "w2", draft_token: "tok2" }, store);
    saveMyWishDraft("other-slug", { wish_id: "w9", draft_token: "tok9" }, store);
    // Updating w1 moves it to the top without duplicating
    saveMyWishDraft("kuheli-123", { wish_id: "w1", draft_token: "tok1-new" }, store);

    const kuheli = loadMyWishDrafts("kuheli-123", store);
    assert.equal(kuheli.length, 2);
    assert.equal(kuheli[0].wish_id, "w1");
    assert.equal(kuheli[0].draft_token, "tok1-new");
    assert.equal(loadMyWishDrafts("other-slug", store).length, 1);
  });

  it("removes a withdrawn draft and clears storage key when empty", () => {
    const store = createMemoryStorage();
    saveMyWishDraft("demo-u", { wish_id: "w1", draft_token: "tok1" }, store);
    removeMyWishDraft("demo-u", "w1", store);
    assert.deepEqual(loadMyWishDrafts("demo-u", store), []);
    assert.equal(store.getItem("alu_my_wishes_demo-u"), null);
  });

  it("safely ignores corrupt JSON in localStorage", () => {
    const store = createMemoryStorage();
    store.setItem("alu_my_wishes_broken", "{not-json");
    assert.deepEqual(loadMyWishDrafts("broken", store), []);
  });
});
