import json
import subprocess
import sys
import tempfile
import unittest
from pathlib import Path


ROOT = Path(__file__).resolve().parents[1]
LAUNCHER = ROOT / "HaploViz.py"


class LauncherTests(unittest.TestCase):
    def test_direct_help_does_not_require_build_subcommand(self) -> None:
        completed = subprocess.run(
            [sys.executable, str(LAUNCHER), "--help"],
            cwd=ROOT,
            check=False,
            capture_output=True,
            text=True,
        )
        self.assertEqual(completed.returncode, 0, completed.stderr)
        self.assertIn("usage: HaploViz.py", completed.stdout)
        self.assertIn("--vcf", completed.stdout)
        self.assertNotIn("{build}", completed.stdout)

    def test_direct_launcher_builds_tables_json_and_skips_plot_on_request(
        self,
    ) -> None:
        with tempfile.TemporaryDirectory() as temp_dir:
            completed = subprocess.run(
                [
                    sys.executable,
                    str(LAUNCHER),
                    "--vcf",
                    str(ROOT / "test_data" / "target_region.vcf"),
                    "--output",
                    temp_dir,
                    "--no-plot",
                ],
                cwd=ROOT,
                check=False,
                capture_output=True,
                text=True,
            )
            self.assertEqual(completed.returncode, 0, completed.stderr)
            summary = json.loads(completed.stdout)
            self.assertEqual(summary["samples"], 12)
            self.assertEqual(summary["plots"], [])
            output = Path(temp_dir)
            self.assertTrue((output / "project.json").is_file())
            self.assertTrue((output / "variant_stats.tsv").is_file())
            self.assertTrue((output / "selected_sites.tsv").is_file())
            self.assertTrue((output / "sample_assignments.tsv").is_file())
            self.assertTrue((output / "haplotypes.tsv").is_file())
            self.assertTrue((output / "display_haplotypes.tsv").is_file())

    def test_prefix_applies_to_all_outputs_and_adds_haplotype_plot(
        self,
    ) -> None:
        with tempfile.TemporaryDirectory() as temp_dir:
            prefix = "region-test"
            completed = subprocess.run(
                [
                    sys.executable,
                    str(LAUNCHER),
                    "--vcf",
                    str(ROOT / "test_data" / "target_region.vcf"),
                    "--output",
                    temp_dir,
                    "--prefix",
                    prefix,
                ],
                cwd=ROOT,
                check=False,
                capture_output=True,
                text=True,
            )
            self.assertEqual(completed.returncode, 0, completed.stderr)
            expected = {
                f"{prefix}.project.json",
                f"{prefix}.variant_stats.tsv",
                f"{prefix}.selected_sites.tsv",
                f"{prefix}.sample_assignments.tsv",
                f"{prefix}.haplotypes.tsv",
                f"{prefix}.display_haplotypes.tsv",
                f"{prefix}.haplotype_network.svg",
                f"{prefix}.haplotype_network.png",
                f"{prefix}.haplotype_plot.svg",
                f"{prefix}.haplotype_plot.png",
            }
            observed = {
                path.name for path in Path(temp_dir).iterdir() if path.is_file()
            }
            self.assertEqual(observed, expected)
            summary = json.loads(completed.stdout)
            self.assertEqual(
                Path(summary["project"]).name,
                f"{prefix}.project.json",
            )
            self.assertEqual(
                {Path(path).name for path in summary["plots"]},
                {
                    f"{prefix}.haplotype_network.svg",
                    f"{prefix}.haplotype_network.png",
                    f"{prefix}.haplotype_plot.svg",
                    f"{prefix}.haplotype_plot.png",
                },
            )

    def test_cumulative_display_cli_uses_sample_coverage_percent(self) -> None:
        with tempfile.TemporaryDirectory() as temp_dir:
            completed = subprocess.run(
                [
                    sys.executable,
                    str(LAUNCHER),
                    "--vcf",
                    str(ROOT / "test_data" / "target_region.vcf"),
                    "--output",
                    temp_dir,
                    "--display-mode",
                    "cumulative",
                    "--cumulative-percent",
                    "80",
                    "--no-plot",
                ],
                cwd=ROOT,
                check=False,
                capture_output=True,
                text=True,
            )
            self.assertEqual(completed.returncode, 0, completed.stderr)
            project = json.loads(
                (Path(temp_dir) / "project.json").read_text(encoding="utf-8")
            )
            self.assertEqual(project["network"]["selection"]["mode"], "cumulative")
            self.assertEqual(
                project["network"]["selection"]["cumulative_frequency"],
                0.8,
            )
            self.assertGreaterEqual(
                project["network"]["selection"]["frequency"],
                0.8,
            )


if __name__ == "__main__":
    unittest.main()
