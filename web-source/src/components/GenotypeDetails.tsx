import { useMemo, useState } from "react";
import type { HaploVizProject, NetworkNode } from "../types";
import { compareGenotypes, comparisonTsv, genotypeSites } from "../lib/genotypeComparison";
import { downloadBlob } from "../lib/export";

export function GenotypeDetails({ project, node, onCompare }: {
  project: HaploVizProject; node: NetworkNode; onCompare: () => void;
}) {
  const [query, setQuery] = useState("");
  const result = useMemo(() => {
    try {
      const sites = genotypeSites(project);
      return { rows: compareGenotypes([node], sites, new Set(sites.map((site) => site.site_key))), error: "" };
    } catch (reason) { return { rows: [], error: (reason as Error).message }; }
  }, [project, node]);
  const rows = result.rows.filter((row) => row.site.site_key.toLowerCase().includes(query.trim().toLowerCase()));
  return <details className="genotype-details" open>
    <summary>逐位点基因型（{result.rows.length}）</summary>
    {result.error ? <p role="alert">{result.error}</p> : <>
      <p className="control-note">上行为未定相基因型编号，下行为对应等位基因。0 = REF，1、2… = ALT。</p>
      <input className="sample-search" aria-label="搜索基因型位点" placeholder="搜索染色体或位置" value={query} onChange={(e) => setQuery(e.target.value)} />
      <div className="genotype-table-scroll">
        <table className="genotype-table" aria-label="单倍型位点基因型"><thead><tr><th>位点 / REF → ALT</th><th>基因型</th></tr></thead>
          <tbody>{rows.map((row) => <tr key={row.site.site_key} data-site-key={row.site.site_key}>
            <td><strong>{row.site.chrom}:{row.site.pos}</strong><small>{row.site.ref} → {row.site.alts.join(", ")}</small></td>
            <td title={row.cells[0].reason} className={row.hasUnknown ? "genotype-unknown" : ""}>
              <strong>{row.cells[0].code}</strong><small>{row.cells[0].alleles}</small>
            </td>
          </tr>)}</tbody>
        </table>
        {!rows.length && <p>没有匹配的位点。</p>}
      </div>
      <div className="sample-actions">
        <button type="button" onClick={onCompare}>比较单倍型差异</button>
        <button type="button" disabled={!rows.length} onClick={() => downloadBlob(new Blob(["\uFEFF" + comparisonTsv([node], rows)],
          { type: "text/tab-separated-values;charset=utf-8" }), `${node.haplotype_id}.genotypes.tsv`)}>导出当前基因型 TSV</button>
      </div>
    </>}
  </details>;
}
