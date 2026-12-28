"""
The opening's own pictures (art/CLAUDE_HANDOFF_ENTRY.md, Codex 16 Oct 2026): the opaque
backing (a glowing clearing seen between the leaves of the curtain) and the six single
leaves of the start-button burst. The curtain itself is curtain.py's since 28 December 2026.
"""
from __future__ import annotations

import json
import os
import shutil

import numpy as np
from PIL import Image

LEAF_MAX = 192


def _save(im: Image.Image, path: str, quality: int, alpha: bool = True) -> int:
    if alpha:
        arr = np.array(im.convert("RGBA"))
        arr[arr[:, :, 3] < 10] = 0
        im = Image.fromarray(arr)
        im.save(path, "WEBP", quality=quality, alpha_quality=80, method=6, exact=False)
    else:
        im.convert("RGB").save(path, "WEBP", quality=quality, method=6)
    return os.path.getsize(path)


def process_entry(src_root: str, public_root: str, registration_path: str, report: dict) -> dict:
    out_dir = os.path.join(public_root, "assets", "entry")
    if os.path.isdir(out_dir):
        shutil.rmtree(out_dir)
    os.makedirs(out_dir)
    reg = json.load(open(registration_path))
    rel = lambda p: os.path.relpath(p, public_root).replace(os.sep, "/")
    src = lambda name: Image.open(os.path.join(src_root, "entry", f"{name}.png"))
    m: dict = {"bytes": 0}

    backing = src("backing")
    path = os.path.join(out_dir, "backing.webp")
    # Soft gradients: lower qualities show blocks on the light shafts.
    size = _save(backing, path, 88, alpha=False)
    m["bytes"] += size
    m["backing"] = {"image": rel(path), "width": backing.width, "height": backing.height, "bytes": size}

    sheet = src("leaves").convert("RGBA")
    leaves = []
    cells = [c["rect"] for c in reg["assets"]["leaves"].get("cells", [])] or _cells(sheet)
    for i, rect in enumerate(cells):
        cell = sheet.crop(tuple(rect))
        a = np.array(cell)[:, :, 3]
        ys, xs = np.nonzero(a >= 10)
        cell = cell.crop((int(xs.min()), int(ys.min()), int(xs.max()) + 1, int(ys.max()) + 1))
        k = LEAF_MAX / max(cell.size)
        if k < 1:
            cell = cell.convert("RGBa").resize((round(cell.width * k), round(cell.height * k)), Image.LANCZOS).convert("RGBA")
        path = os.path.join(out_dir, f"leaf-{i}.webp")
        size = _save(cell, path, 85)
        m["bytes"] += size
        leaves.append({"image": rel(path), "width": cell.width, "height": cell.height})
    m["leaves"] = leaves
    report["entry"] = {"bytes": m["bytes"]}
    return m


def _cells(sheet: Image.Image) -> list[list[int]]:
    """3 x 2 grid of 512 cells (Codex's registered layout)."""
    w, h = sheet.width // 3, sheet.height // 2
    return [[c * w, r * h, (c + 1) * w, (r + 1) * h] for r in range(2) for c in range(3)]
