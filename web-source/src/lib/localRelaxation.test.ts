import { describe, expect, it } from "vitest";
import { relaxAfterDrag } from "./localRelaxation";
import { DEFAULT_LAYOUT, validateLayoutOptions } from "./layoutOptions";
import { nodeRadius } from "./layout";
import { historyReducer } from "../hooks/useHistory";
import type { NetworkNode, Point } from "../types";

const nodes: NetworkNode[] = Array.from({ length: 8 }, (_, i) => ({
  haplotype_id: `n${i}`, display_label: `H${i}`, allele_pattern: `${i}`, genotypes: [`${i}`],
  n_samples: i === 0 ? 1000 : 1, frequency: 1 / 8, is_rare: false, group_counts: {}, sample_ids: [],
}));
const edges = Array.from({ length: 6 }, (_, i) => ({ source: `n${i}`, target: `n${i + 1}`, distance: 1 }));
const initial: Record<string, Point> = Object.fromEntries(nodes.map((n, i) => [n.haplotype_id, { x: i * 200, y: 100 }]));
const dropped: Record<string, Point> = { ...initial, n0: { x: 0, y: 240 } };
const run = (positions = dropped, pins = new Set<string>(), moved = ["n0"]) =>
  relaxAfterDrag(nodes, edges, initial, positions, moved, pins, {}, "linear-area", DEFAULT_LAYOUT);

describe("post-drag local relaxation", () => {
  it("retains drop positions and remote nodes, reduces stretched edge error, and is deterministic", () => {
    const copy = JSON.stringify({ initial, dropped, nodes, edges });
    const result = run();
    expect(result.positions.n0).toEqual(dropped.n0);
    expect(result.adjustedCount).toBeGreaterThan(0);
    for (const id of ["n3", "n4", "n5", "n6", "n7"]) expect(result.positions[id]).toEqual(initial[id]);
    const error = (p: Record<string, Point>) => Math.abs(Math.hypot(p.n1.x - p.n0.x, p.n1.y - p.n0.y) - 200);
    expect(error(result.positions)).toBeLessThan(error(dropped));
    expect(run()).toEqual(result);
    expect(JSON.stringify({ initial, dropped, nodes, edges })).toBe(copy);
  });
  it("respects multiple pins and keeps a moved selection rigid", () => {
    const positions: Record<string, Point> = { ...dropped, n1: { x: 200, y: 240 } };
    const result = run(positions, new Set(["n2", "n4"]), ["n0", "n1"]);
    for (const id of ["n0", "n1", "n2", "n4"]) expect(result.positions[id]).toEqual(positions[id]);
  });
  it("pushes an unrelated disk away from the landing point, without moving distant components", () => {
    const positions = { ...initial, n0: { ...initial.n7 } };
    const result = run(positions);
    const minimum = nodeRadius(nodes[0], nodes) + nodeRadius(nodes[7], nodes);
    expect(Math.hypot(result.positions.n7.x - positions.n0.x, result.positions.n7.y - positions.n0.y)).toBeGreaterThan(minimum);
    expect(result.positions.n0).toEqual(positions.n0);
    expect(result.positions.n4).toEqual(initial.n4);
  });
  it("reports an unsatisfiable overlap between the drop and a pin instead of moving either", () => {
    const positions = { ...initial, n0: { ...initial.n7 } };
    const result = run(positions, new Set(["n7"]));
    expect(result.positions.n0).toEqual(positions.n0);
    expect(result.positions.n7).toEqual(initial.n7);
    expect(result.remainingOverlaps).toBeGreaterThan(0);
  });
  it("does nothing for a click, disabled setting, or empty graph", () => {
    expect(run(initial).positions).toEqual(initial);
    expect(relaxAfterDrag(nodes, edges, initial, dropped, ["n0"], new Set(), {}, "linear-area",
      { ...DEFAULT_LAYOUT, relaxAfterDrag: false }).positions).toEqual(dropped);
    expect(relaxAfterDrag([], [], {}, {}, [], new Set(), {}, "linear-area", DEFAULT_LAYOUT).positions).toEqual({});
  });
  it("preserves positions outside the visible graph and commits drag plus relaxation as one undo step", () => {
    const withHidden = { ...dropped, hidden: { x: -10, y: -20 } };
    const result = run(withHidden);
    expect(result.positions.hidden).toEqual(withHidden.hidden);
    const state = historyReducer({ present: withHidden, past: [] as Record<string, Point>[], future: [] },
      { type: "from", previous: initial, value: result.positions });
    const undone = historyReducer(state, { type: "undo" });
    expect(undone.present).toEqual(initial);
    expect(historyReducer(undone, { type: "redo" }).present).toEqual(result.positions);
  });
  it("loads old settings with optimization enabled and preserves explicit false", () => {
    expect(validateLayoutOptions({ algorithm: "force", spacing: 40, spread: 1 }).relaxAfterDrag).toBe(true);
    expect(validateLayoutOptions({ ...DEFAULT_LAYOUT, relaxAfterDrag: false }).relaxAfterDrag).toBe(false);
    expect(() => validateLayoutOptions({ ...DEFAULT_LAYOUT, relaxAfterDrag: "false" })).toThrow(/布尔/);
  });
});
