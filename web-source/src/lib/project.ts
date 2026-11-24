import type {
  DisplayMode,
  EditorStyles,
  HaploVizProject,
  NetworkEdge,
  NetworkNode,
} from "../types";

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
  return project as HaploVizProject;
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
