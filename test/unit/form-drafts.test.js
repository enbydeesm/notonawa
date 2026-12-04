// Forms kept at a lock and opened again (draft-rules.js), and how they're
// sealed meanwhile (crypto/drafts.js).
import { describe, it, expect } from "vitest";
import { restoreSteps, droppedVisualsText, ratingOrNull } from "../../public/js/draft-rules.js";
import { sealDraft, openDraft } from "../../public/js/crypto/drafts.js";
import { sealText, openText, CantOpen } from "../../public/js/crypto/fields.js";
import { newDataKey } from "../../public/js/crypto/keys.js";

const tie = { kind: "tie", state: { fields: { title: "Box tie" } } };
const plan = { kind: "plan", state: { fields: { title: "Hip harness" } } };
const poser = { kind: "poser", state: { standalone: false, target: { entry: "new" }, pose: { v: 1 } } };
const alone = { kind: "poser", state: { standalone: true, target: null, pose: { v: 1 } } };

describe("restoreSteps", () => {
  it("opens each form again, in the order they were opened", () => {
    expect(restoreSteps([plan, tie])).toEqual([{ form: plan, poser: null }, { form: tie, poser: null }]);
  });

  it("opens a poser from a form over that form", () => {
    expect(restoreSteps([tie, poser])).toEqual([{ form: tie, poser }]);
    // A plan's linked tie opened over it, with the poser over the tie.
    expect(restoreSteps([plan, tie, poser])).toEqual([{ form: plan, poser: null }, { form: tie, poser }]);
  });

  it("opens the poser on its own by itself, and a form made from it over it", () => {
    expect(restoreSteps([alone, tie])).toEqual([{ form: null, poser: alone }, { form: tie, poser: null }]);
  });

  it("leaves out a poser with no form, and anything that isn't a draft", () => {
    expect(restoreSteps([poser])).toEqual([]);
    expect(restoreSteps([{ kind: "share", state: {} }, { kind: "tie" }, null, "tie", tie])).toEqual([{ form: tie, poser: null }]);
    expect(restoreSteps(null)).toEqual([]);
    expect(restoreSteps({ kind: "tie" })).toEqual([]);
  });
});

describe("draft words and values", () => {
  it("say when photos and videos waiting for a new item couldn't be kept", () => {
    expect(droppedVisualsText(0)).toBe("");
    expect(droppedVisualsText(1)).toContain("the photo or video that wasn't saved yet");
    expect(droppedVisualsText(3)).toContain("the 3 photos and videos");
  });

  it("keep ratings of 1 to 5 only", () => {
    expect(ratingOrNull("4")).toBe(4);
    expect(ratingOrNull(5)).toBe(5);
    for (const wrong of ["", null, "0", "6", "2.5", "x", undefined]) expect(ratingOrNull(wrong)).toBeNull();
  });
});

describe("sealed drafts", () => {
  it("open as they were sealed, for the same account and key only", async () => {
    const key = await newDataKey();
    const drafts = [tie, { kind: "person", state: { fields: { notes: "Likes jute 🙂" } } }];
    const sealed = await sealDraft(key, "user-1", drafts);
    expect(sealed).toMatch(/^d1\./);
    expect(sealed).not.toContain("jute");
    expect(await openDraft(key, "user-1", sealed)).toEqual(drafts);
    await expect(openDraft(key, "user-2", sealed)).rejects.toThrow();
    await expect(openDraft(await newDataKey(), "user-1", sealed)).rejects.toThrow();
  });

  it("open nothing but drafts, and aren't opened as anything else", async () => {
    const key = await newDataKey();
    const note = /** @type {string} */ (await sealText(key, { userId: "user-1", table: "ties", field: "notes" }, "secret"));
    await expect(openDraft(key, "user-1", note)).rejects.toThrow();
    // A note's sealed text with the draft's marker swapped in.
    await expect(openDraft(key, "user-1", note.replace(/^e1\./, "d1."))).rejects.toThrow();
    const sealed = await sealDraft(key, "user-1", { kind: "tie" });
    await expect(openText(key, { userId: "user-1", table: "ties", field: "notes" }, sealed.replace(/^d1\./, "e1.")))
      .rejects.toThrow(CantOpen);
  });
});
