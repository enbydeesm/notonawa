// Checking a saved harness's data (harness.js), kept apart from it so the
// store and the import can check one without loading the figure's body
// (figure-body.js is large, and only the poser needs it). Pure.

import { JOINTS } from "./figure-rig.js";

/** Which picker a harness is listed in: the Upper and Lower buttons. */
export const GROUPS = /** @type {const} */ (["upper", "lower"]);
/** The most ropes a harness can have. */
export const MAX_HARNESS_ROPES = 40;
/** The hardpoints and a spot on a rope, as pose-format.js has them (a unit test keeps them the same). */
export const HARDPOINT_NAMES = Object.freeze(["ring", "bamboo", "hashira"]);
export const ROPE_SPOT = "rope";
/** How many numbers a body shape has (figure-body.js's DEFAULT_SHAPE). */
export const SHAPE_LENGTH = 4;

/**
 * A saved harness's data as it's kept (format 2's records), checked: the
 * group, the shape, joints the figure has, and ropes in a pose's shape
 * (the pose they go on is checked when it's saved).
 * @param {unknown} value
 * @returns {import("./harness.js").Harness}
 */
export function checkHarness(value) {
  const bad = () => new Error("That harness isn't in the right format.");
  if (!value || typeof value !== "object") throw bad();
  const h = /** @type {Record<string, any>} */ (value);
  if (!GROUPS.includes(h.group)) throw bad();
  if (!Array.isArray(h.shape) || h.shape.length !== SHAPE_LENGTH || !h.shape.every(Number.isFinite)) throw bad();
  const known = new Set(JOINTS.map((j) => j.name));
  if (!h.joints || typeof h.joints !== "object") throw bad();
  for (const [name, angles] of Object.entries(h.joints)) {
    if (!known.has(name) || !Array.isArray(angles) || !angles.every(Number.isFinite)) throw bad();
  }
  if (!Array.isArray(h.ropes) || h.ropes.length < 1 || h.ropes.length > MAX_HARNESS_ROPES) throw bad();
  for (const r of h.ropes) {
    if (!r || typeof r !== "object" || !Array.isArray(r.p) || r.p.length < 2 || r.g !== undefined) throw bad();
    for (const p of r.p) {
      if (!Array.isArray(p) || typeof p[0] !== "string" || HARDPOINT_NAMES.includes(p[0])) throw bad();
      if (p[0] === ROPE_SPOT && !(p[1] >= 0 && p[1] < h.ropes.length)) throw bad();
    }
  }
  // A saved one tied on the legs keeps the body's tip and height (older ones don't).
  if (h.posture !== undefined) {
    const p = h.posture;
    if (!p || typeof p !== "object" || !Array.isArray(p.body) || p.body.length !== 3 || !p.body.every(Number.isFinite) || !Number.isFinite(p.lift)) throw bad();
  }
  return /** @type {import("./harness.js").Harness} */ ({
    ...(typeof h.v === "number" ? { v: h.v } : {}),
    name: typeof h.name === "string" ? h.name : "", group: h.group, shape: h.shape, joints: h.joints, ropes: h.ropes,
    ...(h.posture ? { posture: { body: [...h.posture.body], lift: h.posture.lift } } : {}),
  });
}

