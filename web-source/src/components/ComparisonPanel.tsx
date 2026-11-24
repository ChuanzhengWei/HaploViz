import { useMemo, useState } from "react";
import type { HaploVizProject } from "../types";
import { COMPARISON_LABELS, compareGenotypes, comparisonTsv, genotypeSites } from "../lib/genotypeComparison";
import { nodeLabel } from "../lib/project";
import { downloadBlob } from "../lib/export";

export function ComparisonPanel({ project, selectedIds, hidden, onSelectionChange }: {
  project: HaploVizProject; selectedIds: string[]; hidden: boolean;
  onSelectionChange: (ids: string[]) => void;
}) {
  const input = useMemo(() => {
    try { return { sites: genotypeSites(project), error: "" }; }
    catch (reason) { return { sites: [], error: (reason as Error).message }; }
  }, [project]);
  const [siteKeys, setSiteKeys] = useState(() => new Set(input.sites.map((site) => site.site_key)));
  const [nodeQuery, setNodeQuery] = useState("");
  const [siteQuery, setSiteQuery] = useState("");
  const [onlyDifferent, setOnlyDifferent] = useState(false);
  const nodes = useMemo(() => selectedIds.flatMap((id) => {
    const node = project.haplotypes.find((node) => node.haplotype_id === id);
    return node ? [node] : [];
  }), [selectedIds, project]);
  const rows = useMemo(() => compareGenotypes(nodes, input.sites, siteKeys), [nodes, input.sites, siteKeys]);
  const differences = rows.filter((row) => row.status === "different").length;
  const unknown = rows.filter((row) => row.hasUnknown).length;
  const displayed = onlyDifferent ? rows.filter((row) => row.status === "different") : rows;
  const choices = project.haplotypes.filter((node) => `${nodeLabel(node)} ${node.haplotype_id}`.toLowerCase().includes(nodeQuery.trim().toLowerCase()));
  return <section hidden={hidden} className="sample-panel comparison-panel" aria-label="单倍型差异比较">
    <h2>单倍型差异比较</h2>
    <p className="control-note">勾选至少两个单倍型和要比较的位点。也可按住 Shift / Ctrl 在网络或左侧列表中多选。比较选择不改变网络计算结果。</p>
    {input.error ? <p role="alert">{input.error}</p> : <>
      <details className="comparison-picker" open>
        <summary>比较单倍型（已选 {nodes.length}）</summary>
        <input className="sample-search" aria-label="搜索比较单倍型" placeholder="搜索 H1、H2 或完整 ID" value={nodeQuery} onChange={(e) => setNodeQuery(e.target.value)} />
        <div className="sample-actions">
          <button type="button" onClick={() => onSelectionChange(project.haplotypes.map((node) => node.haplotype_id))}>全选单倍型</button>
          <button type="button" onClick={() => onSelectionChange([])}>清空单倍型</button>
        </div>
        <div className="comparison-node-list">{choices.map((node) => <label key={node.haplotype_id} title={node.haplotype_id}>
          <input type="checkbox" aria-label={`比较 ${nodeLabel(node)}`} checked={selectedIds.includes(node.haplotype_id)}
            onChange={(e) => onSelectionChange(e.target.checked ? [...selectedIds, node.haplotype_id] : selectedIds.filter((id) => id !== node.haplotype_id))} />
          {nodeLabel(node)}
        </label>)}</div>
        {!choices.length && <p>没有匹配的单倍型。</p>}
      </details>
      <details className="comparison-picker">
        <summary>参与比较的位点（{siteKeys.size}/{input.sites.length}）</summary>
        <input className="sample-search" aria-label="搜索比较位点" placeholder="搜索染色体或位置" value={siteQuery} onChange={(e) => setSiteQuery(e.target.value)} />
        <div className="sample-actions">
          <button type="button" onClick={() => setSiteKeys(new Set(input.sites.map((s) => s.site_key)))}>全选比较位点</button>
          <button type="button" onClick={() => setSiteKeys(new Set())}>清空比较位点</button>
        </div>
        <div className="comparison-site-list">{input.sites.filter((site) => site.site_key.toLowerCase().includes(siteQuery.trim().toLowerCase())).map((site) => <label key={site.site_key}>
          <input type="checkbox" aria-label={`比较位点 ${site.site_key}`} checked={siteKeys.has(site.site_key)} onChange={(e) => {
            const next = new Set(siteKeys); if (e.target.checked) next.add(site.site_key); else next.delete(site.site_key); setSiteKeys(next);
          }} />{site.chrom}:{site.pos} · {site.ref} → {site.alts.join(", ")}
        </label>)}</div>
      </details>
      <div className="comparison-result" role="status">
        {nodes.length < 2 ? "请选择至少两个单倍型。" : !siteKeys.size ? "请选择至少一个比较位点。" :
          `${nodes.length} 个单倍型 · ${rows.length} 个位点：${differences} 个不同，${rows.filter((row) => row.status === "same").length} 个相同，${unknown} 个含未知基因型。`}
      </div>
      <label className="comparison-filter"><input type="checkbox" checked={onlyDifferent} onChange={(e) => setOnlyDifferent(e.target.checked)} />仅显示差异位点</label>
      <p className="control-note">按未定相基因型比较，0/1 = 1/0。差异计数是位点数，不是突变步数。“不同”位点也可能同时含未知基因型。</p>
      {nodes.length >= 2 && rows.length > 0 && <>
        <div className="comparison-table-scroll" tabIndex={0} aria-label="可横向滚动的基因型比较表">
          <table className="comparison-table"><thead><tr><th>位点 / 判定</th>{nodes.map((node) => <th key={node.haplotype_id} title={node.haplotype_id}>{nodeLabel(node)}</th>)}</tr></thead>
            <tbody>{displayed.map((row) => <tr key={row.site.site_key} data-site-key={row.site.site_key} data-comparison={row.status} className={`comparison-${row.status}`}>
              <th scope="row"><strong>{row.site.chrom}:{row.site.pos}</strong><small>{row.site.ref} → {row.site.alts.join(", ")}</small>
                <span className="comparison-tag">{COMPARISON_LABELS[row.status]}{row.hasUnknown ? " · 含未知" : ""}</span></th>
              {row.cells.map((cell, index) => <td key={nodes[index].haplotype_id} data-call-status={cell.status} title={cell.reason}
                className={cell.status !== "called" ? "genotype-unknown" : ""}><strong>{cell.code}</strong><small>{cell.alleles}</small></td>)}
            </tr>)}</tbody>
          </table>
          {!displayed.length && <p className="control-note">所选范围内没有已确认的差异位点{unknown ? "，但仍有未知基因型。" : "。"}</p>}
        </div>
        <div className="sample-actions"><button type="button" disabled={!displayed.length} onClick={() => downloadBlob(new Blob([
          "\uFEFF" + comparisonTsv(nodes, displayed)], { type: "text/tab-separated-values;charset=utf-8" }), "haploviz-genotype-comparison.tsv")}>导出当前比较 TSV</button></div>
        <p className="control-note">导出当前显示位点、全部所选单倍型的编号、基因型、等位基因及比较状态。</p>
      </>}
    </>}
  </section>;
}
