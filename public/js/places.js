// Where a person is based or a location is: a city, a state (or province)
// and a two-letter country code (ISO 3166-1 alpha-2, countries.js). Pure,
// so it's easy to test.
//
// A person's "Based in" used to be one line ("Seattle, WA"); splitBasedIn
// turns it into the three, as the page does when it next saves them
// (personPlace) and after unlocking (place-upgrade.js).

import { COUNTRIES } from "./countries.js";

/** @typedef {{ city: string | null, state_province: string | null, country: string | null }} Place */

/** @param {string} text */
const key = (text) => text.normalize("NFD").replace(/[̀-ͯ]/g, "").toLowerCase().replace(/[.\s]+/g, " ").trim();

/** Every code and name, as matched: lower case, no accents or dots. */
const BY_NAME = new Map(COUNTRIES.flatMap(([alpha2, ...names]) => [alpha2, ...names].map((n) => [key(n), alpha2])));
/** The two-letter codes. */
const CODES = new Set(COUNTRIES.map(([alpha2]) => alpha2));

/**
 * The two-letter code for a country typed as one, as its three-letter code
 * or by a name it goes by ("us", "USA", "United States"), or null if it
 * isn't one.
 * @param {unknown} text
 * @returns {string | null}
 */
export function countryCode(text) {
  if (typeof text !== "string" || !text.trim()) return null;
  return BY_NAME.get(key(text)) ?? null;
}

/** @param {string} code @returns {boolean} whether it's a two-letter code (as is: "US") */
export function isCountryCode(code) {
  return CODES.has(code);
}

/**
 * The old "Based in" as a place: split at the commas. The first part is
 * the city; with two, the second is the state; with three or more, the
 * last is the country (its code, or none if it isn't one) and the one
 * before it the state.
 * @param {unknown} text
 * @returns {Place}
 */
export function splitBasedIn(text) {
  const parts = typeof text === "string" ? text.split(",").map((p) => p.trim()).filter(Boolean) : [];
  if (!parts.length) return { city: null, state_province: null, country: null };
  if (parts.length === 1) return { city: parts[0], state_province: null, country: null };
  if (parts.length === 2) return { city: parts[0], state_province: parts[1], country: null };
  return { city: parts[0], state_province: parts[parts.length - 2], country: countryCode(parts[parts.length - 1]) };
}

/** @param {unknown} value @returns {string | null} */
function text(value) {
  return typeof value === "string" && value.trim() ? value.trim() : null;
}

/**
 * A person's place from what's saved or sent: City, State and Country, or
 * for one saved before them, the old "Based in" split. A country that
 * isn't a code is turned into one where it can be, otherwise dropped (an
 * old one) or refused (`strict`: typed in the form).
 * @param {Record<string, unknown>} fields
 * @param {{ strict?: boolean }} [options]
 * @returns {Place}
 */
export function personPlace(fields, { strict = false } = {}) {
  const has = ["city", "state_province", "country"].some((f) => text(fields[f]) !== null);
  if (!has) return splitBasedIn(fields.based_in);
  return { city: text(fields.city), state_province: text(fields.state_province), country: countryField(fields.country, strict) };
}

/**
 * A country as kept: its two-letter code, or null for none.
 * @param {unknown} value
 * @param {boolean} strict throw (for the form) rather than drop one that isn't a country
 * @returns {string | null}
 */
export function countryField(value, strict) {
  const typed = text(value);
  if (typed === null) return null;
  const code = countryCode(typed);
  if (code === null && strict) throw new CountryError(typed);
  return code;
}

/** A country typed in a form that isn't one. */
export class CountryError extends Error {
  /** @param {string} typed */
  constructor(typed) {
    super(`"${typed}" isn't a country code. Use two letters, like US or CA.`);
    this.name = "CountryError";
  }
}

/**
 * Where someone or something is, for a card: "Seattle, WA, US", leaving out
 * what's missing; empty for none. A person saved before City, State and
 * Country shows their old "Based in" as it was.
 * @param {{ city?: string | null, state_province?: string | null, country?: string | null, based_in?: string | null }} place
 * @returns {string}
 */
export function placeLabel(place) {
  const parts = [place.city, place.state_province, place.country].map(text).filter(Boolean);
  if (parts.length) return parts.join(", ");
  return text(place.based_in) ?? "";
}
