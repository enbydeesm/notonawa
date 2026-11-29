// A tie drawn as a card, as the Ties list shows it, and opening one in the
// tie form. Shared by the Ties view and the Analytics view's list of the
// ties behind a chart.

import { cardParticipant, cardLocationName } from "./name-display.js";
import { iconLink } from "./open-link.js";
import { h, $, opensOnTap } from "./dom.js";
import { selfLast } from "./people-order.js";
import { openTieForm } from "./tie-form.js";
import { cardDate, attachedText } from "./format.js";
import { ratingHanks } from "./rope-rating.js";
import { placeLine, peopleThatFit } from "./ties-view.js";
import { roleName } from "./roles.js";
import { getTie } from "./store/index.js";
import { isWebLink } from "./links.js";

/** @param {import("./ties-view.js").Label} label */
function renderLabel(label) {
  if (label.rating !== undefined) return ratingHanks(label.rating, label.text);
  return label.deleted ? h("span", { className: "deleted" }, label.text) : label.text;
}

/**
 * A tie as a card (tap it to edit; its title is the button): title and date; type and location, and the
 * rating; who took part, on one line; its tags; how many visuals and plans
 * it has, then its album link. Call fitPeople() on its container once it's on the page.
 * @param {Record<string, any>} tie as POST /api/ties/search returns it, opened
 * @param {(id: string) => void} onEdit runs when the card is tapped
 */
export function tieCard(tie, onEdit) {
  // The location by the setting (its nickname, if chosen); people too (name-display.js).
  const place = placeLine({ ...tie, location_name: tie.location_name && cardLocationName(tie.location_id, tie.location_name) });
  // As entered, with "this is me" last.
  const people = selfLast(tie.participants).map((/** @type {any} */ p, /** @type {number} */ i) => {
    const { name, role } = cardParticipant(p);
    return h("span", { className: "tie-person" }, i > 0 ? ", " : "", renderLabel(name), ` (${roleName(role)})`);
  });

  return opensOnTap(h("article", { className: "tie-card" },
    h("button", { type: "button", className: "tie-title", onclick: () => onEdit(tie.id) }, tie.title || "Untitled tie"),
    h("span", { className: "tie-date" }, cardDate(tie.tie_date)),
    h("div", { className: "tie-place" }, placeParts(place)),
    tie.success_rating != null
      ? h("div", { className: "tie-rating" }, ratingHanks(tie.success_rating, `Rating ${tie.success_rating}/5`))
      : null,
    people.length
      ? h("div", { className: "tie-with" }, h("span", { className: "tie-with-label" }, "With: "), people, h("span", { className: "tie-more", hidden: true }))
      : null,
    tie.tags.length
      ? h("div", { className: "tag-row tie-tags" }, tie.tags.map((/** @type {string} */ name) => h("span", { className: "tag outline" }, name)))
      : null,
    visualsRow(attachedText({
      visuals: tie.visual_count, plans: tie.plans.filter((/** @type {any} */ p) => p.plan_id !== null).length,
    }), tie.album_url)
  ), () => onEdit(tie.id));
}

/**
 * The type and "at" the location: on one line when it fits; when it
 * doesn't, "at …" moves to the next line as a whole.
 * @param {import("./ties-view.js").Label[]} parts placeLine's
 */
function placeParts(parts) {
  const at = parts.findIndex((p) => p.text === "at" && !p.deleted);
  if (at < 0) return parts.flatMap((part, i) => (i === 0 ? [renderLabel(part)] : [" ", renderLabel(part)]));
  const before = parts.slice(0, at).flatMap((part, i) => (i === 0 ? [renderLabel(part)] : [" ", renderLabel(part)]));
  const after = h("span", { className: "tie-at" }, "at ", ...parts.slice(at + 1).map(renderLabel));
  return before.length ? [...before, " ", after] : [after];
}

/**
 * A card's bottom row: what's attached ("4 visuals, 2 plans") and then its
 * links (the album's, and a workshop's event link), on the left; anything
 * else (a taught workshop's attendees) on the right. Null when it has
 * none of them.
 * @param {string} text attachedText's
 * @param {unknown} url the album link, opened
 * @param {{ links?: (HTMLElement | null)[], end?: HTMLElement | null }} [more]
 */
export function visualsRow(text, url, { links = [], end = null } = {}) {
  const shown = [...links, albumLink(url, "tie-album")].filter((link) => link !== null);
  if (!text && !shown.length && !end) return null;
  return h("div", { className: "tie-visuals" },
    h("span", { className: "tie-visuals-start" }, text ? h("span", { className: "tie-photos" }, text) : null, ...shown),
    end ? h("span", { className: "tie-visuals-end" }, end) : null);
}

/**
 * "Album" and the open-link icon, in a new tab: only for a web link (it
 * was checked before it was sealed, and is checked again here).
 * @param {unknown} url opened
 * @param {string} className
 */
export function albumLink(url, className) {
  if (!isWebLink(url)) return null;
  return h("span", { className }, iconLink("Album", /** @type {string} */ (url)));
}

/**
 * Shows as many people as fit on each card's "With:" line, and "+2" for the
 * rest (its tooltip names them). Run after the cards are drawn and when the
 * container's width changes.
 * @param {HTMLElement} container
 */
export function fitPeople(container) {
  for (const line of container.querySelectorAll(".tie-with")) {
    const people = /** @type {HTMLElement[]} */ ([...line.querySelectorAll(".tie-person")]);
    const more = /** @type {HTMLElement} */ ($(".tie-more", line));
    const label = /** @type {HTMLElement} */ ($(".tie-with-label", line));
    for (const person of people) person.hidden = false;
    more.hidden = false;
    const moreWidth = (/** @type {number} */ n) => { more.textContent = ` +${n}`; return more.offsetWidth; };
    const shown = peopleThatFit(people.map((p) => p.offsetWidth), line.clientWidth - label.offsetWidth, moreWidth);
    people.forEach((person, i) => { person.hidden = i >= shown; });
    const hiddenPeople = people.slice(shown);
    more.hidden = hiddenPeople.length === 0;
    moreWidth(hiddenPeople.length);
    more.title = hiddenPeople.map((p) => (p.textContent ?? "").replace(/^, /, "")).join(", ");
    more.setAttribute("aria-label", `and ${hiddenPeople.length} more: ${more.title}`);
  }
}

/**
 * Opens one of my ties in the tie form to edit or delete it (its notes
 * opened on the device first). Resolves true if it was saved or deleted.
 * Throws if the tie can't be loaded.
 * @param {string} id
 * @returns {Promise<boolean>}
 */
export async function editTie(id) {
  return openTieForm(await getTie(id));
}
