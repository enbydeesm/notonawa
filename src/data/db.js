// Reading a whole account for export. Every query is scoped to the user,
// directly or through the row that owns it.

/** @typedef {import("./shape.js").AccountRows} AccountRows */

/**
 * Every row in my account, in one batch (so one consistent snapshot).
 * Includes archived items and unused tags; leaves out secrets (hashes,
 * passkeys' public keys) and sessions.
 * @param {D1Database} db
 * @param {string} userId
 * @returns {Promise<AccountRows>}
 */
export async function readAccount(db, userId) {
  const q = (/** @type {string} */ sql) => db.prepare(sql).bind(userId);
  const results = await db.batch([
    q(`SELECT created_at, accepted_at, terms_version, recovery_email_hash IS NOT NULL AS recovery_email_set,
              top_label, bottom_label, theme, seen_release, hide_welcome, default_shape, scene_names, location_cards
         FROM users WHERE id = ?`),
    q("SELECT name, created_at, last_used_at FROM passkeys WHERE user_id = ? ORDER BY created_at"),
    q(`SELECT id, name, pronouns, notes, is_self, default_role, is_educator, based_in, aliases, about, about_shared_on,
              is_default, city, state_province, country, connection_id, archived_at, created_at, updated_at
         FROM people WHERE owner_id = ? ORDER BY created_at, id`),
    q(`SELECT n.person_id, n.type, n.description, n.noted_on, n.is_current, n.created_at, n.updated_at
         FROM profile_notes n JOIN people p ON p.id = n.person_id
        WHERE p.owner_id = ? ORDER BY n.created_at, n.id`),
    q(`SELECT id, name, notes, maps_url, city, state_province, country, latitude, longitude, is_default, aliases, street, archived_at, created_at, updated_at
         FROM locations WHERE owner_id = ? ORDER BY created_at, id`),
    q(`SELECT id, title, stage, plan_type, tie_type, description, notes, album_url, est_difficulty, variation_of, version,
              archived_at, created_at, updated_at, workshop_id
         FROM plans WHERE owner_id = ? ORDER BY created_at, id`),
    q(`SELECT pt.plan_id, t.name FROM plan_tags pt JOIN tags t ON t.id = pt.tag_id
        WHERE t.owner_id = ? ORDER BY t.name COLLATE NOCASE`),
    q("SELECT name FROM tags WHERE owner_id = ? ORDER BY name COLLATE NOCASE"),
    q(`SELECT id, title, tie_date, tie_type, duration_minutes, success_rating, notes, album_url, location_id, location_deleted,
              created_at, updated_at, workshop_id
         FROM ties WHERE owner_id = ? ORDER BY tie_date, created_at, id`),
    q(`SELECT tp.tie_id, tp.person_id, tp.role, tp.difficulty_rating, tp.experience_rating, tp.notes
         FROM tie_participants tp JOIN ties t ON t.id = tp.tie_id
        WHERE t.owner_id = ? ORDER BY tp.rowid`),
    q(`SELECT tp.tie_id, tp.plan_id, tp.plan_version
         FROM tie_plans tp JOIN ties t ON t.id = tp.tie_id
        WHERE t.owner_id = ? ORDER BY tp.rowid`),
    q(`SELECT tt.tie_id, tg.name FROM tie_tags tt JOIN tags tg ON tg.id = tt.tag_id
        WHERE tg.owner_id = ? ORDER BY tg.name COLLATE NOCASE`),
    q(`SELECT id, title, start_date, end_date, location_id, location_deleted, attendee_count, rating,
              difficulty, rating_content, rating_teaching, rating_value, cost, event_url,
              description, notes, album_url, created_at, updated_at
         FROM workshops WHERE owner_id = ? ORDER BY start_date, created_at, id`),
    q(`SELECT wp.workshop_id, wp.person_id, wp.kind, wp.role
         FROM workshop_people wp JOIN workshops w ON w.id = wp.workshop_id
        WHERE w.owner_id = ? ORDER BY wp.rowid`),
    q(`SELECT wt.workshop_id, tg.name FROM workshop_tags wt JOIN tags tg ON tg.id = wt.tag_id
        WHERE tg.owner_id = ? ORDER BY tg.name COLLATE NOCASE`),
    // Photos' rows; the page fetches the files and decrypts them.
    q(`SELECT id, tie_id, plan_id, workshop_id, kind, mime, caption, position, created_at
         FROM media WHERE owner_id = ? ORDER BY position, created_at`),
    // Drawings: their lines are plain JSON; their captions are sealed.
    q(`SELECT id, tie_id, plan_id, workshop_id, data, caption, position, created_at, updated_at
         FROM drawings WHERE owner_id = ? ORDER BY position, created_at`),
    // Poses: their figure and ropes are plain JSON; their captions are sealed.
    q(`SELECT id, tie_id, plan_id, workshop_id, data, caption, position, created_at, updated_at
         FROM poses WHERE owner_id = ? ORDER BY position, created_at`),
    // Notices just for me, and others I've dismissed.
    q(`SELECT n.message, n.created_at, n.user_id IS NOT NULL AS just_for_me, d.dismissed_at
         FROM notices n LEFT JOIN notice_dismissals d ON d.notice_id = n.id AND d.user_id = ?1
        WHERE n.user_id = ?1 OR d.user_id = ?1 ORDER BY n.created_at, n.id`),
    // Bug reports and ideas I've sent.
    q("SELECT kind, message, app_version, created_at FROM feedback WHERE user_id = ? ORDER BY created_at, id"),
    // My shares (their names sealed; the sealed copies themselves aren't
    // exported: only whoever has the link can open them).
    q(`SELECT kind, label, expires_at, max_uses, use_count, files, created_at
         FROM shares WHERE owner_id = ? ORDER BY created_at, id`),
    // My saved poser presets (their names sealed; their angles plain JSON).
    q(`SELECT kind, name, data, created_at, updated_at
         FROM pose_presets WHERE owner_id = ? ORDER BY created_at, rowid`),
    // My side of each connection (never the other account's id).
    q(`SELECT id, invited, label, answered, created_at
         FROM connections WHERE owner_id = ? ORDER BY created_at, rowid`),
    // The recovery codes the operator gave me (never the escrow itself, as
    // key_wraps are not exported).
    q("SELECT at, unlocked FROM operator_recoveries WHERE user_id = ? ORDER BY at, id"),
  ]);
  const [user, passkeys, people, profileNotes, locations, plans, planTags, tags, ties, participants, tiePlans, tieTags,
    workshops, workshopPeople, workshopTags, media, drawings, poses, notices, feedback, shares, posePresets, connections, recoveries] =
    /** @type {Record<string, any>[][]} */ (results.map((r) => r.results));
  return {
    user: user[0], passkeys, people, profileNotes, locations, plans, planTags, tags,
    ties, participants, tiePlans, tieTags, workshops, workshopPeople, workshopTags, media, drawings, poses, notices, feedback,
    shares, posePresets, connections, recoveries,
  };
}
