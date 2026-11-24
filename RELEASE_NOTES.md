# HaploViz-v1.1

Software version: 1.1.0. Frozen: 2026-11-24 (Asia/Shanghai).

This release snapshots the current regional-VCF analysis pipeline and Web editor.

## Included editor capabilities

- Equal-angle, branch-weighted, stress-majorization, and force-directed layouts.
- Custom canvas dimensions, multiple fixed nodes, and four sample-count legend circles.
- Post-drag local spring/collision refinement with exact drop/pin preservation, a saved on/off switch, and one-step undo/redo.
- Sample visibility, node sample/group inspection and export.
- Site selection and network recomputation, per-node genotypes and comparisons.
- Mutation counts displayed as numbers or configurable tick marks.
- Complete-project and separate editor-state export/import.

## Package

Python source, tests and fixtures; compiled Web editor; Web source and npm lockfile; portable launchers; file hashes. Existing v1.0 remains separate. The test data uses generic gene, sample and group identifiers. The Web-ready example is test_data/test_json/demo.project.json. Regression genotypes are retained with identifiers removed, alongside explicitly artificial INDEL cases.

The editor changes positions without changing mutation counts. Local relaxation does not guarantee removal of all crossings or overlaps with conflicting anchors. Saved files preserve current editing results, not the undo timeline.

The project data schema remains 1.0 for compatibility; it is independent of the software version.

## Test data packaging update

All distributed fixture identifiers and source headers use generic test labels. The legacy gene-named folder is replaced with test_json/ for the directly importable demo, and regional_fixture/ for CLI regression inputs. No real-to-test identity mapping is distributed.
