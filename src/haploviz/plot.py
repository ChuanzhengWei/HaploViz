from __future__ import annotations

from pathlib import Path
from typing import Any, Iterable

import matplotlib
import numpy as np

matplotlib.use("Agg", force=True)

import matplotlib.pyplot as plt
from matplotlib.lines import Line2D
from matplotlib.patches import Circle, Patch, Rectangle, Wedge

from .analysis import AnalysisResult
from .naming import prefixed_name
from .network import build_network_payload


ALLELE_COLORS = {
    0: "#F3F5F7",
    1: "#3F78B5",
    2: "#E28B35",
    3: "#5A9F68",
    4: "#8B6CB0",
}
MISSING_COLOR = "#B8BDC5"
BORDER_COLOR = "#D1D6DC"
TEXT_COLOR = "#17202A"
MUTED_TEXT = "#68717D"


def _allele_color(allele: int) -> str:
    if allele in ALLELE_COLORS:
        return ALLELE_COLORS[allele]
    fallback = ["#D65F5F", "#4BA3A5", "#C89C3C", "#7B7BCE"]
    return fallback[(allele - 5) % len(fallback)]


def _draw_genotype_cell(
    axis: plt.Axes,
    x: int,
    y: int,
    genotype: str,
    show_text: bool,
) -> None:
    if genotype in {"", ".", "./."}:
        axis.add_patch(
            Rectangle(
                (x, y),
                1,
                1,
                facecolor=MISSING_COLOR,
                edgecolor=BORDER_COLOR,
                linewidth=0.7,
                hatch="///",
            )
        )
        return
    try:
        alleles = [int(value) for value in genotype.split("/")]
    except ValueError:
        alleles = []
    if not alleles:
        axis.add_patch(
            Rectangle(
                (x, y),
                1,
                1,
                facecolor=MISSING_COLOR,
                edgecolor=BORDER_COLOR,
                linewidth=0.7,
                hatch="///",
            )
        )
        return
    width = 1 / len(alleles)
    for index, allele in enumerate(alleles):
        axis.add_patch(
            Rectangle(
                (x + index * width, y),
                width,
                1,
                facecolor=_allele_color(allele),
                edgecolor="none",
            )
        )
    axis.add_patch(
        Rectangle(
            (x, y),
            1,
            1,
            facecolor="none",
            edgecolor=BORDER_COLOR,
            linewidth=0.7,
        )
    )
    if show_text:
        dark_alleles = sum(allele != 0 for allele in alleles)
        color = "white" if dark_alleles == len(alleles) else TEXT_COLOR
        axis.text(
            x + 0.5,
            y + 0.5,
            genotype,
            ha="center",
            va="center",
            fontsize=6.8,
            color=color,
            fontweight=500,
        )


def _group_colors(result: AnalysisResult) -> dict[str, str]:
    colors: dict[str, str] = {}
    for row in result.groups.itertuples(index=False):
        colors.setdefault(str(row.group), str(row.color))
    return colors


def _site_label(site: dict[str, Any]) -> str:
    alt = ",".join(site["alts"])
    allele_text = f"{site['ref']}>{alt}"
    if len(allele_text) > 12:
        allele_text = allele_text[:11] + "…"
    cds_marker = " •" if site["cds"] else ""
    return f"{site['pos']}{cds_marker}\n{allele_text}"


def _display_selection_description(result: AnalysisResult) -> str:
    display = result.config.haplotype_display
    if display.mode == "top_n":
        return f"Showing the {display.top_n} most abundant haplotypes."
    if display.mode == "cumulative":
        return (
            "Showing the most abundant haplotypes until cumulative sample "
            f"coverage reaches at least {display.cumulative_frequency:.1%}."
        )
    rare = result.config.rare_haplotype
    return (
        f"Rare-filter mode: n >= {rare.min_samples} and frequency >= "
        f"{rare.min_frequency:.1%}; action={rare.action}."
    )


def create_matrix_figure(
    result: AnalysisResult,
    title: str = "HaploViz genotype combinations",
) -> plt.Figure:
    rows = result.display_payloads
    sites = result.site_payloads
    n_rows = max(len(rows), 1)
    n_sites = max(len(sites), 1)
    width = max(10.5, min(18.0, 5.2 + 0.72 * n_sites))
    height = max(4.2, min(22.0, 2.8 + 0.58 * n_rows))
    figure = plt.figure(figsize=(width, height), constrained_layout=True)
    grid = figure.add_gridspec(
        1,
        2,
        width_ratios=[max(4.0, n_sites * 0.72), 3.0],
        wspace=0.04,
    )
    matrix_axis = figure.add_subplot(grid[0, 0])
    group_axis = figure.add_subplot(grid[0, 1], sharey=matrix_axis)

    show_text = n_sites <= 18 and n_rows <= 30
    for row_index, payload in enumerate(rows):
        if payload["haplotype_id"] == "OTHER_RARE":
            matrix_axis.add_patch(
                Rectangle(
                    (0, row_index),
                    n_sites,
                    1,
                    facecolor="#ECEFF2",
                    edgecolor=BORDER_COLOR,
                    linewidth=0.8,
                    hatch="..",
                )
            )
            matrix_axis.text(
                n_sites / 2,
                row_index + 0.5,
                f"{len(payload.get('member_haplotype_ids', []))} collapsed patterns",
                ha="center",
                va="center",
                fontsize=8,
                color=MUTED_TEXT,
            )
        else:
            for column, genotype in enumerate(payload["genotypes"]):
                _draw_genotype_cell(
                    matrix_axis,
                    column,
                    row_index,
                    genotype,
                    show_text=show_text,
                )

    matrix_axis.set_xlim(0, n_sites)
    matrix_axis.set_ylim(n_rows, 0)
    matrix_axis.set_xticks([index + 0.5 for index in range(n_sites)])
    matrix_axis.set_xticklabels(
        [_site_label(site) for site in sites],
        fontsize=7.3,
        rotation=35,
        ha="right",
        rotation_mode="anchor",
    )
    matrix_axis.xaxis.tick_top()
    matrix_axis.tick_params(axis="x", length=0, pad=6)
    matrix_axis.set_yticks([index + 0.5 for index in range(n_rows)])
    matrix_axis.set_yticklabels(
        [
            str(payload.get("display_label", payload["haplotype_id"]))
            for payload in rows
        ],
        fontsize=8,
        color=TEXT_COLOR,
    )
    matrix_axis.tick_params(axis="y", length=0, pad=8)
    matrix_axis.set_xlabel("Selected variants  (• CDS)", fontsize=8, color=MUTED_TEXT)
    matrix_axis.xaxis.set_label_position("top")
    matrix_axis.set_title(
        "Canonical unphased genotypes",
        loc="left",
        fontsize=10,
        fontweight="bold",
        color=TEXT_COLOR,
        pad=42,
    )
    for spine in matrix_axis.spines.values():
        spine.set_visible(False)

    group_colors = _group_colors(result)
    group_names = list(group_colors)
    max_samples = max(int(payload["n_samples"]) for payload in rows)
    for row_index, payload in enumerate(rows):
        left = 0
        counts = payload["group_counts"]
        for group in group_names:
            count = int(counts.get(group, 0))
            if count:
                group_axis.barh(
                    row_index + 0.5,
                    count,
                    height=0.62,
                    left=left,
                    color=group_colors[group],
                    edgecolor="white",
                    linewidth=0.6,
                )
                left += count
        group_axis.text(
            left + max_samples * 0.025,
            row_index + 0.5,
            f"n={payload['n_samples']}  {payload['frequency']:.1%}",
            va="center",
            ha="left",
            fontsize=7.5,
            color=TEXT_COLOR,
        )
    group_axis.set_xlim(0, max_samples * 1.32)
    group_axis.set_ylim(n_rows, 0)
    group_axis.tick_params(axis="y", left=False, labelleft=False)
    group_axis.set_xticks([])
    group_axis.set_title(
        "Population composition",
        loc="left",
        fontsize=10,
        fontweight="bold",
        color=TEXT_COLOR,
        pad=42,
    )
    for spine in group_axis.spines.values():
        spine.set_visible(False)

    legend_handles = [
        Patch(facecolor=color, edgecolor="none", label=group)
        for group, color in group_colors.items()
    ]
    allele_handles = [
        Patch(facecolor=ALLELE_COLORS[0], edgecolor=BORDER_COLOR, label="REF allele"),
        Patch(facecolor=ALLELE_COLORS[1], edgecolor="none", label="ALT allele 1"),
        Patch(facecolor=ALLELE_COLORS[2], edgecolor="none", label="ALT allele 2"),
    ]
    if any(payload["haplotype_id"] == "OTHER_RARE" for payload in rows):
        allele_handles.append(
            Patch(
                facecolor="#ECEFF2",
                edgecolor=BORDER_COLOR,
                hatch="..",
                label="Collapsed rare",
            )
        )
    legend = figure.legend(
        handles=[*legend_handles, *allele_handles],
        loc="outside lower center",
        ncol=min(8, len(legend_handles) + len(allele_handles)),
        frameon=False,
        fontsize=7.2,
        handlelength=1.3,
        columnspacing=1.2,
        title=(
            "Default unphased mode: allele order is ignored. "
            + _display_selection_description(result)
        ),
    )
    legend.get_title().set_fontsize(7)
    legend.get_title().set_color(MUTED_TEXT)
    figure.suptitle(
        title,
        x=0.01,
        ha="left",
        fontsize=13,
        fontweight="bold",
        color=TEXT_COLOR,
    )
    return figure


def _network_layout(
    nodes: list[dict[str, Any]],
    edges: list[dict[str, Any]],
    alternative_edges: list[dict[str, Any]],
    radii: dict[str, float],
) -> dict[str, np.ndarray]:
    """Create a deterministic force layout without a graph-library dependency."""
    count = len(nodes)
    if count == 0:
        return {}
    if count == 1:
        return {str(nodes[0]["haplotype_id"]): np.array([0.0, 0.0])}

    node_ids = [str(node["haplotype_id"]) for node in nodes]
    angles = np.linspace(0, 2 * np.pi, count, endpoint=False)
    positions = {
        node_id: np.array([np.cos(angle), np.sin(angle)], dtype=float)
        for node_id, angle in zip(node_ids, angles)
    }
    edge_lookup = {
        (str(edge["source"]), str(edge["target"])): float(edge["distance"])
        for edge in edges
    }
    alternative_lookup = {
        (str(edge["source"]), str(edge["target"])): float(edge["distance"])
        for edge in alternative_edges
        if 1 <= int(edge["distance"]) <= 2
    }

    for iteration in range(500):
        forces = {node_id: np.zeros(2, dtype=float) for node_id in node_ids}
        for left_index, left_id in enumerate(node_ids):
            for right_id in node_ids[left_index + 1 :]:
                delta = positions[left_id] - positions[right_id]
                distance = max(float(np.linalg.norm(delta)), 1e-4)
                direction = delta / distance
                clearance = radii[left_id] + radii[right_id] + 0.32
                repulsion = 0.032 / (distance * distance)
                if distance < clearance:
                    repulsion += 0.28 * (clearance - distance)
                force = direction * repulsion
                forces[left_id] += force
                forces[right_id] -= force

        for (source, target), steps in {
            **edge_lookup,
            **alternative_lookup,
        }.items():
            delta = positions[target] - positions[source]
            distance = max(float(np.linalg.norm(delta)), 1e-4)
            direction = delta / distance
            desired = radii[source] + radii[target] + 0.16 * steps
            spring_strength = 0.085 if (source, target) in edge_lookup else 0.035
            spring = spring_strength * (distance - desired)
            force = direction * spring
            forces[source] += force
            forces[target] -= force

        temperature = 0.08 * (1 - iteration / 500) + 0.004
        for node_id in node_ids:
            movement = forces[node_id]
            magnitude = float(np.linalg.norm(movement))
            if magnitude > temperature:
                movement = movement / magnitude * temperature
            positions[node_id] += movement

        centroid = sum(positions.values()) / count
        for node_id in node_ids:
            positions[node_id] -= centroid

    extent = max(
        max(abs(float(position[0])), abs(float(position[1])))
        for position in positions.values()
    )
    if extent > 0:
        layout_extent = 1.35 + min(0.70, max(0, count - 3) * 0.10)
        for node_id in node_ids:
            positions[node_id] = positions[node_id] / extent * layout_extent

    coordinates = np.vstack([positions[node_id] for node_id in node_ids])
    if count > 1:
        covariance = np.cov(coordinates.T)
        eigenvalues, eigenvectors = np.linalg.eigh(covariance)
        principal = eigenvectors[:, int(np.argmax(eigenvalues))]
        rotation = np.array(
            [[principal[0], principal[1]], [-principal[1], principal[0]]]
        )
        for node_id in node_ids:
            positions[node_id] = rotation @ positions[node_id]
    return positions


def _node_radii(nodes: list[dict[str, Any]]) -> dict[str, float]:
    if not nodes:
        return {}
    maximum = max(int(node["n_samples"]) for node in nodes)
    return {
        str(node["haplotype_id"]): max(
            0.10,
            0.31 * np.sqrt(int(node["n_samples"]) / maximum),
        )
        for node in nodes
    }


def create_network_figure(
    result: AnalysisResult,
    title: str = "HaploViz haplotype network",
) -> plt.Figure:
    network = build_network_payload(result)
    nodes = network["nodes"]
    edges = network["edges"]
    alternative_edges = [
        edge
        for edge in network["alternative_edges"]
        if 1 <= int(edge["distance"]) <= 2
    ]
    count = len(nodes)
    figure_size = max(7.2, min(13.0, 6.4 + 0.16 * count))
    figure, axis = plt.subplots(figsize=(figure_size, figure_size * 0.76))
    figure.subplots_adjust(left=0.04, right=0.80, top=0.87, bottom=0.15)
    group_colors = _group_colors(result)
    group_names = list(group_colors)

    if not nodes:
        axis.text(
            0.5,
            0.5,
            "No complete haplotype combinations passed the filters.",
            transform=axis.transAxes,
            ha="center",
            va="center",
            color=MUTED_TEXT,
        )
        axis.set_axis_off()
        return figure

    radii = _node_radii(nodes)
    positions = _network_layout(nodes, edges, alternative_edges, radii)

    def draw_edge(edge: dict[str, Any], alternative: bool = False) -> None:
        source = str(edge["source"])
        target = str(edge["target"])
        start = positions[source]
        end = positions[target]
        axis.plot(
            [start[0], end[0]],
            [start[1], end[1]],
            color="#9AA0A6" if alternative else "#222222",
            linewidth=1.05 if alternative else 1.25,
            linestyle="--" if alternative else "-",
            zorder=1,
        )
        delta = end - start
        line_length = max(float(np.linalg.norm(delta)), 1e-8)
        direction = delta / line_length
        visible_length = max(
            0.0,
            line_length - radii[source] - radii[target],
        )
        midpoint = start + direction * (radii[source] + visible_length / 2)
        axis.text(
            midpoint[0],
            midpoint[1],
            str(edge["distance"]),
            ha="center",
            va="center",
            fontsize=8.5,
            color=MUTED_TEXT if alternative else TEXT_COLOR,
            zorder=2,
            bbox={
                "boxstyle": "round,pad=0.16",
                "facecolor": "#F2F2F2",
                "edgecolor": "none",
                "alpha": 0.96,
            },
        )

    for edge in alternative_edges:
        draw_edge(edge, alternative=True)
    for edge in edges:
        draw_edge(edge)

    neighbors: dict[str, list[str]] = {
        str(node["haplotype_id"]): [] for node in nodes
    }
    for edge in [*edges, *alternative_edges]:
        source = str(edge["source"])
        target = str(edge["target"])
        neighbors[source].append(target)
        neighbors[target].append(source)
    graph_centroid = sum(positions.values()) / len(positions)
    label_anchors: list[np.ndarray] = []

    def label_placement(
        node_id: str,
        center: np.ndarray,
        radius: float,
    ) -> tuple[np.ndarray, str, str]:
        directions = (
            np.array([1.0, 0.0]),
            np.array([-1.0, 0.0]),
            np.array([0.0, 1.0]),
            np.array([0.0, -1.0]),
        )
        outward = center - graph_centroid
        outward_norm = float(np.linalg.norm(outward))
        if outward_norm:
            outward = outward / outward_norm
        candidates: list[tuple[float, np.ndarray, np.ndarray]] = []
        for direction in directions:
            anchor = center + direction * (radius + 0.10)
            node_clearance = min(
                (
                    float(np.linalg.norm(anchor - other_center))
                    - radii[other_id]
                    for other_id, other_center in positions.items()
                    if other_id != node_id
                ),
                default=1.0,
            )
            label_clearance = min(
                (
                    float(np.linalg.norm(anchor - other_anchor))
                    for other_anchor in label_anchors
                ),
                default=1.0,
            )
            incident_conflict = max(
                (
                    float(
                        np.dot(
                            direction,
                            (
                                positions[neighbor_id] - center
                            )
                            / max(
                                float(
                                    np.linalg.norm(
                                        positions[neighbor_id] - center
                                    )
                                ),
                                1e-8,
                            ),
                        )
                    )
                    for neighbor_id in neighbors[node_id]
                ),
                default=0.0,
            )
            score = (
                node_clearance
                + 0.35 * label_clearance
                + 0.28 * float(np.dot(direction, outward))
                - 0.75 * max(incident_conflict, 0.0)
            )
            candidates.append((score, anchor, direction))
        _, anchor, direction = max(candidates, key=lambda item: item[0])
        label_anchors.append(anchor)
        if direction[0] > 0:
            return anchor, "left", "center"
        if direction[0] < 0:
            return anchor, "right", "center"
        if direction[1] > 0:
            return anchor, "center", "bottom"
        return anchor, "center", "top"

    for node in nodes:
        node_id = str(node["haplotype_id"])
        center = positions[node_id]
        radius = radii[node_id]
        counts = node["group_counts"]
        total = max(int(node["n_samples"]), 1)
        start_angle = 90.0
        for group in group_names:
            group_count = int(counts.get(group, 0))
            if not group_count:
                continue
            end_angle = start_angle + 360.0 * group_count / total
            axis.add_patch(
                Wedge(
                    center,
                    radius,
                    start_angle,
                    end_angle,
                    facecolor=group_colors[group],
                    edgecolor="#202020",
                    linewidth=0.42,
                    zorder=3,
                )
            )
            start_angle = end_angle
        axis.add_patch(
            Circle(
                center,
                radius,
                facecolor="none",
                edgecolor="#17202A",
                linewidth=1.35,
                zorder=4,
            )
        )
        label_anchor, horizontal_alignment, vertical_alignment = label_placement(
            node_id,
            center,
            radius,
        )
        axis.text(
            label_anchor[0],
            label_anchor[1],
            f"{node['network_label']} ({node['n_samples']})",
            ha=horizontal_alignment,
            va=vertical_alignment,
            fontsize=8.5 if count <= 20 else 7,
            fontweight="bold",
            color=TEXT_COLOR,
            zorder=5,
        )

    all_x = [float(position[0]) for position in positions.values()]
    all_y = [float(position[1]) for position in positions.values()]
    maximum_radius = max(radii.values())
    x_padding = maximum_radius + 0.38
    y_padding = maximum_radius + 0.48
    axis.set_xlim(min(all_x) - x_padding, max(all_x) + x_padding)
    axis.set_ylim(min(all_y) - y_padding, max(all_y) + y_padding)
    axis.set_aspect("equal", adjustable="box")
    axis.set_axis_off()

    legend_handles = [
        Patch(facecolor=color, edgecolor="none", label=group)
        for group, color in group_colors.items()
    ]
    if alternative_edges:
        legend_handles.append(
            Line2D(
                [0],
                [0],
                color="#9AA0A6",
                linestyle="--",
                linewidth=1.05,
                label="Alternative link (1–2 steps)",
            )
        )
    if legend_handles:
        axis.legend(
            handles=legend_handles,
            title="Sample groups",
            loc="upper left",
            bbox_to_anchor=(1.01, 1.0),
            frameon=False,
            fontsize=8,
            title_fontsize=9,
        )

    omitted = network["omitted"]
    note = (
        "Node area = sample count\n"
        "Pie slices = sample groups\n"
        "Edge label = allele-copy steps\n"
        "Solid links = backbone"
    )
    if omitted["n_haplotypes"]:
        note += (
            f"\n\n{_display_selection_description(result)}\n"
            f"Default view omits {omitted['n_haplotypes']} combinations\n"
            f"({omitted['n_samples']} samples); complete results are retained."
        )
    figure.text(
        0.81,
        0.25,
        note,
        ha="left",
        va="top",
        fontsize=7.7,
        color=MUTED_TEXT,
        linespacing=1.45,
    )
    figure.suptitle(
        title,
        x=0.04,
        ha="left",
        fontsize=12,
        fontweight="bold",
        color=TEXT_COLOR,
    )
    return figure


def create_default_figure(
    result: AnalysisResult,
    title: str = "HaploViz haplotype network",
) -> plt.Figure:
    return create_network_figure(result, title=title)


def render_default_plot(
    result: AnalysisResult,
    output_dir: str | Path,
    title: str,
    formats: Iterable[str] = ("svg", "png"),
    dpi: int = 300,
    plot_type: str = "network",
    prefix: str | None = None,
) -> list[Path]:
    output = Path(output_dir).expanduser().resolve()
    output.mkdir(parents=True, exist_ok=True)
    normalized_formats = [value.lower().lstrip(".") for value in formats]
    allowed = {"svg", "png", "pdf"}
    invalid = sorted(set(normalized_formats) - allowed)
    if invalid:
        raise ValueError(f"Unsupported plot formats: {invalid}")
    if plot_type == "network":
        figure = create_network_figure(result, title=title)
        basename = "haplotype_network"
    elif plot_type == "matrix":
        figure = create_matrix_figure(result, title=title)
        basename = "haplotype_plot"
    else:
        raise ValueError("plot_type must be network or matrix")
    paths: list[Path] = []
    try:
        for file_format in normalized_formats:
            path = output / prefixed_name(
                prefix,
                f"{basename}.{file_format}",
            )
            figure.savefig(
                path,
                format=file_format,
                dpi=dpi if file_format == "png" else None,
                bbox_inches="tight",
                facecolor="white",
            )
            paths.append(path)
    finally:
        plt.close(figure)
    return paths


def render_haplotype_plot(
    result: AnalysisResult,
    output_dir: str | Path,
    title: str,
    *,
    prefix: str | None = None,
    formats: Iterable[str] = ("svg", "png"),
    dpi: int = 300,
) -> list[Path]:
    """Render the editable genotype-combination matrix summary."""
    return render_default_plot(
        result,
        output_dir,
        title=title,
        formats=formats,
        dpi=dpi,
        plot_type="matrix",
        prefix=prefix,
    )
