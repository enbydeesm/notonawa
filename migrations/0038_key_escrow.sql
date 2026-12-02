-- NotoNawa: operator recovery (public/js/crypto/escrow.js).
--
-- key_escrows: the account's data key sealed to the site's operator escrow
-- public key, "x1.<key id>.<sealed>". At most one an account. The server
-- cannot open it. Only the operator can, offline, with the private key
-- (scripts/recovery-code.mjs). Never exported, as key_wraps are not.
-- Deleted when the account turns operator recovery off, and replaced when
-- the key is reset.
--
-- operator_recoveries: each new recovery code that the operator gave the
-- account. unlocked is 1 when an escrow made a recovery wrap for it (the
-- journal opens), and 0 when the code only signs in. The account sees
-- these in Account and in its export.

CREATE TABLE key_escrows (
  user_id TEXT PRIMARY KEY REFERENCES users(id) ON DELETE CASCADE,
  key_id TEXT NOT NULL,
  sealed TEXT NOT NULL,
  created_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%SZ', 'now'))
);

CREATE TABLE operator_recoveries (
  id TEXT PRIMARY KEY,
  user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%SZ', 'now')),
  unlocked INTEGER NOT NULL CHECK (unlocked IN (0, 1))
);

CREATE INDEX idx_operator_recoveries_user ON operator_recoveries(user_id);
