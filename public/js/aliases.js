// A person's or location's scene name (a location's nickname), social
// handles and links (the Scene Name or Nickname field and "Aliases & Links"
// on the People and Locations forms). Stored as one encrypted field
// (people.aliases, locations.aliases): a JSON list of { platform, alias },
// opened on the device, the scene name as the first "scene" one. Pure, so
// it's easy to test (how names show: name-display.js keeps the setting).

import { isWebLink } from "./links.js";

/**
 * @typedef {"scene" | "fetlife" | "instagram" | "x" | "bluesky" | "discord" | "website"
 *   | "shibari_study" | "shibari_atlas" | "other"} Platform
 * @typedef {{ platform: Platform, alias: string }} Alias
 * @typedef {{ value: Platform, label: string, placeholder: string }} PlatformInfo
 */

const HANDLE = "Name or handle";
const LINK = "Website link";

/** @param {Platform} value @param {string} label @param {string} placeholder */
const info = (value, label, placeholder) => ({ value, label, placeholder });
const SCENE = info("scene", "Scene name", HANDLE);
const FETLIFE = info("fetlife", "FetLife", HANDLE);
const INSTAGRAM = info("instagram", "Instagram", HANDLE);
const X = info("x", "X/Twitter", HANDLE);
const BLUESKY = info("bluesky", "Bluesky", HANDLE);
const DISCORD = info("discord", "Discord", HANDLE);
const WEBSITE = info("website", "Website", LINK);
const SHIBARI_STUDY = info("shibari_study", "Shibari Study", LINK);
const SHIBARI_ATLAS = info("shibari_atlas", "Shibari Atlas", LINK);
// Anything: a link gets Open link too (aliasLink).
const OTHER = info("other", "Other", "Name, handle or link");

/**
 * The People form's Aliases & Links platforms, in its order (the scene
 * name has its own field); placeholder: what its box says while it's empty.
 * @type {PlatformInfo[]}
 */
export const PLATFORMS = [FETLIFE, INSTAGRAM, X, BLUESKY, DISCORD, WEBSITE, OTHER];

/**
 * The Locations form's: its website and the shibari directories' pages
 * first, then the rest.
 * @type {PlatformInfo[]}
 */
export const LOCATION_PLATFORMS = [WEBSITE, SHIBARI_STUDY, SHIBARI_ATLAS, FETLIFE, INSTAGRAM, X, BLUESKY, DISCORD, OTHER];

/** Every platform, for reading what's saved. */
const ALL = [SCENE, ...LOCATION_PLATFORMS];
const KNOWN = new Set(ALL.map((p) => p.value));

/** Each platform's profile page, from a handle ("@" taken off), or a link as typed. */
const PROFILE = /** @type {Partial<Record<Platform, (handle: string) => string | null>>} */ ({
  fetlife: (h) => (/^[\w.-]+$/.test(h) ? `https://fetlife.com/${h}` : null),
  instagram: (h) => (/^[\w.]+$/.test(h) ? `https://www.instagram.com/${h}/` : null),
  x: (h) => (/^\w+$/.test(h) ? `https://x.com/${h}` : null),
  // A handle without a domain is on Bluesky's own: "jude" is jude.bsky.social.
  bluesky: (h) => (/^[\w.-]+$/.test(h) ? `https://bsky.app/profile/${h.includes(".") ? h : `${h}.bsky.social`}` : null),
});
const LINKED = new Set(/** @type {Platform[]} */ (["website", "shibari_study", "shibari_atlas"]));

/**
 * A web link from what was typed: as it is, or https:// added to a bare
 * address (example.com/page); null if it isn't one.
 * @param {string} text
 */
function linkFrom(text) {
  if (isWebLink(text)) return text;
  const bare = /^[\w-]+(\.[\w-]+)*\.[a-z]{2,}(\/\S*)?$/i.test(text) ? `https://${text}` : null;
  return bare && isWebLink(bare) ? bare : null;
}

/**
 * Where an alias's Open link goes, or null for none: a FetLife, Instagram,
 * X or Bluesky profile from its handle (or the profile link itself, if
 * that's what was typed); a website or directory page as typed (https://
 * added to a bare address like example.com); Other, if what's typed is a
 * link. Scene names and Discord have none.
 * @param {Alias} alias
 * @returns {string | null}
 */
export function aliasLink({ platform, alias }) {
  const text = alias.trim();
  if (LINKED.has(platform)) return linkFrom(text);
  if (platform === "other") return linkFrom(text);
  const profile = PROFILE[platform];
  if (!profile) return null;
  if (isWebLink(text)) return text;
  return profile(text.replace(/^@+/, ""));
}

/**
 * The aliases in a list, tidied: each has a known platform (else "other")
 * and some text. Anything else is dropped.
 * @param {unknown} list
 * @returns {Alias[]}
 */
export function tidyAliases(list) {
  if (!Array.isArray(list)) return [];
  /** @type {Alias[]} */
  const out = [];
  for (const entry of list) {
    if (!entry || typeof entry !== "object") continue;
    const alias = typeof entry.alias === "string" ? entry.alias.trim().replace(/\s+/g, " ") : "";
    if (!alias) continue;
    const platform = KNOWN.has(entry.platform) ? entry.platform : "other";
    out.push({ platform: /** @type {Platform} */ (platform), alias });
  }
  return out;
}

/**
 * The aliases in an opened people.aliases field. Text that isn't a list of
 * them (damaged, or typed in by hand) reads as none.
 * @param {unknown} text
 * @returns {Alias[]}
 */
export function readAliases(text) {
  if (typeof text !== "string" || text === "") return [];
  try {
    return tidyAliases(JSON.parse(text));
  } catch {
    return [];
  }
}

/**
 * What's saved (before it's sealed): JSON text, or null when there are none.
 * @param {unknown} list
 * @returns {string | null}
 */
export function aliasesText(list) {
  const aliases = tidyAliases(list);
  return aliases.length ? JSON.stringify(aliases) : null;
}

/**
 * Scene names first, then the rest in the order they were entered.
 * @param {Alias[]} aliases
 * @returns {Alias[]}
 */
export function sceneFirst(aliases) {
  return [...aliases.filter((a) => a.platform === "scene"), ...aliases.filter((a) => a.platform !== "scene")];
}

// The platforms with a logo (platform-icons.js), shown on cards instead of their name.
const LOGOS = new Set(/** @type {Platform[]} */ (["fetlife", "instagram", "x", "bluesky", "discord"]));

/**
 * The People card's other names, each with its platform, scene names first:
 * the scene name and the handles of platforms with a logo (the card draws
 * the logo). Websites, directories and Other aren't on cards, only in the
 * dialog. Whichever of the name and scene name isn't the card's title
 * comes first (shownName): the scene name with "last", the name with
 * "first"; with "only" the name isn't on the card at all.
 * @param {Alias[]} aliases
 * @param {SceneMode} [mode]
 * @param {string} [name] the person's name, shown first with "first"
 * @returns {{ platform: Platform | "name", text: string, logo: boolean }[]}
 */
export function akaItems(aliases, mode = "last", name = "") {
  const scene = sceneName(aliases);
  let dropped = mode === "last";
  /** @type {{ platform: Platform | "name", text: string, logo: boolean }[]} */
  const first = mode === "first" && scene && name ? [{ platform: "name", text: name, logo: false }] : [];
  return [...first, ...sceneFirst(aliases).flatMap(({ platform, alias }) => {
    if (!dropped && platform === "scene" && alias === scene) {
      dropped = true;
      return [];
    }
    const logo = LOGOS.has(platform);
    return logo || platform === "scene" ? [{ platform, text: alias, logo }] : [];
  })];
}

/**
 * The scene name (a location's nickname): the first "scene" alias, or null.
 * @param {Alias[]} aliases
 * @returns {string | null}
 */
export function sceneName(aliases) {
  return aliases.find((a) => a.platform === "scene")?.alias ?? null;
}

/**
 * The aliases with `scene` as the scene name, first, and any other scene
 * names kept as Other (the form shows only one).
 * @param {string} scene what's in the Scene Name (or Nickname) field
 * @param {Alias[]} rest what's in the Aliases & Links rows
 * @returns {Alias[]}
 */
export function withSceneName(scene, rest) {
  const others = rest.map((a) => (a.platform === "scene" ? { ...a, platform: /** @type {Platform} */ ("other") } : a));
  return tidyAliases(scene.trim() ? [{ platform: "scene", alias: scene }, ...others] : others);
}

/**
 * How scene names show (Settings): after the name ("last", the default),
 * before it ("first"), or in its place ("only").
 * @typedef {"first" | "last" | "only"} SceneMode
 */

/**
 * A person's name as shown, by `mode`: in lists and search results
 * ("list"), or on cards ("card"). Without a scene name, just the name.
 * - last: "Name (Scene)" in lists, "Name" on cards;
 * - first: "Scene (Name)" in lists, "Scene" on cards;
 * - only: "Scene" in both.
 * @param {string} name
 * @param {Alias[]} aliases
 * @param {SceneMode} mode
 * @param {"list" | "card"} where
 * @returns {string}
 */
export function shownName(name, aliases, mode, where) {
  const scene = sceneName(aliases);
  if (!scene) return name;
  if (mode === "only") return scene;
  if (mode === "first") return where === "card" ? scene : `${scene} (${name})`;
  return where === "card" ? name : `${name} (${scene})`;
}

/**
 * Whether a person matches what's typed in a search (their name or any
 * alias, ignoring capitals), and how to show them, by `mode` (shownName's
 * list form):
 * - an alias other than the scene name matches (even if a name does too):
 *   the name (or, with "first", the scene name) and "(that alias)";
 *   "only" shows just the scene name;
 * - otherwise (a name matches, or nothing's typed): as shownName lists it.
 * @param {string} name
 * @param {Alias[]} aliases
 * @param {string} query
 * @param {SceneMode} [mode]
 * @returns {{ matches: boolean, label: string }}
 */
export function personMatch(name, aliases, query, mode = "last") {
  const listed = shownName(name, aliases, mode, "list");
  const wanted = query.trim().toLocaleLowerCase();
  if (!wanted) return { matches: true, label: listed };
  const scene = sceneName(aliases);
  // Scene names first, as before: a scene name that matches shows as listed.
  const hit = sceneFirst(aliases).find((a) => a.alias.toLocaleLowerCase().includes(wanted));
  if (hit?.platform === "scene") return { matches: true, label: listed };
  if (hit) {
    if (mode === "only" && scene) return { matches: true, label: scene };
    return { matches: true, label: `${mode === "last" || !scene ? name : scene} (${hit.alias})` };
  }
  const nameHit = name.toLocaleLowerCase().includes(wanted) || !!scene?.toLocaleLowerCase().includes(wanted);
  return { matches: nameHit, label: listed };
}
