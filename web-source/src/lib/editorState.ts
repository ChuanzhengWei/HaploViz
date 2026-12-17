import { validateLayoutOptions } from "./layoutOptions";
import { validateCanvasSize } from "./canvas";
import type {
  EditorPayload,
  EditorStateFile,
  HaploVizProject,
  NodeSizeMode,
} from "../types";

function isRecord(value: unknown): value is Record<string, unknown> {
  return Boolean(value) && typeof value === "object" && !Array.isArray(value);
}

async function cohortDigest(project: HaploVizProject) {
  // Sorting makes the identity independent of VCF row and member ordering.
  const assignments = Array.isArray(project.sample_assignments)
    ? project.sample_assignments.map((row) => JSON.stringify([
        row.sample_id, row.group, row.status, row.haplotype_id,
      ])).sort() : [];
  const membership = project.haplotypes.map((node) => JSON.stringify([
    node.haplotype_id, [...(node.sample_ids ?? [])].sort(),
    Object.entries(node.group_counts ?? {}).sort(([a], [b]) => a < b ? -1 : a > b ? 1 : 0),
  ])).sort();
  const bytes = new TextEncoder().encode(JSON.stringify([membership, assignments]));
  const digest = await crypto.subtle.digest("SHA-256", bytes);
  return Array.from(new Uint8Array(digest), (b) => b.toString(16).padStart(2, "0")).join("");
}

export async function projectIdentity(project: HaploVizProject) {
  return {
    cohort_sha256: await cohortDigest(project),
    source_file_name: project.source.file_name,
    haplotype_ids: project.haplotypes
      .map((node) => node.haplotype_id)
      .sort(),
    group_names: project.groups.map((group) => group.name).sort(),
    ...(Array.isArray(project.sites) ? { site_keys: project.sites.map((site: { site_key: string }) => site.site_key) } : {}),
  };
}

export function validateEditorPayload(value: unknown): EditorPayload {
  if (!isRecord(value) || value.schema_version !== "1.0") {
    throw new Error("编辑状态格式无效或版本不受支持。");
  }
  if (
    !isRecord(value.positions) ||
    !isRecord(value.node_scales) ||
    !Array.isArray(value.hidden_node_ids) ||
    !isRecord(value.styles)
  ) {
    throw new Error("编辑状态缺少布局、节点比例、隐藏节点或样式信息。");
  }
  if (value.display_mode !== "default" && value.display_mode !== "complete") {
    throw new Error("编辑状态中的单倍型显示模式无效。");
  }
  if (!value.hidden_node_ids.every((id) => typeof id === "string")) {
    throw new Error("编辑状态中的隐藏节点列表无效。");
  }
  const pinnedNodeIds = value.pinned_node_ids ?? [];
  if (
    !Array.isArray(pinnedNodeIds) ||
    !pinnedNodeIds.every((id) => typeof id === "string")
  ) {
    throw new Error("编辑状态中的固定节点列表无效。");
  }
  const sizeModes = new Set<NodeSizeMode>([
    "linear-area",
    "sqrt-area",
    "log-area",
    "equal-area",
  ]);
  const nodeSizeMode =
    typeof value.node_size_mode === "string" &&
    sizeModes.has(value.node_size_mode as NodeSizeMode)
      ? (value.node_size_mode as NodeSizeMode)
      : "linear-area";
  for (const point of Object.values(value.positions)) {
    if (
      !isRecord(point) ||
      typeof point.x !== "number" ||
      typeof point.y !== "number" ||
      !Number.isFinite(point.x) ||
      !Number.isFinite(point.y)
    ) {
      throw new Error("编辑状态包含无效的节点坐标。");
    }
  }
  const canvasSize = validateCanvasSize(value.canvas_size);
  const layoutOptions = validateLayoutOptions(value.layout_options);
  const hiddenSamples = value.hidden_sample_ids ?? [];
  if (value.styles.edgeDifferenceMode !== undefined && value.styles.edgeDifferenceMode !== "number" && value.styles.edgeDifferenceMode !== "ticks") {
    throw new Error("连线差异显示方式无效。");
  }
  if (value.styles.variantsPerTick !== undefined &&
    (!Number.isSafeInteger(value.styles.variantsPerTick) || Number(value.styles.variantsPerTick) < 1)) {
    throw new Error("每条短线代表的差异数必须为正整数。");
  }
  if (!Array.isArray(hiddenSamples) || !hiddenSamples.every((id) => typeof id === "string")) {
    throw new Error("编辑状态中的隐藏样本列表无效。");
  }
  return {
    ...(value.layout_options === undefined ? {} : { layout_options: layoutOptions }),
    ...(value.canvas_size === undefined ? {} : { canvas_size: canvasSize }),
    ...(value.hidden_sample_ids === undefined ? {} : { hidden_sample_ids: [...new Set(hiddenSamples)] }),
    schema_version: "1.0",
    positions: value.positions as EditorPayload["positions"],
    node_scales: value.node_scales as EditorPayload["node_scales"],
    hidden_node_ids: value.hidden_node_ids,
    pinned_node_ids: pinnedNodeIds,
    display_mode: value.display_mode,
    node_size_mode: nodeSizeMode,
    show_size_legend:
      typeof value.show_size_legend === "boolean"
        ? value.show_size_legend
        : true,
    styles: value.styles as EditorPayload["styles"],
  };
}

export async function createEditorStateFile(
  project: HaploVizProject,
  editor: EditorPayload,
): Promise<EditorStateFile> {
  return {
    kind: "haploviz-editor-state",
    schema_version: "1.0",
    project: await projectIdentity(project),
    editor: structuredClone(editor),
  };
}

export async function validateEditorStateFile(
  value: unknown,
  project: HaploVizProject,
): Promise<EditorStateFile> {
  if (
    !isRecord(value) ||
    value.kind !== "haploviz-editor-state" ||
    value.schema_version !== "1.0" ||
    !isRecord(value.project)
  ) {
    throw new Error("请选择 HaploViz 导出的编辑状态文件。");
  }
  const expected = await projectIdentity(project);
  const sourceName = value.project.source_file_name;
  const haplotypeIds = value.project.haplotype_ids;
  const groupNames = value.project.group_names;
  if (value.project.site_keys !== undefined && JSON.stringify(value.project.site_keys) !== JSON.stringify(expected.site_keys)) {
    throw new Error("编辑状态对应的位点集合不同，请先导入相应的完整项目。");
  }
  if (
    sourceName !== expected.source_file_name ||
    !Array.isArray(haplotypeIds) ||
    haplotypeIds.length !== expected.haplotype_ids.length ||
    !haplotypeIds.every(
      (id, index) => id === expected.haplotype_ids[index],
    ) ||
    !Array.isArray(groupNames) ||
    groupNames.length !== expected.group_names.length ||
    !groupNames.every(
      (name, index) => name === expected.group_names[index],
    )
  ) {
    throw new Error(
      "该编辑状态属于另一个项目，样本区域或单倍型集合不匹配。",
    );
  }
  const legacy = value.project.cohort_sha256 === undefined;
  if (!legacy && value.project.cohort_sha256 !== expected.cohort_sha256) {
    throw new Error("样本、分组或单倍型归属与编辑状态不匹配，未应用更改。");
  }
  const editor = validateEditorPayload(value.editor);
  const members = new Set(project.haplotypes.flatMap((node) => node.sample_ids ?? []));
  const unmatched = (editor.hidden_sample_ids ?? []).filter((id) => !members.has(id));
  if (unmatched.length) throw new Error(`有 ${unmatched.length} 个隐藏样本不在当前项目中，未应用更改。`);
  return {
    kind: "haploviz-editor-state",
    schema_version: "1.0",
    project: legacy ? { ...expected, cohort_sha256: undefined } : expected,
    editor,
  };
}

export async function readEditorStateFile(
  file: File,
  project: HaploVizProject,
): Promise<EditorStateFile> {
  return validateEditorStateFile(JSON.parse(await file.text()), project);
}
