// Puts the invisible mark (mark-embed.js) into every frame of a video: the
// video is decoded, each frame marked on an OffscreenCanvas, and the frames
// encoded again as H.264 at the size, frame rate and bitrate that
// video-prep.js gives them. The sound is copied as it is. Only the crypto
// Worker uses it, on the shared videos that it adds to a journal.
//
// mediabunny is loaded only when a video comes. A browser that cannot
// encode H.264 cannot add a shared video, as it cannot prepare one.

import { embedMark } from "./mark-embed.js";
import { VIDEO_BITRATE, MAX_OUTPUT_BYTES } from "../video-fit.js";

const CANT = "This browser cannot add shared videos.";

/**
 * Gives the video with the mark in each frame.
 * @param {ArrayBuffer} bytes an MP4.
 * @param {Uint8Array} id the mark id.
 * @param {(fraction: number) => void} [onProgress] from 0 to 1.
 * @returns {Promise<ArrayBuffer>}
 */
export async function paintVideo(bytes, id, onProgress) {
  const { Input, ALL_FORMATS, BufferSource, Output, Mp4OutputFormat, BufferTarget, Conversion, Quality } =
    await import("../vendor/mediabunny.js");
  const input = new Input({ formats: ALL_FORMATS, source: new BufferSource(bytes) });
  try {
    const track = await input.getPrimaryVideoTrack();
    if (!track) throw new Error(CANT);
    const width = await track.getDisplayWidth();
    const height = await track.getDisplayHeight();
    const canvas = new OffscreenCanvas(width, height);
    const context = canvas.getContext("2d", { willReadFrequently: true });
    if (!context) throw new Error(CANT);
    const output = new Output({ format: new Mp4OutputFormat({ fastStart: "in-memory" }), target: new BufferTarget() });
    const conversion = await Conversion.init({
      input, output,
      tracks: "primary",
      tags: {},
      showWarnings: false,
      video: {
        codec: "avc", quality: new Quality({ bitrate: VIDEO_BITRATE }), forceTranscode: true, allowTransformationMetadata: false,
        process(sample) {
          sample.draw(context, 0, 0, width, height);
          const image = context.getImageData(0, 0, width, height);
          embedMark(image, id, { video: true });
          context.putImageData(image, 0, 0);
          return canvas;
        },
      },
    });
    if (!conversion.isValid || conversion.discardedTracks.some((d) => d.track === track)) throw new Error(CANT);
    if (onProgress) conversion.onProgress = (fraction) => onProgress(Math.min(1, fraction));
    await conversion.execute();
    const marked = output.target.buffer;
    if (!marked) throw new Error(CANT);
    if (marked.byteLength > MAX_OUTPUT_BYTES) throw new Error("That video is too big to add.");
    return marked;
  } finally {
    input.dispose();
  }
}
