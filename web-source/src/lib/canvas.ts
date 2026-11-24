import type { CanvasSize } from "../types";

export const DEFAULT_CANVAS: CanvasSize = { width: 1000, height: 680 };
export const MIN_CANVAS_SIZE = 400;
export const MAX_CANVAS_SIZE = 4000;

export function validateCanvasSize(value: unknown): CanvasSize {
  if (value === undefined) return { ...DEFAULT_CANVAS };
  const size = value as CanvasSize | null;
  if (!size || ![size.width, size.height].every((n) =>
    Number.isInteger(n) && n >= MIN_CANVAS_SIZE && n <= MAX_CANVAS_SIZE)) {
    throw new Error("画布宽度和高度必须是 400–4000 px 的整数。");
  }
  return { width: size.width, height: size.height };
}
