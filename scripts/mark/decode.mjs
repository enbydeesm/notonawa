// Reads the mark (public/js/crypto/mark-embed.js) from a photo or a
// screenshot that holds one. Pure: it works on pixels, { width, height,
// data } as ImageData holds them. Only the offline scripts use it, so the
// app does not ship it.
//
// 1. A high-pass filter removes the picture and keeps the noise, the mark
//    included.
// 2. The tile repeats, so the rows' and columns' autocorrelation has peaks
//    at the tile's period: that gives the scale, whatever the screenshot did
//    to it.
// 3. Near that period, each candidate chip size folds the residual into one
//    tile, and a cyclic search finds where the sync pattern lines up: that
//    gives the tiles' place, whatever the crop did.
// 4. The payload chips at that place give the bits, and the CRC says whether
//    they are a mark.

import { TILE, BITS, ID_BYTES, MEMORY, GENERATORS, CODED, pattern, crc16, ones, luminance } from "../../public/js/crypto/mark-embed.js";

const CHIPS = TILE * TILE;
/** The sync correlation, in standard deviations of noise, that counts as a mark. */
const SYNC_Z = 5;

/**
 * An in-place radix-2 FFT.
 * @param {Float64Array} re
 * @param {Float64Array} im
 * @param {boolean} inverse
 */
function fft(re, im, inverse) {
  const n = re.length;
  for (let i = 1, j = 0; i < n; i++) {
    let bit = n >> 1;
    for (; j & bit; bit >>= 1) j ^= bit;
    j ^= bit;
    if (i < j) {
      [re[i], re[j]] = [re[j], re[i]];
      [im[i], im[j]] = [im[j], im[i]];
    }
  }
  for (let len = 2; len <= n; len <<= 1) {
    const angle = ((inverse ? 2 : -2) * Math.PI) / len;
    const wr = Math.cos(angle), wi = Math.sin(angle);
    for (let i = 0; i < n; i += len) {
      let cr = 1, ci = 0;
      for (let k = 0; k < len / 2; k++) {
        const a = i + k, b = a + len / 2;
        const tr = re[b] * cr - im[b] * ci, ti = re[b] * ci + im[b] * cr;
        re[b] = re[a] - tr; im[b] = im[a] - ti;
        re[a] += tr; im[a] += ti;
        const nr = cr * wr - ci * wi;
        ci = cr * wi + ci * wr; cr = nr;
      }
    }
  }
}

/**
 * The luminance less its mean over the square of side 2 × radius + 1 round
 * each pixel.
 * @param {Float32Array} y
 * @param {number} width
 * @param {number} height
 * @param {number} radius
 * @returns {Float32Array}
 */
export function highPass(y, width, height, radius) {
  const w1 = width + 1;
  const sum = new Float64Array(w1 * (height + 1));
  for (let r = 0; r < height; r++) {
    let rs = 0;
    for (let c = 0; c < width; c++) {
      rs += y[r * width + c];
      sum[(r + 1) * w1 + c + 1] = sum[r * w1 + c + 1] + rs;
    }
  }
  const out = new Float32Array(width * height);
  for (let r = 0; r < height; r++) {
    const r0 = Math.max(0, r - radius), r1 = Math.min(height, r + radius + 1);
    for (let c = 0; c < width; c++) {
      const c0 = Math.max(0, c - radius), c1 = Math.min(width, c + radius + 1);
      const s = sum[r1 * w1 + c1] - sum[r0 * w1 + c1] - sum[r1 * w1 + c0] + sum[r0 * w1 + c0];
      out[r * width + c] = y[r * width + c] - s / ((r1 - r0) * (c1 - c0));
    }
  }
  return out;
}

/**
 * The mean autocorrelation of the residual's rows and columns, by lag.
 * @param {Float32Array} res
 * @param {number} width
 * @param {number} height
 * @returns {Float64Array}
 */
function autocorrelation(res, width, height) {
  const maxLag = Math.floor(Math.max(width, height) / 2);
  const acf = new Float64Array(maxLag + 1);
  /**
   * @param {number} count
   * @param {number} length
   * @param {(line: number, i: number) => number} at
   */
  const lines = (count, length, at) => {
    let n = 1;
    while (n < length * 2) n <<= 1;
    const step = Math.max(1, Math.floor(count / 512));
    for (let line = 0; line < count; line += step) {
      const re = new Float64Array(n), im = new Float64Array(n);
      for (let i = 0; i < length; i++) re[i] = at(line, i);
      fft(re, im, false);
      for (let i = 0; i < n; i++) {
        re[i] = re[i] * re[i] + im[i] * im[i];
        im[i] = 0;
      }
      fft(re, im, true);
      if (re[0] <= 0) continue;
      // Each lag over how many pairs it had, so that long lags count fully.
      const last = Math.min(maxLag, length - 1);
      for (let lag = 0; lag <= last; lag++) acf[lag] += (re[lag] / re[0]) * (length / (length - lag));
    }
  };
  lines(height, width, (r, c) => res[r * width + c]);
  lines(width, height, (c, r) => res[r * width + c]);
  return acf;
}

/**
 * Whether a lag is a local peak.
 * @param {Float64Array} acf
 * @param {number} lag
 */
function isPeak(acf, lag) {
  return lag > 0 && lag < acf.length - 1 && acf[lag] >= acf[lag - 1] && acf[lag] >= acf[lag + 1];
}

/**
 * The highest lag within 2 of this one, to a fraction of a pixel.
 * @param {Float64Array} acf
 * @param {number} lag
 */
function refinePeak(acf, lag) {
  let top = lag;
  for (let d = -2; d <= 2; d++) {
    const at = lag + d;
    if (at > 0 && at < acf.length - 1 && acf[at] > acf[top]) top = at;
  }
  const a = acf[top - 1], b = acf[top], c = acf[top + 1];
  const curve = a - 2 * b + c;
  return top + (curve < 0 ? (0.5 * (a - c)) / curve : 0);
}

/**
 * A period refined by the peaks at its multiples. The peak at k periods
 * gives k times the period. A far peak's error is a smaller part of it, so
 * it counts k times.
 * @param {Float64Array} acf
 * @param {number} lag
 */
function withMultiples(acf, lag) {
  let period = refinePeak(acf, lag);
  let total = period, weight = 1;
  for (let k = 2; Math.round(period * k) < acf.length - 3; k++) {
    total += refinePeak(acf, Math.round(period * k));
    weight += k;
    period = total / weight;
  }
  return period;
}

/**
 * The periods in pixels that the tile could have: the strongest peaks of
 * the autocorrelation past the chips' own width, and half and a third of
 * each, in case a peak is a multiple of the period. The picture can make
 * peaks of its own, so the decoder tries each.
 * @param {Float64Array} acf
 * @returns {number[]}
 */
export function periodCandidates(acf) {
  const from = 40;
  const peaks = [];
  for (let lag = from; lag < acf.length; lag++) if (isPeak(acf, lag)) peaks.push(lag);
  peaks.sort((a, b) => acf[b] - acf[a]);
  /** @type {number[]} */
  const periods = [];
  for (const lag of peaks.slice(0, 4)) {
    for (const part of [1, 2, 3]) {
      if (lag / part < from) continue;
      const period = withMultiples(acf, Math.round(lag / part));
      if (!periods.some((p) => Math.abs(p / period - 1) < 0.02)) periods.push(period);
    }
  }
  return periods;
}

/**
 * How much each pixel's residual counts: less where the picture's own
 * texture is strong, as there the residual is mostly picture, not mark.
 * @param {Float32Array} res
 * @param {number} width
 * @param {number} height
 * @param {number} radius
 * @returns {Float32Array}
 */
function weights(res, width, height, radius) {
  const squares = new Float32Array(res.length);
  for (let i = 0; i < res.length; i++) squares[i] = res[i] * res[i];
  const local = highPass(squares, width, height, radius);
  const out = new Float32Array(res.length);
  // highPass gives the square less its local mean, so the mean is the difference.
  for (let i = 0; i < res.length; i++) out[i] = 1 / (squares[i] - local[i] + 4);
  return out;
}

/**
 * The residual folded into one tile at a chip size and offset: each chip's
 * weighted mean residual.
 * @param {Float32Array} res
 * @param {Float32Array} weight
 * @param {number} width
 * @param {number} height
 * @param {number} chip
 * @param {number} ox
 * @param {number} oy
 * @returns {Float64Array}
 */
function fold(res, weight, width, height, chip, ox, oy) {
  const sum = new Float64Array(CHIPS);
  const count = new Float64Array(CHIPS);
  const step = Math.max(1, Math.floor(chip / 2));
  const columns = [];
  for (let c = 0; c < width; c += step) columns.push(Math.floor((c + ox) / chip) % TILE);
  for (let r = 0; r < height; r += step) {
    const row = (Math.floor((r + oy) / chip) % TILE) * TILE;
    const base = r * width;
    for (let n = 0; n < columns.length; n++) {
      const k = row + columns[n];
      const i = base + n * step;
      sum[k] += res[i] * weight[i];
      count[k] += weight[i];
    }
  }
  for (let k = 0; k < CHIPS; k++) sum[k] = count[k] ? sum[k] / count[k] : 0;
  return sum;
}

/**
 * Where the sync pattern lines up in a folded tile, and how well, as a z
 * score.
 * @param {Float64Array} tile
 * @returns {{ z: number, dx: number, dy: number }}
 */
function alignSync(tile) {
  const { role, sign } = pattern();
  const sync = [];
  for (let k = 0; k < CHIPS; k++) if (role[k] < 0) sync.push(k);
  let mean = 0;
  for (const v of tile) mean += v;
  mean /= CHIPS;
  let energy = 0;
  for (const v of tile) energy += (v - mean) ** 2;
  const norm = Math.sqrt((energy / CHIPS) * sync.length) || 1;
  let best = { z: -Infinity, dx: 0, dy: 0 };
  for (let dy = 0; dy < TILE; dy++) {
    for (let dx = 0; dx < TILE; dx++) {
      let s = 0;
      for (const k of sync) {
        const kx = ((k % TILE) + dx) % TILE, ky = (Math.floor(k / TILE) + dy) % TILE;
        s += (tile[ky * TILE + kx] - mean) * sign[k];
      }
      if (s / norm > best.z) best = { z: s / norm, dx, dy };
    }
  }
  return best;
}

/**
 * The payload bits most likely to give these soft coded bits: a Viterbi
 * search over the shift register's states, each path scored by how well
 * its coded bits agree with the soft ones.
 * @param {Float64Array} soft CODED values, positive for a 1
 * @returns {Uint8Array} BITS bits, 0 or 1
 */
export function viterbi(soft) {
  const states = 1 << MEMORY;
  const steps = BITS + MEMORY;
  let score = new Float64Array(states).fill(-Infinity);
  score[0] = 0;
  const from = Array.from({ length: steps }, () => new Int16Array(states));
  for (let i = 0; i < steps; i++) {
    const next = new Float64Array(states).fill(-Infinity);
    for (let state = 0; state < states; state++) {
      if (score[state] === -Infinity) continue;
      // The ending zeros allow only a 0 in.
      for (const bit of i < BITS ? [0, 1] : [0]) {
        const register = (state << 1) | bit;
        let gain = 0;
        GENERATORS.forEach((g, j) => {
          gain += (ones(register & g) & 1 ? 1 : -1) * soft[i * GENERATORS.length + j];
        });
        const to = register & (states - 1);
        if (score[state] + gain > next[to]) {
          next[to] = score[state] + gain;
          from[i][to] = state;
        }
      }
    }
    score = next;
  }
  const bits = new Uint8Array(BITS);
  let state = 0;
  for (let i = steps - 1; i >= 0; i--) {
    if (i < BITS) bits[i] = state & 1;
    state = from[i][state];
  }
  return bits;
}

/**
 * The payload read from a folded tile with the sync at (dx, dy), or null
 * if the CRC does not match.
 * @param {Float64Array} tile
 * @param {number} dx
 * @param {number} dy
 * @returns {Uint8Array | null}
 */
function readPayload(tile, dx, dy) {
  const { role, sign } = pattern();
  const soft = new Float64Array(CODED);
  for (let k = 0; k < TILE * TILE; k++) {
    if (role[k] < 0) continue;
    const kx = ((k % TILE) + dx) % TILE, ky = (Math.floor(k / TILE) + dy) % TILE;
    soft[role[k]] += tile[ky * TILE + kx] * sign[k];
  }
  const bits = viterbi(soft);
  const bytes = new Uint8Array(BITS / 8);
  for (let i = 0; i < BITS; i++) if (bits[i]) bytes[i >> 3] |= 1 << (7 - (i & 7));
  const id = bytes.slice(0, ID_BYTES);
  return crc16(id) === ((bytes[ID_BYTES] << 8) | bytes[ID_BYTES + 1]) ? id : null;
}

/**
 * The best place of the sync pattern for chip sizes near one, at each of
 * four sub-chip offsets.
 * @param {{ res: Float32Array, weight: Float32Array }} plane
 * @param {number} width
 * @param {number} height
 * @param {number} guess
 * @param {number} spread How far from the guess to look, in thousandths.
 */
function search({ res, weight }, width, height, guess, spread) {
  let best = { z: -Infinity, dx: 0, dy: 0, chip: guess, ox: 0, oy: 0 };
  for (let d = -spread; d <= spread; d++) {
    const chip = guess * (1 + d / 1000);
    for (const ox of [0, chip / 2]) {
      for (const oy of [0, chip / 2]) {
        const found = alignSync(fold(res, weight, width, height, chip, ox, oy));
        if (found.z > best.z) best = { ...found, chip, ox, oy };
      }
    }
  }
  return best;
}

/** @typedef {{ width: number, height: number, data: Uint8ClampedArray | Uint8Array }} Picture */

/**
 * The mark id in a picture, or null if none reads.
 * @param {{ width: number, height: number, data: Uint8ClampedArray | Uint8Array }} image
 * @returns {{ id: Uint8Array, z: number, chip: number } | null}
 */
export function decodeMark(image) {
  const { width, height } = image;
  const y = luminance(image);
  if (Math.max(width, height) < 2 * 40) return null;
  const periods = periodCandidates(autocorrelation(highPass(y, width, height, 2), width, height));
  /** @type {Map<number, { res: Float32Array, weight: Float32Array }>} */
  const planes = new Map();
  /** @param {number} chip */
  const planeFor = (chip) => {
    const radius = Math.max(1, Math.round(chip));
    let plane = planes.get(radius);
    if (!plane) {
      const res = highPass(y, width, height, radius);
      plane = { res, weight: weights(res, width, height, 2 * radius) };
      planes.set(radius, plane);
    }
    return plane;
  };
  // A quick look at each candidate, then a close search near the best two.
  const rough = periods.map((period) => ({ guess: period / TILE, z: search(planeFor(period / TILE), width, height, period / TILE, 0).z }));
  rough.sort((a, b) => b.z - a.z);
  /** @type {(ReturnType<typeof search> & { plane: { res: Float32Array, weight: Float32Array } }) | null} */
  let best = null;
  for (const { guess } of rough.slice(0, 2)) {
    const plane = planeFor(guess);
    const found = search(plane, width, height, guess, 15);
    if (!best || found.z > best.z) best = { ...found, plane };
  }
  if (!best || best.z < SYNC_Z) return null;
  const tile = fold(best.plane.res, best.plane.weight, width, height, best.chip, best.ox, best.oy);
  const id = readPayload(tile, best.dx, best.dy);
  return id ? { id, z: best.z, chip: best.chip } : null;
}

/**
 * Reads the mark from a video's frames: from their mean first (the mark is
 * the same in each frame, the picture is not), then from each frame alone.
 * @param {{ mean: Picture, frames: Picture[] }} video
 * @returns {ReturnType<typeof decodeMark>}
 */
export function decodeVideo({ mean, frames }) {
  for (const frame of [mean, ...frames]) {
    const found = decodeMark(frame);
    if (found) return found;
  }
  return null;
}
