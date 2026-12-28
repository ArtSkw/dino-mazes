"""
The leaf curtain "giant leaves" (docs/TRAILER_POLISH.md decision 25), from art/source/curtain.

  python3 tools/art/curtain.py

Nine painted pieces, none twice: two dark banks of leaves that alone close the screen (pool on the left,
bank on the right, cut straight at their outer, top and bottom edges) and seven single leaves in front of
them. Where each stands is the game's business (src/platform/leafCurtain.ts); this script

- brings a piece to the size it is shown at on a tablet (small ones are drawn up here, crisper than the
  browser would), the two banks a little lighter than painted: the middle of a phone was too dark;
- paints the soft shadow a leaf throws on what is behind it into the leaf's own picture, so that nothing
  has to be blurred while it moves;
- measures where a piece hides everything behind it, row by row, for the tests
  (tests/domain/fixtures/curtain-outlines.json).

Sources (local, art/source/curtain/, prompts in art/prompts/jobs-curtain.json): the pieces as cut and
graded from the painted sheets in raw/. A piece whose source is not here keeps the WebP that ships.
"""
from __future__ import annotations

import json
import math
import os

import numpy as np
from PIL import Image, ImageFilter

ROOT = os.path.normpath(os.path.join(os.path.dirname(os.path.abspath(__file__)), "..", ".."))
OUTLINES = os.path.join(ROOT, "tests", "domain", "fixtures", "curtain-outlines.json")

# Width on a 1180 x 820 screen and the angle it lies at there (shut), the size to store it at, its light.
PIECES: dict[str, dict] = {
    "pool": {"light": (1.3, 1.22, 1.16)},
    "bank": {"light": (1.3, 1.22, 1.16)},
    "oak": {"shown": 440, "turn": -20, "light": (0.82, 0.88, 0.94)},
    "olive": {"shown": 697, "turn": -6},
    "taro": {"shown": 842, "turn": 9, "scale": 1.25},
    "copper": {"shown": 262, "turn": -12, "scale": 0.75, "light": (0.96, 0.93, 0.93)},
    "lotus": {"shown": 741, "turn": 8, "scale": 0.8},
    "fan": {"shown": 843, "turn": -4, "scale": 1.25},
    "banana": {"shown": 1038, "turn": -6},
}
QUALITY = 86
SHADOW = {"rgb": (3, 38, 30), "alpha": 0.48, "blur": 14}
ROWS = 48


def _read(path: str, piece: dict) -> Image.Image:
    im = Image.open(path).convert("RGBA")
    k = piece.get("scale", 1)
    if k != 1:
        im = im.convert("RGBa").resize((round(im.width * k), round(im.height * k)), Image.LANCZOS).convert("RGBA")
    if k > 1:
        a = im.getchannel("A")
        im = im.convert("RGB").filter(ImageFilter.UnsharpMask(1.4, 70, 2))
        im.putalpha(a)
    px = np.array(im, np.float32)
    px[..., :3] *= piece.get("light", (1, 1, 1))
    im = Image.fromarray(px.clip(0, 255).astype(np.uint8))
    if "shown" not in piece:
        # The banks are drawn up to twice their size and more: an edge a little softer than cut does not turn into steps.
        im.putalpha(im.getchannel("A").filter(ImageFilter.GaussianBlur(1.3)).point(lambda v: max(0, min(255, (v - 110) * 2))))
    return im


def _shaded(im: Image.Image, piece: dict) -> tuple[Image.Image, tuple[int, int]]:
    """The leaf on its own shadow (light from the upper left of the screen), and where in the picture the leaf begins."""
    k = im.width / piece["shown"]
    blur = SHADOW["blur"] * k
    pad = round(blur * 3)
    t = math.radians(-piece["turn"])
    dx, dy = blur / 2, blur
    shift = (round(dx * math.cos(t) - dy * math.sin(t)), round(dx * math.sin(t) + dy * math.cos(t)))
    size = (im.width + 2 * pad, im.height + 2 * pad)
    fall = Image.new("L", size)
    fall.paste(im.getchannel("A"), (pad + shift[0], pad + shift[1]))
    fall = fall.filter(ImageFilter.GaussianBlur(blur)).point(lambda v: v * SHADOW["alpha"])
    out = Image.new("RGBA", size, SHADOW["rgb"] + (0,))
    out.putalpha(fall)
    out.alpha_composite(im, (pad, pad))
    x0, y0, x1, y1 = out.getchannel("A").point(lambda v: 255 if v > 5 else 0).getbbox()
    return out.crop((x0, y0, x1, y1)), (pad - x0, pad - y0)


def _outline(im: Image.Image) -> list[list[float]]:
    """Per row the longest stretch with nothing to be seen through it, as shares of the width."""
    solid = np.array(im.getchannel("A").filter(ImageFilter.MinFilter(3))) > 250
    rows = []
    for part in np.array_split(solid, ROWS):
        line = np.concatenate([[False], part.all(0), [False]]).astype(np.int8)
        starts, ends = np.nonzero(np.diff(line) == 1)[0], np.nonzero(np.diff(line) == -1)[0]
        i = int(np.argmax(ends - starts)) if len(starts) else -1
        rows.append([round(float(starts[i]) / im.width, 4), round(float(ends[i]) / im.width, 4)] if i >= 0 else [0, 0])
    return rows


def process_curtain(src_root: str, public_root: str, report: dict, kept: dict | None = None) -> dict:
    """`kept`: the last manifest's part, for the pieces whose source is not here."""
    out_dir = os.path.join(public_root, "assets", "curtain")
    os.makedirs(out_dir, exist_ok=True)
    m: dict = {}
    outlines = json.load(open(OUTLINES)) if os.path.exists(OUTLINES) else {}
    for name, piece in PIECES.items():
        source = os.path.join(src_root, "curtain", f"{name}.png")
        if not os.path.exists(source):
            m[name] = (kept or {})[name]
            continue
        im = _read(source, piece)
        outlines[name] = _outline(im)
        w, h, at = im.width, im.height, (0, 0)
        if "shown" in piece:
            im, at = _shaded(im, piece)
        path = os.path.join(out_dir, f"{name}.webp")
        im.save(path, "WEBP", quality=QUALITY, alpha_quality=80, method=6, exact=False)
        m[name] = {"image": f"assets/curtain/{name}.webp", "width": im.width, "height": im.height, "bytes": os.path.getsize(path), "leaf": [*at, w, h]}
    os.makedirs(os.path.dirname(OUTLINES), exist_ok=True)
    with open(OUTLINES, "w") as fh:
        fh.write("{\n" + ",\n".join(f' "{k}": {json.dumps(v)}' for k, v in outlines.items()) + "\n}\n")
    report["curtain"] = {"bytes": sum(p["bytes"] for p in m.values()), "pixels": sum(p["width"] * p["height"] for p in m.values())}
    return m


if __name__ == "__main__":
    paths = (os.path.join(ROOT, "public", "assets", "manifest.json"), os.path.join(ROOT, "src", "data", "assetManifest.json"))
    old = json.load(open(paths[0]))
    note: dict = {}
    made = process_curtain(os.path.join(ROOT, "art", "source"), os.path.join(ROOT, "public"), note, old.get("curtain"))
    size = lambda c: sum(p["bytes"] for p in (c or {}).values())
    for path in paths:
        manifest = json.load(open(path))
        manifest["totalBytes"] += size(made) - size(manifest.get("curtain"))
        manifest["curtain"] = made
        with open(path, "w") as f:
            json.dump(manifest, f, indent=1)
    for k, v in made.items():
        print(f"{k:7} {v['width']}x{v['height']} {v['width'] * v['height'] / 1e6:.3f} MP {v['bytes'] / 1000:.1f} KB leaf {v['leaf']}")
    print(note)
