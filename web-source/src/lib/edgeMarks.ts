import type { Point } from "../types";

export type EdgeMarkLayout = {
  fallback: boolean;
  marks: Array<{ start: Point; end: Point }>;
  remainder: number;
  remainderPosition?: Point;
};

// Units are exactly the edge's existing network distance, never a new distance metric.
export function edgeMarks(source: Point, target: Point, sourceRadius: number, targetRadius: number,
  distance: number, units: number, scale: number): EdgeMarkLayout {
  const empty: EdgeMarkLayout = { fallback: true, marks: [], remainder: 0 };
  if (!Number.isSafeInteger(distance) || distance < 0 || !Number.isSafeInteger(units) || units < 1 ||
    !Number.isFinite(scale) || scale <= 0) return empty;
  const dx = target.x - source.x, dy = target.y - source.y, length = Math.hypot(dx, dy);
  if (!Number.isFinite(length) || length <= 0) return empty;
  const ux = dx / length, uy = dy / length;
  const count = Math.floor(distance / units), remainder = distance % units;
  const visible = length - sourceRadius - targetRadius;
  const available = visible - 8 / scale;
  const textWidth = remainder ? (String(remainder).length + 1) * 8 + 8 : 0;
  const textSpan = remainder ? (Math.abs(ux) * textWidth + Math.abs(uy) * 18) / scale : 0;
  const gapToText = remainder && count ? 8 / scale : 0;
  const minimum = Math.max(0, count - 1) * 3 / scale + textSpan + gapToText;
  // Do not round counts, truncate marks or paint an unreadable block on short edges.
  if (available < minimum || available < 4 / scale || count > 1000) return empty;
  const gap = count > 1 ? Math.min(8 / scale, (available - textSpan - gapToText) / (count - 1)) : 0;
  const span = Math.max(0, count - 1) * gap;
  const groupSpan = span + textSpan + gapToText;
  const middle = sourceRadius + visible / 2;
  const along = (offset: number): Point => ({ x: source.x + ux * offset, y: source.y + uy * offset });
  const start = middle - groupSpan / 2;
  const marks = Array.from({ length: count }, (_, index) => {
    const p = along(start + index * gap), half = 5 / scale;
    return { start: { x: p.x - uy * half, y: p.y + ux * half }, end: { x: p.x + uy * half, y: p.y - ux * half } };
  });
  return { fallback: false, marks, remainder,
    ...(remainder ? { remainderPosition: along(start + span + gapToText + textSpan / 2) } : {}) };
}
