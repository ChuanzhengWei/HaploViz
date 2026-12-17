import type {
  DisplayMode,
  EditorStyles,
  HaploVizProject,
  NetworkEdge,
  NetworkNode,
} from "../types";
import { nodeGenotypes } from "./genotypeComparison";
import type { ProjectSite } from "./siteSelection";

const FALLBACK_COLORS = [
  "#4C78A8",
  "#F58518",
  "#54A24B",
  "#B279A2",
  "#E45756",
  "#72B7B2",
  "#FF9DA6",
  "#9D755D",
  "#BAB0AC",
];

export function validateProject(value: unknown): HaploVizProject {
  if (!value || typeof value !== "object") {
    throw new Error("Project must be a JSON object.");
  }
  const project = value as Partial<HaploVizProject>;
  if (!project.network || !Array.isArray(project.network.nodes)) {
    throw new Error("Project is missing network.nodes.");
  }
  if (!Array.isArray(project.network.edges) || !Array.isArray(project.groups)) {
    throw new Error("Project is missing network edges or sample groups.");
  }
  if (
    !Array.isArray(project.haplotypes) ||
    !project.source ||
    typeof project.source.file_name !== "string"
  ) {
    throw new Error("Project is missing haplotypes or source metadata.");
  }
  if (!project.view || typeof project.view.title !== "string" || !project.summary ||
      project.groups.some((g) => !g || typeof g.name !== "string" || !g.name)) {
    throw new Error("项目缺少有效的标题、统计信息或样本分组。");
  }
  const active = project as HaploVizProject;
  validateNetworkData(active);
  return active;
}

// Check every combination before replacing the current editor, including those
// outside the default display. Excluded samples may still have missing calls.
function validateNetworkData(project: HaploVizProject) {
  const sites = Array.isArray(project.sites) ? project.sites as ProjectSite[] : [];
  if (sites.some((s) => !s || typeof s.site_key !== "string") ||
      new Set(sites.map((s) => s.site_key)).size !== sites.length) {
    throw new Error("项目位点标识缺失或重复。");
  }
  const canDecode = sites.length && sites.every((s) => Array.isArray(s.alts) && typeof s.ref === "string");
  const width = sites.length || project.haplotypes[0]?.allele_pattern?.split(";").length;
  const ids = new Map<string, NetworkNode>();
  const members = new Map<string, string>();
  const groups = new Set(project.groups.map((g) => g.name));
  for (const node of project.haplotypes) {
    const id = node?.haplotype_id;
    if (typeof id !== "string" || !id || ids.has(id) || typeof node.display_label !== "string" ||
        !Number.isSafeInteger(node.n_samples) || node.n_samples < 1 || !Number.isFinite(node.frequency) ||
        !node.group_counts || Object.entries(node.group_counts).some(([g,n]) =>
          !groups.has(g) || !Number.isSafeInteger(n) || n < 0) ||
        Object.values(node.group_counts).reduce((a,b) => a+b, 0) !== node.n_samples) {
      throw new Error(`单倍型标识重复或样本与分组计数不合法：${id ?? "未知"}`);
    }
    const calls = typeof node.allele_pattern === "string" ? node.allele_pattern.split(";") : [];
    if (!calls.length || calls.length !== width || calls.some((gt) => !/^\d+(?:[|/]\d+)*$/.test(gt)) ||
        (canDecode && nodeGenotypes(node, sites).some((cell) => cell.status !== "called"))) {
      throw new Error(`${id} 的基因型缺失、冲突或与位点不符，无法构建网络。`);
    }
    if (node.sample_ids != null && (!Array.isArray(node.sample_ids) ||
        (node.sample_ids.length && node.sample_ids.length !== node.n_samples))) {
      throw new Error(`${id} 的样本列表和计数不一致。`);
    }
    for (const sample of node.sample_ids ?? []) {
      if (typeof sample !== "string" || !sample || members.has(sample)) throw new Error("样本标识缺失或重复。");
      members.set(sample, id);
    }
    ids.set(id, node);
  }
  if (Array.isArray(project.sample_assignments)) {
    const seen = new Set<string>();
    for (const row of project.sample_assignments) {
      if (!row || typeof row.sample_id !== "string" || seen.has(row.sample_id) || !groups.has(row.group) ||
          (members.has(row.sample_id) && (row.status === "excluded" ||
            (row.haplotype_id && row.haplotype_id !== members.get(row.sample_id))))) {
        throw new Error("样本归属、分组或样本标识不一致。");
      }
      seen.add(row.sample_id);
    }
  }
  const checkEdges = (keys: string[], edges: NetworkEdge[], alternatives: NetworkEdge[] = []) => {
    const allowed = new Set(keys);
    if (allowed.size !== keys.length || keys.some((id) => !ids.has(id)) ||
        !Array.isArray(edges) || !Array.isArray(alternatives) ||
        [...edges, ...alternatives].some((e) => !e || !allowed.has(e.source) || !allowed.has(e.target) ||
          e.source === e.target || !Number.isSafeInteger(e.distance) || e.distance < 0)) {
      throw new Error("网络包含重复节点、无效端点或距离。");
    }
  };
  const net = project.network;
  checkEdges(net.nodes.map((n) => n?.haplotype_id), net.edges, net.alternative_edges);
  for (const node of net.nodes) {
    if (node.allele_pattern != null && node.allele_pattern !== ids.get(node.haplotype_id)?.allele_pattern) {
      throw new Error("默认网络与完整单倍型的基因型不一致。");
    }
  }
  if (net.complete) checkEdges(net.complete.node_ids, net.complete.edges, net.complete.alternative_edges);
}

export function defaultStyles(project: HaploVizProject): EditorStyles {
  const groupColors = Object.fromEntries(
    project.groups.map((group, index) => [
      group.name,
      group.color || FALLBACK_COLORS[index % FALLBACK_COLORS.length],
    ]),
  );
  return {
    background: "#FFFFFF",
    borderColor: "#17202A",
    borderWidth: 2,
    labelColor: "#17202A",
    labelSize: 15,
    labelWeight: 650,
    linkColor: "#222222",
    linkWidth: 2,
    edgeDifferenceMode: "number",
    variantsPerTick: 1,
    alternativeColor: "#9AA0A6",
    showAlternativeLinks: false,
    showLabels: true,
    snapAlignment: true,
    groupColors,
  };
}

export function nodeLabel(node: NetworkNode): string {
  if (node.network_label) return node.network_label;
  return node.display_label.startsWith("HAP ")
    ? `H${node.display_label.slice(4)}`
    : node.display_label;
}

export function nodesForMode(
  project: HaploVizProject,
  mode: DisplayMode,
): NetworkNode[] {
  if (mode === "default" || !project.network.complete) {
    return project.network.nodes;
  }
  const allowed = new Set(project.network.complete.node_ids);
  return project.haplotypes.filter((node) => allowed.has(node.haplotype_id));
}

export function edgesForMode(
  project: HaploVizProject,
  mode: DisplayMode,
): { edges: NetworkEdge[]; alternatives: NetworkEdge[] } {
  if (mode === "complete" && project.network.complete) {
    return {
      edges: project.network.complete.edges,
      alternatives: project.network.complete.alternative_edges,
    };
  }
  return {
    edges: project.network.edges,
    alternatives: project.network.alternative_edges,
  };
}

export async function readProjectFile(file: File): Promise<HaploVizProject> {
  return validateProject(JSON.parse(await file.text()));
}
