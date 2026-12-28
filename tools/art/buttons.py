"""
The painted faces of the game's buttons (leaf, wood, round disc), from art/source/ui/buttons.

  python3 tools/art/buttons.py

A button shows the left half of its picture from the left and the right half from the right, both at
one scale (the button's height), and the two melt into each other over a short stretch in the middle
(src/styles.css, .face). Nothing is ever stretched, at any width. For that to leave no joint, this
script gives the painting two things it does not have by itself:

- one outline: away from the two ends the top and the bottom edge run level, at the same height on both
  sides, so the edges meet wherever the halves do;
- length: the quiet field between the leaf's ends is grown out of its own brush strokes, so that even
  half of the longest button ("Dotknij, żeby zacząć" on a tablet) never reaches the other end's veins.
"""
from __future__ import annotations

import json
import os

import numpy as np
from PIL import Image

ROOT = os.path.normpath(os.path.join(os.path.dirname(os.path.abspath(__file__)), "..", ".."))
SRC = os.path.join(ROOT, "art", "source", "ui", "buttons")
# Twice the height of the tallest button on a tablet (96 px).
H = 192
# Leaf: from here on (px from either end) the outline is level, and this is its height.
SHOULDER = (132, 266)
LEVEL = (13.0, 186.5)
# Leaf: half of the longest button, in button heights, and the part of the painting with no veins in it.
HALF = 3.75
QUIET = (318, 590)


def smooth(t: np.ndarray | float) -> np.ndarray:
    t = np.clip(t, 0, 1)
    return t * t * t * (t * (t * 6 - 15) + 10)


def cut(sheet: str, box: tuple[int, int, int, int], size: tuple[int, int] | None = None) -> np.ndarray:
    """One piece of a sheet at runtime size, premultiplied floats, with its faint outer haze gone."""
    x0, y0, x1, y1 = box
    im = Image.open(os.path.join(SRC, sheet)).convert("RGBA").crop((x0 - 2, y0 - 2, x1 + 2, y1 + 2))
    a = np.asarray(im).astype(np.float32) / 255
    a[..., 3] = np.clip((a[..., 3] - 5 / 255) / (234 / 255), 0, 1)
    a[..., :3] *= a[..., 3:]
    w, h = size or (round(im.width * H / im.height), H)
    planes = [np.asarray(Image.fromarray(a[..., c]).resize((w, h), Image.LANCZOS)) for c in range(4)]
    return np.clip(np.stack(planes, -1), 0, 1)


def level(a: np.ndarray) -> np.ndarray:
    """Every column moved (a few px at most) so that the outline runs level between the two ends."""
    h, w = a.shape[:2]
    # Where the edge runs, to a fraction of a pixel: how much of each half of the column is empty.
    top = (1 - a[: h // 2, :, 3]).sum(0)
    bottom = h - (1 - a[h // 2 :, :, 3]).sum(0)
    out = np.empty_like(a)
    ys = np.arange(h, dtype=np.float32)
    for x in range(w):
        k = smooth((min(x, w - 1 - x) - SHOULDER[0]) / (SHOULDER[1] - SHOULDER[0]))
        t, b = top[x] + (LEVEL[0] - top[x]) * k, bottom[x] + (LEVEL[1] - bottom[x]) * k
        at = top[x] + (ys - t) * (bottom[x] - top[x]) / (b - t)
        lo = np.clip(np.floor(at).astype(int), 0, h - 1)
        hi = np.minimum(lo + 1, h - 1)
        f = np.clip(at - lo, 0, 1)[:, None]
        out[:, x] = a[lo, x] * (1 - f) + a[hi, x] * f
        out[(at < -0.5) | (at > h - 0.5), x] = 0
    return out


def blur_x(a: np.ndarray, sigma: float) -> np.ndarray:
    r = int(sigma * 3)
    k = np.exp(-0.5 * (np.arange(-r, r + 1) / sigma) ** 2)
    k /= k.sum()
    padded = np.pad(a, ((0, 0), (r, r), (0, 0)), mode="reflect")
    return np.apply_along_axis(lambda v: np.convolve(v, k, "valid"), 1, padded)


def longer(a: np.ndarray, width: int) -> np.ndarray:
    """The quiet field grown to `width`: its strokes laid on again and again, each over the last one's soft end."""
    h, w = a.shape[:2]
    q0, q1 = QUIET
    field = a[:, q0:q1]
    # The strokes alone, over one even tone per row: a repeated light or dark patch would show.
    strokes = field - blur_x(field, 26) + field.mean(1, keepdims=True)
    soft, n = 96, q1 - q0
    out = np.zeros((h, width, 4), np.float32)
    out[:, :q1] = a[:, :q1]
    x, flip = q1 - soft, False
    while x < width - (w - q0):
        piece = strokes[:, 40:] if flip else strokes
        m = min(piece.shape[1], width - x)
        k = smooth(np.arange(m) / soft)[None, :, None]
        out[:, x : x + m] = out[:, x : x + m] * (1 - k) + piece[:, :m] * k
        x, flip = x + piece.shape[1] - soft, not flip
    right = a[:, q0:]
    k = smooth(np.arange(w - q0) / (soft * 1.6))[None, :, None]
    out[:, width - (w - q0) :] = out[:, width - (w - q0) :] * (1 - k) + right * k
    return np.clip(out, 0, 1)


def lit(a: np.ndarray, centre: tuple[int, int, int], strength: float, inner: float, outer: float) -> np.ndarray:
    """The disc's middle brought towards cream: the painted chest and the butterfly are wood and gold themselves."""
    h, w = a.shape[:2]
    y, x = np.mgrid[0:h, 0:w]
    r = np.hypot((x + 0.5) / w - 0.5, (y + 0.5) / h - 0.49)
    k = (strength * (1 - smooth((r - inner) / (outer - inner))))[..., None]
    out = a.copy()
    out[..., :3] = a[..., :3] * (1 - k) + np.array(centre, np.float32) / 255 * a[..., 3:] * k
    return out


def save(a: np.ndarray, name: str, quality: int) -> dict:
    alpha = a[..., 3:]
    rgb = np.where(alpha > 0, a[..., :3] / np.maximum(alpha, 1e-4), 0)
    im = Image.fromarray((np.clip(np.concatenate([rgb, alpha], -1), 0, 1) * 255 + 0.5).astype(np.uint8))
    rel = f"assets/ui/{name}.webp"
    path = os.path.join(ROOT, "public", rel)
    im.save(path, "WEBP", quality=quality, method=6, exact=False)
    return {"image": rel, "width": im.width, "height": im.height, "bytes": os.path.getsize(path)}


def process_buttons() -> dict:
    leaf = longer(level(cut("faces.png", (10, 14, 1526, 333))), round(HALF * 2 * H))
    return {
        "button-leaf": save(leaf, "button-leaf", 84),
        "button-wood": save(cut("bases.png", (335, 28, 1521, 322)), "button-wood", 84),
        "button-disc": save(lit(cut("bases.png", (10, 12, 326, 336), (148, 148)), (255, 246, 224), 0.72, 0.27, 0.45), "button-disc", 88),
    }


if __name__ == "__main__":
    made = process_buttons()
    for path in (os.path.join(ROOT, "src", "data", "assetManifest.json"), os.path.join(ROOT, "public", "assets", "manifest.json")):
        with open(path, encoding="utf-8") as f:
            manifest = json.load(f)
        manifest["totalBytes"] += sum(v["bytes"] - manifest["ui"].get(k, {}).get("bytes", 0) for k, v in made.items())
        manifest["ui"].update(made)
        with open(path, "w", encoding="utf-8") as f:
            json.dump(manifest, f, indent=1)
    for k, v in made.items():
        print(k, v)
