import { describe, expect, it } from "vitest";

import type { NetworkEdge, NetworkNode, Point } from "../types";
import {
  adaptiveLayout,
  alignNodes,
  distributeNodes,
  sampleCountRadius,
  sizeLegendCounts,
} from "./layout";

const nodes: NetworkNode[] = [
  {
    haplotype_id: "a",
    display_label: "HAP 1",
    allele_pattern: "0/0",
    genotypes: ["0/0"],
    n_samples: 100,
    frequency: 0.5,
    is_rare: false,
    group_counts: { A: 100 },
    sample_ids: [],
  },
  {
    haplotype_id: "b",
    display_label: "HAP 2",
    allele_pattern: "0/1",
    genotypes: ["0/1"],
    n_samples: 60,
    frequency: 0.3,
    is_rare: false,
    group_counts: { A: 60 },
    sample_ids: [],
  },
  {
    haplotype_id: "c",
    display_label: "HAP 3",
    allele_pattern: "1/1",
    genotypes: ["1/1"],
    n_samples: 40,
    frequency: 0.2,
    is_rare: false,
    group_counts: { A: 40 },
    sample_ids: [],
  },
];

const edges: NetworkEdge[] = [
  { source: "a", target: "b", distance: 1 },
  { source: "b", target: "c", distance: 1 },
];

describe("adaptiveLayout", () => {
  it("keeps multiple or all anchors exact on resized canvases", () => {
    const previous = { a: { x: 125, y: 210 }, b: { x: 300, y: 360 }, c: { x: 650, y: 480 } };
    for (const pinned of [new Set(["a", "c"]), new Set(["a", "b", "c"])]) {
      const result = adaptiveLayout(nodes, edges, {}, previous, pinned, "linear-area", { width: 1200, height: 500 });
      for (const id of pinned) expect(result[id]).toEqual(previous[id as keyof typeof previous]);
    }
  });

  it("adapts unpinned positions to wide and tall canvas bounds", () => {
    const results = [];
    for (const canvas of [{ width: 1400, height: 400 }, { width: 400, height: 1400 }]) {
      const result = adaptiveLayout(nodes, edges, {}, {}, new Set(), "linear-area", canvas);
      for (const p of Object.values(result)) {
        expect(p.x).toBeGreaterThan(30); expect(p.x).toBeLessThan(canvas.width - 30);
        expect(p.y).toBeGreaterThan(30); expect(p.y).toBeLessThan(canvas.height - 30);
      }
      results.push(result);
    }
    expect(results[0]).not.toEqual(results[1]);
  });

  it("is deterministic and produces finite positions", () => {
    const first = adaptiveLayout(nodes, edges, {});
    const second = adaptiveLayout(nodes, edges, {});
    expect(second).toEqual(first);
    for (const position of Object.values(first)) {
      expect(Number.isFinite(position.x)).toBe(true);
      expect(Number.isFinite(position.y)).toBe(true);
    }
  });

  it("keeps pinned nodes at their exact previous coordinates", () => {
    const previous = {
      a: { x: 187, y: 244 },
      b: { x: 420, y: 340 },
      c: { x: 720, y: 410 },
    };
    const result = adaptiveLayout(
      nodes,
      edges,
      {},
      previous,
      new Set(["a"]),
    );
    expect(result.a).toEqual(previous.a);
    expect(result.b).not.toEqual(previous.b);
  });

  it("supports multiple sample-count area mappings", () => {
    const linear = sampleCountRadius(10, 100, 3, "linear-area");
    const squareRoot = sampleCountRadius(10, 100, 3, "sqrt-area");
    const logarithmic = sampleCountRadius(10, 100, 3, "log-area");
    const equal = sampleCountRadius(10, 100, 3, "equal-area");
    expect(squareRoot).toBeGreaterThan(linear);
    expect(logarithmic).toBeGreaterThan(squareRoot);
    expect(equal).toBe(72);
  });

  it("creates sorted hollow-circle legend reference counts", () => {
    expect(sizeLegendCounts(nodes)).toEqual([1, 10, 50, 100]);
    expect(sizeLegendCounts([{ ...nodes[0], n_samples: 1 }])).toEqual([1, 2, 3, 4]);
  });
});

describe("manual alignment helpers", () => {
  const positions: Record<string, Point> = {
    a: { x: 10, y: 10 },
    b: { x: 30, y: 25 },
    c: { x: 90, y: 70 },
  };

  it("aligns selected nodes without moving their other axis", () => {
    const result = alignNodes(positions, ["a", "b"], "horizontal");
    expect(result.a.y).toBe(result.b.y);
    expect(result.a.x).toBe(10);
    expect(result.b.x).toBe(30);
  });

  it("distributes three or more nodes evenly", () => {
    const result = distributeNodes(
      positions,
      ["a", "b", "c"],
      "horizontal",
    );
    expect(result.a.x).toBe(10);
    expect(result.b.x).toBe(50);
    expect(result.c.x).toBe(90);
  });
});
