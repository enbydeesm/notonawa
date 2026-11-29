// After each unlock: saves anyone still with only the old "Based in" as
// City, State and Country (split at the commas), and any location whose
// country isn't a two-letter code as its code (or none, if it isn't a
// country). The same saves as the forms make (store/index.js), so it's the
// same for both formats. Usually there's nothing to do; once done for a
// journal, nothing is left to find on any device.

import { listItems, saveItem } from "./store/index.js";
import { countryField, isCountryCode, splitBasedIn } from "./places.js";

/** @param {Record<string, any>} row */
function oldPlace(row) {
  return !!row.based_in && !row.city && !row.state_province && !row.country;
}

/** @param {Record<string, any>} row */
function oldCountry(row) {
  return !!row.country && !isCountryCode(row.country);
}

/** Saves what needs it. Resolves to how many were saved. */
export async function upgradePlaces() {
  let saved = 0;
  /** @type {Record<string, any>[]} */
  const people = await listItems("people", "all");
  for (const person of people.filter(oldPlace)) {
    await saveItem("people", person.id, { ...person, ...splitBasedIn(person.based_in), based_in: null });
    saved++;
  }
  /** @type {Record<string, any>[]} */
  const locations = await listItems("locations", "all");
  for (const location of locations.filter(oldCountry)) {
    await saveItem("locations", location.id, { ...location, country: countryField(location.country, false) });
    saved++;
  }
  return saved;
}
