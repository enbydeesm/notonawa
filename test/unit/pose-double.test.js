// Two ropes laid at once, side by side (pose-double.js).
import { describe, it, expect } from "vitest";
import { pairPoints, pairGap, wayAt, cantAddToPair } from "../../public/js/pose-double.js";

/** A tap on a flat front, facing +z. @param {number} x @param {number} y */
const front = (x, y) => ({ at: /** @type {[number, number, number]} */ ([x, y, 10]), bone: "chest", normal: /** @type {[number, number, number]} */ ([0, 0, 1]), layer: 0 });
/** @param {number[]} a @param {number[]} b */
const distance = (a, b) => Math.hypot(a[0] - b[0], a[1] - b[1], a[2] - b[2]);
const RING = /** @type {import("../../public/js/pose-format.js").RopePoint} */ (["ring", 0, 0, 0]);

describe("pairPoints", () => {
  it("puts each tap's two points a rope's width apart, across the way they go, on the skin", () => {
    const gap = pairGap(0.75);
    expect(gap).toBe(1.5);
    // Laid straight across (+x): the pair is above and below each tap.
    const { a, b } = pairPoints([front(0, 0), front(10, 0), front(20, 0)], gap);
    for (let i = 0; i < 3; i++) {
      const [pa, pb] = [/** @type {any} */ (a[i]).at, /** @type {any} */ (b[i]).at];
      expect(distance(pa, pb)).toBeCloseTo(1.5);
      // Square to the way they go, and flat on the skin (no change in z).
      expect(pa[0]).toBeCloseTo(pb[0]);
      expect(pa[2]).toBeCloseTo(10);
      expect(pb[2]).toBeCloseTo(10);
      // Each side always the same rope.
      expect(pa[1]).toBeLessThan(pb[1]);
    }
  });

  it("leaves a first tap on its own unspread, and spreads it once the next says which way", () => {
    const one = pairPoints([front(0, 0)], 1);
    expect(/** @type {any} */ (one.a[0]).at).toEqual([0, 0, 10]);
    expect(/** @type {any} */ (one.b[0]).at).toEqual([0, 0, 10]);
    const two = pairPoints([front(0, 0), front(0, 10)], 1);
    // Laid upward (+y): side to side.
    expect(/** @type {any} */ (two.a[0]).at[0]).toBeCloseTo(0.5);
    expect(/** @type {any} */ (two.b[0]).at[0]).toBeCloseTo(-0.5);
  });

  it("lines a pair up with the turn at a corner, the two ropes as far apart there", () => {
    const { a, b } = pairPoints([front(0, 0), front(10, 0), front(10, 10)], 2);
    const [pa, pb] = [/** @type {any} */ (a[1]).at, /** @type {any} */ (b[1]).at];
    expect(distance(pa, pb)).toBeCloseTo(2);
    // Across the bisector of +x and +y: along (1, -1).
    expect(pa[0] - pb[0]).toBeCloseTo(-(pa[1] - pb[1]));
    expect(wayAt([front(0, 0), front(10, 0), front(10, 10)], 1)?.map((n) => Math.round(n * 1000) / 1000)).toEqual([0.707, 0.707, 0]);
  });

  it("keeps each tap's layer on both of its points, and a hardpoint the same point for both", () => {
    const taps = [{ ...front(0, 0), layer: 2 }, { at: /** @type {[number, number, number]} */ ([0, 100, 10]), point: RING }];
    const { a, b } = pairPoints(taps, 1);
    expect([/** @type {any} */ (a[0]).layer, /** @type {any} */ (b[0]).layer]).toEqual([2, 2]);
    expect(a[1]).toEqual({ point: RING });
    expect(b[1]).toEqual({ point: RING });
    // The body tap before it still spreads, across the way up to the ring.
    expect(distance(/** @type {any} */ (a[0]).at, /** @type {any} */ (b[0]).at)).toBeCloseTo(1);
  });
});

describe("cantAddToPair", () => {
  const limits = { ropes: 10, ropePoints: 5, points: 40 };
  it("needs room for two more ropes, a rope's points and the pose's", () => {
    expect(cantAddToPair({ ropes: 8, points: 0 }, 0, limits)).toBeNull();
    expect(cantAddToPair({ ropes: 9, points: 0 }, 0, limits)).toContain("at most 10 ropes");
    expect(cantAddToPair({ ropes: 0, points: 0 }, 5, limits)).toContain("Finish them");
    expect(cantAddToPair({ ropes: 0, points: 38 }, 0, limits)).toBeNull();
    expect(cantAddToPair({ ropes: 0, points: 39 }, 0, limits)).toContain("as many rope points");
  });
});
