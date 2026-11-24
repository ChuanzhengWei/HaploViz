import { describe, expect, it } from "vitest";

import type { NetworkNode } from "../types";
import {
  genotypeDistance,
  patternDistance,
  rebuildHaplotypeNetwork,
} from "./network";

function node(
  haplotypeId: string,
  allelePattern: string,
): NetworkNode {
  return {
    haplotype_id: haplotypeId,
    display_label: haplotypeId,
    allele_pattern: allelePattern,
    genotypes: allelePattern.split(";"),
    n_samples: 1,
    frequency: 1 / 3,
    is_rare: false,
    group_counts: { A: 1 },
    sample_ids: [],
  };
}

describe("haplotype network reconstruction", () => {
  it("treats 0/1 and 1/0 as the same unphased genotype", () => {
    expect(genotypeDistance("0/1", "1/0")).toBe(0);
    expect(patternDistance("0/1;1/1", "1/0;0/1")).toBe(1);
  });

  it("reconnects the remaining nodes after a central node is removed", () => {
    const all = [
      node("H1", "0/0;0/0"),
      node("H2", "0/1;0/0"),
      node("H3", "1/1;0/0"),
    ];
    const original = rebuildHaplotypeNetwork(all);
    expect(original.edges).toEqual([
      { source: "H1", target: "H2", distance: 1 },
      { source: "H2", target: "H3", distance: 1 },
    ]);

    const rebuilt = rebuildHaplotypeNetwork([all[0], all[2]]);
    expect(rebuilt.edges).toEqual([
      { source: "H1", target: "H3", distance: 2 },
    ]);
  });
});
