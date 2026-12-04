// Laying two ropes at once, side by side (the thickness popover's doubled
// row). Pure, plain numbers: the editor gives each tap where it is in the
// room and the way the skin there faces; this gives the two ropes' points,
// each tap's pair across the way the ropes go, touching (a rope's width
// apart, centre to centre). The first tap's pair spreads once the second
// says which way they go; each later one lines up with the turn there.
// A tap on a hardpoint is the same point for both.

/** @typedef {[number, number, number]} Vec */
/**
 * A tap while laying a pair: on the body (`bone`, `at`, `normal`, the
 * point's `layer`), or a hardpoint's point (`point`), with `at` too.
 * @typedef {{ at: Vec, bone: string, normal: Vec, layer: number } | { at: Vec, point: import("./pose-format.js").RopePoint }} PairTap
 */
/**
 * Where one of the pair's points goes: on the body (a bone, a place in the
 * room, its layer), or a hardpoint's point.
 * @typedef {{ bone: string, at: Vec, layer: number } | { point: import("./pose-format.js").RopePoint }} PairPoint
 */

/** @param {Vec} a @param {Vec} b @returns {Vec} */
const minus = (a, b) => [a[0] - b[0], a[1] - b[1], a[2] - b[2]];
/** @param {Vec} a @param {Vec} b @returns {Vec} */
const plus = (a, b) => [a[0] + b[0], a[1] + b[1], a[2] + b[2]];
/** @param {Vec} a @param {number} s @returns {Vec} */
const times = (a, s) => [a[0] * s, a[1] * s, a[2] * s];
/** @param {Vec} a @param {Vec} b @returns {Vec} */
const cross = (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
/** @param {Vec} a */
const length = (a) => Math.hypot(a[0], a[1], a[2]);
/** @param {Vec} a @returns {Vec | null} */
const unit = (a) => {
  const l = length(a);
  return l > 1e-6 ? times(a, 1 / l) : null;
};

/**
 * Centre to centre, the two ropes touching side by side (cm).
 * @param {number} radius a rope's (pose-format.js's ROPE_RADIUS)
 */
export const pairGap = (radius) => 2 * radius;

/**
 * The way the pair goes at a tap: along the path through it, from the one
 * before to the one after (the two ways averaged at a turn, so the pair
 * lines up across it); null for a tap on its own, or a path that doubles
 * straight back.
 * @param {PairTap[]} taps @param {number} i
 * @returns {Vec | null}
 */
export function wayAt(taps, i) {
  const here = taps[i].at;
  const into = i > 0 ? unit(minus(here, taps[i - 1].at)) : null;
  const out = i < taps.length - 1 ? unit(minus(taps[i + 1].at, here)) : null;
  if (into && out) return unit(plus(into, out)) ?? out;
  return into ?? out;
}

/**
 * The two ropes' points for the taps so far.
 * @param {PairTap[]} taps in the order tapped
 * @param {number} gap centre to centre, cm (pairGap)
 * @returns {{ a: PairPoint[], b: PairPoint[] }}
 */
export function pairPoints(taps, gap) {
  /** @type {PairPoint[]} */
  const a = [];
  /** @type {PairPoint[]} */
  const b = [];
  taps.forEach((tap, i) => {
    if ("point" in tap) {
      a.push({ point: tap.point });
      b.push({ point: tap.point });
      return;
    }
    // Across the way they go, on the skin (square to the way it faces).
    const way = wayAt(taps, i);
    const side = way ? unit(cross(way, tap.normal)) : null;
    /** @type {Vec} */
    const half = side ? times(side, gap / 2) : [0, 0, 0];
    a.push({ bone: tap.bone, at: plus(tap.at, half), layer: tap.layer });
    b.push({ bone: tap.bone, at: minus(tap.at, half), layer: tap.layer });
  });
  return { a, b };
}

/**
 * Why another tap can't go on the pair, or null: room for two more ropes
 * in the pose, and for two more points, each rope's and the pose's.
 * @param {{ ropes: number, points: number }} pose how many the pose has now
 * @param {number} taps how many the pair has so far
 * @param {{ ropes: number, ropePoints: number, points: number }} limits
 * @returns {string | null}
 */
export function cantAddToPair(pose, taps, limits) {
  if (pose.ropes + 2 > limits.ropes) return `Two ropes at once need room for two more: a pose can have at most ${limits.ropes} ropes.`;
  if (taps >= limits.ropePoints) return `These ropes have ${limits.ropePoints} points each, as many as a rope can: Finish them.`;
  if (pose.points + 2 * (taps + 1) > limits.points) return "This pose has as many rope points as it can hold.";
  return null;
}
