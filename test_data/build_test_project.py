"""Rebuild the portable Web example from the generic regression fixture."""
from pathlib import Path
import json
import sys
import tempfile

ROOT = Path(__file__).resolve().parent
sys.path.insert(0, str(ROOT.parent / "src"))

from haploviz.analysis import analyze
from haploviz.config import AnalysisConfig
from haploviz.output import write_outputs
from haploviz.vcf import read_vcf


def main() -> None:
    fixture = ROOT / "regional_fixture"
    vcf = read_vcf(fixture / "test_variants.vcf.gz")
    result = analyze(
        vcf, config=AnalysisConfig.from_json(fixture / "default_config.json"),
        groups_path=fixture / "sample_groups.tsv",
        selected_sites_path=fixture / "selected_sites.tsv",
        cds_path=fixture / "cds_regions.bed",
    )
    with tempfile.TemporaryDirectory() as temp:
        project = json.loads(write_outputs(temp, vcf, result).read_text(encoding="utf-8"))
    # Keep the distributed example deterministic and free of machine-specific paths.
    project["source"] = {"vcf": "test_data/regional_fixture/test_variants.vcf.gz", "file_name": "test_variants.vcf.gz"}
    project["view"]["title"] = "HaploViz Test Project"
    project["created_at"] = "2026-12-17T00:00:00+00:00"
    destination = ROOT / "test_json" / "demo.project.json"
    destination.parent.mkdir(exist_ok=True)
    destination.write_text(json.dumps(project, ensure_ascii=False, indent=2) + "\n", encoding="utf-8")
    print(json.dumps({"project": str(destination), **project["summary"]}, indent=2))


if __name__ == "__main__":
    main()
