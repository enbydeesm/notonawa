// The mark log's route (public/js/crypto/mark.js says what a mark is).

import { json, readJson } from "../http.js";
import { parseMark } from "./parse.js";
import { addMark } from "./db.js";

/** @typedef {import("../auth/user.js").User} User */

/**
 * Returns a Response if the request is for one of these routes, otherwise null.
 * @param {Request} request
 * @param {Env} env
 * @param {User} user
 * @param {URL} url
 * @returns {Promise<Response | null>}
 */
export async function handleMarks(request, env, user, url) {
  // POST /api/marks  body { id, sealed } -> 201 {}: logs a mark that the
  //   device put in a shared photo it opened. The record is sealed to the
  //   offline mark key, and the row keeps no owner, so the server cannot
  //   read whose mark it is. 409 if the id is in use (the device picks
  //   another). Limited per account (MARK_RATE_LIMIT). Either format.
  if (url.pathname === "/api/marks" && request.method === "POST") {
    const { success } = await env.MARK_RATE_LIMIT.limit({ key: user.id });
    if (!success) return json({ error: "Too many photos opened at once. Please wait a minute and try again." }, 429);
    const added = await addMark(env.DB, parseMark(await readJson(request)));
    return added ? json({}, 201) : json({ error: "That mark is in use." }, 409);
  }
  return null;
}
