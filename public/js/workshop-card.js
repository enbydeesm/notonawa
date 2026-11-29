// A workshop drawn as a card in the Education view's lists, like a tie's
// card (the same classes, so fitPeople() fits its people lines too).

import { cardParticipant, cardLocationName } from "./name-display.js";
import { iconLink } from "./open-link.js";
import { costParts } from "./currency.js";
import { h, opensOnTap } from "./dom.js";
import { isWebLink } from "./links.js";
import { attachedText } from "./format.js";
import { roleName } from "./roles.js";
import { selfLast } from "./people-order.js";
import { visualsRow } from "./tie-card.js";
import { dateRangeLines } from "./workshops-view.js";

/**
 * The participants on one line ("With: …"), as many as fit: as entered,
 * with "this is me" last. (The educators stay as entered, me among them.)
 * @param {any[]} people
 */
function withLine(people) {
  if (!people.length) return null;
  const names = selfLast(people).map((p, i) => {
    const { name, role } = cardParticipant(p);
    return h("span", { className: "tie-person" }, i > 0 ? ", " : "",
      name.deleted ? h("span", { className: "deleted" }, name.text) : name.text, ` (${roleName(role)})`);
  });
  return h("div", { className: "tie-with" }, h("span", { className: "tie-with-label" }, "With: "), names,
    h("span", { className: "tie-more", hidden: true }));
}

/**
 * Who taught it: "Alex & Lily", or null for no one.
 * @param {Record<string, any>} workshop
 */
function teachersLine(workshop) {
  /** @type {(string | HTMLElement)[]} */
  const parts = [];
  workshop.educators.forEach((/** @type {any} */ p, /** @type {number} */ i) => {
    const { name } = cardParticipant(p);
    if (i > 0) parts.push(" & ");
    parts.push(name.deleted ? h("span", { className: "deleted" }, name.text) : name.text);
  });
  return parts.length ? parts : null;
}

/**
 * Where it was, on its own line: "at Studio" (its nickname, by the
 * setting), plain text; null for nowhere.
 * @param {Record<string, any>} workshop
 */
function placeLine(workshop) {
  if (workshop.location_name) return ["at ", cardLocationName(workshop.location_id, workshop.location_name)];
  if (workshop.location_deleted) return ["at ", h("span", { className: "deleted" }, "(location deleted)")];
  return null;
}

/**
 * What it cost, under its dates: the currency's symbol small and muted,
 * then the amount to the nearest whole ("$" 45 for USD 44.78); null for none.
 * @param {unknown} cost as saved, e.g. "USD 44.78"
 */
function costLine(cost) {
  const parts = costParts(cost);
  if (!parts) return null;
  return h("span", { className: "workshop-cost" }, h("span", { className: "workshop-cost-symbol" }, parts.symbol), parts.amount);
}

/**
 * A workshop as a card (tap it to edit; its title is the button): title,
 * and beside it its days, the year (or across years, the end date) and
 * what it cost; who taught it, and on its own line where; its participants
 * on a line; its tags; how many visuals, plans and ties it has and its
 * album, and at the right, if I taught it, how many came, and its event's
 * page.
 * @param {Record<string, any>} workshop as GET /api/workshops lists it, opened
 * @param {(id: string) => void} onEdit runs when the card is tapped
 * @param {{ taught?: boolean }} [options]
 */
export function workshopCard(workshop, onEdit, { taught = false } = {}) {
  const [days, second] = dateRangeLines(/** @type {any} */ (workshop));
  const event = isWebLink(workshop.event_url);
  const teachers = teachersLine(workshop);
  const place = placeLine(workshop);
  const counts = attachedText({
    visuals: workshop.visual_count,
    plans: workshop.linked.filter((/** @type {any} */ l) => l.kind === "plan").length,
    ties: workshop.linked.filter((/** @type {any} */ l) => l.kind === "tie").length,
  });
  const attendees = taught && workshop.attendee_count != null
    ? h("span", { className: "workshop-attendees" }, `Attendees: ${workshop.attendee_count}`)
    : null;

  return opensOnTap(h("article", { className: "tie-card workshop-card" },
    h("button", { type: "button", className: "tie-title", onclick: () => onEdit(workshop.id) }, workshop.title),
    // The date lines and the cost as one block in the corner, beside the
    // title, who taught it and where, whatever their heights.
    h("div", { className: "workshop-dates" },
      h("span", { className: "tie-date" }, days),
      h("span", { className: "tie-year" }, second),
      costLine(workshop.cost)),
    teachers ? h("div", { className: "tie-place workshop-teachers" }, teachers) : null,
    place ? h("div", { className: "tie-place workshop-place" }, place) : null,
    withLine(workshop.participants),
    workshop.tags.length
      ? h("div", { className: "tag-row tie-tags" }, workshop.tags.map((/** @type {string} */ name) => h("span", { className: "tag outline" }, name)))
      : null,
    // Event, with the icon, at the bottom right (after a taught one's attendees).
    visualsRow(counts, workshop.album_url, {
      end: attendees || event
        ? h("span", { className: "workshop-end" }, attendees, event ? iconLink("Event", /** @type {string} */ (workshop.event_url), "workshop-event") : null)
        : null,
    })
  ), () => onEdit(workshop.id));
}

