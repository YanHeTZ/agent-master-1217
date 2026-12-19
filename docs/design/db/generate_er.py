#!/usr/bin/env python3
"""Generate the diagram-design sources for the Chenguang Agent platform.

Outputs two self-contained HTML files next to this script:

    conceptual-er.html  ER / data model (logical entities + relationships)
    physical-er.html    Database schema (15 physical tables, column-level FKs)

The HTML files are the single source of truth. Export them with the installed
diagram-design skill, then rasterize with ``--png``:

    python3 <skill>/scripts/export_svg.py conceptual-er.html --system-fonts
    python3 <skill>/scripts/export_svg.py physical-er.html --system-fonts
    python3 generate_er.py --png

``--png`` uses Microsoft Edge headless to render the exported SVG at 2x and
verifies the PNG dimensions (viewBox x 2).
"""

from __future__ import annotations

import html
import math
import os
import re
import shutil
import struct
import subprocess
import sys
import tempfile
import time
from pathlib import Path

OUT_DIR = Path(__file__).resolve().parent

PAPER = "#f5f5f5"
INK = "#2d3142"
MUTED = "#4f5d75"
ACCENT = "#bf4520"

SANS = "'Geist', 'Noto Sans SC', 'PingFang SC', 'Microsoft YaHei', system-ui, sans-serif"
MONO = "'Geist Mono', ui-monospace, monospace"
SERIF = "'Instrument Serif', 'Noto Serif SC', 'Songti SC', 'SimSun', serif"

# ---------------------------------------------------------------------------
# Small helpers
# ---------------------------------------------------------------------------


def esc(value: str) -> str:
    return html.escape(value, quote=True)


def grid_up(value: float, step: int = 4) -> int:
    return int(math.ceil(value / step) * step)


def fmt(value: float) -> str:
    value = round(float(value), 2)
    if value.is_integer():
        return str(int(value))
    return f"{value:g}"


def ortho_path(points: list[tuple[float, float]], radius: float = 8) -> str:
    """Orthogonal polyline with quadratic rounded corners."""
    pts = [(float(x), float(y)) for x, y in points]
    parts = [f"M {fmt(pts[0][0])},{fmt(pts[0][1])}"]
    for i in range(1, len(pts) - 1):
        px, py = pts[i - 1]
        cx, cy = pts[i]
        nx, ny = pts[i + 1]
        in_len = abs(cx - px) + abs(cy - py)
        out_len = abs(nx - cx) + abs(ny - cy)
        r = min(radius, in_len, out_len)
        if r <= 0:
            parts.append(f"L {fmt(cx)},{fmt(cy)}")
            continue
        ix = cx - math.copysign(r, cx - px) if cx != px else cx
        iy = cy - math.copysign(r, cy - py) if cy != py else cy
        ox = cx + math.copysign(r, nx - cx) if nx != cx else cx
        oy = cy + math.copysign(r, ny - cy) if ny != cy else cy
        parts.append(f"L {fmt(ix)},{fmt(iy)}")
        parts.append(f"Q {fmt(cx)},{fmt(cy)} {fmt(ox)},{fmt(oy)}")
    parts.append(f"L {fmt(pts[-1][0])},{fmt(pts[-1][1])}")
    return " ".join(parts)


class Svg:
    def __init__(self, slug: str, width: int, height: int, title: str, desc: str):
        self.slug = slug
        self.width = width
        self.height = height
        self.title = title
        self.desc = desc
        self.parts: list[str] = []
        self.edge_parts: list[str] = []
        self.label_parts: list[str] = []
        self.node_parts: list[str] = []

    def add(self, s: str) -> None:
        self.parts.append(s)

    def edge(self, s: str) -> None:
        self.edge_parts.append(s)

    def label(self, s: str) -> None:
        self.label_parts.append(s)

    def node(self, s: str) -> None:
        self.node_parts.append(s)

    def render(self) -> str:
        defs = f"""      <defs>
        <pattern id="dots" width="22" height="22" patternUnits="userSpaceOnUse">
          <circle cx="1" cy="1" r="0.9" fill="rgba(45,49,66,0.10)"/>
        </pattern>
        <marker id="arrow" markerWidth="8" markerHeight="6" refX="7" refY="3" orient="auto"><polygon points="0 0, 8 3, 0 6" fill="{MUTED}"/></marker>
        <marker id="arrow-accent" markerWidth="8" markerHeight="6" refX="7" refY="3" orient="auto"><polygon points="0 0, 8 3, 0 6" fill="{ACCENT}"/></marker>
        <marker id="arrow-link" markerWidth="8" markerHeight="6" refX="7" refY="3" orient="auto"><polygon points="0 0, 8 3, 0 6" fill="{MUTED}"/></marker>
      </defs>"""
        body = "\n".join(self.parts)
        edges = "\n".join(self.edge_parts)
        labels = "\n".join(self.label_parts)
        nodes = "\n".join(self.node_parts)
        return f"""    <svg viewBox="0 0 {self.width} {self.height}" xmlns="http://www.w3.org/2000/svg" role="img" aria-labelledby="{self.slug}-title {self.slug}-desc">
      <title id="{self.slug}-title">{esc(self.title)}</title>
      <desc id="{self.slug}-desc">{esc(self.desc)}</desc>
{defs}

      <rect width="100%" height="100%" fill="{PAPER}"/>
      <rect width="100%" height="100%" fill="url(#dots)" opacity="0.55"/>

{body}
{edges}
{labels}
{nodes}
    </svg>"""


# ---------------------------------------------------------------------------
# Label primitives
# ---------------------------------------------------------------------------


def mono_mask_metrics(text: str, size: float, letter: float) -> int:
    width = len(text) * size * 0.62 + len(text) * letter * size
    return grid_up(width + 12)


def arrow_label(
    svg: Svg,
    cx: float,
    cy: float,
    text: str,
    *,
    size: float = 8,
    letter: float = 0.12,
    color: str = MUTED,
) -> tuple[int, int, int, int]:
    """Relation / FK label with an opaque paper mask; (cx, cy) is the mask centre."""
    w = mono_mask_metrics(text, size, letter)
    h = 12
    x = round(cx - w / 2)
    y = round(cy - h / 2)
    svg.label(f'      <rect x="{x}" y="{y}" width="{w}" height="{h}" rx="2" fill="{PAPER}"/>')
    svg.label(
        f'      <text x="{fmt(x + w / 2)}" y="{y + 9}" fill="{color}" font-size="{fmt(size)}" '
        f'font-family="{MONO}" text-anchor="middle" letter-spacing="{letter}em">{esc(text)}</text>'
    )
    return x, y, w, h


def card_label(svg: Svg, cx: float, cy: float, text: str, *, color: str = MUTED) -> None:
    """Cardinality marker: 16x12 paper mask, mono 10px 600."""
    w, h = 16, 12
    x = round(cx - w / 2)
    y = round(cy - h / 2)
    svg.label(f'      <rect x="{x}" y="{y}" width="{w}" height="{h}" rx="2" fill="{PAPER}"/>')
    svg.label(
        f'      <text x="{fmt(x + w / 2)}" y="{y + 10}" fill="{color}" font-size="10" '
        f'font-family="{MONO}" text-anchor="middle" font-weight="600">{esc(text)}</text>'
    )


def zone(svg: Svg, x: int, y: int, w: int, h: int, name: str) -> None:
    svg.add(
        f'      <rect x="{x}" y="{y}" width="{w}" height="{h}" rx="8" fill="rgba(45,49,66,0.02)" '
        f'stroke="rgba(45,49,66,0.18)" stroke-width="0.8" stroke-dasharray="4,4"/>'
    )
    svg.add(
        f'      <text x="{x + 12}" y="{y + 16}" fill="{MUTED}" font-size="8" '
        f'font-family="{MONO}" letter-spacing="0.14em">{esc(name)}</text>'
    )


def legend(svg: Svg, line_y: int, items: list[tuple[str, int]]) -> None:
    left, right = 40, svg.width - 40
    svg.add(f'      <line x1="{left}" y1="{line_y}" x2="{right}" y2="{line_y}" stroke="rgba(45,49,66,0.10)" stroke-width="0.8"/>')
    svg.add(
        f'      <text x="{left}" y="{line_y + 16}" fill="{MUTED}" font-size="8" '
        f'font-family="{MONO}" letter-spacing="0.18em">LEGEND</text>'
    )
    y = line_y + 28
    for kind, x in items:
        if kind == "entity":
            svg.add(f'      <rect x="{x}" y="{y}" width="20" height="12" rx="2" fill="#ffffff" stroke="{INK}" stroke-width="1"/>')
            svg.add(f'      <text x="{x + 28}" y="{y + 10}" fill="{MUTED}" font-size="8.5" font-family="{SANS}">Entity / table</text>')
        elif kind == "entity-er":
            svg.add(f'      <rect x="{x}" y="{y}" width="20" height="12" rx="2" fill="#ffffff" stroke="{INK}" stroke-width="1"/>')
            svg.add(f'      <text x="{x + 28}" y="{y + 10}" fill="{MUTED}" font-size="8.5" font-family="{SANS}">Entity</text>')
        elif kind == "entity-db":
            svg.add(f'      <rect x="{x}" y="{y}" width="20" height="12" rx="2" fill="#ffffff" stroke="{INK}" stroke-width="1"/>')
            svg.add(f'      <text x="{x + 28}" y="{y + 10}" fill="{MUTED}" font-size="8.5" font-family="{SANS}">Table</text>')
        elif kind == "focal-er":
            svg.add(f'      <rect x="{x}" y="{y}" width="20" height="12" rx="2" fill="rgba(191,69,32,0.08)" stroke="{ACCENT}" stroke-width="1"/>')
            svg.add(f'      <text x="{x + 28}" y="{y + 10}" fill="{MUTED}" font-size="8.5" font-family="{SANS}">Focal entity (aggregate root)</text>')
        elif kind == "focal":
            svg.add(f'      <rect x="{x}" y="{y}" width="20" height="12" rx="2" fill="rgba(191,69,32,0.08)" stroke="{ACCENT}" stroke-width="1"/>')
            svg.add(f'      <text x="{x + 28}" y="{y + 10}" fill="{MUTED}" font-size="8.5" font-family="{SANS}">Focal entity / cascade target</text>')
        elif kind == "zone":
            svg.add(f'      <rect x="{x}" y="{y}" width="20" height="12" rx="2" fill="rgba(45,49,66,0.02)" stroke="rgba(45,49,66,0.35)" stroke-width="0.8" stroke-dasharray="3,3"/>')
            svg.add(f'      <text x="{x + 28}" y="{y + 10}" fill="{MUTED}" font-size="8.5" font-family="{SANS}">Domain zone</text>')
        elif kind == "chip":
            svg.add(f'      <rect x="{x}" y="{y}" width="20" height="12" rx="2" fill="none" stroke="rgba(45,49,66,0.35)" stroke-width="0.8"/>')
            svg.add(f'      <text x="{x + 10}" y="{y + 9}" fill="{INK}" opacity="0.75" font-size="8" font-family="{MONO}" text-anchor="middle">PK</text>')
            svg.add(f'      <text x="{x + 28}" y="{y + 10}" fill="{MUTED}" font-size="8.5" font-family="{SANS}">Constraint chip (PK / FK / UQ / NN)</text>')
        elif kind == "fk":
            svg.add(f'      <line x1="{x}" y1="{y + 6}" x2="{x + 20}" y2="{y + 6}" stroke="{MUTED}" stroke-width="1"/>')
            svg.add(f'      <text x="{x + 28}" y="{y + 10}" fill="{MUTED}" font-size="8.5" font-family="{SANS}">Foreign key (column to column)</text>')
        elif kind == "fk-er":
            svg.add(f'      <line x1="{x}" y1="{y + 6}" x2="{x + 20}" y2="{y + 6}" stroke="{MUTED}" stroke-width="1"/>')
            svg.add(f'      <text x="{x + 28}" y="{y + 10}" fill="{MUTED}" font-size="8.5" font-family="{SANS}">Physical relationship (1:N)</text>')
        elif kind == "logical":
            svg.add(f'      <line x1="{x}" y1="{y + 6}" x2="{x + 20}" y2="{y + 6}" stroke="{MUTED}" stroke-width="1" stroke-dasharray="5,4"/>')
            svg.add(f'      <text x="{x + 28}" y="{y + 10}" fill="{MUTED}" font-size="8.5" font-family="{SANS}">Logical reference (no FK)</text>')
        elif kind == "cascade":
            svg.add(f'      <line x1="{x}" y1="{y + 6}" x2="{x + 20}" y2="{y + 6}" stroke="{ACCENT}" stroke-width="1.2"/>')
            svg.add(f'      <text x="{x + 28}" y="{y + 10}" fill="{MUTED}" font-size="8.5" font-family="{SANS}">Focal cascade (ON DELETE CASCADE)</text>')


# ---------------------------------------------------------------------------
# Conceptual ER model
# ---------------------------------------------------------------------------


def entity_box(
    svg: Svg,
    x: int,
    y: int,
    w: int,
    name: str,
    fields: list[tuple[str, str, str]],
    *,
    focal: bool = False,
    tag: str = "ENTITY",
) -> int:
    header = 44
    row = 20
    height = header + len(fields) * row + 8
    if focal:
        fill, stroke = "rgba(191,69,32,0.04)", ACCENT
        band, rule, tag_fill = "rgba(191,69,32,0.10)", "rgba(191,69,32,0.40)", ACCENT
    else:
        fill, stroke = "#ffffff", INK
        band, rule, tag_fill = "rgba(45,49,66,0.04)", "rgba(45,49,66,0.22)", MUTED
    svg.node(f'      <rect x="{x}" y="{y}" width="{w}" height="{height}" rx="6" fill="{fill}" stroke="{stroke}" stroke-width="1"/>')
    svg.node(f'      <rect x="{x}" y="{y}" width="{w}" height="{header}" rx="6" fill="{band}" stroke="none"/>')
    svg.node(f'      <rect x="{x}" y="{y + header - 8}" width="{w}" height="8" fill="{band}"/>')
    svg.node(f'      <line x1="{x}" y1="{y + header}" x2="{x + w}" y2="{y + header}" stroke="{rule}" stroke-width="1"/>')
    svg.node(
        f'      <text x="{x + 16}" y="{y + 16}" fill="{tag_fill}" font-size="8" font-family="{MONO}" '
        f'letter-spacing="0.14em">{esc(tag)}</text>'
    )
    svg.node(
        f'      <text x="{x + 16}" y="{y + 34}" fill="{INK}" font-size="14" font-weight="600" '
        f'font-family="{SANS}">{esc(name)}</text>'
    )
    for i, (fname, ftype, marker) in enumerate(fields):
        baseline = y + header + i * row + 14
        label = f"{marker} {fname}".strip() if marker else fname
        svg.node(
            f'      <text x="{x + 16}" y="{baseline}" fill="{INK}" font-size="10" '
            f'font-family="{MONO}">{esc(label)}</text>'
        )
        svg.node(
            f'      <text x="{x + w - 16}" y="{baseline}" fill="{MUTED}" font-size="10" '
            f'font-family="{MONO}" text-anchor="end">{esc(ftype)}</text>'
        )
    return y + height


def build_conceptual() -> str:
    W, H = 2144, 1344
    s = Svg(
        "conceptual-er",
        W,
        H,
        "辰光 Agent 平台 · 概念数据模型",
        "概念 ER 图：RBAC 五实体、模型与 Agent、Prompt 与知识库四个分区的实体、物理关系与逻辑配置引用，Agent 为中心聚合根。",
    )

    # Zones (painted first)
    zone(s, 48, 120, 344, 716, "ACCESS · RBAC")
    zone(s, 436, 120, 728, 1116, "MODELS · AGENTS")
    zone(s, 1196, 120, 344, 556, "PROMPTS")
    zone(s, 1636, 120, 344, 876, "KNOWLEDGE · RAG")

    # ---- Entities -----------------------------------------------------------
    entity_box(
        s, 80, 160, 280, "User",
        [("id", "bigint", "#"), ("username", "varchar(50)", ""), ("email", "varchar(100)", ""),
         ("is_active", "boolean", ""), ("is_superuser", "boolean", ""), ("last_login", "datetime", "")],
    )
    entity_box(
        s, 80, 440, 280, "Role",
        [("id", "bigint", "#"), ("code", "varchar(100)", ""), ("name", "varchar(100)", ""),
         ("description", "varchar(200)", "")],
    )
    entity_box(
        s, 80, 680, 280, "Permission",
        [("id", "bigint", "#"), ("code", "varchar(100)", ""), ("name", "varchar(100)", ""),
         ("description", "varchar(200)", "")],
    )

    entity_box(
        s, 468, 160, 280, "ModelProvider",
        [("id", "bigint", "#"), ("name", "varchar(100)", ""), ("type", "varchar(50)", ""),
         ("status", "varchar(50)", ""), ("endpoint", "varchar(500)", ""), ("api_key", "text", "")],
    )
    entity_box(
        s, 468, 440, 280, "LLMModel",
        [("id", "bigint", "#"), ("name", "varchar(100)", ""), ("model_id", "varchar(100)", ""),
         ("provider_id", "bigint", "→"), ("context_length", "int", ""), ("status", "varchar(50)", "")],
    )
    entity_box(
        s, 468, 720, 280, "Agent",
        [("id", "bigint", "#"), ("name", "varchar(200)", ""), ("type", "varchar(50)", ""),
         ("status", "varchar(50)", ""), ("model_id", "bigint", "→"), ("config", "json", ""),
         ("version", "varchar(50)", ""), ("created_by", "varchar(100)", "")],
        focal=True, tag="ENTITY · AGGREGATE ROOT",
    )
    entity_box(
        s, 468, 1040, 280, "AgentVersion",
        [("id", "bigint", "#"), ("agent_id", "bigint", "→"), ("version", "varchar(50)", ""),
         ("config", "json", ""), ("is_current", "boolean", ""), ("published_at", "datetime", "")],
    )
    entity_box(
        s, 852, 720, 280, "Tool",
        [("id", "bigint", "#"), ("name", "varchar(200)", ""), ("type", "varchar(50)", ""),
         ("status", "varchar(50)", ""), ("config", "json", ""), ("created_by", "varchar(100)", "")],
    )

    entity_box(
        s, 1228, 160, 280, "Prompt",
        [("id", "bigint", "#"), ("name", "varchar(200)", ""), ("category", "varchar(50)", ""),
         ("content", "text", ""), ("variables", "json", ""), ("version", "varchar(50)", ""),
         ("status", "varchar(50)", ""), ("created_by", "varchar(100)", "")],
    )
    entity_box(
        s, 1228, 480, 280, "PromptVersion",
        [("id", "bigint", "#"), ("prompt_id", "bigint", "→"), ("version", "varchar(50)", ""),
         ("content", "text", ""), ("is_current", "boolean", ""), ("published_at", "datetime", "")],
    )

    entity_box(
        s, 1668, 160, 280, "KnowledgeBase",
        [("id", "bigint", "#"), ("name", "varchar(200)", ""), ("status", "varchar(50)", ""),
         ("document_count", "int", ""), ("segment_count", "int", ""), ("chunk_method", "varchar(20)", ""),
         ("retrieval_strategy", "varchar(20)", ""), ("created_by", "varchar(100)", "")],
    )
    entity_box(
        s, 1668, 480, 280, "Document",
        [("id", "bigint", "#"), ("knowledge_base_id", "bigint", "→"), ("file_name", "varchar(500)", ""),
         ("file_type", "varchar(50)", ""), ("minio_path", "varchar(1000)", ""), ("status", "varchar(50)", ""),
         ("uploaded_by", "varchar(100)", "")],
    )
    entity_box(
        s, 1668, 780, 280, "Segment",
        [("id", "bigint", "#"), ("knowledge_base_id", "bigint", "→"), ("document_id", "bigint", "→"),
         ("position", "int", ""), ("content", "text", ""), ("word_count", "int", ""),
         ("hit_count", "int", "")],
    )

    # ---- Physical relationships (solid) ------------------------------------
    # 1. User — Role (M:N via user_roles)
    s.edge(f'      <path d="{ortho_path([(220, 332), (220, 440)])}" fill="none" stroke="{MUTED}" stroke-width="1"/>')
    card_label(s, 236, 346, "M")
    card_label(s, 236, 426, "N")
    arrow_label(s, 220 + 8 + mono_mask_metrics("M:N · user_roles", 8, 0.12) / 2, 383, "M:N · user_roles")

    # 2. Role — Permission (M:N via role_permissions)
    s.edge(f'      <path d="{ortho_path([(220, 572), (220, 680)])}" fill="none" stroke="{MUTED}" stroke-width="1"/>')
    card_label(s, 236, 586, "M")
    card_label(s, 236, 666, "N")
    arrow_label(s, 220 + 8 + mono_mask_metrics("M:N · role_permissions", 8, 0.12) / 2, 623, "M:N · role_permissions")

    # 3. ModelProvider — LLMModel (1:N)
    s.edge(f'      <path d="{ortho_path([(608, 332), (608, 440)])}" fill="none" stroke="{MUTED}" stroke-width="1"/>')
    card_label(s, 624, 346, "1")
    card_label(s, 624, 426, "N")
    arrow_label(s, 608 + 8 + mono_mask_metrics("PROVIDES", 8, 0.12) / 2, 383, "PROVIDES")

    # 4. LLMModel — Agent (1:N)
    s.edge(f'      <path d="{ortho_path([(608, 612), (608, 720)])}" fill="none" stroke="{MUTED}" stroke-width="1"/>')
    card_label(s, 624, 626, "1")
    card_label(s, 624, 706, "N")
    arrow_label(s, 608 + 8 + mono_mask_metrics("USES", 8, 0.12) / 2, 669, "USES")

    # 5. Agent — AgentVersion (1:N)
    s.edge(f'      <path d="{ortho_path([(608, 932), (608, 1040)])}" fill="none" stroke="{MUTED}" stroke-width="1"/>')
    card_label(s, 624, 946, "1")
    card_label(s, 624, 1026, "N")
    arrow_label(s, 608 + 8 + mono_mask_metrics("VERSIONS", 8, 0.12) / 2, 980, "VERSIONS")

    # 6. Prompt — PromptVersion (1:N)
    s.edge(f'      <path d="{ortho_path([(1368, 372), (1368, 480)])}" fill="none" stroke="{MUTED}" stroke-width="1"/>')
    card_label(s, 1384, 386, "1")
    card_label(s, 1384, 466, "N")
    arrow_label(s, 1368 + 8 + mono_mask_metrics("VERSIONS", 8, 0.12) / 2, 423, "VERSIONS")

    # 7. KnowledgeBase — Document (1:N)
    s.edge(f'      <path d="{ortho_path([(1808, 372), (1808, 480)])}" fill="none" stroke="{MUTED}" stroke-width="1"/>')
    card_label(s, 1824, 386, "1")
    card_label(s, 1824, 466, "N")
    arrow_label(s, 1808 + 8 + mono_mask_metrics("CONTAINS", 8, 0.12) / 2, 423, "CONTAINS")

    # 8. Document — Segment (1:N)
    s.edge(f'      <path d="{ortho_path([(1808, 672), (1808, 780)])}" fill="none" stroke="{MUTED}" stroke-width="1"/>')
    card_label(s, 1824, 686, "1")
    card_label(s, 1824, 766, "N")
    arrow_label(s, 1808 + 8 + mono_mask_metrics("SPLITS", 8, 0.12) / 2, 723, "SPLITS")

    # 9. KnowledgeBase — Segment (1:N, redundant FK, right channel)
    s.edge(
        f'      <path d="{ortho_path([(1948, 300), (2028, 300), (2028, 860), (1948, 860)])}" fill="none" '
        f'stroke="{MUTED}" stroke-width="1"/>'
    )
    card_label(s, 1968, 284, "1")
    card_label(s, 1968, 876, "N")
    arrow_label(s, 2028 + 8 + mono_mask_metrics("KB_ID", 8, 0.12) / 2, 566, "KB_ID")

    # ---- Logical references (dashed) ---------------------------------------
    # 10. Agent → Prompt (config.promptTemplateId)
    s.edge(
        f'      <path d="{ortho_path([(700, 720), (700, 650), (1180, 650), (1180, 300), (1228, 300)])}" fill="none" '
        f'stroke="{MUTED}" stroke-width="1" stroke-dasharray="5,4" marker-end="url(#arrow-link)"/>'
    )
    arrow_label(s, 1180 - 8 - mono_mask_metrics("PROMPT_TMPL_ID", 8, 0.12) / 2, 486, "PROMPT_TMPL_ID")

    # 11. Agent → Tool (config.toolIds)
    s.edge(
        f'      <path d="{ortho_path([(748, 806), (852, 806)])}" fill="none" stroke="{MUTED}" '
        f'stroke-width="1" stroke-dasharray="5,4" marker-end="url(#arrow-link)"/>'
    )
    arrow_label(s, 800, 790, "TOOL_IDS")

    # 12. Agent → KnowledgeBase (config.knowledgeBaseIds)
    s.edge(
        f'      <path d="{ortho_path([(748, 912), (1576, 912), (1576, 300), (1668, 300)])}" fill="none" '
        f'stroke="{MUTED}" stroke-width="1" stroke-dasharray="5,4" marker-end="url(#arrow-link)"/>'
    )
    arrow_label(s, 1576 + 8 + mono_mask_metrics("KB_IDS", 8, 0.12) / 2, 566, "KB_IDS")

    # ---- Callout: logical authorship references ----------------------------
    s.label(
        f'      <text x="48" y="886" fill="{MUTED}" font-size="8" font-family="{MONO}" letter-spacing="0.14em">LOGICAL REFERENCES · NO FK</text>'
    )
    s.label(
        f'      <text x="48" y="910" fill="{INK}" font-size="12" font-style="italic" font-family="{SERIF}">created_by · published_by · uploaded_by</text>'
    )
    s.label(
        f'      <text x="48" y="930" fill="{INK}" font-size="12" font-style="italic" font-family="{SERIF}">→ users.username / users.id</text>'
    )

    # ---- Legend -------------------------------------------------------------
    legend(s, 1264, [("entity-er", 40), ("focal-er", 170), ("fk-er", 500), ("logical", 720)])

    return html_page(
        "conceptual-er",
        W,
        H,
        "ER / Data Model · Diagram Design",
        "辰光 Agent 平台 · 概念数据模型",
        "概念 ER 图：13 个逻辑实体按 ACCESS · RBAC、MODELS · AGENTS、PROMPTS、KNOWLEDGE · RAG 四个域分区；实线为物理外键关系（含 M:N 关联表），虚线为 Agent 配置中的逻辑引用。",
        s.render(),
    )


# ---------------------------------------------------------------------------
# Physical database schema
# ---------------------------------------------------------------------------

# column tuple: (name, sql_type, [chips])
TABLE_DEFS: dict[str, dict] = {
    "users": {
        "x": 72, "y": 156,
        "cols": [
            ("id", "BIGINT", ["PK", "NN"]),
            ("username", "VARCHAR(50)", ["UQ", "NN"]),
            ("email", "VARCHAR(100)", ["UQ", "NN"]),
            ("hashed_password", "VARCHAR(255)", ["NN"]),
            ("is_active", "TINYINT(1)", ["NN"]),
            ("is_superuser", "TINYINT(1)", ["NN"]),
            ("last_login", "DATETIME", []),
        ],
    },
    "user_roles": {
        "x": 72, "y": 436,
        "cols": [
            ("user_id", "BIGINT", ["PK", "FK", "NN"]),
            ("role_id", "BIGINT", ["PK", "FK", "NN"]),
        ],
    },
    "roles": {
        "x": 72, "y": 572,
        "cols": [
            ("id", "BIGINT", ["PK", "NN"]),
            ("code", "VARCHAR(100)", ["UQ", "NN"]),
            ("name", "VARCHAR(100)", ["NN"]),
            ("description", "VARCHAR(200)", []),
        ],
    },
    "role_permissions": {
        "x": 72, "y": 780,
        "cols": [
            ("role_id", "BIGINT", ["PK", "FK", "NN"]),
            ("permission_id", "BIGINT", ["PK", "FK", "NN"]),
        ],
    },
    "permissions": {
        "x": 72, "y": 916,
        "cols": [
            ("id", "BIGINT", ["PK", "NN"]),
            ("code", "VARCHAR(100)", ["UQ", "NN"]),
            ("name", "VARCHAR(100)", ["NN"]),
            ("description", "VARCHAR(200)", []),
        ],
    },
    "model_providers": {
        "x": 592, "y": 156,
        "cols": [
            ("id", "BIGINT", ["PK", "NN"]),
            ("name", "VARCHAR(100)", ["NN"]),
            ("type", "VARCHAR(50)", ["NN"]),
            ("status", "VARCHAR(50)", ["NN"]),
            ("endpoint", "VARCHAR(500)", ["NN"]),
            ("api_key", "TEXT", []),
            ("description", "VARCHAR(500)", []),
        ],
    },
    "models": {
        "x": 592, "y": 436,
        "cols": [
            ("id", "BIGINT", ["PK", "NN"]),
            ("name", "VARCHAR(100)", ["NN"]),
            ("model_id", "VARCHAR(100)", ["UQ", "NN"]),
            ("provider_id", "BIGINT", ["FK", "NN"]),
            ("capabilities", "VARCHAR(500)", []),
            ("context_length", "INT", ["NN"]),
            ("status", "VARCHAR(50)", ["NN"]),
        ],
    },
    "agents": {
        "x": 592, "y": 716,
        "cols": [
            ("id", "BIGINT", ["PK", "NN"]),
            ("name", "VARCHAR(200)", ["NN"]),
            ("type", "VARCHAR(50)", ["NN"]),
            ("status", "VARCHAR(50)", ["NN"]),
            ("model_id", "BIGINT", ["FK"]),
            ("config", "JSON", []),
            ("version", "VARCHAR(50)", ["NN"]),
        ],
    },
    "agent_versions": {
        "x": 592, "y": 996,
        "cols": [
            ("id", "BIGINT", ["PK", "NN"]),
            ("agent_id", "BIGINT", ["FK", "NN"]),
            ("version", "VARCHAR(50)", ["NN"]),
            ("config", "JSON", []),
            ("changelog", "VARCHAR(500)", []),
            ("is_current", "TINYINT(1)", ["NN"]),
        ],
    },
    "tools": {
        "x": 1040, "y": 716,
        "cols": [
            ("id", "BIGINT", ["PK", "NN"]),
            ("name", "VARCHAR(200)", ["UQ", "NN"]),
            ("description", "TEXT", []),
            ("type", "VARCHAR(50)", ["NN"]),
            ("status", "VARCHAR(50)", ["NN"]),
            ("config", "JSON", []),
            ("function_definition", "JSON", []),
        ],
    },
    "prompts": {
        "x": 1472, "y": 156,
        "cols": [
            ("id", "BIGINT", ["PK", "NN"]),
            ("name", "VARCHAR(200)", ["NN"]),
            ("category", "VARCHAR(50)", ["NN"]),
            ("tags", "JSON", []),
            ("content", "TEXT", ["NN"]),
            ("version", "VARCHAR(50)", ["NN"]),
            ("status", "VARCHAR(50)", ["NN"]),
        ],
    },
    "prompt_versions": {
        "x": 1472, "y": 436,
        "cols": [
            ("id", "BIGINT", ["PK", "NN"]),
            ("prompt_id", "BIGINT", ["FK", "NN"]),
            ("version", "VARCHAR(50)", ["NN"]),
            ("content", "TEXT", ["NN"]),
            ("changelog", "VARCHAR(500)", []),
            ("is_current", "TINYINT(1)", ["NN"]),
        ],
    },
    "knowledge_bases": {
        "x": 2000, "y": 156,
        "cols": [
            ("id", "BIGINT", ["PK", "NN"]),
            ("name", "VARCHAR(200)", ["NN"]),
            ("status", "VARCHAR(50)", ["NN"]),
            ("document_count", "INT", ["NN"]),
            ("segment_count", "INT", ["NN"]),
            ("embedding_model", "VARCHAR(100)", ["NN"]),
            ("chunk_method", "VARCHAR(20)", ["NN"]),
        ],
    },
    "documents": {
        "x": 2000, "y": 436,
        "cols": [
            ("id", "BIGINT", ["PK", "NN"]),
            ("knowledge_base_id", "BIGINT", ["FK", "NN"]),
            ("file_name", "VARCHAR(500)", ["NN"]),
            ("file_type", "VARCHAR(50)", ["NN"]),
            ("file_size", "VARCHAR(50)", []),
            ("minio_path", "VARCHAR(1000)", []),
            ("status", "VARCHAR(50)", ["NN"]),
        ],
    },
    "segments": {
        "x": 2000, "y": 716,
        "cols": [
            ("id", "BIGINT", ["PK", "NN"]),
            ("knowledge_base_id", "BIGINT", ["FK", "NN"]),
            ("document_id", "BIGINT", ["FK", "NN"]),
            ("position", "INT", ["NN"]),
            ("content", "TEXT", ["NN"]),
            ("word_count", "INT", ["NN"]),
            ("token_count", "INT", ["NN"]),
        ],
    },
}

# Total column counts in script.sql (shown columns + collapsed "+ N more columns").
TOTAL_COLS = {
    "users": 9,
    "user_roles": 2,
    "roles": 6,
    "role_permissions": 2,
    "permissions": 6,
    "model_providers": 9,
    "models": 14,
    "agents": 13,
    "agent_versions": 10,
    "tools": 13,
    "prompts": 12,
    "prompt_versions": 10,
    "knowledge_bases": 16,
    "documents": 14,
    "segments": 10,
}
for _name, _spec in TABLE_DEFS.items():
    _more = TOTAL_COLS[_name] - len(_spec["cols"])
    if _more < 0:
        raise SystemExit(f"{_name}: shows more columns than script.sql defines")
    _spec["more"] = _more

TABLE_W = 336
TABLE_HEADER = 28
TABLE_ROW = 24


def table_height(spec: dict) -> int:
    rows = len(spec["cols"]) + (1 if spec.get("more") else 0)
    return TABLE_HEADER + rows * TABLE_ROW


def table_box(svg: Svg, name: str, *, focal: bool = False) -> None:
    spec = TABLE_DEFS[name]
    x, y = spec["x"], spec["y"]
    w = TABLE_W
    h = table_height(spec)
    header = TABLE_HEADER
    band = "rgba(191,69,32,0.08)" if focal else "rgba(45,49,66,0.04)"
    svg.node(f'      <rect x="{x}" y="{y}" width="{w}" height="{h}" rx="6" fill="#ffffff" stroke="{INK}" stroke-width="1"/>')
    svg.node(f'      <rect x="{x}" y="{y}" width="{w}" height="{header}" rx="6" fill="{band}" stroke="none"/>')
    svg.node(f'      <rect x="{x}" y="{y + header - 8}" width="{w}" height="8" fill="{band}"/>')
    svg.node(f'      <line x1="{x}" y1="{y + header}" x2="{x + w}" y2="{y + header}" stroke="rgba(45,49,66,0.22)" stroke-width="1"/>')
    svg.node(
        f'      <text x="{x + 12}" y="{y + 18}" fill="{INK}" font-size="12" font-weight="600" '
        f'font-family="{SANS}">chenguang.{esc(name)}</text>'
    )
    chip_x = x + w - 52
    svg.node(f'      <rect x="{chip_x}" y="{y + 8}" width="40" height="12" rx="2" fill="none" stroke="rgba(45,49,66,0.40)" stroke-width="0.8"/>')
    svg.node(
        f'      <text x="{chip_x + 20}" y="{y + 17}" fill="{INK}" opacity="0.8" font-size="8" '
        f'font-family="{MONO}" text-anchor="middle" letter-spacing="0.08em">TABLE</text>'
    )

    for i, (cname, ctype, chips) in enumerate(spec["cols"]):
        row_top = y + header + i * TABLE_ROW
        baseline = row_top + 16
        if i % 2 == 0:
            svg.node(f'      <rect x="{x}" y="{row_top}" width="{w}" height="{TABLE_ROW}" fill="rgba(45,49,66,0.02)"/>')
        svg.node(
            f'      <text x="{x + 12}" y="{baseline}" fill="{INK}" font-size="12" font-family="{SANS}">{esc(cname)}</text>'
        )
        type_w = len(ctype) * 9 * 0.62
        type_right = x + w - 12
        chips_w = len(chips) * 20 + max(0, len(chips) - 1) * 4
        chips_x = round(type_right - type_w - 10 - chips_w)
        for j, chip in enumerate(chips):
            cx = chips_x + j * 24
            svg.node(
                f'      <rect x="{cx}" y="{row_top + 6}" width="20" height="12" rx="2" fill="none" '
                f'stroke="rgba(45,49,66,0.35)" stroke-width="0.8"/>'
            )
            svg.node(
                f'      <text x="{cx + 10}" y="{row_top + 15}" fill="{INK}" opacity="0.75" font-size="8" '
                f'font-family="{MONO}" text-anchor="middle">{chip}</text>'
            )
        svg.node(
            f'      <text x="{type_right}" y="{baseline}" fill="{MUTED}" font-size="9" font-family="{MONO}" '
            f'text-anchor="end">{esc(ctype)}</text>'
        )
    if spec.get("more"):
        row_top = y + header + len(spec["cols"]) * TABLE_ROW
        svg.node(
            f'      <text x="{x + 12}" y="{row_top + 16}" fill="{MUTED}" font-size="9" '
            f'font-family="{MONO}">+ {spec["more"]} more columns</text>'
        )


def fk_path(svg: Svg, points: list[tuple[float, float]], *, accent: bool = False) -> None:
    color = ACCENT if accent else MUTED
    width = "1.2" if accent else "1"
    marker = "arrow-accent" if accent else "arrow"
    svg.edge(
        f'      <path d="{ortho_path(points)}" fill="none" stroke="{color}" stroke-width="{width}" '
        f'marker-end="url(#{marker})"/>'
    )


def build_physical() -> str:
    W, H = 2448, 1328
    s = Svg(
        "physical-er",
        W,
        H,
        "辰光 Agent 平台 · 物理数据库模型（MySQL 8.4）",
        "物理数据库 Schema 图：chenguang 库 15 张表按 RBAC、模型与 Agent、Prompt、知识库四个分区排列，展示主键、约束标签、列到列外键及 ON DELETE 行为；knowledge_bases 到 documents 的级联删除为焦点。",
    )

    # Zones
    zone(s, 40, 120, 400, 968, "ACCESS · RBAC")
    zone(s, 560, 120, 848, 1096, "MODELS · AGENTS")
    zone(s, 1440, 120, 400, 536, "PROMPTS")
    zone(s, 1968, 120, 400, 840, "KNOWLEDGE · RAG")

    # ---- Foreign key connectors (before tables) ----------------------------
    # FK1 user_roles.user_id -> users.id
    fk_path(s, [(408, 476), (472, 476), (472, 196), (408, 196)])
    arrow_label(s, 480 + mono_mask_metrics("ON DELETE CASCADE", 8, 0.06) / 2, 400, "ON DELETE CASCADE", letter=0.06)

    # FK2 user_roles.role_id -> roles.id (enters roles.id at y=604, -8 offset)
    fk_path(s, [(408, 500), (500, 500), (500, 604), (408, 604)])
    arrow_label(s, 500 - 8 - mono_mask_metrics("ON DELETE CASCADE", 8, 0.06) / 2, 541, "ON DELETE CASCADE", letter=0.06)

    # FK3 role_permissions.role_id -> roles.id (enters roles.id at y=620, +8 offset)
    fk_path(s, [(408, 820), (472, 820), (472, 620), (408, 620)])
    arrow_label(s, 472 - 8 - mono_mask_metrics("ON DELETE CASCADE", 8, 0.06) / 2, 745, "ON DELETE CASCADE", letter=0.06)

    # FK4 role_permissions.permission_id -> permissions.id
    fk_path(s, [(408, 844), (500, 844), (500, 956), (408, 956)])
    arrow_label(s, 500 - 8 - mono_mask_metrics("ON DELETE CASCADE", 8, 0.06) / 2, 881, "ON DELETE CASCADE", letter=0.06)

    # FK5 models.provider_id -> model_providers.id
    fk_path(s, [(928, 548), (972, 548), (972, 196), (928, 196)])
    arrow_label(s, 980 + mono_mask_metrics("ON DELETE CASCADE", 8, 0.06) / 2, 400, "ON DELETE CASCADE", letter=0.06)

    # FK6 agents.model_id -> models.id (ON DELETE SET NULL)
    fk_path(s, [(928, 852), (1004, 852), (1004, 476), (928, 476)])
    arrow_label(s, 1012 + mono_mask_metrics("ON DELETE SET NULL", 8, 0.06) / 2, 682, "ON DELETE SET NULL", letter=0.06)

    # FK7 agent_versions.agent_id -> agents.id
    fk_path(s, [(928, 1060), (972, 1060), (972, 756), (928, 756)])
    arrow_label(s, 980 + mono_mask_metrics("ON DELETE CASCADE", 8, 0.06) / 2, 962, "ON DELETE CASCADE", letter=0.06)

    # FK8 prompt_versions.prompt_id -> prompts.id (right channel of prompt column)
    fk_path(s, [(1808, 500), (1852, 500), (1852, 196), (1808, 196)])
    arrow_label(s, 1852 - 8 - mono_mask_metrics("ON DELETE CASCADE", 8, 0.06) / 2, 400, "ON DELETE CASCADE", letter=0.06)

    # FK9 documents.knowledge_base_id -> knowledge_bases.id (focal, CASCADE)
    fk_path(s, [(2000, 500), (1928, 500), (1928, 188), (2000, 188)], accent=True)
    arrow_label(
        s, 1936 + mono_mask_metrics("ON DELETE CASCADE", 8, 0.06) / 2, 400,
        "ON DELETE CASCADE", letter=0.06, color=ACCENT,
    )

    # FK10 segments.document_id -> documents.id (right channel)
    fk_path(s, [(2336, 804), (2404, 804), (2404, 476), (2336, 476)])
    arrow_label(s, 2404 - 8 - mono_mask_metrics("ON DELETE CASCADE", 8, 0.06) / 2, 682, "ON DELETE CASCADE", letter=0.06)

    # FK11 segments.knowledge_base_id -> knowledge_bases.id (middle left channel)
    fk_path(s, [(2000, 780), (1904, 780), (1904, 204), (2000, 204)])
    arrow_label(s, 1904 - 8 - mono_mask_metrics("ON DELETE CASCADE", 8, 0.06) / 2, 682, "ON DELETE CASCADE", letter=0.06)

    # ---- Tables -------------------------------------------------------------
    for name in TABLE_DEFS:
        table_box(s, name, focal=(name == "documents"))

    # ---- Legend -------------------------------------------------------------
    legend(s, 1248, [("entity-db", 40), ("zone", 140), ("chip", 300), ("fk", 660), ("cascade", 980)])

    return html_page(
        "physical-er",
        W,
        H,
        "Database Schema · Diagram Design",
        "辰光 Agent 平台 · 物理数据库模型",
        "物理数据库 Schema 图：chenguang 库 15 张表，含列类型、PK/FK/UQ/NN 约束标签和 11 条列到列外键；knowledge_bases 到 documents 的 ON DELETE CASCADE 以珊瑚色标出。",
        s.render(),
    )


# ---------------------------------------------------------------------------
# HTML shell + PNG rendering
# ---------------------------------------------------------------------------


def html_page(slug: str, vb_w: int, vb_h: int, eyebrow: str, h1: str, lead: str, svg: str) -> str:
    return f"""<!DOCTYPE html>
<html lang="zh-CN">
<head>
  <meta charset="UTF-8">
  <meta name="viewport" content="width=device-width, initial-scale=1.0">
  <title>{esc(h1)} · {esc(slug)}</title>
  <style>
    *, *::before, *::after {{ box-sizing: border-box; margin: 0; padding: 0; }}
    :root {{
      --color-paper:   {PAPER};
      --color-ink:     {INK};
      --color-muted:   {MUTED};
      --color-accent:  {ACCENT};
      --font-sans:     {SANS};
      --font-serif:    {SERIF};
      --font-mono:     {MONO};
    }}

    body {{
      font-family: var(--font-sans);
      background: var(--color-paper);
      color: var(--color-ink);
      min-height: 100vh;
      display: flex;
      align-items: center;
      justify-content: center;
      padding: 3rem 2rem;
    }}

    .frame {{ max-width: {vb_w}px; width: 100%; }}

    .eyebrow {{
      font-family: var(--font-mono);
      font-size: 0.66rem;
      font-weight: 500;
      letter-spacing: 0.18em;
      text-transform: uppercase;
      color: var(--color-muted);
      margin-bottom: 0.5rem;
    }}

    h1 {{
      font-family: var(--font-serif);
      font-size: clamp(1.5rem, 2.4vw + 0.75rem, 2rem);
      font-weight: 400;
      letter-spacing: -0.02em;
      line-height: 1.15;
      color: var(--color-ink);
      margin-bottom: 0.5rem;
    }}

    .lead {{
      font-size: 0.86rem;
      line-height: 1.55;
      color: var(--color-muted);
      max-width: 72ch;
      margin-bottom: 1.5rem;
    }}

    .canvas {{ overflow-x: auto; }}
    svg {{ width: 100%; min-width: {vb_w}px; display: block; }}

    @media print {{
      body {{ display: block; padding: 0; }}
      .frame {{ max-width: none; }}
      .canvas {{ overflow: visible; }}
      svg {{ min-width: 0; width: 100%; }}
    }}
  </style>
</head>
<body>
  <div class="frame">
    <p class="eyebrow">{esc(eyebrow)}</p>
    <h1>{esc(h1)}</h1>
    <p class="lead">{esc(lead)}</p>
    <div class="canvas">
{svg}
    </div>
  </div>
</body>
</html>
"""


def find_edge() -> Path:
    candidates = [
        os.environ.get("EDGE_PATH", ""),
        r"C:\Program Files (x86)\Microsoft\Edge\Application\msedge.exe",
        r"C:\Program Files\Microsoft\Edge\Application\msedge.exe",
        shutil.which("msedge") or "",
        shutil.which("microsoft-edge") or "",
    ]
    for c in candidates:
        if c and Path(c).exists():
            return Path(c)
    raise RuntimeError("Microsoft Edge not found; set EDGE_PATH to render PNGs")


def render_png(svg_path: Path, png_path: Path, scale: int = 2) -> tuple[int, int]:
    text = svg_path.read_text(encoding="utf-8")
    m = re.search(r'viewBox="0 0 ([\d.]+) ([\d.]+)"', text)
    if not m:
        raise RuntimeError(f"viewBox not found in {svg_path}")
    w, h = int(float(m.group(1))), int(float(m.group(2)))
    if png_path.exists():
        png_path.unlink()
    last_error = ""
    for _ in range(4):
        with tempfile.TemporaryDirectory(prefix="er-png-", ignore_cleanup_errors=True) as tmp:
            tmp_path = Path(tmp)
            html_file = tmp_path / "render.html"
            html_file.write_text(
                "<!DOCTYPE html><html><head><meta charset='utf-8'><style>"
                f"html,body{{margin:0;padding:0;background:{PAPER};width:100%;height:100%;}}"
                f"svg{{display:block;width:{w}px;height:{h}px;}}"
                "</style></head><body>" + text + "</body></html>",
                encoding="utf-8",
            )
            profile = tmp_path / "edge-profile"
            cmd = [
                str(find_edge()),
                "--headless=new",
                "--disable-gpu",
                "--no-sandbox",
                "--hide-scrollbars",
                "--no-first-run",
                "--disable-extensions",
                f"--user-data-dir={profile}",
                f"--force-device-scale-factor={scale}",
                f"--window-size={w},{h}",
                "--virtual-time-budget=3000",
                f"--screenshot={png_path}",
                html_file.as_uri(),
            ]
            try:
                proc = subprocess.run(cmd, capture_output=True, text=True, timeout=120)
                if proc.returncode != 0:
                    last_error = proc.stderr[-500:]
            except subprocess.TimeoutExpired:
                last_error = "timeout"
            for _ in range(20):
                if png_path.exists():
                    break
                time.sleep(0.25)
        if png_path.exists():
            with png_path.open("rb") as fh:
                head = fh.read(24)
            if head[:8] == b"\x89PNG\r\n\x1a\n":
                width, height = struct.unpack(">II", head[16:24])
                if (width, height) == (w * scale, h * scale):
                    return width, height
                last_error = f"{png_path.name} is {width}x{height}, expected {w * scale}x{h * scale}"
        time.sleep(0.8)
    raise RuntimeError(f"Edge did not produce a {w * scale}x{h * scale} PNG at {png_path}: {last_error}")


def write_if_changed(path: Path, content: str) -> bool:
    """Write only when content differs, so an unchanged HTML keeps its mtime."""
    if path.exists() and path.read_text(encoding="utf-8") == content:
        return False
    path.write_text(content, encoding="utf-8")
    return True


def main() -> int:
    outputs = {
        "conceptual-er.html": build_conceptual(),
        "physical-er.html": build_physical(),
    }
    changed = [name for name, content in outputs.items() if write_if_changed(OUT_DIR / name, content)]
    print("wrote " + ", ".join(changed) if changed else "HTML sources up to date")
    if "--png" in sys.argv:
        for stem in ("conceptual-er", "physical-er"):
            svg_path = OUT_DIR / f"{stem}.svg"
            html_path = OUT_DIR / f"{stem}.html"
            if not svg_path.exists():
                raise SystemExit(
                    f"{svg_path.name} missing; run export_svg.py {html_path.name} --system-fonts first"
                )
            if svg_path.stat().st_mtime_ns < html_path.stat().st_mtime_ns:
                raise SystemExit(
                    f"{svg_path.name} is older than {html_path.name}; re-run export_svg.py first"
                )
            size = render_png(svg_path, OUT_DIR / f"{stem}.png")
            print(f"rendered {stem}.png at {size[0]}x{size[1]}")
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
