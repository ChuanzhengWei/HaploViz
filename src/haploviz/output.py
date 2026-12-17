from __future__ import annotations

import json
import shutil
import tempfile
from collections.abc import Iterator
from contextlib import contextmanager
from datetime import datetime, timezone
from pathlib import Path
from typing import Any

import numpy as np

from . import __version__
from .analysis import AnalysisResult
from .naming import prefixed_name
from .network import build_network_payload
from .vcf import VCFData


class _JSONEncoder(json.JSONEncoder):
    def default(self, value: Any) -> Any:
        if isinstance(value, np.integer):
            return int(value)
        if isinstance(value, np.floating):
            return float(value)
        if isinstance(value, np.bool_):
            return bool(value)
        return super().default(value)


def _group_payload(result: AnalysisResult) -> list[dict[str, Any]]:
    payloads: list[dict[str, Any]] = []
    for group, subset in result.groups.groupby("group", sort=False):
        colors = subset["color"].dropna().astype(str)
        payloads.append(
            {
                "name": str(group),
                "color": colors.iloc[0] if not colors.empty else "#9D9DA1",
                "n_samples": len(subset),
            }
        )
    return payloads


@contextmanager
def staged_outputs(output_dir: str | Path) -> Iterator[Path]:
    """Publish only finished files, preserving other prefixes in the same directory."""
    output = Path(output_dir).expanduser().resolve()
    output.mkdir(parents=True, exist_ok=True)
    with tempfile.TemporaryDirectory(dir=output, prefix=".haploviz-stage-") as stage:
        staging = Path(stage)
        yield staging
        files = sorted(staging.iterdir(), key=lambda p: p.suffix == ".json")
        if not files or any(not f.is_file() or not f.stat().st_size for f in files):
            raise ValueError("Incomplete HaploViz output. No results were published.")
        backup = Path(tempfile.mkdtemp(dir=output, prefix=".haploviz-backup-"))
        installed: list[Path] = []
        try:
            for source in files:
                dest = output / source.name
                if dest.is_symlink() or (dest.exists() and not dest.is_file()):
                    raise ValueError(f"Cannot replace non-regular output: {dest}")
                if dest.exists():
                    shutil.copy2(dest, backup / dest.name)
            for source in files:
                installed.append(source.replace(output / source.name))
        except BaseException:
            try:
                for dest in reversed(installed):
                    old = backup / dest.name
                    if old.exists():
                        old.replace(dest)
                    else:
                        dest.unlink(missing_ok=True)
            except OSError as exc:
                raise RuntimeError(f"Rollback incomplete. Previous files retained in {backup}") from exc
            shutil.rmtree(backup)
            raise
        shutil.rmtree(backup)


def write_outputs(
    output_dir: str | Path,
    vcf: VCFData,
    result: AnalysisResult,
    prefix: str | None = None,
) -> Path:
    with staged_outputs(output_dir) as stage:
        project = write_project_files(stage, vcf, result, prefix)
    return Path(output_dir).expanduser().resolve() / project.name


def write_project_files(
    output: Path, vcf: VCFData, result: AnalysisResult, prefix: str | None = None,
) -> Path:
    """Write into a staging directory shared with the optional plots."""
    network = build_network_payload(result)

    result.variant_stats.to_csv(
        output / prefixed_name(prefix, "variant_stats.tsv"),
        sep="\t",
        index=False,
    )
    result.selected_sites.to_csv(
        output / prefixed_name(prefix, "selected_sites.tsv"),
        sep="\t",
        index=False,
    )
    result.sample_assignments.to_csv(
        output / prefixed_name(prefix, "sample_assignments.tsv"),
        sep="\t",
        index=False,
    )
    result.haplotypes.to_csv(
        output / prefixed_name(prefix, "haplotypes.tsv"),
        sep="\t",
        index=False,
    )
    result.display_haplotypes.to_csv(
        output / prefixed_name(prefix, "display_haplotypes.tsv"),
        sep="\t",
        index=False,
    )

    included = int((result.sample_assignments["status"] == "included").sum())
    project = {
        "schema_version": "1.0",
        "generator": {"name": "HaploViz", "version": __version__},
        "created_at": datetime.now(timezone.utc).isoformat(),
        "source": {
            "vcf": str(vcf.path),
            "file_name": vcf.path.name,
        },
        "settings": result.config.to_dict(),
        "summary": {
            "n_samples": len(vcf.samples),
            "n_variants": len(vcf.variants),
            "n_selected_sites": len(result.site_payloads),
            "n_included_samples": included,
            "n_excluded_samples": len(vcf.samples) - included,
            "n_haplotypes": len(result.haplotype_payloads),
            "n_display_rows": len(result.display_payloads),
            "n_network_haplotypes": len(network["nodes"]),
        },
        "warnings": result.warnings,
        "groups": _group_payload(result),
        "sites": result.site_payloads,
        "haplotypes": result.haplotype_payloads,
        "display_haplotypes": result.display_payloads,
        "network": network,
        "sample_assignments": result.sample_assignments.to_dict("records"),
        "view": {
            "title": vcf.path.stem,
            "visualization": "haplotype_network",
            "sort": "frequency_desc",
            "show_sample_count": True,
            "show_frequency": True,
            "show_group_composition": True,
            "display_mode": result.config.haplotype_display.mode,
            "top_n": result.config.haplotype_display.top_n,
            "cumulative_frequency": (
                result.config.haplotype_display.cumulative_frequency
            ),
            "rare_action": result.config.rare_haplotype.action,
        },
    }
    project_path = output / prefixed_name(prefix, "project.json")
    project_path.write_text(
        json.dumps(
            project,
            ensure_ascii=False,
            indent=2,
            cls=_JSONEncoder,
        )
        + "\n",
        encoding="utf-8",
    )
    return project_path
