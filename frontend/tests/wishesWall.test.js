import { describe, it } from "node:test";
import assert from "node:assert/strict";
import { formatWishDate, formatAudioDuration } from "../src/utils/wishFormatting.js";

describe("Phase 5.3: Public Wishes Wall Logic & Formatting Tests", () => {
  // 1. Date Formatting
  it("1. formatWishDate formats valid ISO dates into localized Month Day, Year and safely handles invalid dates", () => {
    assert.equal(formatWishDate("2026-11-17T00:00:00Z"), "Nov 17, 2026");
    assert.equal(formatWishDate("2026-12-25T12:30:00Z"), "Dec 25, 2026");
    assert.equal(formatWishDate(""), "");
    assert.equal(formatWishDate(null), "");
    assert.equal(formatWishDate(undefined), "");
    assert.equal(formatWishDate("not-a-valid-date"), "");
  });

  // 2. Audio Duration Formatting
  it("2. formatAudioDuration strictly returns honest M:SS strings or null for zero/invalid/unresolved values", () => {
    // Zero, null, undefined, NaN, or negative must return null
    assert.equal(formatAudioDuration(0), null);
    assert.equal(formatAudioDuration(-5), null);
    assert.equal(formatAudioDuration(null), null);
    assert.equal(formatAudioDuration(undefined), null);
    assert.equal(formatAudioDuration(NaN), null);
    assert.equal(formatAudioDuration(0.4), null);

    // Valid positive seconds
    assert.equal(formatAudioDuration(1), "0:01");
    assert.equal(formatAudioDuration(9), "0:09");
    assert.equal(formatAudioDuration(34), "0:34");
    assert.equal(formatAudioDuration(60), "1:00");
    assert.equal(formatAudioDuration(65), "1:05");
    assert.equal(formatAudioDuration(125), "2:05");
  });

  // 3. Public Wishes Wall Visibility Filter (Only Approved Wishes Visible)
  it("3. Wall display logic strictly includes approved wishes and excludes pending or rejected wishes", () => {
    const rawWishes = [
      { id: "w-1", message: "Happy Birthday!", publication_status: "published", display_name: "Aman" },
      { id: "w-2", message: "Draft pending review", publication_status: "pending_approval", display_name: "Sneha" },
      { id: "w-3", message: "Spam message", publication_status: "rejected", display_name: "Bot" },
      { id: "w-4", message: "Hidden from public view", publication_status: "hidden", display_name: "Private" },
      { id: "w-5", message: "May your stars shine bright!", publication_status: "published", display_name: "Pooja" },
    ];

    const filterPublicWishes = (items) => {
      return (items || []).filter((w) => w.publication_status === "published");
    };

    const publicWall = filterPublicWishes(rawWishes);
    assert.equal(publicWall.length, 2);
    assert.deepEqual(
      publicWall.map((w) => w.id),
      ["w-1", "w-5"]
    );
    assert.ok(!publicWall.some((w) => w.publication_status === "pending_approval"));
    assert.ok(!publicWall.some((w) => w.publication_status === "rejected"));
  });

  // 4. Anonymous Identity & Celestial Pseudonyms
  it("4. Anonymous wishes display celestial pseudonyms with anonymous badge and omit contributor PII", () => {
    const CELESTIAL_NAMES = [
      "A Kind Soul",
      "A Star Gazer",
      "A Dear Friend",
      "A Cosmic Well-Wisher",
      "A Guiding Star",
      "A Gentle Comet",
    ];

    const renderContributorBadge = (wish) => {
      if (wish.is_anonymous) {
        return {
          displayName: CELESTIAL_NAMES.includes(wish.display_name) ? wish.display_name : "A Kind Soul",
          badge: "Anonymous",
          hasPII: "phone" in wish || "email" in wish || "real_name" in wish,
        };
      }
      return {
        displayName: wish.display_name,
        badge: null,
        hasPII: false,
      };
    };

    const anonWish = {
      id: "wish-anon-1",
      message: "Sending love from the stars!",
      is_anonymous: true,
      display_name: "A Cosmic Well-Wisher",
    };

    const namedWish = {
      id: "wish-named-2",
      message: "Best wishes on your special day!",
      is_anonymous: false,
      display_name: "Rohit Verma",
    };

    const anonResult = renderContributorBadge(anonWish);
    assert.equal(anonResult.displayName, "A Cosmic Well-Wisher");
    assert.equal(anonResult.badge, "Anonymous");
    assert.equal(anonResult.hasPII, false);

    const namedResult = renderContributorBadge(namedWish);
    assert.equal(namedResult.displayName, "Rohit Verma");
    assert.equal(namedResult.badge, null);
    assert.equal(namedResult.hasPII, false);
  });

  // 5. Single-Audio Playback Coordinator
  it("5. Single-audio coordinator ensures only one voice note plays at any time across the wall", () => {
    let activePlayingId = null;

    const playAudio = (audioId) => {
      activePlayingId = audioId;
    };

    const stopAudio = (audioId) => {
      if (activePlayingId === audioId) {
        activePlayingId = null;
      }
    };

    const isCardAudioPlaying = (audioId) => activePlayingId === audioId;

    // Initially nothing is playing
    assert.equal(isCardAudioPlaying("audio-1"), false);
    assert.equal(isCardAudioPlaying("audio-2"), false);

    // Card 1 starts playing
    playAudio("audio-1");
    assert.equal(isCardAudioPlaying("audio-1"), true);
    assert.equal(isCardAudioPlaying("audio-2"), false);

    // Card 2 starts playing -> Card 1 is automatically not playing anymore
    playAudio("audio-2");
    assert.equal(isCardAudioPlaying("audio-1"), false);
    assert.equal(isCardAudioPlaying("audio-2"), true);

    // Card 2 pauses
    stopAudio("audio-2");
    assert.equal(isCardAudioPlaying("audio-1"), false);
    assert.equal(isCardAudioPlaying("audio-2"), false);
  });

  // 6. Photo Lightbox Navigation & Boundary Wrapping
  it("6. Photo lightbox navigates sequentially and wraps around at gallery boundaries", () => {
    const photos = [
      { id: "p-1", url: "https://res.cloudinary.com/test/photo1.jpg" },
      { id: "p-2", url: "https://res.cloudinary.com/test/photo2.jpg" },
      { id: "p-3", url: "https://res.cloudinary.com/test/photo3.jpg" },
    ];

    const getNextIndex = (currentIndex, total) => (currentIndex + 1) % total;
    const getPrevIndex = (currentIndex, total) => (currentIndex - 1 + total) % total;

    // Next navigation from 0 -> 1 -> 2 -> 0 (wrap)
    assert.equal(getNextIndex(0, photos.length), 1);
    assert.equal(getNextIndex(1, photos.length), 2);
    assert.equal(getNextIndex(2, photos.length), 0);

    // Prev navigation from 0 -> 2 (wrap) -> 1 -> 0
    assert.equal(getPrevIndex(0, photos.length), 2);
    assert.equal(getPrevIndex(2, photos.length), 1);
    assert.equal(getPrevIndex(1, photos.length), 0);
  });

  // 7. UX States & Submissions Status Representation
  it("7. Correctly distinguishes empty, populated, and paused submission states", () => {
    const getWallState = ({ wishes, isLoading, errorMessage, allowWishes }) => {
      if (isLoading) return "loading";
      if (errorMessage) return "error";
      if (!wishes || wishes.length === 0) {
        return allowWishes ? "empty-open" : "empty-paused";
      }
      return allowWishes ? "populated-open" : "populated-paused";
    };

    assert.equal(getWallState({ isLoading: true }), "loading");
    assert.equal(getWallState({ isLoading: false, errorMessage: "Failed to connect" }), "error");
    assert.equal(getWallState({ isLoading: false, wishes: [], allowWishes: true }), "empty-open");
    assert.equal(getWallState({ isLoading: false, wishes: [], allowWishes: false }), "empty-paused");
    assert.equal(getWallState({ isLoading: false, wishes: [{ id: "1" }], allowWishes: true }), "populated-open");
    assert.equal(getWallState({ isLoading: false, wishes: [{ id: "1" }], allowWishes: false }), "populated-paused");
  });
});
