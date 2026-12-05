// Test pictures for the mark (mark-embed.test.js), and what a screenshot
// and a recompression do to them: scale, crop, a JPEG's quantised DCT on
// the luminance, noise, and a change of brightness and contrast. Pure, so
// the tests run in plain Node.

/** @typedef {{ width: number, height: number, data: Uint8ClampedArray }} Picture */

/** @param {number} seed */
function random(seed) {
  let s = seed;
  return () => {
    s = (s + 0x6d2b79f5) | 0;
    let t = Math.imul(s ^ (s >>> 15), 1 | s);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/**
 * A picture with what a photo has: smooth light, hard edges, flat areas
 * and fine texture.
 * @param {number} width
 * @param {number} height
 * @param {number} seed
 * @returns {Picture}
 */
export function photo(width, height, seed) {
  const next = random(seed);
  const waves = Array.from({ length: 4 }, () => ({ fx: next() * 6, fy: next() * 6, p: next() * 6, c: [next(), next(), next()] }));
  const discs = Array.from({ length: 12 }, () => ({
    x: next() * width, y: next() * height, r: (0.05 + next() * 0.2) * Math.min(width, height), c: [next(), next(), next()].map((v) => v * 255),
  }));
  const grain = random(seed + 1);
  const data = new Uint8ClampedArray(width * height * 4);
  for (let r = 0; r < height; r++) {
    for (let c = 0; c < width; c++) {
      const u = c / width, v = r / height;
      let rgb = [0, 1, 2].map((ch) => 128 + waves.reduce((s, w) => s + 25 * w.c[ch] * Math.sin(w.fx * u * 6.28 + w.fy * v * 6.28 + w.p), 0));
      for (const d of discs) if ((c - d.x) ** 2 + (r - d.y) ** 2 < d.r ** 2) rgb = d.c;
      // The lower right quarter has fine texture, as hair or rope has.
      const g = u > 0.5 && v > 0.5 ? (grain() - 0.5) * 40 : 0;
      const p = (r * width + c) * 4;
      data[p] = rgb[0] + g; data[p + 1] = rgb[1] + g; data[p + 2] = rgb[2] + g; data[p + 3] = 255;
    }
  }
  return { width, height, data };
}

/**
 * One axis resampled: an area average when it shrinks, linear when it
 * grows, as a browser draws a picture smaller or larger than it is.
 * @param {Float32Array} src
 * @param {number} n The samples on the axis before.
 * @param {number} m The samples on the axis after.
 * @param {number} lines
 * @param {(line: number, i: number, size: number) => number} index Where sample i of a line is.
 * @returns {Float32Array}
 */
function axis(src, n, m, lines, index) {
  const out = new Float32Array(lines * m);
  for (let line = 0; line < lines; line++) {
    for (let i = 0; i < m; i++) {
      let v = 0;
      if (m <= n) {
        const a = (i * n) / m, b = ((i + 1) * n) / m;
        for (let j = Math.floor(a); j < Math.ceil(b); j++) v += src[index(line, j, n)] * (Math.min(b, j + 1) - Math.max(a, j));
        v /= b - a;
      } else {
        const x = Math.max(0, Math.min(n - 1, ((i + 0.5) * n) / m - 0.5));
        const j = Math.min(n - 2, Math.floor(x)), f = x - j;
        v = src[index(line, j, n)] * (1 - f) + src[index(line, j + 1, n)] * f;
      }
      out[index(line, i, m)] = v;
    }
  }
  return out;
}

/**
 * The picture scaled.
 * @param {Picture} pic
 * @param {number} scale
 * @returns {Picture}
 */
export function resize(pic, scale) {
  const width = Math.round(pic.width * scale), height = Math.round(pic.height * scale);
  const data = new Uint8ClampedArray(width * height * 4);
  for (let ch = 0; ch < 4; ch++) {
    const plane = new Float32Array(pic.width * pic.height);
    for (let i = 0; i < plane.length; i++) plane[i] = pic.data[i * 4 + ch];
    // Rows first (each row a line), then columns (each column a line).
    const rows = axis(plane, pic.width, width, pic.height, (line, i, size) => line * size + i);
    const both = axis(rows, pic.height, height, width, (line, i) => i * width + line);
    for (let i = 0; i < width * height; i++) data[i * 4 + ch] = both[i];
  }
  return { width, height, data };
}

/**
 * A part of the picture.
 * @param {Picture} pic
 * @param {number} x
 * @param {number} y
 * @param {number} part How much of each side to keep.
 * @returns {Picture}
 */
export function crop(pic, x, y, part) {
  const width = Math.round(pic.width * part), height = Math.round(pic.height * part);
  const data = new Uint8ClampedArray(width * height * 4);
  for (let r = 0; r < height; r++) {
    const from = ((r + y) * pic.width + x) * 4;
    data.set(pic.data.subarray(from, from + width * 4), r * width * 4);
  }
  return { width, height, data };
}

const LUMA = [16, 11, 10, 16, 24, 40, 51, 61, 12, 12, 14, 19, 26, 58, 60, 55, 14, 13, 16, 24, 40, 57, 69, 56, 14, 17, 22, 29, 51, 87, 80, 62,
  18, 22, 37, 56, 68, 109, 103, 77, 24, 35, 55, 64, 81, 104, 113, 92, 49, 64, 78, 87, 103, 121, 120, 101, 72, 92, 95, 98, 112, 100, 103, 99];

/**
 * The DCT's normalising factor.
 * @param {number} u
 */
function alpha(u) {
  return u === 0 ? Math.SQRT1_2 : 1;
}

/**
 * What a JPEG at this quality does to the luminance: each 8 × 8 block's DCT
 * rounded to the quantisation table. The colour is left as it is.
 * @param {Picture} pic
 * @param {number} quality
 * @returns {Picture}
 */
export function jpegY(pic, quality) {
  const scale = quality < 50 ? 5000 / quality : 200 - 2 * quality;
  const q = LUMA.map((v) => Math.max(1, Math.floor((v * scale + 50) / 100)));
  const cos = Array.from({ length: 64 }, (_, i) => Math.cos(((2 * (i % 8) + 1) * Math.floor(i / 8) * Math.PI) / 16));
  const { width, height } = pic;
  const data = new Uint8ClampedArray(pic.data);
  const block = new Float64Array(64), coef = new Float64Array(64);
  for (let by = 0; by + 8 <= height; by += 8) {
    for (let bx = 0; bx + 8 <= width; bx += 8) {
      for (let i = 0; i < 64; i++) {
        const p = ((by + (i >> 3)) * width + bx + (i & 7)) * 4;
        block[i] = 0.299 * data[p] + 0.587 * data[p + 1] + 0.114 * data[p + 2] - 128;
      }
      for (let v = 0; v < 8; v++) {
        for (let u = 0; u < 8; u++) {
          let s = 0;
          for (let y = 0; y < 8; y++) for (let x = 0; x < 8; x++) s += block[y * 8 + x] * cos[u * 8 + x] * cos[v * 8 + y];
          const c = 0.25 * alpha(u) * alpha(v) * s;
          coef[v * 8 + u] = Math.round(c / q[v * 8 + u]) * q[v * 8 + u];
        }
      }
      for (let y = 0; y < 8; y++) {
        for (let x = 0; x < 8; x++) {
          let s = 0;
          for (let v = 0; v < 8; v++) for (let u = 0; u < 8; u++) s += alpha(u) * alpha(v) * coef[v * 8 + u] * cos[u * 8 + x] * cos[v * 8 + y];
          const p = ((by + y) * width + bx + x) * 4;
          const change = 0.25 * s - block[y * 8 + x];
          data[p] += change; data[p + 1] += change; data[p + 2] += change;
        }
      }
    }
  }
  return { width, height, data };
}

/**
 * Gaussian noise.
 * @param {Picture} pic
 * @param {number} sigma
 * @returns {Picture}
 */
export function noise(pic, sigma) {
  const next = random(99);
  const data = new Uint8ClampedArray(pic.data);
  for (let i = 0; i < data.length; i++) {
    if (i % 4 === 3) continue;
    data[i] += sigma * Math.sqrt(-2 * Math.log(next() || 1e-9)) * Math.cos(2 * Math.PI * next());
  }
  return { width: pic.width, height: pic.height, data };
}

/**
 * Contrast and brightness changed.
 * @param {Picture} pic
 * @param {number} contrast
 * @param {number} brightness
 * @returns {Picture}
 */
export function shift(pic, contrast, brightness) {
  const data = new Uint8ClampedArray(pic.data);
  for (let i = 0; i < data.length; i++) if (i % 4 !== 3) data[i] = (data[i] - 128) * contrast + 128 + brightness;
  return { width: pic.width, height: pic.height, data };
}

/**
 * Peak signal-to-noise ratio between two pictures' colours, in dB.
 * @param {Uint8ClampedArray} a
 * @param {Uint8ClampedArray} b
 */
export function psnr(a, b) {
  let sum = 0, n = 0;
  for (let i = 0; i < a.length; i++) {
    if (i % 4 === 3) continue;
    sum += (a[i] - b[i]) ** 2;
    n++;
  }
  return 10 * Math.log10((255 * 255) / (sum / n));
}
