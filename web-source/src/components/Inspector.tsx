import { X } from "lucide-react";
import { useEffect, useState } from "react";

import { nodeLabel } from "../lib/project";
import type {
  EditorStyles,
  GroupInfo,
  NetworkNode,
  NodeSizeMode,
} from "../types";

type InspectorProps = {
  selectedNode?: NetworkNode;
  selectedCount: number;
  groups: GroupInfo[];
  styles: EditorStyles;
  nodeScale: number;
  pinned: boolean;
  nodeSizeMode: NodeSizeMode;
  showSizeLegend: boolean;
  onNodeScaleChange: (value: number) => void;
  onPinnedChange: () => void;
  onNodeSizeModeChange: (mode: NodeSizeMode) => void;
  onShowSizeLegendChange: (value: boolean) => void;
  onStylesChange: (styles: EditorStyles) => void;
  onClose?: () => void;
};

function TickUnits({ value, disabled, onChange }: { value: number; disabled: boolean; onChange: (value: number) => void }) {
  const [draft, setDraft] = useState(String(value));
  const [error, setError] = useState("");
  useEffect(() => { setDraft(String(value)); setError(""); }, [value, disabled]);
  const apply = () => {
    const next = Number(draft);
    if (!draft.trim() || !Number.isSafeInteger(next) || next < 1) { setError("请输入正整数。"); return; }
    setError(""); if (next !== value) onChange(next);
  };
  return <>
    <label className="select-control"><span>每条短线代表的差异数</span>
      <input aria-label="每条短线代表的差异数" type="number" min="1" step="1" value={draft} disabled={disabled}
        onChange={(event) => setDraft(event.target.value)} onBlur={apply}
        onKeyDown={(event) => { if (event.key === "Enter") { event.preventDefault(); event.currentTarget.blur(); } }} />
    </label>
    {error && <p role="alert">{error}</p>}
  </>;
}

function RangeControl({
  label,
  value,
  min,
  max,
  step,
  suffix,
  onChange,
}: {
  label: string;
  value: number;
  min: number;
  max: number;
  step: number;
  suffix?: string;
  onChange: (value: number) => void;
}) {
  return (
    <label className="range-control">
      <span>
        {label}
        <output>
          {value}
          {suffix}
        </output>
      </span>
      <input
        type="range"
        value={value}
        min={min}
        max={max}
        step={step}
        onChange={(event) => onChange(Number(event.target.value))}
      />
    </label>
  );
}

export function Inspector({
  selectedNode,
  selectedCount,
  groups,
  styles,
  nodeScale,
  pinned,
  nodeSizeMode,
  showSizeLegend,
  onNodeScaleChange,
  onPinnedChange,
  onNodeSizeModeChange,
  onShowSizeLegendChange,
  onStylesChange,
  onClose,
}: InspectorProps) {
  const update = <K extends keyof EditorStyles>(
    key: K,
    value: EditorStyles[K],
  ) => onStylesChange({ ...styles, [key]: value });

  return (
    <aside className="inspector" aria-label="样式检查器">
      <div className="panel-heading">
        <div>
          <h2>检查器</h2>
          <span>
            {selectedNode
              ? `已选 ${selectedCount} 个节点`
              : "选择节点后编辑"}
          </span>
        </div>
        {onClose && (
          <button
            className="icon-button mobile-only"
            type="button"
            onClick={onClose}
            aria-label="关闭检查器"
          >
            <X size={20} />
          </button>
        )}
      </div>
      <section className="inspector-section">
        <h3>连线差异标记</h3>
        <label className="select-control"><span>差异数量显示方式</span>
          <select aria-label="差异数量显示方式" value={styles.edgeDifferenceMode ?? "number"}
            onChange={(event) => update("edgeDifferenceMode", event.target.value as "number" | "ticks")}>
            <option value="number">数字</option><option value="ticks">短线</option>
          </select>
        </label>
        <TickUnits value={styles.variantsPerTick ?? 1} disabled={styles.edgeDifferenceMode !== "ticks"}
          onChange={(value) => update("variantsPerTick", value)} />
        <p className="control-note">沿用网络距离（等位基因拷贝替换次数），不等同于不同位点数。每条短线代表 2 时，距离 7 显示 3 条短线和 +1。空间不足时保留数字，可增大每条短线代表的数量。</p>
      </section>
      {selectedNode ? (
        <>
          <section className="inspector-section node-summary">
            <h3>
              {nodeLabel(selectedNode)} ({selectedNode.n_samples})
            </h3>
            <p>{selectedNode.haplotype_id}</p>
            <dl>
              <div>
                <dt>频率</dt>
                <dd>{selectedNode.frequency.toLocaleString(undefined, {
                  style: "percent",
                  maximumFractionDigits: 2,
                })}</dd>
              </div>
              <div>
                <dt>分组数</dt>
                <dd>{Object.keys(selectedNode.group_counts).length}</dd>
              </div>
            </dl>
          </section>
          <section className="inspector-section">
            <h3>节点</h3>
            <RangeControl
              label="节点比例"
              value={nodeScale}
              min={0.45}
              max={2}
              step={0.05}
              onChange={onNodeScaleChange}
            />
            <label className="toggle-row">
              <span>固定自动布局位置</span>
              <input
                type="checkbox"
                checked={pinned}
                onChange={onPinnedChange}
              />
            </label>
            <RangeControl
              label="边框宽度"
              value={styles.borderWidth}
              min={0}
              max={6}
              step={0.25}
              suffix=" px"
              onChange={(value) => update("borderWidth", value)}
            />
          </section>
        </>
      ) : (
        <div className="empty-inspector">
          点击画布中的节点或左侧节点列表，即可修改大小和查看分组构成。
        </div>
      )}
      <section className="inspector-section">
        <h3>样本数量编码</h3>
        <label className="select-control">
          <span>圆面积映射</span>
          <select
            value={nodeSizeMode}
            onChange={(event) =>
              onNodeSizeModeChange(event.target.value as NodeSizeMode)
            }
          >
            <option value="linear-area">面积 ∝ 样本数</option>
            <option value="sqrt-area">面积 ∝ √样本数</option>
            <option value="log-area">面积 ∝ log(样本数 + 1)</option>
            <option value="equal-area">所有节点等面积</option>
          </select>
        </label>
        <label className="toggle-row">
          <span>显示样本数量图例</span>
          <input
            type="checkbox"
            checked={showSizeLegend}
            onChange={(event) =>
              onShowSizeLegendChange(event.target.checked)
            }
          />
        </label>
        <p className="control-note">
          切换映射后会按新圆面积同步重新布局，手动节点比例继续叠加生效。
        </p>
      </section>
      <section className="inspector-section">
        <h3>标签</h3>
        <label className="toggle-row">
          <span>显示标签</span>
          <input
            type="checkbox"
            checked={styles.showLabels}
            onChange={(event) => update("showLabels", event.target.checked)}
          />
        </label>
        <RangeControl
          label="字号"
          value={styles.labelSize}
          min={8}
          max={28}
          step={1}
          suffix=" px"
          onChange={(value) => update("labelSize", value)}
        />
      </section>
      <section className="inspector-section">
        <h3>分组颜色</h3>
        <div className="color-list">
          {groups.map((group) => (
            <label key={group.name}>
              <span>{group.name}</span>
              <input
                type="color"
                value={styles.groupColors[group.name] ?? group.color}
                onChange={(event) =>
                  update("groupColors", {
                    ...styles.groupColors,
                    [group.name]: event.target.value,
                  })
                }
              />
            </label>
          ))}
        </div>
      </section>
      <section className="inspector-section">
        <h3>画布与连线</h3>
        <label className="color-control">
          <span>背景</span>
          <input
            type="color"
            value={styles.background}
            onChange={(event) => update("background", event.target.value)}
          />
        </label>
        <RangeControl
          label="连线宽度"
          value={styles.linkWidth}
          min={0.5}
          max={6}
          step={0.25}
          suffix=" px"
          onChange={(value) => update("linkWidth", value)}
        />
        <label className="toggle-row">
          <span>显示备选连线</span>
          <input
            type="checkbox"
            checked={styles.showAlternativeLinks}
            onChange={(event) =>
              update("showAlternativeLinks", event.target.checked)
            }
          />
        </label>
        <label className="toggle-row">
          <span>拖动时自动对齐</span>
          <input
            type="checkbox"
            checked={styles.snapAlignment}
            onChange={(event) =>
              update("snapAlignment", event.target.checked)
            }
          />
        </label>
      </section>
    </aside>
  );
}
