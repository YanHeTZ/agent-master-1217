#!/usr/bin/env python3
"""生成辰光 Agent 平台概念模型与物理模型 ER 图（SVG + 高分辨率 PNG）。

依赖：Python 3 标准库 + Microsoft Edge（headless 截图；可用环境变量 EDGE_PATH 指定路径）。
运行：python docs/design/db/generate_er.py
产物：docs/design/db/conceptual-er.{svg,png}、physical-er.{svg,png}
（临时居中的 HTML 渲染页写入系统临时目录，渲染完成后自动删除，不落交付目录。）
"""
from __future__ import annotations

import html
import math
import subprocess
import sys
from pathlib import Path

OUT_DIR = Path(__file__).resolve().parent

FONT_CJK = "'Microsoft YaHei', 'PingFang SC', 'Noto Sans CJK SC', 'Segoe UI', sans-serif"
FONT_MONO = "'Cascadia Mono', Consolas, 'Courier New', monospace"

PALETTE = {
    "rbac":      {"main": "#2563EB", "light": "#EFF6FF", "border": "#93C5FD", "name": "RBAC 权限"},
    "model":     {"main": "#7C3AED", "light": "#F5F3FF", "border": "#C4B5FD", "name": "模型管理"},
    "prompt":    {"main": "#D97706", "light": "#FFFBEB", "border": "#FCD34D", "name": "Prompt"},
    "knowledge": {"main": "#059669", "light": "#ECFDF5", "border": "#6EE7B7", "name": "知识库"},
    "tool":      {"main": "#0891B2", "light": "#ECFEFF", "border": "#67E8F9", "name": "工具"},
    "agent":     {"main": "#DB2777", "light": "#FDF2F8", "border": "#F9A8D4", "name": "Agent"},
}

BADGE_STYLE = {
    "PK":    {"bg": "#FEF3C7", "fg": "#92400E", "bd": "#F59E0B"},
    "FK":    {"bg": "#DBEAFE", "fg": "#1E40AF", "bd": "#60A5FA"},
    "UK":    {"bg": "#EDE9FE", "fg": "#5B21B6", "bd": "#A78BFA"},
    "PK·FK": {"bg": "#FEF3C7", "fg": "#92400E", "bd": "#F59E0B"},
}


def esc(v) -> str:
    return html.escape(str(v), quote=True)


def text_width(s: str, size: float) -> float:
    return sum(size * (1.0 if ord(ch) > 127 else 0.56) for ch in s)


def svg_text(x, y, s, size=13, fill="#0F172A", anchor="start", weight="400",
             family=FONT_CJK, extra="") -> str:
    return (f'<text x="{x:.1f}" y="{y:.1f}" font-family="{family}" font-size="{size}" '
            f'fill="{fill}" text-anchor="{anchor}" font-weight="{weight}" {extra}>{esc(s)}</text>')


def pill(cx, cy, label, color="#334155", size=11.5, rotate=0) -> str:
    w = text_width(label, size) + 18
    h = size + 9
    g_open = f'<g transform="rotate({rotate} {cx:.1f} {cy:.1f})">' if rotate else "<g>"
    return (
        f'{g_open}'
        f'<rect x="{cx - w / 2:.1f}" y="{cy - h / 2:.1f}" width="{w:.1f}" height="{h:.1f}" '
        f'rx="{h / 2:.1f}" fill="#FFFFFF" stroke="{color}" stroke-width="1.1" opacity="0.97"/>'
        + svg_text(cx, cy + size * 0.36, label, size, color, "middle", "600")
        + "</g>"
    )


def rounded_path(pts, r=10.0) -> str:
    if len(pts) < 2:
        return ""
    d = [f"M {pts[0][0]:.1f},{pts[0][1]:.1f}"]
    for i in range(1, len(pts) - 1):
        p0, p1, p2 = pts[i - 1], pts[i], pts[i + 1]
        v1 = (p1[0] - p0[0], p1[1] - p0[1])
        v2 = (p2[0] - p1[0], p2[1] - p1[1])
        l1 = math.hypot(*v1) or 1
        l2 = math.hypot(*v2) or 1
        d1 = min(r, l1 / 2)
        d2 = min(r, l2 / 2)
        a = (p1[0] - v1[0] / l1 * d1, p1[1] - v1[1] / l1 * d1)
        b = (p1[0] + v2[0] / l2 * d2, p1[1] + v2[1] / l2 * d2)
        d.append(f"L {a[0]:.1f},{a[1]:.1f} Q {p1[0]:.1f},{p1[1]:.1f} {b[0]:.1f},{b[1]:.1f}")
    d.append(f"L {pts[-1][0]:.1f},{pts[-1][1]:.1f}")
    return " ".join(d)


def marker_one(end, direction, color) -> str:
    """一端（必选）标记：垂直短线（1）。direction 指向实体边界。"""
    dx, dy = direction
    l = math.hypot(dx, dy) or 1
    dx, dy = dx / l, dy / l
    px, py = -dy, dx
    cx, cy = end[0] - dx * 8, end[1] - dy * 8
    x1, y1 = cx - px * 9, cy - py * 9
    x2, y2 = cx + px * 9, cy + py * 9
    return (f'<line x1="{x1:.1f}" y1="{y1:.1f}" x2="{x2:.1f}" y2="{y2:.1f}" '
            f'stroke="{color}" stroke-width="2.4" stroke-linecap="round"/>')


def marker_many(end, direction, color) -> str:
    """多端标记：三叉鸦爪。direction 指向实体边界。"""
    dx, dy = direction
    l = math.hypot(dx, dy) or 1
    dx, dy = dx / l, dy / l
    px, py = -dy, dx
    apex = (end[0] - dx * 14, end[1] - dy * 14)
    parts = []
    for s in (-7.5, 0, 7.5):
        fx, fy = end[0] + px * s, end[1] + py * s
        parts.append(f'<line x1="{apex[0]:.1f}" y1="{apex[1]:.1f}" x2="{fx:.1f}" y2="{fy:.1f}" '
                     f'stroke="{color}" stroke-width="2.2" stroke-linecap="round"/>')
    return "".join(parts)


def marker_optional(end, direction, color) -> str:
    """可选端标记：空心圆 + 短线。"""
    dx, dy = direction
    l = math.hypot(dx, dy) or 1
    dx, dy = dx / l, dy / l
    cx, cy = end[0] - dx * 11, end[1] - dy * 11
    return (f'<circle cx="{cx:.1f}" cy="{cy:.1f}" r="4.6" fill="#FFFFFF" stroke="{color}" stroke-width="2"/>'
            + marker_one((end[0] - dx * 9, end[1] - dy * 9), direction, color))


def draw_edge(pts, color, start_marker="one", end_marker="many", dashed=False,
              width=2.2, opacity=1.0) -> str:
    dash = ' stroke-dasharray="8 6"' if dashed else ""
    out = [f'<path d="{rounded_path(pts)}" fill="none" stroke="{color}" stroke-width="{width}" '
           f'stroke-linecap="round" stroke-linejoin="round" opacity="{opacity}"{dash}/>']
    if start_marker and not dashed:
        direction = (pts[0][0] - pts[1][0], pts[0][1] - pts[1][1])
        if start_marker == "one":
            out.append(marker_one(pts[0], direction, color))
        elif start_marker == "many":
            out.append(marker_many(pts[0], direction, color))
        elif start_marker == "optional":
            out.append(marker_optional(pts[0], direction, color))
    if end_marker and not dashed:
        direction = (pts[-1][0] - pts[-2][0], pts[-1][1] - pts[-2][1])
        if end_marker == "one":
            out.append(marker_one(pts[-1], direction, color))
        elif end_marker == "many":
            out.append(marker_many(pts[-1], direction, color))
        elif end_marker == "optional":
            out.append(marker_optional(pts[-1], direction, color))
    return "".join(out)


def draw_box(x, y, w, header_h, row_h, table, cn, columns, pal, font_row=12.5,
             show_group_tag=True) -> tuple[str, float]:
    """columns: list of (badge, name, type_or_note)."""
    n = len(columns)
    h = header_h + row_h * n
    clip_id = f"clip-{table}"
    parts = [f'<clipPath id="{clip_id}"><rect x="{x}" y="{y}" width="{w}" height="{h}" rx="10"/></clipPath>']
    parts.append(f'<g filter="url(#shadow)">')
    parts.append(f'<rect x="{x}" y="{y}" width="{w}" height="{h}" rx="10" fill="#FFFFFF"/>')
    parts.append(f'<g clip-path="url(#{clip_id})">')
    parts.append(f'<rect x="{x}" y="{y}" width="{w}" height="{header_h}" fill="{pal["main"]}"/>')
    for i in range(n):
        ry = y + header_h + i * row_h
        if i % 2 == 1:
            parts.append(f'<rect x="{x}" y="{ry:.2f}" width="{w}" height="{row_h:.2f}" fill="#F8FAFC"/>')
        if i > 0:
            parts.append(f'<line x1="{x}" y1="{ry:.2f}" x2="{x + w}" y2="{ry:.2f}" stroke="#EEF2F7" stroke-width="1"/>')
    parts.append("</g>")
    parts.append(f'<rect x="{x}" y="{y}" width="{w}" height="{h}" rx="10" fill="none" '
                 f'stroke="{pal["border"]}" stroke-width="1.4"/>')
    # header text
    parts.append(svg_text(x + 14, y + header_h * 0.66, table, 15, "#FFFFFF", "start", "700", FONT_MONO))
    parts.append(svg_text(x + w - 14, y + header_h * 0.66, cn, 12.5, "#FFFFFF", "end", "600", FONT_CJK,
                          'opacity="0.92"'))
    # rows
    for i, (badge, name, typ) in enumerate(columns):
        ry = y + header_h + i * row_h
        cy = ry + row_h / 2
        if badge:
            st = BADGE_STYLE[badge]
            bw = 24 if len(badge) <= 2 else 42
            parts.append(f'<rect x="{x + 10}" y="{cy - 8:.1f}" width="{bw}" height="16" rx="4" '
                         f'fill="{st["bg"]}" stroke="{st["bd"]}" stroke-width="1"/>')
            parts.append(svg_text(x + 10 + bw / 2, cy + 4, badge, 9.5, st["fg"], "middle", "700", FONT_MONO))
        else:
            parts.append(f'<circle cx="{x + 16}" cy="{cy:.1f}" r="2.2" fill="#CBD5E1"/>')
        parts.append(svg_text(x + 58, cy + 4.2, name, font_row, "#1E293B", "start", "500", FONT_MONO))
        parts.append(svg_text(x + w - 12, cy + 4.2, typ, font_row - 1.2, "#64748B", "end", "400", FONT_MONO))
    parts.append("</g>")
    return "".join(parts), h


def wrap_svg(body: str, width: int, height: int, title: str) -> str:
    return (
        f'<svg xmlns="http://www.w3.org/2000/svg" width="{width}" height="{height}" '
        f'viewBox="0 0 {width} {height}" role="img" aria-label="{esc(title)}">'
        f'<defs><filter id="shadow" x="-20%" y="-20%" width="140%" height="140%">'
        f'<feDropShadow dx="0" dy="2" stdDeviation="3" flood-color="#0F172A" flood-opacity="0.10"/>'
        f'</filter></defs>'
        f'<rect width="{width}" height="{height}" fill="#F8FAFC"/>'
        f'{body}</svg>'
    )


def write_outputs(name: str, title: str, body: str, width: int, height: int) -> None:
    svg = wrap_svg(body, width, height, title)
    import os
    import shutil
    import struct
    import tempfile
    import time

    svg_path = OUT_DIR / f"{name}.svg"
    png_path = OUT_DIR / f"{name}.png"
    svg_path.write_text('<?xml version="1.0" encoding="UTF-8"?>\n' + svg, encoding="utf-8")

    edge = Path(os.environ.get(
        "EDGE_PATH", r"C:\Program Files (x86)\Microsoft\Edge\Application\msedge.exe"))
    if not edge.exists():
        print(f"[warn] 未找到 Edge（可用 EDGE_PATH 指定），跳过 {name}.png 生成（SVG 已生成）",
              file=sys.stderr)
        return

    workdir = Path(tempfile.mkdtemp(prefix="cg-er-render-"))
    html_path = workdir / f"{name}.html"
    try:
        html_doc = (
            '<!doctype html><html lang="zh-CN"><head><meta charset="utf-8">'
            f'<title>{esc(title)}</title>'
            '<style>html,body{margin:0;padding:0;background:#F8FAFC;width:100%;height:100%;'
            'display:flex;align-items:center;justify-content:center;}svg{display:block;}</style>'
            f'</head><body>{svg}</body></html>'
        )
        html_path.write_text(html_doc, encoding="utf-8")

        expected = (int(width * 2), int(height * 2))
        last_size = None
        for _ in range(4):
            profile = tempfile.mkdtemp(prefix="cg-er-edge-")
            try:
                cmd = [
                    str(edge), "--headless=new", "--disable-gpu", "--hide-scrollbars",
                    "--no-first-run", "--disable-extensions",
                    f"--user-data-dir={profile}",
                    "--force-device-scale-factor=2",
                    f"--window-size={int(width)},{int(height)}",
                    f"--screenshot={png_path}",
                    html_path.as_uri(),
                ]
                subprocess.run(cmd, check=True, stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL)
            finally:
                shutil.rmtree(profile, ignore_errors=True)
            if png_path.exists():
                raw = png_path.read_bytes()[:24]
                if raw[:8] == b"\x89PNG\r\n\x1a\n":
                    last_size = struct.unpack(">II", raw[16:24])
                    if last_size == expected:
                        print(f"[ok] {name}: svg {width}x{height}, png {expected[0]}x{expected[1]} -> {png_path.name}")
                        return
            time.sleep(0.8)
        raise RuntimeError(f"{name}.png 尺寸异常：期望 {expected}，实际 {last_size}")
    finally:
        shutil.rmtree(workdir, ignore_errors=True)


# =====================================================================
# 物理模型 ER 图
# =====================================================================
def build_physical() -> None:
    W_BOX = 388
    HEADER = 38
    ROW = 22.5
    GAP = 56
    TOP = 132
    XS = [70, 628, 1186]

    tables = {
        # RBAC
        "users": dict(col="rbac", cn="用户表", x=XS[0], y=TOP, cols=[
            ("PK", "id", "BIGINT"),
            ("UK", "username", "VARCHAR(50)"),
            ("UK", "email", "VARCHAR(100)"),
            (None, "hashed_password", "VARCHAR(255)"),
            (None, "is_active", "TINYINT(1)"),
            (None, "is_superuser", "TINYINT(1)"),
            (None, "last_login", "DATETIME"),
            (None, "created_at", "DATETIME"),
            (None, "updated_at", "DATETIME"),
        ]),
        "user_roles": dict(col="rbac", cn="用户-角色关联", x=XS[0], cols=[
            ("PK·FK", "user_id", "BIGINT"),
            ("PK·FK", "role_id", "BIGINT"),
        ]),
        "roles": dict(col="rbac", cn="角色表", x=XS[0], cols=[
            ("PK", "id", "BIGINT"),
            ("UK", "code", "VARCHAR(100)"),
            (None, "name", "VARCHAR(100)"),
            (None, "description", "VARCHAR(200)"),
            (None, "created_at", "DATETIME"),
            (None, "updated_at", "DATETIME"),
        ]),
        "role_permissions": dict(col="rbac", cn="角色-权限关联", x=XS[0], cols=[
            ("PK·FK", "role_id", "BIGINT"),
            ("PK·FK", "permission_id", "BIGINT"),
        ]),
        "permissions": dict(col="rbac", cn="权限表", x=XS[0], cols=[
            ("PK", "id", "BIGINT"),
            ("UK", "code", "VARCHAR(100)"),
            (None, "name", "VARCHAR(100)"),
            (None, "description", "VARCHAR(200)"),
            (None, "created_at", "DATETIME"),
            (None, "updated_at", "DATETIME"),
        ]),
        # Model
        "model_providers": dict(col="model", cn="模型供应商表", x=XS[1], y=TOP, cols=[
            ("PK", "id", "BIGINT"),
            (None, "name", "VARCHAR(100)"),
            (None, "type", "VARCHAR(50)"),
            (None, "status", "VARCHAR(50)"),
            (None, "endpoint", "VARCHAR(500)"),
            (None, "api_key", "TEXT"),
            (None, "description", "VARCHAR(500)"),
            (None, "created_at", "DATETIME"),
            (None, "updated_at", "DATETIME"),
        ]),
        "models": dict(col="model", cn="大语言模型表", x=XS[1], cols=[
            ("PK", "id", "BIGINT"),
            (None, "name", "VARCHAR(100)"),
            ("UK", "model_id", "VARCHAR(100)"),
            ("FK", "provider_id", "BIGINT"),
            (None, "capabilities", "VARCHAR(500)"),
            (None, "context_length", "INT"),
            (None, "status", "VARCHAR(50)"),
            (None, "input_price", "DECIMAL(10,6)"),
            (None, "output_price", "DECIMAL(10,6)"),
            (None, "currency", "VARCHAR(10)"),
            (None, "is_default", "TINYINT(1)"),
            (None, "description", "TEXT"),
            (None, "created_at", "DATETIME"),
            (None, "updated_at", "DATETIME"),
        ]),
        "agents": dict(col="agent", cn="Agent 表", x=XS[1], cols=[
            ("PK", "id", "BIGINT"),
            (None, "name", "VARCHAR(200)"),
            (None, "description", "TEXT"),
            (None, "type", "VARCHAR(50)"),
            (None, "status", "VARCHAR(50)"),
            ("FK", "model_id", "BIGINT"),
            (None, "config", "JSON"),
            (None, "success_rate", "DECIMAL(5,2)"),
            (None, "call_count_7d", "INT"),
            (None, "version", "VARCHAR(50)"),
            (None, "created_by", "VARCHAR(100)"),
            (None, "created_at", "DATETIME"),
            (None, "updated_at", "DATETIME"),
        ]),
        "agent_versions": dict(col="agent", cn="Agent 版本表", x=XS[1], cols=[
            ("PK", "id", "BIGINT"),
            ("FK", "agent_id", "BIGINT"),
            (None, "version", "VARCHAR(50)"),
            (None, "config", "JSON"),
            (None, "changelog", "VARCHAR(500)"),
            (None, "is_current", "TINYINT(1)"),
            (None, "published_by", "VARCHAR(100)"),
            (None, "published_at", "DATETIME"),
            (None, "created_at", "DATETIME"),
            (None, "updated_at", "DATETIME"),
        ]),
        "tools": dict(col="tool", cn="工具表", x=XS[1], cols=[
            ("PK", "id", "BIGINT"),
            ("UK", "name", "VARCHAR(200)"),
            (None, "description", "TEXT"),
            (None, "type", "VARCHAR(50)"),
            (None, "status", "VARCHAR(50)"),
            (None, "config", "JSON"),
            (None, "function_definition", "JSON"),
            (None, "call_count_7d", "INT"),
            (None, "success_rate", "DECIMAL(5,2)"),
            (None, "avg_latency", "INT"),
            (None, "created_by", "VARCHAR(100)"),
            (None, "created_at", "DATETIME"),
            (None, "updated_at", "DATETIME"),
        ]),
        # Prompt
        "prompts": dict(col="prompt", cn="Prompt 模板表", x=XS[2], y=TOP, cols=[
            ("PK", "id", "BIGINT"),
            (None, "name", "VARCHAR(200)"),
            (None, "description", "VARCHAR(500)"),
            (None, "category", "VARCHAR(50)"),
            (None, "tags", "JSON"),
            (None, "content", "TEXT"),
            (None, "variables", "JSON"),
            (None, "version", "VARCHAR(50)"),
            (None, "status", "VARCHAR(50)"),
            (None, "created_by", "VARCHAR(100)"),
            (None, "created_at", "DATETIME"),
            (None, "updated_at", "DATETIME"),
        ]),
        "prompt_versions": dict(col="prompt", cn="Prompt 版本表", x=XS[2], cols=[
            ("PK", "id", "BIGINT"),
            ("FK", "prompt_id", "BIGINT"),
            (None, "version", "VARCHAR(50)"),
            (None, "content", "TEXT"),
            (None, "changelog", "VARCHAR(500)"),
            (None, "is_current", "TINYINT(1)"),
            (None, "published_by", "VARCHAR(100)"),
            (None, "published_at", "DATETIME"),
            (None, "created_at", "DATETIME"),
            (None, "updated_at", "DATETIME"),
        ]),
        # Knowledge
        "knowledge_bases": dict(col="knowledge", cn="知识库表", x=XS[2], cols=[
            ("PK", "id", "BIGINT"),
            (None, "name", "VARCHAR(200)"),
            (None, "description", "VARCHAR(500)"),
            (None, "status", "VARCHAR(50)"),
            (None, "document_count", "INT"),
            (None, "segment_count", "INT"),
            (None, "embedding_model", "VARCHAR(100)"),
            (None, "chunk_method", "VARCHAR(20)"),
            (None, "chunk_size", "INT"),
            (None, "chunk_overlap", "INT"),
            (None, "retrieval_strategy", "VARCHAR(20)"),
            (None, "top_k", "INT"),
            (None, "similarity_threshold", "FLOAT"),
            (None, "created_by", "VARCHAR(100)"),
            (None, "created_at", "DATETIME"),
            (None, "updated_at", "DATETIME"),
        ]),
        "documents": dict(col="knowledge", cn="文档表", x=XS[2], cols=[
            ("PK", "id", "BIGINT"),
            ("FK", "knowledge_base_id", "BIGINT"),
            (None, "file_name", "VARCHAR(500)"),
            (None, "file_type", "VARCHAR(50)"),
            (None, "file_size", "VARCHAR(50)"),
            (None, "minio_path", "VARCHAR(1000)"),
            (None, "status", "VARCHAR(50)"),
            (None, "segment_count", "INT"),
            (None, "word_count", "INT"),
            (None, "error_message", "TEXT"),
            (None, "uploaded_by", "VARCHAR(100)"),
            (None, "processed_at", "DATETIME"),
            (None, "created_at", "DATETIME"),
            (None, "updated_at", "DATETIME"),
        ]),
        "segments": dict(col="knowledge", cn="文档分段表", x=XS[2], cols=[
            ("PK", "id", "BIGINT"),
            ("FK", "knowledge_base_id", "BIGINT"),
            ("FK", "document_id", "BIGINT"),
            (None, "position", "INT"),
            (None, "content", "TEXT"),
            (None, "word_count", "INT"),
            (None, "token_count", "INT"),
            (None, "hit_count", "INT"),
            (None, "created_at", "DATETIME"),
            (None, "updated_at", "DATETIME"),
        ]),
    }

    # 布局：各列自上而下排列（列内定义顺序）
    col_order = [
        ["users", "user_roles", "roles", "role_permissions", "permissions"],
        ["model_providers", "models", "agents", "agent_versions", "tools"],
        ["prompts", "prompt_versions", "knowledge_bases", "documents", "segments"],
    ]
    for order in col_order:
        y = TOP
        for name in order:
            t = tables[name]
            t["y"] = y
            t["h"] = HEADER + ROW * len(t["cols"])
            y = t["y"] + t["h"] + GAP

    max_bottom = max(t["y"] + t["h"] for t in tables.values())
    W = XS[2] + W_BOX + 166  # 右侧留出冗余归属连线通道
    legend_y = max_bottom + 36
    H = legend_y + 84 + 30

    body = []
    # 标题
    body.append(svg_text(70, 46, "辰光 Agent 平台 · 物理数据模型 ER 图", 27, "#0F172A", weight="700"))
    body.append(svg_text(70, 76,
                         "MySQL 8.4 / InnoDB · 15 张表 · 11 条物理外键关系 · utf8mb4_unicode_ci "
                         "（开发阶段 SQLite 同构，见设计报告）",
                         13.5, "#64748B"))
    body.append(svg_text(W - 70, 46, "docs/design/db/script.sql", 12.5, "#94A3B8", "end", "500", FONT_MONO))
    body.append(svg_text(W - 70, 68, "Physical Model · ER Diagram", 12, "#94A3B8", "end", "500", FONT_MONO))

    # 连线（先画线，再画实体，避免线压住表头）
    C_PHYS = "#475569"
    C_EDGE = "#64748B"

    def cx(t):
        return t["x"] + W_BOX / 2

    def bottom(name):
        t = tables[name]
        return t["y"] + t["h"]

    # 列 1 垂直关系
    for parent, child, label in [
        ("users", "user_roles", "1 : N · CASCADE"),
        ("roles", "user_roles", "1 : N · CASCADE"),
        ("roles", "role_permissions", "1 : N · CASCADE"),
        ("permissions", "role_permissions", "1 : N · CASCADE"),
    ]:
        p, c = tables[parent], tables[child]
        if p["y"] < c["y"]:
            pts = [(cx(p), bottom(parent)), (cx(c), c["y"])]
            body.append(draw_edge(pts, C_PHYS, "one", "many"))
        else:
            pts = [(cx(p), p["y"]), (cx(c), bottom(child))]
            body.append(draw_edge(pts, C_PHYS, "one", "many"))
        mid_y = ((bottom(parent) if p["y"] < c["y"] else p["y"]) +
                 (c["y"] if p["y"] < c["y"] else bottom(child))) / 2
        body.append(pill(cx(p), mid_y, label, C_EDGE, 11))

    # 列 2 垂直关系
    for parent, child, label, endm in [
        ("model_providers", "models", "1 : N · CASCADE", "many"),
        ("models", "agents", "1 : N · SET NULL", "many"),
        ("agents", "agent_versions", "1 : N · CASCADE", "many"),
    ]:
        p, c = tables[parent], tables[child]
        pts = [(cx(p), bottom(parent)), (cx(c), c["y"])]
        body.append(draw_edge(pts, C_PHYS, "one", endm))
        body.append(pill(cx(p), (bottom(parent) + c["y"]) / 2, label, C_EDGE, 11))

    # 列 3 垂直关系
    for parent, child, label in [
        ("prompts", "prompt_versions", "1 : N · CASCADE"),
        ("knowledge_bases", "documents", "1 : N · CASCADE"),
        ("documents", "segments", "1 : N · CASCADE"),
    ]:
        p, c = tables[parent], tables[child]
        pts = [(cx(p), bottom(parent)), (cx(c), c["y"])]
        body.append(draw_edge(pts, C_PHYS, "one", "many"))
        body.append(pill(cx(p), (bottom(parent) + c["y"]) / 2, label, C_EDGE, 11))

    # 冗余归属：knowledge_bases → segments（右侧通道）
    kb, seg = tables["knowledge_bases"], tables["segments"]
    channel_x = kb["x"] + W_BOX + 60
    kb_y = kb["y"] + kb["h"] * 0.62
    seg_y = seg["y"] + seg["h"] * 0.5
    pts = [(kb["x"] + W_BOX, kb_y), (channel_x, kb_y), (channel_x, seg_y), (seg["x"] + W_BOX, seg_y)]
    body.append(draw_edge(pts, C_PHYS, "one", "many"))
    body.append(pill(channel_x, (kb_y + seg_y) / 2,
                     "1 : N · CASCADE（冗余归属 knowledge_base_id）", C_EDGE, 11, rotate=-90))

    # 实体
    for name, t in tables.items():
        pal = PALETTE[t["col"]]
        svg, _ = draw_box(t["x"], t["y"], W_BOX, HEADER, ROW, name, t["cn"], t["cols"], pal)
        body.append(svg)

    # 图例
    ly = legend_y
    body.append(f'<rect x="70" y="{ly}" width="{W - 140}" height="84" rx="14" fill="#FFFFFF" '
                f'stroke="#E2E8F0" stroke-width="1.2"/>')
    # row 1: badges & markers
    bx = 94
    yy = ly + 26
    for badge, label in [("PK", "主键"), ("FK", "外键"), ("UK", "唯一约束")]:
        st = BADGE_STYLE[badge]
        bw = 24 if len(badge) <= 2 else 42
        body.append(f'<rect x="{bx}" y="{yy - 10}" width="{bw}" height="17" rx="4" fill="{st["bg"]}" '
                    f'stroke="{st["bd"]}" stroke-width="1"/>')
        body.append(svg_text(bx + bw / 2, yy + 2.5, badge, 9.5, st["fg"], "middle", "700", FONT_MONO))
        body.append(svg_text(bx + bw + 8, yy + 3, label, 12, "#334155", weight="500"))
        bx += bw + 8 + text_width(label, 12) + 26
    # line samples
    body.append(f'<line x1="{bx}" y1="{yy}" x2="{bx + 44}" y2="{yy}" stroke="{C_PHYS}" stroke-width="2.2"/>')
    body.append(svg_text(bx + 52, yy + 3, "物理外键（实线）", 12, "#334155", weight="500"))
    bx += 52 + text_width("物理外键（实线）", 12) + 26
    body.append(svg_text(bx, yy + 3, "逻辑引用（created_by / uploaded_by / JSON 内 ID）不建外键，详见设计报告与概念模型图",
                         12, "#334155", weight="500"))
    bx += text_width("逻辑引用（created_by / uploaded_by / JSON 内 ID）不建外键，详见设计报告与概念模型图", 12) + 26

    # row 2: group chips
    gx = 94
    gy = ly + 60
    for key, pal in PALETTE.items():
        body.append(f'<rect x="{gx}" y="{gy - 11}" width="14" height="14" rx="4" fill="{pal["main"]}"/>')
        body.append(svg_text(gx + 20, gy + 1, pal["name"], 12, "#334155", weight="500"))
        gx += 20 + text_width(pal["name"], 12) + 26
    body.append(svg_text(W - 94, gy + 1, "实线标记：竖线 = 1（必选） · 鸦爪 = N（多） · 级联语义见连线标签",
                         11.5, "#64748B", "end"))

    write_outputs("physical-er", "辰光 Agent 平台 物理数据模型 ER 图", "".join(body), W, H)


# =====================================================================
# 概念模型 ER 图
# =====================================================================
def build_conceptual() -> None:
    W_BOX = 300
    HEADER = 40
    ROW = 24
    GAP = 46
    TOP = 140
    XS = [70, 560, 1050, 1540]

    entities = {
        "User": dict(col="rbac", cn="用户", x=XS[0], y=TOP, cols=[
            ("PK", "id", "int"), ("UK", "username", "string"), ("UK", "email", "string"),
            (None, "isActive", "bool"), (None, "isSuperuser", "bool"), (None, "lastLogin", "datetime"),
        ]),
        "Role": dict(col="rbac", cn="角色", x=XS[0], cols=[
            ("PK", "id", "int"), ("UK", "code", "string"), (None, "name", "string"),
            (None, "description", "string"),
        ]),
        "Permission": dict(col="rbac", cn="权限", x=XS[0], cols=[
            ("PK", "id", "int"), ("UK", "code", "string"), (None, "name", "string"),
            (None, "description", "string"),
        ]),
        "Tool": dict(col="tool", cn="工具", x=XS[0], cols=[
            ("PK", "id", "int"), ("UK", "name", "string"), (None, "type", "string"),
            (None, "status", "string"), (None, "config", "json"), (None, "createdBy", "username"),
        ]),
        "ModelProvider": dict(col="model", cn="模型供应商", x=XS[1], y=TOP, cols=[
            ("PK", "id", "int"), (None, "name", "string"), (None, "type", "string"),
            (None, "status", "string"), (None, "endpoint", "string"),
        ]),
        "LLMModel": dict(col="model", cn="大语言模型", x=XS[1], cols=[
            ("PK", "id", "int"), ("UK", "modelId", "string"), ("FK", "providerId", "int"),
            (None, "capabilities", "string"), (None, "inputPrice", "decimal"),
            (None, "outputPrice", "decimal"), (None, "isDefault", "bool"),
        ]),
        "Agent": dict(col="agent", cn="Agent", x=XS[1], cols=[
            ("PK", "id", "int"), (None, "name", "string"), (None, "type", "string"),
            (None, "status", "string"), ("FK", "modelId", "int"), (None, "config", "json"),
            (None, "version", "string"), (None, "createdBy", "username"),
        ]),
        "AgentVersion": dict(col="agent", cn="Agent 版本", x=XS[1], cols=[
            ("PK", "id", "int"), ("FK", "agentId", "int"), (None, "version", "string"),
            (None, "config", "json"), (None, "isCurrent", "bool"),
            (None, "publishedBy", "username"), (None, "publishedAt", "datetime"),
        ]),
        "Prompt": dict(col="prompt", cn="Prompt 模板", x=XS[2], y=TOP, cols=[
            ("PK", "id", "int"), (None, "name", "string"), (None, "category", "string"),
            (None, "tags", "json"), (None, "content", "text"), (None, "variables", "json"),
            (None, "version", "string"), (None, "createdBy", "username"),
        ]),
        "PromptVersion": dict(col="prompt", cn="Prompt 版本", x=XS[2], cols=[
            ("PK", "id", "int"), ("FK", "promptId", "int"), (None, "version", "string"),
            (None, "content", "text"), (None, "isCurrent", "bool"), (None, "publishedAt", "datetime"),
        ]),
        "KnowledgeBase": dict(col="knowledge", cn="知识库", x=XS[3], y=TOP, cols=[
            ("PK", "id", "int"), (None, "name", "string"), (None, "status", "string"),
            (None, "documentCount", "int"), (None, "segmentCount", "int"),
            (None, "chunkMethod", "string"), (None, "retrievalStrategy", "string"),
            (None, "topK", "int"), (None, "createdBy", "username"),
        ]),
        "Document": dict(col="knowledge", cn="文档", x=XS[3], cols=[
            ("PK", "id", "int"), ("FK", "knowledgeBaseId", "int"), (None, "fileName", "string"),
            (None, "fileType", "string"), (None, "minioPath", "string"), (None, "status", "string"),
            (None, "segmentCount", "int"), (None, "uploadedBy", "userId 字符串"),
        ]),
        "Segment": dict(col="knowledge", cn="文档分段", x=XS[3], cols=[
            ("PK", "id", "int"), ("FK", "knowledgeBaseId", "int"), ("FK", "documentId", "int"),
            (None, "position", "int"), (None, "content", "text"), (None, "wordCount", "int"),
            (None, "tokenCount", "int"), (None, "hitCount", "int"),
        ]),
    }

    col_order = [
        ["User", "Role", "Permission", "Tool"],
        ["ModelProvider", "LLMModel", "Agent", "AgentVersion"],
        ["Prompt", "PromptVersion"],
        ["KnowledgeBase", "Document", "Segment"],
    ]
    for order in col_order:
        y = TOP
        for name in order:
            e = entities[name]
            e["y"] = y
            e["h"] = HEADER + ROW * len(e["cols"])
            y = e["y"] + e["h"] + GAP

    max_bottom = max(e["y"] + e["h"] for e in entities.values())
    notes_y = max(entities["Tool"]["y"] + entities["Tool"]["h"] + 40, 1010)
    max_bottom = max(max_bottom, notes_y + 196)
    W = XS[3] + W_BOX + 96
    legend_y = max_bottom + 30
    H = legend_y + 78 + 26

    body = []
    body.append(svg_text(70, 46, "辰光 Agent 平台 · 概念数据模型 ER 图", 27, "#0F172A", weight="700"))
    body.append(svg_text(70, 76,
                         "概念层：13 个业务实体 · 9 条物理关联（实线） + 逻辑引用（虚线，不建数据库外键）· 属性仅列名称与简化逻辑类型，不含物理长度/默认值/索引",
                         13.5, "#64748B"))
    body.append(svg_text(W - 70, 46, "docs/design/db/", 12.5, "#94A3B8", "end", "500", FONT_MONO))
    body.append(svg_text(W - 70, 68, "Conceptual Model · ER Diagram", 12, "#94A3B8", "end", "500", FONT_MONO))

    def L(name):
        e = entities[name]
        return e["x"]

    def R(name):
        e = entities[name]
        return e["x"] + W_BOX

    def T(name):
        return entities[name]["y"]

    def B(name):
        e = entities[name]
        return e["y"] + e["h"]

    def C(name):
        return entities[name]["x"] + W_BOX / 2

    C_REL = "#475569"
    C_LOG = "#DB2777"
    C_LABEL = "#475569"

    # 物理关系（实线）
    # User M:N Role
    pts = [(C("User"), B("User")), (C("Role"), T("Role"))]
    body.append(draw_edge(pts, C_REL, "many", "many"))
    body.append(pill(C("User"), (B("User") + T("Role")) / 2, "M : N · user_roles", C_LABEL, 11.5))
    # Role M:N Permission
    pts = [(C("Role"), B("Role")), (C("Permission"), T("Permission"))]
    body.append(draw_edge(pts, C_REL, "many", "many"))
    body.append(pill(C("Role"), (B("Role") + T("Permission")) / 2, "M : N · role_permissions", C_LABEL, 11.5))
    # ModelProvider 1:N LLMModel
    pts = [(C("ModelProvider"), B("ModelProvider")), (C("LLMModel"), T("LLMModel"))]
    body.append(draw_edge(pts, C_REL, "one", "many"))
    body.append(pill(C("ModelProvider"), (B("ModelProvider") + T("LLMModel")) / 2,
                     "1 : N · 提供（CASCADE）", C_LABEL, 11.5))
    # LLMModel 1:N Agent (SET NULL)
    pts = [(C("LLMModel"), B("LLMModel")), (C("Agent"), T("Agent"))]
    body.append(draw_edge(pts, C_REL, "one", "many"))
    body.append(pill(C("LLMModel"), (B("LLMModel") + T("Agent")) / 2,
                     "1 : N · 选用（Agent.model_id 可空，SET NULL）", C_LABEL, 11.5))
    # Agent 1:N AgentVersion
    pts = [(C("Agent"), B("Agent")), (C("AgentVersion"), T("AgentVersion"))]
    body.append(draw_edge(pts, C_REL, "one", "many"))
    body.append(pill(C("Agent"), (B("Agent") + T("AgentVersion")) / 2,
                     "1 : N · 版本快照（CASCADE）", C_LABEL, 11.5))
    # Prompt 1:N PromptVersion
    pts = [(C("Prompt"), B("Prompt")), (C("PromptVersion"), T("PromptVersion"))]
    body.append(draw_edge(pts, C_REL, "one", "many"))
    body.append(pill(C("Prompt"), (B("Prompt") + T("PromptVersion")) / 2,
                     "1 : N · 版本快照（CASCADE）", C_LABEL, 11.5))
    # KnowledgeBase 1:N Document
    pts = [(C("KnowledgeBase"), B("KnowledgeBase")), (C("Document"), T("Document"))]
    body.append(draw_edge(pts, C_REL, "one", "many"))
    body.append(pill(C("KnowledgeBase"), (B("KnowledgeBase") + T("Document")) / 2,
                     "1 : N · 包含（CASCADE）", C_LABEL, 11.5))
    # Document 1:N Segment
    pts = [(C("Document"), B("Document")), (C("Segment"), T("Segment"))]
    body.append(draw_edge(pts, C_REL, "one", "many"))
    body.append(pill(C("Document"), (B("Document") + T("Segment")) / 2,
                     "1 : N · 切分（CASCADE）", C_LABEL, 11.5))
    # KnowledgeBase 1:N Segment（冗余归属，右侧通道，避开 Agent→KnowledgeBase 虚线）
    channel_x = XS[3] + W_BOX + 36
    kb_y = T("KnowledgeBase") + 210
    seg_y = T("Segment") + 120
    pts = [(R("KnowledgeBase"), kb_y), (channel_x, kb_y), (channel_x, seg_y), (R("Segment"), seg_y)]
    body.append(draw_edge(pts, C_REL, "one", "many"))
    body.append(pill(channel_x, (kb_y + seg_y) / 2, "1 : N · 冗余归属（CASCADE）", C_LABEL, 11, rotate=-90))

    # 逻辑引用（虚线，Agent.config）
    # Agent → Prompt
    ax, ay = R("Agent"), T("Agent") + 46
    px, py = L("Prompt"), T("Prompt") + 60
    pts = [(ax, ay), (985, ay), (985, py), (px, py)]
    body.append(draw_edge(pts, C_LOG, None, None, dashed=True, width=2.0, opacity=0.9))
    body.append(pill(985, py, "promptTemplateId", C_LOG, 10.5))
    # Agent → KnowledgeBase（底部走廊）
    corridor_y = max(B("Document"), B("Segment"), B("PromptVersion")) + 110
    ax2, ay2 = R("Agent"), T("Agent") + 120
    kbx, kby = L("KnowledgeBase"), T("KnowledgeBase") + 110
    chan2 = XS[3] - 40
    pts = [(ax2, ay2), (990, ay2), (990, corridor_y), (chan2, corridor_y), (chan2, kby), (kbx, kby)]
    body.append(draw_edge(pts, C_LOG, None, None, dashed=True, width=2.0, opacity=0.85))
    body.append(pill(1240, corridor_y, "knowledgeBaseIds（逻辑引用，不建外键）", C_LOG, 10.5))
    # Agent → Tool
    tx, ty = R("Tool"), T("Tool") + 70
    pts = [(L("Agent"), T("Agent") + 150), ((L("Agent") + R("Tool")) / 2, T("Agent") + 150),
           ((L("Agent") + R("Tool")) / 2, ty), (tx, ty)]
    body.append(draw_edge(pts, C_LOG, None, None, dashed=True, width=2.0, opacity=0.9))
    body.append(pill((L("Agent") + R("Tool")) / 2, (T("Agent") + 150 + ty) / 2, "toolIds", C_LOG, 10.5))

    # 实体
    for name, e in entities.items():
        pal = PALETTE[e["col"]]
        svg, _ = draw_box(e["x"], e["y"], W_BOX, HEADER, ROW, name, e["cn"], e["cols"], pal, font_row=12)
        body.append(svg)

    # 逻辑引用说明卡片
    nx, ny, nw, nh = XS[0], notes_y, W_BOX, 218
    body.append(f'<rect x="{nx}" y="{ny}" width="{nw}" height="{nh}" rx="12" fill="#FFFFFF" '
                f'stroke="#FBCFE8" stroke-width="1.4"/>')
    body.append(svg_text(nx + 16, ny + 28, "逻辑引用（不建数据库外键）", 13.5, "#BE185D", weight="700"))
    note_lines = [
        "• created_by → users.username",
        "  （Prompt / KnowledgeBase / Tool / Agent）",
        "• uploaded_by → users.id 字符串（Document）",
        "• Agent.config.prompt.promptTemplateId → Prompt",
        "• Agent.config.rag.knowledgeBaseIds → KnowledgeBase",
        "• Agent.config.tools.toolIds → Tool",
        "• published_by → users.username（版本表）",
        "• 用户删除后历史记录保留原字符串值",
    ]
    for i, line in enumerate(note_lines):
        body.append(svg_text(nx + 16, ny + 54 + i * 20, line, 11.5, "#475569"))

    # 图例
    ly = legend_y
    body.append(f'<rect x="70" y="{ly}" width="{W - 140}" height="78" rx="14" fill="#FFFFFF" '
                f'stroke="#E2E8F0" stroke-width="1.2"/>')
    bx = 94
    yy = ly + 30
    body.append(f'<line x1="{bx}" y1="{yy}" x2="{bx + 44}" y2="{yy}" stroke="{C_REL}" stroke-width="2.2"/>')
    body.append(svg_text(bx + 52, yy + 3, "物理关联（数据库外键）：竖线 = 1（必选），鸦爪 = N（多）",
                         12, "#334155", weight="500"))
    bx += 52 + text_width("物理关联（数据库外键）：竖线 = 1（必选），鸦爪 = N（多）", 12) + 30
    body.append(f'<line x1="{bx}" y1="{yy}" x2="{bx + 44}" y2="{yy}" stroke="{C_LOG}" '
                f'stroke-width="2.0" stroke-dasharray="8 6"/>')
    body.append(svg_text(bx + 52, yy + 3, "逻辑引用（字段值 / JSON 内 ID 引用，无外键约束）",
                         12, "#334155", weight="500"))
    bx = 94
    yy2 = ly + 56
    for key, pal in PALETTE.items():
        body.append(f'<rect x="{bx}" y="{yy2 - 11}" width="14" height="14" rx="4" fill="{pal["main"]}"/>')
        body.append(svg_text(bx + 20, yy2 + 1, pal["name"], 12, "#334155", weight="500"))
        bx += 20 + text_width(pal["name"], 12) + 26
    body.append(svg_text(W - 94, yy2 + 1, "概念模型面向业务评审；物理字段、类型、索引与级联见 physical-er.png 与设计报告",
                         11.5, "#64748B", "end"))

    write_outputs("conceptual-er", "辰光 Agent 平台 概念数据模型 ER 图", "".join(body), W, H)


if __name__ == "__main__":
    build_physical()
    build_conceptual()
