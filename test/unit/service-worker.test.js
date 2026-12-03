// The service worker (public/sw.js): a plain script, run here with a
// stand-in `self`, to check what a push may open when it's tapped.
import { describe, it, expect } from "vitest";
import source from "../../public/sw.js?raw";

/** Runs sw.js and returns the URL a push with this url would open. @param {unknown} url */
async function opens(url) {
  /** @type {Record<string, (event: any) => void>} */
  const handlers = {};
  /** @type {any} */
  let shown = null;
  const self = {
    location: { origin: "https://notonawa.app" },
    addEventListener: (/** @type {string} */ type, /** @type {(event: any) => void} */ handler) => { handlers[type] = handler; },
    registration: { showNotification: async (/** @type {string} */ _title, /** @type {any} */ options) => { shown = options; } },
  };
  new Function("self", source)(self);
  /** @type {Promise<unknown>[]} */
  const waits = [];
  handlers.push({ data: { json: () => ({ title: "nōtonawa", body: "Hi", url }) }, waitUntil: (/** @type {Promise<unknown>} */ p) => waits.push(p) });
  await Promise.all(waits);
  return shown.data.url;
}

describe("service worker", () => {
  it("T21: opens only a path on this site when a notification is tapped", async () => {
    expect(await opens("/people?x=1")).toBe("/people?x=1");
    for (const elsewhere of ["//evil.example/x", "/\\evil.example", "https://evil.example/", 42, undefined]) {
      expect(await opens(elsewhere)).toBe("/");
    }
  });
});
