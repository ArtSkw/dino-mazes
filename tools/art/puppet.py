"""
Layers for the mesh puppet (src/game/puppet.ts), cut from a friend's V3 frames.

One plate is painted, everything else follows from it: `idle-00` with the
irises lifted out of the eye whites, the irises themselves, the rim of each eye (the
same plate pixels with the whites cut out, drawn over the irises, so they slip
under the painted lid line), and the lids of idle-03/04/05 registered onto the
plate's own eyes. Nothing is repainted; the hidden sliver of each iris is its
own ring, continued.

  python3 tools/art/puppet.py <art/source> [bill|tiny|mazu|rocky|giganto]

Writes public/assets/characters/<id>/puppet/puppet.json (a Phaser multiatlas
with a `rig` block, canvas px of the source) and puppet-0.webp. The atlas takes
the place of the friend's `idle` atlas, so it also holds the two painted corner
frames others read from there: `idle-00` (the scene's sprite, which keeps its
place and size while the mesh paints; the collection) and `idle-04` (the blink
in the collection). Each layer is packed twice (full and half size: `@2`), so it is
never drawn below half of its pixels on a tablet; the game mips nothing. The sheet never
takes more memory than the painted idle frames: the full size gives way.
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
# `iris`: its colour. `ring`: how far inside the edge its own unmixed colour (or outline) starts. `clear`: width of
#   the filter that keeps the eye line's shadow out of it. `hidden`: how much of it is kept past the
#   eye's opening, `reach`: how far out its rim covers it.
# `lid`: how far a lid spreads over the plate's own eye line, `skin`: the ring of skin it is matched
#   on, `lash`: how far its lashes stick out at the outer corner (0: none). `look`: the half-closed
#   lids are only lids, her moving irises show under them (else the lid frame's own eye is kept).
# `front`: what stands in front of an eye: never covered by a lid, never part of the eye.
# `white`: the darkest white, `pupil`: the lightest black that is the eye's own (both optional).
# `fit`: the lid frames' eyes are drawn a little smaller: each lid is drawn out to the plate's outline.
# `socket` (of an eye, optional): what the lids cover, where that is more than its opening.
# `cut`: how much wider than her live eye the hole in a half-closed lid is. `tilted`: the irises lean.
# `spine`: the body below `chest` never moves, the head above `chin` never distorts, `x` is the
#   centre line between them.
RIGS = {
    # The neck bends (its centre measured every 40 px: 650-668).
    "bill": {
        "eyes": {"l": {"box": (480, 240, 660, 430), "seeds": [(530, 330)]}, "r": {"box": (800, 265, 905, 445), "seeds": [(872, 350)]}},
        "iris": "teal", "ring": 2.2, "clear": 9, "hidden": 4, "reach": 14, "lid": 6, "skin": (5, 16), "lash": 0, "look": False, "cut": 0, "tilted": False, "front": None,
        "spine": {"x": 662, "chest": 1010, "chin": 592},
    },
    # No neck to speak of: the whole upper body leans from the bottom edge and carries the head and
    # its frill, rigid from the tip of the beak up.
    "tiny": {
        "eyes": {"l": {"box": (310, 520, 490, 730), "seeds": [(352, 650), (378, 655)]}, "r": {"box": (530, 520, 740, 730), "seeds": [(566, 655), (598, 660), (703, 645)]}},
        "iris": "lime", "ring": 1.7, "clear": 17, "hidden": 24, "reach": 42, "lid": 11, "skin": (11, 24), "lash": 32, "look": True, "cut": 0, "tilted": False, "front": "beak",
        "spine": {"x": 575, "chest": 1240, "chin": 902},
    },
    # A thick neck on sloping shoulders: they lean together from above the hands, so hands and bag stay
    # where they are; the head is rigid from the lip up.
    "mazu": {
        "eyes": {"l": {"box": (395, 225, 612, 425), "seeds": [(470, 330), (535, 340)]}, "r": {"box": (790, 195, 962, 372), "seeds": [(850, 270), (885, 298), (942, 298)]}},
        "iris": "amber", "ring": 1.7, "clear": 11, "hidden": 18, "reach": 30, "lid": 8, "skin": (8, 20), "lash": 0, "look": True, "cut": 1.5, "tilted": True,
        "front": [(700, 262), (797, 283), (860, 318), (921, 359), (945, 380), (700, 420)],  # the snout before her right eye
        "spine": {"x": 735, "chest": 1000, "chin": 610},
    },
    # A thin neck on narrow shoulders over still hands. The whites are cream, and the crest stands
    # before the left eye.
    "rocky": {
        "eyes": {"l": {"box": (450, 385, 566, 552), "seeds": [(485, 508), (512, 495)]}, "r": {"box": (722, 408, 880, 585), "seeds": [(750, 525), (782, 516), (855, 525)]}},
        "iris": "copper", "white": (185, 175, 160), "pupil": 40, "fit": True, "ring": 2.4, "clear": 13, "hidden": 24, "reach": 36, "lid": 8, "skin": (8, 20), "lash": 0, "look": True, "cut": 1.5, "tilted": False,
        "front": [(569, 384), (563, 405), (559, 425), (556, 445), (552, 468), (549, 490), (546, 512), (542, 540), (532, 640), (660, 640), (690, 384)],
        "spine": {"x": 655, "chest": 1080, "chin": 745},
    },
    # One eye, seen from the side. His lids are the whole dark socket, and open wider than his eye does
    # at rest. The body is one mass: it leans from the bottom edge, head and arms along with it.
    "giganto": {
        "eyes": {"l": {"box": (632, 362, 712, 426), "seeds": [(655, 392), (672, 408)], "socket": [(645, 322), (624, 332), (607, 353), (601, 381), (608, 410), (632, 430), (663, 441), (698, 441), (718, 427), (724, 406), (720, 385), (698, 362), (675, 340)]}},
        "iris": "red", "ring": 0.7, "clear": 5, "hidden": 8, "reach": 16, "lid": 3, "skin": (6, 20), "lash": 0, "look": False, "cut": 0, "tilted": False, "front": None,
        "spine": {"x": 560, "chest": 1254, "chin": 760},
    },
}
# The channel that is dark in this iris and bright in a white, and the iris's own colour.
IRIS = {
    "teal": (0, lambda r, g, b: (b > 110) & (g > 90) & (r < 100) & (b - r > 60)),
    "lime": (2, lambda r, g, b: (g > 120) & (r > 90) & (b < 90)),
    "amber": (2, lambda r, g, b: (r > 120) & (r > 1.85 * g) & (b < 60)),  # redder than her skin
    "red": (2, lambda r, g, b: (r > 110) & (r > 2 * g) & (b < 100)),
    "copper": (2, lambda r, g, b: (r > 110) & (r > 1.6 * g) & (g > 0.38 * r) & (b < 40)),  # yellower than his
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


def _aside(m: np.ndarray, px: int) -> np.ndarray:
    """A mask spread to both sides."""
    return np.maximum.reduce([np.roll(m, k, axis=1) for k in range(-px, px + 1)])


def _iris(P: np.ndarray, opening: np.ndarray, hull: list[tuple[int, int]], tell: np.ndarray, bright: float, tilted: bool) -> tuple[float, float, float, float, float]:
    """The ellipse through the iris edge that is not under a lid."""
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
            if all(opening[y, o] and tell[y, o] > bright and g[y, o] > 180 for o in out):
                a, c = tell[y, x], tell[y, x + side]
                pts.append((x + side * (128 - a) / max(1, c - a), y))
    for x in range(xs.min(), xs.max() + 1):
        col = np.nonzero(dark[:, x])[0]
        if len(col) < 3:
            continue
        for y, side in ((col.min(), -1), (col.max(), 1)):
            out = [y + side * k for k in (3, 5, 7)]
            if all(opening[o, x] and tell[o, x] > bright and g[o, x] > 180 for o in out):
                a, c = tell[y, x], tell[y + side, x]
                pts.append((x, y + side * (128 - a) / max(1, c - a)))
    return _ellipse(np.array(pts, np.float64), tilted)


def _ellipse(p: np.ndarray, tilted: bool = False) -> tuple[float, float, float, float, float]:
    """Ellipse (cx, cy, rx, ry, tilt) through edge points, the odd ones left out; upright unless `tilted`."""
    ox, oy = p.mean(axis=0)
    for _ in range(3):
        u, v = p[:, 0] - ox, p[:, 1] - oy
        fit = np.linalg.lstsq(np.c_[u * u, v * v, u, v, u * v][:, : 5 if tilted else 4], np.ones(len(u)), rcond=None)[0]
        A, B, C, D, E = (*fit, 0)[:5]
        M = np.array([[A, E / 2], [E / 2, B]])
        c = np.linalg.solve(-2 * M, [C, D])
        size, axes = np.linalg.eigh(M / (1 + c @ M @ c))
        side = int(np.abs(axes[0]).argmax())  # the axis nearer to level
        ax = axes[:, side] * np.sign(axes[0, side])
        e = (ox + c[0], oy + c[1], size[side] ** -0.5, size[1 - side] ** -0.5, np.arctan2(ax[1], ax[0]))
        x, y = _upright(e, p[:, 0], p[:, 1])
        off = np.abs(np.hypot((x - e[0]) / e[2], (y - e[1]) / e[3]) - 1) * min(e[2:4])
        p = p[off < max(1.0, 2 * off.mean())]
    return tuple(float(q) for q in e)


def _upright(e: tuple[float, ...], x: np.ndarray, y: np.ndarray, way: int = 1) -> tuple[np.ndarray, np.ndarray]:
    """Points turned about the ellipse's centre so that it stands upright; `way` -1: back again."""
    c, s = np.cos(e[4]), way * np.sin(e[4])
    return e[0] + (x - e[0]) * c + (y - e[1]) * s, e[1] - (x - e[0]) * s + (y - e[1]) * c


def _pupil(P: np.ndarray, seen: np.ndarray, iris: tuple[float, ...], colour: np.ndarray) -> tuple[float, ...]:
    """The pupil's ellipse, from its edges against the iris; not concentric with it, and often half hidden (as if the iris stood upright)."""
    cx, cy, rx, ry, _ = iris
    luma = P[..., :3] @ LUMA
    dark = seen & (luma < 45)
    pts = []
    for y in range(round(cy - ry), round(cy + ry)):
        for x in range(round(cx - rx), round(cx + rx)):
            if not dark[y, x]:
                continue
            for dx, dy in ((-1, 0), (1, 0), (0, -1), (0, 1)):
                if not dark[y + dy, x + dx] and all(seen[y + dy * k, x + dx * k] and colour[y + dy * k, x + dx * k] for k in (4, 6)):
                    pts.append((x + dx / 2, y + dy / 2))
    return _ellipse(np.stack(_upright(iris, *np.array(pts, np.float64).T), axis=-1))


def _around(iris: tuple[float, ...], pupil: tuple[float, ...]):
    """An iris in its own terms: (angle about the pupil, 0 centre … 1 pupil edge … 2 iris edge), there and back."""
    cx, cy, rx, ry = iris[:4]
    px, py, qx, qy = pupil[:4]

    def edges(c: np.ndarray, s: np.ndarray) -> tuple[np.ndarray, np.ndarray]:
        inner = 1 / np.hypot(c / qx, s / qy)
        ox, oy = (px - cx) / rx, (py - cy) / ry
        a, b, d = (c / rx) ** 2 + (s / ry) ** 2, ox * c / rx + oy * s / ry, ox * ox + oy * oy - 1
        return inner, (-b + np.sqrt(b * b - a * d)) / a

    def to(x: np.ndarray, y: np.ndarray) -> tuple[np.ndarray, np.ndarray]:
        t, far = np.arctan2(y - py, x - px), np.hypot(x - px, y - py)
        inner, outer = edges(np.cos(t), np.sin(t))
        return t, np.where(far < inner, far / inner, 1 + (far - inner) / (outer - inner))

    def back(t: np.ndarray, u: np.ndarray) -> tuple[np.ndarray, np.ndarray]:
        c, s = np.cos(t), np.sin(t)
        inner, outer = edges(c, s)
        far = np.where(u < 1, u * inner, inner + (u - 1) * (outer - inner))
        return px + far * c, py + far * s

    return to, back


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

    best = min((cost(dx, dy, s), dx, dy, s) for s in (0.94, 0.97, 1, 1.03) for dx in range(-16, 17, 2) for dy in range(-10, 34, 2))
    for st, ss in ((1, 0.015), (0.5, 0.0075), (0.25, 0.004)):
        _, bx, by, bs = best
        best = min([best, *((cost(x, y, s), x, y, s) for s in (bs - ss, bs, bs + ss) for x in (bx - st, bx, bx + st) for y in (by - st, by, by + st))])
    return best


def _fit(lid: np.ndarray, a: np.ndarray, c: tuple[float, float], hull: list[tuple[int, int]], room: float = 14) -> np.ndarray:
    """The lid drawn out from the eye's centre so that its outline lies on the plate's (`a`: its alpha)."""
    H, W = a.shape
    turns = np.arange(720) * np.pi / 360
    far = np.arange(0, 200, 0.25)
    x, y = c[0] + np.outer(np.cos(turns), far), c[1] + np.outer(np.sin(turns), far)
    ix, iy = np.clip(np.rint(x), 0, W - 1).astype(int), np.clip(np.rint(y), 0, H - 1).astype(int)
    limit = np.where(_mask(hull, (W, H), room)[iy, ix] > 0.5, far, 0).max(axis=1)

    def edge(alpha: np.ndarray) -> np.ndarray:
        fx, fy = np.clip(x, 0, W - 1.001), np.clip(y, 0, H - 1.001)
        jx, jy = fx.astype(int), fy.astype(int)
        u, v = fx - jx, fy - jy
        val = (alpha[jy, jx] * (1 - u) + alpha[jy, jx + 1] * u) * (1 - v) + (alpha[jy + 1, jx] * (1 - u) + alpha[jy + 1, jx + 1] * u) * v
        out = val < 128
        return np.where(out.any(axis=1), far[out.argmax(axis=1)], np.inf)

    want, have = edge(a), edge(lid[..., 3])
    ok = (want < limit) & (have < limit + room)
    if not ok.any():
        return lid
    ratio = np.where(ok, have / np.where(ok, want, 1), 1.0)
    # One smooth curve round the eye: a notch where the brow crosses the outline is not followed.
    k = np.exp(-0.5 * (np.arange(-24, 25) / 8) ** 2)
    wrap = lambda v: np.convolve(np.r_[v[-24:], v, v[:24]], k / k.sum(), "valid")
    weight = wrap(ok.astype(float))
    ratio = 1 + (wrap((ratio - 1) * ok) / np.maximum(weight, 1e-3)) * np.clip(weight * 2, 0, 1)
    full = np.where(ok, want, np.nan)
    full = np.interp(np.arange(720), np.nonzero(ok)[0], full[ok], period=720)
    yy, xx = np.mgrid[0:H, 0:W].astype(np.float64)
    r, t = np.hypot(xx - c[0], yy - c[1]), (np.arctan2(yy - c[1], xx - c[0]) * 360 / np.pi) % 720
    at = lambda v: np.interp(t, np.arange(721), np.r_[v, v[0]])
    w = np.clip(r / at(full) / 0.95, 0, 1) ** 3
    q = 1 + (at(ratio) - 1) * w
    sx, sy = np.clip(c[0] + (xx - c[0]) * q, 0, W - 1.001), np.clip(c[1] + (yy - c[1]) * q, 0, H - 1.001)
    jx, jy = sx.astype(int), sy.astype(int)
    u, v = (sx - jx)[..., None], (sy - jy)[..., None]
    pre = np.dstack([lid[..., :3] * lid[..., 3:] / 255, lid[..., 3:]])
    out = (pre[jy, jx] * (1 - u) + pre[jy, jx + 1] * u) * (1 - v) + (pre[jy + 1, jx] * (1 - u) + pre[jy + 1, jx + 1] * u) * v
    out[..., :3] *= 255 / np.maximum(out[..., 3:], 1)
    return np.clip(out, 0, 255).astype(np.float32)


def _under_lid(lid: np.ndarray, ball: np.ndarray, hull: list[tuple[int, int]], beside: np.ndarray, cut: float) -> np.ndarray:
    """
    The hole in a half-closed lid, 0..1: the eye's hull, but along the lid as the lid itself runs. There
    the hull is no good: a black pupil meets a black lash and an iris is in shadow, so strips of the lid
    frame's own eye were left over. The lid's edge is where its skin ends, and its dark line (or lash)
    below, as thick as beside the white. That line is carried down to the hole, over what is mixed with
    the eye. Beside what stands in front the hole goes on 8 px (the frame is a few px off there).
    """
    H, W = ball.shape
    inside = (_mask(hull, (W, H)) > 0.5) & ball
    own = np.nonzero(inside.any(axis=0))[0]
    top = inside[:, own].argmax(axis=0)
    light = lid[..., :3] @ LUMA
    start = top.min() - 25
    skin = (start + (light[start : top.min() + 40, own] < 50).argmax(axis=0)).astype(float)
    # From the middle outward: a jump is the eye's outline, not the lid.
    fine = np.zeros(len(own), bool)
    for way in (range(len(own) // 2, len(own)), range(len(own) // 2, -1, -1)):
        last = skin[len(own) // 2]
        for q in way:
            fine[q] = abs(skin[q] - last) < 2.5
            last = skin[q] if fine[q] else last
    white = lid[top, own, 2] > 140
    line = top - skin
    beside_white = white & fine & (line < np.median(line[white & fine]) + 1.5)
    edge = np.where(fine & ~beside_white, skin + np.interp(own, own[beside_white], line[beside_white]), top)
    known = fine | white
    k = np.exp(-0.5 * (np.arange(-6, 7) / 2.5) ** 2)
    edge = np.interp(np.arange(-6, W + 6), own[known], edge[known])
    edge = np.convolve(edge, k / k.sum(), "valid")

    yy = np.arange(H)[:, None]
    hole = np.maximum.accumulate(_mask(hull, (W, H), cut, 0.7)[::-1], axis=0)[::-1]  # open to the top, down to the lower lid
    hole = np.where(beside, _aside(hole, 8), hole) * np.clip(yy - edge + 0.5, 0, 1)
    dark = np.where((yy > edge - 7) & (yy < edge + 1), light, 999).argmin(axis=0)
    under = (yy > dark) & (yy < edge + 3) & (hole.max(axis=0) > 0.5)
    lid[..., :3] = np.where(under[..., None], lid[dark, np.arange(W), :3][None], lid[..., :3])
    return hole.astype(np.float32)


def _bleed(im: np.ndarray, steps: int = 12) -> np.ndarray:
    """The colours of what is opaque, carried on over its edge, one pixel a step."""
    rgb, full = im[..., :3].copy(), im[..., 3] > 100
    for _ in range(steps):
        total, count = np.zeros_like(rgb), np.zeros(full.shape, np.float32)
        for axis, way in ((0, 1), (0, -1), (1, 1), (1, -1)):
            near = np.roll(full, way, axis)
            total += np.roll(rgb, way, axis) * near[..., None]
            count += near
        new = ~full & (count > 0)
        rgb[new] = total[new] / count[new, None]
        full |= new
    return rgb


def _over(top: np.ndarray, under: np.ndarray) -> np.ndarray:
    a = top[..., 3:] / 255
    b = under[..., 3:] / 255
    o = a + b * (1 - a)
    rgb = (top[..., :3] * a + under[..., :3] * b * (1 - a)) / np.maximum(o, 1e-6)
    return np.concatenate([rgb, o * 255], axis=-1)


def _pack(items: list[tuple[str, Image.Image, tuple[int, int, int, int], tuple[int, int]]]) -> tuple[Image.Image, list[dict]]:
    """Every layer at the highest free place, holes too, on the page width and in the order that waste least."""

    def lay(order: list, width: int) -> tuple[int, list[tuple[int, int]]]:
        free = [(PAD, PAD, width, 1 << 20)]
        at = []
        for _, im, _, _ in order:
            w, h = im.width + PAD, im.height + PAD
            y, x = min((y, x) for x, y, x1, y1 in free if x1 - x >= w and y1 - y >= h)
            at.append((x, y))
            cut = set()
            for a, b, c, d in free:
                if x >= c or x + w <= a or y >= d or y + h <= b:
                    cut.add((a, b, c, d))
                else:
                    cut |= {r for r in ((a, b, x, d), (x + w, b, c, d), (a, b, c, y), (a, y + h, c, d)) if r[2] > r[0] and r[3] > r[1]}
            free = [r for r in cut if not any(q != r and q[0] <= r[0] and q[1] <= r[1] and q[2] >= r[2] and q[3] >= r[3] for q in cut)]
        return max(y + im.height + PAD for (_, im, _, _), (_, y) in zip(order, at)), at

    orders = [sorted(items, key=key) for key in (lambda i: (-i[1].height, -i[1].width), lambda i: -i[1].height - i[1].width)]
    widest = max(i[1].width for i in items) + PAD * 2
    pages = [(*lay(order, w), w, order) for order in orders for w in range(widest, 2049, 8)]
    height, at, width, order = min((p for p in pages if p[0] <= 2048), key=lambda p: p[0] * p[2])
    page = Image.new("RGBA", (width, height), (0, 0, 0, 0))
    frames = []
    for (name, im, (sx, sy, sw, sh), src), (px, py) in zip(order, at):
        page.paste(im, (px, py))
        frames.append({"filename": name, "rotated": False, "trimmed": True, "frame": {"x": px, "y": py, "w": sw, "h": sh}, "spriteSourceSize": {"x": sx, "y": sy, "w": sw, "h": sh}, "sourceSize": {"w": src[0], "h": src[1]}})
    return page, frames


def _items(layers: dict[str, np.ndarray], full: float, canvas: tuple[int, int], crop: tuple[int, int, int, int], frame: tuple[int, int], load) -> list:
    """What the atlas holds: every layer twice, and the painted corner frames."""
    items = []
    for suffix, k in (("", full), ("@2", 0.5)):
        size = (round(canvas[0] * k), round(canvas[1] * k))
        for name, arr in layers.items():
            im = Image.fromarray(np.clip(np.rint(arr), 0, 255).astype(np.uint8)).crop(crop)
            im = _premul_resize(im, size) if k != 1 else im
            if name == "plate":
                im = _fade_cut(im)
            t, sss = _trim(im)
            items.append((name + suffix, t, sss, size))
    # The painted corner frames others still read from the `idle` atlas, as v3.py makes them:
    # the scene's sprite, and the friend inside the collection (her face and her blink).
    for name in CORNER:
        im = _fade_cut(_premul_resize(Image.fromarray(load(name)).crop(crop), frame))
        items.append((name, *_trim(im), frame))
    return items


def cut(cid: str, src_root: str, public_root: str, more: dict[str, str] | None = None) -> dict:
    """A friend's layers at the size of the source, where they lie, and how her frames are cropped. `more`: other lids, name -> file."""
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
    white = spec.get("white", (185, 180, 180))

    front = np.zeros((H, W), np.float32)
    if isinstance(spec["front"], list):
        im = Image.new("L", (W, H), 0)
        ImageDraw.Draw(im).polygon(spec["front"], fill=255)
        front = np.array(im.filter(ImageFilter.GaussianBlur(1))).astype(np.float32) / 255
    elif spec["front"]:
        front = np.array(Image.fromarray((FRONT[spec["front"]](r, g, b) * 255).astype(np.uint8)).filter(ImageFilter.MinFilter(5)).filter(ImageFilter.MaxFilter(11)).filter(ImageFilter.GaussianBlur(1))).astype(np.float32) / 255

    beside = _aside(front, 6) > 0.5

    def eyeball(Q: np.ndarray) -> np.ndarray:
        """White or iris, and the pupil where it reaches the edge of what is seen."""
        r, g, b = Q[..., 0], Q[..., 1], Q[..., 2]
        return (Q[..., 3] > 200) & (front < 0.5) & (((r > white[0]) & (g > white[1]) & (b > white[2]) & (r - b < 55)) | tint(r, g, b) | (Q[..., :3].max(axis=-1) < spec.get("pupil", 0)))

    def opening_hull(px: np.ndarray, eye: dict) -> list[tuple[int, int]]:
        x0, y0, x1, y1 = eye["box"]
        inside = np.zeros((H, W), bool)
        inside[y0:y1, x0:x1] = px[y0:y1, x0:x1]
        return _hull(np.argwhere(np.logical_or.reduce([_blob(inside, seed) for seed in eye["seeds"]]))[:, ::-1])

    opening_px = eyeball(P)
    reach, edge = spec["reach"], spec["ring"]
    yy, xx = np.mgrid[0:H, 0:W].astype(np.float32)
    clean = P.copy()
    layers: dict[str, np.ndarray] = {}
    rig_eyes = {}
    for k, eye in spec["eyes"].items():
        hull = opening_hull(opening_px, eye)
        opening = _mask(hull, (W, H)) > 0.5
        iris = _iris(P, opening, hull, tell, white[2] + 10, spec["tilted"])
        cx, cy, rx, ry = iris[:4]
        lx, ly = _upright(iris, xx, yy)
        ring = np.hypot((lx - cx) / rx, (ly - cy) / ry)
        off = (ring - 1) * min(rx, ry)  # px outside the iris edge

        # The white under the iris: the white's own soft shading, continued (quadratic fit).
        known = (_mask(hull, (W, H), 0, 2.0) > 0.97) & (off > 6) & (r > 200)
        u, v = (xx - cx) / 50, (yy - cy) / 50
        basis = np.stack([np.ones_like(u), u, v, u * u, u * v, v * v], axis=-1)
        fill = np.zeros((H, W, 3), np.float32)
        for c in range(3):
            fill[..., c] = np.clip(basis @ np.linalg.lstsq(basis[known], P[..., c][known], rcond=None)[0], *np.percentile(P[..., c][known], (2, 98)))
        patch = np.clip((9 - off) / 5, 0, 1) * np.clip(_mask(hull, (W, H), 2.5, 0.8), 0, 1)
        clean[..., :3] = clean[..., :3] * (1 - patch[..., None]) + fill * patch[..., None]

        # The iris: its own pixels where they show, more of its ring where a lid hides it.
        shown = _mask(hull, (W, H), 0, 0) * np.clip(1 - (_mask(hull, (W, H), 0, 0) < 0.999), 0, 1)
        shown = np.array(Image.fromarray((shown * 255).astype(np.uint8)).filter(ImageFilter.MinFilter(spec["clear"])).filter(ImageFilter.GaussianBlur(0.8))).astype(np.float32) / 255
        shown[beside] = 0  # the outline of what stands in front is not hers
        # A hidden pixel takes the nearest visible one as far out between pupil and iris edge (never the highlight).
        lit = Image.fromarray((((tell > 110) & (off < -4)) * 255).astype(np.uint8)).filter(ImageFilter.MaxFilter(5))
        usable = (shown > 0.6) & (np.array(lit) == 0) & (off < -min(1.4, edge))
        to, back = _around(iris, _pupil(P, (shown > 0.6) & (off < -4), iris, tint(r, g, b)))
        other = P[..., :3].copy()
        hy, hx = np.nonzero(~usable & (off < 4))
        turn, out = to(lx[hy, hx], ly[hy, hx])
        out = np.minimum(out, 2 - edge / min(rx, ry))
        # From both ways round, the nearer one counting for more: no step where they meet.
        colour, weight = np.zeros((len(hy), 3)), np.zeros(len(hy))
        for way in (-1, 1):
            todo = np.ones(len(hy), bool)
            for step in range(1, 91):
                qx, qy = _upright(iris, *back(turn[todo] + way * step * np.pi / 90, out[todo]), -1)
                jx, jy = np.clip(np.rint(qx), 0, W - 1).astype(int), np.clip(np.rint(qy), 0, H - 1).astype(int)
                hit = np.zeros(len(hy), bool)
                hit[todo] = usable[jy, jx]
                colour[hit] += P[jy, jx, :3][hit[todo]] / step**2
                weight[hit] += 1 / step**2
                todo &= ~hit
        found = weight > 0
        other[hy[found], hx[found]] = colour[found] / weight[found, None]
        soft = np.array(Image.fromarray(np.clip(other, 0, 255).astype(np.uint8)).filter(ImageFilter.GaussianBlur(0.8))).astype(np.float32)
        own = np.clip((shown[..., None] - 0.6) / 0.4, 0, 1)  # nothing of the lid's shadow
        rgb = P[..., :3] * own + soft * (1 - own)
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
        shade = np.clip(1 - (P[..., :3] @ LUMA + 4) / (bare + 4), 0, 0.85) * _mask(hull, (W, H), 1, 0.5) * (1 - _mask(hull, (W, H), 0, 3.0) ** 8) * np.clip((-1 - off) / 3, 0, 1) * ~beside
        shade = np.array(Image.fromarray((shade * 255).astype(np.uint8)).filter(ImageFilter.GaussianBlur(0.6))).astype(np.float32)
        layers[f"rim-{k}"] = _over(rim, np.dstack([np.zeros((H, W, 3), np.float32), shade]))

        hx, hy = float(np.mean([p[0] for p in hull])), float(np.mean([p[1] for p in hull]))
        for n in [*LIDS, *(more or {})]:
            F = Image.fromarray(_floor_alpha(np.array(Image.open(more[n]).convert("RGBA"))) if more and n in more else load(n))
            socket = eye.get("socket", hull)
            box = eye["box"] if socket is hull else (min(p[0] for p in socket) - 24, min(p[1] for p in socket) - 24, max(p[0] for p in socket) + 24, max(p[1] for p in socket) + 24)
            res, dx, dy, s = _register(P, F, socket, box, spec["skin"])
            lid = np.array(_warp(F.convert("RGBa"), dx, dy, s, (hx, hy)).convert("RGBA")).astype(np.float32)
            if spec.get("fit"):
                lid = _fit(lid, a, (hx, hy), hull)
            cover = _mask(socket, (W, H), spec["lid"], 1.6)
            if spec["lash"]:
                outer = xx < min(q[0] for q in hull) + 12 if k == "l" else xx > max(q[0] for q in hull) - 12
                ink = outer & (lid[..., :3] @ LUMA < 80) & (lid[..., 3] > 200) & (_mask(hull, (W, H), spec["lash"]) > 0.5)
                lash = Image.fromarray((ink * 255).astype(np.uint8)).filter(ImageFilter.MaxFilter(5)).filter(ImageFilter.GaussianBlur(1))
                cover = np.maximum(cover, np.array(lash).astype(np.float32) / 255)
            cover *= 1 - front
            if spec["look"] and n in ("idle-03", "idle-05"):
                # What stands in front is a few px off in a lid frame: look clear of it.
                ball = eyeball(lid) & ~beside
                cover *= 1 - _under_lid(lid, ball, opening_hull(ball, eye), beside, spec["cut"])
            # Its soft outer pixels keep the lid's own colour.
            lid[..., :3] = _bleed(lid)
            lid[..., 3] = cover * a
            layers[f"{n}-{k}"] = lid
            print(f"{cid} {n} {k}: shift {dx:+.2f},{dy:+.2f} px, scale {s:.3f}, residual {res:.1f}")
        xs = [p[0] for p in hull]
        rig_eyes[k] = {"width": max(xs) - min(xs), "iris": [round(cx - ux0, 1), round(cy - uy0, 1)]}
        # Where the white ends at her outline nothing covers an iris that goes on: it narrows there.
        gone = np.nonzero(a[round(cy), round(cx + rx) : max(xs) + 8] < 200)[0]
        if len(gone):
            rig_eyes[k]["edge"] = [round(float(rx), 1), round(float(rx + gone[0] - 2.5), 1)]
        print(f"{cid} iris {k}: centre {cx:.1f},{cy:.1f} radii {rx:.1f},{ry:.1f}, opening {max(xs) - min(xs)} px wide")

    clean[..., 3] = a
    layers = {"plate": clean, **layers}
    # At rest the layers are the painting: compare before anything is scaled.
    rest = clean
    for k in spec["eyes"]:
        rest = _over(layers[f"rim-{k}"], _over(layers[f"iris-{k}"], rest))
    err = np.abs(rest[..., :3] - P[..., :3]).mean(axis=-1) * (a > 0)
    print(f"{cid}: layers at rest vs idle-00: max {err.max():.0f}/255, pixels off by > 12: {(err > 12).sum()} of {(a > 0).sum()}")
    return {"layers": layers, "eyes": rig_eyes, "rest": rest, "canvas": canvas, "crop": (ux0, uy0, ux1, H), "frame": frame, "load": load, "idle": entry["decodedBytes"]["idle"]}


def build(cid: str, src_root: str, public_root: str, review: str | None) -> None:
    c = cut(cid, src_root, public_root)
    layers, canvas, crop, frame, idle = c["layers"], c["canvas"], c["crop"], c["frame"], c["idle"]
    # The full-size layers are as large as fits the memory of the painted idle frames they replace.
    full = 1.0
    while True:
        page, frames = _pack(_items(layers, full, canvas, crop, frame, c["load"]))
        if page.width * page.height * 4 <= idle:
            break
        full -= 0.01
    out = os.path.join(public_root, "assets", "characters", cid, "puppet")
    kb = _save_webp(page, os.path.join(out, "puppet-0.webp"), QUALITY, 90) / 1024
    sp = RIGS[cid]["spine"]
    rig = {
        "canvas": list(canvas),
        "frame": list(frame),
        "spine": {"x": sp["x"] - crop[0], "chest": sp["chest"] - crop[1], "chin": sp["chin"] - crop[1]},
        "eyes": c["eyes"],
        "decodedBytes": page.width * page.height * 4,
    }
    texture = {"image": "puppet-0.webp", "format": "RGBA8888", "size": {"w": page.width, "h": page.height}, "scale": 1, "frames": frames, "rig": rig}
    with open(os.path.join(out, "puppet.json"), "w") as fh:
        json.dump({"textures": [texture], "meta": {"app": "tools/art/puppet.py", "version": "1"}}, fh, separators=(",", ":"))
    print(f"{cid}: {page.width}x{page.height}, {rig['decodedBytes'] / 2**20:.2f} MiB decoded, full layers at {full:.2f} (idle atlas {idle / 2**20:.2f}), {kb:.0f} KB")
    if review:
        Image.fromarray(np.clip(c["rest"], 0, 255).astype(np.uint8)).save(os.path.join(review, f"{cid}-rest.png"))
        Image.fromarray(np.clip(layers["plate"], 0, 255).astype(np.uint8)).save(os.path.join(review, f"{cid}-clean.png"))
        page.save(os.path.join(review, f"{cid}-page.png"))


if __name__ == "__main__":
    root = os.path.normpath(os.path.join(os.path.dirname(os.path.abspath(__file__)), "..", ".."))
    build(sys.argv[2] if len(sys.argv) > 2 else "bill", sys.argv[1] if len(sys.argv) > 1 else os.path.join(root, "art", "source"), os.path.join(root, "public"), sys.argv[3] if len(sys.argv) > 3 else None)
