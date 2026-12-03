-- NotoNawa: the mark log (public/js/crypto/mark.js, src/marks/).
--
-- A device that opens a shared photo puts a random mark id in it, invisible,
-- and logs here what the mark points to: which account opened which share's
-- file, sealed to the site's offline mark key ("w1.<key id>.<sealed>").
-- Only the operator can open it, offline (scripts/mark-open.mjs).
--
-- No owner column, by choice: with one, anybody with a copy of the database
-- could tell whose mark a photo holds, without the offline key. So deleting
-- an account cannot find its marks. The daily clean-up deletes each one
-- after MARK_DAYS (src/marks/parse.js), as PRIVACY.md says. Not in the
-- export, as nothing ties a mark to an account.

CREATE TABLE marks (
  id TEXT PRIMARY KEY CHECK (length(id) = 16),
  sealed TEXT NOT NULL,
  created_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%SZ', 'now'))
);

CREATE INDEX idx_marks_created ON marks(created_at);
