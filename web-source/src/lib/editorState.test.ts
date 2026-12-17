import { describe, expect, it } from "vitest";

import type {
  EditorPayload,
  HaploVizProject,
} from "../types";
import {
  createEditorStateFile,
  validateEditorStateFile,
} from "./editorState";
import { defaultStyles } from "./project";

const project = {
  schema_version: "1.0",
  generator: { name: "HaploViz", version: "0.1.0" },
  source: { vcf: "region.vcf.gz", file_name: "region.vcf.gz" },
  summary: {},
  groups: [{ name: "A", color: "#123456", n_samples: 1 }],
  haplotypes: [
    { haplotype_id: "hap-b" },
    { haplotype_id: "hap-a", sample_ids: ["s1"] },
  ],
  network: {
    method: "test",
    backbone_method: "test",
    nodes: [],
    edges: [],
    alternative_edges: [],
    default_alternative_edge_threshold: [1, 2],
    omitted_rare: {
      n_haplotypes: 0,
      n_samples: 0,
      frequency: 0,
      fallback_largest_node_shown: false,
    },
  },
  view: { title: "Region" },
} as unknown as HaploVizProject;

const editor: EditorPayload = {
  schema_version: "1.0",
  positions: { "hap-a": { x: 10, y: 20 } },
  node_scales: { "hap-a": 1.2 },
  hidden_node_ids: ["hap-b"],
  pinned_node_ids: ["hap-a"],
  display_mode: "default",
  node_size_mode: "log-area",
  show_size_legend: true,
  styles: defaultStyles(project),
};

describe("editor state files", () => {
  it("checks cohort membership and grouping independently of sample order", async () => {
    const assignments = [
      { sample_id: "s1", group: "A", haplotype_id: "hap-a", status: "included" },
      { sample_id: "s2", group: "B", haplotype_id: "hap-b", status: "included" },
    ];
    const source = { ...project, sample_assignments: assignments };
    const saved = await createEditorStateFile(source, editor);
    expect(saved.project.cohort_sha256).toMatch(/^[a-f0-9]{64}$/);
    await expect(validateEditorStateFile(saved, { ...source, sample_assignments: [...assignments].reverse() }))
      .resolves.toHaveProperty("editor", editor);
    for (const change of [{ group: "B" }, { sample_id: "other" }, { haplotype_id: "hap-b" }]) {
      const revised = { ...source, sample_assignments: [{ ...assignments[0], ...change }, assignments[1]] };
      await expect(validateEditorStateFile(saved, revised)).rejects.toThrow(/归属/);
    }
  });

  it("rejects unknown hidden samples even in legacy files without a digest", async () => {
    const legacy = await createEditorStateFile(project, { ...editor, hidden_sample_ids: ["unknown"] });
    delete legacy.project.cohort_sha256;
    await expect(validateEditorStateFile(legacy, project)).rejects.toThrow(/1 个隐藏样本/);
    legacy.editor.hidden_sample_ids = ["s1"];
    expect((await validateEditorStateFile(legacy, project)).project.cohort_sha256).toBeUndefined();
  });
  it("round trips tick display settings and rejects invalid count encodings", async () => {
    const updated: EditorPayload = { ...editor, styles: { ...editor.styles, edgeDifferenceMode: "ticks", variantsPerTick: 5 } };
    expect((await validateEditorStateFile(await createEditorStateFile(project, updated), project)).editor).toEqual(updated);
    for (const value of [0, -1, 1.5, "2", NaN]) {
      const bad = await createEditorStateFile(project, updated) as unknown as { editor: { styles: Record<string, unknown> } };
      bad.editor.styles.variantsPerTick = value;
      await expect(async () => validateEditorStateFile(bad, project)).rejects.toThrow(/正整数/);
    }
    const bad = await createEditorStateFile(project, updated) as unknown as { editor: { styles: Record<string, unknown> } };
    bad.editor.styles.edgeDifferenceMode = "unknown";
    await expect(async () => validateEditorStateFile(bad, project)).rejects.toThrow(/显示方式/);
    bad.editor.styles.edgeDifferenceMode = ["ticks"];
    await expect(async () => validateEditorStateFile(bad, project)).rejects.toThrow(/显示方式/);
  });
  it("rejects layouts for a different site set even with identical node IDs", async () => {
    const one = { ...project, sites: [{ site_key: "chr:1:A:T" }] };
    const two = { ...project, sites: [{ site_key: "chr:2:A:G" }] };
    await expect(async () => validateEditorStateFile(await createEditorStateFile(one, editor), two)).rejects.toThrow(/位点集合不同/);
  });
  it("round trips layout settings and rejects unknown algorithms", async () => {
    const updated: EditorPayload = { ...editor, layout_options: { algorithm: "stress", spacing: 64, spread: 1.3 } };
    expect((await validateEditorStateFile(await createEditorStateFile(project, updated), project)).editor).toEqual({
      ...updated, layout_options: { ...updated.layout_options, relaxAfterDrag: true },
    });
    const disabled = { ...updated, layout_options: { ...updated.layout_options!, relaxAfterDrag: false } };
    expect((await validateEditorStateFile(await createEditorStateFile(project, disabled), project)).editor).toEqual(disabled);
    const bad = await createEditorStateFile(project, updated) as unknown as { editor: { layout_options: { algorithm: string } } };
    bad.editor.layout_options.algorithm = "unknown";
    await expect(async () => validateEditorStateFile(bad, project)).rejects.toThrow(/布局设置/);
  });

  it("round trips canvas dimensions and hidden samples", async () => {
    const updated = { ...editor, canvas_size: { width: 1300, height: 500 }, hidden_sample_ids: ["s1"] };
    expect((await validateEditorStateFile(await createEditorStateFile(project, updated), project)).editor).toEqual(updated);
  });

  it("rejects invalid dimensions and sample filters", async () => {
    for (const canvas_size of [{ width: 0, height: 500 }, { width: 500.1, height: 500 }, { width: 4001, height: 500 }]) {
      await expect(async () => validateEditorStateFile(await createEditorStateFile(project, { ...editor, canvas_size }), project)).rejects.toThrow(/画布/);
    }
    const bad = await createEditorStateFile(project, editor) as unknown as { editor: Record<string, unknown> };
    bad.editor.hidden_sample_ids = [42];
    await expect(async () => validateEditorStateFile(bad, project)).rejects.toThrow(/隐藏样本/);
  });

  it("creates a compact state file with a stable project identity", async () => {
    const state = await createEditorStateFile(project, editor);
    expect(state.kind).toBe("haploviz-editor-state");
    expect(state.project.haplotype_ids).toEqual(["hap-a", "hap-b"]);
    expect(state.project.group_names).toEqual(["A"]);
    expect(state.editor.positions["hap-a"]).toEqual({ x: 10, y: 20 });
  });

  it("accepts a state file for the same project", async () => {
    const state = await createEditorStateFile(project, editor);
    expect((await validateEditorStateFile(state, project)).editor).toEqual(editor);
  });

  it("rejects a state file belonging to another project", async () => {
    const state = await createEditorStateFile(project, editor);
    state.project.source_file_name = "other.vcf.gz";
    await expect(async () => validateEditorStateFile(state, project)).rejects.toThrow(
      /另一个项目/,
    );
  });

  it("rejects malformed coordinates", async () => {
    const state = await createEditorStateFile(project, editor) as unknown as {
      editor: { positions: Record<string, { x: unknown; y: number }> };
    };
    state.editor.positions["hap-a"].x = "10";
    await expect(async () => validateEditorStateFile(state, project)).rejects.toThrow(
      /节点坐标/,
    );
  });

  it("adds defaults when importing an older editor state", async () => {
    const legacy = await createEditorStateFile(project, editor) as unknown as {
      editor: Record<string, unknown>;
    };
    delete legacy.editor.pinned_node_ids;
    delete legacy.editor.node_size_mode;
    delete legacy.editor.show_size_legend;
    const restored = (await validateEditorStateFile(legacy, project)).editor;
    expect(restored.pinned_node_ids).toEqual([]);
    expect(restored.node_size_mode).toBe("linear-area");
    expect(restored.show_size_legend).toBe(true);
  });
});
