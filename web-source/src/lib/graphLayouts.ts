import type { CanvasSize, LayoutOptions, NetworkEdge, NetworkNode, NodeSizeMode, Point } from "../types";
import { adaptiveLayout, nodeRadius } from "./layout";
import { DEFAULT_CANVAS } from "./canvas";
import { DEFAULT_LAYOUT } from "./layoutOptions";

type XY = Point[];

function adjacency(nodes: NetworkNode[], edges: NetworkEdge[]) {
  const index = new Map(nodes.map((n, i) => [n.haplotype_id, i]));
  const graph: { to: number; distance: number }[][] = nodes.map(() => []);
  for (const edge of edges) {
    const a = index.get(edge.source), b = index.get(edge.target);
    if (a === undefined || b === undefined || a === b) continue;
    graph[a].push({ to: b, distance: Math.max(1, edge.distance) });
    graph[b].push({ to: a, distance: Math.max(1, edge.distance) });
  }
  for (const list of graph) list.sort((a, b) => a.to - b.to);
  return graph;
}

// A spanning forest is used for placement only. No input edges are deleted.
function branchSeed(nodes: NetworkNode[], edges: NetworkEdge[], radii: number[], options: LayoutOptions): XY {
  const angleScale = options.algorithm === "stress" ? 1 : options.angle ?? options.spread;
  const graph = adjacency(nodes, edges);
  const result: XY = nodes.map(() => ({ x: 0, y: 0 }));
  const visited = new Set<number>();
  let componentOffset = 0;
  for (let start = 0; start < nodes.length; start++) {
    if (visited.has(start)) continue;
    const component = [start]; visited.add(start);
    for (let q = 0; q < component.length; q++) {
      for (const edge of graph[component[q]]) if (!visited.has(edge.to)) {
        visited.add(edge.to); component.push(edge.to);
      }
    }
    // Minimize graph eccentricity, then path-length sum: a layout center, not an ancestor.
    let root = start, best = Infinity;
    for (const candidate of component) {
      const dist = new Map([[candidate, 0]]), queue = [candidate];
      for (let q = 0; q < queue.length; q++) for (const e of graph[queue[q]]) {
        if (!dist.has(e.to)) { dist.set(e.to, dist.get(queue[q])! + 1); queue.push(e.to); }
      }
      const values = [...dist.values()];
      const score = Math.max(...values) * nodes.length * nodes.length + values.reduce((s, d) => s + d, 0);
      if (score < best || (score === best && nodes[candidate].n_samples > nodes[root].n_samples)) { root = candidate; best = score; }
    }
    const children: { to: number; distance: number }[][] = nodes.map(() => []);
    const order = [root], seen = new Set([root]);
    for (let q = 0; q < order.length; q++) for (const e of graph[order[q]]) if (!seen.has(e.to)) {
      seen.add(e.to); order.push(e.to); children[order[q]].push(e);
    }
    const mass = nodes.map((_, i) => 1 + (radii[i] + 14) / 25);
    for (let q = order.length - 1; q >= 0; q--) {
      const i = order[q];
      for (const e of children[i]) mass[i] += mass[e.to];
    }
    const headings = new Map<number, number>([[root, -Math.PI / 2]]);
    const rootHalfAngle = Math.PI * Math.min(1, angleScale);
    const sectors = new Map<number, [number, number]>([[root, [-rootHalfAngle, rootHalfAngle]]]);
    for (const i of order) {
      const list = children[i];
      const heading = headings.get(i)!;
      const fan = i === root ? rootHalfAngle * 2 : Math.min(Math.PI * 2 - 0.25,
        Math.PI * 2 * list.length / (list.length + 1) * angleScale);
      const [left, right] = options.algorithm === "equal-angle"
        ? [heading - fan / 2, heading + fan / 2] : sectors.get(i)!;
      const weights = list.map((e) => options.algorithm === "equal-angle" ? 1 : Math.pow(mass[e.to], 0.85));
      const total = weights.reduce((a, b) => a + b, 0);
      let cursor = left;
      list.forEach((e, j) => {
        const width = (right - left) * weights[j] / total;
        const angle = cursor + width / 2;
        const length = radii[i] + radii[e.to] +
          (options.spacing + 12 * Math.sqrt(e.distance)) * options.spread;
        result[e.to] = { x: result[i].x + length * Math.cos(angle), y: result[i].y + length * Math.sin(angle) };
        headings.set(e.to, angle);
        const childWidth = Math.min(Math.PI * 1.9, Math.min(Math.PI, width) * angleScale);
        sectors.set(e.to, [angle - childWidth / 2, angle + childWidth / 2]);
        cursor += width;
      });
    }
    const minX = Math.min(...component.map((i) => result[i].x - radii[i]));
    const maxX = Math.max(...component.map((i) => result[i].x + radii[i]));
    for (const i of component) result[i].x += componentOffset - minX;
    componentOffset += maxX - minX + options.spacing * options.spread * 3;
  }
  return result;
}

function fit(points: XY, radii: number[], canvas: CanvasSize): XY {
  if (!points.length) return [];
  // Choose the orientation that best uses the paper. Keep natural spacing:
  // the SVG camera scales the whole drawing (including pies), not just centers.
  const center = points.reduce((sum, p) => ({ x: sum.x + p.x / points.length, y: sum.y + p.y / points.length }), { x: 0, y: 0 });
  let rotated = points, best = -Infinity;
  for (let step = 0; step < 36; step++) {
    const angle = step * Math.PI / 36, c = Math.cos(angle), s = Math.sin(angle);
    const candidate = points.map((p) => ({ x: (p.x - center.x) * c - (p.y - center.y) * s,
      y: (p.x - center.x) * s + (p.y - center.y) * c }));
    const w = Math.max(...candidate.map((p, i) => p.x + radii[i])) - Math.min(...candidate.map((p, i) => p.x - radii[i]));
    const h = Math.max(...candidate.map((p, i) => p.y + radii[i])) - Math.min(...candidate.map((p, i) => p.y - radii[i]));
    const score = Math.min((canvas.width - 80) / Math.max(w, 1), (canvas.height - 80) / Math.max(h, 1));
    if (score > best) { best = score; rotated = candidate; }
  }
  return rotated.map((p) => ({ x: canvas.width / 2 + p.x, y: canvas.height / 2 + p.y }));
}

// Weighted SMACOF: solve the reduced graph Laplacian at every majorization step.
// Anchors are eliminated from the linear system, so arbitrary fixed positions are exact.
export function stressMajorize(initial: XY, distances: number[][], fixed: Map<number, Point>, iterations = 90): XY {
  const n = initial.length;
  if (n < 2) return initial.map((p, i) => ({ ...(fixed.get(i) ?? p) }));
  const anchors = new Map(fixed);
  if (!anchors.size) anchors.set(0, initial[0]); // Remove translation nullspace.
  const free = Array.from({ length: n }, (_, i) => i).filter((i) => !anchors.has(i));
  if (!free.length) return initial.map((p, i) => ({ ...(anchors.get(i) ?? p) }));
  const weights = distances.map((row, i) => row.map((d, j) => i === j ? 0 : 1 / Math.max(d * d, 1)));
  const diagonal = weights.map((row) => row.reduce((sum, w) => sum + w, 0));
  const lower = free.map(() => new Float64Array(free.length));
  for (let i = 0; i < free.length; i++) for (let j = 0; j <= i; j++) {
    let value = i === j ? diagonal[free[i]] : -weights[free[i]][free[j]];
    for (let k = 0; k < j; k++) value -= lower[i][k] * lower[j][k];
    lower[i][j] = i === j ? Math.sqrt(Math.max(value, 1e-14)) : value / lower[j][j];
  }
  const solve = (rhs: number[]) => {
    const out = new Float64Array(free.length);
    for (let i = 0; i < free.length; i++) {
      let v = rhs[i]; for (let j = 0; j < i; j++) v -= lower[i][j] * out[j];
      out[i] = v / lower[i][i];
    }
    for (let i = free.length - 1; i >= 0; i--) {
      let v = out[i]; for (let j = i + 1; j < free.length; j++) v -= lower[j][i] * out[j];
      out[i] = v / lower[i][i];
    }
    return out;
  };
  let points = initial.map((p, i) => ({ ...(anchors.get(i) ?? p) }));
  for (let step = 0; step < iterations; step++) {
    const rhsX: number[] = [], rhsY: number[] = [];
    for (const i of free) {
      let x = 0, y = 0;
      for (let j = 0; j < n; j++) if (i !== j) {
        let dx = points[i].x - points[j].x, dy = points[i].y - points[j].y;
        if (Math.hypot(dx, dy) < 1e-8) { dx = Math.cos(i + j * 1.618) * 1e-4; dy = Math.sin(i + j * 1.618) * 1e-4; }
        const b = weights[i][j] * distances[i][j] / Math.hypot(dx, dy);
        x += b * dx; y += b * dy;
        if (anchors.has(j)) { x += weights[i][j] * anchors.get(j)!.x; y += weights[i][j] * anchors.get(j)!.y; }
      }
      rhsX.push(x); rhsY.push(y);
    }
    const x = solve(rhsX), y = solve(rhsY);
    let movement = 0;
    const next = points.map((p) => ({ ...p }));
    free.forEach((i, k) => { movement = Math.max(movement, Math.hypot(x[k] - points[i].x, y[k] - points[i].y)); next[i] = { x: x[k], y: y[k] }; });
    points = next;
    if (movement < 0.02) break;
  }
  return points;
}

function pathDistances(nodes: NetworkNode[], edges: NetworkEdge[], radii: number[], options: LayoutOptions) {
  const graph = adjacency(nodes, edges), n = nodes.length;
  const d = nodes.map((_, i) => nodes.map((_, j) => i === j ? 0 : Infinity));
  graph.forEach((list, i) => list.forEach((e) => {
    d[i][e.to] = radii[i] + radii[e.to] + (options.spacing + 12 * e.distance) * options.spread;
  }));
  for (let k = 0; k < n; k++) for (let i = 0; i < n; i++) for (let j = 0; j < n; j++) {
    d[i][j] = Math.min(d[i][j], d[i][k] + d[k][j]);
  }
  let longest = 100;
  for (const row of d) for (const v of row) if (Number.isFinite(v)) longest = Math.max(longest, v);
  return d.map((row) => row.map((v) => Number.isFinite(v) ? v : longest * 1.5));
}

// Gentle final refinement: separate disks/label space without freeing anchors.
function separate(initial: XY, radii: number[], fixed: Map<number, Point>, gap: number): XY {
  const points = initial.map((p) => ({ ...p }));
  for (let step = 0; step < 160; step++) {
    let overlap = 0;
    for (let i = 0; i < points.length; i++) for (let j = i + 1; j < points.length; j++) {
      let dx = points[j].x - points[i].x, dy = points[j].y - points[i].y;
      let distance = Math.hypot(dx, dy);
      const minimum = radii[i] + radii[j] + gap;
      if (distance >= minimum || (fixed.has(i) && fixed.has(j))) continue;
      if (distance < 1e-6) { dx = Math.cos(i + j); dy = Math.sin(i + j); distance = 1; }
      const push = (minimum - distance) * 0.55;
      const moveI = fixed.has(i) ? 0 : fixed.has(j) ? 1 : 0.5;
      const moveJ = fixed.has(j) ? 0 : fixed.has(i) ? 1 : 0.5;
      points[i].x -= dx / distance * push * moveI; points[i].y -= dy / distance * push * moveI;
      points[j].x += dx / distance * push * moveJ; points[j].y += dy / distance * push * moveJ;
      overlap = Math.max(overlap, minimum - distance);
    }
    points.forEach((p, i) => {
      const anchor = fixed.get(i);
      if (anchor) { p.x = anchor.x; p.y = anchor.y; }
    });
    if (overlap < 0.1) break;
  }
  return points;
}

export function layoutNetwork(
  nodes: NetworkNode[], edges: NetworkEdge[], nodeScales: Record<string, number>,
  previous: Record<string, Point> = {}, pinnedIds: Set<string> = new Set(),
  sizeMode: NodeSizeMode = "linear-area", canvas: CanvasSize = DEFAULT_CANVAS,
  options: LayoutOptions = DEFAULT_LAYOUT,
): Record<string, Point> {
  if (!nodes.length) return {};
  if (options.algorithm === "force") return adaptiveLayout(nodes, edges, nodeScales, previous, pinnedIds, sizeMode, canvas, options);
  const radii = nodes.map((node) => nodeRadius(node, nodes, nodeScales[node.haplotype_id] ?? 1, sizeMode));
  const fixed = new Map<number, Point>();
  nodes.forEach((node, i) => { if (pinnedIds.has(node.haplotype_id) && previous[node.haplotype_id]) fixed.set(i, previous[node.haplotype_id]); });
  if (fixed.size === nodes.length) return Object.fromEntries(nodes.map((node, i) => [node.haplotype_id, { ...fixed.get(i)! }]));
  let points = fit(branchSeed(nodes, edges, radii, options), radii, canvas);
  if (fixed.size) {
    const seed = points;
    points = seed.map((p, i) => {
      if (fixed.has(i)) return { ...fixed.get(i)! };
      let x = 0, y = 0, total = 0;
      for (const [j, anchor] of fixed) {
        const weight = 1 / Math.max(100, Math.hypot(p.x - seed[j].x, p.y - seed[j].y) ** 2);
        x += (anchor.x - seed[j].x) * weight; y += (anchor.y - seed[j].y) * weight; total += weight;
      }
      return { x: p.x + x / total, y: p.y + y / total };
    });
  }
  if (options.algorithm === "stress") {
    points = stressMajorize(points, pathDistances(nodes, edges, radii, options), fixed);
    if (!fixed.size) points = fit(points, radii, canvas);
  }
  points = separate(points, radii, fixed, options.spacing * options.spread * 0.45);
  return Object.fromEntries(nodes.map((node, i) => [node.haplotype_id, points[i]]));
}
