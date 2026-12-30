import { describe, it } from "node:test";
import assert from "node:assert/strict";
import {
  buildAccessCardText,
  buildEmailSelfEditLinkUrl,
} from "../src/utils/accessCard.js";
import creatorHistoryService from "../src/services/creatorHistoryService.js";

describe("Effortless Universe Access Card & Smart Restore Parser", () => {
  const samplePublic = "https://a-little-universe-teal.vercel.app/birthday/kuheli-birthday-02c7";
  const sampleEdit =
    "https://a-little-universe-teal.vercel.app/create#edit=abcDEF_123-xyz&slug=kuheli-birthday-02c7";

  it("extracts edit token & slug from full URL, reversed params, email text, and Access Card", () => {
    assert.deepEqual(creatorHistoryService.parseEditCredentials(sampleEdit), {
      token: "abcDEF_123-xyz",
      slug: "kuheli-birthday-02c7",
    });

    const reversed =
      "https://example.com/create#slug=kuheli-birthday-02c7&edit=abcDEF_123-xyz";
    assert.deepEqual(creatorHistoryService.parseEditCredentials(reversed), {
      token: "abcDEF_123-xyz",
      slug: "kuheli-birthday-02c7",
    });

    const cardText = buildAccessCardText({
      recipientName: "Kuheli",
      publicUrl: samplePublic,
      editUrl: sampleEdit,
    });
    assert.deepEqual(creatorHistoryService.parseEditCredentials(cardText), {
      token: "abcDEF_123-xyz",
      slug: "kuheli-birthday-02c7",
    });
  });

  it("builds valid mailto self-backup link containing private edit URL", () => {
    const mailto = buildEmailSelfEditLinkUrl({
      recipientName: "Kuheli",
      publicUrl: samplePublic,
      editUrl: sampleEdit,
    });
    assert.ok(mailto.startsWith("mailto:?subject="));
    assert.ok(decodeURIComponent(mailto).includes(sampleEdit));
    assert.ok(decodeURIComponent(mailto).includes(samplePublic));
  });
});
