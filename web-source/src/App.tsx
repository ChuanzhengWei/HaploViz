import { layoutNetwork } from "./lib/graphLayouts";
import { relaxAfterDrag } from "./lib/localRelaxation";
import { DEFAULT_LAYOUT, LAYOUT_LABELS } from "./lib/layoutOptions";
import { CanvasControls } from "./components/CanvasControls";
import { SamplePanel } from "./components/SamplePanel";
import { SitePanel } from "./components/SitePanel";
import { ComparisonPanel } from "./components/ComparisonPanel";
import { recalculateSites, sourceForSites } from "./lib/siteSelection";
import { DEFAULT_CANVAS } from "./lib/canvas";
import { projectSamples, filterSampleNodes } from "./lib/samples";
import { useCallback, useLayoutEffect, useMemo, useRef, useState } from "react";

import { EmptyWorkspace } from "./components/EmptyWorkspace";
import { Inspector } from "./components/Inspector";
import {
  NetworkCanvas,
  type NetworkCanvasHandle,
} from "./components/NetworkCanvas";
import { NodeRail } from "./components/NodeRail";
import { Toolbar } from "./components/Toolbar";
import { useHistory } from "./hooks/useHistory";
import {
  readEditorStateFile,
  validateEditorPayload,
} from "./lib/editorState";
import {
  exportEditorState,
  exportPng,
  exportProject,
  exportSvg,
} from "./lib/export";
import {
  alignNodes,
  distributeNodes,
} from "./lib/layout";
import { rebuildHaplotypeNetwork } from "./lib/network";
import {
  defaultStyles,
  edgesForMode,
  nodesForMode,
  readProjectFile,
} from "./lib/project";
import type {
  CanvasSize,
  LayoutOptions,
  LayoutSnapshot,
  DisplayMode,
  EditorPayload,
  EditorStyles,
  HaploVizProject,
  NodeSizeMode,
  Point,
} from "./types";

function safeBaseName(value: string): string {
  return (
    value
      .replace(/\.[^.]+$/, "")
      .replace(/[<>:"/\\|?*]+/g, "-")
      .trim() || "haploviz-network"
  );
}

function prepareEditor(
  project: HaploVizProject,
  source?: EditorPayload,
): EditorPayload {
  const defaults = defaultStyles(project);
  const requestedMode = source?.display_mode ?? "default";
  const displayMode =
    requestedMode === "complete" && !project.network.complete
      ? "default"
      : requestedMode;
  const nodeScales = { ...(source?.node_scales ?? {}) };
  const positions = { ...(source?.positions ?? {}) };
  const nodeSizeMode = source?.node_size_mode ?? "linear-area";
  const samples = projectSamples(project);
  const sampleIds = new Set(samples.map((row) => row.sample_id));
  const hiddenSamples = source?.hidden_sample_ids ?? [];
  if (hiddenSamples.some((id) => !sampleIds.has(id))) {
    throw new Error("编辑状态中有不属于当前项目的隐藏样本。");
  }
  if (hiddenSamples.length && samples.some((row) => !row.group)) {
    throw new Error("项目缺少样本分组，无法恢复样本筛选。");
  }
  const canvasSize = source?.canvas_size ?? DEFAULT_CANVAS;
  const layoutOptions = { ...DEFAULT_LAYOUT, ...source?.layout_options,
    angle: source?.layout_options?.angle ?? source?.layout_options?.spread ?? 1 };
  const nodes = filterSampleNodes(nodesForMode(project, displayMode), samples, new Set(hiddenSamples))
    .filter((node) => node.n_samples > 0);
  const edges = edgesForMode(project, displayMode).edges;
  const allIds = new Set(
    project.haplotypes.map((node) => node.haplotype_id),
  );
  const pinnedNodeIds = (source?.pinned_node_ids ?? []).filter((id) =>
    allIds.has(id),
  );
  const hasAllVisiblePositions = nodes.every((node) => {
    const point = positions[node.haplotype_id];
    return (
      point &&
      Number.isFinite(point.x) &&
      Number.isFinite(point.y)
    );
  });
  const resolvedPositions = hasAllVisiblePositions
    ? positions
    : {
        ...positions,
        ...layoutNetwork(
          nodes,
          edges,
          nodeScales,
          positions,
          new Set([...pinnedNodeIds, ...Object.keys(positions)]),
          nodeSizeMode,
          canvasSize,
          layoutOptions,
        ),
      };

  return {
    schema_version: "1.0",
    layout_options: layoutOptions,
    canvas_size: canvasSize,
    hidden_sample_ids: hiddenSamples,
    positions: resolvedPositions,
    node_scales: nodeScales,
    hidden_node_ids: (source?.hidden_node_ids ?? []).filter((id) =>
      allIds.has(id),
    ),
    pinned_node_ids: pinnedNodeIds,
    display_mode: displayMode,
    node_size_mode: nodeSizeMode,
    show_size_legend: source?.show_size_legend ?? true,
    styles: {
      ...defaults,
      ...(source?.styles ?? {}),
      groupColors: {
        ...defaults.groupColors,
        ...(source?.styles.groupColors ?? {}),
      },
    },
  };
}

export default function App() {
  const [project, setProject] = useState<HaploVizProject | null>(null);
  const [hiddenSamples, setHiddenSamples] = useState<Set<string>>(new Set());
  const [inspectorTab, setInspectorTab] = useState<"data" | "style" | "sites" | "compare">("data");
  const [siteBusy, setSiteBusy] = useState(false);
  const [siteError, setSiteError] = useState("");
  const projectGeneration = useRef(0);
  const [styles, setStyles] = useState<EditorStyles | null>(null);
  const [nodeScales, setNodeScales] = useState<Record<string, number>>({});
  const [hiddenIds, setHiddenIds] = useState<Set<string>>(new Set());
  const [nodeSizeMode, setNodeSizeMode] =
    useState<NodeSizeMode>("linear-area");
  const [showSizeLegend, setShowSizeLegend] = useState(true);
  const [selectedIds, setSelectedIds] = useState<string[]>([]);
  const [zoom, setZoom] = useState(1);
  const [message, setMessage] = useState("未加载项目");
  const [error, setError] = useState<string | null>(null);
  const timeline = useHistory<LayoutSnapshot>({ positions: {}, canvasSize: DEFAULT_CANVAS,
    options: DEFAULT_LAYOUT, pinnedNodeIds: [], displayMode: "default" });
  const displayMode = timeline.present.displayMode;
  const canvasSize = timeline.present.canvasSize;
  const layoutOptions = timeline.present.options;
  const pinnedIds = useMemo(() => new Set(timeline.present.pinnedNodeIds), [timeline.present.pinnedNodeIds]);
  const setPinnedIds = (action: Set<string> | ((current: Set<string>) => Set<string>)) => {
    const next = typeof action === "function" ? action(pinnedIds) : action;
    timeline.commit({ ...timeline.present, pinnedNodeIds: [...next] });
  };
  const history = {
    present: timeline.present.positions,
    commit: (positions: Record<string, Point>) => timeline.commit({ ...timeline.present, positions }),
    updateTransient: (positions: Record<string, Point>) => timeline.updateTransient({ ...timeline.present, positions }),
    commitFrom: (previous: Record<string, Point>, positions: Record<string, Point>) =>
      timeline.commitFrom({ ...timeline.present, positions: previous }, { ...timeline.present, positions }),
    undo: () => { timeline.undo(); window.setTimeout(() => canvasRef.current?.fitToView(), 60); },
    redo: () => { timeline.redo(); window.setTimeout(() => canvasRef.current?.fitToView(), 60); },
    canUndo: timeline.canUndo, canRedo: timeline.canRedo,
  };
  const initialEditorRef = useRef<EditorPayload | null>(null);
  const projectInputRef = useRef<HTMLInputElement>(null);
  const stateInputRef = useRef<HTMLInputElement>(null);
  const canvasRef = useRef<NetworkCanvasHandle>(null);

  const applyEditor = useCallback(
    (
      activeProject: HaploVizProject,
      editor: EditorPayload,
      statusMessage: string,
    ) => {
      const prepared = prepareEditor(activeProject, editor);
      const activeNodes = nodesForMode(
        activeProject,
        prepared.display_mode,
      );
      setHiddenSamples(new Set(prepared.hidden_sample_ids ?? []));
      setNodeScales(prepared.node_scales);
      setHiddenIds(new Set(prepared.hidden_node_ids));
      setNodeSizeMode(prepared.node_size_mode);
      setShowSizeLegend(prepared.show_size_legend);
      setStyles(prepared.styles);
      setSelectedIds(
        activeNodes[0] ? [activeNodes[0].haplotype_id] : [],
      );
      timeline.reset({ positions: prepared.positions, canvasSize: prepared.canvas_size ?? DEFAULT_CANVAS,
        options: prepared.layout_options ?? DEFAULT_LAYOUT, pinnedNodeIds: prepared.pinned_node_ids, displayMode: prepared.display_mode });
      setMessage(statusMessage);
      setError(null);
      window.setTimeout(() => canvasRef.current?.fitToView(), 80);
    },
    [timeline.reset],
  );

  const initializeProject = useCallback(
    (nextProject: HaploVizProject) => {
      const embeddedEditor = nextProject.web_editor
        ? validateEditorPayload(nextProject.web_editor)
        : undefined;
      const initialEditor = prepareEditor(nextProject, embeddedEditor);
      projectGeneration.current++;
      setSiteBusy(false);
      setSiteError("");
      initialEditorRef.current = structuredClone(initialEditor);
      setProject(nextProject);
      applyEditor(
        nextProject,
        initialEditor,
        `已导入项目：${nextProject.source.file_name}`,
      );
    },
    [applyEditor],
  );

  const samples = useMemo(() => project ? projectSamples(project) : [], [project]);
  const canFilterSamples = samples.length > 0 && samples.every((row) => Boolean(row.group)) &&
    samples.length === project?.haplotypes.reduce((sum, node) => sum + node.n_samples, 0);
  const allNodes = useMemo(() => project
    ? filterSampleNodes(project.haplotypes, samples, hiddenSamples) : [], [project, samples, hiddenSamples]);
  const nodes = useMemo(() => {
    if (!project) return [];
    const allowed = new Set(nodesForMode(project, displayMode).map((node) => node.haplotype_id));
    return allNodes.filter((node) => allowed.has(node.haplotype_id));
  }, [allNodes, displayMode, project]);
  const visibleNodes = useMemo(
    () =>
      nodes.filter((node) => !hiddenIds.has(node.haplotype_id) && node.n_samples > 0),
    [hiddenIds, nodes],
  );
  const networkEdges = useMemo(
    () => rebuildHaplotypeNetwork(visibleNodes),
    [visibleNodes],
  );
  // A sample can become visible for the first time after a mode change or undo.
  // Seed only the missing positions, keeping all previously edited coordinates.
  const currentPositions = timeline.present.positions;
  const resolvedPositions = useMemo(() => {
    if (visibleNodes.every((n) => currentPositions[n.haplotype_id])) return currentPositions;
    const anchors = new Set(Object.keys(currentPositions));
    return { ...currentPositions, ...layoutNetwork(visibleNodes, networkEdges.edges,
      nodeScales, currentPositions, anchors, nodeSizeMode, canvasSize, layoutOptions) };
  }, [visibleNodes, currentPositions, networkEdges, nodeScales, nodeSizeMode, canvasSize, layoutOptions]);
  useLayoutEffect(() => {
    if (resolvedPositions === currentPositions) return;
    timeline.updateTransient({ ...timeline.present, positions: resolvedPositions });
    canvasRef.current?.fitToView();
  }, [resolvedPositions, currentPositions, timeline]);
  const canvasSelection = useMemo(() => {
    const visible = new Set(visibleNodes.map((node) => node.haplotype_id));
    return selectedIds.filter((id) => visible.has(id) && resolvedPositions[id]);
  }, [visibleNodes, selectedIds, resolvedPositions]);
  const selectedNode = useMemo(
    () =>
      nodes.find((node) => node.haplotype_id === selectedIds[0]) ??
      allNodes.find(
        (node) => node.haplotype_id === selectedIds[0],
      ),
    [nodes, allNodes, selectedIds],
  );
  const visibleCount = visibleNodes.length;

  const currentEditor = (): EditorPayload => ({
    schema_version: "1.0",
    layout_options: layoutOptions,
    canvas_size: canvasSize,
    hidden_sample_ids: [...hiddenSamples],
    positions: history.present,
    node_scales: nodeScales,
    hidden_node_ids: [...hiddenIds],
    pinned_node_ids: [...pinnedIds],
    display_mode: displayMode,
    node_size_mode: nodeSizeMode,
    show_size_legend: showSizeLegend,
    styles: styles!,
  });

  const applySiteSelection = async (keys: string[]) => {
    if (!project || siteBusy) return;
    const generation = projectGeneration.current;
    const editor = currentEditor();
    setSiteBusy(true); setSiteError("");
    try {
      // Let the busy state paint before grouping samples and rebuilding edges.
      await new Promise<void>((resolve) => window.setTimeout(resolve, 0));
      const nextProject = await recalculateSites(project, keys);
      if (generation !== projectGeneration.current) return;
      const included = new Set(projectSamples(nextProject).map((s) => s.sample_id));
      const prepared = prepareEditor(nextProject, { ...editor, positions: {}, pinned_node_ids: [],
        hidden_sample_ids: editor.hidden_sample_ids?.filter((id) => included.has(id)),
        hidden_node_ids: [], node_scales: {}, display_mode: "complete" });
      initialEditorRef.current = structuredClone(prepared);
      setProject(nextProject);
      applyEditor(nextProject, prepared,
        `已用 ${keys.length} 个位点重算：${nextProject.summary.n_haplotypes} 个组合，纳入 ${nextProject.summary.n_included_samples} 个样本。`);
    } catch (reason) {
      if (generation === projectGeneration.current) setSiteError((reason as Error).message);
    } finally { if (generation === projectGeneration.current) setSiteBusy(false); }
  };

  const restoreSiteSource = () => {
    if (!project) return;
    try {
      initializeProject(sourceForSites(project));
      setMessage("已恢复原始项目的全部位点与分析结果");
    } catch (reason) { setSiteError((reason as Error).message); }
  };

  const openProject = async (file: File) => {
    try {
      setMessage(`正在导入 ${file.name}…`);
      initializeProject(await readProjectFile(file));
    } catch (reason) {
      const detail = reason instanceof Error ? reason.message : String(reason);
      setError(detail);
      setMessage(`项目导入失败：${detail}`);
    }
  };

  const openEditorState = async (file: File) => {
    if (!project) return;
    const generation = projectGeneration.current;
    try {
      setMessage(`正在导入编辑状态 ${file.name}…`);
      const stateFile = await readEditorStateFile(file, project);
      if (generation !== projectGeneration.current) return;
      applyEditor(project, stateFile.editor, stateFile.project.cohort_sha256
        ? `已导入编辑状态：${file.name}` : "已导入旧版状态，缺少样本校验信息，请核对样本和分组。");
    } catch (reason) {
      const detail = reason instanceof Error ? reason.message : String(reason);
      setMessage(`编辑状态导入失败：${detail}`);
    }
  };

  const resetEditor = () => {
    if (!project || !initialEditorRef.current) return;
    applyEditor(
      project,
      structuredClone(initialEditorRef.current),
      "已一键还原为项目初始状态",
    );
  };

  const selectNode = (id: string, additive: boolean) => {
    setInspectorTab(additive ? "compare" : "data");
    setSelectedIds((current) => {
      if (!additive) return [id];
      return current.includes(id)
        ? current.filter((item) => item !== id)
        : [...current, id];
    });
  };

  const changeDisplayMode = (mode: DisplayMode) => {
    if (!project || mode === displayMode) return;
    const nextNodes = filterSampleNodes(nodesForMode(project, mode), samples, hiddenSamples);
    const nextVisible = nextNodes.filter(
      (node) => !hiddenIds.has(node.haplotype_id) && node.n_samples > 0,
    );
    const nextEdges = rebuildHaplotypeNetwork(nextVisible).edges;
    const missingPositions = nextNodes.some(
      (node) => !history.present[node.haplotype_id],
    );
    const positions = missingPositions ? { ...history.present,
      ...layoutNetwork(nextVisible, nextEdges, nodeScales, history.present, pinnedIds,
        nodeSizeMode, canvasSize, layoutOptions) } : history.present;
    timeline.commit({ ...timeline.present, positions, displayMode: mode });
    const allowed = new Set(nextNodes.map((node) => node.haplotype_id));
    setSelectedIds((current) => current.filter((id) => allowed.has(id)));
    setMessage(
      mode === "complete"
        ? `已显示完整网络（${nextNodes.length} 个单倍型）`
        : "已恢复默认主要单倍型网络",
    );
    if (!pinnedIds.size) window.setTimeout(() => canvasRef.current?.fitToView(), 60);
  };

  const runAutoLayout = (options = layoutOptions, global = false) => {
    const pins = global ? new Set<string>() : pinnedIds;
    const previous = global ? {} : history.present;
    const next = layoutNetwork(visibleNodes, networkEdges.edges, nodeScales,
      previous, pins, nodeSizeMode, canvasSize, options);
    timeline.commit({ ...timeline.present, positions: { ...history.present, ...next },
      options, pinnedNodeIds: [...pins] });
    setMessage(`${LAYOUT_LABELS[options.algorithm]}：已布局 ${visibleNodes.length} 个节点；` +
      (global ? "已解除全部固定。" : `保留 ${pins.size} 个固定节点。`));
    window.setTimeout(() => canvasRef.current?.fitToView(), 60);
  };

  const toggleNodeVisibility = (id: string) => {
    const nextHidden = new Set(hiddenIds);
    if (nextHidden.has(id)) nextHidden.delete(id);
    else nextHidden.add(id);
    const nextVisible = nodes.filter(
      (node) => !nextHidden.has(node.haplotype_id) && node.n_samples > 0,
    );
    const rebuilt = rebuildHaplotypeNetwork(nextVisible);
    const next = layoutNetwork(
      nextVisible,
      rebuilt.edges,
      nodeScales,
      history.present,
      pinnedIds,
      nodeSizeMode,
      canvasSize,
      layoutOptions,
    );
    history.commit({ ...history.present, ...next });
    setHiddenIds(nextHidden);
    if (nextHidden.has(id)) {
      setSelectedIds((current) => current.filter((item) => item !== id));
    }
    setMessage(
      nextHidden.has(id)
        ? `已屏蔽 ${id}，并用其余 ${nextVisible.length} 个单倍型重建网络`
        : `已恢复 ${id}，并用 ${nextVisible.length} 个单倍型重建网络`,
    );
    if (!pinnedIds.size) window.setTimeout(() => canvasRef.current?.fitToView(), 60);
  };

  const togglePinned = (id: string) => {
    setPinnedIds((current) => {
      const next = new Set(current);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });
    setMessage(
      pinnedIds.has(id)
        ? `已取消固定 ${id}`
        : `已固定 ${id}，后续自动布局将保持其位置`,
    );
  };

  const selectedArePinned =
    canvasSelection.length > 0 &&
    canvasSelection.every((id) => pinnedIds.has(id));

  const toggleSelectedPinned = () => {
    if (!canvasSelection.length) return;
    setPinnedIds((current) => {
      const next = new Set(current);
      for (const id of canvasSelection) {
        if (selectedArePinned) next.delete(id);
        else next.add(id);
      }
      return next;
    });
    setMessage(
      selectedArePinned
        ? `已取消固定 ${canvasSelection.length} 个画布节点`
        : `已固定 ${canvasSelection.length} 个画布节点`,
    );
  };

  const changeNodeSizeMode = (mode: NodeSizeMode) => {
    setNodeSizeMode(mode);
    const next = layoutNetwork(
      visibleNodes,
      networkEdges.edges,
      nodeScales,
      history.present,
      pinnedIds,
      mode,
      canvasSize,
      layoutOptions,
    );
    history.commit({ ...history.present, ...next });
    setMessage("已切换样本数量与圆面积的对应方案，并同步调整布局");
    if (!pinnedIds.size) window.setTimeout(() => canvasRef.current?.fitToView(), 60);
  };

  const changeAlignment = (direction: "horizontal" | "vertical") => {
    history.commit(alignNodes(history.present, canvasSelection, direction));
    setMessage(
      direction === "horizontal"
        ? "所选节点已水平对齐"
        : "所选节点已垂直对齐",
    );
  };

  const changeDistribution = (direction: "horizontal" | "vertical") => {
    history.commit(
      distributeNodes(history.present, canvasSelection, direction),
    );
    setMessage(
      direction === "horizontal"
        ? "所选节点已横向等距分布"
        : "所选节点已纵向等距分布",
    );
  };

  const changeCanvasSize = (size: CanvasSize) => {
    const outside = [...pinnedIds].some((id) => {
      const p = history.present[id];
      return p && (p.x < 0 || p.x > size.width || p.y < 0 || p.y > size.height);
    });
    const positions = layoutNetwork(visibleNodes, networkEdges.edges, nodeScales,
      history.present, pinnedIds, nodeSizeMode, size, layoutOptions);
    timeline.commit({ ...timeline.present, canvasSize: size, positions: { ...history.present, ...positions } });
    setMessage(`画布已设为 ${size.width} × ${size.height} px。` +
      (outside ? "部分固定节点在画布外，坐标已保留，可取消固定后重新布局。" : "固定节点坐标保持不变。"));
    window.setTimeout(() => canvasRef.current?.fitToView(), 60);
  };

  const changeSampleVisibility = (ids: string[], visible: boolean) => {
    if (!canFilterSamples) return;
    setHiddenSamples((current) => {
      const next = new Set(current);
      for (const id of ids) { if (visible) next.delete(id); else next.add(id); }
      return next;
    });
    setMessage(`已${visible ? "显示" : "隐藏"} ${ids.length} 个样本；人数、分组比例与连边已更新，原始归属不变。`);
  };

  const projectInput = (
    <input
      ref={projectInputRef}
      type="file"
      accept=".json,application/json"
      hidden
      onChange={(event) => {
        const file = event.target.files?.[0];
        if (file) void openProject(file);
        event.currentTarget.value = "";
      }}
    />
  );

  if (!project || !styles) {
    return (
      <>
        <EmptyWorkspace
          error={error}
          onOpen={() => projectInputRef.current?.click()}
        />
        {projectInput}
      </>
    );
  }

  const svgElement = () => {
    const svg = document.getElementById("network-svg") as SVGSVGElement | null;
    const drawn = new Set(Array.from(svg?.querySelectorAll(".network-node") ?? [],
      (node) => node.getAttribute("data-node-id")));
    const links = svg?.querySelectorAll(".network-edge:not(.is-alternative)");
    if (!svg || drawn.size !== visibleCount || visibleNodes.some((n) => !drawn.has(n.haplotype_id)) ||
        links?.length !== Math.max(0, visibleCount - 1) ||
        Array.from(links).some((link) => !drawn.has(link.getAttribute("data-source")) ||
          !drawn.has(link.getAttribute("data-target")))) {
      setMessage("画布节点或连线不完整，请重新布局后再导出。");
      return null;
    }
    return svg;
  };
  const baseName = safeBaseName(project.view.title);

  return (
    <div className="app-shell">
      <Toolbar
        projectTitle={project.view.title}
        canUndo={history.canUndo}
        canRedo={history.canRedo}
        selectedCount={canvasSelection.length}
        selectedPinned={selectedArePinned}
        onOpen={() => projectInputRef.current?.click()}
        onImportState={() => stateInputRef.current?.click()}
        onReset={resetEditor}
        onUndo={history.undo}
        onRedo={history.redo}
        onAutoLayout={() => runAutoLayout()}
        onTogglePinned={toggleSelectedPinned}
        onFit={() => canvasRef.current?.fitToView()}
        onAlign={changeAlignment}
        onDistribute={changeDistribution}
        onExportState={() => {
          void exportEditorState(project, currentEditor())
            .then(() => setMessage("已导出独立编辑状态文件"))
            .catch((reason) => setMessage(`编辑状态导出失败：${String(reason)}`));
        }}
        onExportJson={() => {
          exportProject(project, currentEditor());
          setMessage("已导出包含编辑状态的完整项目");
        }}
        onExportSvg={() => {
          const svg = svgElement();
          if (svg) {
            exportSvg(svg, baseName);
            setMessage("已导出 SVG 矢量图");
          }
        }}
        onExportPng={() => {
          const svg = svgElement();
          if (svg) {
            void exportPng(svg, baseName).then(() => setMessage("已导出 PNG 图片"))
              .catch((reason) => setMessage(`PNG 导出失败：${String(reason)}`));
          }
        }}
      />
      {projectInput}
      <input
        ref={stateInputRef}
        type="file"
        accept=".json,application/json"
        hidden
        onChange={(event) => {
          const file = event.target.files?.[0];
          if (file) void openEditorState(file);
          event.currentTarget.value = "";
        }}
      />

      <div className={`workspace${inspectorTab === "compare" ? " has-comparison" : ""}`}>
        <div className="panel-slot panel-slot-left">
          <NodeRail
            nodes={nodes}
            selectedIds={selectedIds}
            hiddenIds={hiddenIds}
            pinnedIds={pinnedIds}
            displayMode={displayMode}
            onDisplayModeChange={changeDisplayMode}
            onSelect={selectNode}
            onToggleVisibility={toggleNodeVisibility}
            onTogglePin={togglePinned}
          />
        </div>

        <main className="canvas-region">
          <CanvasControls key={`${canvasSize.width}-${canvasSize.height}`} size={canvasSize}
            pinnedCount={pinnedIds.size} options={layoutOptions} onOptionsChange={(options) => runAutoLayout(options)}
            onRelaxAfterDragChange={(enabled) => {
              timeline.commit({ ...timeline.present, options: { ...layoutOptions, relaxAfterDrag: enabled } });
              setMessage(enabled ? "已开启拖动后局部优化：保留落点和固定节点，调整附近节点" : "已关闭拖动后局部优化：仅移动拖动的节点");
            }}
            onResize={changeCanvasSize} onLayout={() => runAutoLayout()} onGlobalLayout={() => runAutoLayout(layoutOptions, true)}
            onUnpin={() => { setPinnedIds(new Set()); setMessage("已取消全部节点固定"); }} />
          {!visibleNodes.length && <div className="canvas-empty-note">当前没有可显示的样本。可在右侧“数据”中恢复全部样本，或在左侧恢复节点。</div>}
          <NetworkCanvas
            ref={canvasRef}
            canvasSize={canvasSize}
            nodes={nodes}
            edges={networkEdges.edges}
            alternatives={networkEdges.alternatives}
            groupOrder={project.groups.map((group) => group.name)}
            positions={resolvedPositions}
            nodeScales={nodeScales}
            hiddenIds={hiddenIds}
            pinnedIds={pinnedIds}
            selectedIds={canvasSelection}
            sizeMode={nodeSizeMode}
            showSizeLegend={showSizeLegend}
            styles={styles}
            onSelect={selectNode}
            onClearSelection={() => setSelectedIds([])}
            onTransientPositions={history.updateTransient}
            onCommitPositions={(previous, dropped, movedIds) => {
              const result = relaxAfterDrag(visibleNodes, networkEdges.edges, previous, dropped,
                movedIds, pinnedIds, nodeScales, nodeSizeMode, layoutOptions);
              history.commitFrom(previous, result.positions);
              setMessage(layoutOptions.relaxAfterDrag === false ? "已移动选中节点" :
                `局部优化完成：调整了 ${result.adjustedCount} 个附近节点，保留拖动落点和固定位置。` +
                (result.remainingOverlaps ? `仍有 ${result.remainingOverlaps} 处圆形重叠，可移动落点或解除相关固定后调整。` : ""));
            }}
            onOpenInspector={(additive) => setInspectorTab(additive ? "compare" : "data")}
            onZoomChange={setZoom}
          />
        </main>

        <div className="panel-slot panel-slot-right">
          <div className="inspector-tabs" role="tablist" aria-label="检查器内容">
            <button role="tab" aria-selected={inspectorTab === "data"} onClick={() => setInspectorTab("data")}>数据</button>
            <button role="tab" aria-selected={inspectorTab === "style"} onClick={() => setInspectorTab("style")}>样式</button>
            <button role="tab" aria-selected={inspectorTab === "sites"} onClick={() => setInspectorTab("sites")}>位点</button>
            <button role="tab" aria-selected={inspectorTab === "compare"} onClick={() => setInspectorTab("compare")}>比较</button>
          </div>
          <ComparisonPanel key={`compare-${projectGeneration.current}-${JSON.stringify(project.sites)}`} project={project}
            selectedIds={selectedIds} hidden={inspectorTab !== "compare"} onSelectionChange={setSelectedIds} />
          {inspectorTab === "compare" ? null : inspectorTab === "sites" ? <SitePanel key={`sites-${projectGeneration.current}-${JSON.stringify(project.sites)}`}
            project={project} busy={siteBusy} error={siteError} onApply={(keys) => void applySiteSelection(keys)} onRestore={restoreSiteSource} />
          : inspectorTab === "data" ? <SamplePanel key={selectedNode?.haplotype_id ?? "all"}
            project={project} onCompare={() => setInspectorTab("compare")}
            samples={samples} node={selectedNode} hidden={hiddenSamples} canFilter={canFilterSamples}
            pinned={Boolean(selectedNode && pinnedIds.has(selectedNode.haplotype_id))}
            onPin={() => { if (selectedNode) togglePinned(selectedNode.haplotype_id); }}
            onVisibility={changeSampleVisibility} /> : <Inspector
            selectedNode={selectedNode}
            selectedCount={selectedIds.length}
            groups={project.groups}
            styles={styles}
            nodeScale={
              selectedNode
                ? nodeScales[selectedNode.haplotype_id] ?? 1
                : 1
            }
            pinned={
              selectedNode
                ? pinnedIds.has(selectedNode.haplotype_id)
                : false
            }
            nodeSizeMode={nodeSizeMode}
            showSizeLegend={showSizeLegend}
            onNodeScaleChange={(value) => {
              if (!selectedNode) return;
              setNodeScales((current) => ({
                ...current,
                [selectedNode.haplotype_id]: value,
              }));
            }}
            onPinnedChange={() => {
              if (selectedNode) togglePinned(selectedNode.haplotype_id);
            }}
            onNodeSizeModeChange={changeNodeSizeMode}
            onShowSizeLegendChange={setShowSizeLegend}
            onStylesChange={setStyles}
          />}
        </div>
      </div>

      <footer className="status-bar">
        <span>
          {visibleCount}/{nodes.length} 个节点 · 启用 {samples.length - hiddenSamples.size}/{samples.length} 样本
        </span>
        <span className="status-message">{message}</span>
        <span>{Math.round(zoom * 100)}% · 数据仅在当前浏览器中处理</span>
      </footer>
    </div>
  );
}
