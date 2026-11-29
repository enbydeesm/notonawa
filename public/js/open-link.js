// Links that open in a new tab, each a word and the open-link icon (a box
// with an arrow out of its top-right corner) after it: "Album ↗", "Event ↗",
// "Maps ↗". labelWithOpenLink puts one beside a link field's label once the
// saved item has a web address there (the tie, plan and workshop forms'
// album links and a workshop's event link); iconLink makes one for a card.

import { h } from "./dom.js";
import { isWebLink } from "./links.js";

const SVG = "http://www.w3.org/2000/svg";

/** The open-link icon: a box with an arrow out of its top-right corner. */
export function openLinkIcon() {
  const icon = document.createElementNS(SVG, "svg");
  for (const [attr, value] of Object.entries({ viewBox: "0 0 24 24", "aria-hidden": "true", class: "open-link-icon" })) icon.setAttribute(attr, value);
  const path = document.createElementNS(SVG, "path");
  path.setAttribute("d", "M10.5 4.5H7A2.5 2.5 0 0 0 4.5 7v10A2.5 2.5 0 0 0 7 19.5h10a2.5 2.5 0 0 0 2.5-2.5v-3.5M14 4.5h5.5V10M19.5 4.5 11 13");
  icon.append(path);
  return icon;
}

/**
 * A word and the icon, opening `href` in a new tab without telling the
 * site which page sent them there.
 * @param {string} text
 * @param {string} href
 * @param {string} [className]
 */
export function iconLink(text, href, className = "") {
  return h("a", { className: `icon-link ${className}`.trim(), href, target: "_blank", rel: "noopener noreferrer" },
    h("span", {}, text), openLinkIcon());
}

/**
 * @param {{ htmlFor: string, label: string, link: string }} options
 *   htmlFor: the field's id; label: its label; link: the link's words
 * @returns {{ element: HTMLElement, show: (url: unknown) => void }}
 *   show: the saved address, or nothing to hide the link (it's only made
 *   clickable if it's a web link, links.js)
 */
export function labelWithOpenLink({ htmlFor, label, link }) {
  const anchor = /** @type {HTMLAnchorElement} */ (h("a", {
    className: "open-link icon-link", id: `${htmlFor}-open`, target: "_blank", rel: "noopener noreferrer", hidden: true,
  }, h("span", {}, link), openLinkIcon()));
  const element = h("div", { className: "label-row" }, h("label", { htmlFor }, label), anchor);
  return {
    element,
    show(url) {
      if (typeof url === "string" && isWebLink(url.trim())) {
        anchor.href = url.trim();
        anchor.hidden = false;
      } else {
        anchor.removeAttribute("href");
        anchor.hidden = true;
      }
    },
  };
}
