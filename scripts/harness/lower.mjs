// The built-in lower body harnesses (scripts/harness/build.mjs builds them
// with the upper body ones): each one continuous rope, laid as a rigger
// taps it, following its step by step pictures (the steps are in the
// comments). Laid on the default body in each one's position, worked out
// from the body's own directions (frameOf), so a seated or leaning body is
// tied as a standing one is.
import { newPose, withPosture } from "../../public/js/pose-format.js";
import { BODY_PRESETS, withBodyPreset } from "../../public/js/figure-rig.js";
import { figure, planeLoop, joint, skinTowards } from "./lib.mjs";
import { laidOut, turnsFrom, frameOf, around, Vector3 } from "./taps.mjs";
import { fewer } from "./lib.mjs";

/** A pose with some joints set, the rest as a new pose has them. @param {Record<string, number[]>} joints */
function posedWith(joints) {
  const base = newPose();
  return { ...base, joints: { ...base.joints, ...joints } };
}

/** A pose in a body preset, the arms as a new pose has them. @param {string} name */
function posedAs(name) {
  const base = newPose();
  const preset = BODY_PRESETS.find((p) => p.name === name);
  if (!preset) throw new Error(`no body preset ${name}`);
  return withPosture(base, withBodyPreset(base, preset));
}

/** The point a part's bone passes nearest `p`, between its joint and the next. @param {Vector3} a @param {Vector3} b @param {Vector3} p */
function nearestOn(a, b, p) {
  const ab = b.clone().sub(a);
  const t = Math.max(0, Math.min(1, p.clone().sub(a).dot(ab) / ab.lengthSq()));
  return a.clone().addScaledVector(ab, t);
}

/**
 * The futomomo on one leg: the knee folded (150°, twisted out 20°, all it
 * sets, so the rest of a pose stays as it was), the shin bound to the thigh.
 * @param {"l" | "r"} side
 */
function futomomo(side) {
  const s = side === "l" ? 1 : -1;
  const knee = `${side}_knee`;
  const pose = posedWith({ [knee]: [150, 20] });
  const fig = figure(pose);
  const LEG = [`${side}_hip`, `${side}_knee`];
  const hip = joint(fig, `${side}_hip`), kn = joint(fig, knee), ankle = joint(fig, `${side}_ankle`);
  const axis = kn.clone().sub(hip).normalize();
  // The inside of the leg, towards the other one: where the knot and the stem are.
  const inside = new Vector3(-s, 0, 0);
  const forward = new Vector3(0, 0, 1);
  /** The middle of the shin and thigh together, `f` of the way from the hip to the knee. */
  const middle = (/** @type {number} */ f) => {
    const t = hip.clone().lerp(kn, f);
    return { at: t.clone().lerp(nearestOn(kn, ankle, t), 0.5), reach: t.distanceTo(nearestOn(kn, ankle, t)) / 2 + 10 };
  };
  /** A place on the bundle at `f`, `deg` round from the inside. */
  const on = (/** @type {number} */ f, /** @type {number} */ deg) => around(fig, LEG, middle(f).at, axis, inside, deg * s);
  /** Turns round shin and thigh together at `f`, from the inside going forward. */
  const band = (/** @type {number} */ f, n = 3) => {
    const loops = Array.from({ length: n }, (_, k) => {
      const { at, reach } = middle(f + 0.035 * k);
      return planeLoop(fig, LEG, at, axis, { n: 30, reach, start: inside });
    });
    return turnsFrom(loops, on(f, 0).p, forward);
  };
  const [ANKLE, MID, TOP] = [0.25, 0.5, 0.75];
  const taps = [
    // 1. A single column tie at the ankle, its knot on the inside; the
    //    wraps go round the shin and thigh together, forward to the next.
    ...band(ANKLE), on(ANKLE + 0.1, -8), on(ANKLE + 0.06, 8),
    on(MID - 0.06, 0), ...band(MID),
    // 2. Locked with a half hitch on the stem, then round again nearer the knee.
    on(MID + 0.12, 10), on(MID + 0.09, -10), on(TOP - 0.06, 0), ...band(TOP),
    // 3. The top wrap closed as a hojo cuff, down the stem round it, and a
    //    munter hitch round the middle wrap.
    on(TOP + 0.12, -10), on(TOP + 0.09, 10), on(TOP - 0.08, -12), on(TOP - 0.16, 12), on(MID + 0.12, -12),
    on(MID + 0.1, 14), on(MID - 0.03, 14), on(MID + 0.03, -6), on(MID + 0.1, -14), on(MID - 0.04, -10),
    // 4. A full turn round the rope leaving the ankle cuff, then round to
    //    the outside of the leg and reversed on the top wrap.
    on(ANKLE + 0.14, 14), on(ANKLE + 0.11, -14), on(ANKLE + 0.14, 30), on(ANKLE + 0.16, 100), on(ANKLE + 0.18, 175),
    on(TOP + 0.11, 172), on(TOP + 0.12, 190), on(TOP - 0.03, 190),
    // 5. Down the outside, reversed on the lower wrap, and locked off.
    on(MID + 0.11, 188), on(MID - 0.03, 186), on(MID - 0.03, 172), on(MID + 0.12, 174), on(MID + 0.16, 184), on(MID + 0.13, 196),
  ];
  const leg = side === "l" ? "left" : "right";
  return {
    key: `futomomo-${side}`, name: `Futomomo, ${leg} leg`, group: "lower", pose, sets: [knee], position: `${leg === "left" ? "Left" : "Right"} knee folded`,
    pair: `futomomo-${side === "l" ? "r" : "l"}`, ropes: laidOut(`futomomo-${side}`, fig, taps),
  };
}

/**
 * Places round the hips, as on a clock face looking down: `deg` round from
 * the front (90 the left side, 180 the back, -90 the right), `h` cm up the
 * body from the pelvis.
 * @param {any} fig
 */
function hipsOf(fig) {
  const { at, up, front } = frameOf(fig);
  const HIPS = ["pelvis", "hips", "spine", "l_hip", "r_hip"];
  return (/** @type {number} */ deg, /** @type {number} */ h) => around(fig, HIPS, at.clone().addScaledVector(up, h), up, front, deg);
}

/**
 * Places on a thigh: `f` of the way from the hip to the knee, `deg` round
 * from the front (towards the inside of the leg as `deg` is 90), and
 * turns round it there.
 * @param {any} fig @param {"l" | "r"} side
 */
function thighOf(fig, side) {
  const s = side === "l" ? 1 : -1;
  const { front } = frameOf(fig);
  const hip = joint(fig, `${side}_hip`), kn = joint(fig, `${side}_knee`);
  const axis = kn.clone().sub(hip).normalize();
  const THIGH = [`${side}_hip`];
  const at = (/** @type {number} */ f, /** @type {number} */ deg) => around(fig, [...THIGH, "pelvis", "hips"], hip.clone().lerp(kn, f), axis, front, deg * s, { near: 2.5 });
  /** Turns round the thigh at `f`, from `deg` going the way `toward` is. */
  const cuff = (/** @type {number} */ f, /** @type {number} */ deg, /** @type {Vector3} */ toward, n = 2) => turnsFrom(
    Array.from({ length: n }, (_, k) => planeLoop(fig, THIGH, hip.clone().lerp(kn, f + 0.035 * k), axis, { n: 30, start: front, reach: 15 })),
    at(f, deg).p, toward,
  );
  return { at, cuff };
}

/**
 * The hip harness, standing: a single column tie round the waist, its knot
 * low at the front, a cuff round each thigh, a line from each thigh round
 * the outside of the hip to the spine, all locked at the front. It sets no
 * joints: it goes on a pose as it is.
 */
function hipHarness() {
  const pose = newPose();
  const fig = figure(pose);
  const hips = hipsOf(fig);
  const L = thighOf(fig, "l"), R = thighOf(fig, "r");
  const { left } = frameOf(fig);
  const CUFF = 0.32;
  const INNER = 30;
  /** The waist line: up from the knot at the front, round the back and down again, `dir` 1 going to the left first. */
  const waist = (/** @type {number} */ dir, dh = 0) => {
    const way = [];
    for (let deg = 15; deg <= 345; deg += 15) {
      const d = deg * dir;
      const side = Math.min(1, Math.abs(Math.sin((deg * Math.PI) / 360)) * 1.6);
      way.push(hips(d, -5 + 11 * side + dh));
    }
    return fewer(way, 0.4);
  };
  const knot = (/** @type {number} */ dh = 0) => hips(0, -4 + dh);
  /** The line from a thigh's cuff up round the outside of the hip to the spine. */
  const hipLine = (/** @type {1 | -1} */ s) => [hips(55 * s, -6), hips(95 * s, 0), hips(135 * s, 3), hips(165 * s, 4.5)];
  const T = (/** @type {1 | -1} */ s) => (s > 0 ? L : R);
  /** An X friction on a cuff at its inner front. */
  const friction = (/** @type {1 | -1} */ s) => [T(s).at(CUFF - 0.03, INNER - 9), T(s).at(CUFF + 0.07, INNER + 9), T(s).at(CUFF + 0.07, INNER - 9), T(s).at(CUFF - 0.03, INNER + 9)];
  /** Weaving over and under a line, from one place to another. */
  const weave = (/** @type {any[]} */ way) => way.map((t, i) => ({ ...t, under: i % 2 === 1 }));
  const stemAt = (/** @type {1 | -1} */ s, /** @type {number} */ f, /** @type {number} */ dx) => {
    const p = knot().p.clone().lerp(T(s).at(CUFF - 0.04, INNER).p, f).addScaledVector(left, dx);
    return around(fig, ["pelvis", "hips", `${s > 0 ? "l" : "r"}_hip`], frameOf(fig).at.clone().addScaledVector(frameOf(fig).up, p.y - frameOf(fig).at.y),
      frameOf(fig).up, frameOf(fig).front, (Math.atan2(p.x, p.z) * 180) / Math.PI);
  };
  const taps = [
    // 1. A single column tie round the waist, twice round, its knot low at
    //    the front; down to the left thigh and twice round it, a thigh cuff.
    knot(), ...waist(1), knot(0.8), ...waist(1, 1.6), knot(1.2), hips(-8, -4), hips(8, -6.5), knot(-1),
    stemAt(1, 0.5, 0), ...L.cuff(CUFF, INNER, left.clone().negate()),
    // 2. Locked with an X friction.
    ...friction(1),
    // 3. A turn round the stem, up round the outside of the hip to the spine,
    //    and a half hitch on the waist line there.
    stemAt(1, 0.7, 1.2), stemAt(1, 0.75, -1.2), ...hipLine(1), hips(180, 6.5), hips(172, 4), hips(188, 7.5),
    // 4. On round the body, down the right hip to the other thigh, a cuff
    //    there, locked with an X friction.
    ...[...hipLine(-1)].reverse(), R.at(CUFF + 0.02, -40), ...R.cuff(CUFF, INNER, left), ...friction(-1),
    // 5. Locked again with a turn round the hip line, crossing under the stem at the front.
    R.at(CUFF - 0.05, INNER + 6), R.at(CUFF - 0.02, INNER - 6), { ...stemAt(1, 0.25, 2), under: true },
    // 6. An X friction and a turn round the stem between it and the waist cuff.
    stemAt(1, 0.15, -1.5), stemAt(1, 0.05, 1.5), stemAt(1, 0.1, -1.5), stemAt(1, 0.2, 1.2),
    // 7. Along the stem to the first thigh's cuff, over, under, over, under; a full turn there.
    ...weave([stemAt(1, 0.35, -1), stemAt(1, 0.5, 1), stemAt(1, 0.65, -1), stemAt(1, 0.8, 1)]),
    L.at(CUFF - 0.04, INNER - 10), L.at(CUFF + 0.06, INNER - 10), L.at(CUFF + 0.06, INNER + 10), L.at(CUFF - 0.05, INNER + 4),
    // 8. Back up the hip line, round the back, and a full turn on the first half hitch.
    ...hipLine(1).map((t) => ({ ...t, p: t.p.clone().addScaledVector(frameOf(fig).up, 1) })), hips(178, 7.5), hips(186, 4), hips(176, 4.5),
    // 9. On round the body and down the other hip line, weaving with it; a full turn at the cuff.
    ...weave([...hipLine(-1)].reverse().map((t) => ({ ...t }))), R.at(CUFF - 0.04, INNER + 10), R.at(CUFF + 0.06, INNER + 10), R.at(CUFF + 0.06, INNER - 10),
    R.at(CUFF - 0.05, INNER - 4),
    // 10. Back to the stem, under it, and locked with an X friction round everything.
    { ...stemAt(1, 0.3, -2), under: true }, stemAt(1, 0.12, 2), stemAt(1, 0.02, -2), stemAt(1, 0.02, 2), stemAt(1, 0.12, -2),
  ];
  return { key: "hip", name: "Hip harness", group: "lower", pose, sets: [], ropes: laidOut("hip", fig, taps) };
}

/**
 * The booty basket, in a body preset: a single column tie round the lower
 * back and under the thighs (both legs together), three wraps reversed at
 * its knot on the side; a "seatbelt" across the belly between the body and
 * the thighs, cinching it into a double column tie; a cinch down between
 * the legs; locked on the other side.
 * @param {string} preset @param {string} key @param {string} name
 */
function bootyBasket(preset, key, name) {
  const pose = posedAs(preset);
  const fig = figure(pose);
  const { at, up, left, front } = frameOf(fig);
  const TORSO = ["pelvis", "hips", "spine"];
  const ALL = [...TORSO, "l_hip", "r_hip"];
  const thigh = (/** @type {number} */ f) => joint(fig, "l_hip").lerp(joint(fig, "l_knee"), f).add(joint(fig, "r_hip").lerp(joint(fig, "r_knee"), f)).multiplyScalar(0.5);
  const along = thigh(1).sub(thigh(0)).normalize();
  // Under the thighs: away from the body, across them.
  const under = up.clone().addScaledVector(along, -up.dot(along)).normalize().negate();
  const back = skinTowards(fig, TORSO, at.clone().addScaledVector(up, 12), front.clone().negate()).p;
  const below = thigh(0.2).addScaledVector(under, 7);
  // The wraps' plane: across the body through the lower back and under the thighs.
  const normal = left.clone().cross(below.clone().sub(back)).normalize();
  const middle = back.clone().lerp(below, 0.5);
  const wrap = (/** @type {number} */ k) => planeLoop(fig, ALL, middle.clone().addScaledVector(normal, 1.7 * k), normal, { n: 40, reach: 40, thick: 1.2, start: left });
  const wraps = [0, 1, 2].map(wrap);
  /** A wrap's point furthest to one side: where its bundle is on the side of the hip. */
  const sideOf = (/** @type {any[]} */ loop, /** @type {number} */ s) => loop.reduce((a, b) => (b.p.dot(left) * s > a.p.dot(left) * s ? b : a));
  /** A wrap from the knot on the left, going round under the thighs first (`dir` 1) or round the back (-1). */
  const round = (/** @type {any[]} */ loop, /** @type {number} */ dir) => {
    const i = loop.indexOf(sideOf(loop, 1));
    let l = [...loop.slice(i), ...loop.slice(0, i)];
    if (l[1].p.clone().sub(l[0].p).dot(under.clone().add(front)) * dir < 0) l = [l[0], ...l.slice(1).reverse()];
    // Every place round: round the bottom and the backs of the thighs, a few drawn over the skin wander.
    return [...l, l[0]];
  };
  // The belly between the body and the thighs, where the seatbelt goes across.
  const belly = (/** @type {number} */ deg, dh = 0) => around(fig, TORSO, at.clone().addScaledVector(up, 4 + dh), up, front, deg);
  const side = (/** @type {number} */ s, /** @type {number} */ k) => sideOf(wraps[k], s);
  const between = (/** @type {number} */ f, /** @type {number} */ d) => {
    const p = thigh(f).addScaledVector(under, d);
    return { p, v: skinTowards(fig, ALL, p.clone().addScaledVector(left, 6), left.clone().negate()).v, air: true };
  };
  // The wraps under the thighs, between them: the front of the loop nearest the middle.
  const ahead = wraps[1].filter((q) => q.p.clone().sub(at).dot(along) > 4);
  const lowest = ahead.reduce((a, b) => (Math.abs(b.p.clone().sub(at).dot(left)) < Math.abs(a.p.clone().sub(at).dot(left)) ? b : a));
  const taps = [
    // 1-2. The single column tie round the lower back and under the thighs,
    //      wrapped three times, reversing at its knot on the left side.
    ...round(wraps[0], 1), ...round(wraps[1], -1), ...round(wraps[2], 1),
    // 3-4. Locked with a half hitch at the knot.
    side(1, 0), side(1, 2), side(1, 1),
    // 5. The seatbelt: across the belly to the other side's wraps, round
    //    them, and back across.
    belly(55), belly(0), belly(-55), side(-1, 0), side(-1, 2), belly(-55, 1.5), belly(0, 1.5), belly(55, 1.5),
    // 6. Locked with a half hitch, and another on the middle of the seatbelt.
    side(1, 0), side(1, 2), belly(25, 0.8), belly(0, 2.6), belly(-6, 0.2),
    // 7. A cinch down between the legs round the wraps under the thighs,
    //    back up, locked with a half hitch.
    between(0.15, 0), between(0.3, 4), { ...lowest, air: true }, between(0.32, 6), between(0.18, 1), belly(0, 0.4), belly(8, 2.4), belly(-4, 1.8),
    // 8. A last half hitch on the side with less on it.
    belly(-55, 0.8), side(-1, 1), side(-1, 0), side(-1, 2),
  ];
  return { key, name, group: "lower", pose, sets: [], body: preset, position: `Body: ${preset}`, ropes: laidOut(key, fig, taps) };
}

export const LOWER = [
  () => futomomo("l"), () => futomomo("r"), hipHarness,
  () => bootyBasket("Sitting, legs closed", "basket-sitting", "Booty basket, sitting"),
  () => bootyBasket("Chair pose", "basket-standing", "Booty basket, standing"),
];
