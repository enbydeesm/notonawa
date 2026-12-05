// Which body positions a saved harness keeps (the save dialog's Body
// position choices). Pure.
//
//   - "rope": the joints that move the parts its ropes are on (a futomomo:
//     the hip and knee), the default;
//   - "arms": the shoulders, elbows and wrists;
//   - "body": every joint but the arms' (as a body preset);
//   - "all": every joint.
//
// And, as a tick of its own, the whole body's orientation (its tip and
// height), unticked until Body only or Entire body is chosen.

import { ARM_JOINTS, ARMS_PRESETS, BODY_PRESETS, JOINTS, PART_LABELS, inPreset, restJoints } from "./figure-rig.js";

/** @typedef {"rope" | "arms" | "body" | "all"} PositionChoice */

export const POSITION_CHOICES = /** @type {const} */ (["rope", "arms", "body", "all"]);
export const CHOICE_WORDS = Object.freeze({ rope: "Areas with rope", arms: "Arms only", body: "Body only", all: "Entire body" });
/** The choices that tick "whole body orientation" when chosen. */
export const ORIENTED = Object.freeze(["body", "all"]);

const JOINT_NAMES = JOINTS.map((j) => j.name);
const BODY_JOINTS = JOINT_NAMES.filter((n) => !ARM_JOINTS.includes(n));

/**
 * The joint that moves the part a rope point's bone is: the pelvis is the
 * hips' (its tilt), the rest are their own.
 * @param {string} bone
 * @returns {string | null}
 */
export const jointOfBone = (bone) => (bone === "pelvis" ? "hips" : JOINT_NAMES.includes(bone) ? bone : null);

/**
 * The joints a choice keeps, in the figure's order.
 * @param {PositionChoice} choice
 * @param {{ p: unknown[][] }[]} ropes the harness's
 * @returns {string[]}
 */
export function jointsFor(choice, ropes) {
  if (choice === "arms") return [...ARM_JOINTS];
  if (choice === "body") return [...BODY_JOINTS];
  if (choice === "all") return [...JOINT_NAMES];
  const used = new Set(ropes.flatMap((r) => r.p.map((p) => jointOfBone(String(p[0])))).filter(Boolean));
  return JOINT_NAMES.filter((n) => used.has(n));
}

/**
 * The arms position some arm joints are, by a preset's name (built-in
 * first, then mine), or null.
 * @param {Record<string, number[]>} joints
 * @param {{ name: string | null, kind: string, data: any }[]} mine
 */
export function armsName(joints, mine) {
  const posture = { joints: { ...restJoints(), ...joints }, body: /** @type {[number, number, number]} */ ([0, 0, 0]), lift: 0 };
  const match = ARMS_PRESETS.find((p) => inPreset("arms", posture, p))
    ?? mine.find((p) => p.kind === "arms" && p.data && inPreset("arms", posture, p.data));
  return match ? match.name ?? "a saved position" : null;
}

/**
 * The body position the joints but the arms' are, by a preset's name
 * (built-in first, then mine), compared by the joints alone; ", adjusted"
 * when the orientation's kept and its tip isn't the preset's. Null for none.
 * @param {Record<string, number[]>} joints
 * @param {[number, number, number] | null} tip the body's, when the orientation's kept
 * @param {{ name: string | null, kind: string, data: any }[]} mine
 */
export function bodyName(joints, tip, mine) {
  const all = { ...restJoints(), ...joints };
  const presets = [...BODY_PRESETS, ...mine.filter((p) => p.kind === "body" && p.data).map((p) => ({ ...p.data, name: p.name ?? "a saved position" }))];
  const match = presets.find((p) => Array.isArray(p.body)
    && inPreset("body", { joints: all, body: /** @type {[number, number, number]} */ ([...p.body]), lift: 0 }, p, { liftWithin: Infinity }));
  if (!match) return null;
  const tipped = tip && !tip.every((a, i) => Math.abs(a - match.body[i]) < 0.05);
  return tipped ? `${match.name}, adjusted` : match.name;
}

/**
 * A choice's words in the dialog, with the preset its position is, if any:
 * "Body only (Sitting, legs open)", "Entire body (Chair pose; Tengu)".
 * @param {PositionChoice} choice
 * @param {Record<string, number[]>} joints the pose's
 * @param {[number, number, number] | null} tip the body's, when the orientation's kept
 * @param {{ name: string | null, kind: string, data: any }[]} mine
 */
export function choiceLabel(choice, joints, tip, mine) {
  const words = CHOICE_WORDS[choice];
  if (choice === "rope") return words;
  const arms = choice !== "body" ? armsName(joints, mine) : null;
  const body = choice !== "arms" ? bodyName(joints, tip, mine) : null;
  if (choice === "arms") return arms ? `${words} (${arms})` : words;
  if (choice === "body") return body ? `${words} (${body})` : words;
  return body || arms ? `${words} (${body ?? "as saved"}; ${arms ?? "as saved"})` : words;
}

/**
 * The words for a list of joints: "Left hip and left knee", "Chest, left
 * shoulder and right shoulder".
 * @param {string[]} joints
 */
export function partsWords(joints) {
  const words = joints.map((n, i) => {
    const label = /** @type {Record<string, string>} */ (PART_LABELS)[n] ?? n;
    return i === 0 ? label : label.charAt(0).toLowerCase() + label.slice(1);
  });
  return words.length <= 1 ? words.join("") : `${words.slice(0, -1).join(", ")} and ${words.at(-1)}`;
}

/**
 * What a saved harness's position line says, from the joints it keeps
 * (null when it can't say: harness.js's own rules for older ones).
 *   - every joint: "Body: X · Arms: Y";
 *   - the body's: "Body: X"; the arms': "Arms: Y" (X, Y "as saved" when no preset);
 *   - some: "Left hip and left knee as saved", or "Rope areas as saved" past three.
 * @param {Record<string, number[]>} joints the harness's
 * @param {[number, number, number] | null} tip its orientation's tip, if kept
 * @param {{ name: string | null, kind: string, data: any }[]} mine
 * @returns {string | null}
 */
export function keptLine(joints, tip, mine) {
  const names = Object.keys(joints);
  if (!names.length) return null;
  const has = (/** @type {readonly string[]} */ list) => list.every((n) => names.includes(n));
  const body = () => bodyName(joints, tip, mine) ?? "as saved";
  const arms = () => armsName(joints, mine) ?? "as saved";
  if (has(JOINT_NAMES)) return `Body: ${body()} · Arms: ${arms()}`;
  if (has(BODY_JOINTS) && names.length === BODY_JOINTS.length) return `Body: ${body()}`;
  if (has(ARM_JOINTS) && names.length === ARM_JOINTS.length) return `Arms: ${arms()}`;
  const ordered = JOINT_NAMES.filter((n) => names.includes(n));
  return ordered.length > 3 ? "Rope areas as saved" : `${partsWords(ordered)} as saved`;
}
