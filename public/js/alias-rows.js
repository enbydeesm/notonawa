// The Aliases & Links rows on the People and Locations forms: a platform
// and a name, handle or link per row, ✕ on its box's corner. A row loaded
// from what's saved has an Open link button after its box when there's a
// page to open (aliasLink: a profile, a website, a directory listing, or
// Other's link), in a new tab; editing the row hides it until it's saved
// again. Rows without one keep the space, so the boxes line up.
//
// The scene name (a location's nickname) has its own field, on the Name
// row: it's saved as the first "scene" alias, and any other scene name
// shows here as Other (withSceneName). The rows have no name attributes, so
// the page's form reading skips them; collect reads them.
//
// Each platform has its logo before its name (platform-icons.js; a space
// the same width for one without), in browsers that draw a select's
// options as styled content (appearance: base-select, app.css); other
// browsers show the plain dropdown, names only.

import { h, $, privateField, removeX } from "./dom.js";
import { aliasLink, sceneName, withSceneName } from "./aliases.js";
import { openLinkIcon } from "./open-link.js";
import { platformIcon } from "./platform-icons.js";

// The chosen platform, logo and all, on the closed dropdown (base-select only).
const RICH = typeof CSS !== "undefined" && CSS.supports("appearance", "base-select");

/**
 * @param {{
 *   container: HTMLElement, addButton: HTMLElement, signal: AbortSignal,
 *   platforms: import("./aliases.js").PlatformInfo[], scene: HTMLInputElement,
 * }} options container: where the rows go; addButton: the section's +;
 *   platforms: the dropdown's choices (aliases.js); scene: the Scene Name
 *   (or Nickname) field
 * @returns {{ fill: (aliases: import("./aliases.js").Alias[]) => void, collect: () => import("./aliases.js").Alias[] }}
 *   fill: the saved ones, replacing any rows; collect: the scene name and
 *   what's in the rows (empty ones dropped)
 */
export function aliasRows({ container, addButton, platforms, scene, signal }) {
  let count = 0;

  /**
   * @param {import("./aliases.js").Alias} [alias]
   * @param {boolean} [saved] loaded from what's saved, so it can link
   */
  function add(alias, saved = false) {
    const n = ++count;
    const platform = /** @type {HTMLSelectElement} */ (h("select", { className: "alias-platform", "aria-label": `Platform ${n}` },
      RICH ? h("button", { type: "button" }, document.createElement("selectedcontent")) : null,
      platforms.map((p) => h("option", { value: p.value },
        platformIcon(p.value) ?? h("span", { className: "platform-icon", "aria-hidden": "true" }), p.label))));
    const name = privateField(h("input", {
      type: "text", className: "alias-name", "aria-label": `Name, handle or link ${n}`, autocapitalize: "none",
    }));
    if (alias && platforms.some((p) => p.value === alias.platform)) platform.value = alias.platform;
    else if (alias) platform.value = "other";
    if (alias) name.value = alias.alias;
    const label = () => platforms.find((p) => p.value === platform.value)?.label ?? "";
    const placeholder = () => { name.placeholder = platforms.find((p) => p.value === platform.value)?.placeholder ?? ""; };
    placeholder();

    const href = saved && alias ? aliasLink({ ...alias, platform: /** @type {any} */ (platform.value) }) : null;
    const space = h("span", { className: "alias-open-space", "aria-hidden": "true" });
    const open = href
      ? h("a", {
        className: "alias-open", href, target: "_blank", rel: "noopener noreferrer",
        "aria-label": `Open ${label()} link`, title: "Open link",
      }, openLinkIcon())
      : null;
    // Changed since it was saved: the link would be to what was there.
    const changed = () => { if (open?.isConnected) open.replaceWith(space); };
    platform.addEventListener("change", () => { placeholder(); changed(); });
    name.addEventListener("input", changed);

    const row = h("div", { className: "picker-row removable alias-row" }, platform,
      h("div", { className: "alias-field" }, name, removeX("Remove", () => row.remove())),
      open ?? space);
    container.append(row);
    return platform;
  }

  addButton.addEventListener("click", () => add().focus(), { signal });

  return {
    fill(aliases) {
      container.replaceChildren();
      const first = sceneName(aliases);
      scene.value = first ?? "";
      let skipped = false;
      for (const alias of aliases) {
        // The scene name is in its own field; any other one is a row (as Other).
        if (!skipped && alias.platform === "scene" && alias.alias === first) {
          skipped = true;
          continue;
        }
        add(alias, true);
      }
    },
    collect: () => withSceneName(scene.value, [...container.querySelectorAll(".alias-row")].map((row) => ({
      platform: /** @type {any} */ (/** @type {HTMLSelectElement} */ ($(".alias-platform", /** @type {HTMLElement} */ (row))).value),
      alias: /** @type {HTMLInputElement} */ ($(".alias-name", /** @type {HTMLElement} */ (row))).value,
    }))),
  };
}
