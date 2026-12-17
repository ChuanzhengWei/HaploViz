import tempfile
import unittest
from pathlib import Path
from unittest.mock import patch

from haploviz.analysis import analyze
from haploviz.cli import main_direct
from haploviz.output import staged_outputs
from haploviz.vcf import read_vcf


class IntegrityTests(unittest.TestCase):
    def setUp(self):
        tmp = tempfile.TemporaryDirectory()
        self.addCleanup(tmp.cleanup)
        self.root = Path(tmp.name)
        self.vcf = self.root / "in.vcf"
        self.row = "chr1 1 a A G . PASS . GT 0/0 1/1 0/0"

    def data(self, *rows):
        self.vcf.write_text(
            "##fileformat=VCFv4.2\n#CHROM\tPOS\tID\tREF\tALT\tQUAL\tFILTER\tINFO\tFORMAT\tNA\tS2\tS3\n"
            + "".join(row.replace(" ", "\t") + "\n" for row in rows)
        )
        return read_vcf(self.vcf)

    def test_filtered_to_zero_is_not_a_haplotype(self):
        with self.assertRaisesRegex(ValueError, "No selected sites"):
            analyze(self.data(self.row.replace("PASS", "LowQual")))

    def test_duplicate_variants_cannot_override_filters_or_double_distance(self):
        for first in (self.row, self.row.replace("PASS", "LowQual"), self.row.replace("1/1", "0/1")):
            with self.assertRaisesRegex(ValueError, "Duplicate VCF site chr1:1:A:G"):
                analyze(self.data(first, self.row))
        result = analyze(self.data(self.row, self.row.replace("A G", "A T")))
        self.assertEqual(len(result.site_payloads), 2)

    def test_literal_identifiers_and_optional_blanks(self):
        groups = self.root / "groups.tsv"
        groups.write_text("sample_id\tgroup\tcolor\tdisplay_order\nNA\tNA\t\t\nS2\tNULL\t\t\n")
        result = analyze(self.data(self.row), groups_path=groups)
        self.assertEqual(list(result.groups.group), ["NA", "NULL", "UNGROUPED"])
        groups.write_text("sample_id\tgroup\nNA\t \n")
        with self.assertRaisesRegex(ValueError, "empty group"):
            analyze(self.data(self.row), groups_path=groups)

    def test_failure_before_or_after_tables_preserves_previous_outputs(self):
        self.data(self.row.replace("0/0", "./.", 1))
        args = ["--vcf", str(self.vcf), "--output", str(self.root), "--max-missing-rate", "1"]
        for name in ("sample_assignments.tsv", "project.json", "figure.png"):
            (self.root / name).write_bytes(b"previous")
        prior = {p.name: p.read_bytes() for p in self.root.iterdir()}
        with self.assertRaisesRegex(ValueError, "missing genotypes: 1"):
            main_direct(args + ["--max-sample-missing", "1"])
        with patch("haploviz.cli.render_default_plot", side_effect=RuntimeError("plot failed")):
            with self.assertRaisesRegex(RuntimeError, "plot failed"):
                main_direct(args)
        self.assertEqual(prior, {p.name: p.read_bytes() for p in self.root.iterdir()})

    def test_mid_publish_failure_rolls_back(self):
        (self.root / "old.tsv").write_bytes(b"previous")
        replace = Path.replace
        def fail_on_json(src, dest):
            if dest.name == "project.json":
                raise PermissionError("locked")
            return replace(src, dest)
        with patch.object(Path, "replace", fail_on_json), self.assertRaises(PermissionError):
            with staged_outputs(self.root) as stage:
                for name in ("old.tsv", "new.tsv", "project.json"):
                    (stage / name).write_bytes(b"new")
        self.assertEqual({p.name: p.read_bytes() for p in self.root.iterdir()}, {"old.tsv": b"previous"})
