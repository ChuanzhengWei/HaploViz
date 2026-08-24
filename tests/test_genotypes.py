import unittest

from haploviz.genotypes import (
    canonical_unphased_gt,
    genotype_is_heterozygous,
    genotype_is_missing,
    summarize_genotypes,
)


class GenotypeTests(unittest.TestCase):
    def test_unphased_order_is_canonical(self) -> None:
        equivalents = ["0/1", "1/0", "0|1", "1|0"]
        self.assertEqual(
            {canonical_unphased_gt(value) for value in equivalents},
            {"0/1"},
        )
        self.assertEqual(canonical_unphased_gt("2/1"), "1/2")

    def test_missing_and_heterozygous_states(self) -> None:
        self.assertTrue(genotype_is_missing("0/."))
        self.assertTrue(genotype_is_heterozygous("1/0"))
        self.assertFalse(genotype_is_heterozygous("./."))
        self.assertFalse(genotype_is_heterozygous("1/1"))

    def test_multiallelic_stats(self) -> None:
        stats = summarize_genotypes(
            ["0/0", "0/1", "1/2", "2/2", "./."],
            alt_count=2,
        )
        self.assertEqual(stats.n_called, 4)
        self.assertEqual(stats.n_missing, 1)
        self.assertEqual(stats.n_heterozygous, 2)
        self.assertEqual(stats.allele_counts, {0: 3, 1: 2, 2: 3})
        self.assertAlmostEqual(stats.minor_allele_frequency, 0.625)


if __name__ == "__main__":
    unittest.main()

