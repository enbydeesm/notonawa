// How a shoulder turns (pose format 3): Raise, how far the arm is lifted
// from hanging straight down; Direction, which way it's lifted (0 to the
// front, 90 out to the side, 180 behind, and past either end across the
// body: −90 in front, 270 behind); and Twist out, its roll about its own
// length. Side always means side, with the arm level or overhead: the only
// place a slider does nothing is Direction with the arm hanging straight
// down, where it doesn't matter. (Format 1 and 2 turned it Out, then
// Forward, then twisted ("ZXY"): with the arm raised past straight up, Out
// swung it in towards the head instead, and with it straight forward, Out
// only twisted it. `newerShoulder` turns their angles into these, the arm
// where it was.)
//
// The bone turns by a swing, a turn of `raise` about a level axis across
// the way it's lifted, then its twist about its length. Up to shoulder
// height the twist is the swing's alone, so an arm lifted any way keeps
// its palm as a real one does (out to the side, palm down). Above it, the
// swing alone spins the arm about its length as Direction changes (with
// the arm overhead, twice round for one sweep), so the twist gains
// direction × (1 − cos raise), faded in from level to straight up
// (`boneTwist`): overhead, Direction only tips the arm, and an arm lifted
// out to the side all the way up ends with its palm in, as one lifted
// forward does (as a real shoulder turns out to get there). As the arm rises past about 30°, the
// collarbone and shoulder blade take more and more of the swing, as a
// body's do: about a third of it overhead (girdleShare).
//
// Pure, with no imports. Angles are whole degrees, as poses keep them, and
// the same for either side: the figure's left is +x, its front +z.

/** The pose format whose shoulders turn this way. */
export const RAISE_FIRST = 3;

/** Each movement's range: Raise, Direction, Twist out. */
export const SHOULDER_RANGES = /** @type {readonly (readonly [number, number])[]} */ (Object.freeze([[0, 180], [-90, 270], [-180, 180]]));

/** Where a hanging arm's direction goes when it has none (out to the side, as a raise from hanging most often is). */
const HANGING_DIRECTION = 90;

const rad = (/** @type {number} */ d) => d * Math.PI / 180;
const deg = (/** @type {number} */ r) => r * 180 / Math.PI;
/** @param {number} n @param {number} low @param {number} high */
const between = (n, low, high) => Math.min(high, Math.max(low, n));

/** @typedef {[[number, number, number], [number, number, number], [number, number, number]]} Matrix */

/** @param {Matrix} a @param {Matrix} b @returns {Matrix} */
const times = (a, b) => /** @type {Matrix} */ (a.map((row) => [0, 1, 2].map((j) => row[0] * b[0][j] + row[1] * b[1][j] + row[2] * b[2][j])));
/** @param {Matrix} m @returns {Matrix} */
const transposed = (m) => /** @type {Matrix} */ ([0, 1, 2].map((i) => [m[0][i], m[1][i], m[2][i]]));
/** @param {number} a @returns {Matrix} */
const aboutX = (a) => [[1, 0, 0], [0, Math.cos(a), -Math.sin(a)], [0, Math.sin(a), Math.cos(a)]];
/** @param {number} a @returns {Matrix} */
const aboutY = (a) => [[Math.cos(a), 0, Math.sin(a)], [0, 1, 0], [-Math.sin(a), 0, Math.cos(a)]];
/** @param {number} a @returns {Matrix} */
const aboutZ = (a) => [[Math.cos(a), -Math.sin(a), 0], [Math.sin(a), Math.cos(a), 0], [0, 0, 1]];
/**
 * A turn of `a` about a unit axis (Rodrigues).
 * @param {[number, number, number]} axis @param {number} a
 * @returns {Matrix}
 */
function aboutAxis([x, y, z], a) {
  const c = Math.cos(a), s = Math.sin(a), k = 1 - c;
  return [
    [c + x * x * k, x * y * k - z * s, x * z * k + y * s],
    [y * x * k + z * s, c + y * y * k, y * z * k - x * s],
    [z * x * k - y * s, z * y * k + x * s, c + z * z * k],
  ];
}

/** @param {"l" | "r"} side */
const sign = (side) => (side === "l" ? 1 : -1);

/**
 * A shoulder's turn: the swing (radians about a level unit axis, in the
 * chest's frame) and then the twist about the bone's length (y).
 * @param {readonly number[]} angles [raise, direction, twist out]
 * @param {"l" | "r"} side
 * @returns {{ axis: [number, number, number], swing: number, twist: number }}
 */
export function shoulderTurn(angles, side) {
  const [raise = 0, direction = 0] = angles;
  const s = sign(side);
  const d = rad(s * direction);
  // Lifted forward is a turn of −raise about x; the way it's lifted turns that axis about y.
  return { axis: [Math.cos(d), 0, -Math.sin(d)], swing: -rad(raise), twist: rad(s * boneTwist(angles)) };
}

/**
 * The bone's twist about its length after the swing (degrees), from Twist
 * out: plus direction × (1 − cos raise) above shoulder height, faded in
 * from level to straight up, so Direction doesn't spin a raised arm.
 * @param {readonly number[]} angles [raise, direction, twist out]
 */
export function boneTwist([raise = 0, direction = 0, twist = 0]) {
  const up = between((raise - 90) / 90, 0, 1);
  return twist + direction * (1 - Math.cos(rad(raise))) * up * up * (3 - 2 * up);
}

/**
 * The turn as a matrix: the swing, then the twist.
 * @param {readonly number[]} angles @param {"l" | "r"} side
 * @returns {Matrix}
 */
export function shoulderMatrix(angles, side) {
  const { axis, swing, twist } = shoulderTurn(angles, side);
  return times(aboutAxis(axis, swing), aboutY(twist));
}

/**
 * Which way the arm points (a unit vector from the shoulder, with x out
 * to its own side rather than the figure's left, so both sides read the
 * same): (sin d · sin r, −cos r, cos d · sin r).
 * @param {readonly number[]} angles [raise, direction]
 * @returns {[number, number, number]}
 */
export function armPointing([raise = 0, direction = 0]) {
  const r = rad(raise), d = rad(direction);
  return [Math.sin(d) * Math.sin(r), -Math.cos(r), Math.cos(d) * Math.sin(r)];
}

/**
 * How much of a raise the collarbone and the shoulder blade each take
 * (shares of the swing): hardly any while the arm is low, then a third of
 * what's past 30° (about 50° of the 180° overhead), the shoulder blade
 * more than the collarbone. The upper arm takes the rest.
 * @param {number} raise degrees
 * @returns {{ collarbone: number, blade: number }}
 */
export function girdleShare(raise) {
  const r = Math.abs(raise);
  if (r < 1e-6) return { collarbone: 0.016, blade: 0.024 };
  const girdle = 0.04 * r + 0.3 * Math.max(0, r - 30);
  const share = girdle / r;
  return { collarbone: 0.4 * share, blade: 0.6 * share };
}

/**
 * A format 1 or 2 shoulder's angles ([forward, out, twist out], turned
 * Out, then Forward, then twisted) as these, the arm where it was: whole
 * degrees, not yet kept within the limits (readPose does that, as for any
 * pose).
 * @param {readonly number[]} angles
 * @param {"l" | "r"} side
 * @returns {number[]}
 */
export function newerShoulder(angles, side) {
  const [forward = 0, out = 0, twist = 0] = angles;
  const s = sign(side);
  // Format 2's bone, as figure-rig.js had it: Forward −x, Out and Twist out +z and +y on the left (three.js's "ZXY": Rz · Rx · Ry).
  const m = times(times(aboutZ(rad(s * out)), aboutX(rad(-forward))), aboutY(rad(s * twist)));
  const v = [-m[0][1], -m[1][1], -m[2][1]];
  // Raise and Direction rounded first, so the twist is worked out for the arm where they put it.
  const raise = Math.round(deg(Math.acos(between(-v[1], -1, 1))));
  let direction = Math.round(Math.hypot(v[0], v[2]) < 1e-9 ? HANGING_DIRECTION : deg(Math.atan2(s * v[0], v[2])));
  if (direction < SHOULDER_RANGES[1][0]) direction += 360;
  // What's left once the swing's taken off is the bone's twist, about y; Twist out is that less what Direction adds.
  const swingOnly = shoulderMatrix([raise, direction, -boneTwist([raise, direction, 0])], side);
  const rest = times(transposed(swingOnly), m);
  const around = s * deg(Math.atan2(rest[0][2], rest[0][0])) - boneTwist([raise, direction, 0]);
  const roll = ((around % 360) + 540) % 360 - 180;
  return [raise, direction, roll].map((a) => Math.round(a) + 0);
}

/**
 * Something with joints (a pose, an arms preset or a harness, as saved)
 * with its shoulders turned this way, if it's from before: one whose `v` is
 * missing or older than RAISE_FIRST (`v` is then RAISE_FIRST). Anything
 * else is as it was.
 * @template {{ joints?: unknown, v?: unknown }} T
 * @param {T} data
 * @returns {T}
 */
export function withNewerShoulders(data) {
  if (!data || typeof data !== "object" || (typeof data.v === "number" && data.v >= RAISE_FIRST)) return data;
  const sent = /** @type {Record<string, unknown>} */ (data.joints);
  if (!sent || typeof sent !== "object") return { ...data, v: RAISE_FIRST };
  const joints = { ...sent };
  for (const side of /** @type {const} */ (["l", "r"])) {
    const angles = sent[`${side}_shoulder`];
    if (Array.isArray(angles) && angles.every((a) => typeof a === "number")) joints[`${side}_shoulder`] = newerShoulder(angles, side);
  }
  return { ...data, joints, v: RAISE_FIRST };
}

/**
 * Whether a joint's movement is a shoulder's raise or direction: the
 * solvers (dragging, settling clashes, ropes moving the body) change
 * those as a swing's two parts (swingPart), which move the arm smoothly
 * through hanging straight down, where the direction does nothing.
 * @param {string} joint @param {number} i
 */
export const isSwing = (joint, i) => joint.endsWith("_shoulder") && i < 2;

/** A swing part's range (degrees). */
export const SWING_RANGE = Object.freeze([-180, 180]);

/**
 * One of a shoulder's swing parts: the raise toward the front (0) or out
 * to the side (1), degrees.
 * @param {readonly number[]} angles [raise, direction, twist]
 * @param {number} i
 */
export function swingPart([raise = 0, direction = 0], i) {
  const d = rad(direction);
  return raise * (i === 0 ? Math.cos(d) : Math.sin(d));
}

/**
 * A shoulder's angles with one swing part changed: the arm raised the way
 * the two parts say (its direction kept when they're both 0), up to
 * straight up; the twist as it was.
 * @param {readonly number[]} angles
 * @param {number} i
 * @param {number} value
 * @returns {number[]}
 */
export function withSwingPart(angles, i, value) {
  const parts = [swingPart(angles, 0), swingPart(angles, 1)];
  parts[i] = value;
  const raise = Math.min(SHOULDER_RANGES[0][1], Math.hypot(parts[0], parts[1]));
  const low = SHOULDER_RANGES[1][0];
  const direction = raise < 1e-9 ? angles[1] ?? 0 : ((((deg(Math.atan2(parts[1], parts[0])) - low) % 360) + 360) % 360) + low;
  return [raise, direction, angles[2] ?? 0];
}
