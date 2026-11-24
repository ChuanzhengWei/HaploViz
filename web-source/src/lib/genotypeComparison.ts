import type { HaploVizProject, NetworkNode } from "../types";
import type { ProjectSite } from "./siteSelection";

export type GenotypeCell = {
  raw: string; code: string; alleles: string;
  status: "called" | "missing" | "invalid" | "unavailable";
  reason: string;
};
export type ComparisonRow = {
  site: ProjectSite; cells: GenotypeCell[];
  status: "same" | "different" | "unknown" | "single";
  hasUnknown: boolean;
};
export const COMPARISON_LABELS = { same: "相同", different: "不同", unknown: "无法确定", single: "单一组合" };

// These are the active analysis columns, not the source columns of an earlier analysis.
export function genotypeSites(project: HaploVizProject): ProjectSite[] {
  const sites = project.sites as ProjectSite[];
  if (!Array.isArray(sites) || !sites.length || sites.some((site) => !site ||
    typeof site.site_key !== "string" || !site.site_key || typeof site.chrom !== "string" ||
    !Number.isInteger(site.pos) || typeof site.ref !== "string" || !Array.isArray(site.alts) ||
    site.alts.some((alt) => typeof alt !== "string"))) {
    throw new Error("项目缺少完整的位点信息，无法对应显示基因型。");
  }
  if (new Set(sites.map((site) => site.site_key)).size !== sites.length) throw new Error("项目包含重复位点标识，无法可靠比较。");
  return sites;
}

function decode(raw: string, site: ProjectSite): GenotypeCell {
  const parts = raw.trim().replaceAll("|", "/").split("/");
  if (parts.some((part) => !part || part === ".")) return {
    raw, code: raw || "—", alleles: "缺失", status: "missing", reason: "完整或部分基因型缺失，不用于判定相同。",
  };
  const bases = [site.ref, ...site.alts];
  if (parts.some((part) => !/^\d+$/.test(part) || !Number.isSafeInteger(Number(part)) || Number(part) >= bases.length)) {
    return { raw, code: raw, alleles: "无效", status: "invalid", reason: "基因型编号无效或超出 REF/ALT 范围。" };
  }
  const indices = parts.map(Number).sort((a, b) => a - b);
  return { raw, code: indices.join("/"), alleles: indices.map((index) => bases[index]).join("/"), status: "called", reason: "" };
}

export function nodeGenotypes(node: NetworkNode, sites: ProjectSite[]): GenotypeCell[] {
  const declared = Array.isArray(node.genotypes) && node.genotypes.length ? node.genotypes : null;
  const calls = declared ?? (typeof node.allele_pattern === "string" ? node.allele_pattern.split(";") : []);
  if (calls.length !== sites.length || calls.some((call) => typeof call !== "string")) {
    return sites.map(() => ({ raw: "", code: "—", alleles: "不可用", status: "unavailable",
      reason: "单倍型基因型数量与当前位点数量不一致。" }));
  }
  // Both fields are exported by HaploViz. Conflicting fields must not silently
  // pick one version and produce a false comparison.
  const patterns = typeof node.allele_pattern === "string" ? node.allele_pattern.split(";") : [];
  const cells = calls.map((call, index) => decode(call, sites[index]));
  if (declared && patterns.length) {
    if (patterns.length !== sites.length) return sites.map(() => ({ raw: "", code: "—", alleles: "不可用", status: "unavailable",
      reason: "genotypes 与 allele_pattern 的位点数量不一致。" }));
    return cells.map((cell, index) => {
      const pattern = decode(patterns[index], sites[index]);
      if (cell.status === pattern.status && (cell.code === pattern.code || cell.status === "missing")) return cell;
      return { raw: cell.raw, code: "—", alleles: "信息冲突", status: "unavailable", reason: "genotypes 与 allele_pattern 在此位点不一致。" };
    });
  }
  return cells;
}

export function compareGenotypes(nodes: NetworkNode[], sites: ProjectSite[], selectedKeys: Set<string>): ComparisonRow[] {
  const columns = nodes.map((node) => nodeGenotypes(node, sites));
  return sites.flatMap((site, index) => {
    if (!selectedKeys.has(site.site_key)) return [];
    const cells = columns.map((column) => column[index]);
    const known = cells.filter((cell) => cell.status === "called");
    const hasUnknown = known.length !== cells.length;
    const distinct = new Set(known.map((cell) => cell.code)).size;
    const status = distinct > 1 ? "different" : hasUnknown || !cells.length ? "unknown" : cells.length < 2 ? "single" : "same";
    return [{ site, cells, status, hasUnknown } as ComparisonRow];
  });
}

export function comparisonTsv(nodes: NetworkNode[], rows: ComparisonRow[]): string {
  const cell = (value: string | number | boolean) => {
    const text = String(value);
    return /[\t\r\n"]/.test(text) ? `"${text.replaceAll('"', '""')}"` : text;
  };
  const lines: Array<Array<string | number | boolean>> = [["site_key", "chrom", "pos", "ref", "alt", "comparison_status", "has_unknown",
    "haplotype_id", "haplotype_label", "raw_genotype", "unphased_genotype", "alleles", "call_status", "note"]];
  for (const row of rows) row.cells.forEach((call, index) => lines.push([
    row.site.site_key, row.site.chrom, row.site.pos, row.site.ref, row.site.alts.join(","), row.status, row.hasUnknown,
    nodes[index].haplotype_id, nodes[index].display_label, call.raw, call.code, call.alleles, call.status, call.reason,
  ]));
  return lines.map((line) => line.map(cell).join("\t")).join("\n") + "\n";
}
