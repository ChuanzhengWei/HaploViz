import { describe, expect, it } from "vitest";
import type { HaploVizProject } from "../types";
import { recalculateSites, siteInputs, sourceForSites, type Assignment } from "./siteSelection";

function fixture(): HaploVizProject {
  return {
    schema_version: "1.0", generator: { name: "test", version: "1" }, source: { vcf: "test.vcf", file_name: "test.vcf" },
    summary: { n_samples: 4, n_included_samples: 3, n_excluded_samples: 1 },
    groups: [{ name: "A", color: "red", n_samples: 2 }, { name: "B", color: "blue", n_samples: 2 }],
    sites: [{ site_key: "c:1:A:T", chrom: "c", pos: 1, ref: "A", alts: ["T"] },
      { site_key: "c:2:G:A,C", chrom: "c", pos: 2, ref: "G", alts: ["A", "C"] }],
    settings: { sample_filters: { max_missing_selected_sites: 0 } },
    sample_assignments: [
      { sample_id: "a", group: "A", allele_pattern: "0/0;0/1", status: "included" },
      { sample_id: "b", group: "B", allele_pattern: "0/0;1/1", status: "included" },
      { sample_id: "c", group: "A", allele_pattern: "0/0;./.", status: "excluded" },
      { sample_id: "d", group: "B", allele_pattern: "1/1;2|1", status: "included" },
    ], haplotypes: [], network: { method: "pegas_haploNet", backbone_method: "stepwise_minimum_spanning_tree",
      nodes: [], edges: [], alternative_edges: [], default_alternative_edge_threshold: [1, 2],
      omitted_rare: { n_haplotypes: 0, n_samples: 0, frequency: 0, fallback_largest_node_shown: false } }, view: { title: "test" },
  };
}

describe("site subset recalculation", () => {
  it("merges projected combinations, recovers complete samples and conserves group totals", async () => {
    const source = fixture(), before = structuredClone(source);
    const result = await recalculateSites(source, ["c:1:A:T"]);
    expect(result.summary).toMatchObject({ n_selected_sites: 1, n_included_samples: 4, n_excluded_samples: 0, n_haplotypes: 2 });
    expect(result.haplotypes.map((n) => n.n_samples)).toEqual([3, 1]);
    expect(result.haplotypes[0].group_counts).toEqual({ A: 2, B: 1 });
    expect(result.haplotypes[0].sample_ids).toEqual(["a", "b", "c"]);
    expect(result.haplotypes[0].frequency).toBe(0.75);
    expect(result.network.complete!.edges).toHaveLength(1);
    expect(result.network.complete!.edges[0].distance).toBe(2);
    expect(source).toEqual(before);
  });
  it("uses original columns on repeated selections and preserves excluded sample records", async () => {
    const first = await recalculateSites(fixture(), ["c:1:A:T"]);
    const next = await recalculateSites(first, ["c:2:G:A,C"]);
    expect(next.summary).toMatchObject({ n_included_samples: 3, n_excluded_samples: 1, n_haplotypes: 3 });
    const rows = next.sample_assignments as Assignment[];
    expect(rows.find((r) => r.sample_id === "d")!.allele_pattern).toBe("1/2");
    expect(rows.find((r) => r.sample_id === "c")).toMatchObject({ status: "excluded", haplotype_id: ".", missing_site_count: 1 });
    expect(sourceForSites(next).sites).toHaveLength(2);
    expect(sourceForSites(next).site_recalculation).toBeUndefined();
    expect(sourceForSites(JSON.parse(JSON.stringify(next)))).toEqual(fixture());
  });
  it("keeps original site order, stable IDs and deterministic networks", async () => {
    const a = await recalculateSites(fixture(), ["c:1:A:T", "c:2:G:A,C"]);
    const b = await recalculateSites(fixture(), ["c:2:G:A,C", "c:1:A:T"]);
    expect(a.haplotypes).toEqual(b.haplotypes);
    expect(a.network).toEqual(b.network);
    expect(a.sites).toEqual(b.sites);
  });
  it("rejects empty, duplicate, unknown sites and incomplete/misaligned sample data", async () => {
    for (const keys of [[], ["bad"], ["c:1:A:T", "c:1:A:T"]]) await expect(recalculateSites(fixture(), keys)).rejects.toThrow();
    const source = fixture(); (source.sample_assignments as Assignment[]).pop();
    expect(() => siteInputs(source)).toThrow(/全部样本/);
    const mismatch = fixture(); (mismatch.sample_assignments as Assignment[])[0].allele_pattern = "0/0";
    expect(() => siteInputs(mismatch)).toThrow(/数量不一致/);
  });
  it("handles zero included samples without inventing a node", async () => {
    const source = fixture(); for (const row of source.sample_assignments as Assignment[]) row.allele_pattern = "./.;./.";
    const result = await recalculateSites(source, ["c:1:A:T"]);
    expect(result.haplotypes).toEqual([]);
    expect(result.summary).toMatchObject({ n_included_samples: 0, n_excluded_samples: 4 });
    expect(result.network.complete!.edges).toEqual([]);
  });
  it("does not treat allowed missing calls as zero-distance alleles", async () => {
    const source = fixture(); source.settings = { sample_filters: { max_missing_selected_sites: 1 } };
    await expect(recalculateSites(source, ["c:2:G:A,C"])).rejects.toThrow(/完整基因型/);
  });
  it("honors cumulative and rare display policies without turning the aggregate into a network node", async () => {
    const source = fixture(); source.settings = { haplotype_display: { mode: "cumulative", cumulative_frequency: 0.7 } };
    const cumulative = await recalculateSites(source, ["c:1:A:T"]);
    expect(cumulative.network.nodes).toHaveLength(1);
    source.settings = { haplotype_display: { mode: "rare" }, rare_haplotype: { min_samples: 5, action: "collapse" } };
    const rare = await recalculateSites(source, ["c:1:A:T"]);
    expect(rare.network.nodes).toHaveLength(1);
    expect((rare.display_haplotypes as { haplotype_id: string }[]).map((n) => n.haplotype_id)).toContain("OTHER_RARE");
    expect(rare.network.complete!.node_ids).not.toContain("OTHER_RARE");
  });
});
