// The Social & Scene Names rows on the People and Locations forms: a
// platform and a name or link per row, each with ✕. A row loaded from what's
// saved has an Open link button at the right end of its name box when its
// platform has a page
// (aliasLink: a profile, a website, a directory listing), opening it in a new
// tab; editing the row hides it until it's saved again. The rows have no
// name attributes, so the page's form reading skips them; collect reads them.

import { h, $, privateField, removeX } from "./dom.js";
import { aliasLink } from "./aliases.js";

const SVG = "http://www.w3.org/2000/svg";

/** A box with an arrow out of its top-right corner, for Open link. */
export function openLinkIcon() {
  const icon = document.createElementNS(SVG, "svg");
  for (const [attr, value] of Object.entries({ viewBox: "0 0 24 24", "aria-hidden": "true", class: "open-link-icon" })) icon.setAttribute(attr, value);
  const path = document.createElementNS(SVG, "path");
  path.setAttribute("d", "M10.5 4.5H7A2.5 2.5 0 0 0 4.5 7v10A2.5 2.5 0 0 0 7 19.5h10a2.5 2.5 0 0 0 2.5-2.5v-3.5M14 4.5h5.5V10M19.5 4.5 11 13");
  icon.append(path);
  return icon;
}

/**
 * @param {{
 *   container: HTMLElement, addButton: HTMLElement, signal: AbortSignal,
 *   platforms: import("./aliases.js").PlatformInfo[],
 * }} options container: where the rows go; addButton: the section's +;
 *   platforms: the dropdown's choices (aliases.js)
 * @returns {{ fill: (aliases: import("./aliases.js").Alias[]) => void, collect: () => { platform: string, alias: string }[] }}
 *   fill: the saved ones, replacing any rows; collect: what's in the rows
 *   (empty ones are dropped when saved, tidyAliases)
 */
export function aliasRows({ container, addButton, platforms, signal }) {
  let count = 0;

  /**
   * @param {import("./aliases.js").Alias} [alias]
   * @param {boolean} [saved] loaded from what's saved, so it can link
   */
  function add(alias, saved = false) {
    const n = ++count;
    const platform = /** @type {HTMLSelectElement} */ (h("select", { className: "alias-platform", "aria-label": `Platform ${n}` },
      platforms.map((p) => h("option", { value: p.value }, p.label))));
    const name = privateField(h("input", {
      type: "text", className: "alias-name", "aria-label": `Name, handle or link ${n}`, autocapitalize: "none",
    }));
    if (alias && platforms.some((p) => p.value === alias.platform)) platform.value = alias.platform;
    else if (alias) platform.value = "other";
    if (alias) name.value = alias.alias;
    const placeholder = () => { name.placeholder = platforms.find((p) => p.value === platform.value)?.placeholder ?? ""; };
    placeholder();

    const href = saved && alias ? aliasLink(alias) : null;
    const open = href
      ? h("a", {
        className: "icon-button alias-open", href, target: "_blank", rel: "noopener noreferrer",
        "aria-label": `Open ${platforms.find((p) => p.value === platform.value)?.label ?? ""} link`, title: "Open link",
      }, openLinkIcon())
      : null;
    // Changed since it was saved: the link would be to what was there.
    const field = h("div", { className: "alias-field" }, name, open);
    field.classList.toggle("has-link", Boolean(open));
    const changed = () => { if (open?.isConnected) { open.remove(); field.classList.remove("has-link"); } };
    platform.addEventListener("change", () => { placeholder(); changed(); });
    name.addEventListener("input", changed);

    const row = h("div", { className: "picker-row removable alias-row" }, platform, field,
      removeX("Remove", () => row.remove()));
    container.append(row);
    return platform;
  }

  addButton.addEventListener("click", () => add().focus(), { signal });

  return {
    fill(aliases) {
      container.replaceChildren();
      for (const alias of aliases) add(alias, true);
    },
    collect: () => [...container.querySelectorAll(".alias-row")].map((row) => ({
      platform: /** @type {HTMLSelectElement} */ ($(".alias-platform", /** @type {HTMLElement} */ (row))).value,
      alias: /** @type {HTMLInputElement} */ ($(".alias-name", /** @type {HTMLElement} */ (row))).value,
    })),
  };
}
