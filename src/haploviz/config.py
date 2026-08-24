from __future__ import annotations

import json
from dataclasses import asdict, dataclass, field
from pathlib import Path
from typing import Any


@dataclass
class VariantFilterConfig:
    require_filter_pass: bool = True
    max_missing_rate: float = 0.05
    min_minor_allele_frequency: float = 0.01
    max_heterozygosity_rate: float | None = None


@dataclass
class SampleFilterConfig:
    max_missing_selected_sites: int = 0


@dataclass
class GenotypeModeConfig:
    phase_mode: str = "unphased"
    normalize_allele_order: bool = True


@dataclass
class RareHaplotypeConfig:
    min_samples: int = 3
    min_frequency: float = 0.01
    action: str = "collapse"


@dataclass
class HaplotypeDisplayConfig:
    mode: str = "top_n"
    top_n: int = 10
    cumulative_frequency: float = 0.90


@dataclass
class AnalysisConfig:
    variant_filters: VariantFilterConfig = field(default_factory=VariantFilterConfig)
    sample_filters: SampleFilterConfig = field(default_factory=SampleFilterConfig)
    genotype_mode: GenotypeModeConfig = field(default_factory=GenotypeModeConfig)
    rare_haplotype: RareHaplotypeConfig = field(default_factory=RareHaplotypeConfig)
    haplotype_display: HaplotypeDisplayConfig = field(
        default_factory=HaplotypeDisplayConfig
    )

    @classmethod
    def from_mapping(cls, raw: dict[str, Any]) -> "AnalysisConfig":
        rare_raw = {
            key: value
            for key, value in raw.get("rare_haplotype", {}).items()
            if key in {"min_samples", "min_frequency", "action"}
        }
        if rare_raw.get("action") == "collapse_for_display":
            rare_raw["action"] = "collapse"
        config = cls(
            variant_filters=VariantFilterConfig(**raw.get("variant_filters", {})),
            sample_filters=SampleFilterConfig(**raw.get("sample_filters", {})),
            genotype_mode=GenotypeModeConfig(
                **{
                    key: value
                    for key, value in raw.get("genotype_mode", {}).items()
                    if key in {"phase_mode", "normalize_allele_order"}
                }
            ),
            rare_haplotype=RareHaplotypeConfig(**rare_raw),
            haplotype_display=HaplotypeDisplayConfig(
                **{
                    key: value
                    for key, value in raw.get("haplotype_display", {}).items()
                    if key in {"mode", "top_n", "cumulative_frequency"}
                }
            ),
        )
        config.validate()
        return config

    @classmethod
    def from_json(cls, path: str | Path) -> "AnalysisConfig":
        raw = json.loads(Path(path).read_text(encoding="utf-8"))
        return cls.from_mapping(raw)

    def validate(self) -> None:
        if self.genotype_mode.phase_mode != "unphased":
            raise ValueError("HaploViz 0.1 supports unphased mode only")
        if not 0 <= self.variant_filters.max_missing_rate <= 1:
            raise ValueError("max_missing_rate must be between 0 and 1")
        if not 0 <= self.variant_filters.min_minor_allele_frequency <= 0.5:
            raise ValueError("min_minor_allele_frequency must be between 0 and 0.5")
        max_het = self.variant_filters.max_heterozygosity_rate
        if max_het is not None and not 0 <= max_het <= 1:
            raise ValueError("max_heterozygosity_rate must be null or between 0 and 1")
        if self.sample_filters.max_missing_selected_sites < 0:
            raise ValueError("max_missing_selected_sites cannot be negative")
        if self.rare_haplotype.min_samples < 1:
            raise ValueError("rare min_samples must be at least 1")
        if not 0 <= self.rare_haplotype.min_frequency <= 1:
            raise ValueError("rare min_frequency must be between 0 and 1")
        if self.rare_haplotype.action not in {"collapse", "keep", "hide"}:
            raise ValueError("rare action must be collapse, keep, or hide")
        if self.haplotype_display.mode not in {"top_n", "cumulative", "rare"}:
            raise ValueError(
                "haplotype display mode must be top_n, cumulative, or rare"
            )
        if self.haplotype_display.top_n < 1:
            raise ValueError("haplotype display top_n must be at least 1")
        if not 0 < self.haplotype_display.cumulative_frequency <= 1:
            raise ValueError(
                "haplotype display cumulative_frequency must be greater than 0 "
                "and no greater than 1"
            )

    def to_dict(self) -> dict[str, Any]:
        return asdict(self)
