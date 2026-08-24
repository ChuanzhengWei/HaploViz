from __future__ import annotations

from collections import Counter
from typing import Any

from .analysis import AnalysisResult


def _alleles(genotype: str) -> list[str]:
    normalized = genotype.replace("|", "/")
    alleles = normalized.split("/")
    if not alleles or any(allele in {"", "."} for allele in alleles):
        raise ValueError(f"Network distance requires a complete genotype: {genotype!r}")
    return alleles


def genotype_distance(left: str, right: str) -> int:
    """Return the minimum number of allele-copy replacements between genotypes."""
    left_counts = Counter(_alleles(left))
    right_counts = Counter(_alleles(right))
    shared = sum(
        min(left_counts[allele], right_counts[allele])
        for allele in left_counts.keys() | right_counts.keys()
    )
    return max(sum(left_counts.values()), sum(right_counts.values())) - shared


def pattern_distance(left: str, right: str) -> int:
    """Sum unphased genotype distances across the selected sites."""
    left_genotypes = left.split(";")
    right_genotypes = right.split(";")
    if len(left_genotypes) != len(right_genotypes):
        raise ValueError("Haplotype patterns must contain the same number of sites")
    return sum(
        genotype_distance(left_gt, right_gt)
        for left_gt, right_gt in zip(left_genotypes, right_genotypes)
    )


class _DisjointSet:
    def __init__(self, values: list[str]) -> None:
        self.parent = {value: value for value in values}

    def find(self, value: str) -> str:
        parent = self.parent[value]
        if parent != value:
            self.parent[value] = self.find(parent)
        return self.parent[value]

    def union(self, left: str, right: str) -> bool:
        left_root = self.find(left)
        right_root = self.find(right)
        if left_root == right_root:
            return False
        if left_root < right_root:
            self.parent[right_root] = left_root
        else:
            self.parent[left_root] = right_root
        return True


def pegas_haplonet(
    nodes: list[dict[str, Any]],
) -> tuple[list[dict[str, Any]], list[dict[str, Any]]]:
    """Reproduce pegas' stepwise haploNet backbone and alternative links."""
    if len(nodes) < 2:
        return [], []
    node_ids = [str(node["haplotype_id"]) for node in nodes]
    patterns = [str(node["allele_pattern"]) for node in nodes]
    candidates: list[tuple[int, int, int]] = []
    for left_index in range(len(nodes) - 1):
        for right_index in range(left_index + 1, len(nodes)):
            candidates.append(
                (
                    pattern_distance(
                        patterns[left_index],
                        patterns[right_index],
                    ),
                    left_index,
                    right_index,
                )
            )
    candidates.sort()

    sets = _DisjointSet(node_ids)
    backbone: list[dict[str, Any]] = []
    alternatives: list[dict[str, Any]] = []
    cursor = 0
    while cursor < len(candidates):
        distance = candidates[cursor][0]
        step_pairs: list[tuple[int, int]] = []
        while cursor < len(candidates) and candidates[cursor][0] == distance:
            _, left_index, right_index = candidates[cursor]
            step_pairs.append((left_index, right_index))
            cursor += 1
        for left_index, right_index in step_pairs:
            source = node_ids[left_index]
            target = node_ids[right_index]
            edge = {
                "source": source,
                "target": target,
                "distance": distance,
            }
            if sets.union(source, target):
                backbone.append(edge)
            else:
                alternatives.append(edge)
        if len(backbone) == len(nodes) - 1:
            break
    return backbone, alternatives


def minimum_spanning_tree(nodes: list[dict[str, Any]]) -> list[dict[str, Any]]:
    """Return the backbone of the pegas-style stepwise network."""
    backbone, _ = pegas_haplonet(nodes)
    return backbone


def build_network_payload(result: AnalysisResult) -> dict[str, Any]:
    """Prepare real genotype nodes and their minimum-change network."""
    all_nodes = [dict(payload) for payload in result.haplotype_payloads]
    displayed_ids = {
        str(payload["haplotype_id"])
        for payload in result.display_payloads
        if str(payload["haplotype_id"]) != "OTHER_RARE"
    }
    nodes = [
        node
        for node in all_nodes
        if str(node["haplotype_id"]) in displayed_ids
    ]

    fallback_used = False
    if not nodes and all_nodes:
        nodes = [all_nodes[0]]
        fallback_used = True

    for node in nodes:
        display_label = str(node.get("display_label", node["haplotype_id"]))
        node["network_label"] = (
            "H" + display_label[4:]
            if display_label.startswith("HAP ")
            else display_label
        )

    shown_ids = {str(node["haplotype_id"]) for node in nodes}
    omitted = [node for node in all_nodes if node["haplotype_id"] not in shown_ids]
    omitted_samples = sum(int(node["n_samples"]) for node in omitted)
    omitted_frequency = sum(float(node["frequency"]) for node in omitted)
    omitted_rare = [node for node in omitted if bool(node["is_rare"])]
    omitted_rare_samples = sum(
        int(node["n_samples"]) for node in omitted_rare
    )
    omitted_rare_frequency = sum(
        float(node["frequency"]) for node in omitted_rare
    )
    shown_samples = sum(int(node["n_samples"]) for node in nodes)
    shown_frequency = sum(float(node["frequency"]) for node in nodes)
    edges, alternative_edges = pegas_haplonet(nodes)
    complete_edges, complete_alternative_edges = pegas_haplonet(all_nodes)
    display = result.config.haplotype_display
    return {
        "method": "pegas_haploNet",
        "backbone_method": "stepwise_minimum_spanning_tree",
        "distance": {
            "name": "allele_copy_substitutions",
            "description": (
                "Sum of the minimum allele-copy replacements between unphased "
                "genotypes across selected sites"
            ),
        },
        "nodes": nodes,
        "edges": edges,
        "alternative_edges": alternative_edges,
        "default_alternative_edge_threshold": [1, 2],
        "selection": {
            "mode": display.mode,
            "top_n": display.top_n,
            "cumulative_frequency": display.cumulative_frequency,
            "n_haplotypes": len(nodes),
            "n_samples": shown_samples,
            "frequency": shown_frequency,
        },
        "complete": {
            "node_ids": [str(node["haplotype_id"]) for node in all_nodes],
            "edges": complete_edges,
            "alternative_edges": complete_alternative_edges,
        },
        "omitted": {
            "n_haplotypes": len(omitted),
            "n_samples": omitted_samples,
            "frequency": omitted_frequency,
            "fallback_largest_node_shown": fallback_used,
        },
        "omitted_rare": {
            "n_haplotypes": len(omitted_rare),
            "n_samples": omitted_rare_samples,
            "frequency": omitted_rare_frequency,
            "fallback_largest_node_shown": fallback_used,
        },
    }
