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
