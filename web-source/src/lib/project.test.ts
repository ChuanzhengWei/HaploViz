import { describe, expect, it } from "vitest";

import type { HaploVizProject } from "../types";
import { defaultStyles, nodesForMode, validateProject } from "./project";

const project = {
  schema_version: "1.0",
  generator: { name: "HaploViz", version: "0.1.0" },
  source: { vcf: "test.vcf.gz", file_name: "test.vcf.gz" },
  summary: {},
  groups: [{ name: "A", color: "#123456", n_samples: 1 }],
  haplotypes: [{ haplotype_id: "a" }, { haplotype_id: "b" }],
  network: {
    method: "test",
    backbone_method: "test",
    nodes: [{ haplotype_id: "a" }],
    edges: [],
    alternative_edges: [],
    default_alternative_edge_threshold: [1, 2],
    complete: {
      node_ids: ["a", "b"],
      edges: [],
      alternative_edges: [],
    },
    omitted_rare: {
      n_haplotypes: 1,
      n_samples: 1,
      frequency: 0.1,
      fallback_largest_node_shown: false,
    },
  },
  view: { title: "Demo" },
} as unknown as HaploVizProject;

describe("project contract", () => {
  it("validates calls outside the default network before switching projects", () => {
    const nodes = project.haplotypes.map((n, i) => ({
      ...n, display_label: n.haplotype_id, allele_pattern: i ? "1/1" : "0/0",
      genotypes: [i ? "1/1" : "0/0"], group_counts: { A: 1 }, frequency: 0.5,
      n_samples: 1, sample_ids: ["sample" + i],
    }));
    const valid = { ...project, haplotypes: nodes,
      sites: [{ site_key: "c:1:A:G", chrom: "c", pos: 1, ref: "A", alts: ["G"] }] };
    expect(validateProject(valid)).toBe(valid);
    for (const pattern of ["./.", "0/.", "1/1;1/1", "0/2", "0/1", "x"]) {
      const invalid = structuredClone(valid);
      invalid.haplotypes[1].allele_pattern = pattern;
      expect(() => validateProject(invalid)).toThrow(/基因型/);
    }
    expect(() => validateProject({ ...valid, network: { ...valid.network,
      edges: [{ source: "a", target: "missing", distance: 1 }] } })).toThrow(/端点/);
  });
  it("rejects an object without a network", () => {
    expect(() => validateProject({ groups: [] })).toThrow(/network\.nodes/);
  });

  it("uses project group colors as editor defaults", () => {
    expect(defaultStyles(project).groupColors.A).toBe("#123456");
  });

  it("switches between filtered and complete node sets", () => {
    expect(nodesForMode(project, "default")).toHaveLength(1);
    expect(nodesForMode(project, "complete")).toHaveLength(2);
  });
});
