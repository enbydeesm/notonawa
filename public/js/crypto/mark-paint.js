// Puts the invisible mark (mark-embed.js) into an encoded photo: decoded on
// an OffscreenCanvas, marked, and encoded again as JPEG. Only the crypto
// Worker uses it, on the shared photos it opens.
//
// The output is always JPEG. Chrome's WebP encoder at the app's qualities
// (0.62 to 0.82) removes the mark from a real photo with flat areas. JPEG
// keeps it at each of those qualities, for about half as many bytes again.

import { embedMark } from "./mark-embed.js";
import { photoType } from "./mark.js";
import { QUALITIES } from "../photo-fit.js";

/**
 * @param {ArrayBuffer} bytes the photo, encoded
 * @param {Uint8Array} id the mark id
 * @returns {Promise<ArrayBuffer>} the photo with the mark, as JPEG
 */
export async function paintMark(bytes, id) {
  const type = photoType(new Uint8Array(bytes, 0, Math.min(12, bytes.byteLength)));
  const bitmap = await createImageBitmap(new Blob([bytes], { type }));
  try {
    const canvas = new OffscreenCanvas(bitmap.width, bitmap.height);
    const context = canvas.getContext("2d");
    if (!context) throw new Error("This browser can't open shared photos.");
    context.drawImage(bitmap, 0, 0);
    const image = context.getImageData(0, 0, bitmap.width, bitmap.height);
    embedMark(image, id);
    context.putImageData(image, 0, 0);
    const blob = await canvas.convertToBlob({ type: "image/jpeg", quality: QUALITIES[0] });
    return blob.arrayBuffer();
  } finally {
    bitmap.close();
  }
}
