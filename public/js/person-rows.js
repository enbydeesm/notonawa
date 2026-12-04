// A form's list of people, each a search box and a role: the tie form's
// People, and a workshop's Educators and People. Editing, a row for
// someone since deleted shows "(person deleted)" and can be removed but not
// changed (kept() lists the ones left, for keep_deleted).

import { h, $, removeX } from "./dom.js";
import { participantLabel } from "./ties-view.js";
import { roleName, roleOptions, workshopRoleOptions, roleAfterPick } from "./roles.js";
import { searchPicker } from "./search-picker.js";

/** @typedef {import("./search-choices.js").PickerSource} PickerSource */
/** @typedef {import("./search-choices.js").PickerItem} PickerItem */

// Every row's search box gets an id of its own, across all the lists.
let rowCount = 0;

/**
 * @param {{
 *   id: string,
 *   idPrefix: string,
 *   source: PickerSource,
 *   onError: (text: string) => void,
 *   startWithMe?: boolean,
 *   exclude?: () => Set<string>,
 *   picker?: Partial<Parameters<typeof searchPicker>[0]>,
 *   workshop?: boolean,
 * }} config
 *   id: the list's element id; idPrefix: the start of its search boxes'
 *   ids; source: the people offered; startWithMe: the first row added
 *   starts with me in it (a new tie); exclude: ids chosen elsewhere, not
 *   offered (a row's own person is always offered); picker: more of
 *   searchPicker's options (newFields, onAdd, elsewhereNote); workshop:
 *   the roles offered are a workshop's, with Audit.
 */
export function personRows({ id, idPrefix, source, onError, startWithMe = false, exclude, picker = {}, workshop = false }) {
  const options = workshop ? workshopRoleOptions() : roleOptions();
  const element = h("div", { id });
  let addedPerson = !startWithMe;
  /** Each row's picker's pick, for addDefaults. @type {WeakMap<Element, (item: any) => void>} */
  const picks = new WeakMap();
  /** Each "(person deleted)" row's link, as it came. @type {WeakMap<Element, any>} */
  const keptRows = new WeakMap();
  /** Each person row's choice, for a draft. @type {WeakMap<Element, () => any>} */
  const rowState = new WeakMap();

  /** @param {HTMLElement} row */
  const removeButton = (row) => removeX("Remove", () => row.remove());

  /**
   * Adds a row, empty or with one of the item's people in it.
   * @param {any} [existing] as the API lists them: { id, person_id, person_name, role }
   * @param {boolean} [focus] an empty one takes the focus (or its role does, with me in it)
   */
  function add(existing, focus = true) {
    if (existing && !existing.person_id) {
      const { name, role } = participantLabel(existing);
      const row = h("div", { className: "picker-row removable kept-deleted", "data-link-id": existing.id },
        h("span", {}, h("span", { className: "deleted" }, name.text), ` (${roleName(role)})`));
      row.append(removeButton(row));
      element.append(row);
      keptRows.set(row, existing);
      return;
    }
    const row = h("div", { className: "picker-row removable person-row" });
    const role = h("select", { className: "role", "aria-label": "Role" },
      h("option", { value: "" }, "Choose Role"),
      options.map((r) => h("option", { value: r.value }, r.label)));
    const person = searchPicker({
      ...picker,
      kind: "people", id: `${idPrefix}-${++rowCount}`, label: { text: "Person" },
      source, input: { className: "person" }, onError,
      exclude: exclude && (() => {
        const skip = exclude();
        skip.delete(hidden.value);
        return skip;
      }),
      // Picking someone with a usual role sets it, replacing any role
      // chosen before; picking someone without one keeps the role chosen.
      // It can still be changed.
      onPick: (item) => { role.value = roleAfterPick(role.value, item.defaultRole, options.map((r) => r.value)); },
    });
    const hidden = /** @type {HTMLInputElement} */ ($(".person", person.element));
    row.append(person.element, role, removeButton(row));
    element.append(row);
    picks.set(row, (/** @type {import("./search-choices.js").PickerItem} */ item) => person.pick(item));
    rowState.set(row, () => {
      const item = person.chosen();
      return { person_id: item?.id ?? null, person_name: item?.name ?? "", role: role.value, empty: !item };
    });

    if (existing) {
      // Without a role (one from a workshop that ties don't have, audit),
      // picking them as loaded fills in their usual role, as choosing them would.
      const known = existing.role ? null
        : [...source.active, ...source.archived].find((item) => item.id === existing.person_id);
      person.pick(known ?? { id: existing.person_id, name: existing.person_name, created_at: "" });
      if (existing.role) role.value = existing.role; // after pick, which sets their usual role
      return;
    }
    const me = source.active.find((item) => item.isSelf);
    if (!addedPerson && me) {
      person.pick(me);
      if (focus) role.focus();
    } else if (focus) {
      person.focus();
    }
    addedPerson = true;
  }

  /**
   * The people chosen, as the API takes them. Empty rows are skipped; a
   * half-filled one is an error (a default person without a usual role
   * too, so the save asks for one).
   * @returns {{ person_id: string, role: string }[]}
   */
  function collect() {
    const result = [];
    for (const row of element.querySelectorAll(".person-row")) {
      const personId = /** @type {HTMLInputElement} */ ($(".person", row)).value;
      const role = /** @type {HTMLSelectElement} */ ($(".role", row)).value;
      if (!personId && !role) continue;
      if (!personId || !role) throw new Error("Choose a person and a role for each row, or remove it.");
      result.push({ person_id: personId, role });
    }
    return result;
  }

  /** The ids of the people chosen so far. */
  function chosenIds() {
    return [...element.querySelectorAll(".person")].map((input) => /** @type {HTMLInputElement} */ (input).value).filter(Boolean);
  }

  /**
   * A new tie's or workshop's people: "Me" first, unless unticked as a
   * default, then the other default person (People's Default), each with
   * their usual role. Only while no one's chosen yet: into the empty rows
   * first (one added while they loaded), then new ones.
   */
  function addDefaults() {
    if (element.querySelector(".kept-deleted") || chosenIds().length) return;
    const me = source.active.find((item) => item.isSelf && item.isDefault);
    const other = source.active.find((item) => !item.isSelf && item.isDefault);
    addedPerson = true;
    const empty = /** @type {HTMLElement[]} */ ([...element.querySelectorAll(".person-row")]);
    for (const item of [me, other]) {
      if (!item) continue;
      let row = empty.shift();
      if (!row) {
        add(undefined, false);
        row = /** @type {HTMLElement} */ (element.lastElementChild);
      }
      picks.get(row)?.(item);
    }
  }

  /** The link ids of the "(person deleted)" rows still there. */
  function kept() {
    return [...element.querySelectorAll(".kept-deleted")].map((row) => /** @type {string} */ (/** @type {HTMLElement} */ (row).dataset.linkId));
  }

  /**
   * Every row as it is, in order, as add() takes them again: a form's
   * draft (form-drafts.js). An empty row is kept empty, with its role.
   * @returns {any[]}
   */
  function draft() {
    return [...element.children].map((row) => keptRows.get(row) ?? rowState.get(row)?.()).filter(Boolean);
  }

  /**
   * The rows of a draft, added again.
   * @param {any[]} rows as draft() gave them
   */
  function restore(rows) {
    addedPerson = true; // no "Me" in an empty row: it was left empty
    for (const row of rows) {
      if (row.empty) {
        add(undefined, false);
        const role = /** @type {HTMLSelectElement | null} */ (element.lastElementChild?.querySelector(".role") ?? null);
        if (role) role.value = row.role ?? "";
      } else {
        add(row, false);
      }
    }
  }

  return { element, add, addDefaults, collect, chosenIds, kept, draft, restore };
}
