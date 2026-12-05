// The invisible mark on shared photos (public/js/crypto/mark-embed.js) and
// its offline decoder (scripts/mark/decode.mjs): the mark stays invisible
// and reads back after what a screenshot and a recompression do.
import { describe, it, expect } from "vitest";
import { embedMark, codedBits, payloadBits, chipFor, CODED, BITS, VIDEO_CHIP } from "../../public/js/crypto/mark-embed.js";
import { decodeMark, viterbi } from "../../scripts/mark/decode.mjs";
import { photo, resize, crop, jpegY, noise, shift, psnr } from "./mark-images.js";

const ID = new Uint8Array([0x9f, 0x10, 0x00, 0xff, 0x42, 0x07, 0xc3, 0x5a]);

/**
 * A test photo, and the same photo marked.
 * @param {number} width
 * @param {number} height
 */
function marked(width, height) {
  const plain = photo(width, height, 5);
  const pic = { width, height, data: new Uint8ClampedArray(plain.data) };
  embedMark(pic, ID);
  return { plain, pic };
}

/** @param {{ id: Uint8Array } | null} found */
const idOf = (found) => (found ? [...found.id] : null);

describe("the mark's code", () => {
  it("the Viterbi decoder gives the payload back from its coded bits", () => {
    const soft = Float64Array.from(codedBits(ID));
    const bits = payloadBits(ID);
    expect([...viterbi(soft)]).toEqual([...bits].map((b) => (b > 0 ? 1 : 0)));
  });

  it("corrects coded bits that come out wrong", () => {
    const soft = Float64Array.from(codedBits(ID));
    for (let i = 0; i < CODED; i += 17) soft[i] = -soft[i] * 0.5;
    expect([...viterbi(soft)]).toEqual([...payloadBits(ID)].map((b) => (b > 0 ? 1 : 0)));
    expect(BITS).toBe(80);
  });

  it("larger photos get larger chips, within 4 and 8 pixels", () => {
    expect(chipFor(320, 240)).toBe(4);
    expect(chipFor(1200, 1600)).toBe(6);
    expect(chipFor(2048, 1536)).toBe(8);
  });
});

describe("the mark on a photo", { timeout: 120_000 }, () => {
  const { plain, pic } = marked(1200, 900);

  it("changes the photo too little to see (PSNR 44 dB or more)", () => {
    expect(psnr(plain.data, pic.data)).toBeGreaterThan(44);
  });

  it("reads back from the photo as it is", () => {
    expect(idOf(decodeMark(pic))).toEqual([...ID]);
  });

  it("P30: reads back after a screenshot at half size and a JPEG at quality 60", () => {
    expect(idOf(decodeMark(jpegY(resize(pic, 0.5), 60)))).toEqual([...ID]);
  });

  it("P30: reads back from a part of the photo, scaled and recompressed", () => {
    expect(idOf(decodeMark(jpegY(crop(resize(pic, 0.63), 37, 51, 0.6), 70)))).toEqual([...ID]);
  });

  it("reads back after enlarging, noise, and a change of contrast and brightness", () => {
    expect(idOf(decodeMark(resize(pic, 1.3)))).toEqual([...ID]);
    expect(idOf(decodeMark(noise(jpegY(resize(pic, 0.7), 70), 4)))).toEqual([...ID]);
    expect(idOf(decodeMark(shift(resize(pic, 0.8), 1.15, -12)))).toEqual([...ID]);
  });

  it("finds no mark in a photo without one", () => {
    expect(decodeMark(plain)).toBeNull();
    expect(decodeMark(photo(800, 600, 77))).toBeNull();
  });

  it("reads back from a thumbnail at its own size", () => {
    expect(idOf(decodeMark(marked(320, 240).pic))).toEqual([...ID]);
  });
});

describe("the mark on a video's frame", { timeout: 120_000 }, () => {
  const plain = photo(854, 480, 9);
  const frame = { width: 854, height: 480, data: new Uint8ClampedArray(plain.data) };
  embedMark(frame, ID, { video: true });

  it("is stronger than a photo's, and still changes the frame little (PSNR 38 dB or more)", () => {
    const asPhoto = { width: 854, height: 480, data: new Uint8ClampedArray(plain.data) };
    embedMark(asPhoto, ID);
    expect(psnr(plain.data, frame.data)).toBeGreaterThan(38);
    expect(psnr(plain.data, frame.data)).toBeLessThan(psnr(plain.data, asPhoto.data));
  });

  it("P30: is on chips of 6 pixels or more, and reads back from a screenshot of one frame at half size", () => {
    expect(decodeMark(frame)?.chip).toBeGreaterThanOrEqual(VIDEO_CHIP - 0.5);
    expect(idOf(decodeMark(jpegY(resize(frame, 0.5), 70)))).toEqual([...ID]);
    expect(idOf(decodeMark(jpegY(resize(frame, 0.7), 60)))).toEqual([...ID]);
  });
});
