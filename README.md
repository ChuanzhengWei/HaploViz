# HaploViz

![logo](D:\software\Typora\photos\logo.png)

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

## Build a project

The recommended source-checkout entry point is `HaploViz.py`. It works without
installing HaploViz as a package and does not require setting `PYTHONPATH`.

Windows:

```powershell
python HaploViz.py `
  --vcf test_data\sobic_sh1\Sobic.001G152901.with_synthetic_indels.vcf.gz `
  --groups test_data\sobic_sh1\sample_groups.tsv `
  --sites test_data\sobic_sh1\selected_sites.tsv `
  --cds test_data\sobic_sh1\cds_regions.bed `
  --config test_data\sobic_sh1\default_config.json `
  --prefix Sobic.001G152901 `
  --output output\sobic_sh1
```

Linux:

```bash
python3 HaploViz.py \
  --vcf test_data/sobic_sh1/Sobic.001G152901.with_synthetic_indels.vcf.gz \
  --groups test_data/sobic_sh1/sample_groups.tsv \
  --sites test_data/sobic_sh1/selected_sites.tsv \
  --cds test_data/sobic_sh1/cds_regions.bed \
  --config test_data/sobic_sh1/default_config.json \
  --prefix Sobic.001G152901 \
  --output output/sobic_sh1
```

Run `python HaploViz.py --help` to see all filtering, rare-haplotype, plot, and
metadata options. The installed-package command
`haploviz build --vcf ... --output ...` remains available.

Use `--prefix NAME` to apply one file-name prefix to every output. For example,
`--prefix Sobic.001G152901` creates
`Sobic.001G152901.project.json`,
`Sobic.001G152901.haplotypes.tsv`, and
`Sobic.001G152901.haplotype_network.svg`. If `--prefix` is omitted, HaploViz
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

The Web layer edits only the already-computed `project.json`; it never parses
the VCF or recomputes haplotypes. Start it locally after a Python batch run:

```powershell
cd web
npm install
npm run dev
```

Then open `http://127.0.0.1:4173`. HaploViz starts with an empty workspace;
use **导入项目文件** to select a HaploViz project JSON file. The file can be
renamed freely, and no VCF result is loaded automatically.

On Windows, you can instead double-click `启动HaploViz_Web.bat` in the
project root. It installs dependencies when necessary, starts the local
service, waits until port 4173 is ready, and opens the browser automatically.
Keep its terminal window open while editing; press `Ctrl+C` there to stop the
service.

If the service has no visible terminal window, double-click
`停止HaploViz_Web.bat`. It only stops a HaploViz Vite or `start_web.py`
listener on port 4173.

Editor capabilities:

- freely drag one node or a multi-node selection;
- alignment snapping with visible horizontal and vertical guides;
- deterministic force-directed auto layout with node-size-aware collision;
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
pinned node IDs, display mode, sample-count area encoding, legend visibility,
and visual styles. It does not duplicate the haplotype, sample, or VCF-derived
data. HaploViz checks the source file name and complete haplotype-ID set before
applying a state file to prevent loading a layout from the wrong project.
