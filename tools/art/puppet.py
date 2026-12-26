"""
Layers for the mesh puppet (src/game/puppet.ts), cut from a friend's V3 frames.

One plate is painted, everything else follows from it: `idle-00` with the
irises lifted out of the eye whites, the two irises, the rim of each eye (the
same plate pixels with the whites cut out, drawn over the irises, so they slip
under the painted lid line), and the lids of idle-03/04/05 registered onto the
plate's own eyes. Nothing is repainted; the hidden sliver of each iris is its
own ring, continued.

  python3 tools/art/puppet.py <art/source> [bill|tiny]

Writes public/assets/characters/<id>/puppet/puppet.json (a Phaser multiatlas
with a `rig` block, canvas px of the source) and puppet-0.webp. The atlas takes
the place of the friend's `idle` atlas, so it also holds the two painted corner
frames others read from there: `idle-00` (the scene's sprite, which keeps its
place and size while the mesh paints; the collection) and `idle-04` (the blink
in the collection). Each layer is packed twice (full and half size: `@2`), so it is
never drawn below half of its pixels on a tablet; the game mips nothing.
"""
from __future__ import annotations

import json
import os
import sys

import numpy as np
from PIL import Image, ImageDraw, ImageFilter

from v3 import SEQ, _bbox, _fade_cut, _floor_alpha, _premul_resize, _save_webp, _trim

PAD = 2
QUALITY = 86
# Per friend, px on the 1254 px source.
# `eyes`: a box around each eye and seeds inside it: on the white, and on the iris where a dark ring
#   parts the two (the seeds lie below the half-closed lids too).
# `iris`: its colour. `ring`: how far inside the edge its own unmixed colour starts. `clear`: width of
#   the filter that keeps the eye line's shadow out of it. `hidden`: how much of it is kept past the
#   eye's opening, `reach`: how far out its rim covers it.
# `lid`: how far a lid spreads over the plate's own eye line, `skin`: the ring of skin it is matched
#   on, `lash`: how far its lashes stick out at the outer corner (0: none). `look`: the half-closed
#   lids are only lids, her moving irises show under them (else the lid frame's own eye is kept).
# `front`: what stands in front of an eye and is never covered by a lid.
# `spine`: the body below `chest` never moves, the head above `chin` never distorts, `x` is the
#   centre line between them.
RIGS = {
    # The neck bends (its centre measured every 40 px: 650-668).
    "bill": {
        "eyes": {"l": {"box": (480, 240, 660, 430), "seeds": [(530, 330)]}, "r": {"box": (800, 265, 905, 445), "seeds": [(872, 350)]}},
        "iris": "teal", "ring": 2.2, "clear": 9, "hidden": 4, "reach": 14, "lid": 6, "skin": (5, 16), "lash": 0, "look": False, "front": None,
        "spine": {"x": 662, "chest": 1010, "chin": 592},
    },
    # No neck to speak of: the whole upper body leans from the bottom edge and carries the head and
    # its frill, rigid from the tip of the beak up.
    "tiny": {
        "eyes": {"l": {"box": (310, 520, 490, 730), "seeds": [(352, 650), (378, 655)]}, "r": {"box": (530, 520, 740, 730), "seeds": [(566, 655), (598, 660), (703, 645)]}},
        "iris": "lime", "ring": 1.7, "clear": 17, "hidden": 24, "reach": 42, "lid": 11, "skin": (11, 24), "lash": 32, "look": True, "front": "beak",
        "spine": {"x": 575, "chest": 1240, "chin": 902},
    },
}
# The channel that is dark in this iris and bright in a white, and the iris's own colour.
IRIS = {
    "teal": (0, lambda r, g, b: (b > 110) & (g > 90) & (r < 100) & (b - r > 60)),
    "lime": (2, lambda r, g, b: (g > 120) & (r > 90) & (b < 90)),
}
FRONT = {"beak": lambda r, g, b: (b > r + 12) & (b > g + 6) & (r < 170)}
LIDS = ["idle-03", "idle-04", "idle-05"]
CORNER = ["idle-00", "idle-04"]
LUMA = np.array([0.299, 0.587, 0.114], np.float32)


def _blob(mask: np.ndarray, seed: tuple[int, int]) -> np.ndarray:
    """The part of `mask` connected to the seed (4 neighbours)."""
    cur = np.zeros_like(mask)
    cur[seed[1], seed[0]] = True
    while True:
        n = cur.copy()
        n[1:] |= cur[:-1]
        n[:-1] |= cur[1:]
        n[:, 1:] |= cur[:, :-1]
        n[:, :-1] |= cur[:, 1:]
        n &= mask
        if n.sum() == cur.sum():
            return cur
        cur = n


def _hull(points: np.ndarray) -> list[tuple[int, int]]:
    pts = sorted({(int(x), int(y)) for x, y in points})

    def half(ps: list[tuple[int, int]]) -> list[tuple[int, int]]:
        h: list[tuple[int, int]] = []
        for p in ps:
            while len(h) > 1 and (h[-1][0] - h[-2][0]) * (p[1] - h[-2][1]) - (h[-1][1] - h[-2][1]) * (p[0] - h[-2][0]) <= 0:
                h.pop()
            h.append(p)
        return h[:-1]

    return half(pts) + half(pts[::-1])


def _mask(hull: list[tuple[int, int]], size: tuple[int, int], grow: float = 0, soft: float = 0) -> np.ndarray:
    """The eye opening grown by `grow` px, 0..1, edge softened by `soft` px."""
    im = Image.new("L", (size[0] * 2, size[1] * 2), 0)
    d = ImageDraw.Draw(im)
    q = [(x * 2 + 1, y * 2 + 1) for x, y in hull]
    d.polygon(q, fill=255, outline=255)
    if grow > 0:
        d.line([*q, q[0], q[1]], fill=255, width=round(grow * 4), joint="curve")
    im = im.resize(size, Image.BOX)
    if soft:
        im = im.filter(ImageFilter.GaussianBlur(soft))
    return np.array(im).astype(np.float32) / 255


def _iris(P: np.ndarray, opening: np.ndarray, hull: list[tuple[int, int]], tell: np.ndarray) -> tuple[float, float, float, float]:
    """Axis-aligned ellipse (cx, cy, rx, ry) through the iris edge that is not under a lid."""
    g = P[..., 1]
    inner = _mask(hull, (P.shape[1], P.shape[0])) > 0.5
    dark = inner & (tell < 128)  # iris and pupil against the white
    ys, xs = np.nonzero(dark)
    pts = []
    for y in range(ys.min(), ys.max() + 1):
        row = np.nonzero(dark[y])[0]
        if len(row) < 3:
            continue
        for x, side in ((row.min(), -1), (row.max(), 1)):
            # An edge against the white (not against the lid line): white continues beyond it.
            out = [x + side * k for k in (3, 5, 7)]
            if all(opening[y, o] and tell[y, o] > 190 and g[y, o] > 180 for o in out):
                a, c = tell[y, x], tell[y, x + side]
                pts.append((x + side * (128 - a) / max(1, c - a), y))
    for x in range(xs.min(), xs.max() + 1):
        col = np.nonzero(dark[:, x])[0]
        if len(col) < 3:
            continue
        for y, side in ((col.min(), -1), (col.max(), 1)):
            out = [y + side * k for k in (3, 5, 7)]
            if all(opening[o, x] and tell[o, x] > 190 and g[o, x] > 180 for o in out):
                a, c = tell[y, x], tell[y + side, x]
                pts.append((x, y + side * (128 - a) / max(1, c - a)))
    p = np.array(pts, np.float64)
    ox, oy = p.mean(axis=0)
    for _ in range(3):
        u, v = p[:, 0] - ox, p[:, 1] - oy
        A, B, C, D = np.linalg.lstsq(np.c_[u * u, v * v, u, v], np.ones(len(u)), rcond=None)[0]
        k = 1 + C * C / (4 * A) + D * D / (4 * B)
        cx, cy, rx, ry = ox - C / (2 * A), oy - D / (2 * B), np.sqrt(k / A), np.sqrt(k / B)
        off = (np.hypot((p[:, 0] - cx) / rx, (p[:, 1] - cy) / ry) - 1) * min(rx, ry)
        keep = np.abs(off) < max(1.0, 2 * np.abs(off).mean())
        p = p[keep]
    return float(cx), float(cy), float(rx), float(ry)


def _warp(im: Image.Image, dx: float, dy: float, s: float, c: tuple[float, float]) -> Image.Image:
    a = 1 / s
    return im.transform(im.size, Image.AFFINE, (a, 0, c[0] - a * (c[0] + dx), 0, a, c[1] - a * (c[1] + dy)), Image.BICUBIC)


def _register(P: np.ndarray, F: Image.Image, hull: list[tuple[int, int]], box: tuple[int, int, int, int], skin: tuple[int, int]) -> tuple[float, float, float, float]:
    """Shift and scale that lay a lid frame's eye socket onto the plate's (matched on the skin around the eye)."""
    x0, y0, x1, y1 = box
    size = (P.shape[1], P.shape[0])
    ring = ((_mask(hull, size, skin[1]) > 0.5) & ~(_mask(hull, size, skin[0]) > 0.5))[y0:y1, x0:x1]
    ref = (P[..., :3] * P[..., 3:] / 255)[y0:y1, x0:x1][ring]
    ref_a = P[y0:y1, x0:x1, 3][ring]
    m = 40
    crop = F.crop((x0 - m, y0 - m, x1 + m, y1 + m))
    c = (float(np.mean([p[0] for p in hull])) - x0 + m, float(np.mean([p[1] for p in hull])) - y0 + m)

    def cost(dx: float, dy: float, s: float) -> float:
        w = np.array(_warp(crop, dx, dy, s, c)).astype(np.float32)[m:-m, m:-m][ring]
        d = np.abs(w[:, :3] * w[:, 3:] / 255 - ref).mean(axis=1) + np.abs(w[:, 3] - ref_a) * 0.3
        return float(np.minimum(d, 60).mean())

    best = min((cost(dx, dy, s), dx, dy, s) for s in (0.94, 0.97, 1, 1.03) for dx in range(-16, 17, 2) for dy in range(-10, 22, 2))
    for st, ss in ((1, 0.015), (0.5, 0.0075), (0.25, 0.004)):
        _, bx, by, bs = best
        best = min([best, *((cost(x, y, s), x, y, s) for s in (bs - ss, bs, bs + ss) for x in (bx - st, bx, bx + st) for y in (by - st, by, by + st))])
    return best


def _over(top: np.ndarray, under: np.ndarray) -> np.ndarray:
    a = top[..., 3:] / 255
    b = under[..., 3:] / 255
    o = a + b * (1 - a)
    rgb = (top[..., :3] * a + under[..., :3] * b * (1 - a)) / np.maximum(o, 1e-6)
    return np.concatenate([rgb, o * 255], axis=-1)


def _pack(items: list[tuple[str, Image.Image, tuple[int, int, int, int], tuple[int, int]]]) -> tuple[Image.Image, list[dict]]:
    """Every layer at the lowest free place along a skyline, on the page width that wastes least."""

    def lay(width: int) -> tuple[int, list[tuple[int, int]]]:
        top = np.zeros(width, int)
        at = []
        for it in order:
            w, h = it[1].width + PAD, it[1].height + PAD
            spans = np.lib.stride_tricks.sliding_window_view(top[PAD:], w).max(axis=1)
            x = int(spans.argmin()) + PAD
            y = max(PAD, int(spans[x - PAD]))
            top[x : x + w] = y + h
            at.append((x, y))
        return int(top.max()), at

    order = sorted(items, key=lambda i: (-i[1].height, -i[1].width))
    widest = max(i[1].width for i in items) + PAD * 2
    pages = [(lay(w), w) for w in range(widest, 2049, 8)]
    (height, at), width = min((p for p in pages if p[0][0] <= 2048), key=lambda p: p[0][0] * p[1])
    page = Image.new("RGBA", (width, height), (0, 0, 0, 0))
    frames = []
    for (name, im, (sx, sy, sw, sh), src), (px, py) in zip(order, at):
        page.paste(im, (px, py))
        frames.append({"filename": name, "rotated": False, "trimmed": True, "frame": {"x": px, "y": py, "w": sw, "h": sh}, "spriteSourceSize": {"x": sx, "y": sy, "w": sw, "h": sh}, "sourceSize": {"w": src[0], "h": src[1]}})
    return page, frames


def build(cid: str, src_root: str, public_root: str, review: str | None) -> None:
    spec = RIGS[cid]
    folder = os.path.join(src_root, f"character-{cid}-v3")
    load = lambda n: _floor_alpha(np.array(Image.open(os.path.join(folder, f"{n}.png")).convert("RGBA")))
    # The friend's shared canvas, as v3.py crops it (union of every V3 frame).
    boxes = [_bbox(load(n)[:, :, 3], 1) for seq in SEQ.values() for n in seq]
    plate8 = load("idle-00")
    H, W = plate8.shape[:2]
    ux0, ux1, uy0 = max(0, min(b[0] for b in boxes) - 6), min(W, max(b[2] for b in boxes) + 6), max(0, min(b[1] for b in boxes) - 6)
    canvas = (ux1 - ux0, H - uy0)
    entry = json.load(open(os.path.join(public_root, "assets", "manifest.json")))["characters"][cid]
    frame = (entry["frameWidth"], entry["frameHeight"])
    if abs(canvas[0] / canvas[1] - frame[0] / frame[1]) > 0.002:
        raise RuntimeError(f"{cid}: canvas {canvas} does not match the exported frame {frame}")

    P = plate8.astype(np.float32)
    r, g, b, a = (P[..., i] for i in range(4))
    channel, tint = IRIS[spec["iris"]]
    tell = P[..., channel]

    def eyeball(Q: np.ndarray) -> np.ndarray:
        """White or iris."""
        r, g, b = Q[..., 0], Q[..., 1], Q[..., 2]
        return (Q[..., 3] > 200) & (((r > 185) & (g > 180) & (b > 180)) | tint(r, g, b))

    def opening_hull(px: np.ndarray, eye: dict) -> list[tuple[int, int]]:
        x0, y0, x1, y1 = eye["box"]
        inside = np.zeros((H, W), bool)
        inside[y0:y1, x0:x1] = px[y0:y1, x0:x1]
        return _hull(np.argwhere(np.logical_or.reduce([_blob(inside, seed) for seed in eye["seeds"]]))[:, ::-1])

    opening_px = eyeball(P)
    reach, edge = spec["reach"], spec["ring"]
    front = np.zeros((H, W), np.float32)
    if spec["front"]:
        front = np.array(Image.fromarray((FRONT[spec["front"]](r, g, b) * 255).astype(np.uint8)).filter(ImageFilter.MinFilter(5)).filter(ImageFilter.MaxFilter(11)).filter(ImageFilter.GaussianBlur(1))).astype(np.float32) / 255
    yy, xx = np.mgrid[0:H, 0:W].astype(np.float32)
    clean = P.copy()
    layers: dict[str, np.ndarray] = {}
    rig_eyes = {}
    for k, eye in spec["eyes"].items():
        hull = opening_hull(opening_px, eye)
        opening = _mask(hull, (W, H)) > 0.5
        cx, cy, rx, ry = _iris(P, opening, hull, tell)
        off = (np.hypot((xx - cx) / rx, (yy - cy) / ry) - 1) * min(rx, ry)  # px outside the iris edge

        # The white under the iris: the white's own soft shading, continued (quadratic fit).
        known = (_mask(hull, (W, H), 0, 2.0) > 0.97) & (off > 4) & (r > 200)
        u, v = (xx - cx) / 50, (yy - cy) / 50
        basis = np.stack([np.ones_like(u), u, v, u * u, u * v, v * v], axis=-1)
        fill = np.zeros((H, W, 3), np.float32)
        for c in range(3):
            fill[..., c] = basis @ np.linalg.lstsq(basis[known], P[..., c][known], rcond=None)[0]
        fill = np.clip(fill, 205, 250)
        patch = np.clip((4.5 - off) / 3, 0, 1) * np.clip(_mask(hull, (W, H), 2.5, 0.8), 0, 1)
        clean[..., :3] = clean[..., :3] * (1 - patch[..., None]) + fill * patch[..., None]

        # The iris: its own pixels where they show, more of its ring where a lid hides it.
        shown = _mask(hull, (W, H), 0, 0) * np.clip(1 - (_mask(hull, (W, H), 0, 0) < 0.999), 0, 1)
        shown = np.array(Image.fromarray((shown * 255).astype(np.uint8)).filter(ImageFilter.MinFilter(spec["clear"])).filter(ImageFilter.GaussianBlur(0.8))).astype(np.float32) / 255
        # A hidden pixel takes the nearest visible one on its own ring (never the highlight).
        lit = Image.fromarray((((tell > 110) & (off < -4)) * 255).astype(np.uint8)).filter(ImageFilter.MaxFilter(5))
        usable = (shown > 0.6) & (np.array(lit) == 0) & (off < -min(1.4, edge))
        ring, turn = np.hypot((xx - cx) / rx, (yy - cy) / ry), np.arctan2((yy - cy) / ry, (xx - cx) / rx)
        other = P[..., :3].copy()
        todo = ~usable & (off < 4)
        for step in range(1, 91):
            for way in (-1, 1):
                t = turn + way * step * np.pi / 90
                rho = np.minimum(ring, 1 - edge / min(rx, ry))
                jx, jy = np.clip(np.rint(cx + rho * rx * np.cos(t)), 0, W - 1).astype(int), np.clip(np.rint(cy + rho * ry * np.sin(t)), 0, H - 1).astype(int)
                hit = todo & usable[jy, jx]
                other[hit] = P[jy[hit], jx[hit], :3]
                todo &= ~hit
        soft = np.array(Image.fromarray(np.clip(other, 0, 255).astype(np.uint8)).filter(ImageFilter.GaussianBlur(0.8))).astype(np.float32)
        rgb = P[..., :3] * shown[..., None] + soft * (1 - shown[..., None])
        # Its edge pixels are mixed with white: take the colour from just inside instead.
        dist = np.maximum(ring, 1e-6)
        pull = np.where(off > -edge, (1 - edge / min(rx, ry)) / dist, 1)
        ix, iy = np.clip(cx + (xx - cx) * pull, 0, W - 1), np.clip(cy + (yy - cy) * pull, 0, H - 1)
        rgb = rgb[np.rint(iy).astype(int), np.rint(ix).astype(int)]
        alpha = np.clip(0.5 - off / 1.5, 0, 1) * np.clip(_mask(hull, (W, H), spec["hidden"], 0.6), 0, 1)
        layers[f"iris-{k}"] = np.dstack([rgb, alpha * 255])

        # The rim: the plate again, without the opening, wherever an iris at its limit may reach,
        # and the lid's shadow on the iris (what the painting has darker than the bare layers).
        near = np.clip((reach - off) / 3, 0, 1)
        rim = P.copy()
        rim[..., 3] *= (1 - _mask(hull, (W, H), 0, 0.8)) * _mask(hull, (W, H), reach, 1.5) * near
        bare = _over(layers[f"iris-{k}"], np.dstack([clean[..., :3], a]))[..., :3] @ LUMA
        shade = np.clip(1 - (P[..., :3] @ LUMA + 4) / (bare + 4), 0, 0.85) * _mask(hull, (W, H), 1, 0.5) * (1 - _mask(hull, (W, H), 0, 3.0) ** 8) * np.clip((-1 - off) / 3, 0, 1)
        shade = np.array(Image.fromarray((shade * 255).astype(np.uint8)).filter(ImageFilter.GaussianBlur(0.6))).astype(np.float32)
        layers[f"rim-{k}"] = _over(rim, np.dstack([np.zeros((H, W, 3), np.float32), shade]))

        hx, hy = float(np.mean([p[0] for p in hull])), float(np.mean([p[1] for p in hull]))
        for n in LIDS:
            F = Image.fromarray(load(n))
            res, dx, dy, s = _register(P, F, hull, eye["box"], spec["skin"])
            lid = np.array(_warp(F, dx, dy, s, (hx, hy))).astype(np.float32)
            cover = _mask(hull, (W, H), spec["lid"], 1.6)
            if spec["lash"]:
                outer = xx < min(q[0] for q in hull) + 12 if k == "l" else xx > max(q[0] for q in hull) - 12
                ink = outer & (lid[..., :3] @ LUMA < 80) & (lid[..., 3] > 200) & (_mask(hull, (W, H), spec["lash"]) > 0.5)
                lash = Image.fromarray((ink * 255).astype(np.uint8)).filter(ImageFilter.MaxFilter(5)).filter(ImageFilter.GaussianBlur(1))
                cover = np.maximum(cover, np.array(lash).astype(np.float32) / 255)
            cover *= 1 - front
            if spec["look"] and n != "idle-04":
                cover *= 1 - _mask(opening_hull(eyeball(lid), eye), (W, H), 0, 0.7)
            lid[..., 3] = cover * np.minimum(a, lid[..., 3])
            layers[f"{n}-{k}"] = lid
            print(f"{cid} {n} {k}: shift {dx:+.2f},{dy:+.2f} px, scale {s:.3f}, residual {res:.1f}")
        xs = [p[0] for p in hull]
        rig_eyes[k] = {"width": max(xs) - min(xs), "iris": [round(cx - ux0, 1), round(cy - uy0, 1)]}
        print(f"{cid} iris {k}: centre {cx:.1f},{cy:.1f} radii {rx:.1f},{ry:.1f}, opening {max(xs) - min(xs)} px wide")

    clean[..., 3] = a
    layers = {"plate": clean, **layers}
    # At rest the layers are the painting: compare before anything is scaled.
    rest = clean
    for k in spec["eyes"]:
        rest = _over(layers[f"rim-{k}"], _over(layers[f"iris-{k}"], rest))
    err = np.abs(rest[..., :3] - P[..., :3]).mean(axis=-1) * (a > 0)
    print(f"{cid}: layers at rest vs idle-00: max {err.max():.0f}/255, pixels off by > 12: {(err > 12).sum()} of {(a > 0).sum()}")

    items = []
    for suffix, k in (("", 1.0), ("@2", 0.5)):
        size = (round(canvas[0] * k), round(canvas[1] * k))
        for name, arr in layers.items():
            im = Image.fromarray(np.clip(np.rint(arr), 0, 255).astype(np.uint8)).crop((ux0, uy0, ux1, H))
            im = _premul_resize(im, size) if k != 1 else im
            if name == "plate":
                im = _fade_cut(im)
            t, sss = _trim(im)
            items.append((name + suffix, t, sss, size))
    # The painted corner frames others still read from the `idle` atlas, as v3.py makes them:
    # the scene's sprite, and the friend inside the collection (her face and her blink).
    for name in CORNER:
        im = _fade_cut(_premul_resize(Image.fromarray(load(name)).crop((ux0, uy0, ux1, H)), frame))
        items.append((name, *_trim(im), frame))
    page, frames = _pack(items)
    out = os.path.join(public_root, "assets", "characters", cid, "puppet")
    kb = _save_webp(page, os.path.join(out, "puppet-0.webp"), QUALITY, 90) / 1024
    sp = spec["spine"]
    rig = {
        "canvas": list(canvas),
        "frame": list(frame),
        "spine": {"x": sp["x"] - ux0, "chest": sp["chest"] - uy0, "chin": sp["chin"] - uy0},
        "eyes": rig_eyes,
        "decodedBytes": page.width * page.height * 4,
    }
    texture = {"image": "puppet-0.webp", "format": "RGBA8888", "size": {"w": page.width, "h": page.height}, "scale": 1, "frames": frames, "rig": rig}
    with open(os.path.join(out, "puppet.json"), "w") as fh:
        json.dump({"textures": [texture], "meta": {"app": "tools/art/puppet.py", "version": "1"}}, fh, separators=(",", ":"))
    print(f"{cid}: {page.width}x{page.height}, {rig['decodedBytes'] / 2**20:.2f} MiB decoded (idle atlas {entry['decodedBytes']['idle'] / 2**20:.2f}), {kb:.0f} KB")
    if review:
        Image.fromarray(np.clip(rest, 0, 255).astype(np.uint8)).save(os.path.join(review, f"{cid}-rest.png"))
        Image.fromarray(np.clip(clean, 0, 255).astype(np.uint8)).save(os.path.join(review, f"{cid}-clean.png"))
        page.save(os.path.join(review, f"{cid}-page.png"))


if __name__ == "__main__":
    root = os.path.normpath(os.path.join(os.path.dirname(os.path.abspath(__file__)), "..", ".."))
    build(sys.argv[2] if len(sys.argv) > 2 else "bill", sys.argv[1] if len(sys.argv) > 1 else os.path.join(root, "art", "source"), os.path.join(root, "public"), sys.argv[3] if len(sys.argv) > 3 else None)
