import { describe, expect, it } from "vitest";
import type { HaploVizProject, NetworkNode } from "../types";
import { filterSampleNodes, projectSamples, samplesTsv } from "./samples";

const nodes: NetworkNode[] = [
  { haplotype_id: "h1", display_label: "HAP 1", allele_pattern: "0/0", genotypes: ["0/0"], is_rare: false, sample_ids: ["s1", "s2"], n_samples: 2, frequency: 2 / 3, group_counts: { A: 1, B: 1 } },
  { haplotype_id: "h2", display_label: "HAP 2", allele_pattern: "0/1", genotypes: ["0/1"], is_rare: false, sample_ids: ["s3"], n_samples: 1, frequency: 1 / 3, group_counts: { A: 1 } },
];
const project = { haplotypes: nodes, sample_assignments: [
  { sample_id: "s1", group: "A" }, { sample_id: "s2", group: "B" }, { sample_id: "s3", group: "A" },
  { sample_id: "excluded", group: "A", status: "excluded" },
] } as unknown as HaploVizProject;

describe("sample display filtering", () => {
  const rows = projectSamples(project);
  it("uses assigned samples only and retains group membership", () => {
    expect(rows).toHaveLength(3);
    expect(rows[1].group).toBe("B");
  });
  it("updates pies and global enabled-sample frequencies without mutating original data", () => {
    const result = filterSampleNodes(nodes, rows, new Set(["s1"]));
    expect(result[0].group_counts).toEqual({ B: 1 });
    expect(result.map((n) => n.n_samples)).toEqual([1, 1]);
    expect(result.map((n) => n.frequency)).toEqual([0.5, 0.5]);
    expect(nodes[0].sample_ids).toEqual(["s1", "s2"]);
    expect(filterSampleNodes(nodes, rows, new Set())).toEqual(nodes);
  });
  it("supports hiding all samples and preserving zero-count combinations for restoration", () => {
    const result = filterSampleNodes(nodes, rows, new Set(["s1", "s2", "s3"]));
    expect(result).toHaveLength(2);
    expect(result.every((n) => n.n_samples === 0 && n.frequency === 0)).toBe(true);
  });
  it("exports membership and explicit visibility for all matching rows", () => {
    const tsv = samplesTsv(rows, new Set(["s2"]));
    expect(tsv).toContain("s2\tB\th1\tHAP 1\tfalse");
    expect(tsv).toContain("s3\tA\th2\tHAP 2\ttrue");
    expect(tsv.trim().split("\n")).toHaveLength(4);
  });
});
