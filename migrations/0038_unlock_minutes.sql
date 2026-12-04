-- NotoNawa: how long the journal stays unlocked after it was last used,
-- in the background or not (Settings; public/js/lock-rules.js).
--
-- users.unlock_minutes: 10, 60, 480 or 1440. NULL for accounts from
-- before it could be chosen: they're kept unlocked an hour, and asked once,
-- at their next unlock, how long they'd like (public/js/unlock-prompt.js).
-- New accounts start at 60 (src/auth/db.js) and aren't asked.
--
-- Only a new column: no table is rebuilt.

ALTER TABLE users ADD COLUMN unlock_minutes INTEGER CHECK (unlock_minutes IN (10, 60, 480, 1440));
