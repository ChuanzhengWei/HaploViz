import type { LayoutOptions } from "../types";

export const DEFAULT_LAYOUT: LayoutOptions = { algorithm: "branch-weighted", spacing: 40, spread: 1, angle: 1, relaxAfterDrag: true };
export const LAYOUT_LABELS = {
  "equal-angle": "等角度分支", "branch-weighted": "按分支大小展开",
  stress: "整体均衡（Stress Majorization）", force: "自由力导向",
};
export function validateLayoutOptions(value: unknown): LayoutOptions {
  if (value === undefined) return { ...DEFAULT_LAYOUT };
  const v = value as LayoutOptions | null;
  if (v?.relaxAfterDrag !== undefined && typeof v.relaxAfterDrag !== "boolean") {
    throw new Error("拖动后局部优化设置必须为布尔值。");
  }
  if (!v || !Object.hasOwn(LAYOUT_LABELS, v.algorithm) ||
    !Number.isFinite(v.spacing) || v.spacing < 0 || v.spacing > 120 ||
    !Number.isFinite(v.spread) || v.spread < 0.1 || v.spread > 2 ||
    (v.angle !== undefined && (!Number.isFinite(v.angle) || v.angle < 0.1 || v.angle > 2))) {
    throw new Error("布局设置无效：间距需为 0–120，布局疏密和分支张角需为 0.1–2。");
  }
  return { algorithm: v.algorithm, spacing: v.spacing, spread: v.spread,
    relaxAfterDrag: v.relaxAfterDrag ?? true,
    ...(v.angle === undefined ? {} : { angle: v.angle }) };
}
