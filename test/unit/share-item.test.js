import { describe, it, expect } from "vitest";
import {
  itemSource, buildItemShare, readItemShare, hasField, shareFiles, visualCounts, FIELDS, LIMITS, SHARE_LEGEND,
} from "../../public/js/share-item.js";

// A tie as its form has it (GET /api/ties/:id, opened).
const TIE = {
  id: "t1", title: "Hip harness", tie_date: "2026-10-12", tie_type: "floor", duration_minutes: 45, success_rating: 4,
  notes: "Went well", album_url: "https://photos.app.goo.gl/x", location_id: "l1", location_name: "Studio", photo_count: 2,
  participants: [
    { person_id: "me", person_name: "Me", role: "top" },
    { person_id: "p2", person_name: "Alex", role: "bottom" },
    { person_id: null, person_name: null, role: "spotter" },
  ],
  plans: [{ plan_id: "pl1", plan_title: "TK" }, { plan_id: null, plan_title: null }],
  tags: ["floor", "practice"],
};
const LOCATION = { id: "l1", name: "Studio", city: "Seattle", state_province: "WA", country: null, notes: "door code 1234" };
/** @type {import("../../public/js/share-item.js").SharedVisual[]} */
const VISUALS = [{ kind: "pose", data: { v: 1, joints: {} }, caption: "Start" }, { kind: "drawing", data: { v: 1, strokes: [] }, caption: null }];
const EXTRAS = { selfId: "me", myName: " Jude ", location: LOCATION, visuals: VISUALS };
const ALL = (/** @type {"tie" | "plan" | "workshop"} */ kind) => FIELDS[kind].map((f) => f.key);

describe("itemSource and buildItemShare", () => {
  it("P14: shares a tie's ticked fields, with me under the name I typed and deleted links left out", () => {
    const source = itemSource("tie", TIE, EXTRAS);
    expect(buildItemShare("tie", source, ALL("tie"))).toEqual({
      v: 1, tie_date: "2026-10-12", tie_type: "floor", title: "Hip harness", duration_minutes: 45,
      location: { name: "Studio", city: "Seattle", state_province: "WA", country: null }, plans: ["TK"],
      people: [{ name: "Jude", role: "top", sender: true }, { name: "Alex", role: "bottom" }], success_rating: 4,
      notes: "Went well", album_url: "https://photos.app.goo.gl/x", visuals: VISUALS, tags: ["floor", "practice"],
    });
    // Never a location's notes, or anyone's ids.
    const text = JSON.stringify(buildItemShare("tie", source, ALL("tie")));
    expect(text).not.toContain("door code");
    expect(text).not.toContain("p2");
  });

  it("P14: always shares a tie's date and type, and leaves out what wasn't ticked or is empty", () => {
    const source = itemSource("tie", { ...TIE, title: null, notes: "" }, { ...EXTRAS, location: null, visuals: [] });
    expect(buildItemShare("tie", source, ["title", "notes", "people", "bogus"])).toEqual({
      v: 1, tie_date: "2026-10-12", tie_type: "floor",
      people: [{ name: "Jude", role: "top", sender: true }, { name: "Alex", role: "bottom" }],
    });
    expect(hasField(source, "location")).toBe(false);
    expect(hasField(source, "people")).toBe(true);
  });

  it("needs a name for me when people are shared, and a title for a plan", () => {
    const source = itemSource("tie", TIE, { ...EXTRAS, myName: "" });
    expect(() => buildItemShare("tie", source, ["people"])).toThrow("name to show for you");
    expect(buildItemShare("tie", source, ["title"]).people).toBeUndefined();
    expect(() => buildItemShare("plan", itemSource("plan", { id: "x" }, EXTRAS), [])).toThrow("Add a title");
  });

  it("P14: shares a workshop's educators and participants with their kinds, and its dates", () => {
    const workshop = {
      id: "w1", title: "Suspension intensive", start_date: "2026-10-01", end_date: "2026-10-03", rating: 5, attendee_count: 12,
      educators: [{ person_id: "p2", person_name: "Alex", role: "top" }],
      participants: [{ person_id: "me", person_name: "Me", role: "bottom" }],
      tags: [], description: "Two days", location_id: null,
    };
    expect(buildItemShare("workshop", itemSource("workshop", workshop, { ...EXTRAS, location: null }), ["people", "rating"])).toEqual({
      v: 1, title: "Suspension intensive", start_date: "2026-10-01", end_date: "2026-10-03", rating: 5,
      people: [{ name: "Alex", role: "top", kind: "educator" }, { name: "Jude", role: "bottom", kind: "participant", sender: true }],
    });
  });

  it("T20, P14: shares a workshop's cost and event link only when ticked, and reads them back checked", () => {
    const workshop = {
      id: "w1", title: "Intensive", start_date: "2026-10-01", end_date: null, cost: "EUR 180.00", event_url: "https://example.com/e",
      educators: [], participants: [], tags: [], location_id: null,
    };
    const source = itemSource("workshop", workshop, { ...EXTRAS, location: null });
    expect(FIELDS.workshop.map((f) => f.key)).toEqual(expect.arrayContaining(["cost", "event_url"]));
    expect(buildItemShare("workshop", source, [])).toEqual({ v: 1, title: "Intensive", start_date: "2026-10-01" });
    const shared = buildItemShare("workshop", source, ["cost", "event_url"]);
    expect(shared).toMatchObject({ cost: "EUR 180.00", event_url: "https://example.com/e" });
    expect(readItemShare("workshop", shared)).toMatchObject({ cost: "EUR 180.00", event_url: "https://example.com/e" });
    // Anything else is dropped: not a cost we write, not a web link.
    expect(readItemShare("workshop", { ...shared, cost: "180 euros", event_url: "javascript:alert(1)" }))
      .toMatchObject({ cost: null, event_url: null });
    expect(readItemShare("workshop", { ...shared, cost: "JPY 12000" })?.cost).toBe("JPY 12000");
    // A tie or plan has neither.
    expect(readItemShare("plan", { v: 1, title: "P", cost: "USD 1.00", event_url: "https://x.example" }))
      .toMatchObject({ cost: null, event_url: null });
  });
});

describe("readItemShare", () => {
  it("reads what buildItemShare makes", () => {
    const snapshot = buildItemShare("tie", itemSource("tie", TIE, EXTRAS), ALL("tie"));
    const read = readItemShare("tie", JSON.parse(JSON.stringify(snapshot)));
    const { v: _v, ...fields } = snapshot;
    expect(read).toMatchObject({ ...fields, description: null, start_date: null });
    const plan = { id: "p", title: "TK", plan_type: "harness", tie_type: "floor", est_difficulty: 3, description: "Box", notes: "n", tags: ["a"] };
    expect(readItemShare("plan", buildItemShare("plan", itemSource("plan", plan, EXTRAS), ALL("plan"))))
      .toMatchObject({ title: "TK", plan_type: "harness", tie_type: "floor", est_difficulty: 3, description: "Box", tags: ["a"] });
  });

  it("T20: isn't fooled by what another account could send", () => {
    for (const bad of [null, "tie", [], { v: 2, tie_date: "2026-01-01", tie_type: "floor" }, { v: 1, tie_type: "floor" },
      { v: 1, tie_date: "2026-02-30", tie_type: "floor" }, { v: 1, tie_date: "2026-01-01", tie_type: "bogus" }]) {
      expect(readItemShare("tie", bad)).toBeNull();
    }
    expect(readItemShare("plan", { v: 1, title: " " })).toBeNull();
    expect(readItemShare("workshop", { v: 1, title: "W" })).toBeNull();
    expect(readItemShare(/** @type {any} */ ("profile"), { v: 1, title: "W" })).toBeNull();

    const read = readItemShare("tie", {
      v: 1, tie_date: "2026-01-01", tie_type: "floor", title: "x".repeat(LIMITS.title + 1), success_rating: 9, duration_minutes: -1,
      album_url: "javascript:alert(1)", notes: 5, description: "ties have none", extra: "dropped",
      location: { name: "", city: "Seattle" },
      people: [{ name: "Ok", role: "top", sender: "yes" }, { name: "No role", role: "rigger" }, { name: "", role: "top" }, "Sam"],
      plans: ["TK", "tk", 3, ""], tags: ["a", "A", "x".repeat(41)],
      visuals: [{ kind: "drawing", data: { v: 1 } }, { kind: "photo", data: {} }, { kind: "pose", data: [] },
        { kind: "pose", data: { v: 1 }, caption: 7 }],
    });
    expect(read).toMatchObject({
      title: null, success_rating: null, duration_minutes: null, album_url: null, notes: null, description: null, location: null,
      people: [{ name: "Ok", role: "top" }], plans: ["TK"], tags: ["a"], visuals: [{ kind: "pose", data: { v: 1 }, caption: null }],
    });
    expect(read).not.toHaveProperty("extra");
    expect(read?.people[0]).not.toHaveProperty("sender");
  });

  it("T20: keeps lists to what an item can hold, and a workshop's end only after its start", () => {
    const many = Array.from({ length: 50 }, (_, i) => ({ name: `P${i}`, role: "top" }));
    const drawings = Array.from({ length: 25 }, () => ({ kind: "drawing", data: { v: 1, strokes: [] }, caption: null }));
    const read = readItemShare("workshop", {
      v: 1, title: "W", start_date: "2026-01-02", end_date: "2026-01-01", people: many, visuals: drawings,
    });
    expect([read?.people.length, read?.visuals.length, read?.end_date]).toEqual([LIMITS.people, 20, null]);
    expect(read?.people[0].kind).toBe("participant");
  });

  it("T20: drops a drawing or pose bigger than one could be saved, before it can hang the page", () => {
    const line = (/** @type {number} */ n) => ({ c: "black", w: 1, p: Array(n).fill(1) });
    const rope = (/** @type {number} */ n) => ({ c: "red", w: 1, p: Array(n).fill(["chest", 0, 0, 0]) });
    const visuals = [
      { kind: "drawing", data: { v: 1, strokes: [line(4000)] }, caption: "fits" },
      { kind: "drawing", data: { v: 1, strokes: Array(2001).fill(line(2)) } },
      { kind: "drawing", data: { v: 1, strokes: [line(4002)] } },
      // 26 lines of 4,000 numbers: each fits, all together don't (100,000).
      { kind: "drawing", data: { v: 1, strokes: Array(26).fill(line(4000)) } },
      { kind: "drawing", data: { v: 1, strokes: [{ c: "black", w: 1 }] } },
      { kind: "pose", data: { v: 1, ropes: [rope(200)] }, caption: "fits" },
      { kind: "pose", data: { v: 1 }, caption: "no ropes" },
      { kind: "pose", data: { v: 1, ropes: Array(101).fill(rope(2)) } },
      { kind: "pose", data: { v: 1, ropes: [rope(201)] } },
      // 16 ropes of 200 points: 3,200, over 3,000.
      { kind: "pose", data: { v: 1, ropes: Array(16).fill(rope(200)) } },
      { kind: "pose", data: { v: 1, ropes: "lots" } },
    ];
    const read = readItemShare("tie", { v: 1, tie_date: "2026-01-01", tie_type: "floor", visuals });
    expect(read?.visuals.map((v) => [v.kind, v.caption])).toEqual([["drawing", "fits"], ["pose", "fits"], ["pose", "no ropes"]]);
  });

  it("reads audit as a role on a workshop only", () => {
    const people = [{ name: "Sam", role: "audit", kind: "participant" }, { name: "Alex", role: "audit", kind: "educator" }];
    expect(readItemShare("workshop", { v: 1, title: "W", start_date: "2026-01-02", people })?.people)
      .toEqual([{ name: "Sam", role: "audit", kind: "participant" }, { name: "Alex", role: "audit", kind: "educator" }]);
    expect(readItemShare("tie", { v: 1, tie_date: "2026-01-01", tie_type: "floor", people })?.people).toEqual([]);
  });
});

describe("SHARE_LEGEND", () => {
  it("names what's always shared over the tickboxes, and none of the tickboxes' own fields", () => {
    expect(SHARE_LEGEND).toEqual({
      tie: "Share date and type and…", plan: "Share title and…", workshop: "Share title and dates and…",
    });
    for (const kind of /** @type {const} */ (["tie", "plan", "workshop"])) {
      const words = SHARE_LEGEND[kind].toLowerCase().split(/[^a-z]+/);
      for (const field of FIELDS[kind]) expect(words).not.toContain(field.label.toLowerCase());
    }
  });
});

describe("photos and videos", () => {
  const F1 = "0b6e1f2c-3d4a-4b5c-8d6e-7f8091a2b3c4";
  const F2 = "1b6e1f2c-3d4a-4b5c-8d6e-7f8091a2b3c4";
  /** @type {import("../../public/js/share-item.js").SharedVisual[]} */
  const MIXED = [
    { kind: "photo", file: F1, mime: "image/jpeg", caption: "Front", mediaId: "m1", bytes: 3 * 1024 * 1024 },
    { kind: "drawing", data: { v: 1, strokes: [] }, caption: null },
    { kind: "video", file: F2, mime: "video/mp4", caption: null, mediaId: "m2", bytes: 1024 * 1024 },
  ];
  const source = () => itemSource("plan", { id: "p", title: "TK" }, { ...EXTRAS, visuals: MIXED });

  it("P6: are their own tickbox, apart from drawings and poses", () => {
    expect(FIELDS.tie.map((f) => f.key)).toContain("media");
    expect([hasField(source(), "media"), hasField(source(), "visuals")]).toEqual([true, true]);
    const drawingsOnly = itemSource("plan", { id: "p", title: "TK" }, { ...EXTRAS, visuals: [MIXED[1]] });
    expect([hasField(drawingsOnly, "media"), hasField(drawingsOnly, "visuals")]).toEqual([false, true]);
  });

  it("P6: go in the visuals' one order, each group only when ticked, never with their ids or sizes in my journal", () => {
    expect(buildItemShare("plan", source(), ["visuals", "media"]).visuals).toEqual([
      { kind: "photo", file: F1, mime: "image/jpeg", caption: "Front" },
      { kind: "drawing", data: { v: 1, strokes: [] }, caption: null },
      { kind: "video", file: F2, mime: "video/mp4", caption: null },
    ]);
    expect(buildItemShare("plan", source(), ["visuals"]).visuals).toEqual([MIXED[1]]);
    expect((/** @type {any[]} */ (buildItemShare("plan", source(), ["media"]).visuals)).map((v) => v.file)).toEqual([F1, F2]);
    expect(buildItemShare("plan", source(), ["title"]).visuals).toBeUndefined();
  });

  it("are listed to upload: the ones in the snapshot, with which of mine each is", () => {
    const s = source();
    expect(shareFiles(s, buildItemShare("plan", s, ["media"]))).toEqual([
      { file: F1, mediaId: "m1", kind: "photo" }, { file: F2, mediaId: "m2", kind: "video" },
    ]);
    expect(shareFiles(s, buildItemShare("plan", s, ["visuals"]))).toEqual([]);
  });

  it("are counted in words", () => {
    expect(visualCounts(MIXED, ["photo", "video", "drawing", "pose"])).toBe("1 photo, 1 video, 1 drawing");
    expect(visualCounts([...MIXED, MIXED[0]], ["photo"])).toBe("2 photos");
  });

  it("are read strictly: a file id made here, a type they're stored as, each once, up to an item's worth", () => {
    const read = (/** @type {unknown[]} */ visuals) => readItemShare("plan", { v: 1, title: "TK", visuals })?.visuals;
    expect(read([{ kind: "photo", file: F1, mime: "image/webp", caption: " Hi ", mediaId: "x" }]))
      .toEqual([{ kind: "photo", file: F1, mime: "image/webp", caption: "Hi" }]);
    for (const bad of [
      { kind: "photo", file: "../x", mime: "image/jpeg" },
      { kind: "photo", file: F1, mime: "image/png" },
      { kind: "video", file: F1, mime: "image/jpeg" },
      { kind: "photo", file: F1.toUpperCase(), mime: "image/jpeg" },
    ]) expect(read([bad]), JSON.stringify(bad)).toEqual([]);
    expect(read([{ kind: "photo", file: F1, mime: "image/jpeg" }, { kind: "video", file: F1, mime: "video/mp4" }])).toHaveLength(1);
    expect(read([{ kind: "photo", file: F1, mime: "image/jpeg", caption: "x".repeat(1001) }])?.[0].caption).toBeNull();
    const id = (/** @type {number} */ i) => `${String(i).padStart(8, "0")}-3d4a-4b5c-8d6e-7f8091a2b3c4`;
    const videos = Array.from({ length: 7 }, (_, i) => ({ kind: "video", file: id(i), mime: "video/mp4" }));
    expect(read(videos)).toHaveLength(5);
    const photos = Array.from({ length: 35 }, (_, i) => ({ kind: "photo", file: id(i), mime: "image/jpeg" }));
    expect(read(photos)).toHaveLength(30);
  });
});
