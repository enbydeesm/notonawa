// Encoding a video's sound as AAC: with the browser's own encoder
// (WebCodecs) where it has one, or else with FFmpeg's, built as
// WebAssembly (vendor/aac-encoder.js; Chrome on Linux has no AAC encoder of
// its own). Ours is loaded only then (about 1 MB, its Worker the only script
// the CSP lets compile WebAssembly) and registered with mediabunny once, so
// every encode after that can use it.
//
// mediabunny remembers each answer canEncodeAudio gives, a "no" from before
// ours was registered too, so the browser is asked directly first, and
// mediabunny only once ours is in place.

import { canEncodeAudio } from "./vendor/mediabunny.js";

/** @typedef {{ numberOfChannels: number, sampleRate: number, bitrate: number }} AacSettings */

/** @type {Promise<void> | null} */
let registered = null;

/**
 * Whether sound with these settings can be encoded as AAC, loading and
 * registering our encoder first when the browser can't.
 * @param {AacSettings} settings
 * @returns {Promise<boolean>}
 */
export async function canEncodeAac(settings) {
  if (!(await browserEncodesAac(settings))) {
    registered ??= import("./vendor/aac-encoder.js").then(({ registerAacEncoder }) => registerAacEncoder());
    try {
      await registered;
    } catch {
      // Couldn't be loaded (offline, say): tried again next time.
      registered = null;
      return false;
    }
  }
  return canEncodeAudio("aac", settings);
}

/**
 * The browser's own answer, asked of WebCodecs directly (see above).
 * @param {AacSettings} settings
 */
async function browserEncodesAac(settings) {
  if (typeof AudioEncoder === "undefined") return false;
  try {
    return (await AudioEncoder.isConfigSupported({ codec: "mp4a.40.2", ...settings })).supported === true;
  } catch {
    return false;
  }
}
