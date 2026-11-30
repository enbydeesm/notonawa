// The poser's small popovers: one row of choices (the colors, the
// thicknesses) over the foot of the view, just above the button that opens
// it. Tapping one chooses it and closes it; a tap anywhere else or Esc
// closes it with nothing changed. It's placed by app.css (.pose-pop), so no
// style attribute is needed.

import { h } from "./dom.js";

/**
 * A popover's row and its opening and closing.
 * @param {{ id: string, label: string, items: HTMLElement[] }} options items: its buttons
 *   (each closes it when tapped, after doing its own thing)
 * @returns {{ element: HTMLElement, open: (button: HTMLElement) => void, close: () => void }}
 */
export function popover({ id, label, items }) {
  const element = h("div", { className: "pose-pop", id, role: "group", "aria-label": label, hidden: true }, items);
  /** @type {HTMLElement | null} */
  let opener = null;
  /** @type {AbortController | null} */
  let listening = null;
  const close = () => {
    element.hidden = true;
    opener?.setAttribute("aria-expanded", "false");
    opener = null;
    listening?.abort();
    listening = null;
  };
  for (const item of items) item.addEventListener("click", () => close());
  /** @param {HTMLElement} button */
  const open = (button) => {
    if (opener === button) {
      close();
      return;
    }
    close();
    opener = button;
    element.hidden = false;
    button.setAttribute("aria-expanded", "true");
    listening = new AbortController();
    const { signal } = listening;
    // Taps outside it and its button close it (the button toggles it itself).
    document.addEventListener("pointerdown", (event) => {
      const target = /** @type {Node} */ (event.target);
      if (!element.contains(target) && !button.contains(target)) close();
    }, { signal, capture: true });
    document.addEventListener("keydown", (event) => {
      if (event.key !== "Escape") return;
      // Esc closes the popover, not the poser under it.
      event.preventDefault();
      event.stopPropagation();
      close();
      button.focus();
    }, { signal, capture: true });
  };
  return { element, open, close };
}
