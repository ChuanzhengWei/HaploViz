import {
  forwardRef,
  useEffect,
  useImperativeHandle,
  useMemo,
  useRef,
  useState,
} from "react";
import { Focus, Minus, Pin, Plus } from "lucide-react";

import { arcPath } from "../lib/geometry";
import { edgeMarks } from "../lib/edgeMarks";
import {
  nodeRadius,
  sampleCountRadius,
  sizeLegendCounts,
} from "../lib/layout";
import { nodeLabel } from "../lib/project";
import type {
  AlignmentGuides,
  CanvasSize,
  EditorStyles,
  NetworkEdge,
  NetworkNode,
  NodeSizeMode,
  Point,
  ViewTransform,
} from "../types";


type SizeLegendBaseItem = {
  count: number;
  radius: number;
};

type GroupLegendItem = {
  name: string;
  x: number;
  y: number;
};

function sizeLegendWidth(
  items: SizeLegendBaseItem[],
  scale: number,
): number {
  const contentWidth = items.reduce(
    (width, item) => width + item.radius * scale * 2 + 22,
    16,
  );
  return Math.max(176, contentWidth + 2);
}

function createGroupLegend(groupNames: string[]): {
  items: GroupLegendItem[];
  width: number;
  height: number;
} | null {
  if (!groupNames.length) return null;
  const rowsPerColumn = 8;
  const columnCount = Math.ceil(groupNames.length / rowsPerColumn);
  const columnWidths = Array.from({ length: columnCount }, (_, column) => {
    const names = groupNames.slice(
      column * rowsPerColumn,
      (column + 1) * rowsPerColumn,
    );
    const longest = Math.max(...names.map((name) => name.length), 1);
    return Math.min(220, Math.max(116, longest * 7 + 38));
  });
  const columnOffsets = columnWidths.map((_, column) =>
    columnWidths
      .slice(0, column)
      .reduce((total, width) => total + width, 14),
  );
  const items = groupNames.map((name, index) => {
    const column = Math.floor(index / rowsPerColumn);
    const row = index % rowsPerColumn;
    return {
      name,
      x: columnOffsets[column],
      y: 14 + row * 24,
    };
  });
  return {
    items,
    width: columnWidths.reduce((total, width) => total + width, 28),
    height: Math.min(rowsPerColumn, groupNames.length) * 24 + 16,
  };
}

export type NetworkCanvasHandle = {
  fitToView: () => void;
  zoomIn: () => void;
  zoomOut: () => void;
};

type NetworkCanvasProps = {
  canvasSize: CanvasSize;
  nodes: NetworkNode[];
  edges: NetworkEdge[];
  alternatives: NetworkEdge[];
  groupOrder: string[];
  positions: Record<string, Point>;
  nodeScales: Record<string, number>;
  hiddenIds: Set<string>;
  pinnedIds: Set<string>;
  selectedIds: string[];
  sizeMode: NodeSizeMode;
  showSizeLegend: boolean;
  styles: EditorStyles;
  onSelect: (id: string, additive: boolean) => void;
  onClearSelection: () => void;
  onTransientPositions: (positions: Record<string, Point>) => void;
  onCommitPositions: (
    previous: Record<string, Point>,
    positions: Record<string, Point>,
    movedIds: string[],
  ) => void;
  onOpenInspector: (additive: boolean) => void;
  onZoomChange?: (scale: number) => void;
};

type DragState = {
  pointerId: number;
  movingIds: string[];
  startWorld: Point;
  initial: Record<string, Point>;
  latest: Record<string, Point>;
  moved: boolean;
};

type PanState = {
  pointerId: number;
  start: Point;
  initialView: ViewTransform;
  moved: boolean;
};

function samePositions(
  left: Record<string, Point>,
  right: Record<string, Point>,
): boolean {
  return Object.keys(left).every(
    (id) => left[id]?.x === right[id]?.x && left[id]?.y === right[id]?.y,
  );
}

function edgeLabelPosition(
  source: Point,
  target: Point,
  sourceRadius: number,
  targetRadius: number,
): Point {
  const dx = target.x - source.x;
  const dy = target.y - source.y;
  const distance = Math.max(Math.hypot(dx, dy), 0.001);
  const visible = Math.max(distance - sourceRadius - targetRadius, 0);
  const offset = sourceRadius + visible / 2;
  return {
    x: source.x + (dx / distance) * offset,
    y: source.y + (dy / distance) * offset,
  };
}

export const NetworkCanvas = forwardRef<
  NetworkCanvasHandle,
  NetworkCanvasProps
>(function NetworkCanvas(
  {
    canvasSize,
    nodes,
    edges,
    alternatives,
    groupOrder,
    positions,
    nodeScales,
    hiddenIds,
    pinnedIds,
    selectedIds,
    sizeMode,
    showSizeLegend,
    styles,
    onSelect,
    onClearSelection,
    onTransientPositions,
    onCommitPositions,
    onOpenInspector,
    onZoomChange,
  },
  forwardedRef,
) {
  const { width: CANVAS_WIDTH, height: CANVAS_HEIGHT } = canvasSize;
  const svgRef = useRef<SVGSVGElement>(null);
  const dragRef = useRef<DragState | null>(null);
  const panRef = useRef<PanState | null>(null);
  const [guides, setGuides] = useState<AlignmentGuides>({});
  const [view, setView] = useState<ViewTransform>({
    x: 0,
    y: 0,
    scale: 1,
  });
  const viewRef = useRef(view);
  viewRef.current = view;

  useEffect(() => {
    onZoomChange?.(view.scale);
  }, [onZoomChange, view.scale]);

  const visibleNodes = useMemo(
    () => nodes.filter((node) => !hiddenIds.has(node.haplotype_id) && node.n_samples > 0),
    [nodes, hiddenIds],
  );
  const visibleIds = useMemo(
    () => new Set(visibleNodes.map((node) => node.haplotype_id)),
    [visibleNodes],
  );
  const nodesById = useMemo(
    () => new Map(nodes.map((node) => [node.haplotype_id, node])),
    [nodes],
  );
  const sizeLegendBase = useMemo(() => {
    if (!visibleNodes.length) return null;
    const maximum = Math.max(
      ...visibleNodes.map((node) => node.n_samples),
      1,
    );
    const counts = sizeLegendCounts(visibleNodes);
    return counts.map((count) => ({
      count,
      radius: sampleCountRadius(
        count,
        maximum,
        visibleNodes.length,
        sizeMode,
      ),
    }));
  }, [sizeMode, visibleNodes]);
  const groupLegend = useMemo(
    () => {
      const base = createGroupLegend(groupOrder);
      if (styles.edgeDifferenceMode !== "ticks") return base ? { ...base, distanceY: null } : null;
      return { items: base?.items ?? [], width: Math.max(base?.width ?? 0, 260, 180 + String(styles.variantsPerTick ?? 1).length * 7),
        height: (base?.height ?? 0) + 54, distanceY: base?.height ?? 0 };
    },
    [groupOrder, styles.edgeDifferenceMode, styles.variantsPerTick],
  );
  const sizeLegend = useMemo(() => {
    if (!sizeLegendBase) return null;
    const items: Array<{ count: number; radius: number; x: number }> = [];
    let cursor = 16;
    for (const item of sizeLegendBase) {
      const radius = item.radius * view.scale;
      items.push({ count: item.count, radius, x: cursor + radius });
      cursor += radius * 2 + 22;
    }
    const maximumRadius = Math.max(...items.map((item) => item.radius), 14);
    return {
      items,
      width: Math.max(176, cursor + 2),
      y: CANVAS_HEIGHT - maximumRadius * 2 - 52,
      baseline: CANVAS_HEIGHT - 42,
    };
  }, [sizeLegendBase, view.scale, CANVAS_HEIGHT]);
  const denseLabelIds = useMemo(() => {
    if (visibleNodes.length <= 20) {
      return new Set(visibleNodes.map((node) => node.haplotype_id));
    }
    return new Set(
      [...visibleNodes]
        .sort(
          (left, right) =>
            right.n_samples - left.n_samples ||
            left.haplotype_id.localeCompare(right.haplotype_id),
        )
        .slice(0, 8)
        .map((node) => node.haplotype_id),
    );
  }, [visibleNodes]);

  const labelFontSize = styles.labelSize / Math.max(0.35, Math.min(1, view.scale));
  const labelOffsets = useMemo(() => {
    const labels = new Map<string, Point>();
    const boxes: { x: number; y: number; width: number; height: number }[] = [];
    const shown = visibleNodes.filter((n) => denseLabelIds.has(n.haplotype_id) || selectedIds.includes(n.haplotype_id))
      .sort((a, b) => b.n_samples - a.n_samples);
    for (const node of shown) {
      const pos = positions[node.haplotype_id]; if (!pos) continue;
      const radius = nodeRadius(node, visibleNodes, nodeScales[node.haplotype_id] ?? 1, sizeMode);
      const width = (`${nodeLabel(node)} (${node.n_samples})`.length + 1) * labelFontSize * 0.58;
      const height = labelFontSize * 1.35;
      const candidates = [
        { x: 0, y: radius + height }, { x: 0, y: -radius - height * 0.5 },
        { x: radius + width / 2 + 8, y: height / 3 }, { x: -radius - width / 2 - 8, y: height / 3 },
        { x: width / 3, y: radius + height * 2 }, { x: -width / 3, y: -radius - height },
      ];
      let best = candidates[0], bestCost = Infinity;
      for (const offset of candidates) {
        const box = { x: pos.x + offset.x - width / 2, y: pos.y + offset.y - height * 0.8, width, height };
        let cost = Math.hypot(offset.x, offset.y) * 0.01;
        for (const other of visibleNodes) {
          const p = positions[other.haplotype_id]; if (!p) continue;
          const r = nodeRadius(other, visibleNodes, nodeScales[other.haplotype_id] ?? 1, sizeMode) + 3;
          const dx = p.x - Math.max(box.x, Math.min(p.x, box.x + width));
          const dy = p.y - Math.max(box.y, Math.min(p.y, box.y + height));
          if (dx * dx + dy * dy < r * r) cost += 1000;
        }
        for (const prev of boxes) if (box.x < prev.x + prev.width && box.x + width > prev.x &&
          box.y < prev.y + prev.height && box.y + height > prev.y) cost += 2000;
        if (cost < bestCost) { bestCost = cost; best = offset; }
      }
      labels.set(node.haplotype_id, best);
      boxes.push({ x: pos.x + best.x - width / 2, y: pos.y + best.y - height * 0.8, width, height });
    }
    return labels;
  }, [visibleNodes, denseLabelIds, selectedIds, positions, nodeScales, sizeMode, labelFontSize]);

  const radiusFor = (id: string) => {
    const node = nodesById.get(id);
    return node
      ? nodeRadius(node, visibleNodes, nodeScales[id] ?? 1, sizeMode)
      : 20;
  };

  const fitToView = () => {
    if (!visibleNodes.length) return;
    const bounds = visibleNodes.reduce(
      (current, node) => {
        const point = positions[node.haplotype_id];
        const radius = radiusFor(node.haplotype_id) + styles.labelSize * 2.3;
        if (!point) return current;
        return {
          minX: Math.min(current.minX, point.x - radius),
          maxX: Math.max(current.maxX, point.x + radius),
          minY: Math.min(current.minY, point.y - radius),
          maxY: Math.max(current.maxY, point.y + radius),
        };
      },
      {
        minX: Number.POSITIVE_INFINITY,
        maxX: Number.NEGATIVE_INFINITY,
        minY: Number.POSITIVE_INFINITY,
        maxY: Number.NEGATIVE_INFINITY,
      },
    );
    const width = Math.max(bounds.maxX - bounds.minX, 1);
    const height = Math.max(bounds.maxY - bounds.minY, 1);
    if (CANVAS_WIDTH < CANVAS_HEIGHT * 0.8) {
      // On portrait paper, put legends above/below the network instead of
      // reserving most of its already narrow width for a side column.
      const top = groupLegend ? groupLegend.height + 48 : 30;
      let scale = Math.min(2.2, (CANVAS_WIDTH - 70) / width);
      let bottom = 30;
      if (showSizeLegend && sizeLegendBase) {
        const radii = sizeLegendBase.reduce((sum, item) => sum + item.radius, 0);
        scale = Math.min(scale, (CANVAS_WIDTH - 60 - sizeLegendBase.length * 22 - 18) / (2 * radii));
      }
      for (let i = 0; i < 8; i++) {
        bottom = showSizeLegend && sizeLegendBase
          ? Math.max(...sizeLegendBase.map((item) => item.radius)) * scale * 2 + 80 : 30;
        scale = Math.min(scale, Math.max(60, CANVAS_HEIGHT - top - bottom - 40) / height);
      }
      setView({
        x: CANVAS_WIDTH / 2 - ((bounds.minX + bounds.maxX) / 2) * scale,
        y: top + (CANVAS_HEIGHT - top - bottom) / 2 - ((bounds.minY + bounds.maxY) / 2) * scale,
        scale,
      });
      return;
    }
    let scale = Math.min(2.2, (CANVAS_WIDTH - 100) / width, (CANVAS_HEIGHT - 100) / height);
    let legendReserve = 0;
    for (let iteration = 0; iteration < 6; iteration += 1) {
      legendReserve =
        Math.min(
          Math.max(
            showSizeLegend && sizeLegendBase
              ? sizeLegendWidth(sizeLegendBase, scale) + 42
              : 0,
            groupLegend ? groupLegend.width + 42 : 0,
          ),
          CANVAS_WIDTH * 0.62,
        );
      const availableWidth = CANVAS_WIDTH - legendReserve - 70;
      const nextScale = Math.min(2.2, availableWidth / width, (CANVAS_HEIGHT - 100) / height);
      if (Math.abs(nextScale - scale) < 0.001) {
        scale = nextScale;
        break;
      }
      scale = nextScale;
    }
    const centerX = (bounds.minX + bounds.maxX) / 2;
    const centerY = (bounds.minY + bounds.maxY) / 2;
    const targetCenterX =
      legendReserve + (CANVAS_WIDTH - legendReserve) / 2;
    setView({
      x: targetCenterX - centerX * scale,
      y: CANVAS_HEIGHT / 2 - centerY * scale,
      scale,
    });
  };

  const zoomAtCenter = (factor: number) => {
    setView((current) => {
      const nextScale = Math.min(4, Math.max(0.25, current.scale * factor));
      const worldX = (CANVAS_WIDTH / 2 - current.x) / current.scale;
      const worldY = (CANVAS_HEIGHT / 2 - current.y) / current.scale;
      return {
        scale: nextScale,
        x: CANVAS_WIDTH / 2 - worldX * nextScale,
        y: CANVAS_HEIGHT / 2 - worldY * nextScale,
      };
    });
  };

  useImperativeHandle(
    forwardedRef,
    () => ({
      fitToView,
      zoomIn: () => zoomAtCenter(1.2),
      zoomOut: () => zoomAtCenter(1 / 1.2),
    }),
    [
      positions,
      visibleNodes,
      styles.labelSize,
      nodeScales,
      sizeMode,
      showSizeLegend,
      sizeLegendBase,
      groupLegend,
      CANVAS_WIDTH,
      CANVAS_HEIGHT,
    ],
  );

  useEffect(() => {
    const svg = svgRef.current;
    if (!svg) return;
    const onWheel = (event: WheelEvent) => {
      event.preventDefault();
      const point = new DOMPoint(event.clientX, event.clientY).matrixTransform(svg.getScreenCTM()!.inverse());
      const pointerX = point.x;
      const pointerY = point.y;
      setView((current) => {
        const factor = event.deltaY < 0 ? 1.12 : 1 / 1.12;
        const nextScale = Math.min(
          4,
          Math.max(0.25, current.scale * factor),
        );
        const worldX = (pointerX - current.x) / current.scale;
        const worldY = (pointerY - current.y) / current.scale;
        return {
          scale: nextScale,
          x: pointerX - worldX * nextScale,
          y: pointerY - worldY * nextScale,
        };
      });
    };
    svg.addEventListener("wheel", onWheel, { passive: false });
    return () => svg.removeEventListener("wheel", onWheel);
  }, []);

  const clientToCanvas = (clientX: number, clientY: number): Point => {
    const point = new DOMPoint(clientX, clientY).matrixTransform(svgRef.current!.getScreenCTM()!.inverse());
    return { x: point.x, y: point.y };
  };

  const clientToWorld = (clientX: number, clientY: number): Point => {
    const canvas = clientToCanvas(clientX, clientY);
    const current = viewRef.current;
    return {
      x: (canvas.x - current.x) / current.scale,
      y: (canvas.y - current.y) / current.scale,
    };
  };

  const beginNodeDrag = (
    event: React.PointerEvent<SVGGElement>,
    nodeId: string,
  ) => {
    event.stopPropagation();
    event.currentTarget.setPointerCapture(event.pointerId);
    const additive = event.shiftKey || event.ctrlKey || event.metaKey;
    onSelect(nodeId, additive);
    const movingIds = selectedIds.includes(nodeId)
      ? selectedIds
      : additive
        ? [...selectedIds, nodeId]
        : [nodeId];
    dragRef.current = {
      pointerId: event.pointerId,
      movingIds,
      startWorld: clientToWorld(event.clientX, event.clientY),
      initial: structuredClone(positions),
      latest: structuredClone(positions),
      moved: false,
    };
  };

  const moveNode = (event: React.PointerEvent<SVGGElement>) => {
    const drag = dragRef.current;
    if (!drag || drag.pointerId !== event.pointerId) return;
    const currentWorld = clientToWorld(event.clientX, event.clientY);
    let deltaX = currentWorld.x - drag.startWorld.x;
    let deltaY = currentWorld.y - drag.startWorld.y;
    if (Math.hypot(deltaX, deltaY) > 1.5) drag.moved = true;

    const anchorId = drag.movingIds[0];
    const anchor = drag.initial[anchorId];
    const nextGuides: AlignmentGuides = {};
    if (styles.snapAlignment) {
      const threshold = 10 / viewRef.current.scale;
      let bestX = threshold;
      let bestY = threshold;
      for (const node of visibleNodes) {
        if (drag.movingIds.includes(node.haplotype_id)) continue;
        const candidate = drag.initial[node.haplotype_id];
        if (!candidate) continue;
        const xDifference = Math.abs(anchor.x + deltaX - candidate.x);
        const yDifference = Math.abs(anchor.y + deltaY - candidate.y);
        if (xDifference < bestX) {
          bestX = xDifference;
          deltaX = candidate.x - anchor.x;
          nextGuides.x = candidate.x;
        }
        if (yDifference < bestY) {
          bestY = yDifference;
          deltaY = candidate.y - anchor.y;
          nextGuides.y = candidate.y;
        }
      }
    }
    setGuides(nextGuides);
    const next = {
      ...drag.initial,
      ...Object.fromEntries(
        drag.movingIds.map((id) => [
          id,
          {
            x: drag.initial[id].x + deltaX,
            y: drag.initial[id].y + deltaY,
          },
        ]),
      ),
    };
    drag.latest = next;
    onTransientPositions(next);
  };

  const endNodeDrag = (event: React.PointerEvent<SVGGElement>) => {
    const drag = dragRef.current;
    if (!drag || drag.pointerId !== event.pointerId) return;
    event.currentTarget.releasePointerCapture(event.pointerId);
    if (drag.moved && !samePositions(drag.initial, drag.latest)) {
      onCommitPositions(drag.initial, drag.latest, drag.movingIds);
    } else if (!drag.moved) {
      onOpenInspector(event.shiftKey || event.ctrlKey || event.metaKey);
    }
    dragRef.current = null;
    setGuides({});
  };

  const beginPan = (event: React.PointerEvent<SVGRectElement>) => {
    event.currentTarget.setPointerCapture(event.pointerId);
    panRef.current = {
      pointerId: event.pointerId,
      start: clientToCanvas(event.clientX, event.clientY),
      initialView: viewRef.current,
      moved: false,
    };
  };

  const movePan = (event: React.PointerEvent<SVGRectElement>) => {
    const pan = panRef.current;
    if (!pan || pan.pointerId !== event.pointerId) return;
    const current = clientToCanvas(event.clientX, event.clientY);
    const dx = current.x - pan.start.x;
    const dy = current.y - pan.start.y;
    if (Math.hypot(dx, dy) > 2) pan.moved = true;
    setView({
      ...pan.initialView,
      x: pan.initialView.x + dx,
      y: pan.initialView.y + dy,
    });
  };

  const endPan = (event: React.PointerEvent<SVGRectElement>) => {
    const pan = panRef.current;
    if (!pan || pan.pointerId !== event.pointerId) return;
    event.currentTarget.releasePointerCapture(event.pointerId);
    if (!pan.moved) onClearSelection();
    panRef.current = null;
  };

  const renderEdge = (edge: NetworkEdge, alternative = false) => {
    if (!visibleIds.has(edge.source) || !visibleIds.has(edge.target)) return null;
    const source = positions[edge.source];
    const target = positions[edge.target];
    if (!source || !target) return null;
    const label = edgeLabelPosition(
      source,
      target,
      radiusFor(edge.source),
      radiusFor(edge.target),
    );
    const showEdgeLabel =
      styles.edgeDifferenceMode === "ticks" ||
      visibleNodes.length <= 20 ||
      selectedIds.includes(edge.source) ||
      selectedIds.includes(edge.target);
    const ticks = styles.edgeDifferenceMode === "ticks"
      ? edgeMarks(source, target, radiusFor(edge.source), radiusFor(edge.target), edge.distance, styles.variantsPerTick ?? 1, view.scale)
      : null;
    const color = alternative ? styles.alternativeColor : styles.linkColor;
    const numberScale = ticks?.fallback ? view.scale : 1;
    return (
      <g
        className={`network-edge ${alternative ? "is-alternative" : ""}`}
        data-source={edge.source}
        data-target={edge.target}
        data-distance={edge.distance}
        data-mark-mode={ticks ? ticks.fallback ? "number-fallback" : "ticks" : "number"}
        key={`${alternative ? "a" : "b"}-${edge.source}-${edge.target}`}
      >
        <title>{`网络距离：${edge.distance}`}{ticks ? ticks.fallback
          ? "；短线空间不足，临时显示数字，可增大每条短线代表的差异数。"
          : `；每条短线代表 ${styles.variantsPerTick ?? 1}，${ticks.marks.length} 条短线，余数 ${ticks.remainder}。` : ""}</title>
        <line
          x1={source.x}
          y1={source.y}
          x2={target.x}
          y2={target.y}
          stroke={alternative ? styles.alternativeColor : styles.linkColor}
          strokeWidth={alternative ? styles.linkWidth * 0.8 : styles.linkWidth}
          strokeDasharray={alternative ? "8 7" : undefined}
          vectorEffect="non-scaling-stroke"
        />
        {showEdgeLabel && (!ticks || ticks.fallback) && (
          <>
            <rect
              x={label.x - 15 / numberScale}
              y={label.y - 12 / numberScale}
              width={30 / numberScale}
              height={24 / numberScale}
              rx={4 / numberScale}
              fill={styles.background}
              opacity={0.94}
            />
            <text
              className="edge-distance-number"
              x={label.x}
              y={label.y + 5 / numberScale}
              textAnchor="middle"
              fontSize={14 / numberScale}
              fill={
                alternative ? styles.alternativeColor : styles.labelColor
              }
            >
              {edge.distance}
            </text>
          </>
        )}
        {ticks && !ticks.fallback && <g className="edge-tick-marks" data-units={styles.variantsPerTick ?? 1} data-remainder={ticks.remainder}>
          {ticks.marks.map((mark, index) => <line key={index} className="edge-difference-tick"
            x1={mark.start.x} y1={mark.start.y} x2={mark.end.x} y2={mark.end.y}
            stroke={color} strokeWidth={Math.min(styles.linkWidth, 1.5)} vectorEffect="non-scaling-stroke" />)}
          {ticks.remainderPosition && <g className="edge-distance-remainder">
            <rect x={ticks.remainderPosition.x - ((String(ticks.remainder).length + 1) * 4 + 4) / view.scale}
              y={ticks.remainderPosition.y - 9 / view.scale} width={((String(ticks.remainder).length + 1) * 8 + 8) / view.scale}
              height={18 / view.scale} fill={styles.background} opacity={0.94} rx={3 / view.scale} />
            <text x={ticks.remainderPosition.x} y={ticks.remainderPosition.y + 4 / view.scale} fontSize={12 / view.scale}
              textAnchor="middle" fill={alternative ? styles.alternativeColor : styles.labelColor}>+{ticks.remainder}</text>
          </g>}
        </g>}
      </g>
    );
  };

  return (
    <div className="canvas-shell">
      <svg
        id="network-svg"
        ref={svgRef}
        className="network-canvas"
        viewBox={`0 0 ${CANVAS_WIDTH} ${CANVAS_HEIGHT}`}
        role="img"
        aria-label={`单倍型网络，当前显示 ${visibleNodes.length} 个节点`}
        width={CANVAS_WIDTH}
        height={CANVAS_HEIGHT}
      >
        <rect
          className="canvas-hit-area"
          x={0}
          y={0}
          width={CANVAS_WIDTH}
          height={CANVAS_HEIGHT}
          fill={styles.background}
          onPointerDown={beginPan}
          onPointerMove={movePan}
          onPointerUp={endPan}
          onPointerCancel={endPan}
        />
        <g
          className="network-viewport"
          transform={`translate(${view.x} ${view.y}) scale(${view.scale})`}
        >
          {styles.showAlternativeLinks &&
            alternatives
              .filter((edge) => edge.distance >= 1 && edge.distance <= 2)
              .map((edge) => renderEdge(edge, true))}
          {edges.map((edge) => renderEdge(edge))}
          {guides.x !== undefined && (
            <line
              className="alignment-guide"
              x1={guides.x}
              x2={guides.x}
              y1={-1000}
              y2={1600}
            />
          )}
          {guides.y !== undefined && (
            <line
              className="alignment-guide"
              x1={-1000}
              x2={2000}
              y1={guides.y}
              y2={guides.y}
            />
          )}
          {visibleNodes.map((node) => {
            const point = positions[node.haplotype_id];
            if (!point) return null;
            const radius = radiusFor(node.haplotype_id);
            const selected = selectedIds.includes(node.haplotype_id);
            const pinned = pinnedIds.has(node.haplotype_id);
            let startAngle = 0;
            return (
              <g
                key={node.haplotype_id}
                data-node-id={node.haplotype_id}
                className={`network-node ${selected ? "is-selected" : ""}`}
                transform={`translate(${point.x} ${point.y})`}
                onPointerDown={(event) =>
                  beginNodeDrag(event, node.haplotype_id)
                }
                onPointerMove={moveNode}
                onPointerUp={endNodeDrag}
                onPointerCancel={endNodeDrag}
                tabIndex={0}
                role="button"
                aria-label={`${nodeLabel(node)}，${node.n_samples} 个样本${
                  pinned ? "，位置已固定" : ""
                }`}
                onKeyDown={(event) => {
                  if (event.key === "Enter" || event.key === " ") {
                    event.preventDefault();
                    const additive = event.shiftKey || event.ctrlKey || event.metaKey;
                    onSelect(node.haplotype_id, additive);
                    onOpenInspector(additive);
                  }
                }}
              >
                <circle
                  className="node-hit-area"
                  r={Math.max(radius + 8, 26)}
                  fill="transparent"
                />
                {groupOrder.map((group) => {
                  const count = node.group_counts[group] ?? 0;
                  if (!count) return null;
                  const endAngle =
                    startAngle + (count / node.n_samples) * 360;
                  const path = arcPath(0, 0, radius, startAngle, endAngle);
                  startAngle = endAngle;
                  return (
                    <path
                      key={group}
                      d={path}
                      fill={styles.groupColors[group] ?? "#9D9DA1"}
                      stroke={styles.borderColor}
                      strokeWidth={0.45}
                      vectorEffect="non-scaling-stroke"
                    >
                      <title>
                        {group}: {count}
                      </title>
                    </path>
                  );
                })}
                <circle
                  className="node-outline"
                  r={radius}
                  fill="none"
                  stroke={styles.borderColor}
                  strokeWidth={styles.borderWidth}
                  vectorEffect="non-scaling-stroke"
                />
                {pinned && (
                  <g
                    className="node-pin"
                    transform={`translate(${radius * 0.55} ${-radius * 0.55})`}
                    pointerEvents="none"
                  >
                    <circle
                      r={10}
                      fill={styles.background}
                      stroke={styles.borderColor}
                      strokeWidth={1}
                      vectorEffect="non-scaling-stroke"
                    />
                    <Pin
                      x={-6}
                      y={-6}
                      width={12}
                      height={12}
                      color="#267a78"
                      strokeWidth={2.4}
                    />
                    <title>位置已固定</title>
                  </g>
                )}
                {selected && (
                  <circle
                    className="selection-ring"
                    r={radius + 7}
                    fill="none"
                    stroke="#267a78"
                    strokeWidth={2}
                    strokeDasharray="5 4"
                    vectorEffect="non-scaling-stroke"
                  />
                )}
                {styles.showLabels &&
                  (denseLabelIds.has(node.haplotype_id) || selected) && (
                  <text
                    className="node-label"
                    x={labelOffsets.get(node.haplotype_id)?.x ?? 0}
                    y={labelOffsets.get(node.haplotype_id)?.y ?? radius + labelFontSize + 12}
                    textAnchor="middle"
                    fontSize={labelFontSize}
                    fontWeight={styles.labelWeight}
                    fill={styles.labelColor}
                  >
                    {nodeLabel(node)} ({node.n_samples})
                  </text>
                )}
              </g>
            );
          })}
        </g>
        {showSizeLegend && sizeLegend && (
          <g
            className="size-legend"
            aria-label="样本数量图例"
            pointerEvents="none"
          >
            <rect
              x={18}
              y={sizeLegend.y}
              width={sizeLegend.width}
              height={CANVAS_HEIGHT - sizeLegend.y - 12}
              rx={10}
              fill={styles.background}
              fillOpacity={0.94}
              stroke={styles.borderColor}
              strokeOpacity={0.25}
              vectorEffect="non-scaling-stroke"
            />
            {sizeLegend.items.map((item) => (
              <g key={item.count}>
                <circle
                  cx={18 + item.x}
                  cy={sizeLegend.baseline - item.radius}
                  r={item.radius}
                  fill="none"
                  stroke={styles.borderColor}
                  strokeWidth={1.5}
                  vectorEffect="non-scaling-stroke"
                />
                <text
                  x={18 + item.x}
                  y={sizeLegend.baseline + 20}
                  textAnchor="middle"
                  fontSize={12}
                  fill={styles.labelColor}
                >
                  {item.count}
                </text>
              </g>
            ))}
          </g>
        )}
        {groupLegend && (
          <g
            className="group-legend"
            aria-label="分组颜色图例"
            pointerEvents="none"
          >
            <rect
              x={18}
              y={18}
              width={groupLegend.width}
              height={groupLegend.height}
              rx={10}
              fill={styles.background}
              fillOpacity={0.94}
              stroke={styles.borderColor}
              strokeOpacity={0.25}
              vectorEffect="non-scaling-stroke"
            />
            {groupLegend.items.map((item) => (
              <g
                key={item.name}
                transform={`translate(${18 + item.x} ${18 + item.y})`}
              >
                <rect
                  width={14}
                  height={14}
                  rx={2}
                  fill={styles.groupColors[item.name] ?? "#9D9DA1"}
                  stroke={styles.borderColor}
                  strokeOpacity={0.5}
                  vectorEffect="non-scaling-stroke"
                >
                  <title>{item.name}</title>
                </rect>
                <text
                  x={22}
                  y={11.5}
                  fontSize={12}
                  fill={styles.labelColor}
                >
                  {item.name}
                </text>
              </g>
            ))}
            {groupLegend.distanceY !== null && <g className="edge-mark-legend" transform={`translate(32 ${18 + groupLegend.distanceY + 17})`}>
              <line x1={0} y1={0} x2={24} y2={0} stroke={styles.linkColor} strokeWidth={1.5} />
              <line x1={12} y1={-5} x2={12} y2={5} stroke={styles.linkColor} strokeWidth={1.5} />
              <text x={34} y={4} fontSize={11} fill={styles.labelColor}>每短线 = {styles.variantsPerTick ?? 1} 个差异</text>
              <text x={0} y={24} fontSize={10} fill={styles.labelColor}>+r 表示余数；空间不足显示数字</text>
            </g>}
          </g>
        )}
      </svg>
      <div className="zoom-controls" aria-label="缩放控制">
        <button type="button" onClick={() => zoomAtCenter(1.2)} aria-label="放大">
          <Plus size={19} />
        </button>
        <button
          type="button"
          onClick={() => zoomAtCenter(1 / 1.2)}
          aria-label="缩小"
        >
          <Minus size={19} />
        </button>
        <button type="button" onClick={fitToView} aria-label="适应画布">
          <Focus size={19} />
        </button>
      </div>
      <div className="canvas-hint">
        拖动节点 · 拖动画布 · 滚轮缩放 · Shift 多选
      </div>
    </div>
  );
});
