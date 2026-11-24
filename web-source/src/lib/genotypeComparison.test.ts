import { describe, expect, it } from "vitest";
import type { HaploVizProject, NetworkNode } from "../types";
import type { ProjectSite } from "./siteSelection";
import { compareGenotypes, comparisonTsv, genotypeSites, nodeGenotypes } from "./genotypeComparison";

const sites: ProjectSite[] = [
  { site_key: "c:10:A:T", chrom: "c", pos: 10, ref: "A", alts: ["T"] },
  { site_key: "c:20:C:G,<DEL>", chrom: "c", pos: 20, ref: "C", alts: ["G", "<DEL>"] },
  { site_key: "c:30:AT:A", chrom: "c", pos: 30, ref: "AT", alts: ["A"] },
];
const all = new Set(sites.map((site) => site.site_key));
function node(calls: string[], id = "h1"): NetworkNode {
  return { haplotype_id: id, display_label: id, genotypes: calls, allele_pattern: calls.join(";"),
    n_samples: 1, frequency: 1, is_rare: false, sample_ids: [], group_counts: {} };
}

describe("site genotype details and comparison", () => {
  it("normalizes unphased calls and resolves multiallelic, symbolic and indel alleles", () => {
    const calls = nodeGenotypes(node(["1|0", "2/1/0", "1/0"]), sites);
    expect(calls.map((cell) => cell.code)).toEqual(["0/1", "0/1/2", "0/1"]);
    expect(calls.map((cell) => cell.alleles)).toEqual(["A/T", "C/G/<DEL>", "AT/A"]);
    expect(calls.every((cell) => cell.status === "called")).toBe(true);
  });
  it("compares only chosen active sites in project order without mutating nodes", () => {
    const nodes = [node(["0/0", "0/1", "0/0"]), node(["1/1", "1|0", "0/1"], "h2")];
    const original = structuredClone(nodes);
    const rows = compareGenotypes(nodes, sites, new Set([sites[1].site_key, sites[0].site_key]));
    expect(rows.map((row) => row.site.site_key)).toEqual([sites[0].site_key, sites[1].site_key]);
    expect(rows.map((row) => row.status)).toEqual(["different", "same"]);
    expect(rows.filter((row) => row.status === "different")).toHaveLength(1); // Sites, not allele-copy distance.
    expect(nodes).toEqual(original);
  });
  it("does not call missing, partial, invalid or unavailable data identical", () => {
    const rows = compareGenotypes([node(["./.", "0/.", "2/2"]), node(["./.", "0/0", "0/0"], "h2")], sites, all);
    expect(rows.map((row) => row.status)).toEqual(["unknown", "unknown", "unknown"]);
    expect(rows.every((row) => row.hasUnknown)).toBe(true);
    expect(rows[2].cells[0].status).toBe("invalid");
  });
  it("can confirm a difference among known calls while flagging a third missing call", () => {
    const rows = compareGenotypes([node(["0/0", "0/0", "0/0"]), node(["1/1", "0/0", "0/0"], "h2"), node(["./.", "./.", "0/0"], "h3")], sites, all);
    expect(rows.map((row) => row.status)).toEqual(["different", "unknown", "same"]);
    expect(rows[0].hasUnknown).toBe(true);
  });
  it("falls back to allele patterns only when the genotype array is absent or empty", () => {
    const missingArray = { ...node(["0/0", "0/1", "1/1"]), genotypes: [] };
    expect(nodeGenotypes(missingArray, sites).map((cell) => cell.code)).toEqual(["0/0", "0/1", "1/1"]);
    const mismatched = { ...missingArray, genotypes: ["0/0"] };
    expect(nodeGenotypes(mismatched, sites).every((cell) => cell.status === "unavailable")).toBe(true);
  });
  it("flags conflicting redundant data but accepts equivalent unphased calls", () => {
    const conflicting = { ...node(["0/0", "1/0", "0/0"]), allele_pattern: "1/1;0|1;0/0" };
    expect(nodeGenotypes(conflicting, sites).map((cell) => cell.status)).toEqual(["unavailable", "called", "called"]);
  });
  it("distinguishes ploidy, handles empty selections and single-node inspection", () => {
    const rows = compareGenotypes([node(["0", "0/0/1", "0/0"]), node(["0/0", "0/1", "0/0"], "h2")], sites, all);
    expect(rows.map((row) => row.status)).toEqual(["different", "different", "same"]);
    expect(compareGenotypes([node(["0/0", "0/0", "0/0"])], sites, all)[0].status).toBe("single");
    expect(compareGenotypes([], sites, new Set())).toEqual([]);
  });
  it("exports one auditable row per site and haplotype with quoted text and unknown flags", () => {
    const nodes = [node(["0/0", "0/0", "0/0"]), { ...node(["1/1", "0/0", "0/0"], "h2"), display_label: 'H\t"2"' }];
    const rows = compareGenotypes(nodes, sites, new Set([sites[0].site_key]));
    const tsv = comparisonTsv(nodes, rows);
    expect(tsv.trim().split("\n")).toHaveLength(3);
    expect(tsv).toContain('"H\t""2"""');
    expect(tsv).toContain("different\tfalse\th1");
    expect(tsv).toContain("1/1\t1/1\tT/T\tcalled");
  });
  it("uses current project sites and rejects absent or duplicate metadata", () => {
    const project = { sites: sites.slice(1), site_recalculation: { source_project: { sites } } } as unknown as HaploVizProject;
    expect(genotypeSites(project)).toEqual(sites.slice(1));
    expect(() => genotypeSites({ sites: [] } as unknown as HaploVizProject)).toThrow(/缺少/);
    expect(() => genotypeSites({ sites: [sites[0], sites[0]] } as unknown as HaploVizProject)).toThrow(/重复/);
  });
});
