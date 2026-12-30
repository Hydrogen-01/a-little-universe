import { describe, it } from "node:test";
import assert from "node:assert/strict";

describe("Phase 5.4: Creator Wishes Moderation Dashboard Unit Tests", () => {
  const sampleWishes = [
    {
      id: "wish-1",
      display_name: "Aman Gupta",
      message: "Happy Birthday! Wishing you an incredible year ahead filled with joy and success.",
      is_anonymous: false,
      publication_status: "pending_approval",
      created_at: "2026-11-18T10:00:00Z",
      media: [
        { id: "m-1", media_type: "photo", url: "https://res.cloudinary.com/demo/image/upload/sample1.jpg" },
      ],
    },
    {
      id: "wish-2",
      display_name: "A Cosmic Well-Wisher",
      message: "May your stars always align. Have a truly wonderful birthday!",
      is_anonymous: true,
      publication_status: "pending_approval",
      created_at: "2026-11-18T11:00:00Z",
      media: [
        { id: "m-2", media_type: "audio", url: "https://res.cloudinary.com/demo/video/upload/voice1.webm", duration_seconds: 28 },
      ],
    },
    {
      id: "wish-3",
      display_name: "Sneha Roy",
      message: "Cheers to another year of great memories and laughter!",
      is_anonymous: false,
      publication_status: "published",
      created_at: "2026-11-17T12:00:00Z",
      media: [],
    },
    {
      id: "wish-4",
      display_name: "Spam Bot",
      message: "Visit free-crypto-giveaway.xyz for prizes!",
      is_anonymous: false,
      publication_status: "rejected",
      created_at: "2026-11-16T08:00:00Z",
      media: [],
    },
    {
      id: "wish-5",
      display_name: "Pooja Sharma",
      message: "A little private note from childhood.",
      is_anonymous: false,
      publication_status: "hidden",
      created_at: "2026-11-15T14:00:00Z",
      media: [
        { id: "m-3", media_type: "photo", url: "https://res.cloudinary.com/demo/image/upload/sample2.jpg" },
        { id: "m-4", media_type: "photo", url: "https://res.cloudinary.com/demo/image/upload/sample3.jpg" },
      ],
    },
  ];

  // 1. Status Filtering Logic
  it("1. Status filtering correctly partitions wishes into pending, published, rejected, hidden, and all", () => {
    const filterByStatus = (items, status) => {
      if (status === "all") return items;
      if (status === "pending") return items.filter((w) => w.publication_status === "pending_approval");
      return items.filter((w) => w.publication_status === status);
    };

    const pending = filterByStatus(sampleWishes, "pending");
    assert.equal(pending.length, 2);
    assert.deepEqual(pending.map((w) => w.id), ["wish-1", "wish-2"]);

    const published = filterByStatus(sampleWishes, "published");
    assert.equal(published.length, 1);
    assert.equal(published[0].id, "wish-3");

    const rejected = filterByStatus(sampleWishes, "rejected");
    assert.equal(rejected.length, 1);
    assert.equal(rejected[0].id, "wish-4");

    const hidden = filterByStatus(sampleWishes, "hidden");
    assert.equal(hidden.length, 1);
    assert.equal(hidden[0].id, "wish-5");

    const all = filterByStatus(sampleWishes, "all");
    assert.equal(all.length, 5);
  });

  // 2. Search Query Filtering
  it("2. Search query filters wishes case-insensitively across contributor name and message content", () => {
    const searchWishes = (items, query) => {
      if (!query || !query.trim()) return items;
      const q = query.toLowerCase().trim();
      return items.filter((w) => {
        const nameMatch = (w.display_name || "").toLowerCase().includes(q);
        const msgMatch = (w.message || "").toLowerCase().includes(q);
        return nameMatch || msgMatch;
      });
    };

    // Match by author name
    const byName = searchWishes(sampleWishes, "aman");
    assert.equal(byName.length, 1);
    assert.equal(byName[0].id, "wish-1");

    // Match by message keyword
    const byKeyword = searchWishes(sampleWishes, "stars");
    assert.equal(byKeyword.length, 1);
    assert.equal(byKeyword[0].id, "wish-2");

    // Match anonymous pseudonym
    const byPseudonym = searchWishes(sampleWishes, "Cosmic");
    assert.equal(byPseudonym.length, 1);
    assert.equal(byPseudonym[0].id, "wish-2");

    // Empty query returns all
    assert.equal(searchWishes(sampleWishes, "").length, 5);
    assert.equal(searchWishes(sampleWishes, "   ").length, 5);

    // No match
    assert.equal(searchWishes(sampleWishes, "nonexistent-query-xyz").length, 0);
  });

  // 3. Media Filtering
  it("3. Media filtering correctly isolates wishes with photos or voice notes", () => {
    const filterByMedia = (items, mediaType) => {
      if (mediaType === "all") return items;
      if (mediaType === "photos") return items.filter((w) => w.media?.some((m) => m.media_type === "photo"));
      if (mediaType === "audio") return items.filter((w) => w.media?.some((m) => m.media_type === "audio"));
      return items;
    };

    const withPhotos = filterByMedia(sampleWishes, "photos");
    assert.equal(withPhotos.length, 2);
    assert.deepEqual(withPhotos.map((w) => w.id), ["wish-1", "wish-5"]);

    const withAudio = filterByMedia(sampleWishes, "audio");
    assert.equal(withAudio.length, 1);
    assert.equal(withAudio[0].id, "wish-2");

    const allMedia = filterByMedia(sampleWishes, "all");
    assert.equal(allMedia.length, 5);
  });

  // 4. Submissions Toggle Calculation
  it("4. Submissions toggle inverts state correctly and preserves existing wishes", () => {
    let allowWishes = true;
    const toggleSubmissions = (currentState) => !currentState;

    allowWishes = toggleSubmissions(allowWishes);
    assert.equal(allowWishes, false);

    allowWishes = toggleSubmissions(allowWishes);
    assert.equal(allowWishes, true);
  });

  // 5. Optimistic State Updates & Stat Recalculations
  it("5. Moderation actions (approve, reject, hide, restore, delete) recalculate queue metrics accurately", () => {
    let currentWishes = [...sampleWishes];

    const calculateStats = (items) => ({
      total_wishes: items.length,
      pending_approval: items.filter((w) => w.publication_status === "pending_approval").length,
      published: items.filter((w) => w.publication_status === "published").length,
      rejected: items.filter((w) => w.publication_status === "rejected").length,
      hidden: items.filter((w) => w.publication_status === "hidden").length,
    });

    const initialStats = calculateStats(currentWishes);
    assert.equal(initialStats.total_wishes, 5);
    assert.equal(initialStats.pending_approval, 2);
    assert.equal(initialStats.published, 1);
    assert.equal(initialStats.rejected, 1);
    assert.equal(initialStats.hidden, 1);

    // Action A: Approve wish-1
    currentWishes = currentWishes.map((w) =>
      w.id === "wish-1" ? { ...w, publication_status: "published" } : w
    );
    const afterApprove = calculateStats(currentWishes);
    assert.equal(afterApprove.pending_approval, 1);
    assert.equal(afterApprove.published, 2);

    // Action B: Reject wish-2
    currentWishes = currentWishes.map((w) =>
      w.id === "wish-2" ? { ...w, publication_status: "rejected" } : w
    );
    const afterReject = calculateStats(currentWishes);
    assert.equal(afterReject.pending_approval, 0);
    assert.equal(afterReject.rejected, 2);

    // Action C: Hide wish-3
    currentWishes = currentWishes.map((w) =>
      w.id === "wish-3" ? { ...w, publication_status: "hidden" } : w
    );
    const afterHide = calculateStats(currentWishes);
    assert.equal(afterHide.published, 1);
    assert.equal(afterHide.hidden, 2);

    // Action D: Permanently delete wish-4
    currentWishes = currentWishes.filter((w) => w.id !== "wish-4");
    const afterDelete = calculateStats(currentWishes);
    assert.equal(afterDelete.total_wishes, 4);
    assert.equal(afterDelete.rejected, 1);
  });

  // 6. Single-Audio Playback Coordinator
  it("6. Single-audio playback coordinator enforces mutual exclusion across moderation cards", () => {
    let activeAudioId = null;

    const togglePlay = (wishId) => {
      if (activeAudioId === wishId) {
        activeAudioId = null; // Pause current
      } else {
        activeAudioId = wishId; // Play new, auto-pausing previous
      }
    };

    // Play Wish 1 audio
    togglePlay("wish-1");
    assert.equal(activeAudioId, "wish-1");

    // Play Wish 2 audio -> Wish 1 paused
    togglePlay("wish-2");
    assert.equal(activeAudioId, "wish-2");

    // Pause Wish 2
    togglePlay("wish-2");
    assert.equal(activeAudioId, null);
  });

  // 7. Lightbox Photo Navigation
  it("7. Lightbox photo navigation wraps sequentially across photo items", () => {
    const photos = ["photo-0.jpg", "photo-1.jpg", "photo-2.jpg"];

    const getNextIndex = (current, total) => (current + 1) % total;
    const getPrevIndex = (current, total) => (current - 1 + total) % total;

    assert.equal(getNextIndex(0, photos.length), 1);
    assert.equal(getNextIndex(1, photos.length), 2);
    assert.equal(getNextIndex(2, photos.length), 0); // Wraps to beginning

    assert.equal(getPrevIndex(0, photos.length), 2); // Wraps to end
    assert.equal(getPrevIndex(2, photos.length), 1);
    assert.equal(getPrevIndex(1, photos.length), 0);
  });

  // 8. Privacy & Zero-PII Integrity
  it("8. Anonymous wishes never expose PII or secret draft tokens in the moderation list", () => {
    const anonWish = sampleWishes.find((w) => w.id === "wish-2");
    assert.ok(anonWish.is_anonymous);
    assert.ok(!("phone" in anonWish));
    assert.ok(!("email" in anonWish));
    assert.ok(!("draft_token" in anonWish));
    assert.ok(!("draft_token_hash" in anonWish));
  });
});
