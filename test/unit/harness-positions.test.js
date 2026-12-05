import { describe, expect, it } from "vitest";
import * as positions from "../../public/js/harness-positions.js";
import { ARM_JOINTS, ARMS_PRESETS, BODY_PRESETS, JOINTS, restJoints, withBodyPreset } from "../../public/js/figure-rig.js";
import { newPose } from "../../public/js/pose-format.js";

const rope = (/** @type {any[][]} */ p) => ({ p });

describe("jointsFor", () => {
  it("keeps the joints moving the parts with rope by default, in the figure's order", () => {
    // A futomomo: the hip and knee only.
    expect(positions.jointsFor("rope", [rope([["l_knee", 0, 0, 0], ["l_hip", 1, 0, 0]])])).toEqual(["l_hip", "l_knee"]);
    // The pelvis is the hips joint's; hardpoints and spots on ropes are no joint.
    expect(positions.jointsFor("rope", [rope([["pelvis", 0, 0, 0], ["ring", 0, 0, 0], ["rope", 0, 0, 500]])])).toEqual(["hips"]);
    expect(positions.jointOfBone("bamboo")).toBeNull();
  });

  it("keeps the arms, the body or everything", () => {
    const names = JOINTS.map((j) => j.name);
    expect(positions.jointsFor("arms", [])).toEqual([...ARM_JOINTS]);
    expect(positions.jointsFor("body", [])).toEqual(names.filter((n) => !ARM_JOINTS.includes(n)));
    expect(positions.jointsFor("all", [])).toEqual(names);
  });

  it("ticks the orientation only for Body only and Entire body", () => {
    expect(positions.POSITION_CHOICES.filter((c) => positions.ORIENTED.includes(c))).toEqual(["body", "all"]);
  });
});

describe("the choices' words", () => {
  const chair = /** @type {any} */ (BODY_PRESETS.find((b) => b.name === "Chair pose"));
  const posed = { ...newPose(), ...withBodyPreset(newPose(), chair) };

  it("name the body by a preset's joints, adjusted when the tip kept isn't its", () => {
    expect(positions.choiceLabel("rope", posed.joints, null, [])).toBe("Areas with rope");
    expect(positions.choiceLabel("body", posed.joints, null, [])).toBe("Body only (Chair pose)");
    expect(positions.choiceLabel("body", posed.joints, [chair.body[0] + 20, 0, 0], [])).toBe("Body only (Chair pose, adjusted)");
    expect(positions.choiceLabel("body", { ...posed.joints, l_knee: [33, 0] }, null, [])).toBe("Body only");
  });

  it("name the arms by a built-in or saved preset, and both for the entire body", () => {
    const arms = ARMS_PRESETS[0];
    const joints = { ...posed.joints, ...arms.joints };
    expect(positions.choiceLabel("arms", joints, null, [])).toBe(`Arms only (${arms.name})`);
    expect(positions.choiceLabel("all", joints, null, [])).toBe(`Entire body (Chair pose; ${arms.name})`);
    const odd = { ...restJoints(), l_elbow: [77, 0] };
    expect(positions.choiceLabel("arms", odd, null, [])).toBe("Arms only");
    const mine = [{ name: "My reach", kind: "arms", data: { joints: Object.fromEntries(ARM_JOINTS.map((n) => [n, odd[n]])) } }];
    expect(positions.choiceLabel("arms", odd, null, mine)).toBe("Arms only (My reach)");
    expect(positions.choiceLabel("all", { ...odd, l_knee: [33, 0] }, null, mine)).toBe("Entire body (as saved; My reach)");
  });

  it("say the parts kept, or the rope areas past three", () => {
    expect(positions.keptLine({ l_hip: [0, 0], l_knee: [90, 0] }, null, [])).toBe("Left hip and left knee as saved");
    expect(positions.keptLine({ l_hip: [0, 0], l_knee: [0, 0], r_hip: [0, 0], r_knee: [0, 0] }, null, [])).toBe("Rope areas as saved");
    expect(positions.keptLine({}, null, [])).toBeNull();
    const body = Object.fromEntries(positions.jointsFor("body", []).map((n) => [n, /** @type {any} */ (posed.joints)[n]]));
    expect(positions.keptLine(body, null, [])).toBe("Body: Chair pose");
  });
});
