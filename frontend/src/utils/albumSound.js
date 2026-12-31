/**
 * Real-waveform PCM WAV generator for physical photo album sound effects.
 * Playing real WAV data via HTMLAudioElement avoids Web Audio API suspension
 * issues across Safari, iOS, Chrome, and Firefox, guaranteeing crisp audible
 * paper-turn & leather-hardcover SFX on the very first click.
 */

const SAMPLE_RATE = 22050;

/**
 * Seeded PRNG so the paper sound is crisp, consistent, and testable in Node.
 */
function createRng(seed = 1337) {
  let s = seed >>> 0;
  return () => {
    s = (s * 1664525 + 1013904223) >>> 0;
    return (s / 0xffffffff) * 2 - 1;
  };
}

/**
 * Single-pole bandpass helper for natural paper-fiber swoosh filtering.
 */
function generatePaperBurst(samples, { startSec, durSec, freqStart, freqEnd, peak, seed, q = 0.25 }) {
  const rng = createRng(seed);
  const startIdx = Math.max(0, Math.floor(startSec * SAMPLE_RATE));
  const length = Math.min(samples.length - startIdx, Math.floor(durSec * SAMPLE_RATE));
  if (length <= 0) return;

  let lp = 0;
  let hpPrev = 0;
  let hpOut = 0;

  for (let i = 0; i < length; i++) {
    const t = i / length;
    const freq = freqStart + (freqEnd - freqStart) * t;
    const alpha = Math.min(0.95, Math.max(0.02, (2 * Math.PI * freq) / SAMPLE_RATE));

    const white = rng();
    // Low-pass shapes body warmth
    lp += alpha * (white - lp);
    // High-pass strips sub-rumble for crisp papery sheen
    const hpAlpha = Math.max(0.55, 0.96 - q * 0.4);
    hpOut = hpAlpha * (hpOut + lp - hpPrev);
    hpPrev = lp;

    // Smooth asymmetric paper-turn envelope (quick lift, natural settle)
    const attack = Math.min(1, t / 0.14);
    const decay = Math.pow(Math.max(0, 1 - t), 1.35);
    const env = attack * decay;

    samples[startIdx + i] += hpOut * env * peak;
  }
}

/**
 * Soft resonant padded hardcover thud (sine pitch drop + gentle cloth brush).
 */
function generateCoverThud(samples, { startSec, durSec, freqStart, freqEnd, peak }) {
  const startIdx = Math.max(0, Math.floor(startSec * SAMPLE_RATE));
  const length = Math.min(samples.length - startIdx, Math.floor(durSec * SAMPLE_RATE));
  let phase = 0;

  for (let i = 0; i < length; i++) {
    const t = i / length;
    const freq = freqStart + (freqEnd - freqStart) * Math.pow(t, 0.7);
    phase += (2 * Math.PI * freq) / SAMPLE_RATE;
    const env = Math.min(1, t / 0.04) * Math.pow(Math.max(0, 1 - t), 2.4);
    samples[startIdx + i] += Math.sin(phase) * env * peak;
  }
}

/**
 * Normalize samples so every sound effect is unmistakably audible with zero clipping.
 */
function normalizeSamples(samples, targetPeak = 0.85) {
  let maxAbs = 0;
  for (let i = 0; i < samples.length; i++) {
    const abs = Math.abs(samples[i]);
    if (abs > maxAbs) maxAbs = abs;
  }
  if (maxAbs < 1e-5) return samples;
  const scale = targetPeak / maxAbs;
  for (let i = 0; i < samples.length; i++) {
    samples[i] = Math.max(-1, Math.min(1, samples[i] * scale));
  }
  return samples;
}

/**
 * Encode Float32 PCM samples into a valid 16-bit mono RIFF WAVE Uint8Array.
 */
export function encodeWavBytes(samples, sampleRate = SAMPLE_RATE) {
  const numSamples = samples.length;
  const dataSize = numSamples * 2;
  const buffer = new ArrayBuffer(44 + dataSize);
  const view = new DataView(buffer);

  const writeStr = (offset, str) => {
    for (let i = 0; i < str.length; i++) {
      view.setUint8(offset + i, str.charCodeAt(i));
    }
  };

  writeStr(0, "RIFF");
  view.setUint32(4, 36 + dataSize, true);
  writeStr(8, "WAVE");
  writeStr(12, "fmt ");
  view.setUint32(16, 16, true); // PCM chunk size
  view.setUint16(20, 1, true); // PCM format
  view.setUint16(22, 1, true); // Mono
  view.setUint32(24, sampleRate, true);
  view.setUint32(28, sampleRate * 2, true); // Byte rate
  view.setUint16(32, 2, true); // Block align
  view.setUint16(34, 16, true); // Bits per sample
  writeStr(36, "data");
  view.setUint32(40, dataSize, true);

  let offset = 44;
  for (let i = 0; i < numSamples; i++) {
    const s = Math.max(-1, Math.min(1, samples[i]));
    view.setInt16(offset, s < 0 ? s * 0x8000 : s * 0x7fff, true);
    offset += 2;
  }

  return new Uint8Array(buffer);
}

/**
 * Build raw PCM Float32 samples for one of the four album sounds.
 * @param {"flipForward" | "flipBackward" | "coverOpen" | "coverClose"} kind
 */
export function synthesizeAlbumSoundSamples(kind) {
  if (kind === "flipForward" || kind === "flipBackward") {
    const samples = new Float32Array(Math.floor(SAMPLE_RATE * 0.44));
    const fwd = kind === "flipForward";
    generatePaperBurst(samples, {
      startSec: 0,
      durSec: 0.28,
      freqStart: fwd ? 950 : 2100,
      freqEnd: fwd ? 2900 : 1050,
      peak: 0.9,
      seed: fwd ? 101 : 202,
      q: 0.25,
    });
    generatePaperBurst(samples, {
      startSec: 0.16,
      durSec: 0.24,
      freqStart: fwd ? 2600 : 1850,
      freqEnd: fwd ? 1200 : 900,
      peak: 0.72,
      seed: fwd ? 303 : 404,
      q: 0.18,
    });
    return normalizeSamples(samples, 0.85);
  }

  if (kind === "coverOpen") {
    const samples = new Float32Array(Math.floor(SAMPLE_RATE * 0.56));
    generatePaperBurst(samples, {
      startSec: 0,
      durSec: 0.36,
      freqStart: 620,
      freqEnd: 2250,
      peak: 0.9,
      seed: 505,
      q: 0.35,
    });
    generatePaperBurst(samples, {
      startSec: 0.18,
      durSec: 0.34,
      freqStart: 1450,
      freqEnd: 2800,
      peak: 0.7,
      seed: 606,
      q: 0.2,
    });
    // Tiny antique brass ring lift
    generateCoverThud(samples, {
      startSec: 0.04,
      durSec: 0.09,
      freqStart: 640,
      freqEnd: 460,
      peak: 0.18,
    });
    return normalizeSamples(samples, 0.86);
  }

  // coverClose: linen sweep + firm padded hardcover thud
  const samples = new Float32Array(Math.floor(SAMPLE_RATE * 0.62));
  generatePaperBurst(samples, {
    startSec: 0,
    durSec: 0.34,
    freqStart: 2200,
    freqEnd: 650,
    peak: 0.82,
    seed: 707,
    q: 0.32,
  });
  generateCoverThud(samples, {
    startSec: 0.26,
    durSec: 0.28,
    freqStart: 155,
    freqEnd: 46,
    peak: 0.95,
  });
  return normalizeSamples(samples, 0.88);
}

/**
 * Lazily cached HTMLAudioElement player using real WAV Blob URLs.
 */
class AlbumSoundPlayer {
  constructor() {
    this.urls = {};
  }

  _getUrl(kind) {
    if (typeof window === "undefined" || typeof Blob === "undefined" || !URL?.createObjectURL) {
      return null;
    }
    if (!this.urls[kind]) {
      const samples = synthesizeAlbumSoundSamples(kind);
      const bytes = encodeWavBytes(samples, SAMPLE_RATE);
      const blob = new Blob([bytes], { type: "audio/wav" });
      this.urls[kind] = URL.createObjectURL(blob);
    }
    return this.urls[kind];
  }

  play(kind) {
    const url = this._getUrl(kind);
    if (!url) return;
    try {
      const audio = new Audio(url);
      audio.volume = 0.85;
      audio.currentTime = 0;
      const promise = audio.play();
      if (promise && typeof promise.catch === "function") {
        promise.catch(() => {
          // Browser blocked autoplay silently
        });
      }
    } catch {
      // Safe fallback
    }
  }

  playFlip(direction = 1) {
    this.play(direction >= 0 ? "flipForward" : "flipBackward");
  }

  playCover(isOpening = true) {
    this.play(isOpening ? "coverOpen" : "coverClose");
  }
}

export const albumSound = new AlbumSoundPlayer();
export default albumSound;
