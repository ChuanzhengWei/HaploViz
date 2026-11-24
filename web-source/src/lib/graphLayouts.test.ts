import { describe, expect, it } from "vitest";
import type { LayoutAlgorithm, NetworkNode, NetworkEdge, Point } from "../types";
import { layoutNetwork, stressMajorize } from "./graphLayouts";
import { DEFAULT_LAYOUT, validateLayoutOptions } from "./layoutOptions";

const nodes: NetworkNode[] = Array.from({ length: 7 }, (_, i) => ({
  haplotype_id: `n${i}`, display_label: `H${i}`, allele_pattern: String(i), genotypes: [String(i)],
  n_samples: i === 0 ? 100 : 10, frequency: 1 / 7, is_rare: false, group_counts: { A: 10 }, sample_ids: [],
}));
const edges: NetworkEdge[] = [1, 2, 3, 4].map((i) => ({ source: "n0", target: `n${i}`, distance: 1 }));
edges.push({ source: "n4", target: "n5", distance: 1 }, { source: "n5", target: "n6", distance: 1 });
const algorithms: LayoutAlgorithm[] = ["equal-angle", "branch-weighted", "stress", "force"];

describe("layout algorithms", () => {
  for (const algorithm of algorithms) {
    it(`${algorithm}: deterministic, finite, non-mutating and preserves arbitrary anchors`, () => {
      const copy = JSON.stringify({ nodes, edges });
      const options = { ...DEFAULT_LAYOUT, algorithm };
      const first = layoutNetwork(nodes, edges, {}, {}, new Set(), "linear-area", { width: 1200, height: 800 }, options);
      expect(layoutNetwork(nodes, edges, {}, {}, new Set(), "linear-area", { width: 1200, height: 800 }, options)).toEqual(first);
      expect(Object.keys(first)).toHaveLength(nodes.length);
      expect(Object.values(first).every((p) => Number.isFinite(p.x) && Number.isFinite(p.y))).toBe(true);
      const previous: Record<string, Point> = { ...first, n0: { x: 173, y: 241 }, n3: { x: 760, y: 122 }, n6: { x: 600, y: 700 } };
      const pins = new Set(["n0", "n3", "n6"]);
      const anchored = layoutNetwork(nodes, edges, {}, previous, pins, "linear-area", { width: 500, height: 1200 }, options);
      for (const id of pins) expect(anchored[id]).toEqual(previous[id]);
      const all = new Set(nodes.map((n) => n.haplotype_id));
      expect(layoutNetwork(nodes, edges, {}, previous, all, "linear-area", undefined, options)).toEqual(previous);
      expect(JSON.stringify({ nodes, edges })).toEqual(copy);
    });
  }
  it("equal-angle places four star branches at equal angular intervals before constraints", () => {
    const result = layoutNetwork(nodes.slice(0, 5), edges.slice(0, 4), {}, {}, new Set(), "equal-area",
      { width: 1200, height: 1000 }, { ...DEFAULT_LAYOUT, algorithm: "equal-angle" });
    const angles = [1, 2, 3, 4].map((i) => Math.atan2(result[`n${i}`].y - result.n0.y, result[`n${i}`].x - result.n0.x)).sort((a, b) => a - b);
    for (let i = 1; i < angles.length; i++) expect(angles[i] - angles[i - 1]).toBeCloseTo(Math.PI / 2, 5);
  });
  it("different methods and spacing produce genuinely different layouts", () => {
    const outputs = algorithms.map((algorithm) => JSON.stringify(layoutNetwork(nodes, edges, {}, {}, new Set(), "linear-area", undefined, { ...DEFAULT_LAYOUT, algorithm })));
    expect(new Set(outputs).size).toBe(4);
    expect(layoutNetwork(nodes, edges, {}, {}, new Set(), "linear-area", undefined, { ...DEFAULT_LAYOUT, spacing: 100 }))
      .not.toEqual(layoutNetwork(nodes, edges, {}));
  });
  it("branch angle changes a star fan independently of link length", () => {
    const run = (angle: number) => layoutNetwork(nodes.slice(0, 5), edges.slice(0, 4), {}, {}, new Set(), "linear-area",
      undefined, { ...DEFAULT_LAYOUT, algorithm: "equal-angle", spacing: 120, spread: 2, angle });
    const full = run(1), half = run(0.5);
    const angleBetween = (p: Record<string, Point>) => {
      const a = { x: p.n1.x - p.n0.x, y: p.n1.y - p.n0.y };
      const b = { x: p.n2.x - p.n0.x, y: p.n2.y - p.n0.y };
      return Math.acos((a.x * b.x + a.y * b.y) / (Math.hypot(a.x, a.y) * Math.hypot(b.x, b.y)));
    };
    expect(angleBetween(full)).toBeCloseTo(Math.PI / 2);
    expect(angleBetween(half)).toBeCloseTo(Math.PI / 4);
    expect(Math.hypot(full.n1.x - full.n0.x, full.n1.y - full.n0.y))
      .toBeCloseTo(Math.hypot(half.n1.x - half.n0.x, half.n1.y - half.n0.y));
  });
  it("handles empty, single-node, disconnected and cyclic graphs", () => {
    for (const algorithm of algorithms) {
      const opt = { ...DEFAULT_LAYOUT, algorithm };
      expect(layoutNetwork([], [], {}, {}, new Set(), "linear-area", undefined, opt)).toEqual({});
      expect(Object.keys(layoutNetwork(nodes.slice(0, 1), [], {}, {}, new Set(), "linear-area", undefined, opt))).toEqual(["n0"]);
      for (const links of [[], [...edges, { source: "n1", target: "n2", distance: 1 }]]) {
        const result = layoutNetwork(nodes, links, {}, {}, new Set(), "linear-area", undefined, opt);
        expect(Object.values(result).every((p) => Number.isFinite(p.x) && Number.isFinite(p.y))).toBe(true);
      }
    }
  });
  it("SMACOF decreases weighted stress while enforcing multiple anchors", () => {
    const initial: Point[] = [{ x: 0, y: 0 }, { x: 20, y: 160 }, { x: 200, y: 0 }];
    const distances = [[0, 100, 200], [100, 0, 100], [200, 100, 0]];
    const objective = (points: Point[]) => {
      let value = 0;
      for (let i = 0; i < 3; i++) for (let j = i + 1; j < 3; j++) {
        value += ((Math.hypot(points[i].x - points[j].x, points[i].y - points[j].y) - distances[i][j]) / distances[i][j]) ** 2;
      }
      return value;
    };
    const result = stressMajorize(initial, distances, new Map([[0, initial[0]], [2, initial[2]]]));
    expect(objective(result)).toBeLessThan(objective(initial) * 0.05);
    expect(result[0]).toEqual(initial[0]); expect(result[2]).toEqual(initial[2]);
  });
  it("validates algorithm names and parameter ranges", () => {
    expect(validateLayoutOptions(undefined)).toEqual(DEFAULT_LAYOUT);
    expect(validateLayoutOptions({ ...DEFAULT_LAYOUT, spacing: 0, spread: 0.1, angle: 0.1 })).toMatchObject({ spacing: 0, spread: 0.1, angle: 0.1 });
    for (const bad of [{ ...DEFAULT_LAYOUT, algorithm: "unknown" }, { ...DEFAULT_LAYOUT, spread: NaN }, { ...DEFAULT_LAYOUT, spacing: -1 }, { ...DEFAULT_LAYOUT, angle: 0 }]) {
      expect(() => validateLayoutOptions(bad)).toThrow(/布局/);
    }
  });
  it("accepts compact limits in every algorithm and keeps fixed coordinates", () => {
    for (const algorithm of algorithms) {
      const fixed = { n0: { x: 100, y: 150 } };
      const result = layoutNetwork(nodes, edges, {}, fixed, new Set(["n0"]), "linear-area", undefined,
        { algorithm, spacing: 0, spread: 0.1, angle: 0.1 });
      expect(result.n0).toEqual(fixed.n0);
      expect(Object.values(result).every((p) => Number.isFinite(p.x) && Number.isFinite(p.y))).toBe(true);
    }
  });
});
