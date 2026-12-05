// Harnesses (public/js/harness.js): the built-in ones as poses keep ropes,
// putting one on a pose, naming its ropes, and one saved from a pose's.
import { describe, it, expect } from "vitest";
import * as harness from "../../public/js/harness.js";
import * as page from "../../public/js/pose-format.js";
import * as server from "../../src/poses/parse.js";
import * as figureRig from "../../public/js/figure-rig.js";
import { ARMS_PRESETS, BODY_PRESETS } from "../../public/js/figure-rig.js";
import { DEFAULT_SHAPE } from "../../public/js/figure-body.js";

/** @typedef {import("../../public/js/pose-format.js").Rope} Rope */
/** @typedef {import("../../public/js/pose-format.js").RopePoint} RopePoint */

/** @param {RopePoint[]} p @param {Partial<Rope>} [more] @returns {Rope} */
const rope = (p, more = {}) => ({ c: "jute", w: 2, p, ...more });
const BOXTIE = /** @type {import("../../public/js/harness.js").Harness} */ (harness.BUILT_IN.find((h) => h.key === "boxtie"));

describe("the built-in harnesses", () => {
  it("are the Boxtie, Tengu, Tenshi, Strappado and Butterfly upper body ones, and the futomomo (each leg), hip harness and booty basket (sitting and standing) lower body ones", () => {
    expect(harness.BUILT_IN.map((h) => [h.key, h.name, h.group])).toEqual([
      ["boxtie", "Boxtie", "upper"], ["tengu", "Tengu", "upper"], ["tenshi", "Tenshi", "upper"], ["strappado", "Strappado", "upper"],
      ["butterfly", "Butterfly", "upper"], ["futomomo-l", "Futomomo, left leg", "lower"], ["futomomo-r", "Futomomo, right leg", "lower"],
      ["hip", "Hip harness", "lower"], ["basket-sitting", "Booty basket, sitting", "lower"], ["basket-standing", "Booty basket, standing", "lower"],
    ]);
    expect(harness.builtInFor("lower").map((h) => h.key)).toEqual(["futomomo-l", "futomomo-r", "hip", "basket-sitting", "basket-standing"]);
  });

  it("the futomomo folds only its knee (150°, twisted out 20°), leaving the rest of the pose, and goes on beside the other leg's", () => {
    const right = /** @type {any} */ (harness.BUILT_IN.find((h) => h.key === "futomomo-r"));
    expect(right.joints).toEqual({ r_knee: [150, 20] });
    expect(right.pair).toBe("futomomo-l");
    const start = page.newPose();
    const pose = harness.applyHarness({ ...start, joints: { ...start.joints, r_hip: [30, 0, 0] }, lift: 80 }, right, "futomomo-r");
    expect(pose.joints.r_knee).toEqual([150, 20]);
    expect(pose.joints.r_hip).toEqual([30, 0, 0]);
    expect(pose.lift).toBe(80);
    expect(harness.positionLine(right)).toBe("Right knee folded");
    expect(harness.ropeLabel(pose, 0, () => "Futomomo, right leg")).toBe("Futomomo, right leg · rope 1");
  });

  it("the booty basket puts the body in its body preset; the hip harness sets nothing", () => {
    const standing = /** @type {any} */ (harness.BUILT_IN.find((h) => h.key === "basket-standing"));
    const chair = /** @type {any} */ (BODY_PRESETS.find((p) => p.name === "Chair pose"));
    const pose = harness.applyHarness(page.newPose(), standing, "basket-standing");
    expect(pose.body).toEqual(chair.body);
    expect(pose.lift).toBe(chair.lift);
    expect(pose.joints.l_knee[0]).toBe(chair.joints.l_knee[0]);
    expect(harness.positionLine(standing)).toBe("Body: Chair pose");
    const sitting = /** @type {any} */ (harness.BUILT_IN.find((h) => h.key === "basket-sitting"));
    expect(harness.positionLine(sitting)).toBe("Body: Sitting, legs closed");
    const hip = /** @type {any} */ (harness.BUILT_IN.find((h) => h.key === "hip"));
    expect(hip.joints).toEqual({});
    const start = { ...page.newPose(), lift: 50 };
    expect(harness.applyHarness(start, hip, "hip").joints).toEqual(start.joints);
    expect(harness.applyHarness(start, hip, "hip").lift).toBe(50);
  });

  it("say what they set when put on", () => {
    expect(harness.setWords("Arms: Tengu")).toBe(" Arms set to Tengu.");
    expect(harness.setWords("Arms: as saved")).toBe(" Arms set as saved.");
    expect(harness.setWords("Legs: as saved")).toBe(" Legs set as saved.");
    expect(harness.setWords("Body: Chair pose")).toBe(" Position set to Chair pose.");
    expect(harness.setWords("Left knee folded")).toBe(" Left knee folded.");
    expect(harness.setWords("Arms free")).toBe("");
    expect(harness.setWords(null)).toBe("");
  });

  it("each go on a new pose as one the server takes, every rope locked (as a rope laid in the poser is) and marked", () => {
    for (const h of harness.BUILT_IN) {
      const pose = harness.applyHarness(page.newPose(), h, /** @type {string} */ (h.key));
      expect(() => server.parsePose(pose)).not.toThrow();
      expect(pose.ropes.every((r) => r.f === true && r.g === `${h.key}.1`)).toBe(true);
      expect(() => harness.checkHarness(h)).not.toThrow();
    }
  });

  it("from step by step pictures are one continuous rope each, as they're tied (the Boxtie, from a video, is its bands and lines); one longer than a rope can be carries on tied to its end", () => {
    for (const h of harness.BUILT_IN) {
      if (h.key === "boxtie") continue;
      // Each rope after the first starts tied on at the end of the one before.
      h.ropes.slice(1).forEach((r, i) => expect(r.p[0]).toEqual(["rope", i, h.ropes[i].p.length - 2, 980]));
      expect(h.ropes.slice(0, -1).every((r) => r.p.length === page.MAX_ROPE_POINTS)).toBe(true);
    }
    const tenshi = /** @type {any} */ (harness.BUILT_IN.find((h) => h.key === "tenshi"));
    expect(harness.positionLine(tenshi)).toBe("Arms: Tenshi");
  });

  it("set the arms they're tied in: the Boxtie's are the Boxtie arms preset's, the Butterfly leaves them", () => {
    const boxtie = harness.applyHarness(page.newPose(), BOXTIE, "boxtie");
    const arms = /** @type {any} */ (ARMS_PRESETS.find((p) => p.name === "Boxtie"));
    expect(boxtie.joints.l_elbow[0]).toBe(arms.joints.l_elbow[0]);
    const butterfly = /** @type {any} */ (harness.BUILT_IN.find((h) => h.key === "butterfly"));
    expect(harness.positionLine(butterfly)).toBe("Arms free");
    expect(harness.positionLine(BOXTIE)).toBe("Arms: Boxtie");
    const strappado = /** @type {any} */ (harness.BUILT_IN.find((h) => h.key === "strappado"));
    const strappadoArms = /** @type {any} */ (ARMS_PRESETS.find((p) => p.name === "Strappado"));
    expect(harness.positionLine(strappado)).toBe("Arms: Strappado");
    expect(harness.applyHarness(page.newPose(), strappado, "strappado").joints.l_shoulder[0]).toBe(strappadoArms.joints.l_shoulder[0]);
  });
});

describe("applyHarness", () => {
  const two = { name: "Two", group: /** @type {const} */ ("upper"), shape: /** @type {import("../../public/js/figure-body.js").Shape} */ ([...DEFAULT_SHAPE]), joints: {},
    ropes: [rope([["chest", 0, 0, 100], ["chest", 100, 0, 0]]), rope([["rope", 0, 0, 500], ["chest", 0, 50, 100]])] };

  it("adds its ropes after the pose's, spots on its own ropes counted from where they now are", () => {
    const start = { ...page.newPose(), ropes: [rope([["spine", 0, 0, 90], ["spine", 90, 0, 0]])] };
    const after = harness.applyHarness(start, /** @type {any} */ (two), "abc");
    expect(after.ropes).toHaveLength(3);
    expect(after.ropes[2].p[0]).toEqual(["rope", 1, 0, 500]);
    expect(after.ropes.slice(1).every((r) => r.g === "abc.1")).toBe(true);
    // The same again is the second time.
    expect(harness.applyHarness(after, /** @type {any} */ (two), "abc").ropes.at(-1)?.g).toBe("abc.2");
    expect(start.ropes).toHaveLength(1);
  });

  it("moves a harness tied on another body onto this one: out from the bone as the part is bigger", () => {
    const heavy = /** @type {import("../../public/js/figure-body.js").Shape} */ ([50, 50, 90, 184]);
    const fitted = harness.fitToShape(two.ropes, two.shape, heavy);
    expect(Math.abs(fitted[0].p[0][3])).toBeGreaterThan(100);
    expect(fitted[0].p[0][2]).toBe(0);
    expect(fitted[1].p[0]).toEqual(["rope", 0, 0, 500]);
    expect(harness.fitToShape(two.ropes, two.shape, two.shape)).toBe(two.ropes);
  });
});

describe("ropeLabel", () => {
  const name = (/** @type {string} */ source) => (source === "boxtie" ? "Boxtie" : "Mine");

  it("names a harness's ropes by the harness, counted within it, its cinches apart", () => {
    const pose = { ...page.newPose(), ropes: [
      rope([["chest", 0, 0, 0], ["chest", 1, 0, 0]]),
      rope([["chest", 0, 0, 0], ["chest", 1, 0, 0]], { g: "boxtie.1" }),
      rope([["chest", 0, 0, 0], ["l_shoulder", 1, 0, 0]], { g: "boxtie.1" }),
      rope([["rope", 1, 0, 500], ["rope", 2, 0, 500]], { g: "boxtie.1", l: 3 }),
    ] };
    expect([1, 2, 3].map((i) => harness.ropeLabel(pose, i, name))).toEqual(["Boxtie · rope 1", "Boxtie · rope 2", "Boxtie · cinch 1"]);
  });

  it("names a rope I drew by its number and the part with most of its points, the first on a tie", () => {
    const pose = { ...page.newPose(), ring: [0, 200, 0], ropes: [
      rope([["chest", 0, 0, 0], ["chest", 1, 0, 0], ["chest", 2, 0, 0], ["chest", 3, 0, 0], ["chest", 4, 0, 0], ["l_shoulder", 0, 0, 0]]),
      rope([["l_elbow", 0, 0, 0], ["r_elbow", 0, 0, 0]]),
      rope([["ring", 0, 0, 0], ["rope", 0, 0, 500]]),
    ] };
    expect([0, 1, 2].map((i) => harness.ropeLabel(pose, i, name))).toEqual(["Rope 1 – Chest", "Rope 2 – Left forearm", "Rope 3 – Upline"]);
  });
});

describe("harnessFrom", () => {
  const pose = { ...page.newPose(), ring: [0, 200, 0], joints: { ...page.newPose().joints, l_elbow: [90, 0] }, ropes: [
    rope([["chest", 0, 0, 0], ["l_shoulder", 1, 0, 0]], { g: "boxtie.1" }),
    rope([["ring", 0, 0, 0], ["chest", 1, 0, 0]]),
    rope([["chest", 0, 0, 0], ["chest", 9, 0, 0]]),
    rope([["rope", 0, 0, 500], ["rope", 2, 0, 500]], { l: 3 }),
    rope([["rope", 1, 0, 500], ["chest", 2, 0, 0]], { l: 2 }),
  ] };

  it("keeps the ropes chosen but not ones on a hardpoint, and cinches tied only to what's kept", () => {
    expect(harness.harnessRopes(pose, [0, 1, 2])).toEqual([0, 2, 3]);
    const made = harness.harnessFrom(pose, [0, 1, 2], { name: "Mine", group: "upper" });
    expect(made.ropes).toHaveLength(3);
    expect(made.ropes[2].p).toEqual([["rope", 0, 0, 500], ["rope", 1, 0, 500]]);
    expect(made.ropes.some((r) => r.g)).toBe(false);
    // By default, only the joints moving the parts with rope: the chest's and the left shoulder's.
    expect(Object.keys(made.joints).sort()).toEqual(["chest", "l_shoulder"]);
    expect(made.posture).toBeUndefined();
    expect(() => harness.checkHarness(made)).not.toThrow();
    expect(harness.positionLine(made)).toBe("Chest and left shoulder as saved");
    // Arms only: the arms' position, named by its preset or as saved.
    const arms = harness.harnessFrom(pose, [0, 1, 2], { name: "Mine", group: "upper", positions: "arms" });
    expect(arms.joints.l_elbow).toEqual([90, 0]);
    expect(Object.keys(arms.joints)).not.toContain("l_hip");
    expect(harness.positionLine(arms)).toBe("Arms: as saved");
    expect(harness.setWords("Arms: as saved")).toBe(" Arms set as saved.");
    // Each rope's lock goes with it (the cinch tied to both kept too), and comes back when it's put on.
    const locks = harness.harnessFrom(page.setLocked(page.setLocked(pose, 0, true), 2, false), [0, 2], { name: "Mine", group: "upper" });
    expect(locks.ropes.map((r) => !!r.f)).toEqual([true, false, false]);
    expect(harness.applyHarness(page.newPose(), harness.checkHarness(locks), "mine").ropes.map((r) => !!r.f)).toEqual([true, false, false]);
    // Joints ticked one by one.
    const some = harness.harnessFrom(pose, [0, 1, 2], { name: "Mine", group: "upper", joints: ["l_elbow", "head"] });
    expect(Object.keys(some.joints).sort()).toEqual(["head", "l_elbow"]);
  });

  it("with Body only and the orientation, keeps the body's position: every joint but the arms', its tip and height", () => {
    const { withBodyPreset } = figureRig;
    for (const name of ["Sitting, legs closed", "Chair pose"]) {
      const preset = /** @type {any} */ (BODY_PRESETS.find((b) => b.name === name));
      const posed = { ...page.newPose(), ...withBodyPreset(page.newPose(), preset), ropes: [rope([["pelvis", 0, 0, 0], ["l_hip", 1, 0, 0], ["r_hip", 1, 0, 0]])] };
      // Tipped further than the preset: the position as it was, "adjusted".
      const tipped = { ...posed, body: /** @type {[number, number, number]} */ ([posed.body[0] + 15, 0, 0]), lift: posed.lift + 4 };
      for (const [pose, line] of /** @type {[any, string][]} */ ([[posed, `Body: ${name}`], [tipped, `Body: ${name}, adjusted`]])) {
        const made = harness.harnessFrom(/** @type {any} */ (pose), [0], { name: "Basket", group: "lower", positions: "body", orientation: true });
        expect(made.posture).toEqual({ body: pose.body, lift: pose.lift });
        expect(made.joints.spine).toEqual(pose.joints.spine);
        expect(made.joints.l_knee).toEqual(pose.joints.l_knee);
        expect(Object.keys(made.joints)).not.toContain("l_elbow");
        expect(harness.checkHarness(made).posture).toEqual(made.posture);
        expect(harness.positionLine(made)).toBe(line);
        expect(harness.bodySetOn(made)).toEqual(made.shape);
        // Put on a standing figure: the body as it was, tip and height too.
        const on = harness.applyHarness(page.newPose(), made, "mine");
        expect([on.body, on.lift, on.joints.l_knee, on.joints.spine]).toEqual([pose.body, pose.lift, pose.joints.l_knee, pose.joints.spine]);
      }
      // Without the orientation: the joints only, put on where the body is.
      const flat = harness.harnessFrom(/** @type {any} */ (posed), [0], { name: "Basket", group: "lower", positions: "body" });
      expect(flat.posture).toBeUndefined();
      expect(harness.bodySetOn(flat)).toBeNull();
      expect(harness.positionLine(flat)).toBe(`Body: ${name}`);
    }
    expect(harness.setWords("Body: as saved")).toBe(" Position set as saved.");
    expect(harness.setWords("Body: Chair pose, adjusted")).toBe(" Position set to Chair pose, adjusted.");
    expect(harness.setWords("Body: Chair pose · Arms: Tengu")).toBe(" Position set to Chair pose, arms Tengu.");
    expect(harness.setWords("Left hip and left knee as saved")).toBe(" Left hip and left knee set as saved.");
    expect(harness.setWords("Rope areas as saved")).toBe(" Rope areas set as saved.");
  });

  it("says a position no preset matches as saved, and keeps older ones' words", () => {
    const pose = { ...page.newPose(), joints: { ...page.newPose().joints, l_knee: [33, 0] }, ropes: [rope([["l_hip", 0, 0, 0], ["l_hip", 1, 0, 0]])] };
    expect(harness.positionLine(harness.harnessFrom(pose, [0], { name: "Odd", group: "lower", positions: "body", orientation: true }))).toBe("Body: as saved");
    expect(harness.positionLine(harness.harnessFrom(pose, [0], { name: "Odd", group: "lower", positions: "all" }))).toBe("Body: as saved · Arms: At sides");
    const trunk = harness.harnessFrom({ ...pose, ropes: [rope([["pelvis", 0, 0, 0], ["spine", 1, 0, 0]])] }, [0], { name: "Hips", group: "lower" });
    expect(trunk.posture).toBeUndefined();
    expect(harness.bodySetOn(trunk)).toBeNull();
    expect(harness.positionLine(trunk)).toBe("Hips and waist as saved");
    expect(harness.positionLine({ ...trunk, joints: {} })).toBeNull();
    // Saved before the choices: every leg joint and no orientation.
    const legs = Object.fromEntries(["l_hip", "l_knee", "l_ankle", "l_toes", "r_hip", "r_knee", "r_ankle", "r_toes"].map((n) => [n, [0, 0]]));
    expect(harness.positionLine(/** @type {any} */ ({ ...trunk, joints: legs }))).toBe("Legs: as saved");
    // A built-in's body preset is for the default body.
    expect(harness.bodySetOn(/** @type {any} */ ({ ...trunk, body: "Chair pose" }))).toEqual([...DEFAULT_SHAPE]);
  });

  it("is refused with a body position in the wrong shape", () => {
    const made = harness.harnessFrom({ ...page.newPose(), ropes: [rope([["l_hip", 0, 0, 0], ["l_hip", 1, 0, 0]])] }, [0], { name: "Legs", group: "lower" });
    expect(() => harness.checkHarness({ ...made, posture: { body: [1, 2], lift: 3 } })).toThrow();
    expect(() => harness.checkHarness({ ...made, posture: { body: [1, 2, 3], lift: "high" } })).toThrow();
  });

  it("is refused in the wrong shape", () => {
    expect(() => harness.checkHarness({ group: "middle" })).toThrow();
    expect(() => harness.checkHarness({ ...BOXTIE, ropes: [rope([["ring", 0, 0, 0], ["chest", 0, 0, 0]])] })).toThrow();
  });
});

describe("harness-check.js", () => {
  it("has the format's hardpoints, rope spot and shape length (it doesn't load the body to check them)", async () => {
    const check = await import("../../public/js/harness-check.js");
    expect(check.HARDPOINT_NAMES).toEqual([...page.HARDPOINTS]);
    expect(check.ROPE_SPOT).toBe(page.ROPE);
    expect(check.SHAPE_LENGTH).toBe(DEFAULT_SHAPE.length);
  });
});

describe("a rope's harness", () => {
  it("is checked the same on the page and the server", () => {
    expect(String(page.HARNESS_GROUP)).toBe(String(server.HARNESS_GROUP));
    const pose = { ...page.newPose(), ropes: [rope([["chest", 0, 0, 0], ["chest", 1, 0, 0]], { g: "boxtie.1" })] };
    expect(server.parsePose(pose).ropes[0].g).toBe("boxtie.1");
    expect(() => server.parsePose({ ...pose, ropes: [{ ...pose.ropes[0], g: "Boxtie name" }] })).toThrow();
  });

  it("colors a whole harness, or one rope", () => {
    const pose = { ...page.newPose(), ropes: [rope([["chest", 0, 0, 0], ["chest", 1, 0, 0]], { g: "a.1" }), rope([["chest", 0, 0, 0], ["chest", 1, 0, 0]], { g: "a.1" }), rope([["chest", 0, 0, 0], ["chest", 1, 0, 0]])] };
    expect(page.setGroupColor(pose, "a.1", "red").ropes.map((r) => r.c)).toEqual(["red", "red", "jute"]);
    expect(page.setRopeColor(pose, 2, "blue").ropes.map((r) => r.c)).toEqual(["jute", "jute", "blue"]);
  });
});

describe("another harness of the same kind", () => {
  it("is found on a pose by each time one was put on, and taken off with what's tied to it", () => {
    const tengu = /** @type {any} */ (harness.BUILT_IN.find((h) => h.key === "tengu"));
    let pose = harness.applyHarness(page.newPose(), BOXTIE, "boxtie");
    pose = { ...pose, ropes: [...pose.ropes, rope([["spine", 0, 0, 90], ["spine", 90, 0, 0]])] };
    pose = harness.applyHarness(pose, BOXTIE, "boxtie");
    const groupOf = (/** @type {string} */ s) => harness.groupNamed(s, []);
    expect(harness.harnessesOn(pose, "upper", groupOf)).toEqual([{ g: "boxtie.1", source: "boxtie" }, { g: "boxtie.2", source: "boxtie" }]);
    expect(harness.harnessesOn(pose, "lower", groupOf)).toEqual([]);
    const off = page.removeHarnesses(pose, ["boxtie.1", "boxtie.2"]);
    expect(off.ropes).toHaveLength(1);
    expect(off.ropes[0].g).toBeUndefined();
    // A saved one's group is its data's; one not known is none.
    expect(harness.groupNamed("abc", [{ id: "abc", kind: "harness", data: { group: "lower" } }])).toBe("lower");
    expect(harness.groupNamed("gone", [])).toBeNull();
    // Its layers are kept as saved when it goes on top of another's.
    const both = harness.applyHarness(harness.applyHarness(page.newPose(), BOXTIE, "boxtie"), tengu, "tengu");
    expect(both.ropes.filter((r) => r.g === "tengu.1").map((r) => r.p.map((p) => p[4] ?? 0))).toEqual(tengu.ropes.map((/** @type {any} */ r) => r.p.map((/** @type {any} */ p) => (p[0] === "rope" ? 0 : p[4] ?? 0))));
  });
});

