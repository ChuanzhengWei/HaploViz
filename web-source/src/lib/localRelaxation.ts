import { forceCollide, forceLink, forceSimulation, forceX, forceY,
  type SimulationNodeDatum, type SimulationLinkDatum } from "d3-force";
import type { LayoutOptions, NetworkEdge, NetworkNode, NodeSizeMode, Point } from "../types";
import { nodeRadius } from "./layout";

type Particle = SimulationNodeDatum & { id: string; radius: number; origin: Point; movable: boolean; hop: number };
type Link = SimulationLinkDatum<Particle> & { length: number };
const length = (a: Point, b: Point) => Math.hypot(a.x - b.x, a.y - b.y);

/** Relax a dropped neighborhood, without re-seeding or fitting the whole drawing.
 * Dropped nodes, pins, and everything beyond two graph steps are hard anchors.
 * Nearby disks at the drop destination participate even across components.
 * Springs retain the pre-drag lengths (including the chosen mutation scaling).
 */
export function relaxAfterDrag(
  nodes: NetworkNode[], edges: NetworkEdge[], previous: Record<string, Point>,
  dropped: Record<string, Point>, movedIds: string[], pinnedIds: Set<string>,
  nodeScales: Record<string, number>, sizeMode: NodeSizeMode, options: LayoutOptions,
): { positions: Record<string, Point>; adjustedCount: number; remainingOverlaps: number } {
  const positions = Object.fromEntries(Object.entries(dropped).map(([id, p]) => [id, { ...p }]));
  const valid = nodes.filter(n => previous[n.haplotype_id] && dropped[n.haplotype_id]);
  const ids = new Set(valid.map(n => n.haplotype_id));
  const moved = new Set(movedIds.filter(id => ids.has(id) && length(previous[id], dropped[id]) > 0.01));
  if (!moved.size || options.relaxAfterDrag === false) return { positions, adjustedCount: 0, remainingOverlaps: 0 };
  const radii = new Map(valid.map(n => [n.haplotype_id, nodeRadius(n, nodes, nodeScales[n.haplotype_id] ?? 1, sizeMode)]));
  const gap = Math.max(4, options.spacing * options.spread * 0.25);
  const graph = new Map(valid.map(n => [n.haplotype_id, [] as string[]]));
  const links = edges.filter(e => ids.has(e.source) && ids.has(e.target) && e.source !== e.target);
  for (const e of links) { graph.get(e.source)!.push(e.target); graph.get(e.target)!.push(e.source); }
  const hops = new Map([...moved].map(id => [id, 0]));
  const queue = [...moved];
  for (let q = 0; q < queue.length; q++) {
    const id = queue[q], hop = hops.get(id)!;
    if (hop >= 2 || (pinnedIds.has(id) && !moved.has(id))) continue;
    for (const neighbor of graph.get(id)!) if (!hops.has(neighbor)) {
      hops.set(neighbor, hop + 1); queue.push(neighbor);
    }
  }
  // Only the destination matters: do not disturb unrelated nodes along the drag path.
  for (const id of ids) if (!hops.has(id)) {
    for (const anchor of moved) if (length(dropped[id], dropped[anchor]) < radii.get(id)! + radii.get(anchor)! + gap + 48) {
      hops.set(id, 2); break;
    }
  }
  const particles: Particle[] = valid.map(n => {
    const id = n.haplotype_id, p = dropped[id];
    const movable = hops.has(id) && !moved.has(id) && !pinnedIds.has(id);
    return { id, radius: radii.get(id)!, origin: p, movable, hop: hops.get(id) ?? 3,
      x: p.x, y: p.y, fx: movable ? undefined : p.x, fy: movable ? undefined : p.y };
  });
  const byId = new Map(particles.map(p => [p.id, p]));
  const springs: Link[] = links.filter(e => byId.get(e.source)!.movable || byId.get(e.target)!.movable)
    .map(e => ({ source: e.source, target: e.target,
      length: Math.max(length(previous[e.source], previous[e.target]), radii.get(e.source)! + radii.get(e.target)! + gap) }));
  let seed = 4122026;
  const simulation = forceSimulation(particles).randomSource(() => {
    seed = (1664525 * seed + 1013904223) >>> 0; return seed / 4294967296;
  }).force("spring", forceLink<Particle, Link>(springs).id(p => p.id).distance(e => e.length).strength(0.45))
    .force("collision", forceCollide<Particle>(p => p.radius + gap / 2).iterations(3).strength(1))
    .force("memoryX", forceX<Particle>(p => p.origin.x).strength(p => p.hop === 1 ? 0.035 : 0.16))
    .force("memoryY", forceY<Particle>(p => p.origin.y).strength(p => p.hop === 1 ? 0.035 : 0.16))
    .velocityDecay(0.5).stop();
  for (let tick = 0; tick < 180; tick++) simulation.tick();
  simulation.stop();

  // Resolve disks against immovable anchors explicitly; forceCollide alone splits
  // corrections with fixed particles, whose half of the correction is discarded.
  for (let pass = 0; pass < 100; pass++) {
    let maximum = 0;
    for (let i = 0; i < particles.length; i++) for (let j = i + 1; j < particles.length; j++) {
      const a = particles[i], b = particles[j];
      if (!a.movable && !b.movable) continue;
      let dx = b.x! - a.x!, dy = b.y! - a.y!, d = Math.hypot(dx, dy);
      const overlap = a.radius + b.radius + gap - d;
      if (overlap <= 0) continue;
      maximum = Math.max(maximum, overlap);
      if (d < 1e-8) { dx = Math.cos(i * 37 + j * 73); dy = Math.sin(i * 37 + j * 73); d = 1; }
      const share = a.movable && b.movable ? 0.5 : 1;
      const push = overlap * 0.8 * share;
      if (a.movable) { a.x! -= dx / d * push; a.y! -= dy / d * push; }
      if (b.movable) { b.x! += dx / d * push; b.y! += dy / d * push; }
    }
    if (maximum < 0.1) break;
  }
  let adjustedCount = 0, remainingOverlaps = 0;
  for (const p of particles) if (p.movable && Number.isFinite(p.x) && Number.isFinite(p.y)) {
    positions[p.id] = { x: p.x!, y: p.y! };
    if (length(positions[p.id], dropped[p.id]) > 0.1) adjustedCount++;
  }
  for (let i = 0; i < particles.length; i++) for (let j = i + 1; j < particles.length; j++) {
    const a = particles[i], b = particles[j];
    if (!(a.movable || b.movable || moved.has(a.id) || moved.has(b.id))) continue;
    if (length(positions[a.id], positions[b.id]) < a.radius + b.radius - 0.5) remainingOverlaps++;
  }
  return { positions, adjustedCount, remainingOverlaps };
}
