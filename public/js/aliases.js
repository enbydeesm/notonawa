// A person's or location's scene names, social handles and links ("Social &
// Scene Names" on the People and Locations forms). Stored as one encrypted
// field (people.aliases, locations.aliases): a JSON list of
// { platform, alias }, opened on the device. Pure, so it's easy to test.

import { isWebLink } from "./links.js";

/**
 * @typedef {"scene" | "fetlife" | "instagram" | "x" | "bluesky" | "discord" | "website"
 *   | "shibari_study" | "shibari_atlas" | "other"} Platform
 * @typedef {{ platform: Platform, alias: string }} Alias
 * @typedef {{ value: Platform, label: string, short: string | null, placeholder: string }} PlatformInfo
 */

const HANDLE = "Name or handle";
const LINK = "Website link";

/**
 * The People form's platforms, in its order. short: how the "aka" line
 * names it (a scene name, or "other", is just the name); placeholder: what
 * its box says while it's empty.
 * @type {PlatformInfo[]}
 */
export const PLATFORMS = [
  { value: "scene", label: "Scene name", short: null, placeholder: HANDLE },
  { value: "fetlife", label: "FetLife", short: "fetlife", placeholder: HANDLE },
  { value: "instagram", label: "Instagram", short: "instagram", placeholder: HANDLE },
  { value: "x", label: "X/Twitter", short: "x", placeholder: HANDLE },
  { value: "bluesky", label: "Bluesky", short: "bluesky", placeholder: HANDLE },
  { value: "discord", label: "Discord", short: "discord", placeholder: HANDLE },
  { value: "website", label: "Website", short: "website", placeholder: LINK },
  { value: "other", label: "Other", short: null, placeholder: HANDLE },
];

/**
 * The Locations form's: the same, with the shibari directories' pages
 * before Other.
 * @type {PlatformInfo[]}
 */
export const LOCATION_PLATFORMS = [
  ...PLATFORMS.filter((p) => p.value !== "other"),
  { value: "shibari_study", label: "Shibari Study", short: "shibari study", placeholder: LINK },
  { value: "shibari_atlas", label: "Shibari Atlas", short: "shibari atlas", placeholder: LINK },
  ...PLATFORMS.filter((p) => p.value === "other"),
];

/** Every platform, for reading what's saved. */
const ALL = LOCATION_PLATFORMS;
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
 * Where an alias's Open link goes, or null for none: a FetLife, Instagram,
 * X or Bluesky profile from its handle (or the profile link itself, if
 * that's what was typed); a website or directory page as typed (https://
 * added to a bare address like example.com). Scene names, Discord and
 * Other have none.
 * @param {Alias} alias
 * @returns {string | null}
 */
export function aliasLink({ platform, alias }) {
  const text = alias.trim();
  if (LINKED.has(platform)) {
    if (isWebLink(text)) return text;
    const bare = /^[\w-]+(\.[\w-]+)+(\/\S*)?$/.test(text) ? `https://${text}` : null;
    return bare && isWebLink(bare) ? bare : null;
  }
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

/**
 * The People card's "aka" line, e.g. "aka therawkitty · fetlife: rawkitty",
 * or null when there are none.
 * @param {Alias[]} aliases
 * @returns {string | null}
 */
export function akaText(aliases) {
  if (!aliases.length) return null;
  const named = sceneFirst(aliases).map(({ platform, alias }) => {
    const short = ALL.find((p) => p.value === platform)?.short;
    return short ? `${short}: ${alias}` : alias;
  });
  return `aka ${named.join(" · ")}`;
}

/**
 * Whether a person matches what's typed in a search (their name or any
 * alias, ignoring capitals), and how to show them:
 * - an alias matches: "Name (that alias)";
 * - otherwise (the name matches, or nothing's typed): "Name (first scene
 *   name)", or just the name if they have no scene name.
 * @param {string} name
 * @param {Alias[]} aliases
 * @param {string} query
 * @returns {{ matches: boolean, label: string }}
 */
export function personMatch(name, aliases, query) {
  const wanted = query.trim().toLocaleLowerCase();
  if (wanted) {
    const hit = sceneFirst(aliases).find((a) => a.alias.toLocaleLowerCase().includes(wanted));
    if (hit) return { matches: true, label: `${name} (${hit.alias})` };
    if (!name.toLocaleLowerCase().includes(wanted)) return { matches: false, label: name };
  }
  const scene = aliases.find((a) => a.platform === "scene");
  return { matches: true, label: scene ? `${name} (${scene.alias})` : name };
}
