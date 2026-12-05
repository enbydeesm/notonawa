// The mark log (migration 0039). No owner column: see the migration.

import { MARK_DAYS } from "./parse.js";

/**
 * Logs a mark. False if the id is in use already (the device then picks
 * another).
 * @param {D1Database} db
 * @param {{ id: string, sealed: string }} mark
 * @returns {Promise<boolean>}
 */
export async function addMark(db, { id, sealed }) {
  const result = await db.prepare("INSERT INTO marks (id, sealed) VALUES (?, ?) ON CONFLICT (id) DO NOTHING").bind(id, sealed).run();
  return result.meta.changes === 1;
}

/**
 * Deletes the marks older than MARK_DAYS (the daily clean-up).
 * @param {D1Database} db
 */
export async function cleanUpMarks(db) {
  await db.prepare(
    "DELETE FROM marks WHERE created_at < strftime('%Y-%m-%dT%H:%M:%SZ', 'now', ?)"
  ).bind(`-${MARK_DAYS} days`).run();
}
