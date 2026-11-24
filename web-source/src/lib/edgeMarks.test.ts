import { describe, expect, it } from "vitest";
import { edgeMarks } from "./edgeMarks";

describe("edge distance tick encoding", () => {
  it("represents distances exactly with full marks and an explicit remainder", () => {
    for (const units of [1, 2, 5, 10, 100]) for (const distance of [0, 1, 7, 24, 29]) {
      const result = edgeMarks({ x: 0, y: 0 }, { x: 500, y: 0 }, 30, 20, distance, units, 1);
      expect(result.fallback).toBe(false);
      expect(result.marks.length * units + result.remainder).toBe(distance);
      expect(result.marks).toHaveLength(Math.floor(distance / units));
      expect(Boolean(result.remainderPosition)).toBe(distance % units > 0);
    }
  });
  it("draws perpendicular marks only between node boundaries for rotated/reversed edges", () => {
    for (const target of [{ x: 300, y: 400 }, { x: -300, y: -400 }, { x: 0, y: 500 }]) {
      const source = { x: 0, y: 0 }, result = edgeMarks(source, target, 70, 50, 27, 2, 1);
      expect(result.fallback).toBe(false);
      for (const mark of result.marks) {
        const dx = mark.end.x - mark.start.x, dy = mark.end.y - mark.start.y;
        expect(dx * target.x + dy * target.y).toBeCloseTo(0);
        expect(Math.hypot(dx, dy)).toBeCloseTo(10);
        for (const point of [mark.start, mark.end]) {
          expect(Math.hypot(point.x, point.y)).toBeGreaterThan(70);
          expect(Math.hypot(point.x - target.x, point.y - target.y)).toBeGreaterThan(50);
        }
      }
    }
  });
  it("keeps tick length consistent across zoom while maintaining exact counts", () => {
    for (const scale of [0.5, 1, 2]) {
      const result = edgeMarks({ x: 0, y: 0 }, { x: 500, y: 0 }, 20, 20, 7, 2, scale);
      expect(result.marks).toHaveLength(3);
      expect(Math.hypot(result.marks[0].end.x - result.marks[0].start.x,
        result.marks[0].end.y - result.marks[0].start.y) * scale).toBeCloseTo(10);
    }
  });
  it("falls back without truncating counts on short, overlapping or excessively dense edges", () => {
    for (const length of [0, 30, 100]) {
      const result = edgeMarks({ x: 0, y: 0 }, { x: length, y: 0 }, 20, 20, 29, 1, 1);
      expect(result.fallback).toBe(true); expect(result.marks).toEqual([]);
    }
    expect(edgeMarks({ x: 0, y: 0 }, { x: 100, y: 0 }, 20, 20, 29, 5, 1).fallback).toBe(false);
  });
  it("does not misencode noninteger distances or invalid units", () => {
    for (const [distance, units] of [[7.5, 2], [7, 0], [7, -1], [7, 1.5], [NaN, 1]]) {
      expect(edgeMarks({ x: 0, y: 0 }, { x: 500, y: 0 }, 20, 20, distance, units, 1).fallback).toBe(true);
    }
  });
});
