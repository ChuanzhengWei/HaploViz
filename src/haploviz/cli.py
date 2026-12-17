from __future__ import annotations

import argparse
import json
from pathlib import Path

from .analysis import analyze
from .config import AnalysisConfig
from .output import staged_outputs, write_project_files
from .naming import validate_output_prefix
from .plot import render_default_plot, render_haplotype_plot
from .vcf import read_vcf


def _add_build_arguments(build: argparse.ArgumentParser) -> None:
    build.add_argument("--vcf", required=True, help="Regional .vcf or .vcf.gz")
    build.add_argument("--groups", help="Optional sample grouping TSV")
    build.add_argument("--sites", help="Optional selected-sites TSV")
    build.add_argument("--cds", help="Optional CDS BED file")
    build.add_argument("--config", help="Optional JSON configuration")
    build.add_argument("--output", required=True, help="Output directory")
    build.add_argument(
        "--prefix",
        help=(
            "Optional common file-name prefix, for example "
            "'gene1' -> gene1.project.json"
        ),
    )
    build.add_argument("--title", help="Optional title for the default figure")
    build.add_argument("--min-maf", type=float)
    build.add_argument("--max-missing-rate", type=float)
    build.add_argument("--max-heterozygosity-rate", type=float)
    build.add_argument("--max-sample-missing", type=int, help=(
        "Maximum missing selected sites per sample (default 0). "
        "Network construction requires complete calls for every included sample."
    ))
    build.add_argument("--rare-min-samples", type=int)
    build.add_argument("--rare-min-frequency", type=float)
    build.add_argument("--rare-action", choices=["collapse", "keep", "hide"])
    build.add_argument(
        "--display-mode",
        choices=["top_n", "cumulative", "rare"],
        help=(
            "Haplotype display selection: top_n, cumulative sample coverage, "
            "or the independent rare-haplotype policy"
        ),
    )
    build.add_argument(
        "--top-n",
        type=int,
        help="Number of most abundant haplotypes to display (default: 10)",
    )
    build.add_argument(
        "--cumulative-percent",
        type=float,
        help=(
            "Display the most abundant haplotypes until cumulative sample "
            "coverage reaches this percentage (greater than 0 and at most 100)"
        ),
    )
    build.add_argument(
        "--plot-formats",
        default="svg,png",
        help="Comma-separated default figure formats: svg,png,pdf",
    )
    build.add_argument(
        "--plot-type",
        choices=["network", "matrix"],
        default="network",
        help="Default visualization type (default: network)",
    )
    build.add_argument(
        "--no-plot",
        action="store_true",
        help="Skip the default visualization",
    )
    build.add_argument(
        "--allow-filtered",
        action="store_true",
        help="Do not require FILTER=PASS",
    )


def _build_parser() -> argparse.ArgumentParser:
    parser = argparse.ArgumentParser(
        prog="haploviz",
        description="Process a regional VCF into a HaploViz visualization project.",
    )
    subparsers = parser.add_subparsers(dest="command", required=True)
    build = subparsers.add_parser("build", help="Build a HaploViz project")
    _add_build_arguments(build)
    return parser


def _build_direct_parser(prog: str = "HaploViz.py") -> argparse.ArgumentParser:
    parser = argparse.ArgumentParser(
        prog=prog,
        description=(
            "Process a regional VCF and generate HaploViz result tables, "
            "default figures, and a Web visualization JSON file."
        ),
    )
    _add_build_arguments(parser)
    return parser


def _config_from_args(args: argparse.Namespace) -> AnalysisConfig:
    config = AnalysisConfig.from_json(args.config) if args.config else AnalysisConfig()
    if args.min_maf is not None:
        config.variant_filters.min_minor_allele_frequency = args.min_maf
    if args.max_missing_rate is not None:
        config.variant_filters.max_missing_rate = args.max_missing_rate
    if args.max_heterozygosity_rate is not None:
        config.variant_filters.max_heterozygosity_rate = args.max_heterozygosity_rate
    if args.max_sample_missing is not None:
        config.sample_filters.max_missing_selected_sites = args.max_sample_missing
    if args.rare_min_samples is not None:
        config.rare_haplotype.min_samples = args.rare_min_samples
    if args.rare_min_frequency is not None:
        config.rare_haplotype.min_frequency = args.rare_min_frequency
    if args.rare_action is not None:
        config.rare_haplotype.action = args.rare_action
    if args.display_mode is not None:
        config.haplotype_display.mode = args.display_mode
    if args.top_n is not None:
        config.haplotype_display.top_n = args.top_n
    if args.cumulative_percent is not None:
        config.haplotype_display.cumulative_frequency = (
            args.cumulative_percent / 100.0
        )
    if args.allow_filtered:
        config.variant_filters.require_filter_pass = False
    config.validate()
    return config


def _run_build(args: argparse.Namespace) -> int:
    config = _config_from_args(args)
    prefix = validate_output_prefix(args.prefix)
    vcf = read_vcf(args.vcf)
    result = analyze(
        vcf,
        config=config,
        groups_path=args.groups,
        selected_sites_path=args.sites,
        cds_path=args.cds,
    )
    output = Path(args.output).expanduser().resolve()
    with staged_outputs(output) as stage:
        project_path = write_project_files(
            stage,
            vcf,
            result,
            prefix=prefix,
        )
        plot_paths = []
        if not args.no_plot:
            formats = [
                value.strip()
                for value in args.plot_formats.split(",")
                if value.strip()
            ]
            plot_paths = render_default_plot(
                result,
                stage,
                title=args.title or _default_title(args.vcf),
                formats=formats,
                plot_type=args.plot_type,
                prefix=prefix,
            )
            if args.plot_type == "network":
                plot_paths.extend(
                    render_haplotype_plot(
                        result,
                        stage,
                        title=args.title or _default_title(args.vcf),
                        prefix=prefix,
                        formats=("svg", "png"),
                    )
                )
    project_path = output / project_path.name
    plot_paths = [output / path.name for path in plot_paths]
    summary = {
        "project": str(project_path),
        "samples": len(vcf.samples),
        "variants": len(vcf.variants),
        "selected_sites": len(result.site_payloads),
        "included_samples": int(
            (result.sample_assignments["status"] == "included").sum()
        ),
        "haplotypes": len(result.haplotype_payloads),
        "display_mode": config.haplotype_display.mode,
        "network_haplotypes": sum(
            payload["haplotype_id"] != "OTHER_RARE"
            for payload in result.display_payloads
        ),
        "display_rows": len(result.display_payloads),
        "plots": [str(path) for path in plot_paths],
        "warnings": result.warnings,
    }
    print(json.dumps(summary, ensure_ascii=False, indent=2))
    return 0


def main(argv: list[str] | None = None) -> int:
    parser = _build_parser()
    args = parser.parse_args(argv)
    if args.command == "build":
        return _run_build(args)
    parser.error(f"Unknown command: {args.command}")
    return 2


def main_direct(
    argv: list[str] | None = None,
    *,
    prog: str = "HaploViz.py",
) -> int:
    """Run the build command without requiring the ``build`` subcommand."""
    parser = _build_direct_parser(prog=prog)
    args = parser.parse_args(argv)
    return _run_build(args)


def _default_title(vcf_path: str) -> str:
    name = Path(vcf_path).name
    if name.lower().endswith(".gz"):
        name = name[:-3]
    if name.lower().endswith(".vcf"):
        name = name[:-4]
    return name


if __name__ == "__main__":
    raise SystemExit(main())
