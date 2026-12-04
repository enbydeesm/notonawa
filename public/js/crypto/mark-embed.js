// The invisible mark on a shared photo that a device opens, and on each
// frame of a shared video it adds (crypto/mark.js says what the mark id
// means). Pure: it works on pixels, { width, height, data } as ImageData
// holds them, and changes them in place.
//
// The mark is spread-spectrum noise in the luminance. A tile of 32 × 32
// chips, each a square of `chip` pixels, repeats over the whole photo:
//
// - a quarter of the chips are a fixed sync pattern, the same in every
//   photo, so that the decoder finds the tiles' size and place again after
//   a screenshot scales or crops the photo;
// - the others carry 80 bits (the 64-bit mark id and a CRC-16) in a
//   convolutional code of rate 1/3, each coded bit on 2 or 3 chips with a
//   pseudo-random sign.
//
// Each tile holds the whole payload, so a crop that keeps one or more tiles
// still holds it, and the decoder adds the tiles together, which is what
// lets the mark survive recompression. The strength follows the texture
// around each pixel: less on flat areas, where noise shows.
//
// The pattern comes from a fixed public seed. The mark hides nothing: the
// mark id is random, and only the holder of the offline mark key can open
// what it points to. The decoder is scripts/mark/decode.mjs.

export const TILE = 32;
const CHIPS = TILE * TILE;
const SYNC = CHIPS / 4;
export const ID_BYTES = 8;
/** Payload bits: the mark id, then its CRC-16. */
export const BITS = ID_BYTES * 8 + 16;
/** The convolutional code: constraint length 7, three generators. */
export const MEMORY = 6;
export const GENERATORS = [0o133, 0o165, 0o171];
/** Coded bits: three for each payload bit and each of the zeros that end it. */
export const CODED = (BITS + MEMORY) * GENERATORS.length;
const SEED = 0x6e6f746f; // "noto"

/** Strength on a flat area, and how much the local texture adds, in levels of 255. */
const FLAT = 0.5;
const TEXTURE = 0.15;
const MOST = 2.5;

/**
 * The tile: for each chip, its sign in the sync pattern (role -1) or the
 * coded bit it carries (role ≥ 0) and that chip's sign.
 * @typedef {{ role: Int16Array, sign: Int8Array }} Pattern
 */

/** @type {Pattern | null} */
let cached = null;

/** @returns {Pattern} */
export function pattern() {
  if (cached) return cached;
  let s = SEED;
  const next = () => {
    // mulberry32: small, and the same everywhere.
    s = (s + 0x6d2b79f5) | 0;
    let t = Math.imul(s ^ (s >>> 15), 1 | s);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
  const order = Array.from({ length: CHIPS }, (_, i) => i);
  for (let i = CHIPS - 1; i > 0; i--) {
    const j = Math.floor(next() * (i + 1));
    [order[i], order[j]] = [order[j], order[i]];
  }
  const role = new Int16Array(CHIPS);
  const sign = new Int8Array(CHIPS);
  order.forEach((chip, k) => {
    role[chip] = k < SYNC ? -1 : (k - SYNC) % CODED;
    sign[chip] = next() < 0.5 ? -1 : 1;
  });
  cached = { role, sign };
  return cached;
}

/**
 * CRC-16/CCITT-FALSE.
 * @param {Uint8Array} bytes
 * @returns {number}
 */
export function crc16(bytes) {
  let crc = 0xffff;
  for (const b of bytes) {
    crc ^= b << 8;
    for (let i = 0; i < 8; i++) crc = crc & 0x8000 ? ((crc << 1) ^ 0x1021) & 0xffff : (crc << 1) & 0xffff;
  }
  return crc;
}

/**
 * The payload's bits, as +1 and -1.
 * @param {Uint8Array} id ID_BYTES bytes
 * @returns {Int8Array}
 */
export function payloadBits(id) {
  if (id.length !== ID_BYTES) throw new Error("A mark id is 8 bytes.");
  const crc = crc16(id);
  const bytes = [...id, crc >> 8, crc & 0xff];
  const bits = new Int8Array(BITS);
  for (let i = 0; i < BITS; i++) bits[i] = (bytes[i >> 3] >> (7 - (i & 7))) & 1 ? 1 : -1;
  return bits;
}

/**
 * The number of 1 bits.
 * @param {number} n
 */
export function ones(n) {
  let count = 0;
  for (let v = n; v; v &= v - 1) count++;
  return count;
}

/**
 * The payload's coded bits, as +1 and -1: each payload bit, then MEMORY
 * zeros, goes into a shift register, and each generator gives the parity
 * of the bits it picks from the register.
 * @param {Uint8Array} id ID_BYTES bytes
 * @returns {Int8Array}
 */
export function codedBits(id) {
  const bits = payloadBits(id);
  const out = new Int8Array(CODED);
  let state = 0;
  for (let i = 0; i < BITS + MEMORY; i++) {
    const bit = i < BITS && bits[i] > 0 ? 1 : 0;
    state = ((state << 1) | bit) & ((1 << (MEMORY + 1)) - 1);
    GENERATORS.forEach((g, j) => {
      out[i * GENERATORS.length + j] = ones(state & g) & 1 ? 1 : -1;
    });
  }
  return out;
}

/**
 * The chip's size for a photo. A larger photo gets larger chips. Then the
 * chips stay big enough when a screenshot shrinks the photo.
 * @param {number} width
 * @param {number} height
 */
export function chipFor(width, height) {
  return Math.min(8, Math.max(4, Math.round(Math.max(width, height) / 256)));
}

/**
 * Each pixel's luminance.
 * @param {{ width: number, height: number, data: Uint8ClampedArray | Uint8Array }} image
 * @returns {Float32Array}
 */
export function luminance({ width, height, data }) {
  const y = new Float32Array(width * height);
  for (let i = 0, p = 0; i < y.length; i++, p += 4) y[i] = 0.299 * data[p] + 0.587 * data[p + 1] + 0.114 * data[p + 2];
  return y;
}

/**
 * Each pixel's local texture: the standard deviation of the luminance in
 * the 5 × 5 square round it (through summed-area tables).
 * @param {Float32Array} y
 * @param {number} width
 * @param {number} height
 * @returns {Float32Array}
 */
function texture(y, width, height) {
  const w1 = width + 1;
  const sum = new Float64Array(w1 * (height + 1));
  const sq = new Float64Array(w1 * (height + 1));
  for (let r = 0; r < height; r++) {
    let rs = 0, rq = 0;
    for (let c = 0; c < width; c++) {
      const v = y[r * width + c];
      rs += v; rq += v * v;
      sum[(r + 1) * w1 + c + 1] = sum[r * w1 + c + 1] + rs;
      sq[(r + 1) * w1 + c + 1] = sq[r * w1 + c + 1] + rq;
    }
  }
  const out = new Float32Array(width * height);
  for (let r = 0; r < height; r++) {
    const r0 = Math.max(0, r - 2), r1 = Math.min(height, r + 3);
    for (let c = 0; c < width; c++) {
      const c0 = Math.max(0, c - 2), c1 = Math.min(width, c + 3);
      const n = (r1 - r0) * (c1 - c0);
      const s = sum[r1 * w1 + c1] - sum[r0 * w1 + c1] - sum[r1 * w1 + c0] + sum[r0 * w1 + c0];
      const q = sq[r1 * w1 + c1] - sq[r0 * w1 + c1] - sq[r1 * w1 + c0] + sq[r0 * w1 + c0];
      out[r * width + c] = Math.sqrt(Math.max(0, q / n - (s / n) ** 2));
    }
  }
  return out;
}

/**
 * A video frame's mark is stronger, on chips of VIDEO_CHIP pixels or more.
 * The encoder's H.264 at 1.2 Mbps, and then a screenshot of one frame
 * shrunk to half size, wipe out a photo's mark. This one survives both.
 * It changes the frame by about 40 dB PSNR (a photo: about 45 dB).
 */
export const VIDEO_CHIP = 6;
const VIDEO_GAIN = 2;

/**
 * Adds the mark to the photo's pixels, in place. A Uint8ClampedArray
 * rounds and clamps each change.
 * @param {{ width: number, height: number, data: Uint8ClampedArray }} image
 * @param {Uint8Array} id the mark id, ID_BYTES bytes
 * @param {{ video?: boolean }} [options] video: the image is a video's frame
 */
export function embedMark(image, id, { video = false } = {}) {
  const { width, height, data } = image;
  const { role, sign } = pattern();
  const bits = codedBits(id);
  const chip = video ? Math.max(VIDEO_CHIP, chipFor(width, height)) : chipFor(width, height);
  const gain = video ? VIDEO_GAIN : 1;
  const tex = texture(luminance(image), width, height);
  for (let r = 0; r < height; r++) {
    const row = (Math.floor(r / chip) % TILE) * TILE;
    for (let c = 0; c < width; c++) {
      const k = row + (Math.floor(c / chip) % TILE);
      const value = role[k] < 0 ? sign[k] : sign[k] * bits[role[k]];
      const i = r * width + c;
      const delta = gain * value * Math.min(MOST, FLAT + TEXTURE * tex[i]);
      const p = i * 4;
      data[p] += delta; data[p + 1] += delta; data[p + 2] += delta;
    }
  }
}
