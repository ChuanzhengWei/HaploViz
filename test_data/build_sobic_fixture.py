from __future__ import annotations

import gzip
import hashlib
import json
from collections import Counter
from dataclasses import dataclass
from pathlib import Path

import numpy as np
import pandas as pd


ROOT = Path(__file__).resolve().parent
SOURCE_VCF = ROOT / "Sobic.001G152901.vcf.gz"
OUTPUT_DIR = ROOT / "sobic_sh1"
OUTPUT_VCF = OUTPUT_DIR / "Sobic.001G152901.with_synthetic_indels.vcf.gz"


DEFAULTS = {
    "variant_filters": {
        "require_filter_pass": True,
        "max_missing_rate": 0.05,
        "min_minor_allele_frequency": 0.01,
        "max_heterozygosity_rate": None,
    },
    "sample_filters": {
        "max_missing_selected_sites": 0,
    },
    "genotype_mode": {
        "phase_mode": "unphased",
        "normalize_allele_order": True,
        "equivalent_examples": ["0/1=1/0", "0|1=1|0=0/1"],
    },
    "rare_haplotype": {
        "min_samples": 3,
        "min_frequency": 0.01,
        "action": "collapse_for_display",
        "retain_full_table": True,
    },
}


CDS_INTERVALS = [
    # Coordinates are 1-based inclusive here and converted to BED on output.
    (12271408, 12271521, "CDS4", 0),
    (12272052, 12272122, "CDS3", 2),
    (12272560, 12272608, "CDS2", 0),
    (12276821, 12276898, "CDS1", 0),
]


@dataclass(frozen=True)
class SyntheticIndel:
    pos: int
    ref: str
    alt: str
    variant_id: str
    variant_type: str
    source_pos: int


SYNTHETIC_INDELS = [
    SyntheticIndel(12271450, "A", "ATG", "hv_fake_ins_001", "INS", 12271290),
    SyntheticIndel(12272080, "CTG", "C", "hv_fake_del_001", "DEL", 12271730),
    SyntheticIndel(12274050, "A", "AC", "hv_fake_ins_002", "INS", 12273723),
]


SELECTED_POSITIONS = [
    (12271290, "representative_snp", False),
    (12271450, "synthetic_indel", False),
    (12271730, "representative_snp", False),
    (12272080, "synthetic_indel", False),
    (12272558, "representative_snp", False),
    (12272631, "representative_snp", False),
    (12273757, "manual_filter_override", True),
    (12274050, "synthetic_indel", False),
    (12275932, "representative_snp", False),
    (12276674, "representative_snp", False),
]


def read_vcf(path: Path) -> tuple[list[str], list[str], list[list[str]]]:
    meta: list[str] = []
    header: list[str] | None = None
    records: list[list[str]] = []
    with gzip.open(path, "rt", encoding="utf-8") as handle:
        for raw_line in handle:
            line = raw_line.rstrip("\r\n")
            if line.startswith("##"):
                meta.append(line)
            elif line.startswith("#CHROM"):
                header = line.split("\t")
            elif line:
                records.append(line.split("\t"))
    if header is None:
        raise ValueError(f"VCF header not found: {path}")
    return meta, header, records


def extract_gt(record: list[str]) -> list[str]:
    format_fields = record[8].split(":")
    if "GT" not in format_fields:
        return ["."] * (len(record) - 9)
    gt_index = format_fields.index("GT")
    genotypes: list[str] = []
    for sample_field in record[9:]:
        values = sample_field.split(":")
        genotypes.append(values[gt_index] if gt_index < len(values) else ".")
    return genotypes


def normalized_gt(gt: str) -> str:
    return gt.replace("|", "/")


def canonical_unphased_gt(gt: str) -> str:
    gt = normalized_gt(gt)
    if gt in {".", "./."}:
        return "./."
    alleles = gt.split("/")
    if len(alleles) != 2 or any(allele == "." for allele in alleles):
        return "./."
    try:
        ordered = sorted(alleles, key=int)
    except ValueError:
        ordered = sorted(alleles)
    return "/".join(ordered)


def genotype_class(gt: str) -> str:
    gt = canonical_unphased_gt(gt)
    if gt in {".", "./.", ".|."}:
        return "missing"
    alleles = gt.split("/")
    if len(alleles) != 2 or any(a == "." for a in alleles):
        return "missing"
    if alleles[0] != alleles[1]:
        return "heterozygous"
    return "hom_ref" if alleles[0] == "0" else "hom_alt"


def dosage(gt: str) -> float:
    gt = normalized_gt(gt)
    if gt in {".", "./."}:
        return np.nan
    alleles = gt.split("/")
    if len(alleles) != 2 or any(a == "." for a in alleles):
        return np.nan
    try:
        return float(sum(int(a) for a in alleles))
    except ValueError:
        return np.nan


def variant_type(ref: str, alt: str) -> str:
    alts = alt.split(",")
    if len(alts) > 1:
        return "MULTIALLELIC"
    if len(ref) == 1 and len(alts[0]) == 1:
        return "SNP"
    if len(ref) < len(alts[0]):
        return "INS"
    if len(ref) > len(alts[0]):
        return "DEL"
    return "COMPLEX"


def region_annotation(pos: int, ref: str) -> str:
    end = pos + len(ref) - 1
    for start, stop, cds_name, _phase in CDS_INTERVALS:
        if pos <= stop and end >= start:
            return cds_name
    return "NON_CDS"


def add_synthetic_indels(
    header: list[str], records: list[list[str]]
) -> list[list[str]]:
    by_pos = {int(record[1]): record for record in records}
    synthetic_records: list[list[str]] = []
    for indel in SYNTHETIC_INDELS:
        source_record = by_pos[indel.source_pos]
        genotypes = extract_gt(source_record)
        info = (
            f"HV_SYNTHETIC;HV_TYPE={indel.variant_type};"
            f"HV_SOURCE_POS={indel.source_pos}"
        )
        synthetic_records.append(
            [
                source_record[0],
                str(indel.pos),
                indel.variant_id,
                indel.ref,
                indel.alt,
                ".",
                "PASS",
                info,
                "GT",
                *genotypes,
            ]
        )
    combined = [*records, *synthetic_records]
    combined.sort(key=lambda record: (record[0], int(record[1]), record[3], record[4]))
    expected_columns = len(header)
    for record in combined:
        if len(record) != expected_columns:
            raise ValueError(f"VCF column mismatch at {record[0]}:{record[1]}")
    return combined


def write_vcf(
    path: Path, meta: list[str], header: list[str], records: list[list[str]]
) -> None:
    extra_headers = [
        '##INFO=<ID=HV_SYNTHETIC,Number=0,Type=Flag,Description="Synthetic test variant; not observed data">',
        '##INFO=<ID=HV_TYPE,Number=1,Type=String,Description="Synthetic variant type">',
        '##INFO=<ID=HV_SOURCE_POS,Number=1,Type=Integer,Description="Position whose genotype pattern was copied for this synthetic record">',
        "##haploviz_fixture=synthetic_indels_added_original_records_unchanged",
    ]
    payload = "\n".join(
        [*meta, *extra_headers, "\t".join(header)]
        + ["\t".join(record) for record in records]
    ) + "\n"
    with path.open("wb") as raw_handle:
        with gzip.GzipFile(
            filename="", mode="wb", fileobj=raw_handle, mtime=0
        ) as gzip_handle:
            gzip_handle.write(payload.encode("utf-8"))


def build_variant_stats(
    records: list[list[str]], samples: list[str]
) -> pd.DataFrame:
    rows: list[dict[str, object]] = []
    thresholds = DEFAULTS["variant_filters"]
    for record in records:
        genotypes = extract_gt(record)
        classes = Counter(genotype_class(gt) for gt in genotypes)
        dosage_values = np.asarray([dosage(gt) for gt in genotypes], dtype=float)
        called = dosage_values[~np.isnan(dosage_values)]
        alt_frequency = float(called.sum() / (2 * called.size)) if called.size else np.nan
        maf = min(alt_frequency, 1 - alt_frequency) if not np.isnan(alt_frequency) else np.nan
        missing_rate = classes["missing"] / len(samples)
        heterozygosity_rate = classes["heterozygous"] / len(samples)
        fail_reasons: list[str] = []
        if thresholds["require_filter_pass"] and record[6] != "PASS":
            fail_reasons.append("FILTER_NOT_PASS")
        if missing_rate > thresholds["max_missing_rate"]:
            fail_reasons.append("HIGH_MISSING")
        if np.isnan(maf) or maf < thresholds["min_minor_allele_frequency"]:
            fail_reasons.append("LOW_MAF")
        max_heterozygosity = thresholds["max_heterozygosity_rate"]
        if (
            max_heterozygosity is not None
            and heterozygosity_rate > max_heterozygosity
        ):
            fail_reasons.append("HIGH_HETEROZYGOSITY")
        rows.append(
            {
                "chrom": record[0],
                "pos": int(record[1]),
                "id": record[2],
                "ref": record[3],
                "alt": record[4],
                "type": variant_type(record[3], record[4]),
                "filter": record[6],
                "region": region_annotation(int(record[1]), record[3]),
                "n_samples": len(samples),
                "n_called": int(len(samples) - classes["missing"]),
                "n_missing": int(classes["missing"]),
                "n_heterozygous": int(classes["heterozygous"]),
                "missing_rate": missing_rate,
                "heterozygosity_rate": heterozygosity_rate,
                "alt_allele_frequency": alt_frequency,
                "minor_allele_frequency": maf,
                "synthetic": "HV_SYNTHETIC" in record[7].split(";"),
                "pass_default": not fail_reasons,
                "fail_reason": ";".join(fail_reasons) if fail_reasons else ".",
            }
        )
    return pd.DataFrame(rows)


def build_sample_groups(samples: list[str]) -> pd.DataFrame:
    group_names = ("SOURCE_A", "SOURCE_B", "SOURCE_C", "SOURCE_D")
    groups = [
        group_names[
            int.from_bytes(
                hashlib.sha256(sample.encode("utf-8")).digest()[:4],
                byteorder="big",
            )
            % len(group_names)
        ]
        for sample in samples
    ]
    return pd.DataFrame({"sample_id": samples, "group": groups})


def build_selected_sites(
    records_by_pos: dict[int, list[str]], stats: pd.DataFrame
) -> pd.DataFrame:
    stats_by_pos = stats.set_index("pos")
    rows: list[dict[str, object]] = []
    for order, (pos, reason, force_include) in enumerate(SELECTED_POSITIONS, start=1):
        record = records_by_pos[pos]
        row = stats_by_pos.loc[pos]
        rows.append(
            {
                "chrom": record[0],
                "pos": pos,
                "id": record[2],
                "ref": record[3],
                "alt": record[4],
                "type": row["type"],
                "region": row["region"],
                "display_order": order,
                "enabled": 1,
                "force_include": int(force_include),
                "selection_reason": reason,
                "pass_default": int(bool(row["pass_default"])),
            }
        )
    return pd.DataFrame(rows)


def build_haplotype_tables(
    samples: list[str],
    selected_sites: pd.DataFrame,
    records_by_pos: dict[int, list[str]],
    groups: pd.DataFrame,
) -> tuple[pd.DataFrame, pd.DataFrame, pd.DataFrame]:
    positions = selected_sites.sort_values("display_order")["pos"].astype(int).tolist()
    genotype_by_pos = {pos: extract_gt(records_by_pos[pos]) for pos in positions}
    group_by_sample = groups.set_index("sample_id")["group"].to_dict()

    assignments: list[dict[str, object]] = []
    complete_patterns: list[str] = []
    for sample_index, sample_id in enumerate(samples):
        site_genotypes: list[str] = []
        reasons: list[str] = []
        heterozygous_site_count = 0
        for pos in positions:
            gt = canonical_unphased_gt(genotype_by_pos[pos][sample_index])
            classification = genotype_class(gt)
            if classification == "missing":
                reasons.append(f"missing@{pos}")
                site_genotypes.append("./.")
            else:
                if classification == "heterozygous":
                    heterozygous_site_count += 1
                site_genotypes.append(gt)
        pattern = ";".join(site_genotypes)
        if reasons:
            assignments.append(
                {
                    "sample_id": sample_id,
                    "group": group_by_sample[sample_id],
                    "haplotype_id": ".",
                    "allele_pattern": pattern,
                    "status": "excluded",
                    "exclusion_reason": ";".join(reasons),
                    "heterozygous_site_count": heterozygous_site_count,
                }
            )
        else:
            complete_patterns.append(pattern)
            assignments.append(
                {
                    "sample_id": sample_id,
                    "group": group_by_sample[sample_id],
                    "haplotype_id": "",
                    "allele_pattern": pattern,
                    "status": "included",
                    "exclusion_reason": ".",
                    "heterozygous_site_count": heterozygous_site_count,
                }
            )

    pattern_counts = Counter(complete_patterns)
    ordered_patterns = sorted(pattern_counts, key=lambda pattern: (-pattern_counts[pattern], pattern))
    haplotype_ids = {pattern: f"HAP{index:03d}" for index, pattern in enumerate(ordered_patterns, start=1)}
    for row in assignments:
        if row["status"] == "included":
            row["haplotype_id"] = haplotype_ids[str(row["allele_pattern"])]

    assignments_df = pd.DataFrame(assignments)
    included = assignments_df[assignments_df["status"] == "included"].copy()
    denominator = len(included)
    haplotype_rows: list[dict[str, object]] = []
    for pattern in ordered_patterns:
        haplotype_id = haplotype_ids[pattern]
        subset = included[included["allele_pattern"] == pattern]
        group_counts = subset["group"].value_counts().sort_index().to_dict()
        sample_count = len(subset)
        frequency = sample_count / denominator if denominator else 0.0
        is_rare = (
            sample_count < DEFAULTS["rare_haplotype"]["min_samples"]
            or frequency < DEFAULTS["rare_haplotype"]["min_frequency"]
        )
        haplotype_rows.append(
            {
                "haplotype_id": haplotype_id,
                "allele_pattern": pattern,
                "pattern_mode": "unphased_multilocus_genotype",
                "n_samples": sample_count,
                "frequency": frequency,
                "is_rare_default": is_rare,
                "group_counts": json.dumps(group_counts, ensure_ascii=False, sort_keys=True),
            }
        )
    haplotypes_df = pd.DataFrame(haplotype_rows)

    major = haplotypes_df[~haplotypes_df["is_rare_default"]].copy()
    rare = haplotypes_df[haplotypes_df["is_rare_default"]]
    display_rows = major.to_dict("records")
    if not rare.empty:
        rare_ids = rare["haplotype_id"].tolist()
        rare_samples = included[included["haplotype_id"].isin(rare_ids)]
        display_rows.append(
            {
                "haplotype_id": "OTHER_RARE",
                "allele_pattern": ".",
                "pattern_mode": "unphased_multilocus_genotype",
                "n_samples": int(rare["n_samples"].sum()),
                "frequency": float(rare["frequency"].sum()),
                "is_rare_default": True,
                "group_counts": json.dumps(
                    rare_samples["group"].value_counts().sort_index().to_dict(),
                    ensure_ascii=False,
                    sort_keys=True,
                ),
            }
        )
    display_df = pd.DataFrame(display_rows)
    return assignments_df, haplotypes_df, display_df


def write_metadata_files() -> None:
    cds_rows = [
        {
            "chrom": "Chr01",
            "start": start - 1,
            "end": end,
            "name": cds_name,
            "score": 0,
            "strand": "-",
            "gene_id": "Sobic.001G152901",
            "transcript_id": "XM_021457230.1",
            "phase": phase,
        }
        for start, end, cds_name, phase in CDS_INTERVALS
    ]
    cds_frame = pd.DataFrame(cds_rows)
    cds_frame.to_csv(
        OUTPUT_DIR / "cds_regions.bed",
        sep="\t",
        index=False,
        header=["#chrom", "start", "end", "name", "score", "strand", "gene_id", "transcript_id", "phase"],
    )
    pd.DataFrame(
        [
            {
                "region_id": "Sobic.001G152901",
                "chrom": "Chr01",
                "start": 12271155,
                "end": 12277309,
                "strand": "-",
                "gene_name": "Sh1",
                "description": "Sorghum shattering gene test region",
            }
        ]
    ).to_csv(OUTPUT_DIR / "regions.tsv", sep="\t", index=False)
    (OUTPUT_DIR / "default_config.json").write_text(
        json.dumps(DEFAULTS, ensure_ascii=False, indent=2) + "\n",
        encoding="utf-8",
    )


def write_readme(
    sample_count: int,
    record_count: int,
    haplotype_count: int,
    included_count: int,
) -> None:
    text = f"""# Sobic.001G152901 realistic-size test fixture

This fixture is based on the supplied regional VCF and is intended only for
HaploViz development and testing.

- Original VCF: `../Sobic.001G152901.vcf.gz` (unchanged)
- Derived VCF: `Sobic.001G152901.with_synthetic_indels.vcf.gz`
- Samples: {sample_count}
- Variants after adding synthetic INDELs: {record_count}
- Samples with complete selected-site genotypes: {included_count}
- Distinct complete patterns: {haplotype_count}

The three added INDEL records are deliberately synthetic. They are marked with
the `HV_SYNTHETIC` INFO flag and copy genotype patterns from nearby real SNPs.
They must not be interpreted as observed biological variants.

## Default processing assumptions

The regional VCF is small enough to load fully into memory. The fixture uses
standard gzip reading plus pandas/numpy; it does not require pysam.

Variant defaults:

- require `FILTER=PASS`
- missing rate <= 0.05
- minor allele frequency >= 0.01
- heterozygosity rate is reported but not filtered by default

Default genotype-combination mode:

- no missing genotype at a selected site
- unphased allele order is canonicalized
- `0/1`, `1/0`, `0|1`, and `1|0` are all treated as `0/1`
- heterozygous samples remain in the analysis

Because the supplied genotypes are unphased, the expected table represents
unphased multilocus genotype combinations rather than ordered chromosome
haplotypes. Only samples with missing selected-site genotypes are excluded;
their reasons remain explicit in `sample_haplotype_assignments.tsv`.

Low-frequency patterns are retained in `expected_haplotypes.tsv`; only the
display table collapses them into `OTHER_RARE`.

## Files

- `variant_stats.tsv`: per-site QC and default-filter decision
- `sample_groups.tsv`: two-column (`sample_id`, `group`) genotype-independent synthetic sources for pie-chart testing
- `selected_sites.tsv`: manual site order, including one explicit filter override
- `cds_regions.bed`: CDS intervals in 0-based half-open BED coordinates
- `regions.tsv`: gene-level region metadata in 1-based inclusive coordinates
- `sample_haplotype_assignments.tsv`: included/excluded state for every sample
- `expected_haplotypes.tsv`: complete uncollapsed expected patterns
- `expected_haplotype_display.tsv`: expected default display after rare collapse
- `default_config.json`: proposed lightweight processing defaults
"""
    (OUTPUT_DIR / "README.md").write_text(text, encoding="utf-8")


def main() -> None:
    if not SOURCE_VCF.exists():
        raise FileNotFoundError(SOURCE_VCF)
    OUTPUT_DIR.mkdir(parents=True, exist_ok=True)

    meta, header, original_records = read_vcf(SOURCE_VCF)
    samples = header[9:]
    combined_records = add_synthetic_indels(header, original_records)
    write_vcf(OUTPUT_VCF, meta, header, combined_records)

    records_by_pos = {int(record[1]): record for record in combined_records}
    stats = build_variant_stats(combined_records, samples)
    groups = build_sample_groups(samples)
    selected_sites = build_selected_sites(records_by_pos, stats)
    assignments, haplotypes, display = build_haplotype_tables(
        samples, selected_sites, records_by_pos, groups
    )

    stats.to_csv(OUTPUT_DIR / "variant_stats.tsv", sep="\t", index=False)
    groups.to_csv(OUTPUT_DIR / "sample_groups.tsv", sep="\t", index=False)
    selected_sites.to_csv(OUTPUT_DIR / "selected_sites.tsv", sep="\t", index=False)
    assignments.to_csv(
        OUTPUT_DIR / "sample_haplotype_assignments.tsv", sep="\t", index=False
    )
    haplotypes.to_csv(
        OUTPUT_DIR / "expected_haplotypes.tsv", sep="\t", index=False
    )
    display.to_csv(
        OUTPUT_DIR / "expected_haplotype_display.tsv", sep="\t", index=False
    )
    write_metadata_files()
    write_readme(
        sample_count=len(samples),
        record_count=len(combined_records),
        haplotype_count=len(haplotypes),
        included_count=int((assignments["status"] == "included").sum()),
    )

    summary = {
        "source_records": len(original_records),
        "synthetic_indels": len(SYNTHETIC_INDELS),
        "derived_records": len(combined_records),
        "samples": len(samples),
        "selected_sites": len(selected_sites),
        "included_samples": int((assignments["status"] == "included").sum()),
        "excluded_samples": int((assignments["status"] == "excluded").sum()),
        "distinct_haplotypes": len(haplotypes),
        "default_display_rows": len(display),
    }
    print(json.dumps(summary, ensure_ascii=False, indent=2))


if __name__ == "__main__":
    main()
