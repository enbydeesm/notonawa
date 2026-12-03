// The mark log's requests (public/js/crypto/mark.js makes them). Pure.

import { BadInput } from "../http.js";

/** How many days a mark stays in the log. PRIVACY.md says the same. */
export const MARK_DAYS = 730;

/** The sealed part's length, as crypto/mark.js's SEALED_CHARS (a unit test keeps them in step). */
export const SEALED_CHARS = 1856;

const MARK_ID = /^[0-9a-f]{16}$/;
// We cannot open a record. Only its shape is checked here.
const SEALED = new RegExp(`^w1\\.[A-Za-z0-9_-]{43}\\.[A-Za-z0-9_-]{${SEALED_CHARS}}$`);

/**
 * @param {unknown} body
 * @returns {{ id: string, sealed: string }}
 */
export function parseMark(body) {
  const { id, sealed } = /** @type {Record<string, unknown>} */ (body && typeof body === "object" ? body : {});
  if (typeof id !== "string" || !MARK_ID.test(id) || typeof sealed !== "string" || !SEALED.test(sealed)) {
    throw new BadInput("Couldn't open that photo. Please try again.");
  }
  return { id, sealed };
}
