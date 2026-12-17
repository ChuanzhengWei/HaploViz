from __future__ import annotations

import hashlib
import json
from collections import Counter
from dataclasses import dataclass
from pathlib import Path
from typing import Any

import numpy as np
import pandas as pd

from .config import AnalysisConfig
from .genotypes import (
    canonical_unphased_gt,
    genotype_is_heterozygous,
    genotype_is_missing,
    summarize_genotypes,
)
from .vcf import VCFData, VariantRecord


GROUP_COLOR_PALETTE = (
    "#4C78A8",
    "#F58518",
    "#54A24B",
    "#B279A2",
    "#E45756",
    "#72B7B2",
    "#FF9DA6",
    "#9D755D",
    "#BAB0AC",
)


@dataclass
class AnalysisResult:
    config: AnalysisConfig
    variant_stats: pd.DataFrame
    selected_sites: pd.DataFrame
    genotype_matrix: pd.DataFrame
    sample_assignments: pd.DataFrame
    haplotypes: pd.DataFrame
    display_haplotypes: pd.DataFrame
    groups: pd.DataFrame
    warnings: list[str]
    site_payloads: list[dict[str, Any]]
    haplotype_payloads: list[dict[str, Any]]
    display_payloads: list[dict[str, Any]]


def _truthy(value: Any, default: bool = True) -> bool:
    if value is None or (isinstance(value, float) and np.isnan(value)):
        return default
    if isinstance(value, bool):
        return value
    return str(value).strip().lower() not in {"0", "false", "no", "off", ""}


def _variant_passes(
    record: VariantRecord, stats: dict[str, Any], config: AnalysisConfig
) -> tuple[bool, list[str]]:
    filters = config.variant_filters
    reasons: list[str] = []
    if filters.require_filter_pass and record.filter_value != "PASS":
        reasons.append("FILTER_NOT_PASS")
    if stats["missing_rate"] > filters.max_missing_rate:
        reasons.append("HIGH_MISSING")
    if stats["minor_allele_frequency"] < filters.min_minor_allele_frequency:
        reasons.append("LOW_MAF")
    max_het = filters.max_heterozygosity_rate
    if max_het is not None and stats["heterozygosity_rate"] > max_het:
        reasons.append("HIGH_HETEROZYGOSITY")
    return not reasons, reasons


def _load_groups(
    path: str | Path | None, samples: tuple[str, ...]
) -> tuple[pd.DataFrame, list[str]]:
    warnings: list[str] = []
    if path is None:
        return pd.DataFrame(
            {
                "sample_id": samples,
                "group": ["ALL"] * len(samples),
                "color": ["#4C78A8"] * len(samples),
                "display_order": np.arange(1, len(samples) + 1),
            }
        ), warnings

    # NA and NULL are legitimate sample and population identifiers.
    frame = pd.read_csv(path, sep="\t", dtype=str, keep_default_na=False)
    required = {"sample_id", "group"}
    missing_columns = required - set(frame.columns)
    if missing_columns:
        raise ValueError(f"Group file missing columns: {sorted(missing_columns)}")
    for column in required:
        if frame[column].str.strip().eq("").any():
            raise ValueError(f"Group file contains an empty {column}")
    if frame["sample_id"].duplicated().any():
        duplicates = frame.loc[frame["sample_id"].duplicated(), "sample_id"].tolist()
        raise ValueError(f"Group file contains duplicate samples: {duplicates[:5]}")

    group_order = frame["group"].astype(str).drop_duplicates().tolist()
    automatic_colors = {
        group: GROUP_COLOR_PALETTE[index % len(GROUP_COLOR_PALETTE)]
        for index, group in enumerate(group_order)
    }
    indexed = frame.set_index("sample_id")
    sample_set = set(samples)
    extra = sorted(set(indexed.index) - sample_set)
    if extra:
        warnings.append(f"Group file contains {len(extra)} samples absent from VCF")
    missing = [sample for sample in samples if sample not in indexed.index]
    if missing:
        warnings.append(f"{len(missing)} VCF samples assigned to UNGROUPED")

    rows: list[dict[str, Any]] = []
    for order, sample in enumerate(samples, start=1):
        if sample in indexed.index:
            source = indexed.loc[sample]
            group = str(source["group"])
            color = source.get("color", "").strip() or automatic_colors[group]
            rows.append(
                {
                    "sample_id": sample,
                    "group": group,
                    "color": color,
                    "display_order": int(source.get("display_order", "").strip() or order),
                }
            )
        else:
            rows.append(
                {
                    "sample_id": sample,
                    "group": "UNGROUPED",
                    "color": "#9D9DA1",
                    "display_order": order,
                }
            )
    return pd.DataFrame(rows), warnings


def _read_cds(path: str | Path | None) -> list[dict[str, Any]]:
    if path is None:
        return []
    frame = pd.read_csv(path, sep="\t", comment="#", header=None, dtype=str)
    if frame.empty:
        return []
    if frame.shape[1] < 3:
        raise ValueError("CDS BED file must contain at least 3 columns")
    regions: list[dict[str, Any]] = []
    for row in frame.itertuples(index=False, name=None):
        regions.append(
            {
                "chrom": str(row[0]),
                "start": int(row[1]),
                "end": int(row[2]),
                "name": str(row[3]) if len(row) > 3 else "CDS",
                "strand": str(row[5]) if len(row) > 5 else ".",
            }
        )
    return regions


def _cds_labels(record: VariantRecord, cds_regions: list[dict[str, Any]]) -> list[str]:
    start = record.pos - 1
    end = start + len(record.ref)
    return [
        region["name"]
        for region in cds_regions
        if record.chrom == region["chrom"]
        and start < region["end"]
        and end > region["start"]
    ]


def _build_variant_stats(
    vcf: VCFData, config: AnalysisConfig, cds_regions: list[dict[str, Any]]
) -> tuple[pd.DataFrame, dict[str, dict[str, Any]]]:
    rows: list[dict[str, Any]] = []
    stats_by_key: dict[str, dict[str, Any]] = {}
    for index, record in enumerate(vcf.variants, start=1):
        if record.site_key in stats_by_key:
            raise ValueError(
                f"Duplicate VCF site {record.site_key} at record {index}. "
                "Resolve duplicate CHROM/POS/REF/ALT records before analysis."
            )
        summary = summarize_genotypes(record.genotypes(), len(record.alts))
        summary_dict = {
            "n_samples": summary.n_samples,
            "n_called": summary.n_called,
            "n_missing": summary.n_missing,
            "n_heterozygous": summary.n_heterozygous,
            "missing_rate": summary.missing_rate,
            "heterozygosity_rate": summary.heterozygosity_rate,
            "allele_counts": json.dumps(summary.allele_counts, sort_keys=True),
            "allele_frequencies": json.dumps(
                summary.allele_frequencies, sort_keys=True
            ),
            "minor_allele_frequency": summary.minor_allele_frequency,
        }
        passes, reasons = _variant_passes(record, summary_dict, config)
        row = {
            "site_key": record.site_key,
            "chrom": record.chrom,
            "pos": record.pos,
            "id": record.variant_id,
            "ref": record.ref,
            "alt": record.alt_text,
            "type": record.variant_type,
            "filter": record.filter_value,
            "cds": ",".join(_cds_labels(record, cds_regions)) or ".",
            "synthetic": record.is_synthetic,
            **summary_dict,
            "pass_default": passes,
            "fail_reason": ";".join(reasons) if reasons else ".",
        }
        rows.append(row)
        stats_by_key[record.site_key] = row
    return pd.DataFrame(rows), stats_by_key


def _resolve_selected_sites(
    vcf: VCFData,
    selected_sites_path: str | Path | None,
    stats_by_key: dict[str, dict[str, Any]],
) -> tuple[list[VariantRecord], pd.DataFrame]:
    variants_by_key = {variant.site_key: variant for variant in vcf.variants}
    variants_by_position: dict[tuple[str, int], list[VariantRecord]] = {}
    for variant in vcf.variants:
        variants_by_position.setdefault((variant.chrom, variant.pos), []).append(variant)

    if selected_sites_path is None:
        selected = [
            variant
            for variant in vcf.variants
            if bool(stats_by_key[variant.site_key]["pass_default"])
        ]
        rows = [
            {
                "site_key": variant.site_key,
                "chrom": variant.chrom,
                "pos": variant.pos,
                "id": variant.variant_id,
                "ref": variant.ref,
                "alt": variant.alt_text,
                "display_order": order,
                "force_include": False,
                "pass_default": True,
            }
            for order, variant in enumerate(selected, start=1)
        ]
        if not selected:
            raise ValueError(
                f"No selected sites remain after filtering {len(vcf.variants)} records. "
                "Check FILTER, missingness, allele frequency and heterozygosity thresholds."
            )
        return selected, pd.DataFrame(rows)

    frame = pd.read_csv(selected_sites_path, sep="\t", dtype=str)
    if not {"chrom", "pos"}.issubset(frame.columns):
        raise ValueError("Selected-sites file requires chrom and pos columns")
    if "enabled" in frame.columns:
        frame = frame[frame["enabled"].map(lambda value: _truthy(value, True))]
    if "display_order" in frame.columns:
        frame = frame.assign(
            _display_order=pd.to_numeric(frame["display_order"], errors="raise")
        ).sort_values("_display_order", kind="stable")

    selected: list[VariantRecord] = []
    resolved_rows: list[dict[str, Any]] = []
    seen: set[str] = set()
    for order, row in enumerate(frame.to_dict("records"), start=1):
        chrom, pos = str(row["chrom"]), int(row["pos"])
        candidates = variants_by_position.get((chrom, pos), [])
        if "ref" in row and pd.notna(row.get("ref")):
            candidates = [v for v in candidates if v.ref == str(row["ref"])]
        if "alt" in row and pd.notna(row.get("alt")):
            candidates = [v for v in candidates if v.alt_text == str(row["alt"])]
        if "id" in row and pd.notna(row.get("id")) and str(row["id"]) != ".":
            candidates = [v for v in candidates if v.variant_id == str(row["id"])]
        if len(candidates) != 1:
            raise ValueError(
                f"Selected site {chrom}:{pos} resolves to {len(candidates)} records"
            )
        variant = candidates[0]
        if variant.site_key in seen:
            raise ValueError(f"Selected site is duplicated: {variant.site_key}")
        seen.add(variant.site_key)
        force_include = _truthy(row.get("force_include"), False)
        pass_default = bool(stats_by_key[variant.site_key]["pass_default"])
        if not pass_default and not force_include:
            continue
        selected.append(variant)
        resolved_rows.append(
            {
                "site_key": variant.site_key,
                "chrom": variant.chrom,
                "pos": variant.pos,
                "id": variant.variant_id,
                "ref": variant.ref,
                "alt": variant.alt_text,
                "type": variant.variant_type,
                "cds": stats_by_key[variant.site_key]["cds"],
                "display_order": order,
                "force_include": force_include,
                "pass_default": pass_default,
            }
        )
    if not selected:
        raise ValueError("No selected sites remain after filtering")
    return selected, pd.DataFrame(resolved_rows)


def _stable_haplotype_id(site_keys: list[str], pattern: str) -> str:
    digest = hashlib.sha1(
        ("|".join(site_keys) + "::" + pattern).encode("utf-8")
    ).hexdigest()[:10]
    return f"HAP-{digest.upper()}"


def select_display_haplotypes(
    haplotype_payloads: list[dict[str, Any]],
    config: AnalysisConfig,
) -> list[dict[str, Any]]:
    """Select the haplotypes used by default visualizations."""
    ordered = sorted(
        (dict(payload) for payload in haplotype_payloads),
        key=lambda payload: -int(payload["n_samples"]),
    )
    if not ordered:
        return []

    display = config.haplotype_display
    if display.mode == "top_n":
        selected = ordered[: display.top_n]
    elif display.mode == "cumulative":
        total_samples = sum(int(payload["n_samples"]) for payload in ordered)
        target_samples = total_samples * display.cumulative_frequency
        selected = []
        cumulative_samples = 0
        for payload in ordered:
            selected.append(payload)
            cumulative_samples += int(payload["n_samples"])
            if cumulative_samples >= target_samples:
                break
    else:
        rare = config.rare_haplotype
        if rare.action == "keep":
            selected = ordered
        else:
            selected = [
                payload for payload in ordered if not bool(payload["is_rare"])
            ]

    if not selected:
        selected = [ordered[0]]

    if (
        display.mode == "rare"
        and config.rare_haplotype.action == "collapse"
    ):
        selected_ids = {
            str(payload["haplotype_id"]) for payload in selected
        }
        omitted_rare = [
            payload
            for payload in ordered
            if bool(payload["is_rare"])
            and str(payload["haplotype_id"]) not in selected_ids
        ]
        if omitted_rare:
            group_counts: Counter[str] = Counter()
            sample_ids: list[str] = []
            for payload in omitted_rare:
                group_counts.update(
                    {
                        str(group): int(count)
                        for group, count in payload["group_counts"].items()
                    }
                )
                sample_ids.extend(str(value) for value in payload["sample_ids"])
            selected.append(
                {
                    "haplotype_id": "OTHER_RARE",
                    "display_label": "Other rare",
                    "allele_pattern": ".",
                    "genotypes": [],
                    "n_samples": sum(
                        int(payload["n_samples"]) for payload in omitted_rare
                    ),
                    "frequency": sum(
                        float(payload["frequency"]) for payload in omitted_rare
                    ),
                    "is_rare": True,
                    "group_counts": dict(sorted(group_counts.items())),
                    "sample_ids": sample_ids,
                    "member_haplotype_ids": [
                        str(payload["haplotype_id"])
                        for payload in omitted_rare
                    ],
                }
            )
    return selected


def analyze(
    vcf: VCFData,
    config: AnalysisConfig | None = None,
    groups_path: str | Path | None = None,
    selected_sites_path: str | Path | None = None,
    cds_path: str | Path | None = None,
) -> AnalysisResult:
    config = config or AnalysisConfig()
    config.validate()
    groups, group_warnings = _load_groups(groups_path, vcf.samples)
    cds_regions = _read_cds(cds_path)
    variant_stats, stats_by_key = _build_variant_stats(vcf, config, cds_regions)
    selected_variants, selected_sites = _resolve_selected_sites(
        vcf, selected_sites_path, stats_by_key
    )

    matrix = np.empty((len(vcf.samples), len(selected_variants)), dtype=object)
    for column, variant in enumerate(selected_variants):
        matrix[:, column] = [
            canonical_unphased_gt(gt) for gt in variant.genotypes()
        ]
    site_keys = [variant.site_key for variant in selected_variants]
    genotype_matrix = pd.DataFrame(matrix, index=vcf.samples, columns=site_keys)
    genotype_matrix.index.name = "sample_id"

    missing_counts = genotype_matrix.map(genotype_is_missing).sum(axis=1)
    heterozygous_counts = genotype_matrix.map(genotype_is_heterozygous).sum(axis=1)
    patterns = genotype_matrix.agg(";".join, axis=1)
    group_by_sample = groups.set_index("sample_id")["group"]
    included = missing_counts <= config.sample_filters.max_missing_selected_sites
    incomplete = int((included & (missing_counts > 0)).sum())
    if incomplete:
        raise ValueError(
            f"Included samples with missing genotypes: {incomplete}. "
            "Network distances require complete genotypes. Use --max-sample-missing 0 "
            "or select sites with complete calls."
        )

    assignments = pd.DataFrame(
        {
            "sample_id": vcf.samples,
            "group": group_by_sample.reindex(vcf.samples).to_numpy(),
            "allele_pattern": patterns.to_numpy(),
            "missing_site_count": missing_counts.to_numpy(dtype=int),
            "heterozygous_site_count": heterozygous_counts.to_numpy(dtype=int),
            "status": np.where(included, "included", "excluded"),
        }
    )
    assignments["exclusion_reason"] = np.where(
        included,
        ".",
        assignments["missing_site_count"].map(lambda value: f"missing_sites={value}"),
    )

    included_assignments = assignments[assignments["status"] == "included"].copy()
    denominator = len(included_assignments)
    pattern_counts = included_assignments["allele_pattern"].value_counts()
    ordered_patterns = sorted(
        pattern_counts.index,
        key=lambda pattern: (-int(pattern_counts[pattern]), pattern),
    )
    pattern_to_id = {
        pattern: _stable_haplotype_id(site_keys, pattern)
        for pattern in ordered_patterns
    }
    assignments["haplotype_id"] = assignments["allele_pattern"].map(pattern_to_id).fillna(".")

    haplotype_rows: list[dict[str, Any]] = []
    haplotype_payloads: list[dict[str, Any]] = []
    for rank, pattern in enumerate(ordered_patterns, start=1):
        haplotype_id = pattern_to_id[pattern]
        subset = included_assignments[included_assignments["allele_pattern"] == pattern]
        group_counts = subset["group"].value_counts().sort_index().to_dict()
        sample_count = len(subset)
        frequency = sample_count / denominator if denominator else 0.0
        is_rare = (
            sample_count < config.rare_haplotype.min_samples
            or frequency < config.rare_haplotype.min_frequency
        )
        row = {
            "haplotype_id": haplotype_id,
            "display_label": f"HAP {rank}",
            "allele_pattern": pattern,
            "n_samples": sample_count,
            "frequency": frequency,
            "is_rare": is_rare,
            "group_counts": json.dumps(group_counts, sort_keys=True),
        }
        haplotype_rows.append(row)
        haplotype_payloads.append(
            {
                **row,
                "genotypes": pattern.split(";"),
                "group_counts": group_counts,
                "sample_ids": subset["sample_id"].tolist(),
            }
        )
    haplotypes = pd.DataFrame(haplotype_rows)

    display_payloads = select_display_haplotypes(haplotype_payloads, config)
    display_haplotypes = pd.DataFrame(
        [
            {
                "haplotype_id": payload["haplotype_id"],
                "display_label": payload.get(
                    "display_label", payload["haplotype_id"]
                ),
                "allele_pattern": payload["allele_pattern"],
                "n_samples": payload["n_samples"],
                "frequency": payload["frequency"],
                "is_rare": payload["is_rare"],
                "group_counts": json.dumps(payload["group_counts"], sort_keys=True),
            }
            for payload in display_payloads
        ]
    )

    site_payloads = []
    for order, variant in enumerate(selected_variants, start=1):
        stats = stats_by_key[variant.site_key]
        site_payloads.append(
            {
                "site_key": variant.site_key,
                "chrom": variant.chrom,
                "pos": variant.pos,
                "id": variant.variant_id,
                "ref": variant.ref,
                "alts": list(variant.alts),
                "type": variant.variant_type,
                "cds": [] if stats["cds"] == "." else stats["cds"].split(","),
                "display_order": order,
                "synthetic": bool(stats["synthetic"]),
            }
        )

    warnings = list(group_warnings)
    filtered_count = int((~variant_stats["pass_default"]).sum())
    if filtered_count:
        warnings.append(f"{filtered_count} variants failed default filters")
    return AnalysisResult(
        config=config,
        variant_stats=variant_stats,
        selected_sites=selected_sites,
        genotype_matrix=genotype_matrix,
        sample_assignments=assignments,
        haplotypes=haplotypes,
        display_haplotypes=display_haplotypes,
        groups=groups,
        warnings=warnings,
        site_payloads=site_payloads,
        haplotype_payloads=haplotype_payloads,
        display_payloads=display_payloads,
    )
