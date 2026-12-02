// Made by scripts/privacy-html.mjs from PRIVACY.md. Don't edit it: rebuild.
//
// POLICY_VERSION: the policy as it is now, which new accounts agree to (when
//   it was built). Versions are ISO times, so later ones sort after earlier ones.
// CONSENT_VERSION: the oldest version that still counts as agreeing.
//   Anyone who agreed to an earlier one is asked to agree again
//   (--require-consent moves it up to the current version).
// CONSENT_SUMMARY: what changed, shown when they're asked.
// POLICY_HASH: the wording the version is for (without the date).

export const POLICY_VERSION = "2026-12-02T23:17:52Z";
export const CONSENT_VERSION = "2026-12-02T23:17:52Z";
export const CONSENT_SUMMARY = "Operator recovery: unless you turn it off, we keep a locked copy of your encryption key that only we can open, offline, so we can restore your journal if you lose every passkey and your recovery code. This means we can open your journal. You can turn it off in Account.";
export const POLICY_HASH = "7c52d91d2e2cf9d4b0c856eddfe20af018a43c56ac82368480ac94a2c849f846";
