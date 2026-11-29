// How names show, by the two Settings: a person's scene name after their
// name, before it or in its place ("Scene names appear"), and a location's
// name or nickname on cards ("Cards display"). settings.js sets them once
// the journal is unlocked; the views that draw tie and workshop cards give
// it their people and locations first (rememberNames), so a card can show
// one by its id. No store or page here, so it's easy to test.

import { readAliases, sceneName, shownName } from "./aliases.js";
import { participantLabel } from "./ties-view.js";

/** @typedef {import("./aliases.js").SceneMode} SceneMode */

/** @type {SceneMode} */
let sceneMode = "last";
/** @type {"name" | "nickname"} */
let locationMode = "name";
/** Each person's aliases, by id. @type {Map<string, import("./aliases.js").Alias[]>} */
const people = new Map();
/** Each location's nickname, by id. @type {Map<string, string>} */
const nicknames = new Map();

/**
 * Takes the settings (null for the defaults).
 * @param {{ scene_names?: string | null, location_cards?: string | null }} settings
 */
export function setNameSettings({ scene_names: scene, location_cards: cards }) {
  sceneMode = scene === "first" || scene === "only" ? scene : "last";
  locationMode = cards === "nickname" ? "nickname" : "name";
}

/** @returns {SceneMode} */
export function currentSceneMode() {
  return sceneMode;
}

/** @returns {"name" | "nickname"} */
export function currentLocationMode() {
  return locationMode;
}

/**
 * Keeps each person's aliases and each location's nickname for cards.
 * @param {{ id: string, aliases?: string | null }[]} peopleRows opened, as listItems gives them
 * @param {{ id: string, aliases?: string | null }[]} locationRows
 */
export function rememberNames(peopleRows, locationRows) {
  people.clear();
  nicknames.clear();
  for (const p of peopleRows) people.set(p.id, readAliases(p.aliases));
  for (const l of locationRows) {
    const nickname = sceneName(readAliases(l.aliases));
    if (nickname) nicknames.set(l.id, nickname);
  }
}

/**
 * A person's name on a card, by the setting (shownName's card form).
 * @param {string | null | undefined} id
 * @param {string} name as saved on the tie or workshop
 */
export function cardPersonName(id, name) {
  return shownName(name, (id && people.get(id)) || [], sceneMode, "card");
}

/**
 * A location's name on a card: its nickname, if the setting says so and it
 * has one.
 * @param {string | null | undefined} id
 * @param {string} name
 */
export function cardLocationName(id, name) {
  return (locationMode === "nickname" && id && nicknames.get(id)) || name;
}

/**
 * A tie's or workshop's person as its card shows them (participantLabel,
 * with the name by the setting).
 * @param {{ person_id?: string | null, person_name: string | null, role: string }} participant
 * @returns {{ name: import("./ties-view.js").Label, role: string }}
 */
export function cardParticipant(participant) {
  const label = participantLabel(participant);
  if (label.name.deleted) return label;
  return { ...label, name: { text: cardPersonName(participant.person_id, label.name.text), deleted: false } };
}
