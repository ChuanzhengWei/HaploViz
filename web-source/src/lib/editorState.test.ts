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
    { haplotype_id: "hap-a" },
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
  it("round trips tick display settings and rejects invalid count encodings", () => {
    const updated: EditorPayload = { ...editor, styles: { ...editor.styles, edgeDifferenceMode: "ticks", variantsPerTick: 5 } };
    expect(validateEditorStateFile(createEditorStateFile(project, updated), project).editor).toEqual(updated);
    for (const value of [0, -1, 1.5, "2", NaN]) {
      const bad = createEditorStateFile(project, updated) as unknown as { editor: { styles: Record<string, unknown> } };
      bad.editor.styles.variantsPerTick = value;
      expect(() => validateEditorStateFile(bad, project)).toThrow(/正整数/);
    }
    const bad = createEditorStateFile(project, updated) as unknown as { editor: { styles: Record<string, unknown> } };
    bad.editor.styles.edgeDifferenceMode = "unknown";
    expect(() => validateEditorStateFile(bad, project)).toThrow(/显示方式/);
    bad.editor.styles.edgeDifferenceMode = ["ticks"];
    expect(() => validateEditorStateFile(bad, project)).toThrow(/显示方式/);
  });
  it("rejects layouts for a different site set even with identical node IDs", () => {
    const one = { ...project, sites: [{ site_key: "chr:1:A:T" }] };
    const two = { ...project, sites: [{ site_key: "chr:2:A:G" }] };
    expect(() => validateEditorStateFile(createEditorStateFile(one, editor), two)).toThrow(/位点集合不同/);
  });
  it("round trips layout settings and rejects unknown algorithms", () => {
    const updated: EditorPayload = { ...editor, layout_options: { algorithm: "stress", spacing: 64, spread: 1.3 } };
    expect(validateEditorStateFile(createEditorStateFile(project, updated), project).editor).toEqual({
      ...updated, layout_options: { ...updated.layout_options, relaxAfterDrag: true },
    });
    const disabled = { ...updated, layout_options: { ...updated.layout_options!, relaxAfterDrag: false } };
    expect(validateEditorStateFile(createEditorStateFile(project, disabled), project).editor).toEqual(disabled);
    const bad = createEditorStateFile(project, updated) as unknown as { editor: { layout_options: { algorithm: string } } };
    bad.editor.layout_options.algorithm = "unknown";
    expect(() => validateEditorStateFile(bad, project)).toThrow(/布局设置/);
  });

  it("round trips canvas dimensions and hidden samples", () => {
    const updated = { ...editor, canvas_size: { width: 1300, height: 500 }, hidden_sample_ids: ["s1"] };
    expect(validateEditorStateFile(createEditorStateFile(project, updated), project).editor).toEqual(updated);
  });

  it("rejects invalid dimensions and sample filters", () => {
    for (const canvas_size of [{ width: 0, height: 500 }, { width: 500.1, height: 500 }, { width: 4001, height: 500 }]) {
      expect(() => validateEditorStateFile(createEditorStateFile(project, { ...editor, canvas_size }), project)).toThrow(/画布/);
    }
    const bad = createEditorStateFile(project, editor) as unknown as { editor: Record<string, unknown> };
    bad.editor.hidden_sample_ids = [42];
    expect(() => validateEditorStateFile(bad, project)).toThrow(/隐藏样本/);
  });

  it("creates a compact state file with a stable project identity", () => {
    const state = createEditorStateFile(project, editor);
    expect(state.kind).toBe("haploviz-editor-state");
    expect(state.project.haplotype_ids).toEqual(["hap-a", "hap-b"]);
    expect(state.project.group_names).toEqual(["A"]);
    expect(state.editor.positions["hap-a"]).toEqual({ x: 10, y: 20 });
  });

  it("accepts a state file for the same project", () => {
    const state = createEditorStateFile(project, editor);
    expect(validateEditorStateFile(state, project).editor).toEqual(editor);
  });

  it("rejects a state file belonging to another project", () => {
    const state = createEditorStateFile(project, editor);
    state.project.source_file_name = "other.vcf.gz";
    expect(() => validateEditorStateFile(state, project)).toThrow(
      /另一个项目/,
    );
  });

  it("rejects malformed coordinates", () => {
    const state = createEditorStateFile(project, editor) as unknown as {
      editor: { positions: Record<string, { x: unknown; y: number }> };
    };
    state.editor.positions["hap-a"].x = "10";
    expect(() => validateEditorStateFile(state, project)).toThrow(
      /节点坐标/,
    );
  });

  it("adds defaults when importing an older editor state", () => {
    const legacy = createEditorStateFile(project, editor) as unknown as {
      editor: Record<string, unknown>;
    };
    delete legacy.editor.pinned_node_ids;
    delete legacy.editor.node_size_mode;
    delete legacy.editor.show_size_legend;
    const restored = validateEditorStateFile(legacy, project).editor;
    expect(restored.pinned_node_ids).toEqual([]);
    expect(restored.node_size_mode).toBe("linear-area");
    expect(restored.show_size_legend).toBe(true);
  });
});
