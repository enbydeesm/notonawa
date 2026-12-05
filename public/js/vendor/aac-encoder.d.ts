// Types for public/js/vendor/aac-encoder.js, @mediabunny/aac-encoder's page
// side as scripts/vendor.mjs bundles it. Ours, not the package's (its own
// refer to mediabunny by package name). Copied beside the bundle by
// scripts/vendor.mjs; edit this one, never the copy.

/**
 * Registers FFmpeg's AAC encoder (WebAssembly, in its own Worker) with
 * public/js/vendor/mediabunny.js, which then uses it for AAC wherever the
 * browser's own WebCodecs can't encode it. Registering twice adds it twice.
 */
export function registerAacEncoder(): void;
