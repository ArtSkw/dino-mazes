"""
The scenery of a film between two places (src/game/giantRoute.ts), from the painter's PNGs.

  python3 tools/art/passage.py <folder with the PNGs> public/assets/passage/<route>

(The two skies that the ways into and out of the evening share go into public/assets/passage itself.)

Nothing is repainted: each piece is brought to the size it is seen at, a closer piece of ground gets
a soft rim so that it melts into the ground under it, and the paint's own colour runs on unseen past
every edge, so that neither the compression nor the filter draws a pale line round a leaf.
"""
from __future__ import annotations

import os
import sys

import numpy as np
from PIL import Image, ImageFilter

from giant import _outwards

# (The crown is no power of two on purpose: such a picture is repeated by the GPU, and the trees at its
# left edge would show as a line in the sky at its right one.)
# Width in px, quality. A tablet draws the bank about this large; what is far or soft needs less.
PIECES = {
    "bank": (2048, 58),
    "crown": (1020, 58),
    "far": (1536, 76),
    "ground": (2048, 72),
    "shore": (1280, 68),
    "splash": (768, 82),
    "water": (1024, 72),
    "foam": (1024, 70),
    "lotus": (768, 74),
    # The ways after the first: a wider bank at the same scale, hills behind it, and what covers his last step.
    "hills": (1368, 60),
    "day": (1536, 76),
    "evening": (1536, 76),
    "sheet": (512, 60),
    **{f"{of}-{i}": (512, 56) for of in ("grass", "leaf", "puff") for i in (1, 2, 3)},
}
WIDER = {"bank": (2816, 44), "crown": (1216, 46), "shore": (1280, 50), "ground": (2048, 58)}
# A soft shadow on the sand in front of its foot: so many px are added below for it.
SHADE = {"bank": 40}
# What the painter calls it, where that is another name.
CALLED = {"shore": "near"}
# Pieces laid side by side: over this share of its size each runs into its other end.
TILE = {"water": 0.2, "sheet": 0.12}
# Grass has no foot of its own: over this share of its height it melts into what it stands in.
FOOT = {"grass-1": 0.12, "grass-2": 0.12, "grass-3": 0.12}
# The rim of the closer ground, as shares of its size: it fades in over this much.
RIM = {"shore": (0.12, 0.16)}


def shaded(a: np.ndarray, room: int) -> np.ndarray:
    a = np.pad(a, ((0, room), (0, 0), (0, 0)))
    h, w = a.shape[:2]
    # The lowest solid px of every column, and shade from there on, gone where the added room ends.
    # A leaf that hangs over the sand is no foot: its columns end well above their neighbours'.
    foot = h - 1 - np.argmax((a[::-1, :, 3] > 200), axis=0)
    foot[a[..., 3].max(axis=0) <= 200] = 0
    around = np.array([foot[max(0, x - 90) : x + 90].max() for x in range(w)])
    stands = (foot > around - 45) & (foot > h * 0.88) & (np.arange(w) < w * 0.9)
    y = np.arange(h)[:, None]
    dark = np.where(stands & (y > foot - 60) & (y < foot + 22), 150.0, 0.0)
    dark = np.asarray(Image.fromarray(dark.astype(np.uint8)).filter(ImageFilter.GaussianBlur(11))).astype(np.float32)
    dark *= np.clip((h - 1 - y) / 18, 0, 1)
    top = a[..., 3:] / 255
    under = dark[..., None] / 255 * (1 - top)
    alpha = top + under
    rgb = (a[..., :3] * top + np.array([70, 42, 12]) * under) / np.maximum(alpha, 1e-4)
    return np.dstack([rgb, alpha * 255])


def main(folder: str, out: str) -> None:
    os.makedirs(out, exist_ok=True)
    gpu = size = 0
    pieces = {**PIECES, **WIDER} if os.path.exists(os.path.join(folder, "hills.png")) else PIECES
    for name, (width, quality) in pieces.items():
        src = os.path.join(folder, f"{name}.png")
        if not os.path.exists(src) and name in CALLED:
            src = os.path.join(folder, f"{CALLED[name]}.png")
        if not os.path.exists(src):
            print(f"{name}: not there, skipped")
            continue
        im = Image.open(src)
        cut = im.mode == "RGBA" and im.getextrema()[3][0] < 255
        im = im.convert("RGBA")
        if cut and name not in ("bank", "crown", "foam", "hills"):
            im = im.crop(im.getchannel("A").point(lambda v: 255 if v > 8 else 0).getbbox())
        # Premultiplied by Pillow itself: clear px never colour the edge.
        im = im.resize((width, round(width * im.height / im.width)), Image.LANCZOS)
        a = np.asarray(im).astype(np.float32)
        if name in SHADE:
            a = shaded(a, SHADE[name])
        if name in TILE:
            for axis in (0, 1):
                n = a.shape[axis]
                k = round(n * TILE[name])
                u = (np.arange(k) + 0.5) / k
                u = (u * u * (3 - 2 * u)).reshape((-1, 1, 1) if axis == 0 else (1, -1, 1))
                # The first px follow on from the last ones: they come in over what lies beyond the end.
                a = np.moveaxis(a, axis, 0)
                m = np.moveaxis(u, axis, 0)
                head = a[:k] * m + a[n - k :][::-1] * (1 - m)
                a = np.concatenate([head, a[k:]])
                a = np.moveaxis(a, 0, axis)
        if name in FOOT:
            h = a.shape[0]
            up = np.clip((h - np.arange(h) - 0.5) / (h * FOOT[name]), 0, 1)
            a[..., 3] *= (up * up * (3 - 2 * up))[:, None]
        if name in RIM:
            rx, ry = RIM[name]
            h, w = a.shape[:2]
            ramp = lambda n, r: np.clip(np.minimum(np.arange(n) + 0.5, n - np.arange(n) - 0.5) / (n * r), 0, 1)
            soft = lambda u: u * u * (3 - 2 * u)
            down = ramp(h, ry)
            down[: h // 2] = 1  # its top is the horizon, as the ground's
            a[..., 3] *= soft(ramp(w, rx))[None, :] * soft(down)[:, None]
            cut = True
        if cut:
            a[..., :3] = _outwards(a[..., :3], a[..., 3] >= 16, 12)
        path = os.path.join(out, f"{name}.webp")
        Image.fromarray(a.round().clip(0, 255).astype(np.uint8)).convert("RGBA" if cut else "RGB").save(path, quality=quality, alpha_quality=40 if name in WIDER else 70 if name in FOOT else 90, method=6, exact=cut)
        gpu += im.width * im.height * 4
        size += os.path.getsize(path)
        print(f"{name}: {im.width}x{im.height}, {os.path.getsize(path) / 1024:.0f} KB")
    print(f"all: {gpu / 2**20:.1f} MiB on the GPU, {size / 1024:.0f} KB")


if __name__ == "__main__":
    main(sys.argv[1], sys.argv[2])
