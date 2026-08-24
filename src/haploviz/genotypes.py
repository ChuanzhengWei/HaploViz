from __future__ import annotations

from collections import Counter
from dataclasses import dataclass


MISSING_TOKENS = {"", ".", "./.", ".|."}


def canonical_unphased_gt(gt: str) -> str:
    gt = gt.strip().replace("|", "/")
    if gt in MISSING_TOKENS:
        return "./."
    alleles = gt.split("/")
    if not alleles or any(allele in {"", "."} for allele in alleles):
        return "./."
    try:
        ordered = sorted(alleles, key=int)
    except ValueError:
        ordered = sorted(alleles)
    return "/".join(ordered)


def genotype_is_missing(gt: str) -> bool:
    return canonical_unphased_gt(gt) == "./."


def genotype_is_heterozygous(gt: str) -> bool:
    normalized = canonical_unphased_gt(gt)
    if normalized == "./.":
        return False
    return len(set(normalized.split("/"))) > 1


def genotype_alleles(gt: str) -> tuple[int, ...] | None:
    normalized = canonical_unphased_gt(gt)
    if normalized == "./.":
        return None
    try:
        return tuple(int(allele) for allele in normalized.split("/"))
    except ValueError as exc:
        raise ValueError(f"Non-numeric genotype allele: {gt}") from exc


@dataclass(frozen=True)
class GenotypeStats:
    n_samples: int
    n_called: int
    n_missing: int
    n_heterozygous: int
    missing_rate: float
    heterozygosity_rate: float
    allele_counts: dict[int, int]
    allele_frequencies: dict[int, float]
    minor_allele_frequency: float


def summarize_genotypes(genotypes: list[str], alt_count: int) -> GenotypeStats:
    allele_counts: Counter[int] = Counter()
    missing = 0
    heterozygous = 0
    for gt in genotypes:
        alleles = genotype_alleles(gt)
        if alleles is None:
            missing += 1
            continue
        if any(allele < 0 or allele > alt_count for allele in alleles):
            raise ValueError(f"Genotype allele index exceeds ALT count: {gt}")
        allele_counts.update(alleles)
        if len(set(alleles)) > 1:
            heterozygous += 1
    total_alleles = sum(allele_counts.values())
    frequencies = {
        allele: count / total_alleles
        for allele, count in sorted(allele_counts.items())
    }
    maf = 1.0 - max(frequencies.values()) if frequencies else 0.0
    n_samples = len(genotypes)
    return GenotypeStats(
        n_samples=n_samples,
        n_called=n_samples - missing,
        n_missing=missing,
        n_heterozygous=heterozygous,
        missing_rate=missing / n_samples if n_samples else 0.0,
        heterozygosity_rate=heterozygous / n_samples if n_samples else 0.0,
        allele_counts=dict(sorted(allele_counts.items())),
        allele_frequencies=frequencies,
        minor_allele_frequency=maf,
    )

