import unittest

from haploviz.network import (
    genotype_distance,
    minimum_spanning_tree,
    pattern_distance,
    pegas_haplonet,
)


class NetworkTests(unittest.TestCase):
    def test_unphased_genotype_distance(self) -> None:
        self.assertEqual(genotype_distance("0/1", "1/0"), 0)
        self.assertEqual(genotype_distance("0/0", "0/1"), 1)
        self.assertEqual(genotype_distance("0/0", "1/1"), 2)
        self.assertEqual(genotype_distance("0/1", "1/2"), 1)

    def test_pattern_distance_sums_sites(self) -> None:
        self.assertEqual(
            pattern_distance("0/0;0/1;1/1", "0/1;1/0;0/0"),
            3,
        )

    def test_minimum_spanning_tree_is_connected(self) -> None:
        nodes = [
            {"haplotype_id": "H1", "allele_pattern": "0/0;0/0"},
            {"haplotype_id": "H2", "allele_pattern": "0/1;0/0"},
            {"haplotype_id": "H3", "allele_pattern": "1/1;0/0"},
            {"haplotype_id": "H4", "allele_pattern": "1/1;0/1"},
        ]
        edges = minimum_spanning_tree(nodes)
        self.assertEqual(len(edges), len(nodes) - 1)
        self.assertEqual([edge["distance"] for edge in edges], [1, 1, 1])
        connected_ids = {
            node_id
            for edge in edges
            for node_id in (edge["source"], edge["target"])
        }
        self.assertEqual(connected_ids, {"H1", "H2", "H3", "H4"})

    def test_equal_step_cycles_become_alternative_links(self) -> None:
        nodes = [
            {"haplotype_id": "H1", "allele_pattern": "0/0;0/0"},
            {"haplotype_id": "H2", "allele_pattern": "0/1;0/0"},
            {"haplotype_id": "H3", "allele_pattern": "0/0;0/1"},
            {"haplotype_id": "H4", "allele_pattern": "0/1;0/1"},
        ]
        backbone, alternatives = pegas_haplonet(nodes)
        self.assertEqual(len(backbone), 3)
        self.assertTrue(
            any(edge["distance"] == 1 for edge in alternatives)
        )


if __name__ == "__main__":
    unittest.main()
