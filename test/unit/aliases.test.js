import { describe, it, expect } from "vitest";
import {
  PLATFORMS, LOCATION_PLATFORMS, tidyAliases, readAliases, aliasesText, sceneFirst, akaItems, personMatch, aliasLink,
  sceneName, withSceneName, shownName,
} from "../../public/js/aliases.js";
import { ALIAS_PLATFORMS } from "../../public/js/records/schema.js";

/** @typedef {import("../../public/js/aliases.js").Alias} Alias */

/** @type {Alias[]} */
const kitty = [
  { platform: "fetlife", alias: "rawkitty" },
  { platform: "scene", alias: "therawkitty" },
  { platform: "instagram", alias: "@rawk" },
];

describe("aliases", () => {
  it("offers the platforms in the form's order, without the scene name (it has its own field)", () => {
    expect(PLATFORMS.map((p) => p.label)).toEqual(["FetLife", "Instagram", "X/Twitter", "Bluesky", "Discord", "Website", "Other"]);
  });

  it("offers Locations its website and the directories first", () => {
    expect(LOCATION_PLATFORMS.map((p) => p.label)).toEqual([
      "Website", "Shibari Study", "Shibari Atlas", "FetLife", "Instagram", "X/Twitter", "Bluesky", "Discord", "Other",
    ]);
  });

  it("asks for a link where one's wanted, a name or handle elsewhere, either for Other", () => {
    const wantsLink = LOCATION_PLATFORMS.filter((p) => p.placeholder === "Website link").map((p) => p.value);
    expect(wantsLink).toEqual(["website", "shibari_study", "shibari_atlas"]);
    expect(LOCATION_PLATFORMS.find((p) => p.value === "other")?.placeholder).toBe("Name, handle or link");
    expect(LOCATION_PLATFORMS.filter((p) => ![...wantsLink, "other"].includes(p.value)).every((p) => p.placeholder === "Name or handle")).toBe(true);
  });

  it("knows every platform the record schema accepts, and no others", () => {
    expect(["scene", ...LOCATION_PLATFORMS.map((p) => p.value)].sort()).toEqual([...ALIAS_PLATFORMS].sort());
  });

  it("reads Discord, Website and the directories back as themselves, not as other", () => {
    const saved = [{ platform: "discord", alias: "jude" }, { platform: "website", alias: "example.com" },
      { platform: "shibari_study", alias: "https://shibaristudy.com/x" }, { platform: "shibari_atlas", alias: "atlas.example/y" }];
    expect(tidyAliases(saved)).toEqual(saved);
  });

  it("links a profile from its handle, without an @; Bluesky gets its own domain when there's none", () => {
    const link = (platform, alias) => aliasLink({ platform, alias });
    expect(link("fetlife", "@rawkitty")).toBe("https://fetlife.com/rawkitty");
    expect(link("instagram", " jude.ties ")).toBe("https://www.instagram.com/jude.ties/");
    expect(link("x", "@jude")).toBe("https://x.com/jude");
    expect(link("bluesky", "jude")).toBe("https://bsky.app/profile/jude.bsky.social");
    expect(link("bluesky", "@jude.example.com")).toBe("https://bsky.app/profile/jude.example.com");
    // A profile's own link, pasted in, is used as it is.
    expect(link("x", "https://x.com/jude")).toBe("https://x.com/jude");
  });

  it("links a website or directory page as typed, adding https:// to a bare address", () => {
    expect(aliasLink({ platform: "website", alias: "https://example.com/rope" })).toBe("https://example.com/rope");
    expect(aliasLink({ platform: "website", alias: "example.com/rope" })).toBe("https://example.com/rope");
    expect(aliasLink({ platform: "shibari_study", alias: "shibaristudy.com/teachers/jude" })).toBe("https://shibaristudy.com/teachers/jude");
    expect(aliasLink({ platform: "shibari_atlas", alias: "http://atlas.example" })).toBe("http://atlas.example");
  });

  it("links Other when what's typed is a link, and not otherwise", () => {
    expect(aliasLink({ platform: "other", alias: "linktr.ee/knotsam" })).toBe("https://linktr.ee/knotsam");
    expect(aliasLink({ platform: "other", alias: "https://example.com" })).toBe("https://example.com");
    expect(aliasLink({ platform: "other", alias: "Sammy" })).toBeNull();
    expect(aliasLink({ platform: "other", alias: "sam.k" })).toBeNull();
  });

  it("T20, T46: gives no link for a scene name, Discord or Other's plain text, nor for what can't be one", () => {
    for (const platform of /** @type {const} */ (["scene", "discord", "other"])) expect(aliasLink({ platform, alias: "jude" })).toBeNull();
    expect(aliasLink({ platform: "website", alias: "not a link" })).toBeNull();
    expect(aliasLink({ platform: "website", alias: "javascript:alert(1)" })).toBeNull();
    expect(aliasLink({ platform: "instagram", alias: "two words" })).toBeNull();
    expect(aliasLink({ platform: "x", alias: "" })).toBeNull();
  });

  it("tidies a list: trims names, drops empty ones and anything that isn't one, reads an unknown platform as other", () => {
    expect(tidyAliases([
      { platform: "scene", alias: "  the  kitty " }, { platform: "x", alias: "  " }, null, "kitty",
      { platform: "myspace", alias: "k" }, { platform: "bluesky" },
    ])).toEqual([{ platform: "scene", alias: "the kitty" }, { platform: "other", alias: "k" }]);
    expect(tidyAliases("not a list")).toEqual([]);
  });

  it("saves JSON text, or null for none, and reads it back; damaged text reads as none", () => {
    const text = aliasesText(kitty);
    expect(readAliases(text)).toEqual(kitty);
    expect(aliasesText([{ platform: "scene", alias: " " }])).toBeNull();
    expect(readAliases(null)).toEqual([]);
    expect(readAliases("{oops")).toEqual([]);
    expect(readAliases('{"platform":"scene"}')).toEqual([]);
  });

  it("puts scene names first, the rest as entered", () => {
    expect(sceneFirst(kitty).map((a) => a.alias)).toEqual(["therawkitty", "rawkitty", "@rawk"]);
  });

  it("lists a card's other names, scene names first, logo platforms by their handle alone, no websites or Other", () => {
    const names = (/** @type {Alias[]} */ list, /** @type {any} */ mode = "last") => akaItems(list, mode).map((i) => [i.platform, i.text, i.logo]);
    expect(names(kitty)).toEqual([["scene", "therawkitty", false], ["fetlife", "rawkitty", true], ["instagram", "@rawk", true]]);
    /** @type {Alias[]} */
    const others = [{ platform: "other", alias: "Kit" }, { platform: "x", alias: "@k" }, { platform: "website", alias: "kit.example" }];
    expect(names(others)).toEqual([["x", "@k", true]]);
    expect(akaItems([])).toEqual([]);
  });

  it("leaves the scene name off when it's the card's name (first or only)", () => {
    const texts = (/** @type {any} */ mode) => akaItems(kitty, mode).map((i) => i.text);
    expect(texts("last")).toEqual(["therawkitty", "rawkitty", "@rawk"]);
    expect(texts("first")).toEqual(["rawkitty", "@rawk"]);
    // The name, when given, comes first instead.
    expect(akaItems(kitty, "first", "Kat").map((i) => i.text)).toEqual(["Kat", "rawkitty", "@rawk"]);
    expect(akaItems(kitty, "last", "Kat").map((i) => i.text)).toEqual(["therawkitty", "rawkitty", "@rawk"]);
    expect(akaItems(kitty, "only", "Kat").map((i) => i.text)).toEqual(["rawkitty", "@rawk"]);
    // Without a scene name the name is the title in every mode.
    expect(akaItems([{ platform: "x", alias: "@k" }], "first", "Kat").map((i) => i.text)).toEqual(["@k"]);
    expect(texts("only")).toEqual(["rawkitty", "@rawk"]);
    // Another scene name (saved before the form kept just one) still shows.
    /** @type {Alias[]} */
    const two = [{ platform: "scene", alias: "A" }, { platform: "scene", alias: "B" }];
    expect(akaItems(two, "first").map((i) => i.text)).toEqual(["B"]);
  });

  describe("personMatch", () => {
    it("a name match with no aliases: just the name", () => {
      expect(personMatch("J", [], "j")).toEqual({ matches: true, label: "J" });
      expect(personMatch("J", [{ platform: "fetlife", alias: "zed" }], "j")).toEqual({ matches: true, label: "J" });
    });

    it("a name match with a scene name: the name and the (first) scene name", () => {
      /** @type {Alias[]} */
      const two = [...kitty, { platform: "scene", alias: "kit" }];
      expect(personMatch("Jude", two, "JU")).toEqual({ matches: true, label: "Jude (therawkitty)" });
      expect(personMatch("Jude", two, "")).toEqual({ matches: true, label: "Jude (therawkitty)" });
    });

    it("an alias match, ignoring capitals: the name and that alias, even if the name matches too", () => {
      expect(personMatch("J", kitty, "@RA")).toEqual({ matches: true, label: "J (@rawk)" });
      expect(personMatch("Rawley", kitty, "raw")).toEqual({ matches: true, label: "Rawley (therawkitty)" });
      expect(personMatch("Jude", kitty, " rawk ")).toEqual({ matches: true, label: "Jude (therawkitty)" });
      expect(personMatch("Jude", kitty, "kitty")).toEqual({ matches: true, label: "Jude (therawkitty)" });
    });

    it("no match", () => {
      expect(personMatch("Jude", kitty, "zz").matches).toBe(false);
    });
  });

  it("keeps one scene name, first; another scene name becomes Other", () => {
    expect(sceneName(kitty)).toBe("therawkitty");
    expect(sceneName([])).toBeNull();
    expect(withSceneName(" kat ", [{ platform: "scene", alias: "old" }, { platform: "x", alias: "k" }])).toEqual([
      { platform: "scene", alias: "kat" }, { platform: "other", alias: "old" }, { platform: "x", alias: "k" }]);
    expect(withSceneName("", [{ platform: "x", alias: "k" }])).toEqual([{ platform: "x", alias: "k" }]);
  });

  it("shows the scene name after the name, before it, or in its place, in lists and on cards", () => {
    expect([shownName("Kat", kitty, "last", "list"), shownName("Kat", kitty, "last", "card")]).toEqual(["Kat (therawkitty)", "Kat"]);
    expect([shownName("Kat", kitty, "first", "list"), shownName("Kat", kitty, "first", "card")]).toEqual(["therawkitty (Kat)", "therawkitty"]);
    expect([shownName("Kat", kitty, "only", "list"), shownName("Kat", kitty, "only", "card")]).toEqual(["therawkitty", "therawkitty"]);
    // Without a scene name, the name.
    for (const mode of /** @type {const} */ (["first", "last", "only"])) expect(shownName("Sam", [], mode, "card")).toBe("Sam");
  });

  it("finds someone by any name or handle, labelled by the setting; only shows just the scene name", () => {
    expect(personMatch("Kat", kitty, "@rawk", "first")).toEqual({ matches: true, label: "therawkitty (@rawk)" });
    expect(personMatch("Kat", kitty, "@rawk", "last")).toEqual({ matches: true, label: "Kat (@rawk)" });
    expect(personMatch("Kat", kitty, "kat", "first")).toEqual({ matches: true, label: "therawkitty (Kat)" });
    expect(personMatch("Kat", kitty, "@rawk", "only")).toEqual({ matches: true, label: "therawkitty" });
    expect(personMatch("Kat", kitty, "kat", "only")).toEqual({ matches: true, label: "therawkitty" });
    expect(personMatch("Kat", kitty, "theraw", "last")).toEqual({ matches: true, label: "Kat (therawkitty)" });
    expect(personMatch("Kat", kitty, "zz", "only").matches).toBe(false);
  });
});
