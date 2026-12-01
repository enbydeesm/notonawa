// Laying a built-in harness's rope as a rigger taps it (scripts/harness/build.mjs
// and lower.mjs): the places tapped on the body, turns round a part, lines
// over the skin, and the rope made from them (one continuous rope, a layer up
// only where it crosses rope laid before).
import { Vector3 } from "../../public/js/vendor/three.js";
import { skinLine, point, onParts, V, layRope, fewer, continuous, skinTowards, joint, onSkin } from "./lib.mjs";

export const TRUNK_ARMS = ["chest", "spine", "l_shoulder", "r_shoulder"];
export const TRUNK = ["chest", "spine"];

// Harness ropes are locked, as a rope laid in the poser is: what they tie
// stays together as the body moves.
export const rope = (/** @type {any[]} */ points, more = {}) => ({ c: "jute", w: 2, f: true, p: points, ...more });
export const pts = (/** @type {any} */ fig, /** @type {any[]} */ list, layer = 0, only = null) => list.map((x) => point(fig, x, layer, only));

/**
 * One continuous rope from its taps (layRope: on the skin, a layer up
 * only where it crosses rope laid before), as ropes of at most
 * MAX_ROPE_POINTS each (continuous).
 * @param {string} key @param {any} fig @param {any[]} taps
 */
export function laidOut(key, fig, taps) {
  const ropes = continuous(fig, layRope(fig, taps), rope);
  console.log(key, ropes.map((r) => r.p.length).join(" + "), "points");
  return ropes;
}

/** A tap on the skin of these parts, at x, y on a side (front, back, or the top, from inside). */
export function tapper(/** @type {any} */ fig) {
  return (/** @type {number} */ x, /** @type {number} */ y, /** @type {"front" | "back" | "top" | "left" | "right"} */ face, names = TRUNK_ARMS, z = 0) =>
    skinLine(fig, names, [[x, y, face, z], [x, y + 0.01, face, z]], { out: 0.8 })[0];
}

/**
 * A loop round a part, all the way round (back to where it started, so
 * the next turn carries on beside it), with only the taps it needs.
 * @template T @param {T[]} loop
 */
export const ring = (loop) => fewer([...loop, loop[0]]);

/**
 * Turns round a part one after another, as a rope wrapped round it: each
 * starting beside where the one before started and going the same way
 * round (sliceLoop and planeLoop can start a loop elsewhere, or go the
 * other way), all the way round each.
 * The first starts where the rope comes from (`from`, if given), going
 * on the way it was going, so it doesn't double back into the turn.
 * @param {{ p: Vector3, v: number }[][]} loops @param {{ p: Vector3 } | null} [from]
 */
export function turns(loops, from = null) {
  const out = [];
  let prev = null;
  for (const raw of loops) {
    let loop = raw;
    if (!prev && from) {
      const near = loop.reduce((best, x, i) => (x.p.distanceTo(from.p) < loop[best].p.distanceTo(from.p) ? i : best), 0);
      loop = [...loop.slice(near), ...loop.slice(0, near)];
      const way = loop[0].p.clone().sub(from.p);
      if (loop[1].p.clone().sub(loop[0].p).dot(way) < 0) loop = [loop[0], ...loop.slice(1).reverse()];
    }
    if (prev) {
      const near = loop.reduce((best, x, i) => (x.p.distanceTo(prev[0].p) < loop[best].p.distanceTo(prev[0].p) ? i : best), 0);
      loop = [...loop.slice(near), ...loop.slice(0, near)];
      const way = prev[1].p.clone().sub(prev[0].p);
      if (loop[1].p.clone().sub(loop[0].p).dot(way) < 0) loop = [loop[0], ...loop.slice(1).reverse()];
    }
    out.push(...ring(loop));
    prev = loop;
  }
  return out;
}

/**
 * Turns as `turns` lays them, each starting nearest a place (where the
 * rope comes in) and going the way `toward` is from it, so a cuff is
 * wrapped from the side a rigger stands.
 * @param {{ p: Vector3, v: number }[][]} loops @param {Vector3} at @param {Vector3} toward
 */
export function turnsFrom(loops, at, toward) {
  const first = loops[0];
  const near = first.reduce((best, x, i) => (x.p.distanceTo(at) < first[best].p.distanceTo(at) ? i : best), 0);
  let loop = [...first.slice(near), ...first.slice(0, near)];
  if (loop[1].p.clone().sub(loop[0].p).dot(toward) < 0) loop = [loop[0], ...loop.slice(1).reverse()];
  return turns([loop, ...loops.slice(1)]);
}

/** A line over the skin through waypoints (skinLine's), with only the taps it needs (fewer). */
export function lineOf(/** @type {any} */ fig, /** @type {string[]} */ names, /** @type {any[]} */ way) {
  return fewer(skinLine(fig, names, way, { step: 1.5, out: 0.8 }), 0.5);
}

/**
 * A place off the skin (a stem running between the arms), kept on the
 * nearest of these parts' vertices' bone, so it moves with them.
 * @param {any} fig @param {string[]} names @param {Vector3} p
 */
export function inAir(fig, names, p) {
  let best = -1, d = Infinity;
  for (const v of onParts(names)) {
    const q = V(fig.skin, v).distanceTo(p);
    if (q < d) [best, d] = [v, q];
  }
  return { p, v: best, air: true };
}

/**
 * The body's own directions where it is, however it's posed: `up` the
 * pelvis to the waist, `left` the right hip to the left, `front` out of
 * the belly, from `at` (the pelvis).
 * @param {any} fig
 */
export function frameOf(fig) {
  const at = joint(fig, "pelvis");
  const up = joint(fig, "spine").sub(at).normalize();
  const left = joint(fig, "l_hip").sub(joint(fig, "r_hip"));
  left.addScaledVector(up, -left.dot(up)).normalize();
  return { at, up, left, front: left.clone().cross(up).normalize() };
}

/**
 * Round a part as on a clock face: the skin of these parts furthest out
 * from `centre` the way `deg` points across `axis` (0 is `front`, 90 is
 * `front` turned a quarter round `axis` to the left, as seen looking down
 * it), `out` cm off.
 * @param {any} fig @param {string[]} names @param {Vector3} centre @param {Vector3} axis @param {Vector3} front
 * @param {number} deg @param {{ near?: number, out?: number }} [options]
 */
export function around(fig, names, centre, axis, front, deg, { near = 1.6, out = 0.8 } = {}) {
  const a = axis.clone().normalize();
  const f = front.clone().addScaledVector(a, -front.dot(a)).normalize();
  const l = a.clone().cross(f);
  const r = (deg * Math.PI) / 180;
  const dir = f.multiplyScalar(Math.cos(r)).addScaledVector(l, Math.sin(r));
  return skinTowards(fig, names, centre, dir, { near, out });
}

/** The skin of these parts nearest a place, `out` cm off it (onSkin). */
export const nearest = (/** @type {any} */ fig, /** @type {string[]} */ names, /** @type {Vector3} */ q, out = 0.8) => onSkin(fig, names, q, out);

export { Vector3 };
