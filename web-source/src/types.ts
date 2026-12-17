export type Point = { x: number; y: number };
export type CanvasSize = { width: number; height: number };
export type LayoutAlgorithm = "equal-angle" | "branch-weighted" | "stress" | "force";
export type LayoutOptions = { algorithm: LayoutAlgorithm; spacing: number; spread: number; angle?: number; relaxAfterDrag?: boolean };
export type LayoutSnapshot = {
  displayMode: DisplayMode;
  positions: Record<string, Point>;
  canvasSize: CanvasSize;
  options: LayoutOptions;
  pinnedNodeIds: string[];
};

export type GroupInfo = {
  name: string;
  color: string;
  n_samples: number;
};

export type NetworkNode = {
  haplotype_id: string;
  display_label: string;
  network_label?: string;
  allele_pattern: string;
  genotypes: string[];
  n_samples: number;
  frequency: number;
  is_rare: boolean;
  group_counts: Record<string, number>;
  sample_ids: string[];
};

export type NetworkEdge = {
  source: string;
  target: string;
  distance: number;
};

export type OmittedHaplotypeSummary = {
  n_haplotypes: number;
  n_samples: number;
  frequency: number;
  fallback_largest_node_shown: boolean;
};

export type NetworkPayload = {
  method: string;
  backbone_method: string;
  nodes: NetworkNode[];
  edges: NetworkEdge[];
  alternative_edges: NetworkEdge[];
  default_alternative_edge_threshold: [number, number];
  selection?: {
    mode: "top_n" | "cumulative" | "rare";
    top_n: number;
    cumulative_frequency: number;
    n_haplotypes: number;
    n_samples: number;
    frequency: number;
  };
  complete?: {
    node_ids: string[];
    edges: NetworkEdge[];
    alternative_edges: NetworkEdge[];
  };
  omitted?: OmittedHaplotypeSummary;
  omitted_rare: OmittedHaplotypeSummary;
};

export type EditorStyles = {
  background: string;
  borderColor: string;
  borderWidth: number;
  labelColor: string;
  labelSize: number;
  labelWeight: number;
  linkColor: string;
  linkWidth: number;
  edgeDifferenceMode?: "number" | "ticks";
  variantsPerTick?: number;
  alternativeColor: string;
  showAlternativeLinks: boolean;
  showLabels: boolean;
  snapAlignment: boolean;
  groupColors: Record<string, string>;
};

export type EditorPayload = {
  schema_version: "1.0";
  canvas_size?: CanvasSize;
  layout_options?: LayoutOptions;
  hidden_sample_ids?: string[];
  positions: Record<string, Point>;
  node_scales: Record<string, number>;
  hidden_node_ids: string[];
  pinned_node_ids: string[];
  display_mode: "default" | "complete";
  node_size_mode: NodeSizeMode;
  show_size_legend: boolean;
  styles: EditorStyles;
};

export type EditorStateFile = {
  kind: "haploviz-editor-state";
  schema_version: "1.0";
  project: {
    source_file_name: string;
    haplotype_ids: string[];
    group_names: string[];
    site_keys?: string[];
    cohort_sha256?: string;
  };
  editor: EditorPayload;
};

export type HaploVizProject = {
  schema_version: string;
  generator: { name: string; version: string };
  source: { vcf: string; file_name: string };
  summary: Record<string, number>;
  groups: GroupInfo[];
  haplotypes: NetworkNode[];
  network: NetworkPayload;
  view: { title: string; visualization?: string };
  web_editor?: EditorPayload;
  [key: string]: unknown;
};

export type ViewTransform = {
  x: number;
  y: number;
  scale: number;
};

export type AlignmentGuides = {
  x?: number;
  y?: number;
};

export type DisplayMode = "default" | "complete";

export type NodeSizeMode =
  | "linear-area"
  | "sqrt-area"
  | "log-area"
  | "equal-area";
