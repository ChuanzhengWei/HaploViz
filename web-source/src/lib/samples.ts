import type { HaploVizProject, NetworkNode } from "../types";

export type SampleRow = {
  sample_id: string;
  group: string;
  haplotype_id: string;
  haplotype_label: string;
};

// Only samples assigned to an analyzed combination can participate in this view.
export function projectSamples(project: HaploVizProject): SampleRow[] {
  const assignments = new Map<string, string>();
  if (Array.isArray(project.sample_assignments)) {
    for (const row of project.sample_assignments) {
      if (row && typeof row.sample_id === "string" && typeof row.group === "string") {
        assignments.set(row.sample_id, row.group);
      }
    }
  }
  return project.haplotypes.flatMap((node) => {
    const groups = Object.keys(node.group_counts ?? {});
    return (node.sample_ids ?? []).map((id) => ({
      sample_id: id,
      group: assignments.get(id) ?? (groups.length === 1 ? groups[0] : ""),
      haplotype_id: node.haplotype_id,
      haplotype_label: node.display_label,
    }));
  });
}

export function filterSampleNodes(
  nodes: NetworkNode[],
  samples: SampleRow[],
  hidden: Set<string>,
): NetworkNode[] {
  if (!hidden.size) return nodes;
  const byId = new Map(samples.map((row) => [row.sample_id, row]));
  const denominator = samples.reduce((n, row) => n + Number(!hidden.has(row.sample_id)), 0);
  return nodes.map((node) => {
    const ids = node.sample_ids.filter((id) => !hidden.has(id));
    const counts: Record<string, number> = {};
    for (const id of ids) {
      const group = byId.get(id)?.group;
      if (!group) throw new Error("项目缺少样本分组，无法筛选样本。");
      counts[group] = (counts[group] ?? 0) + 1;
    }
    return { ...node, sample_ids: ids, n_samples: ids.length,
      frequency: denominator ? ids.length / denominator : 0, group_counts: counts };
  });
}

export function samplesTsv(rows: SampleRow[], hidden: Set<string>): string {
  // Quote cells for TSV readers, including embedded tabs, quotes and newlines.
  const cell = (value: string) => /[\t\r\n"]/.test(value)
    ? `"${value.replaceAll('"', '""')}"` : value;
  return ["sample_id\tgroup\thaplotype_id\thaplotype_label\tsample_enabled",
    ...rows.map((row) => [row.sample_id, row.group, row.haplotype_id,
      row.haplotype_label, hidden.has(row.sample_id) ? "false" : "true"].map(cell).join("\t"))
  ].join("\n") + "\n";
}
