"""
Art of the opening "The hill blinks" (src/game/openingHill.ts, docs/TRAILER_POLISH.md
decision 21), cut from paintings that exist already.

  python3 tools/art/hill.py <art/source>

Writes Phaser multiatlases to public/assets/intro. hill-close: Giganto's head for the close-up
(see `head`), with an eye that opens (hill-close-s: half the size, for phones held upright). hill: the perched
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
    # Under the hind wing the front one goes on, to a dark rim of its own.
    xs = np.indices((h, w))[1]
    under = np.indices((h, w))[0] - np.interp(xs, *zip(*HIND_TOP))
    wide = 24 * np.clip((1078 - xs) / 60, 0, 1) * np.clip((xs - 752) / 60, 0, 1)
    piece("fore", (1 - body) * (1 - below), (below > 0.02) & (body < 0.5) & (under < wide), 40)
    im = np.asarray(out["fore"], np.float32).copy()
    u, wd = under[BOX[1]:BOX[3], BOX[0]:BOX[2]], wide[BOX[1]:BOX[3], BOX[0]:BOX[2]]
    rim = (_ramp(u, 5, 9) * (below[BOX[1]:BOX[3], BOX[0]:BOX[2]] > 0.02))[..., None]
    im[..., :3] = im[..., :3] * (1 - rim) + np.array([112, 40, 6], np.float32) * rim
    im[..., 3] *= np.where(u > 0, np.clip((wd - u) / 1.6, 0, 1), 1)
    out["fore"] = Image.fromarray(im.round().clip(0, 255).astype(np.uint8))
    piece("body", body)
    return out


# ---------------------------------------------------------------------------
# The close-up of Giganto's head
#
# character-giganto-v3/master.png is enlarged four to six times by the opening's camera. Five crops
# of it were painted again at 1536 x 1024 (hill/*.png: the same drawing, only finer) and lie here
# over the enlarged master, on its own colours and its own outline, so the head in the opening and
# the friend's own plate are one picture and can change places unseen.

# Painted px per master px.
K = 1536 / 420
# The head on the master (px), and where each painted crop sits.
HEAD = (340, 76, 1212, 772)
TILES = {"cheek": (440, 430), "snout": (780, 450), "brow": (500, 205), "ridge": (780, 250)}
# The plate's canvas starts here on the master (public/assets/characters/giganto/puppet).
PLATE = (80, 67)
# What the camera needs: how sharp (px per master px) and where. Drawn in this order, each over the last.
PARTS = {
    "back": ((340, 76, 560, 520), 1.8, 0),
    "spike": ((540, 76, 664, 250), 1.8, 0),
    "jaw": ((372, 496, 1212, 756), 2.1, 0),
    "brow": ((540, 218, 916, 520), 3.1, 14),
    "ridge": ((884, 392, 1206, 540), 3.6, 14),
}


def _blur(a: np.ndarray, sigma: float) -> np.ndarray:
    """Gaussian blur of a float picture (h, w[, n]); wide ones on a smaller copy."""
    if sigma > 6:
        n = int(sigma // 3)
        h, w = a.shape[:2]
        flat = a if a.ndim == 3 else a[..., None]
        small = np.dstack([np.asarray(Image.fromarray(flat[..., i].astype(np.float32)).resize((w // n, h // n), Image.BOX)) for i in range(flat.shape[2])])
        small = _blur(small, sigma / n)
        out = np.dstack([np.asarray(Image.fromarray(small[..., i].astype(np.float32)).resize((w, h), Image.BICUBIC)) for i in range(flat.shape[2])])
        return out if a.ndim == 3 else out[..., 0]
    r = int(np.ceil(sigma * 3))
    g = np.exp(-0.5 * (np.arange(-r, r + 1) / sigma) ** 2)
    g /= g.sum()
    for axis in (0, 1):
        pad = [(0, 0)] * a.ndim
        pad[axis] = (r, r)
        p = np.pad(a, pad, "edge")
        n = a.shape[axis]
        a = sum(g[i] * np.take(p, range(i, i + n), axis) for i in range(2 * r + 1))
    return a.astype(np.float32)


def _enlarge(a: np.ndarray, size: tuple[int, int]) -> np.ndarray:
    flat = a if a.ndim == 3 else a[..., None]
    out = np.dstack([np.asarray(Image.fromarray(flat[..., i].astype(np.float32)).resize(size, Image.LANCZOS)) for i in range(flat.shape[2])])
    return out if a.ndim == 3 else out[..., 0]


def _ramp(v: np.ndarray, lo: float, hi: float) -> np.ndarray:
    t = np.clip((v - lo) / (hi - lo), 0, 1)
    return t * t * (3 - 2 * t)


def _edges(soft: np.ndarray, lo: float, hi: float) -> np.ndarray:
    """1 along the drawing's own lines, 0 inside its shapes."""
    l = _blur(0.3 * soft[..., 0] + 0.59 * soft[..., 1] + 0.11 * soft[..., 2], 1.5)
    gy, gx = np.gradient(l)
    return np.clip(_blur(_ramp(np.hypot(gx, gy), lo, hi), 2.0) * 1.6, 0, 1)


def _calm(tile: np.ndarray, soft: np.ndarray) -> np.ndarray:
    """The new painting's lines at full strength, its brush strokes inside the shapes only faintly."""
    keep = 0.22 + 0.78 * _edges(soft, 1.2, 4.5)[..., None]
    wide = _blur(tile, 4.5)
    return wide + (tile - wide) * keep


def head(source: str, closed: bool = False) -> tuple[np.ndarray, np.ndarray]:
    """The head at K px per master px: colour and outline."""
    im = np.asarray(Image.open(os.path.join(source, "character-giganto-v3/master.png")).convert("RGBA").crop(HEAD), np.float32)
    h, w = im.shape[:2]
    size = (round(w * K), round(h * K))
    # Colour goes on past the outline, so no edge takes any of the background.
    inside = im[..., 3] > 110
    rgb, _ = _grow(im[..., :3], inside, np.ones_like(inside), 6)
    soft = _enlarge(rgb, size)
    # Where nothing was painted again: the enlarged master, its lines drawn together.
    out = soft + 1.6 * (soft - _blur(soft, 2.6)) * _edges(soft, 1.2, 4.5)[..., None]
    alpha = np.clip((_enlarge(im[..., 3], size) / 255 - 0.5) * 3.2 + 0.5, 0, 1)
    for name, (x, y) in TILES.items():
        file = "brow-closed" if closed and name == "brow" else name
        tile = np.asarray(Image.open(os.path.join(source, f"hill/{file}.png")).convert("RGB"), np.float32)
        th, tw = tile.shape[:2]
        x0, y0 = round((x - HEAD[0]) * K), round((y - HEAD[1]) * K)
        cut = (slice(y0, min(y0 + th, size[1])), slice(x0, min(x0 + tw, size[0])))
        ch, cw = cut[0].stop - y0, cut[1].stop - x0
        tile, base = tile[:ch, :cw], soft[cut]
        solid = np.asarray(Image.fromarray((alpha[cut] * 255).astype(np.uint8)).filter(ImageFilter.MinFilter(5))) > 200
        tile, _ = _grow(tile, solid, np.ones_like(solid), 12)
        if file != "brow-closed":
            # On the master's own light: only what is wider than any brush stroke is corrected.
            weight = _blur(solid.astype(np.float32), 26)[..., None] + 1e-3
            tile = tile + _blur((base - tile) * solid[..., None], 26) / weight
        tile = _calm(tile, base)
        yy, xx = np.indices((ch, cw), np.float32)
        near = np.minimum(np.minimum(xx, cw - 1 - xx), np.minimum(yy, ch - 1 - yy))
        m = _ramp(near, 6, 90)[..., None]
        out[cut] = out[cut] * (1 - m) + tile * m
    return out.clip(0, 255), alpha


# The eye on the "brow" crop (px of that crop). It opens along the crease of the painted shut lid:
# the upper lid folds up to UPPER, the lower one down to LOWER, the edges of the painted open eye.
IRIS = (676, 700, 73)
CREASE = [(372, 668), (424, 685), (490, 710), (560, 735), (640, 757), (720, 776), (790, 794), (838, 808)]
UPPER = [(372, 668), (424, 685), (478, 703), (500, 680), (522, 628), (550, 610), (590, 611), (640, 620), (690, 645), (726, 682), (748, 730), (768, 782), (790, 794), (838, 808)]
LOWER = [(372, 668), (424, 685), (478, 706), (510, 706), (560, 733), (640, 768), (720, 780), (790, 794), (838, 808)]


def _hull(pts: np.ndarray) -> list[tuple[float, float]]:
    pts = sorted(map(tuple, pts))
    def half(ps: list) -> list:
        out: list = []
        for p in ps:
            while len(out) > 1 and (out[-1][0] - out[-2][0]) * (p[1] - out[-2][1]) - (out[-1][1] - out[-2][1]) * (p[0] - out[-2][0]) <= 0:
                out.pop()
            out.append(p)
        return out[:-1]
    return half(pts) + half(pts[::-1])


def eye(rgb: np.ndarray, shut: np.ndarray) -> tuple[np.ndarray, dict[str, tuple[np.ndarray, np.ndarray, tuple[int, int]]]]:
    """The opening of the eye in the head (0 inside it), and what shows in it: white, iris, lid."""
    ox, oy = round((TILES["brow"][0] - HEAD[0]) * K), round((TILES["brow"][1] - HEAD[1]) * K)
    x0, y0, x1, y1 = 495, 590, 765, 795
    box = (slice(oy + y0, oy + y1), slice(ox + x0, ox + x1))
    c = rgb[box]
    lo, hi = c.min(2), c.max(2)
    white = (lo > 150) & (hi - lo < 45)
    red = (c[..., 0] > 62) & (c[..., 1] < 0.45 * c[..., 0]) & (c[..., 2] < 0.45 * c[..., 0])
    ys, xs = np.nonzero(white | red)
    hull = _hull(np.stack([xs, ys], 1))
    opening = _poly((x1 - x0, y1 - y0), hull)
    hole = np.ones(rgb.shape[:2], np.float32)
    hole[box] = 1 - opening
    yy, xx = np.indices(c.shape[:2], np.float32)
    away = np.hypot(xx + x0 - IRIS[0], yy + y0 - IRIS[1])
    # The white, as if there were no iris on it.
    plain = np.asarray(Image.fromarray((white & (away > IRIS[2] + 8)).astype(np.uint8) * 255).filter(ImageFilter.MinFilter(9))) > 0
    m = np.stack([np.ones(plain.sum()), xx[plain], yy[plain]], 1)
    fit = np.stack([np.linalg.lstsq(m, c[..., i][plain], rcond=None)[0] for i in range(3)], 1)
    ball = fit[0] + xx[..., None] * fit[1] + yy[..., None] * fit[2]
    # The lid's shade on it.
    top = np.interp(xx + x0, *zip(*UPPER))
    ball = np.minimum(ball, 252) * (1 - 0.34 * (1 - _ramp(yy + y0 - top, 0, 46)))[..., None]
    # The iris, whole: what the edge of the eye hides is its usual colour that far from the middle.
    inner = np.asarray(Image.fromarray((opening * 255).astype(np.uint8)).filter(ImageFilter.MinFilter(9))) > 250
    r = IRIS[2]
    known = _blur((inner & (away < r - 2)).astype(np.float32), 1.2)[..., None]
    ringed = inner & (lo < 90)
    usual = np.stack([c[ringed & (np.abs(away - q) < 2)].mean(0) if (ringed & (np.abs(away - q) < 2)).any() else np.zeros(3) for q in range(r - 2)])
    disc = c * known + usual[np.clip(away, 0, r - 3).astype(int)] * (1 - known)
    ring = np.clip(r - away, 0, 1)
    # Its thin dark line all the way round.
    disc = disc * (1 - 0.55 * _ramp(away, r - 7, r - 1))[..., None]
    grown = (int(ox + x0), int(oy + y0))
    out = {"white": (ball, np.ones_like(away), grown), "iris": (disc, ring, grown)}
    # The lid: wherever the shut eye is painted differently.
    differs = (np.abs(shut - rgb).max(2) > 6).astype(np.uint8) * 255
    zone = np.zeros_like(differs)
    lid_box = (slice(oy + 340, oy + 900), slice(ox + 340, ox + 860))
    zone[lid_box] = differs[lid_box]
    zone = np.asarray(Image.fromarray(zone).filter(ImageFilter.MedianFilter(9)))
    ys, xs = np.nonzero(zone)
    mask = Image.fromarray((_poly((zone.shape[1], zone.shape[0]), _hull(np.stack([xs, ys], 1))) * 255).astype(np.uint8)).filter(ImageFilter.GaussianBlur(4))
    l, t, rr, b = mask.getbbox()
    cut = (slice(t, b), slice(l, rr))
    out["lid"] = (shut[cut], np.asarray(mask, np.float32)[cut] / 255, (l, t))
    return hole, out


def closeup(source: str) -> tuple[dict[str, Image.Image], dict[str, Image.Image], dict]:
    """The pictures of the close-up, each cut to its box; the same at half the size; and where they go on the plate's canvas."""
    rgb, alpha = head(source)
    shut, _ = head(source, closed=True)
    hole, shown = eye(rgb, shut)
    alpha = alpha * hole
    out: dict[str, Image.Image] = {}
    boxes: dict[str, list[float]] = {}

    def put(name: str, colour: np.ndarray, a: np.ndarray, at: tuple[int, int], sharp: float) -> None:
        """`at`: its corner in the head, painted px."""
        h, w = a.shape
        size = (round(w / K * sharp), round(h / K * sharp))
        im = Image.fromarray(np.dstack([colour, a * 255]).round().clip(0, 255).astype(np.uint8))
        out[name] = im if sharp == K else im.resize(size, Image.LANCZOS)
        x, y = HEAD[0] + at[0] / K - PLATE[0], HEAD[1] + at[1] / K - PLATE[1]
        boxes[name] = [round(v, 2) for v in (x, y, x + w / K, y + h / K)]

    for name, ((x0, y0, x1, y1), sharp, feather) in PARTS.items():
        l, t = round((x0 - HEAD[0]) * K), round((y0 - HEAD[1]) * K)
        cut = (slice(t, round((y1 - HEAD[1]) * K)), slice(l, round((x1 - HEAD[0]) * K)))
        a = alpha[cut]
        if feather:
            h, w = a.shape
            yy, xx = np.indices((h, w), np.float32)
            a = a * _ramp(np.minimum(np.minimum(xx, w - 1 - xx), np.minimum(yy, h - 1 - yy)), 1, feather * K)
        put(name, rgb[cut], a, (l, t), sharp)
    for name, (colour, a, at) in shown.items():
        put(name, colour, a, at, 3.3)

    def line(pts: list[tuple[int, int]]) -> list[list[float]]:
        return [[round(TILES["brow"][0] + x / K - PLATE[0], 2), round(TILES["brow"][1] + y / K - PLATE[1], 2)] for x, y in pts]

    half = {n: im.resize((round(im.width / 2), round(im.height / 2)), Image.LANCZOS) for n, im in out.items()}
    return out, half, {"boxes": boxes, "iris": line([IRIS[:2]])[0], "crease": line(CREASE), "upper": line(UPPER), "lower": line(LOWER)}


def pack(pieces: dict[str, Image.Image], width: int) -> tuple[Image.Image, list[dict]]:
    """Rows, tallest first; every piece keeps its place on its own canvas."""
    rows: list[list[int]] = []  # y, height, the next free x
    frames = []
    placed = []
    boxes = {n: im.getchannel("A").getbbox() for n, im in pieces.items()}
    for name in sorted(pieces, key=lambda n: boxes[n][1] - boxes[n][3]):
        im, (l, t, r, b) = pieces[name], boxes[name]
        row = next((q for q in rows if q[2] + r - l + PAD <= width), None)
        if row is None:
            row = [rows[-1][0] + rows[-1][1] + PAD if rows else PAD, b - t, PAD]
            rows.append(row)
        x, y = row[2], row[0]
        placed.append((im.crop((l, t, r, b)), (x, y)))
        frames.append({"filename": name, "rotated": False, "trimmed": True, "frame": {"x": x, "y": y, "w": r - l, "h": b - t}, "spriteSourceSize": {"x": l, "y": t, "w": r - l, "h": b - t}, "sourceSize": {"w": im.width, "h": im.height}})
        row[2] += r - l + PAD
    sheet = Image.new("RGBA", (max(q[2] for q in rows), rows[-1][0] + rows[-1][1] + PAD))
    for im, at in placed:
        sheet.paste(im, at)
    return sheet, frames


def write(out: str, name: str, pieces: dict[str, Image.Image], width: int, quality: int, extra: dict) -> None:
    sheet, frames = pack(pieces, width)
    _save_webp(sheet, os.path.join(out, f"{name}-0.webp"), quality)
    with open(os.path.join(out, f"{name}.json"), "w") as f:
        json.dump({"textures": [{"image": f"{name}-0.webp", "format": "RGBA8888", "size": {"w": sheet.width, "h": sheet.height}, "scale": 1, "frames": frames, **extra}], "meta": {"app": "tools/art/hill.py", "version": "1"}}, f, separators=(",", ":"))
    print(name, sheet.size, f"{sheet.width * sheet.height * 4 / 2**20:.2f} MiB", os.path.getsize(os.path.join(out, f"{name}-0.webp")))


def main() -> None:
    source = sys.argv[1]
    out = os.path.join(os.path.dirname(__file__), "../../public/assets/intro")
    x0, y0 = BOX[:2]
    turn = float(np.degrees(np.arctan2(BACK[1] - ROOT[1], BACK[0] - ROOT[0])))
    rig = {"canvas": [BOX[2] - x0, BOX[3] - y0], "root": [ROOT[0] - x0, ROOT[1] - y0], "back": round(turn, 2), "feet": [FEET[0] - x0, FEET[1] - y0]}
    write(out, "hill", {f"fly/{n}": im for n, im in butterfly(source).items()}, 920, 88, {"fly": rig})
    pieces, half, places = closeup(source)
    write(out, "hill-close", pieces, 1900, 86, {"close": places})
    write(out, "hill-close-s", half, 950, 86, {"close": places})


if __name__ == "__main__":
    main()
