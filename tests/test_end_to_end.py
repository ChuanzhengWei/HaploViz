import csv
import json
import tempfile
import unittest
from pathlib import Path

from haploviz.analysis import analyze
from haploviz.config import AnalysisConfig
from haploviz.output import write_outputs
from haploviz.plot import render_default_plot
from haploviz.vcf import read_vcf


ROOT = Path(__file__).resolve().parents[1]
FIXTURE = ROOT / "test_data" / "regional_fixture"


class EndToEndTests(unittest.TestCase):
    def test_bundled_web_example_uses_consistent_test_identities(self) -> None:
        project = json.loads((ROOT / "test_data/test_json/demo.project.json").read_text(encoding="utf-8"))
        vcf = read_vcf(FIXTURE / "test_variants.vcf.gz")
        self.assertEqual(project["source"]["file_name"], "test_variants.vcf.gz")
        self.assertEqual(project["source"]["vcf"], "test_data/regional_fixture/test_variants.vcf.gz")
        self.assertEqual({s["sample_id"] for s in project["sample_assignments"]}, set(vcf.samples))
        self.assertTrue(all(s.startswith("TEST_SAMPLE_") for s in vcf.samples))
        self.assertEqual({g["name"] for g in project["groups"]}, {f"TEST_GROUP_{c}" for c in "ABCD"})
        self.assertTrue(all(s["chrom"] == "chrTEST1" for s in project["sites"]))
        included = {s["sample_id"] for s in project["sample_assignments"] if s["status"] == "included"}
        members = [s for h in project["haplotypes"] for s in h["sample_ids"]]
        self.assertEqual(set(members), included)
        self.assertEqual(len(members), len(included))
        self.assertEqual(project["summary"]["n_haplotypes"], 54)
        self.assertEqual(len(project["network"]["nodes"]), 10)
        self.assertEqual(len(project["network"]["complete"]["node_ids"]), 54)
        with (FIXTURE / "expected_haplotypes.tsv").open(encoding="utf-8") as handle:
            expected = {row["allele_pattern"]: (row["haplotype_id"], int(row["n_samples"]))
                        for row in csv.DictReader(handle, delimiter="\t")}
        self.assertEqual(expected, {row["allele_pattern"]: (row["haplotype_id"], row["n_samples"])
                                    for row in project["haplotypes"]})

    def test_build_without_optional_metadata(self) -> None:
        vcf = read_vcf(ROOT / "test_data" / "target_region.vcf")
        result = analyze(vcf)
        self.assertEqual(len(vcf.samples), 12)
        self.assertGreater(len(result.site_payloads), 0)
        self.assertEqual(result.groups["group"].unique().tolist(), ["ALL"])
        self.assertTrue(
            result.sample_assignments["allele_pattern"]
            .str.contains("/")
            .all()
        )

    def test_regional_fixture_build(self) -> None:
        vcf = read_vcf(
            FIXTURE / "test_variants.vcf.gz"
        )
        config = AnalysisConfig.from_json(FIXTURE / "default_config.json")
        result = analyze(
            vcf,
            config=config,
            groups_path=FIXTURE / "sample_groups.tsv",
            selected_sites_path=FIXTURE / "selected_sites.tsv",
            cds_path=FIXTURE / "cds_regions.bed",
        )
        group_input = __import__("pandas").read_csv(
            FIXTURE / "sample_groups.tsv",
            sep="\t",
        )
        self.assertEqual(group_input.columns.tolist(), ["sample_id", "group"])
        self.assertEqual(result.groups["group"].nunique(), 4)
        self.assertEqual(result.groups["color"].nunique(), 4)
        self.assertEqual(len(vcf.samples), 1231)
        self.assertEqual(len(vcf.variants), 17)
        self.assertEqual(len(result.site_payloads), 10)
        self.assertEqual(
            result.sample_assignments["status"].value_counts().to_dict(),
            {"included": 1184, "excluded": 47},
        )
        self.assertEqual(len(result.haplotype_payloads), 54)
        self.assertEqual(len(result.display_payloads), 10)
        self.assertFalse(
            result.sample_assignments["allele_pattern"]
            .str.contains(r"1/0|\|", regex=True)
            .any()
        )

        with tempfile.TemporaryDirectory() as temp_dir:
            project_path = write_outputs(temp_dir, vcf, result)
            project = json.loads(project_path.read_text(encoding="utf-8"))
            self.assertEqual(project["schema_version"], "1.0")
            self.assertEqual(project["summary"]["n_haplotypes"], 54)
            self.assertEqual(project["summary"]["n_display_rows"], 10)
            self.assertEqual(project["summary"]["n_network_haplotypes"], 10)
            self.assertEqual(len(project["network"]["nodes"]), 10)
            self.assertEqual(len(project["network"]["edges"]), 9)
            self.assertEqual(project["network"]["method"], "pegas_haploNet")
            self.assertEqual(project["network"]["selection"]["mode"], "top_n")
            self.assertIn("alternative_edges", project["network"])
            self.assertEqual(
                len(project["network"]["complete"]["node_ids"]),
                54,
            )
            self.assertEqual(
                len(project["network"]["complete"]["edges"]),
                53,
            )
            self.assertEqual(project["network"]["omitted"]["n_haplotypes"], 44)
            self.assertEqual(
                project["settings"]["genotype_mode"]["phase_mode"],
                "unphased",
            )
            plot_paths = render_default_plot(
                result,
                temp_dir,
                title="HaploViz test",
                formats=("svg", "png"),
            )
            self.assertEqual({path.suffix for path in plot_paths}, {".svg", ".png"})
            self.assertEqual(
                {path.stem for path in plot_paths},
                {"haplotype_network"},
            )
            self.assertTrue(all(path.stat().st_size > 1000 for path in plot_paths))


if __name__ == "__main__":
    unittest.main()
