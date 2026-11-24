import { DEFAULT_CANVAS } from "./canvas";
import {
  forceCenter,
  forceCollide,
  forceLink,
  forceManyBody,
  forceSimulation,
  forceX,
  forceY,
  type SimulationLinkDatum,
  type SimulationNodeDatum,
} from "d3-force";

import type {
  CanvasSize,
  LayoutOptions,
  NetworkEdge,
  NetworkNode,
  NodeSizeMode,
  Point,
} from "../types";

type LayoutNode = SimulationNodeDatum & {
  id: string;
  radius: number;
  pinned: boolean;
};

type LayoutLink = SimulationLinkDatum<LayoutNode> & {
  distance: number;
};


function seededRandom(seed = 4122026): () => number {
  let state = seed >>> 0;
  return () => {
    state = (1664525 * state + 1013904223) >>> 0;
    return state / 4294967296;
  };
}

export function nodeRadius(
  node: NetworkNode,
  nodes: NetworkNode[],
  scale = 1,
  mode: NodeSizeMode = "linear-area",
): number {
  const maximum = Math.max(...nodes.map((item) => item.n_samples), 1);
  return sampleCountRadius(node.n_samples, maximum, nodes.length, mode) * scale;
}

export function sampleCountRadius(
  count: number,
  maximum: number,
  nodeCount: number,
  mode: NodeSizeMode,
): number {
  const dense = nodeCount > 24;
  const minimumRadius = dense ? 7 : 14;
  const maximumRadius = dense ? 58 : 72;
  const ratio = Math.max(0, count) / Math.max(maximum, 1);
  let areaRatio = ratio;
  if (mode === "sqrt-area") areaRatio = Math.sqrt(ratio);
  if (mode === "log-area") {
    areaRatio = Math.log1p(Math.max(0, count)) / Math.log1p(maximum);
  }
  if (mode === "equal-area") areaRatio = 1;
  return Math.max(minimumRadius, maximumRadius * Math.sqrt(areaRatio));
}

function niceFloor(value: number): number {
  if (value <= 1) return 1;
  const magnitude = 10 ** Math.floor(Math.log10(value));
  const normalized = value / magnitude;
  const multiplier = normalized >= 5 ? 5 : normalized >= 2 ? 2 : 1;
  return Math.max(1, multiplier * magnitude);
}

export function sizeLegendCounts(nodes: NetworkNode[]): number[] {
  if (!nodes.length) return [];
  // Four integer reference counts even when fewer than four samples are observed.
  const maximum = Math.max(...nodes.map((node) => node.n_samples), 4);
  const counts = new Set([
    niceFloor(maximum / 100),
    niceFloor(maximum / 10),
    niceFloor(maximum / 2),
    maximum,
  ]);
  for (let count = 1; counts.size < 4; count++) counts.add(count);
  return [...counts].sort((left, right) => left - right);
}

export function adaptiveLayout(
  nodes: NetworkNode[],
  edges: NetworkEdge[],
  nodeScales: Record<string, number>,
  previous: Record<string, Point> = {},
  pinnedIds: Set<string> = new Set(),
  sizeMode: NodeSizeMode = "linear-area",
  canvas: CanvasSize = DEFAULT_CANVAS,
  options?: LayoutOptions,
): Record<string, Point> {
  const { width: WIDTH, height: HEIGHT } = canvas;
  if (!nodes.length) return {};
  if (nodes.length === 1) {
    const id = nodes[0].haplotype_id;
    return {
      [id]:
        pinnedIds.has(id) && previous[id]
          ? previous[id]
          : { x: WIDTH / 2, y: HEIGHT / 2 },
    };
  }

  const layoutNodes: LayoutNode[] = nodes.map((node, index) => {
    const angle = (index / nodes.length) * Math.PI * 2;
    const prior = previous[node.haplotype_id];
    const pinned = pinnedIds.has(node.haplotype_id) && Boolean(prior);
    const x =
      prior?.x ?? WIDTH / 2 + Math.cos(angle) * Math.min(260, nodes.length * 9);
    const y =
      prior?.y ?? HEIGHT / 2 + Math.sin(angle) * Math.min(220, nodes.length * 8);
    return {
      id: node.haplotype_id,
      radius: nodeRadius(
        node,
        nodes,
        nodeScales[node.haplotype_id] ?? 1,
        sizeMode,
      ),
      pinned,
      x,
      y,
      fx: pinned ? x : undefined,
      fy: pinned ? y : undefined,
    };
  });
  const byId = new Map(layoutNodes.map((node) => [node.id, node]));
  const dense = nodes.length > 24;
  const links: LayoutLink[] = edges
    .filter((edge) => byId.has(edge.source) && byId.has(edge.target))
    .map((edge) => ({
      source: edge.source,
      target: edge.target,
      distance: edge.distance,
    }));

  const simulation = forceSimulation(layoutNodes)
    .randomSource(seededRandom())
    .force(
      "link",
      forceLink<LayoutNode, LayoutLink>(links)
        .id((node) => node.id)
        .distance((edge) => {
          const source = edge.source as LayoutNode;
          const target = edge.target as LayoutNode;
          return source.radius + target.radius + ((options?.spacing ?? (dense ? 10 : 34)) +
            edge.distance * (dense ? 7 : 16)) * (options?.spread ?? 1);
        })
        .strength(dense ? 0.86 : 0.7),
    )
    .force("charge", forceManyBody().strength((dense ? -75 : -520) * (options?.spread ?? 1)))
    .force(
      "collision",
      forceCollide<LayoutNode>()
        .radius((node) => node.radius + (options ? options.spacing * options.spread * 0.225 : (dense ? 8 : 24)))
        .strength(0.95)
        .iterations(3),
    )
    .force("center", pinnedIds.size ? null : forceCenter(WIDTH / 2, HEIGHT / 2))
    .force("x", forceX(WIDTH / 2).strength(0.025 * Math.min(2, HEIGHT / WIDTH)))
    .force("y", forceY(HEIGHT / 2).strength(0.025 * Math.min(2, WIDTH / HEIGHT)))
    .stop();

  for (let index = 0; index < (dense ? 600 : 300); index += 1) {
    simulation.tick();
    // Bounds participate throughout the simulation so collision forces can respond.
    for (const node of layoutNodes) {
      if (node.pinned) continue;
      const pad = node.radius + 36;
      node.x = Math.max(pad, Math.min(WIDTH - pad, node.x ?? WIDTH / 2));
      node.y = Math.max(pad, Math.min(HEIGHT - pad, node.y ?? HEIGHT / 2));
    }
  }
  simulation.stop();

  const raw = Object.fromEntries(
    layoutNodes.map((node) => [
      node.id,
      {
        x: node.x ?? WIDTH / 2,
        y: node.y ?? HEIGHT / 2,
      },
    ]),
  );
  return raw;
}

export function normalizePositions(
  positions: Record<string, Point>,
  nodes: NetworkNode[],
  _nodeScales: Record<string, number>,
  canvas: CanvasSize = DEFAULT_CANVAS,
): Record<string, Point> {
  const { width: WIDTH, height: HEIGHT } = canvas;
  if (!nodes.length) return positions;
  const xs = nodes.map((node) => positions[node.haplotype_id]?.x ?? WIDTH / 2);
  const ys = nodes.map((node) => positions[node.haplotype_id]?.y ?? HEIGHT / 2);
  const minX = Math.min(...xs);
  const maxX = Math.max(...xs);
  const minY = Math.min(...ys);
  const maxY = Math.max(...ys);
  const centerX = (minX + maxX) / 2;
  const centerY = (minY + maxY) / 2;
  return Object.fromEntries(
    nodes.map((node) => {
      const point = positions[node.haplotype_id] ?? {
        x: WIDTH / 2,
        y: HEIGHT / 2,
      };
      return [
        node.haplotype_id,
        {
          x: WIDTH / 2 + (point.x - centerX),
          y: HEIGHT / 2 + (point.y - centerY),
        },
      ];
    }),
  );
}

export function alignNodes(
  positions: Record<string, Point>,
  selected: string[],
  direction: "horizontal" | "vertical",
): Record<string, Point> {
  if (selected.length < 2) return positions;
  const average =
    selected.reduce(
      (sum, id) =>
        sum + (direction === "horizontal" ? positions[id].y : positions[id].x),
      0,
    ) / selected.length;
  return {
    ...positions,
    ...Object.fromEntries(
      selected.map((id) => [
        id,
        direction === "horizontal"
          ? { ...positions[id], y: average }
          : { ...positions[id], x: average },
      ]),
    ),
  };
}

export function distributeNodes(
  positions: Record<string, Point>,
  selected: string[],
  direction: "horizontal" | "vertical",
): Record<string, Point> {
  if (selected.length < 3) return positions;
  const axis = direction === "horizontal" ? "x" : "y";
  const ordered = [...selected].sort(
    (left, right) => positions[left][axis] - positions[right][axis],
  );
  const start = positions[ordered[0]][axis];
  const end = positions[ordered[ordered.length - 1]][axis];
  const step = (end - start) / (ordered.length - 1);
  const updates = Object.fromEntries(
    ordered.map((id, index) => [
      id,
      { ...positions[id], [axis]: start + step * index },
    ]),
  );
  return { ...positions, ...updates };
}
