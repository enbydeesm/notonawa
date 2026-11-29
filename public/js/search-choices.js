// What the tie form's search pickers (location, people, plans) list and
// offer to add. Pure (no DOM), so it's easy to test.

import { sortByName } from "./tie-search.js";
import { personMatch, readAliases } from "./aliases.js";

/** How many a picker shows before anything is typed (besides me). */
export const RECENT_COUNT = 5;

/**
 * name is what's searched and matched (a plan's title); label is what's
 * shown, if different (e.g. "Me (you)"). isSelf marks my own profile;
 * defaultRole is a person's usual role; isDefault marks the location new
 * ties start at, or a person they start with. aliases: a person's scene names and handles, or a
 * location's nickname and links, which are searched too. place: a
 * location, which shows just its name whatever matched.
 * @typedef {{
 *   id: string, name: string, label?: string, created_at: string,
 *   isSelf?: boolean, defaultRole?: string, isDefault?: boolean,
 *   aliases?: import("./aliases.js").Alias[], place?: boolean,
 * }} PickerItem
 */

/**
 * With nothing typed: the items most recently on a tie (recentIds, from the
 * API, newest first), topped up with the newest added, up to RECENT_COUNT.
 * With something typed: every item whose name (or a person's alias)
 * contains it, ignoring capitals, A–Z. Either way my own profile comes first when it's listed
 * (with nothing typed it always is, on top of the RECENT_COUNT others).
 * @param {PickerItem[]} items my active items
 * @param {string[]} recentIds
 * @param {string} query what's typed in the box
 * @returns {PickerItem[]}
 */
export function searchChoices(items, recentIds, query) {
  const me = items.find((item) => item.isSelf);
  const others = items.filter((item) => item !== me);
  const meFirst = (/** @type {PickerItem[]} */ list) => (me && list.includes(me) ? [me, ...list.filter((item) => item !== me)] : list);

  if (query.trim()) return meFirst(sortByName(items.filter((item) => personMatch(item.name, item.aliases ?? [], query).matches)));
  const rest = recentOrNewest(others, recentIds);
  return me ? [me, ...rest] : rest;
}

/**
 * @param {PickerItem[]} items
 * @param {string[]} recentIds
 */
function recentOrNewest(items, recentIds) {
  const byId = new Map(items.map((item) => [item.id, item]));
  const recent = recentIds.map((id) => byId.get(id)).filter((item) => item !== undefined);
  const newest = [...items].sort((a, b) => b.created_at.localeCompare(a.created_at));
  const chosen = new Set(recent);
  for (const item of newest) {
    if (chosen.size >= RECENT_COUNT) break;
    chosen.add(item);
  }
  return [...chosen].slice(0, RECENT_COUNT);
}

/**
 * How an item is shown in the list for what's typed: a person by the
 * setting, with the alias that matched (see personMatch), and mine with
 * "(you)"; a location just by its name.
 * @param {PickerItem} item
 * @param {string} query
 * @param {import("./aliases.js").SceneMode} [mode] how scene names show (name-display.js)
 */
export function choiceLabel(item, query, mode = "last") {
  if (item.place) return item.name;
  const { label } = personMatch(item.name, item.aliases ?? [], query, mode);
  return item.isSelf ? `${label} (you)` : label;
}

/**
 * What to offer for the typed text, below the list:
 * - { add: name }: it isn't one of mine, so offer to add it (tidied);
 * - { archived: name }: it's one I've archived, so point to restoring it
 *   instead of adding a second one;
 * - { elsewhere: name }: it's one of mine this list leaves out (a person
 *   who isn't an educator, in a workshop's educators), so point to
 *   changing that instead of adding a second one;
 * - null: nothing typed, or it's already in the list to pick.
 * Names match ignoring capitals and extra spaces.
 * @param {PickerItem[]} active
 * @param {PickerItem[]} archived
 * @param {string} query
 * @param {PickerItem[]} [elsewhere]
 * @returns {{ add: string } | { archived: string } | { elsewhere: string } | null}
 */
export function addOffer(active, archived, query, elsewhere = []) {
  const name = tidy(query);
  if (!name) return null;
  const key = name.toLocaleLowerCase();
  /** @param {PickerItem} item */
  const same = (item) => tidy(item.name).toLocaleLowerCase() === key;
  if (active.some(same)) return null;
  const match = archived.find(same);
  if (match) return { archived: match.name };
  const other = elsewhere.find(same);
  return other ? { elsewhere: other.name } : { add: name };
}

/** @param {string} text */
function tidy(text) {
  return text.trim().replace(/\s+/g, " ");
}

/**
 * A picker's items, shared by every row of that kind in the form (so one
 * added in one row is offered in the others). elsewhere: mine that this
 * picker leaves out on purpose (see addOffer).
 * @typedef {{ active: PickerItem[], archived: PickerItem[], recent: string[], elsewhere?: PickerItem[] }} PickerSource
 */

/**
 * Turns the API's rows (from ?archived=all) into a picker's items. Plans
 * are named by their title; my own profile is labelled "(you)". People's
 * rows are opened first, so their aliases can be read.
 * @param {Record<string, any>[]} rows
 * @param {string[]} recent ids from /api/ties/recent/:type
 * @returns {PickerSource}
 */
export function pickerSource(rows, recent) {
  /** @type {PickerSource} */
  const source = { active: [], archived: [], recent };
  for (const row of rows) {
    const name = row.name ?? row.title;
    /** @type {PickerItem} */
    const item = { id: row.id, name, created_at: row.created_at };
    if (row.is_self) Object.assign(item, { label: `${name} (you)`, isSelf: true });
    if (row.default_role) item.defaultRole = row.default_role;
    // A location new ties start at; a person they start with ("Me" until
    // unticked, anyone else once ticked: People's Default).
    if (row.is_self ? row.is_default !== 0 && row.is_default !== false : row.is_default) item.isDefault = true;
    const aliases = readAliases(row.aliases);
    if (aliases.length) item.aliases = aliases;
    // A location's row (it always has its Maps link's column).
    if ("maps_url" in row) item.place = true;
    (row.archived_at ? source.archived : source.active).push(item);
  }
  return source;
}
