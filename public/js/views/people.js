// People view: "Add a Person" (the + opens the form in a dialog, as tapping
// a name does), a search over them, and the list. The dialog's heading row
// holds Delete and Archive (or Restore), or on my own profile Share; the
// cards have no buttons.

import { h, $, showMessage, infoTip } from "../dom.js";
import { iconButton } from "../dialog-icons.js";
import { confirmDeleteOrArchive, choose } from "../dialog.js";
import { setupResourcePage } from "../resource-page.js";
import { roleName, roleOptions } from "../roles.js";
import { capitalise } from "../format.js";
import { PLATFORMS, readAliases, aliasesText, shownName } from "../aliases.js";
import { akaLine } from "../aka-line.js";
import { placeLabel, splitBasedIn, countryField } from "../places.js";
import { currentSceneMode } from "../name-display.js";
import { openLinkedDialog } from "../linked-dialog.js";
import { drawnIcon } from "../nav-art.js";
import { aliasRows } from "../alias-rows.js";
import { CAP_PATHS } from "../nav.js";
import { aboutField } from "../person-about.js";
import { openShareProfile } from "../share-profile-dialog.js";
import { linkIcon, removeConnection, CONNECTIONS_CHANGED } from "../connections.js";
import { reviewProfileUpdate } from "../profile-update.js";
import {
  pendingProfile, peopleWithUpdates, contactStatus, peopleWithChangedKeys, canShareBack, shareProfileWith, listItems,
} from "../store/index.js";
import { showSafetyNumber } from "../contact-verify.js";
import { chooseShareBack } from "../share-back-dialog.js";
import { errorMessage } from "../api.js";

const SVG = "http://www.w3.org/2000/svg";

/**
 * @param {string} tag
 * @param {Record<string, string | number>} attrs
 * @param {...Node} children
 */
function svg(tag, attrs, ...children) {
  const el = document.createElementNS(SVG, tag);
  for (const [name, value] of Object.entries(attrs)) el.setAttribute(name, String(value));
  el.append(...children);
  return el;
}

/** A graduation cap, outlined in the accent: an educator. */
function educatorIcon() {
  const title = document.createElementNS(SVG, "title");
  title.textContent = "Educator";
  return svg("svg", {
    viewBox: "0 0 24 24", class: "educator-icon", role: "img", "aria-label": "Educator",
    fill: "none", "stroke-width": 1.8, "stroke-linecap": "round", "stroke-linejoin": "round",
  },
  title,
  ...CAP_PATHS.map((d) => svg("path", { d })));
}

/**
 * @param {HTMLElement} _root
 * @param {{ signal: AbortSignal }} options
 */
export function mount(_root, { signal }) {
  // Filled in when they're added to a tie (still changeable there).
  $("#person-default_role").append(...roleOptions().map((r) => h("option", { value: r.value }, r.label)));

  // On my own, a ? by Name: it's what sharing my profile suggests. Its
  // words go under the Name and Scene Name row.
  const nameTip = infoTip("person-name-info", "About your name",
    "This name will be the default name used when sharing your profile. You can always edit it in the share dialog.");
  $("#person-name-label").append(nameTip.button);
  $("#person-name-label").closest(".name-pair")?.after(nameTip.text);
  $("#person-educator-icon").replaceWith(drawnIcon("education"));

  // The scene name, and the aliases and links (alias-rows.js).
  const aliasList = aliasRows({
    container: $("#person-aliases"), addButton: $("#person-add-alias"), platforms: PLATFORMS,
    scene: /** @type {HTMLInputElement} */ ($("#person-scene")), signal,
  });

  // Default: added to new ties and workshops. "Me" (ticked until unticked)
  // and one other person; ticking another asks first, and saving moves it.
  /** @type {any} */
  let editing = null;
  const isDefault = /** @type {HTMLInputElement} */ ($("#person-is_default"));
  isDefault.addEventListener("change", async () => {
    if (!isDefault.checked || editing?.is_self) return;
    let current;
    try {
      /** @type {Record<string, any>[]} */
      const active = await listItems("people", false);
      current = active.find((p) => !p.is_self && p.is_default === 1 && p.id !== editing?.id);
    } catch {
      return; // saving still keeps just one
    }
    if (!current) return;
    const choice = await choose({
      title: `Replace ${current.name} as your default person?`,
      message: "New ties and workshops will start with this person instead.",
      choices: [{ label: "Replace", value: "replace" }],
    });
    if (choice !== "replace") isDefault.checked = false;
  }, { signal });

  // Someone linked to their account, while their dialog is open: Linked
  // opens the Linked dialog (shared or not, Safety Number, Unlink).
  /** @type {any} */
  let linked = null;
  $("#person-linked-icon").replaceWith(linkIcon(null));
  $("#person-linked").addEventListener("click", async () => {
    if (!linked) return;
    const person = linked;
    const choice = await openLinkedDialog(person.name, contactStatus(person.id));
    if (choice === "safety") {
      /** @type {HTMLDialogElement} */ ($("#person-dialog")).close();
      if (await showSafetyNumber(person)) page.reload();
    } else if (choice === "unlink") {
      const message = $(".message", $("#form"));
      try {
        if (!(await removeConnection(person.connection_id, person.name))) return;
        /** @type {HTMLDialogElement} */ ($("#person-dialog")).close();
      } catch (err) {
        showMessage(message, "Couldn't remove the link: " + errorMessage(err), true);
      }
    }
  }, { signal });
  /**
   * Shares my profile with a connected person, choosing what, over their dialog.
   * @param {any} person
   */
  async function shareWith(person) {
    const me = (await listItems("people", "false")).find((p) => p.is_self);
    if (!me) return;
    await chooseShareBack(me, { name: person.name, accepting: false }, (share) => shareProfileWith(person.id, share));
  }

  // Their account sent its profile again: reviewed over the list, not the form.
  $("#person-update-badge").addEventListener("click", async () => {
    if (!linked) return;
    const person = linked;
    /** @type {HTMLDialogElement} */ ($("#person-dialog")).close();
    if (await reviewProfileUpdate(person)) page.reload();
  }, { signal });

  /** About me on my own profile; on others', what they shared, read-only (person-about.js). */
  function showAbout(/** @type {any} */ person) {
    const about = aboutField(person);
    $("#person-about-field").hidden = !about;
    if (!about) return;
    $("#person-about-label").textContent = about.label;
    $("#person-about-hint").textContent = about.hint;
    /** @type {HTMLTextAreaElement} */ ($("#person-about")).readOnly = about.readOnly;
  }

  // Who has an update waiting or a changed key, read once each time the list is drawn.
  /** @type {WeakMap<object, { updates: Set<string>, changed: Set<string> }>} */
  const marksFor = new WeakMap();

  const page = setupResourcePage({
    resource: "people",
    signal,
    form: $("#form"),
    list: $("#list"),
    archivedToggle: $("#show-archived"),
    dialog: $("#person-dialog"),
    actionsInDialog: true,
    // My own profile stays at the top, whatever the order.
    searchable: { noun: "people", pinned: (person) => !!person.is_self, slot: $("#people-search") },

    // "This is me" is a badge on my own profile only: it can't be changed
    // (who is me is set at sign-up). Nor can that profile be archived or
    // deleted: the API refuses, so its buttons aren't shown.
    onEdit: (person) => {
      editing = person;
      $("#person-self-badge").hidden = !person?.is_self;

      nameTip.button.hidden = !person?.is_self;
      nameTip.text.hidden = true;
      nameTip.button.setAttribute("aria-expanded", "false");
      showAbout(person);
      linked = person?.connection_id ? person : null;
      $("#person-linked").hidden = !linked;
      $("#person-update-badge").hidden = !(linked && pendingProfile(linked.id));
      const status = linked ? contactStatus(linked.id) : null;
      $("#person-key-changed").hidden = !status?.keyChanged;
      aliasList.fill(readAliases(person?.aliases));
    },
    // Once the form has their fields: Default ("Me" is one until unticked;
    // anyone else only once ticked), and for someone saved before City,
    // State and Country, the old "Based in", split.
    afterFill: (person) => {
      isDefault.checked = person.is_self ? person.is_default !== 0 && person.is_default !== false : person.is_default === 1 || person.is_default === true;
      if (!person.city && !person.state_province && !person.country && person.based_in) {
        const place = splitBasedIn(person.based_in);
        for (const field of /** @type {const} */ (["city", "state_province", "country"])) {
          /** @type {HTMLInputElement} */ ($(`#person-${field}`)).value = place[field] ?? "";
        }
      }
    },
    canRemove: (person) => !person.is_self,
    // Kept with the dialog if the journal locks itself (form-drafts.js).
    keep: () => ({ aliases: aliasList.collect(), is_default: isDefault.checked }),
    putBack: (kept) => {
      aliasList.fill(Array.isArray(kept?.aliases) ? kept.aliases : []);
      isDefault.checked = !!kept?.is_default;
    },
    // Share my profile, on my own: an invite to add what's saved, not
    // what's being typed.
    extraActions: (person) => (person.is_self
      ? [iconButton("share", { id: "person-share", label: "Share my profile", onclick: () => openShareProfile(/** @type {any} */ (person)) })]
      // Someone connected (format 2): my profile goes through our connection, no link needed.
      : canShareBack() && contactStatus(person.id)
        ? [iconButton("share", { id: "person-share-with", label: "Share my profile with them", onclick: () => shareWith(person) })]
        : []),
    // The aliases sealed whole, as JSON text, the scene name first
    // (aliases.js); Default ticked or not (unticked "Me" stops being one);
    // the country as its two-letter code, or refused (places.js).
    prepare: (data) => ({
      ...data,
      aliases: aliasesText(aliasList.collect()),
      is_default: isDefault.checked ? 1 : 0,
      country: countryField(data.country, true),
    }),

    // The name (which opens the dialog), pronouns and usual role; then where
    // they're based and their other names. Notes are in the dialog only.
    renderItem: (person, _people, edit) => {
      if (!marksFor.has(_people)) marksFor.set(_people, { updates: peopleWithUpdates(), changed: peopleWithChangedKeys() });
      const { updates, changed } = /** @type {{ updates: Set<string>, changed: Set<string> }} */ (marksFor.get(_people));
      const aliases = readAliases(person.aliases);
      const mode = currentSceneMode();
      const place = placeLabel(/** @type {any} */ (person));
      // At the right: the educator's cap, then the link icon at the far right.
      const icons = [person.is_educator ? educatorIcon() : null, person.connection_id ? linkIcon() : null].filter(Boolean);
      return [
        h("div", { className: "item-title name-title" },
          h("button", { type: "button", className: "name-button", onclick: edit }, shownName(person.name, aliases, mode, "card")),
          person.is_self ? h("span", { className: "badge" }, "You") : null,
          person.pronouns ? h("span", { className: "item-meta" }, person.pronouns) : null,
          person.default_role ? h("span", { className: "tag outline role-tag" }, capitalise(roleName(person.default_role))) : null,
          updates.has(person.id) ? h("span", { className: "badge update-badge" }, "Updates available") : null,
          changed.has(person.id) ? h("span", { className: "badge key-badge" }, "Key changed") : null,
          icons.length ? h("span", { className: "card-icons" }, ...icons) : null),
        place ? h("div", { className: "item-meta" }, `based in ${place}`) : null,
        akaLine(aliases, mode, person.name),
      ];
    },

    confirmDelete: (person) =>
      confirmDeleteOrArchive({
        title: `Delete ${person.name}?`,
        message: `This can't be undone. Ties they were in will show "(person deleted)".` +
          (person.archived_at ? "" : " If you just won't tie with them again, archive them instead."),
        archived: !!person.archived_at,
      }),
  });

  $("#add-person").addEventListener("click", () => page.add(), { signal });
  // A connection put on someone, or removed (here, on the banner or in Shared by me).
  window.addEventListener(CONNECTIONS_CHANGED, () => page.reload(), { signal });
}
