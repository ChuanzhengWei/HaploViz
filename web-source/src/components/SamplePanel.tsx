import { useMemo, useState } from "react";
import type { HaploVizProject, NetworkNode } from "../types";
import { GenotypeDetails } from "./GenotypeDetails";
import type { SampleRow } from "../lib/samples";
import { samplesTsv } from "../lib/samples";
import { downloadBlob } from "../lib/export";

export function SamplePanel({ project, samples, node, hidden, canFilter, pinned, onPin, onVisibility, onCompare }: {
  project: HaploVizProject; onCompare: () => void;
  samples: SampleRow[]; node?: NetworkNode; hidden: Set<string>; canFilter: boolean;
  pinned: boolean; onPin: () => void;
  onVisibility: (ids: string[], visible: boolean) => void;
}) {
  const [scope, setScope] = useState("selected");
  const [query, setQuery] = useState("");
  const [group, setGroup] = useState("");
  const [page, setPage] = useState(0);
  const scoped = useMemo(() => scope === "all" ? samples
    : samples.filter((row) => row.haplotype_id === node?.haplotype_id), [samples, scope, node?.haplotype_id]);
  const groups = useMemo(() => [...new Set(samples.map((row) => row.group))].sort(), [samples]);
  const matched = useMemo(() => scoped.filter((row) =>
    (!group || row.group === group) && row.sample_id.toLowerCase().includes(query.toLowerCase())), [scoped, group, query]);
  const pageCount = Math.max(1, Math.ceil(matched.length / 50));
  const currentPage = Math.min(page, pageCount - 1);
  const pageRows = matched.slice(currentPage * 50, (currentPage + 1) * 50);
  const counts = useMemo(() => {
    const result = new Map<string, { total: number; enabled: number }>();
    for (const row of scoped) {
      const count = result.get(row.group) ?? { total: 0, enabled: 0 };
      count.total++; if (!hidden.has(row.sample_id)) count.enabled++;
      result.set(row.group, count);
    }
    return [...result];
  }, [scoped, hidden]);
  return <section className="sample-panel" aria-label="样本与分组">
    <h2>{node ? node.display_label : "样本与分组"}</h2>
    {node && <>
      <p className="sample-node-id">{node.haplotype_id}</p>
      <p>当前启用 {node.n_samples} 个样本 · 频率 {(100 * node.frequency).toFixed(2)}%</p>
      <button onClick={onPin} type="button">{pinned ? "取消固定此节点" : "固定此节点位置"}</button>
    </>}
    {node && <GenotypeDetails project={project} node={node} onCompare={onCompare} />}
    <p className="control-note">拖动饼图到目标位置后固定，再重新布局。支持 Shift / Ctrl 多选后批量固定。</p>
    <label className="select-control">样本范围
      <select aria-label="样本范围" value={scope} onChange={(e) => { setScope(e.target.value); setPage(0); }}>
        <option value="selected">当前选中单倍型</option><option value="all">全部单倍型</option>
      </select>
    </label>
    <p className="control-note">分组计数：当前启用 / 原始样本</p>
    <div className="sample-group-summary">{counts.map(([name, count]) =>
      <span key={name}>{name || "未提供分组"}：{count.enabled}/{count.total}</span>)}</div>
    <label className="select-control">筛选分组
      <select aria-label="筛选分组" value={group} onChange={(e) => { setGroup(e.target.value); setPage(0); }}>
        <option value="">全部分组</option>{groups.filter(Boolean).map((name) => <option key={name}>{name}</option>)}
      </select>
    </label>
    <input className="sample-search" aria-label="搜索样本" placeholder="搜索样本 ID"
      value={query} onChange={(e) => { setQuery(e.target.value); setPage(0); }} />
    <div className="sample-actions">
      <button disabled={!canFilter || !matched.length} onClick={() => onVisibility(matched.map((r) => r.sample_id), true)}>显示筛选样本</button>
      <button disabled={!canFilter || !matched.length} onClick={() => onVisibility(matched.map((r) => r.sample_id), false)}>隐藏筛选样本</button>
      <button disabled={!canFilter || !hidden.size} onClick={() => onVisibility(samples.map((r) => r.sample_id), true)}>恢复全部样本</button>
      <button disabled={!matched.length} onClick={() => downloadBlob(new Blob(["\uFEFF" + samplesTsv(matched, hidden)],
        { type: "text/tab-separated-values;charset=utf-8" }), `${scope === "selected" && node ? node.haplotype_id : "all"}.samples.tsv`)}>导出样本与分组 TSV</button>
    </div>
    <p className="control-note">匹配 {matched.length} 个，导出全部匹配行（含隐藏状态）。勾选仅更新显示人数和饼图，不修改原始归属。频率分母为全部单倍型中启用的样本数。</p>
    {!canFilter && <p role="status">项目缺少完整的样本分组，样本筛选不可用；可查看和导出已有信息。</p>}
    <table className="sample-table"><thead><tr><th>显示</th><th>样本</th><th>分组</th></tr></thead>
      <tbody>{pageRows.map((row) => <tr key={row.sample_id}>
        <td><input aria-label={`显示样本 ${row.sample_id}`} type="checkbox" disabled={!canFilter}
          checked={!hidden.has(row.sample_id)} onChange={(e) => onVisibility([row.sample_id], e.target.checked)} /></td>
        <td title={row.haplotype_label}>{row.sample_id}</td><td>{row.group || "—"}</td>
      </tr>)}</tbody></table>
    {!matched.length && <p>没有匹配样本。可选择其他单倍型或切换至全部单倍型。</p>}
    <div className="sample-pagination">
      <button disabled={!currentPage} onClick={() => setPage(currentPage - 1)}>上一页</button>
      <span>{currentPage + 1}/{pageCount}</span>
      <button disabled={currentPage + 1 >= pageCount} onClick={() => setPage(currentPage + 1)}>下一页</button>
    </div>
  </section>;
}
