"""
Art of the opening "The hill blinks" (src/game/openingHill.ts, docs/TRAILER_POLISH.md
decision 21), cut from paintings that exist already.

  python3 tools/art/hill.py <art/source>

Writes public/assets/intro/hill.json (a Phaser multiatlas) and hill-0.webp: the perched
butterfly (motion/butterfly/perched.png) in three pieces on one canvas. The body with its
legs, the front wing and the hind wing turn about one hinge, the line along the body's back,
so the same insect sits, opens its wings and flies. What a wing hides in the painting is
continued under it from its own edge (`_grow`), so nothing opens between them.
"""
from __future__ import annotations

import json
import os
import sys

import numpy as np
from PIL import Image, ImageDraw, ImageFilter

from v3 import _save_webp

PAD = 4
# px on the 1680 px painting. The hind wing's upper edge, from the root outward; the body's outline
# against the wings, from the back of the head down to the tip of the tail.
HIND_TOP = [(750, 963), (775, 943), (800, 925), (850, 896), (900, 872), (950, 854), (980, 845), (1000, 841.5), (1030, 839), (1060, 838.5), (1080, 840.5), (1088, 843), (1260, 843)]
BODY_EDGE = [(700, 880), (712, 899), (719, 915), (721, 935), (734, 943), (745, 951), (752, 962), (758, 976), (761, 990), (764, 997), (790, 1009), (815, 1031), (850, 1066), (880, 1097), (905, 1123), (926, 1146)]
BOX = (480, 360, 1200, 1210)
# The hinge: the wings' root and the direction of the body's back.
ROOT = (754, 966)
BACK = (915, 1132)
# Where the feet stand.
FEET = (725, 1147)


def _poly(size: tuple[int, int], pts: list[tuple[float, float]]) -> np.ndarray:
    k = 4
    im = Image.new("L", (size[0] * k, size[1] * k))
    ImageDraw.Draw(im).polygon([(x * k, y * k) for x, y in pts], fill=255)
    return np.asarray(im.resize(size, Image.LANCZOS), np.float32) / 255


def _grow(rgb: np.ndarray, known: np.ndarray, want: np.ndarray, steps: int) -> tuple[np.ndarray, np.ndarray]:
    """Continues the colours of `known` into `want`, ring by ring."""
    rgb, known = rgb.copy(), known.copy()
    for _ in range(steps):
        total, n = np.zeros_like(rgb), np.zeros(known.shape, np.float32)
        for dy, dx in ((0, 1), (0, -1), (1, 0), (-1, 0), (1, 1), (1, -1), (-1, 1), (-1, -1)):
            k = np.roll(known, (dy, dx), (0, 1))
            total += np.roll(rgb, (dy, dx), (0, 1)) * k[..., None]
            n += k
        ring = want & ~known & (n > 0)
        rgb[ring] = total[ring] / n[ring][:, None]
        known |= ring
    return rgb, known


def butterfly(source: str) -> dict[str, Image.Image]:
    im = Image.open(os.path.join(source, "motion/butterfly/perched.png")).convert("RGBA")
    px = np.asarray(im, np.float32)
    rgb, alpha = px[..., :3], px[..., 3] / 255
    alpha = np.where(alpha < 0.03, 0, alpha)
    w, h = im.size
    body = _poly((w, h), [(0, 0), (700, 0), *BODY_EDGE, (926, h), (0, h)])
    below = _poly((w, h), [*HIND_TOP, (w, 843), (w, h), (750, h)])
    xs = np.indices((h, w))[1]
    out: dict[str, Image.Image] = {}

    def piece(name: str, own: np.ndarray, under: np.ndarray | None = None, steps: int = 0) -> None:
        a = alpha * own
        colour = rgb
        if under is not None:
            # From a little inside, so no colour of the neighbour's edge comes along.
            inside = np.asarray(Image.fromarray((a * 255).astype(np.uint8)).filter(ImageFilter.MinFilter(7))) > 250
            colour, known = _grow(rgb, inside, (under | (a > 0)) & (alpha > 0.98), steps)
            colour = np.where((a > 0.98)[..., None], rgb, colour)
            a = np.maximum(a, known.astype(np.float32) * under)
        out[name] = Image.fromarray(np.dstack([colour, a * 255]).round().clip(0, 255).astype(np.uint8)).crop(BOX)

    piece("hind", (1 - body) * below)
    # Under the hind wing the front one goes on.
    piece("fore", (1 - body) * (1 - below), (below > 0.02) & (body < 0.5) & (xs < 1076), 26)
    piece("body", body)
    return out


def pack(pieces: dict[str, Image.Image], width: int) -> tuple[Image.Image, list[dict]]:
    """Rows, tallest first; every piece keeps its place on its own canvas."""
    x = y = PAD
    row = 0
    frames = []
    placed = []
    for name, im in sorted(pieces.items(), key=lambda p: -p[1].getbbox()[3] + p[1].getbbox()[1]):
        l, t, r, b = im.getbbox()
        if x + r - l + PAD > width:
            x, y, row = PAD, y + row + PAD, 0
        placed.append((im.crop((l, t, r, b)), (x, y)))
        frames.append({"filename": name, "rotated": False, "trimmed": True, "frame": {"x": x, "y": y, "w": r - l, "h": b - t}, "spriteSourceSize": {"x": l, "y": t, "w": r - l, "h": b - t}, "sourceSize": {"w": im.width, "h": im.height}})
        x += r - l + PAD
        row = max(row, b - t)
    sheet = Image.new("RGBA", (max(f["frame"]["x"] + f["frame"]["w"] for f in frames) + PAD, y + row + PAD))
    for im, at in placed:
        sheet.paste(im, at)
    return sheet, frames


def main() -> None:
    source = sys.argv[1]
    out = os.path.join(os.path.dirname(__file__), "../../public/assets/intro")
    pieces = {f"fly/{n}": im for n, im in butterfly(source).items()}
    sheet, frames = pack(pieces, 1000)
    x0, y0 = BOX[:2]
    turn = float(np.degrees(np.arctan2(BACK[1] - ROOT[1], BACK[0] - ROOT[0])))
    rig = {"canvas": [BOX[2] - x0, BOX[3] - y0], "root": [ROOT[0] - x0, ROOT[1] - y0], "back": round(turn, 2), "feet": [FEET[0] - x0, FEET[1] - y0]}
    _save_webp(sheet, os.path.join(out, "hill-0.webp"), 88)
    with open(os.path.join(out, "hill.json"), "w") as f:
        json.dump({"textures": [{"image": "hill-0.webp", "format": "RGBA8888", "size": {"w": sheet.width, "h": sheet.height}, "scale": 1, "frames": frames, "fly": rig}], "meta": {"app": "tools/art/hill.py", "version": "1"}}, f, separators=(",", ":"))
    print(sheet.size, os.path.getsize(os.path.join(out, "hill-0.webp")), rig)


if __name__ == "__main__":
    main()
