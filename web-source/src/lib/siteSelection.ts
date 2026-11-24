import type { HaploVizProject, NetworkNode } from "../types";
import { rebuildHaplotypeNetwork } from "./network";
import { validateProject } from "./project";

export type ProjectSite = {
  site_key: string; chrom: string; pos: number; ref: string; alts: string[];
  display_order?: number; [key: string]: unknown;
};
export type Assignment = {
  sample_id: string; group: string; allele_pattern: string;
  status: string; haplotype_id: string; missing_site_count: number;
  heterozygous_site_count: number; exclusion_reason: string;
};
type Settings = {
  sample_filters?: { max_missing_selected_sites?: number };
  genotype_mode?: { phase_mode?: string };
  rare_haplotype?: { min_samples?: number; min_frequency?: number; action?: string };
  haplotype_display?: { mode?: string; top_n?: number; cumulative_frequency?: number };
};

export function sourceForSites(project: HaploVizProject): HaploVizProject {
  const provenance = project.site_recalculation as { source_project?: unknown } | undefined;
  if (!provenance) return project;
  const source = validateProject(provenance.source_project);
  if (source.site_recalculation) throw new Error("位点来源不能嵌套，请重新导入原始项目。");
  return source;
}

function canonicalGenotype(raw: string, altCount: number): string {
  const alleles = raw.trim().replaceAll("|", "/").split("/");
  if (alleles.some((a) => a === "." || a === "")) return "./.";
  if (alleles.some((a) => !/^\d+$/.test(a) || Number(a) > altCount)) {
    throw new Error(`位点基因型不合法或超出 ALT 编号：${raw}`);
  }
  return alleles.sort((a, b) => Number(a) - Number(b)).join("/");
}

export function siteInputs(project: HaploVizProject) {
  const source = sourceForSites(project);
  const sites = source.sites as ProjectSite[];
  if (!Array.isArray(sites) || !sites.length || sites.some((s) => !s ||
    typeof s.site_key !== "string" || !s.site_key || typeof s.chrom !== "string" ||
    !Number.isInteger(s.pos) || typeof s.ref !== "string" || !Array.isArray(s.alts) ||
    s.alts.some((a) => typeof a !== "string"))) {
    throw new Error("项目缺少完整位点信息，无法选择位点重算。");
  }
  if (new Set(sites.map((s) => s.site_key)).size !== sites.length) throw new Error("项目包含重复位点标识。");
  const assignments = source.sample_assignments as Assignment[];
  if (!Array.isArray(assignments) || !assignments.length || assignments.length !== source.summary.n_samples) {
    throw new Error("项目未保存全部样本的逐位点基因型，无法完整重算。请导入包含 sample_assignments 的完整项目。");
  }
  const groups = new Set(source.groups.map((g) => g.name));
  const ids = new Set<string>();
  const matrix = assignments.map((row) => {
    if (!row || typeof row.sample_id !== "string" || !row.sample_id || ids.has(row.sample_id) ||
      typeof row.group !== "string" || !groups.has(row.group) || typeof row.allele_pattern !== "string") {
      throw new Error("样本 ID、分组或基因型信息缺失/重复，无法完整重算。");
    }
    ids.add(row.sample_id);
    const calls = row.allele_pattern.split(";");
    if (calls.length !== sites.length) throw new Error(`样本 ${row.sample_id} 的基因型与位点数量不一致。`);
    return calls.map((gt, index) => canonicalGenotype(gt, sites[index].alts.length));
  });
  const settings = (source.settings ?? {}) as Settings;
  if (settings.genotype_mode?.phase_mode && settings.genotype_mode.phase_mode !== "unphased") {
    throw new Error("当前位点重算仅支持未定相基因型组合。");
  }
  const maxMissing = settings.sample_filters?.max_missing_selected_sites ?? 0;
  const minSamples = settings.rare_haplotype?.min_samples ?? 3;
  const minFrequency = settings.rare_haplotype?.min_frequency ?? 0.01;
  const mode = settings.haplotype_display?.mode ?? source.network.selection?.mode ?? "top_n";
  const topN = settings.haplotype_display?.top_n ?? source.network.selection?.top_n ?? 10;
  const cumulative = settings.haplotype_display?.cumulative_frequency ?? source.network.selection?.cumulative_frequency ?? 0.9;
  const rareAction = settings.rare_haplotype?.action ?? "collapse";
  if (!Number.isInteger(maxMissing) || maxMissing < 0 || !Number.isInteger(minSamples) || minSamples < 0 ||
    !Number.isFinite(minFrequency) || minFrequency < 0 || minFrequency > 1 ||
    !["top_n", "cumulative", "rare"].includes(mode) || !Number.isInteger(topN) || topN < 1 ||
    !Number.isFinite(cumulative) || cumulative <= 0 || cumulative > 1 || !["keep", "hide", "collapse"].includes(rareAction)) {
    throw new Error("原项目的样本筛选或显示设置无效，无法沿用重算。");
  }
  return { source, sites, assignments, matrix, maxMissing, minSamples, minFrequency,
    mode: mode as "top_n" | "cumulative" | "rare", topN, cumulative, rareAction };
}

async function stableId(siteKeys: string[], pattern: string): Promise<string> {
  const bytes = new TextEncoder().encode(`${siteKeys.join("|")}::${pattern}`);
  const digest = await crypto.subtle.digest("SHA-1", bytes);
  return "HAP-" + [...new Uint8Array(digest)].slice(0, 5).map((b) => b.toString(16).padStart(2, "0")).join("").toUpperCase();
}

// Mirrors Python analysis.py: select columns, apply missing-call policy, group
// unphased patterns, rank by sample count then pattern, and rebuild the network.
export async function recalculateSites(project: HaploVizProject, keys: string[]): Promise<HaploVizProject> {
  const input = siteInputs(project);
  const { source, sites, assignments, matrix, maxMissing, minSamples, minFrequency,
    mode, topN, cumulative, rareAction } = input;
  const selected = new Set(keys);
  if (!selected.size) throw new Error("至少选择一个位点。");
  if (selected.size !== keys.length || keys.some((key) => !sites.some((site) => site.site_key === key))) {
    throw new Error("所选位点包含重复项或不属于原始项目。");
  }
  const indices = sites.flatMap((site, index) => selected.has(site.site_key) ? [index] : []);
  const selectedSites = indices.map((index, order) => ({ ...sites[index], display_order: order + 1 }));
  const siteKeys = selectedSites.map((s) => s.site_key);
  const rows: Assignment[] = assignments.map((row, i) => {
    const calls = indices.map((index) => matrix[i][index]);
    const missing = calls.filter((call) => call === "./.").length;
    const included = missing <= maxMissing;
    if (included && missing > 0) throw new Error("当前网络距离要求完整基因型；所选位点仍有被允许纳入的缺失基因型，请选择无缺失的位点或使用缺失阈值为 0 的项目。");
    return { ...row, allele_pattern: calls.join(";"), missing_site_count: missing,
      heterozygous_site_count: calls.filter((call) => call !== "./." && new Set(call.split("/")).size > 1).length,
      status: included ? "included" : "excluded", exclusion_reason: included ? "." : `missing_sites=${missing}`, haplotype_id: "." };
  });
  const grouped = new Map<string, Assignment[]>();
  for (const row of rows) if (row.status === "included") {
    const group = grouped.get(row.allele_pattern) ?? [];
    group.push(row); grouped.set(row.allele_pattern, group);
  }
  const includedCount = rows.filter((row) => row.status === "included").length;
  const patterns = [...grouped.keys()].sort((a, b) => grouped.get(b)!.length - grouped.get(a)!.length || (a < b ? -1 : a > b ? 1 : 0));
  const ids = await Promise.all(patterns.map((pattern) => stableId(siteKeys, pattern)));
  if (new Set(ids).size !== ids.length) throw new Error("单倍型标识发生冲突，无法安全保存重算结果。");
  const nodes: NetworkNode[] = patterns.map((pattern, rank) => {
    const members = grouped.get(pattern)!;
    const groupCounts: Record<string, number> = Object.create(null);
    for (const row of members) { groupCounts[row.group] = (groupCounts[row.group] ?? 0) + 1; row.haplotype_id = ids[rank]; }
    const frequency = members.length / includedCount;
    return { haplotype_id: ids[rank], display_label: `HAP ${rank + 1}`, allele_pattern: pattern,
      genotypes: pattern.split(";"), n_samples: members.length, frequency,
      is_rare: members.length < minSamples || frequency < minFrequency,
      group_counts: groupCounts, sample_ids: members.map((row) => row.sample_id) };
  });
  let shown: NetworkNode[];
  if (mode === "top_n") shown = nodes.slice(0, topN);
  else if (mode === "cumulative") {
    shown = []; let count = 0;
    for (const node of nodes) { shown.push(node); count += node.n_samples; if (count >= includedCount * cumulative) break; }
  } else shown = rareAction === "keep" ? [...nodes] : nodes.filter((node) => !node.is_rare);
  if (!shown.length && nodes.length) shown = [nodes[0]];
  const shownIds = new Set(shown.map((node) => node.haplotype_id));
  const omitted = nodes.filter((node) => !shownIds.has(node.haplotype_id));
  const omittedRare = omitted.filter((node) => node.is_rare);
  const display = [...shown];
  if (mode === "rare" && rareAction === "collapse" && omittedRare.length) {
    const groupCounts: Record<string, number> = Object.create(null);
    for (const node of omittedRare) for (const [group, count] of Object.entries(node.group_counts)) groupCounts[group] = (groupCounts[group] ?? 0) + count;
    display.push({ haplotype_id: "OTHER_RARE", display_label: "Other rare", allele_pattern: ".", genotypes: [],
      n_samples: omittedRare.reduce((n, node) => n + node.n_samples, 0),
      frequency: omittedRare.reduce((n, node) => n + node.frequency, 0), is_rare: true,
      group_counts: groupCounts, sample_ids: omittedRare.flatMap((node) => node.sample_ids) });
  }
  const network = rebuildHaplotypeNetwork(shown), complete = rebuildHaplotypeNetwork(nodes);
  const summaryFor = (subset: NetworkNode[]) => ({ n_haplotypes: subset.length,
    n_samples: subset.reduce((n, node) => n + node.n_samples, 0),
    frequency: subset.reduce((n, node) => n + node.frequency, 0), fallback_largest_node_shown: false });
  const sourceSnapshot = { ...source };
  delete sourceSnapshot.web_editor;
  const result: HaploVizProject = {
    ...source, sites: selectedSites, haplotypes: nodes, display_haplotypes: display, sample_assignments: rows,
    summary: { ...source.summary, n_selected_sites: indices.length, n_included_samples: includedCount,
      n_excluded_samples: rows.length - includedCount, n_haplotypes: nodes.length,
      n_display_rows: display.length, n_network_haplotypes: shown.length },
    network: { ...source.network, nodes: shown.map((node) => ({ ...node, network_label: node.display_label.replace("HAP ", "H") })),
      edges: network.edges, alternative_edges: network.alternatives,
      complete: { node_ids: ids, edges: complete.edges, alternative_edges: complete.alternatives },
      selection: { mode, top_n: topN, cumulative_frequency: cumulative, ...summaryFor(shown) },
      omitted: summaryFor(omitted), omitted_rare: summaryFor(omittedRare) },
    site_recalculation: { method: "unphased_selected_sites_v1", selected_site_keys: siteKeys,
      calculated_at: new Date().toISOString(), source_project: sourceSnapshot },
  };
  delete result.web_editor;
  return result;
}
