// A card's line of other names (a person's on People, and a shared
// profile's): each handle after its platform's logo, or as akaItems words
// it, joined by " · ". Each name and its logo stay together, so a line
// that wraps breaks before a logo, not after it.

import { h } from "./dom.js";
import { akaItems, PLATFORMS } from "./aliases.js";
import { platformIcon } from "./platform-icons.js";

/**
 * @param {import("./aliases.js").Alias[]} aliases
 * @param {import("./aliases.js").SceneMode} [mode]
 * @param {string} [name] the person's name (first on the line with "first")
 * @returns {HTMLElement | null} null when there's nothing to show
 */
export function akaLine(aliases, mode = "last", name = "") {
  const items = akaItems(aliases, mode, name);
  if (!items.length) return null;
  const parts = items.flatMap((item, i) => {
    const icon = item.logo && item.platform !== "name" ? platformIcon(item.platform) : null;
    // The logo is a picture, so its platform's name is there for screen readers.
    const label = icon ? PLATFORMS.find((p) => p.value === item.platform)?.label : null;
    const part = h("span", { className: "aka-item" },
      icon, label ? h("span", { className: "visually-hidden" }, `${label}: `) : null, item.text);
    return i ? [" · ", part] : [part];
  });
  return h("div", { className: "item-meta aka-line" }, ...parts);
}
