// Dual-quaternion skinning (pose-skinning.js): a vertex follows one bone
// exactly, and a blend between two turns keeps its distance from the joint
// (rounding a bend, where a linear blend pulls it in).
import { describe, it, expect } from "vitest";
import { Object3D, Vector3 } from "../../public/js/vendor/three.js";
import {
  toDualQuat, blendDualQuats, dqTransform, withDualQuatSkinning, boneKinds, straightShare, vertexShares, skinPoint,
} from "../../public/js/pose-skinning.js";
import { BONES } from "../../public/js/figure-body.js";

/** A rigid matrix: turned about x, y, z (degrees, XYZ), then moved. */
function rigid(/** @type {number[]} */ [ax, ay, az], /** @type {number[]} */ [tx, ty, tz]) {
  const o = new Object3D();
  o.rotation.set(ax * Math.PI / 180, ay * Math.PI / 180, az * Math.PI / 180, "XYZ");
  o.position.set(tx, ty, tz);
  o.updateMatrixWorld(true);
  return o.matrixWorld;
}

/** @param {import("../../public/js/vendor/three.js").Matrix4} m @param {[number, number, number]} p */
const byMatrix = (m, p) => new Vector3(...p).applyMatrix4(m);

describe("dual-quaternion skinning", () => {
  it("moves a vertex on one bone exactly as the bone's matrix does, whatever the turn", () => {
    for (const [turn, move] of [[[0, 0, 0], [1, 2, 3]], [[30, -60, 100], [-5, 0, 7]], [[179, 10, -170], [0, 4, 0]], [[90, 90, 0], [2, 2, 2]]]) {
      const m = rigid(turn, move);
      const p = /** @type {[number, number, number]} */ ([3, -1, 2]);
      const [x, y, z] = dqTransform(blendDualQuats([toDualQuat(m.elements)], [1]), p);
      const want = byMatrix(m, p);
      expect(x).toBeCloseTo(want.x, 6);
      expect(y).toBeCloseTo(want.y, 6);
      expect(z).toBeCloseTo(want.z, 6);
    }
  });

  it("keeps a point's distance from the joint halfway through a bend, where a linear blend pulls it in", () => {
    const straight = rigid([0, 0, 0], [0, 0, 0]);
    const bent = rigid([0, 0, 120], [0, 0, 0]);
    const p = /** @type {[number, number, number]} */ ([10, 0, 0]);
    const [x, y, z] = dqTransform(blendDualQuats([toDualQuat(straight.elements), toDualQuat(bent.elements)], [0.5, 0.5]), p);
    expect(Math.hypot(x, y, z)).toBeCloseTo(10, 6);
    const linear = byMatrix(straight, p).multiplyScalar(0.5).add(byMatrix(bent, p).multiplyScalar(0.5));
    expect(linear.length()).toBeLessThan(5.1);
  });

  it("takes q and -q as the same turn", () => {
    const m = rigid([20, 0, 0], [1, 0, 0]);
    const dq = toDualQuat(m.elements);
    const flipped = { r: /** @type {[number, number, number, number]} */ (dq.r.map((n) => -n)), d: /** @type {[number, number, number, number]} */ (dq.d.map((n) => -n)) };
    const [x, y, z] = dqTransform(blendDualQuats([dq, flipped], [0.5, 0.5]), [0, 1, 0]);
    const want = byMatrix(m, [0, 1, 0]);
    expect([x, y, z].map((n) => Math.round(n * 1e6) / 1e6)).toEqual([want.x, want.y, want.z].map((n) => Math.round(n * 1e6) / 1e6));
  });

  it("goes into three.js's vertex shader, or says it can't", () => {
    const shader = "#include <skinning_pars_vertex>\nvoid main() {\n#include <skinnormal_vertex>\n#include <skinning_vertex>\n}";
    const out = withDualQuatSkinning(shader);
    expect(out).toContain("dqTurnOf");
    expect(out).not.toContain("#include <skinning_vertex>");
    expect(() => withDualQuatSkinning("void main() {}")).toThrow();
  });
});

describe("where a limb meets the trunk", () => {
  const kinds = boneKinds(BONES);
  const bone = (/** @type {string} */ name) => BONES.indexOf(name);

  it("knows the trunk's bones beside the shoulders and hips, and the upper arms and thighs", () => {
    expect([kinds[bone("spine01")], kinds[bone("clavicle.L")], kinds[bone("shoulder01.R")], kinds[bone("pelvis.L")], kinds[bone("root")]]).toEqual([1, 1, 1, 1, 1]);
    expect([kinds[bone("upperarm01.L")], kinds[bone("upperarm02.R")], kinds[bone("upperleg01.L")]]).toEqual([2, 2, 2]);
    expect([kinds[bone("lowerarm01.L")], kinds[bone("head")], kinds[bone("lowerleg01.R")]]).toEqual([0, 0, 0]);
  });

  it("blends skin shared evenly between them half in straight lines, and the rest as dual quaternions, smoothly between", () => {
    const [arm, chest, forearm] = [bone("upperarm01.L"), bone("spine01"), bone("lowerarm01.L")];
    expect(straightShare(kinds, [arm, chest], [0.5, 0.5])).toBe(0.5);
    expect(straightShare(kinds, [arm], [1])).toBe(1);
    // An elbow keeps dual quaternions: neither bone is the trunk.
    expect(straightShare(kinds, [arm, forearm], [0.5, 0.5])).toBe(1);
    const some = straightShare(kinds, [arm, chest], [0.97, 0.03]);
    expect(some).toBeGreaterThan(0.5);
    expect(some).toBeLessThan(1);
    // A vertex's share from its weights as bytes, for the shader.
    const shares = vertexShares({ vertices: 2, joints: Uint8Array.from([arm, chest, 0, 0, arm, 0, 0, 0]), weights: Uint8Array.from([128, 127, 0, 0, 255, 0, 0, 0]) }, kinds);
    expect(shares[0]).toBeLessThan(0.51);
    expect(shares[1]).toBe(1);
  });

  it("changes a vertex's share gradually over the skin, given its triangles", () => {
    const [arm, chest] = [bone("upperarm01.L"), bone("spine01")];
    // A strip of four vertices: the first shared evenly, the rest the arm's alone.
    const body = {
      vertices: 4,
      joints: Uint8Array.from([arm, chest, 0, 0, arm, 0, 0, 0, arm, 0, 0, 0, arm, 0, 0, 0]),
      weights: Uint8Array.from([128, 127, 0, 0, 255, 0, 0, 0, 255, 0, 0, 0, 255, 0, 0, 0]),
    };
    const sharp = vertexShares(body, kinds);
    const smooth = vertexShares({ ...body, faces: Uint16Array.from([0, 1, 2, 1, 2, 3]) }, kinds);
    expect(sharp[1]).toBe(1);
    expect(smooth[1]).toBeLessThan(1);
    expect(smooth[0]).toBeGreaterThan(sharp[0]);
    // Further from the shared skin, nearer all dual quaternions.
    expect(smooth[3]).toBeGreaterThan(smooth[1]);
  });

  it("moves a point by the share of each blend", () => {
    const motions = [toDualQuat(rigid([0, 0, 0], [0, 0, 0]).elements), toDualQuat(rigid([0, 0, 120], [0, 0, 0]).elements)];
    const p = /** @type {[number, number, number]} */ ([10, 0, 0]);
    const curved = skinPoint(motions, [0.5, 0.5], 1, p);
    const straight = skinPoint(motions, [0.5, 0.5], 0, p);
    expect(Math.hypot(...curved)).toBeCloseTo(10, 6);
    expect(Math.hypot(...straight)).toBeLessThan(5.1);
    const half = skinPoint(motions, [0.5, 0.5], 0.5, p);
    half.forEach((n, i) => expect(n).toBeCloseTo((curved[i] + straight[i]) / 2, 6));
  });

  it("is in the shader too", () => {
    const shader = "#include <skinning_pars_vertex>\nvoid main() {\n#include <skinnormal_vertex>\n#include <skinning_vertex>\n}";
    const out = withDualQuatSkinning(shader);
    expect(out).toContain("attribute float dqShare");
    expect(out).toContain("mix( dqStraight");
  });
});
