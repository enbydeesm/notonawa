// The shoulders' Raise, Direction and Twist (public/js/shoulder.js): older
// poses' shoulders turned into them with the arm where it was, the swing's
// parts for the solvers, and the collarbone's and shoulder blade's share.
import { describe, it, expect } from "vitest";
import * as shoulder from "../../public/js/shoulder.js";
import { readPose, newerPose, newPose, FORMAT_VERSION } from "../../public/js/pose-format.js";
import { ARMS_PRESETS } from "../../public/js/figure-rig.js";
import { canReach } from "../../public/js/joint-limits.js";

const rad = (/** @type {number} */ d) => d * Math.PI / 180;
/** @typedef {number[][]} M */
const times = (/** @type {M} */ a, /** @type {M} */ b) => a.map((row) => [0, 1, 2].map((j) => row[0] * b[0][j] + row[1] * b[1][j] + row[2] * b[2][j]));
const X = (/** @type {number} */ a) => [[1, 0, 0], [0, Math.cos(a), -Math.sin(a)], [0, Math.sin(a), Math.cos(a)]];
const Y = (/** @type {number} */ a) => [[Math.cos(a), 0, Math.sin(a)], [0, 1, 0], [-Math.sin(a), 0, Math.cos(a)]];
const Z = (/** @type {number} */ a) => [[Math.cos(a), -Math.sin(a), 0], [Math.sin(a), Math.cos(a), 0], [0, 0, 1]];

/** Format 2's shoulder turn: Out, then Forward, then the twist. @param {number[]} a @param {"l" | "r"} side */
const older = ([f, o, t], side) => {
  const s = side === "l" ? 1 : -1;
  return times(times(Z(rad(s * o)), X(rad(-f))), Y(rad(s * t)));
};

describe("older shoulders", () => {
  it("turn into Raise, Direction and Twist with the arm where it was, within a degree", () => {
    for (const side of /** @type {const} */ (["l", "r"])) {
      for (let f = -80; f <= 180; f += 20) for (let o = -35; o <= 180; o += 23) for (let t = -95; t <= 95; t += 38) {
        const now = shoulder.newerShoulder([f, o, t], side);
        const [raise, direction] = now;
        expect(raise).toBeGreaterThanOrEqual(0);
        expect(raise).toBeLessThanOrEqual(180);
        expect(direction).toBeGreaterThanOrEqual(-90);
        expect(direction).toBeLessThan(270);
        const a = older([f, o, t], side), b = shoulder.shoulderMatrix(now, side);
        const most = Math.max(...a.flatMap((row, i) => row.map((n, j) => Math.abs(n - b[i][j]))));
        expect(most, `${side} ${[f, o, t]} → ${now}`).toBeLessThan(0.03);
      }
    }
  });

  it("keep a raised arm from spinning as Direction changes, and leave a lower one's twist as the swing's", () => {
    // How far the hand's side turns for a degree of Direction, at most.
    const turnPerDegree = (raise) => {
      let most = 0;
      for (let d = -90; d < 270; d++) {
        const a = shoulder.shoulderMatrix([raise, d, 0], "r"), b = shoulder.shoulderMatrix([raise, d + 1, 0], "r");
        const c = a[0][0] * b[0][0] + a[1][0] * b[1][0] + a[2][0] * b[2][0];
        most = Math.max(most, Math.acos(Math.min(1, c)) * 180 / Math.PI);
      }
      return most;
    };
    expect(turnPerDegree(178)).toBeLessThan(0.1);
    expect(turnPerDegree(160)).toBeLessThan(0.5);
    expect(shoulder.boneTwist([90, 90, 20])).toBe(20);
    expect(shoulder.boneTwist([45, 170, -10])).toBe(-10);
    // Lifted out to the side all the way up, the arm ends as one lifted forward does.
    const side = shoulder.shoulderMatrix([180, 90, 0], "l"), forward = shoulder.shoulderMatrix([180, 0, 0], "l");
    side.forEach((row, i) => row.forEach((n, j) => expect(n).toBeCloseTo(forward[i][j], 6)));
  });

  it("are as they were for the plainest positions", () => {
    expect(shoulder.newerShoulder([0, 4, 0], "l")).toEqual([4, 90, 0]);
    expect(shoulder.newerShoulder([90, 0, 0], "r")).toEqual([90, 0, 0]);
    expect(shoulder.newerShoulder([-48, 5, -2], "l")).toEqual([48, 176, 0]);
    // Hanging straight down: no direction, so out to the side.
    expect(shoulder.newerShoulder([0, 0, 30], "l")).toEqual([0, 90, 30]);
  });

  it("are turned in poses, arms presets and harnesses from before, and nothing else", () => {
    const pose = { ...newPose(), v: 2, joints: { ...newPose().joints, l_shoulder: [0, 90, 0], r_shoulder: [-48, 5, -2] } };
    const read = readPose(pose);
    expect(read.v).toBe(FORMAT_VERSION);
    expect([read.joints.l_shoulder, read.joints.r_shoulder]).toEqual([[90, 90, 0], [48, 176, 0]]);
    // A format 1 pose: its hips too.
    expect(newerPose({ ...pose, v: 1 }).v).toBe(shoulder.RAISE_FIRST);
    const now = { ...newPose(), joints: { ...newPose().joints, l_shoulder: [0, 90, 0] } };
    expect(readPose(now).joints.l_shoulder).toEqual([0, 90, 0]);
    // A saved arms preset or harness without v.
    expect(shoulder.withNewerShoulders({ joints: { l_shoulder: [0, 90, 0], l_elbow: [90, 0] } }))
      .toEqual({ joints: { l_shoulder: [90, 90, 0], l_elbow: [90, 0] }, v: shoulder.RAISE_FIRST });
    const kept = { v: 3, joints: { l_shoulder: [0, 90, 0] } };
    expect(shoulder.withNewerShoulders(kept)).toBe(kept);
  });
});

describe("the shoulders", () => {
  it("point the arm the way Raise and Direction say, out to its own side either side", () => {
    const close = (/** @type {number[]} */ a, /** @type {number[]} */ b) => a.forEach((n, i) => expect(n).toBeCloseTo(b[i], 6));
    close(shoulder.armPointing([0, 0]), [0, -1, 0]);
    close(shoulder.armPointing([90, 0]), [0, 0, 1]);
    close(shoulder.armPointing([90, 90]), [1, 0, 0]);
    close(shoulder.armPointing([90, 180]), [0, 0, -1]);
    close(shoulder.armPointing([180, 37]), [0, 1, 0]);
    for (const side of /** @type {const} */ (["l", "r"])) {
      const m = shoulder.shoulderMatrix([90, 90, 0], side);
      // The bone's length (its −y) points out to the side: +x on the left, −x on the right.
      expect(-m[0][1]).toBeCloseTo(side === "l" ? 1 : -1, 6);
    }
  });

  it("change smoothly through hanging straight down as the swing's two parts, for the solvers", () => {
    expect(shoulder.isSwing("l_shoulder", 1)).toBe(true);
    expect(shoulder.isSwing("l_shoulder", 2)).toBe(false);
    expect(shoulder.isSwing("l_hip", 0)).toBe(false);
    const forward = [30, 0, 10];
    expect(shoulder.swingPart(forward, 0)).toBeCloseTo(30);
    expect(shoulder.swingPart(forward, 1)).toBeCloseTo(0);
    // Taken back past hanging, it's raised behind, its twist as it was.
    expect(shoulder.withSwingPart(forward, 0, -20)).toEqual([20, 180, 10]);
    expect(shoulder.withSwingPart(forward, 1, 30).map(Math.round)).toEqual([42, 45, 10]);
    // At hanging, the direction is kept; past straight up, it stops there.
    expect(shoulder.withSwingPart([10, 90, 0], 1, 0)[0]).toBeCloseTo(0);
    expect(shoulder.withSwingPart([0, 70, 0], 1, 0)).toEqual([0, 70, 0]);
    expect(shoulder.withSwingPart(forward, 0, 300)[0]).toBe(180);
  });

  it("hand more of a raise to the collarbone and shoulder blade the higher the arm, about a third overhead", () => {
    const low = shoulder.girdleShare(20), high = shoulder.girdleShare(180);
    expect(low.collarbone + low.blade).toBeLessThan(0.06);
    expect((high.collarbone + high.blade) * 180).toBeGreaterThan(45);
    expect((high.collarbone + high.blade) * 180).toBeLessThan(60);
    expect(high.blade).toBeGreaterThan(high.collarbone);
  });

  it("keep every arms preset within reach", () => {
    for (const preset of ARMS_PRESETS) {
      for (const side of ["l", "r"]) {
        const angles = preset.joints[`${side}_shoulder`];
        if (angles) expect(canReach(`${side}_shoulder`, angles), `${preset.name}`).toBe(true);
      }
    }
  });
});
