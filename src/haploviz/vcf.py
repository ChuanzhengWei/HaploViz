from __future__ import annotations

import gzip
from dataclasses import dataclass
from pathlib import Path
from typing import Iterator, TextIO


@dataclass(frozen=True)
class VariantRecord:
    chrom: str
    pos: int
    variant_id: str
    ref: str
    alts: tuple[str, ...]
    qual: str
    filter_value: str
    info: str
    format_keys: tuple[str, ...]
    sample_values: tuple[str, ...]

    @property
    def alt_text(self) -> str:
        return ",".join(self.alts)

    @property
    def site_key(self) -> str:
        return f"{self.chrom}:{self.pos}:{self.ref}:{self.alt_text}"

    @property
    def variant_type(self) -> str:
        if len(self.alts) > 1:
            return "MULTIALLELIC"
        alt = self.alts[0]
        if len(self.ref) == 1 and len(alt) == 1:
            return "SNP"
        if len(self.ref) < len(alt):
            return "INS"
        if len(self.ref) > len(alt):
            return "DEL"
        return "COMPLEX"

    @property
    def is_synthetic(self) -> bool:
        return "HV_SYNTHETIC" in self.info.split(";")

    def genotypes(self) -> list[str]:
        if "GT" not in self.format_keys:
            return ["."] * len(self.sample_values)
        gt_index = self.format_keys.index("GT")
        values: list[str] = []
        for sample_value in self.sample_values:
            fields = sample_value.split(":")
            values.append(fields[gt_index] if gt_index < len(fields) else ".")
        return values


@dataclass(frozen=True)
class VCFData:
    path: Path
    meta_lines: tuple[str, ...]
    samples: tuple[str, ...]
    variants: tuple[VariantRecord, ...]


def _open_text(path: Path) -> TextIO:
    with path.open("rb") as probe:
        magic = probe.read(2)
    if magic == b"\x1f\x8b":
        return gzip.open(path, "rt", encoding="utf-8")
    return path.open("rt", encoding="utf-8")


def _data_lines(handle: TextIO) -> Iterator[str]:
    for raw_line in handle:
        line = raw_line.rstrip("\r\n")
        if line:
            yield line


def read_vcf(path: str | Path) -> VCFData:
    resolved = Path(path).expanduser().resolve()
    if not resolved.exists():
        raise FileNotFoundError(resolved)

    meta_lines: list[str] = []
    samples: tuple[str, ...] | None = None
    variants: list[VariantRecord] = []
    with _open_text(resolved) as handle:
        for line in _data_lines(handle):
            if line.startswith("##"):
                meta_lines.append(line)
                continue
            if line.startswith("#CHROM"):
                header = line.split("\t")
                if len(header) < 9:
                    raise ValueError("VCF header must contain at least 9 columns")
                samples = tuple(header[9:])
                if len(samples) != len(set(samples)):
                    raise ValueError("VCF contains duplicate sample names")
                continue
            if line.startswith("#"):
                continue
            if samples is None:
                raise ValueError("VCF data record found before #CHROM header")
            fields = line.split("\t")
            if len(fields) != 9 + len(samples):
                raise ValueError(
                    f"VCF column count mismatch at {fields[0]}:{fields[1]}"
                )
            alts = tuple(fields[4].split(","))
            if not alts or alts == (".",):
                raise ValueError(f"VCF record has no ALT at {fields[0]}:{fields[1]}")
            variants.append(
                VariantRecord(
                    chrom=fields[0],
                    pos=int(fields[1]),
                    variant_id=fields[2],
                    ref=fields[3],
                    alts=alts,
                    qual=fields[5],
                    filter_value=fields[6],
                    info=fields[7],
                    format_keys=tuple(fields[8].split(":")),
                    sample_values=tuple(fields[9:]),
                )
            )

    if samples is None:
        raise ValueError("VCF #CHROM header not found")
    if not variants:
        raise ValueError("VCF contains no variant records")
    return VCFData(
        path=resolved,
        meta_lines=tuple(meta_lines),
        samples=samples,
        variants=tuple(variants),
    )

