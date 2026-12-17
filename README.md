# HaploViz

![HaploViz](web-source/src/assets/HaploViz-Custom.svg)

**HaploViz v1.2** · Software 1.2.0 · 2026-12-17 · Project schema 1.0.
Run `python start_web.py` or use the Windows launcher. See the [portable guide](PORTABLE_GUIDE_zh-CN.md) and [release notes](RELEASE_NOTES.md).

HaploViz is a lightweight tool for processing genotype combinations from a
regional VCF and preparing an editable visualization project.

The computation layer is intentionally small:

- target-region VCF only, loaded fully into memory;
- plain `.vcf` and standard gzip `.vcf.gz` input;
- pandas/numpy processing with no pysam dependency;
- unphased mode by default, so `0/1`, `1/0`, `0|1`, and `1|0` are equivalent;
- parameterized variant and sample filtering before visualization;
- complete combination results plus independent default-display selection;
- a general `project.json` contract for the later Web editor.

## Open the bundled Web example

Start the Web editor, click **项目**, and choose
`test_data/test_json/demo.project.json`. No VCF processing is needed for this example.
All example identifiers use generic test names. The reusable CLI inputs are in
`test_data/regional_fixture/`.

## Build a project

The analysis requires Python 3.10+ and pandas 2.1+. Sample IDs and group
names are read literally, including `NA` and `NULL`. Empty IDs or group names
are rejected. VCF records must have unique CHROM, POS, REF and ordered ALT
keys. Different alleles at the same position remain separate records.

At least one site must pass selection. Every sample **included** in a network
must have complete genotypes across the selected sites. Keep
`--max-sample-missing 0` to exclude incomplete samples. A more permissive
threshold that admits missing calls stops the analysis before writing results.
The CLI stages tables, JSON and requested plots together. A computation or
plotting error leaves the previous run intact. If file replacement fails,
HaploViz attempts to restore overwritten files and reports any recovery path.
Use different output prefixes for concurrent runs.

The recommended source-checkout entry point is `HaploViz.py`. It works without
installing HaploViz as a package and does not require setting `PYTHONPATH`.

Windows:

```powershell
python HaploViz.py `
  --vcf test_data\regional_fixture\test_variants.vcf.gz `
  --groups test_data\regional_fixture\sample_groups.tsv `
  --sites test_data\regional_fixture\selected_sites.tsv `
  --cds test_data\regional_fixture\cds_regions.bed `
  --config test_data\regional_fixture\default_config.json `
  --prefix demo `
  --output output\regional_fixture
```

Linux:

```bash
python3 HaploViz.py \
  --vcf test_data/regional_fixture/test_variants.vcf.gz \
  --groups test_data/regional_fixture/sample_groups.tsv \
  --sites test_data/regional_fixture/selected_sites.tsv \
  --cds test_data/regional_fixture/cds_regions.bed \
  --config test_data/regional_fixture/default_config.json \
  --prefix demo \
  --output output/regional_fixture
```

Run `python HaploViz.py --help` to see all filtering, rare-haplotype, plot, and
metadata options. The installed-package command
`haploviz build --vcf ... --output ...` remains available.

Use `--prefix NAME` to apply one file-name prefix to every output. For example,
`--prefix demo` creates
`demo.project.json`,
`demo.haplotypes.tsv`, and
`demo.haplotype_network.svg`. If `--prefix` is omitted, HaploViz
retains the original unprefixed names.

The default build produces both the processed tables and a true haplotype
network:

- `haplotype_network.svg`: editable vector figure
- `haplotype_network.png`: 300-DPI raster preview
- `haplotype_plot.svg`: editable unphased-genotype matrix and group-composition
  summary
- `haplotype_plot.png`: 300-DPI raster version of the same matrix summary

The default visualization shows the 10 most abundant haplotypes. Three
independent display-selection modes are available; they change only the
default figures and network payload, while the complete results remain in
`haplotypes.tsv` and `project.json`:

```powershell
# Most abundant N haplotypes (default)
python HaploViz.py ... --display-mode top_n --top-n 10

# Add haplotypes in descending abundance until sample coverage reaches 90%
python HaploViz.py ... --display-mode cumulative --cumulative-percent 90

# Use the independent rare-haplotype thresholds and action
python HaploViz.py ... --display-mode rare `
  --rare-min-samples 3 --rare-min-frequency 0.01 --rare-action collapse
```

The cumulative mode always includes the haplotype that first reaches or
exceeds the requested sample-coverage percentage.

Each node is one real unphased multilocus genotype combination. Node area is
proportional to sample count, pie slices show sample-group composition, and
edge labels give the minimum allele-copy changes between connected nodes. The
network follows pegas' `haploNet` strategy: a stepwise minimum-spanning
backbone is drawn with solid links and equal-step alternative links are retained
as grey dashed links. Combinations omitted from the default view remain
available in the complete result tables.

Use `--plot-formats svg,png,pdf`, or `--no-plot` when only processed data is
required. Use `--plot-type matrix` to produce the optional genotype matrix
instead of the default network.

Run tests on Windows:

```powershell
$env:PYTHONPATH = "src"
py -3 -m unittest discover -s tests -v
```

Run tests on Linux:

```bash
PYTHONPATH=src python3 -m unittest discover -s tests -v
```

## Build outputs

- `project.json`: stable input contract for the Web visualization editor
- `variant_stats.tsv`: per-variant filtering statistics
- `selected_sites.tsv`: resolved site order used for analysis
- `sample_assignments.tsv`: one normalized multilocus combination per sample
- `haplotypes.tsv`: complete, uncollapsed combination table
- `display_haplotypes.tsv`: haplotypes selected by the default display policy
- `haplotype_network.svg`: default editable network visualization
- `haplotype_network.png`: default high-resolution network visualization
- `haplotype_plot.svg`: editable genotype-combination matrix summary
- `haplotype_plot.png`: high-resolution genotype-combination matrix summary

## Web visualization editor

### Edge distance numbers or tick marks (2026-11-24)

- In **样式 → 连线差异标记**, select **数字** or **短线**. Numeric display
  remains the default, including its existing reduced labeling on dense graphs.
  Tick mode annotates every visible backbone/alternative edge when space permits.
- **每条短线代表的差异数** accepts any positive safe integer. Commit the value
  with Enter or by leaving the field. For distance `d` and scale `k`, draw
  `floor(d / k)` perpendicular marks and show the exact remainder as `+r`.
  For example, distance 7 at scale 2 is three marks plus `+1`; distance 1 at
  scale 2 is `+1` without a full mark. Counts are never rounded up or truncated.
- Marks occupy the visible edge between node boundaries. If the edge is too
  short/dense to fit readable marks and remainder text (or would require over
  1,000 marks), the original number is shown instead. Increase the scale or
  expand/zoom the layout to make more space. Hover over the edge for its exact
  distance and any fallback explanation. Tick length follows zoom compensation;
  line styling follows backbone/alternative colors.
- The figure legend records the scale and remainder notation. SVG/PNG export
  includes marks, remainder labels and this legend. Editing states and complete
  project exports save the mode and scale; older files default to numbers and
  one difference per mark.
- This is only a rendering choice. It retains the existing allele-copy
  substitution distance, which is not necessarily the number of differing
  sites; genotype computation, topology, node coordinates and sample assignment
  are unchanged.

### Genotype details and haplotype comparison (2026-11-24)

- Click a network pie or a node in the left list. The **数据** panel now includes
  **逐位点基因型**, listing chromosome/position, REF/ALT, unphased genotype codes
  and their corresponding alleles. Search sites or export the displayed rows as
  **导出当前基因型 TSV**. The genotype table can be collapsed to access samples.
- Open **比较** (or **比较单倍型差异**) and check at least two haplotypes. Shift,
  Ctrl or Command multiselection in the graph/list also opens comparison. The
  comparison selector includes every haplotype in the current analysis, including
  those omitted from the default network view.
- Expand **参与比较的位点** to select multiple sites. All current analysis sites
  are initially selected. The matrix marks different genotypes and provides
  **仅显示差异位点**. Each cell shows the normalized code and corresponding
  REF/ALT alleles. A difference count is a count of sites, not mutation steps.
- Comparison follows the project's unphased convention: allele order and phase
  separators do not distinguish `0/1`, `1/0`, `0|1` and `1|0`. Ploidy and allele
  copy counts remain significant. Missing, invalid, mismatched or conflicting
  genotype fields are marked unknown/unavailable and never silently counted as
  identical. A row can contain both confirmed differences and unknown calls.
- **导出当前比较 TSV** exports one row per displayed site and selected haplotype,
  including site keys, REF/ALT, stable haplotype IDs, raw/normalized genotypes,
  alleles, comparison status and unknown-call annotations. Difference filtering
  also applies to the export; unknown-only rows are not confirmed differences.
- Comparison does not recalculate or edit the scientific network. Sample display
  filters do not change genotype comparisons. Comparison site choices survive
  tab changes, but reset for a new import or site recalculation. Use TSV to save
  the comparison itself; project/state exports retain their existing semantics.
- Details and comparisons always use the active project's sites, including after
  a site-subset recalculation. Source-project columns are not mixed into derived
  genotypes. Older projects without adequate site metadata remain viewable and
  show an explanation instead of an inferred genotype table.

### Site subset recalculation and compact layouts (2026-11-23)

- **分支间距** now accepts 0–120, with no fixed 12-unit minimum separation.
  **布局疏密** accepts 0.1–2 and changes visual distances/repulsion; a smaller value
  is more compact. **分支张角** independently controls branch fan angles (0.1–2)
  for the two branching layouts; it is disabled for Stress and force layouts.
  Collision adjustment can modify final angles. Sliders and numeric inputs are
  both available; commit a numeric value with Enter or by leaving the field.
- The sample-count legend contains **four reference circles**, using the same
  size mapping and zoom as the network. When fewer than four samples occur in
  any node, the references are 1, 2, 3, 4; a reference is a scale example, not an
  assertion that a node of that count exists.
- Open the **位点** tab, search/check sites, then click **按所选位点重新计算**.
  At least one site is required. Selection always refers to the original project's
  available sites, retaining their original order, even after repeated subsets.
- Recalculation uses all sample genotype patterns in the source project,
  including previously excluded samples. It canonicalizes unphased genotypes,
  reapplies the original missing-site threshold to the selected columns, groups
  identical patterns, and rebuilds the pegas-style network. IDs use the same
  site-key/pattern SHA-1 convention as the Python analysis; labels are reranked
  by sample count with pattern tie-breaking. Group counts, frequencies, sample
  membership, default display selection, and complete network are recalculated.
  Frequencies are relative to the newly included cohort. Changing the site set
  may restore previously excluded samples. Sample visibility is a display setting
  and does not alter the recalculation cohort.
- The panel reports current sites, combinations, included samples, and excluded
  samples. Recalculation opens the complete network and resets positions, pins,
  node-specific scales/visibility and layout history because node identities can
  change; canvas settings, styles and applicable sample visibility are retained.
  **恢复原始项目位点** restores the original scientific project and default view.
- Export **编辑后完整项目** to keep a self-contained derived project. Its
  `site_recalculation` record includes selected site keys, method, time and one
  original source project (never nested on repeated recalculation). Re-importing
  it allows selecting any source site again. An editing-state file only saves
  visual settings and must be applied to the matching site-specific project;
  it does not contain the sample genotype matrix.
- Older projects without a complete `sites` list and full `sample_assignments`
  remain viewable, but site recalculation is disabled with an explanation.
  No VCF is fetched and no unavailable genotypes are inferred. Networks still
  require complete genotypes: if a nonzero missing threshold would include
  missing calls, recalculation reports that limitation instead of assigning an
  artificial distance. No new variant-quality or frequency filtering is applied.

### Multiple layout algorithms (2026-11-23)

Select **布局算法** above the canvas:

| Algorithm | Behavior |
| --- | --- |
| 等角度分支 | Starts branches at evenly spaced angles; useful for star-like networks. Collision refinement and fixed nodes can change the final angles. |
| 按分支大小展开 (default) | Gives larger subtrees more angular space, accounting for node sizes; recommended as a starting point for branched networks. |
| 整体均衡（Stress Majorization） | Optimizes weighted graph-path distance stress, then separates overlapping nodes. |
| 自由力导向 | Uses the existing deterministic spring/repulsion layout with node-size collision handling. |

**分支间距** controls visual separation; **布局疏密** adjusts layout distances,
and **分支张角** adjusts angular spread for the branching layouts. These are drawing parameters, not genetic-distance units.
Equal-angle and weighted layouts use a spanning forest only to place nodes;
all network edges, including enabled alternative edges, remain in the drawing.
The layout center does not identify an ancestral haplotype. No layout guarantees
zero crossings, especially with cycles or conflicting fixed positions.

Switching algorithms and **按固定节点重新布局** retain all fixed coordinates.
**全部重新布局（解除固定）** explicitly clears all pins and starts a fresh layout.
Undo/redo restores coordinates, algorithm settings, pins, display mode, and canvas
size together. Algorithm settings are saved with editing states and full projects;
older files without settings use the weighted layout default.

The new layouts preserve natural node separation and choose an orientation for
the selected canvas aspect ratio. Fit-to-view scales the complete drawing,
including pies; coordinates need not lie within the nominal canvas dimensions.
The camera can change after layout while fixed node coordinates stay unchanged.
Labels use candidate placements to reduce overlap, but dense regions may still
need zooming or manual adjustment.

### Local optimization after dragging (2026-11-24)

**拖动后局部优化** above the canvas is enabled by default. Release a node or a
multi-node selection to relax its neighborhood using springs and circle collision
handling. The dragged nodes stay exactly at their drop positions. Other pinned
nodes and distant nodes stay unchanged. Nodes within two network steps and disks
near the landing point can move; pinned nodes stop propagation through a branch.
Springs use pre-drag edge lengths, while gentle positional constraints preserve
the surrounding shape. This does not rebuild the network or change mutation counts.

The drag and its refinement form one undo/redo operation. Disable the checkbox
for manual movement only; changing the checkbox does not rearrange the drawing.
The setting is saved in editing states and full projects. Older states without
this setting enable it by default. If the drop conflicts with fixed disks, the
status bar reports remaining overlaps rather than moving the anchors. This local
operation does not guarantee removal of edge crossings or label collisions.

### Canvas, fixed nodes, and sample display (2026-11-23)

- Set **宽度 / 高度** above the network (400–4000 px per side), then choose
  **应用尺寸并布局**. Layout and SVG/PNG export use those dimensions. The browser
  fits the canvas to the available window while retaining the selected aspect ratio.
- Drag nodes to their desired positions and choose **固定此节点位置** in the Data
  panel, or Shift/Ctrl-select several nodes and use the toolbar pin control.
  **按固定节点重新布局** retains every fixed node's exact coordinates and arranges
  the remaining nodes around them. There is no limit on the number of fixed nodes.
  Fixed nodes can still be moved deliberately by dragging. Shrinking the canvas
  retains fixed coordinates; use **适应** or release pins when they are outside it.
- Click a pie to open **数据**, showing the combination ID, original sample list,
  and group membership. Choose the current combination or all combinations,
  search sample IDs, filter groups, and export all matching rows as UTF-8 TSV.
  Export columns are `sample_id`, `group`, `haplotype_id`, `haplotype_label`, and
  `sample_enabled`; export includes hidden rows and is not limited to the current page.
- Sample checkboxes and batch show/hide controls update node counts and pie slices.
  Frequencies use all enabled samples across all analyzed combinations as the
  denominator, independently of the default/all-node display mode. Zero-count
  nodes disappear from the canvas but remain recoverable in the list. Network
  edges are rebuilt among remaining visible nodes. Original assignments and
  original project data remain unchanged. Excluded analysis samples are not
  eligible for display filtering.
- Canvas size, fixed positions, and hidden sample IDs are saved in both editing
  state files and edited projects. Older state files default to a 1000 × 680 px
  canvas with all assigned samples enabled. Projects without sufficient sample
  membership/group information can still be viewed; sample filtering is disabled.
- SVG/PNG exports exclude selection rings and pin icons. PNG dimensions equal the
  configured canvas dimensions; increase the canvas dimensions for more pixels.

The Web layer reads `project.json` without parsing the VCF. It can edit the
visualization or recompute genotype combinations from a selected subset of the
site/genotype data stored in the project. Start it locally after a Python batch run:

```powershell
cd web-source
npm install
npm run dev
```

Then open `http://127.0.0.1:4173`. HaploViz starts with an empty workspace;
use **导入项目文件** to select a HaploViz project JSON file. The file can be
renamed freely, and no VCF result is loaded automatically.

To run the bundled editor directly, use `python start_web.py` or double-click
`启动HaploViz_Web.bat` on Windows. Stop the local server with Ctrl+C or
`停止HaploViz_Web.bat`. The browser tab stays open.

Editor capabilities:

- freely drag one node or a multi-node selection;
- alignment snapping with visible horizontal and vertical guides;
- four deterministic layout choices with node-size-aware separation;
- horizontal/vertical alignment and equal-distance distribution;
- canvas pan, wheel zoom, fit-to-view, undo, and redo;
- hide individual nodes and rebuild the pegas-style network among the
  remaining nodes, or switch between default and complete networks;
- pin any nodes at their current coordinates before rerunning auto layout;
- choose linear-area, square-root-area, logarithmic-area, or equal-area
  sample-count encoding, with a matching hollow-circle legend that stays
  proportional while zooming and in exported images;
- show a compact color-swatch legend that follows the editable group colors;
- edit node scale, pie colors, labels, borders, links, and canvas background;
- one-click restoration to the state that came with the imported project;
- export and re-import a compact `.haploviz-state.json` editing-state file;
- export SVG, PNG, or a complete edited `project.json`;
- a single local-browser editing interface designed for ordinary desktop
  browser windows.

An editing-state file contains only node positions, node scales, hidden and
pinned node IDs, hidden sample IDs, canvas dimensions, layout settings, display
mode, sample-count area encoding, legend visibility, and visual styles. It does not duplicate the haplotype, sample, or VCF-derived
data. New state files include a SHA-256 digest of sample membership, group
assignments and haplotype assignments. The editor checks it along with the
source name, haplotype IDs, group names and site keys. Older state files with
unknown hidden samples are rejected. Otherwise the editor indicates when a
legacy state lacks a cohort digest.

Comparison can include combinations outside the current network. Alignment,
distribution, dragging and toolbar pinning apply only to selected nodes on the
canvas. Restoring samples supplies any missing positions while preserving
previously placed nodes. SVG and PNG export check the visible nodes and links.
