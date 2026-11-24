import { useMemo, useState } from "react";
import type { HaploVizProject } from "../types";
import { siteInputs, type ProjectSite } from "../lib/siteSelection";

export function SitePanel({ project, busy, error, onApply, onRestore }: {
  project: HaploVizProject; busy: boolean; error: string;
  onApply: (keys: string[]) => void; onRestore: () => void;
}) {
  const capability = useMemo(() => {
    try { return { input: siteInputs(project), error: "" }; }
    catch (reason) { return { input: null, error: (reason as Error).message }; }
  }, [project]);
  const currentKeys = useMemo(() => Array.isArray(project.sites)
    ? (project.sites as ProjectSite[]).map((site) => site.site_key) : [], [project]);
  const [selected, setSelected] = useState(() => new Set(currentKeys));
  const [query, setQuery] = useState("");
  const sites = capability.input?.sites ?? [];
  const matched = sites.filter((site) => `${site.site_key} ${site.id ?? ""}`.toLowerCase().includes(query.trim().toLowerCase()));
  const dirty = selected.size !== currentKeys.length || currentKeys.some((key) => !selected.has(key));
  return <section className="sample-panel site-panel" aria-label="位点选择">
    <h2>选择位点</h2>
    <p>勾选参与单倍型计算的位点，然后重新计算网络。</p>
    <div className="site-result" aria-live="polite">
      当前 {project.summary.n_selected_sites ?? currentKeys.length} 个位点 · {project.summary.n_haplotypes ?? project.haplotypes.length} 个组合<br />
      纳入 {project.summary.n_included_samples ?? 0} / {project.summary.n_samples ?? 0} 个样本 · 排除 {project.summary.n_excluded_samples ?? 0}
    </div>
    {capability.error ? <p role="alert">{capability.error}</p> : <>
      <p className="control-note">使用原项目全部样本，在所选位点上重新判断缺失（允许最多 {capability.input!.maxMissing} 个缺失位点）。原先被排除的样本可能重新纳入。样本显示开关不参与计算。</p>
      <input className="sample-search" aria-label="搜索位点" placeholder="搜索染色体、位置或位点 ID" value={query}
        onChange={(event) => setQuery(event.target.value)} />
      <div className="sample-actions">
        <button type="button" disabled={busy} onClick={() => setSelected(new Set(sites.map((s) => s.site_key)))}>全选位点</button>
        <button type="button" disabled={busy} onClick={() => setSelected(new Set())}>清空选择</button>
        <button type="button" disabled={busy} onClick={() => setSelected(new Set(currentKeys))}>撤回未应用选择</button>
      </div>
      <p aria-live="polite">已勾选 {selected.size}/{sites.length} 个位点{dirty ? " · 尚未应用" : " · 与当前结果一致"}</p>
      <div className="site-list">
        {matched.map((site) => <label className="site-row" key={site.site_key}>
          <input type="checkbox" aria-label={site.site_key} checked={selected.has(site.site_key)} disabled={busy}
            onChange={(event) => { const next = new Set(selected); if (event.target.checked) next.add(site.site_key); else next.delete(site.site_key); setSelected(next); }} />
          <span><strong>{site.chrom}:{site.pos}</strong><small>{site.ref} → {site.alts.join(", ")}</small></span>
        </label>)}
        {!matched.length && <p>没有匹配的位点。</p>}
      </div>
      {!selected.size && <p className="control-note">至少选择一个位点后才能重新计算。</p>}
      <p className="control-note">重算会重新编号组合，并重置节点位置、固定状态和布局撤销记录；保留画布、样式和样本显示设置。重算结果可导出为完整项目。</p>
      <div className="sample-actions site-apply">
        <button className="primary" type="button" disabled={busy || !selected.size || !dirty} onClick={() => onApply([...selected])}>
          {busy ? "正在重新计算…" : "按所选位点重新计算"}
        </button>
        <button type="button" disabled={busy || !project.site_recalculation} onClick={onRestore}>恢复原始项目位点</button>
      </div>
    </>}
    {error && <p role="alert">{error}</p>}
  </section>;
}
