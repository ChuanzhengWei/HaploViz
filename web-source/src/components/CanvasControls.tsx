import { useEffect, useState } from "react";
import { validateCanvasSize } from "../lib/canvas";
import { LAYOUT_LABELS } from "../lib/layoutOptions";
import type { CanvasSize, LayoutAlgorithm, LayoutOptions } from "../types";

function LayoutParameter({ label, value, min, max, step, disabled = false, onChange }: {
  label: string; value: number; min: number; max: number; step: number; disabled?: boolean;
  onChange: (value: number) => void;
}) {
  const [draft, setDraft] = useState(String(value));
  const [error, setError] = useState("");
  useEffect(() => { setDraft(String(value)); setError(""); }, [value]);
  const apply = () => {
    const next = Number(draft);
    if (!draft.trim() || !Number.isFinite(next) || next < min || next > max) {
      setError(`${label}需为 ${min}–${max}`); return;
    }
    setError(""); if (next !== value) onChange(next);
  };
  return <div className="layout-parameter">
    <label>{label}<input aria-label={label} type="range" min={min} max={max} step={step}
      disabled={disabled} value={value} onChange={(e) => onChange(Number(e.target.value))} /></label>
    <input aria-label={`${label}数值`} type="number" min={min} max={max} step="any" value={draft}
      disabled={disabled} onChange={(e) => setDraft(e.target.value)} onBlur={apply}
      onKeyDown={(e) => { if (e.key === "Enter") { e.preventDefault(); e.currentTarget.blur(); } }} />
    {error && <span role="alert">{error}</span>}
  </div>;
}

export function CanvasControls({ size, pinnedCount, options, onOptionsChange, onRelaxAfterDragChange, onResize, onLayout, onGlobalLayout, onUnpin }: {
  size: CanvasSize; pinnedCount: number;
  options: LayoutOptions; onOptionsChange: (options: LayoutOptions) => void;
  onRelaxAfterDragChange: (enabled: boolean) => void;
  onGlobalLayout: () => void;
  onResize: (size: CanvasSize) => void; onLayout: () => void; onUnpin: () => void;
}) {
  const [width, setWidth] = useState(String(size.width));
  const [height, setHeight] = useState(String(size.height));
  const [error, setError] = useState("");
  return <form className="canvas-controls" onSubmit={(event) => {
    event.preventDefault();
    try {
      onResize(validateCanvasSize({ width: Number(width), height: Number(height) }));
      setError("");
    } catch (reason) { setError((reason as Error).message); }
  }}>
    <label>布局算法 <select aria-label="布局算法" value={options.algorithm}
      onChange={(e) => onOptionsChange({ ...options, algorithm: e.target.value as LayoutAlgorithm })}>
      {Object.entries(LAYOUT_LABELS).map(([value, label]) => <option key={value} value={value}>{label}</option>)}
    </select></label>
    <LayoutParameter label="分支间距" value={options.spacing} min={0} max={120} step={1}
      onChange={(spacing) => onOptionsChange({ ...options, spacing })} />
    <LayoutParameter label="布局疏密" value={options.spread} min={0.1} max={2} step={0.05}
      onChange={(spread) => onOptionsChange({ ...options, spread, angle: options.angle ?? options.spread })} />
    <LayoutParameter label="分支张角" value={options.angle ?? options.spread} min={0.1} max={2} step={0.05}
      disabled={options.algorithm === "stress" || options.algorithm === "force"}
      onChange={(angle) => onOptionsChange({ ...options, angle })} />
    <span className="controls-break" />
    <label title="松开后调整两步连接内及落点附近的节点；保留落点、固定节点和远处布局。可一次撤销。">
      <input type="checkbox" checked={options.relaxAfterDrag ?? true}
        onChange={(e) => onRelaxAfterDragChange(e.target.checked)} />拖动后局部优化
    </label>
    <label>宽度 <input aria-label="画布宽度" type="number" min="400" max="4000" step="1"
      value={width} onChange={(e) => setWidth(e.target.value)} /> px</label>
    <label>高度 <input aria-label="画布高度" type="number" min="400" max="4000" step="1"
      value={height} onChange={(e) => setHeight(e.target.value)} /> px</label>
    <button type="submit">应用尺寸并布局</button>
    <button type="button" onClick={onLayout}>按固定节点重新布局</button>
    <button type="button" onClick={onGlobalLayout}>全部重新布局（解除固定）</button>
    <span>已固定 {pinnedCount} 个</span>
    <button type="button" disabled={!pinnedCount} onClick={onUnpin}>取消全部固定</button>
    {error && <span role="alert">{error}</span>}
  </form>;
}
