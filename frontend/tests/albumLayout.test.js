import { describe, it } from "node:test";
import assert from "node:assert/strict";
import {
  buildAlbumSpreads,
  getStackThickness,
  formatSpreadRange,
  getAlbumMaterial,
  DEFAULT_FRAME_PREF,
  normalizeFramePref,
  getFrameImageStyle,
} from "../src/utils/albumLayout.js";
import {
  synthesizeAlbumSoundSamples,
  encodeWavBytes,
} from "../src/utils/albumSound.js";

function makePhotos(count) {
  return Array.from({ length: count }, (_, i) => ({
    id: `photo-${i + 1}`,
    caption: `Memory caption #${i + 1}`,
    storage_path: `https://res.cloudinary.com/demo/image/upload/p${i + 1}.jpg`,
  }));
}

function extractEntries(spreads) {
  const entries = [];
  for (const sp of spreads) {
    entries.push(...sp.left.items, ...sp.right.items);
  }
  return entries;
}

describe("albumLayout utility", () => {
  it("returns empty spreads array for 0 photos", () => {
    assert.deepEqual(buildAlbumSpreads([]), []);
    assert.deepEqual(buildAlbumSpreads(), []);
  });

  it("pairs a single photo with a dedication keepsake plate", () => {
    const photos = makePhotos(1);
    const spreads = buildAlbumSpreads(photos);
    assert.equal(spreads.length, 1);
    assert.equal(spreads[0].left.layout, "dedication");
    assert.equal(spreads[0].right.layout, "hero-1");
    assert.equal(spreads[0].right.items[0].photo.id, "photo-1");
    assert.equal(formatSpreadRange(spreads[0], 1), "Photo 1 of 1");
  });

  it("creates reference-style collage-3 + hero-1 spread for 4 photos", () => {
    const photos = makePhotos(4);
    const spreads = buildAlbumSpreads(photos);
    assert.equal(spreads.length, 1);
    assert.equal(spreads[0].left.layout, "collage-3");
    assert.equal(spreads[0].left.items.length, 3);
    assert.equal(spreads[0].right.layout, "hero-1");
    assert.equal(spreads[0].right.items.length, 1);
    assert.equal(formatSpreadRange(spreads[0], 4), "Photos 1–4 of 4");
  });

  it("preserves every photo exactly once in original order for counts 1..15", () => {
    for (let count = 1; count <= 15; count++) {
      const photos = makePhotos(count);
      const spreads = buildAlbumSpreads(photos);
      const entries = extractEntries(spreads);

      assert.equal(entries.length, count, `Count ${count}: total entries mismatch`);
      const indices = entries.map((e) => e.photoIndex).sort((a, b) => a - b);
      const expected = Array.from({ length: count }, (_, i) => i);
      assert.deepEqual(indices, expected, `Count ${count}: missing or duplicate photoIndex`);

      for (const entry of entries) {
        assert.equal(entry.photo.caption, `Memory caption #${entry.photoIndex + 1}`);
      }
    }
  });

  it("alternates left/right rhythm for 11 photos (Kuheli production count)", () => {
    const photos = makePhotos(11);
    const spreads = buildAlbumSpreads(photos);
    assert.equal(spreads.length, 3);

    // Spread 1: collage-3 left + hero-1 right (photos 1–4)
    assert.equal(spreads[0].left.layout, "collage-3");
    assert.equal(spreads[0].right.layout, "hero-1");
    assert.equal(formatSpreadRange(spreads[0], 11), "Photos 1–4 of 11");

    // Spread 2: hero-1 left + collage-3 right (photos 5–8)
    assert.equal(spreads[1].left.layout, "hero-1");
    assert.equal(spreads[1].right.layout, "collage-3");
    assert.equal(formatSpreadRange(spreads[1], 11), "Photos 5–8 of 11");

    // Spread 3: split-2 left + hero-1 right (photos 9–11)
    assert.equal(spreads[2].left.layout, "split-2");
    assert.equal(spreads[2].right.layout, "hero-1");
    assert.equal(formatSpreadRange(spreads[2], 11), "Photos 9–11 of 11");
  });

  it("computes realistic left/right stack thickness shifting as pages turn", () => {
    const start = getStackThickness(0, 3, 4, 14);
    const mid = getStackThickness(1, 3, 4, 14);
    const end = getStackThickness(2, 3, 4, 14);

    assert.equal(start.left, 4);
    assert.equal(start.right, 14);
    assert.equal(mid.left, 9);
    assert.equal(mid.right, 9);
    assert.equal(end.left, 14);
    assert.equal(end.right, 4);
  });

  it("provides dedicated material tokens for all 4 themes with safe fallback", () => {
    for (const id of ["celestial-blush", "lavender-dream", "rose-quartz", "midnight-starlight"]) {
      const mat = getAlbumMaterial(id);
      assert.ok(mat.coverOuter);
      assert.ok(mat.pageSurface);
      assert.ok(mat.matBg);
      assert.ok(mat.edgeColor);
    }
    assert.equal(getAlbumMaterial("midnight-starlight").isDark, false);
    assert.equal(getAlbumMaterial("celestial-blush").isDark, false);
    // Ensure each theme receives its own distinct complementing hardcover color
    const covers = new Set(
      ["celestial-blush", "lavender-dream", "rose-quartz", "midnight-starlight"].map(
        (id) => getAlbumMaterial(id).coverOuter
      )
    );
    assert.equal(covers.size, 4);
    assert.deepEqual(getAlbumMaterial("unknown-theme"), getAlbumMaterial("celestial-blush"));
  });

  it("normalizes and bounds photo frame adjustments safely", () => {
    assert.deepEqual(normalizeFramePref(), DEFAULT_FRAME_PREF);
    assert.deepEqual(
      normalizeFramePref({ fit: "contain", zoom: 5, posX: -20, posY: 140, captionStyle: "overlay" }),
      { fit: "contain", zoom: 2.2, posX: 0, posY: 100, captionStyle: "overlay" }
    );
    assert.deepEqual(
      normalizeFramePref({ fit: "invalid", zoom: "abc", posX: NaN, posY: 32.6, captionStyle: "bogus" }),
      { fit: "cover", zoom: 1, posX: 50, posY: 33, captionStyle: "frame" }
    );
  });

  it("computes accurate CSS image styles for preview & album frames", () => {
    assert.deepEqual(getFrameImageStyle({ fit: "cover", zoom: 1, posX: 50, posY: 50 }), {
      objectFit: "cover",
      objectPosition: "50% 50%",
      transform: undefined,
      transformOrigin: "50% 50%",
    });
    assert.deepEqual(getFrameImageStyle({ fit: "contain", zoom: 1.45, posX: 25, posY: 80 }), {
      objectFit: "contain",
      objectPosition: "25% 80%",
      transform: "scale(1.45)",
      transformOrigin: "25% 80%",
    });
  });

  it("synthesizes valid loud 16-bit PCM WAV buffers for all 4 album sound effects", () => {
    for (const kind of ["flipForward", "flipBackward", "coverOpen", "coverClose"]) {
      const samples = synthesizeAlbumSoundSamples(kind);
      assert.ok(samples.length > 5000, `${kind} too short`);
      let peak = 0;
      for (let i = 0; i < samples.length; i++) {
        assert.ok(Number.isFinite(samples[i]), `${kind} contains non-finite sample`);
        const a = Math.abs(samples[i]);
        if (a > peak) peak = a;
      }
      assert.ok(peak > 0.7 && peak <= 1.0, `${kind} peak amplitude out of range: ${peak}`);

      const wav = encodeWavBytes(samples);
      const header = String.fromCharCode(...wav.slice(0, 4));
      const format = String.fromCharCode(...wav.slice(8, 12));
      assert.equal(header, "RIFF");
      assert.equal(format, "WAVE");
      assert.equal(wav.length, 44 + samples.length * 2);
    }
  });
});
