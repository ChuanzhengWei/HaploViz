import unittest

from haploviz.analysis import select_display_haplotypes
from haploviz.config import AnalysisConfig


def _payload(rank: int, count: int, total: int, *, rare: bool) -> dict:
    return {
        "haplotype_id": f"HAP-{rank}",
        "display_label": f"HAP {rank}",
        "allele_pattern": f"{rank}/{rank}",
        "genotypes": [f"{rank}/{rank}"],
        "n_samples": count,
        "frequency": count / total,
        "is_rare": rare,
        "group_counts": {"ALL": count},
        "sample_ids": [f"S{rank}-{index}" for index in range(count)],
    }


class DisplaySelectionTests(unittest.TestCase):
    def test_default_selects_top_ten_independently_of_rare_flags(self) -> None:
        counts = list(range(12, 0, -1))
        total = sum(counts)
        payloads = [
            _payload(rank, count, total, rare=True)
            for rank, count in enumerate(counts, start=1)
        ]

        selected = select_display_haplotypes(payloads, AnalysisConfig())

        self.assertEqual(len(selected), 10)
        self.assertEqual(
            [payload["n_samples"] for payload in selected],
            counts[:10],
        )

    def test_cumulative_mode_includes_the_haplotype_crossing_target(self) -> None:
        counts = [50, 25, 15, 10]
        config = AnalysisConfig()
        config.haplotype_display.mode = "cumulative"
        config.haplotype_display.cumulative_frequency = 0.80
        payloads = [
            _payload(rank, count, 100, rare=False)
            for rank, count in enumerate(counts, start=1)
        ]

        selected = select_display_haplotypes(payloads, config)

        self.assertEqual(
            [payload["n_samples"] for payload in selected],
            [50, 25, 15],
        )
        self.assertGreaterEqual(
            sum(payload["frequency"] for payload in selected),
            0.80,
        )

    def test_rare_mode_remains_an_independent_selection_policy(self) -> None:
        counts = [70, 20, 7, 2, 1]
        config = AnalysisConfig()
        config.haplotype_display.mode = "rare"
        config.rare_haplotype.action = "collapse"
        payloads = [
            _payload(rank, count, 100, rare=count < 3)
            for rank, count in enumerate(counts, start=1)
        ]

        selected = select_display_haplotypes(payloads, config)

        self.assertEqual(
            [payload["n_samples"] for payload in selected[:-1]],
            [70, 20, 7],
        )
        self.assertEqual(selected[-1]["haplotype_id"], "OTHER_RARE")
        self.assertEqual(selected[-1]["n_samples"], 3)


if __name__ == "__main__":
    unittest.main()
