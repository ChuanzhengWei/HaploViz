import type { NetworkEdge, NetworkNode } from "../types";

function alleleCounts(genotype: string): Map<string, number> {
  const alleles = genotype.replaceAll("|", "/").split("/");
  if (!alleles.length || alleles.some((allele) => !allele || allele === ".")) {
    throw new Error(`网络距离要求完整基因型：${genotype}`);
  }
  const counts = new Map<string, number>();
  for (const allele of alleles) {
    counts.set(allele, (counts.get(allele) ?? 0) + 1);
  }
  return counts;
}

export function genotypeDistance(left: string, right: string): number {
  const leftCounts = alleleCounts(left);
  const rightCounts = alleleCounts(right);
  const alleles = new Set([...leftCounts.keys(), ...rightCounts.keys()]);
  let shared = 0;
  for (const allele of alleles) {
    shared += Math.min(
      leftCounts.get(allele) ?? 0,
      rightCounts.get(allele) ?? 0,
    );
  }
  const leftCopies = [...leftCounts.values()].reduce(
    (sum, value) => sum + value,
    0,
  );
  const rightCopies = [...rightCounts.values()].reduce(
    (sum, value) => sum + value,
    0,
  );
  return Math.max(leftCopies, rightCopies) - shared;
}

export function patternDistance(left: string, right: string): number {
  const leftGenotypes = left.split(";");
  const rightGenotypes = right.split(";");
  if (leftGenotypes.length !== rightGenotypes.length) {
    throw new Error("单倍型组合包含的位点数量不一致。");
  }
  return leftGenotypes.reduce(
    (sum, genotype, index) =>
      sum + genotypeDistance(genotype, rightGenotypes[index]),
    0,
  );
}

class DisjointSet {
  private readonly parent: Map<string, string>;

  constructor(values: string[]) {
    this.parent = new Map(values.map((value) => [value, value]));
  }

  find(value: string): string {
    const parent = this.parent.get(value)!;
    if (parent !== value) this.parent.set(value, this.find(parent));
    return this.parent.get(value)!;
  }

  union(left: string, right: string): boolean {
    const leftRoot = this.find(left);
    const rightRoot = this.find(right);
    if (leftRoot === rightRoot) return false;
    if (leftRoot < rightRoot) this.parent.set(rightRoot, leftRoot);
    else this.parent.set(leftRoot, rightRoot);
    return true;
  }
}

export function rebuildHaplotypeNetwork(
  nodes: NetworkNode[],
): { edges: NetworkEdge[]; alternatives: NetworkEdge[] } {
  if (nodes.length < 2) return { edges: [], alternatives: [] };
  const candidates: Array<NetworkEdge & {
    leftIndex: number;
    rightIndex: number;
  }> = [];
  for (let leftIndex = 0; leftIndex < nodes.length - 1; leftIndex += 1) {
    for (
      let rightIndex = leftIndex + 1;
      rightIndex < nodes.length;
      rightIndex += 1
    ) {
      candidates.push({
        source: nodes[leftIndex].haplotype_id,
        target: nodes[rightIndex].haplotype_id,
        distance: patternDistance(
          nodes[leftIndex].allele_pattern,
          nodes[rightIndex].allele_pattern,
        ),
        leftIndex,
        rightIndex,
      });
    }
  }
  candidates.sort(
    (left, right) =>
      left.distance - right.distance ||
      left.leftIndex - right.leftIndex ||
      left.rightIndex - right.rightIndex,
  );

  const sets = new DisjointSet(
    nodes.map((node) => node.haplotype_id),
  );
  const edges: NetworkEdge[] = [];
  const alternatives: NetworkEdge[] = [];
  let cursor = 0;
  while (cursor < candidates.length) {
    const distance = candidates[cursor].distance;
    const step: typeof candidates = [];
    while (
      cursor < candidates.length &&
      candidates[cursor].distance === distance
    ) {
      step.push(candidates[cursor]);
      cursor += 1;
    }
    for (const candidate of step) {
      const edge = {
        source: candidate.source,
        target: candidate.target,
        distance: candidate.distance,
      };
      if (sets.union(edge.source, edge.target)) edges.push(edge);
      else alternatives.push(edge);
    }
    if (edges.length === nodes.length - 1) break;
  }
  return { edges, alternatives };
}
