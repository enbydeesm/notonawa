import { describe, it, expect } from "vitest";
import { buildProfile, readProfile, suggestedName, LIMITS } from "../../public/js/profile-share.js";

const ME = {
  name: "Me", pronouns: "they/them", default_role: "top", city: "Seattle", state_province: "WA", country: "US", is_educator: 1,
  about: "Rigger, mostly floor", notes: "private!",
};
const PLACE = { city: "Seattle", state_province: "WA", country: "US" };
/** @type {import("../../public/js/aliases.js").Alias[]} */
const MY_ALIASES = [{ platform: "scene", alias: "knotjude" }, { platform: "instagram", alias: "@jude" }];
const ALL = { name: "Jude", pronouns: true, default_role: true, aliases: [0, 1], based_in: true, is_educator: true, about: true };

describe("buildProfile", () => {
  it("shares the name typed in and what was ticked, never the private notes", () => {
    const profile = buildProfile(ME, MY_ALIASES, ALL);
    expect(profile).toEqual({
      v: 1, name: "Jude", pronouns: "they/them", default_role: "top", aliases: MY_ALIASES, ...PLACE,
      is_educator: true, about: "Rigger, mostly floor",
    });
    expect(JSON.stringify(profile)).not.toContain("private");
  });

  it("P14: leaves out what wasn't ticked, and empty fields", () => {
    expect(buildProfile(ME, MY_ALIASES, { ...ALL, pronouns: false, default_role: false, aliases: [1], about: false, is_educator: false }))
      .toEqual({ v: 1, name: "Jude", aliases: [MY_ALIASES[1]], ...PLACE });
    expect(buildProfile({ ...ME, pronouns: " ", default_role: null, is_educator: 0 }, [], ALL)).toEqual({
      v: 1, name: "Jude", ...PLACE, about: "Rigger, mostly floor",
    });
  });

  it("shares where I'm based as City, State and Country, leaving out what's empty", () => {
    expect(buildProfile({ ...ME, state_province: null, country: null }, [], { ...ALL, aliases: [] })).toMatchObject({ city: "Seattle" });
    expect(buildProfile({ ...ME, state_province: null, country: null }, [], { ...ALL, aliases: [] })).not.toHaveProperty("country");
    expect(buildProfile(ME, [], { ...ALL, aliases: [], based_in: false })).not.toHaveProperty("city");
  });

  it("needs a name", () => {
    expect(() => buildProfile(ME, [], { ...ALL, name: "  " })).toThrow("name to share");
  });
});

describe("readProfile", () => {
  it("reads what buildProfile makes", () => {
    const profile = buildProfile(ME, MY_ALIASES, ALL);
    expect(readProfile(JSON.parse(JSON.stringify(profile)))).toEqual(profile);
  });

  it("T20: isn't fooled by what another account could send", () => {
    for (const bad of [null, "Jude", [], { v: 2, name: "Jude" }, { v: 1 }, { v: 1, name: "" }, { v: 1, name: 5 },
      { v: 1, name: "x".repeat(LIMITS.name + 1) }]) {
      expect(readProfile(bad), JSON.stringify(bad)).toBeNull();
    }
    expect(readProfile({
      v: 1, name: " Jude ", pronouns: 7, default_role: "boss", city: "x".repeat(LIMITS.place + 1), country: "USA", is_educator: "yes", about: { html: "<b>" },
      notes: "not wanted", is_self: true, aliases: [{ platform: "scene", alias: "ok" }, { platform: "evil", alias: "other" }, "junk",
        { platform: "scene", alias: "x".repeat(LIMITS.alias + 1) }],
    })).toEqual({ v: 1, name: "Jude", aliases: [{ platform: "scene", alias: "ok" }, { platform: "other", alias: "other" }] });
  });

  it("takes at most 30 social and scene names", () => {
    const aliases = Array.from({ length: 40 }, (_, i) => ({ platform: "scene", alias: `n${i}` }));
    expect(readProfile({ v: 1, name: "Jude", aliases })?.aliases).toHaveLength(LIMITS.aliases);
  });
});

describe("suggestedName", () => {
  it("suggests my profile's name, unless it's still Me", () => {
    expect(suggestedName("Jude")).toBe("Jude");
    expect(suggestedName(" me ")).toBe("");
    expect(suggestedName("Me")).toBe("");
    expect(suggestedName("Meg")).toBe("Meg");
  });
});
