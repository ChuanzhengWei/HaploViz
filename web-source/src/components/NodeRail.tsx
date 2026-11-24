import { Eye, EyeOff, Pin, PinOff, Search, X } from "lucide-react";
import { useMemo, useState } from "react";

import { nodeLabel } from "../lib/project";
import type { DisplayMode, NetworkNode } from "../types";

type NodeRailProps = {
  nodes: NetworkNode[];
  selectedIds: string[];
  hiddenIds: Set<string>;
  pinnedIds: Set<string>;
  displayMode: DisplayMode;
  onDisplayModeChange: (mode: DisplayMode) => void;
  onSelect: (id: string, additive: boolean) => void;
  onToggleVisibility: (id: string) => void;
  onTogglePin: (id: string) => void;
  onClose?: () => void;
};

export function NodeRail({
  nodes,
  selectedIds,
  hiddenIds,
  pinnedIds,
  displayMode,
  onDisplayModeChange,
  onSelect,
  onToggleVisibility,
  onTogglePin,
  onClose,
}: NodeRailProps) {
  const [query, setQuery] = useState("");
  const filtered = useMemo(() => {
    const normalized = query.trim().toLowerCase();
    if (!normalized) return nodes;
    return nodes.filter(
      (node) =>
        nodeLabel(node).toLowerCase().includes(normalized) ||
        node.haplotype_id.toLowerCase().includes(normalized),
    );
  }, [nodes, query]);

  return (
    <aside className="node-rail" aria-label="网络节点">
      <div className="panel-heading">
        <div>
          <h2>网络</h2>
          <span>{nodes.length} 个组合</span>
        </div>
        {onClose && (
          <button
            className="icon-button mobile-only"
            type="button"
            onClick={onClose}
            aria-label="关闭节点面板"
          >
            <X size={20} />
          </button>
        )}
      </div>
      <label className="search-field">
        <Search size={17} />
        <input
          value={query}
          onChange={(event) => setQuery(event.target.value)}
          placeholder="搜索节点"
        />
      </label>
      <div className="node-list" role="listbox" aria-multiselectable="true">
        {filtered.map((node) => {
          const selected = selectedIds.includes(node.haplotype_id);
          const hidden = hiddenIds.has(node.haplotype_id);
          const pinned = pinnedIds.has(node.haplotype_id);
          return (
            <div
              className={`node-row ${selected ? "is-selected" : ""}`}
              key={node.haplotype_id}
            >
              <button
                className="node-row-main"
                type="button"
                onClick={(event) =>
                  onSelect(node.haplotype_id, event.shiftKey || event.ctrlKey || event.metaKey)
                }
                role="option"
                aria-selected={selected}
              >
                <span
                  className="node-dot"
                  style={{ opacity: hidden ? 0.28 : 1 }}
                />
                <span>
                  <strong>
                    {nodeLabel(node)} ({node.n_samples})
                  </strong>
                  <small>{node.frequency.toLocaleString(undefined, {
                    style: "percent",
                    maximumFractionDigits: 2,
                  })}</small>
                </span>
              </button>
              <button
                className={`icon-button ${pinned ? "is-active" : ""}`}
                type="button"
                onClick={() => onTogglePin(node.haplotype_id)}
                aria-label={pinned ? "取消固定节点位置" : "固定节点位置"}
                title={pinned ? "取消固定节点位置" : "固定节点位置"}
              >
                {pinned ? <PinOff size={17} /> : <Pin size={17} />}
              </button>
              <button
                className="icon-button"
                type="button"
                onClick={() => onToggleVisibility(node.haplotype_id)}
                aria-label={hidden ? "显示节点" : "隐藏节点"}
                title={hidden ? "显示节点" : "隐藏节点"}
              >
                {hidden ? <EyeOff size={17} /> : <Eye size={17} />}
              </button>
            </div>
          );
        })}
      </div>
      <div className="rail-footer">
        <label>
          <span>单倍型范围</span>
          <select
            value={displayMode}
            onChange={(event) =>
              onDisplayModeChange(event.target.value as DisplayMode)
            }
          >
            <option value="default">默认主要组合</option>
            <option value="complete">全部组合</option>
          </select>
        </label>
        <p>
          固定节点后重新布局时位置不变；按住 Shift 或 Ctrl 可多选。
        </p>
      </div>
    </aside>
  );
}
