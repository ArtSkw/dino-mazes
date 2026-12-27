"""
The puppet's sheet with one arm as pieces of its own (src/game/arm.ts): the friend greets with the body she
stands with, never with another painting of it.

Cut from the plate itself: the upper arm, the forearm with the resting hand. Painted to match (Astra, as
edits of the plate): the body behind the arm, a forearm with an open hand, one with a scratching hand, the
open mouth. At rest the pieces lie where they were, and the whole is the plate.

A limb (Giganto) is simpler: his upper arm is one mass with the body and stays; the forearm with its paw is the
plate's own, cut out along its outline, and only what lies behind it is painted.

  python3 tools/art/arm.py <art/source> [review folder] [rocky|giganto]

Reads character-<id>-v3 and greeting/<id>; writes public/assets/characters/<id>/arm/arm.json (the puppet's
multiatlas, puppet.py, with `rig.arm` and `rig.mouth`) and arm-0.webp. Coordinates below: px on the 1254 px source.
"""
from __future__ import annotations

import json
import os
import sys

import numpy as np
from PIL import Image, ImageDraw, ImageFilter

from puppet import QUALITY, RIGS, _items, _over, _pack, cut
from v3 import _floor_alpha, _premul_resize, _save_webp

# `upper`, `rest`: the joints on the plate; `seam`: where the upper arm meets the body; `over`: the forearm's upper edge
# where it lies on the upper arm; `hand`: its outline where it lies on the body. Elsewhere the plate's own edge cuts them.
ARMS = {
    "rocky": {
        "upper": {"from": (547.3, 983), "to": (364.7, 1177.3), "out": (94, 32), "half": (32, 32)},
        "rest": {"from": (364.7, 1177.3), "to": (571.7, 1112), "out": (32, 16), "half": (34, 98), "wrist": 68, "knuckles": 130},
        "open": {"from": (627, 1000), "to": (627, 620), "out": (32, 8), "half": (140, 128), "wrist": 170, "knuckles": 285},
        "scratch": {"from": (627, 1000), "to": (627, 640), "out": (32, 40), "half": (48, 234), "wrist": 170, "behind": 120},
        "seam": [(604, 905), (602.7, 916), (598, 933), (589, 950), (585, 962), (578, 973), (571, 987), (566, 997), (559, 1007), (551, 1022), (540, 1040), (524, 1062)],
        "over": [(340, 1172), (350, 1160), (358.5, 1155), (373, 1148), (397, 1139), (420, 1132), (440, 1125), (456, 1118)],
        "hand": [(456, 1118), (473, 1112), (490, 1108), (507, 1106.5), (523, 1107), (537, 1109), (550, 1114), (563.5, 1122), (575, 1133), (583.5, 1145), (588.5, 1158), (590, 1171.5), (587.5, 1185), (580, 1196), (570, 1202), (560, 1203.5), (547, 1201), (535, 1194), (532.5, 1197), (531.5, 1204), (526.5, 1214), (516.5, 1222.5), (505, 1226), (493, 1224), (482, 1216), (470, 1210)],
        # The body's side the arm was in front of, from the neck to the bottom edge: painted without it.
        "side": [(300, 880), (640, 880), (640, 960), (612, 1040), (618, 1100), (640, 1130), (640, 1254), (300, 1254)],
        # Clean stretch of the upper arm its hidden end continues (share of its length).
        "skin": (0.28, 0.57),
        "outline": 5,
    },
}
MOUTHS = {
    # The upper lip from left to right, and how far down the open jaw reaches.
    "rocky": {"lip": [(531, 672), (560, 690), (600, 700), (650, 700), (700, 684), (742, 655)], "bottom": 772, "jaw": [(520, 660), (745, 640), (748, 655), (722, 692), (706, 725), (690, 752), (668, 774), (625, 774), (600, 752), (560, 752)]},
}


FINE = 3
LIMBS = {
    # `edge`: the forearm's outline from the crook of the elbow over the back of the paw, round the claws and back under it
    # to the elbow; `crook`: where it is grown to the upper arm, faded. `ribs`: cross-sections from the elbow to the claws,
    # a point outside the upper edge and one outside the lower; at the wrist they fan out from the crook of the paw.
    "giganto": {
        # The middle of its round end, so that the end turns on the spot.
        "elbow": (387.5, 1096),
        "fold": [(364, 1090), (368, 1074), (374, 1063), (381, 1055), (388.5, 1047.2), (396, 1041.6), (405, 1036.6), (415, 1032.6), (424, 1028.8)],
        "edge": [(427, 1027.4), (440, 1020.5), (460, 1008), (480, 995), (500, 982.5), (520, 973.5), (545, 968.5), (565, 971), (585, 979), (600, 990), (612, 1003), (630, 1018), (645, 1037), (655, 1057), (658.5, 1075), (653, 1088), (653, 1096), (646, 1117), (633, 1131), (618, 1140.5), (609, 1136), (607, 1121), (606, 1112), (604.5, 1121), (600, 1129), (586, 1142), (574, 1148), (566, 1141), (560, 1123), (557, 1107), (545, 1103), (537.5, 1090), (533.5, 1068), (522, 1059), (519.5, 1054), (505, 1067), (480, 1091), (455, 1109), (430, 1125), (405, 1139), (385, 1145), (365, 1138), (350, 1122), (340, 1096), (337, 1066)],
        "crook": [(337, 1066), (346, 1077), (355, 1085), (364, 1090)],
        # On the belly's side of `x` the painted-in part is as wide as this, so that its lines meet the plate's.
        "behind": {"x": 432, "area": [(400, 1010), (420, 985), (440, 940), (500, 950), (560, 945), (640, 970), (690, 1040), (690, 1110), (650, 1170), (560, 1180), (420, 1175), (400, 1150)]},
        # Belly seen between the claws.
        "gap": [(606.2, 1117), (606.9, 1120), (607.5, 1125), (608.5, 1130), (610.3, 1135), (613, 1139.7), (616, 1144), (580, 1150), (592, 1140.3), (594.6, 1135.3), (597.7, 1130.3), (600.9, 1125.3), (603.9, 1120.3)],
        "ribs": [(307, 1075, 387, 1174), (330, 1059, 398, 1158), (355, 1042, 422, 1142), (380, 1026, 446, 1125), (414, 1024, 470, 1106), (439, 1007, 494, 1086), (468, 992, 506, 1068), (496, 977, 513, 1063), (520, 966, 518, 1062), (546, 961, 520, 1063), (572, 964, 522, 1065), (597, 976, 525, 1069), (620, 997, 527, 1075), (640, 1016, 529, 1084), (656, 1036, 531, 1098), (667, 1060, 538, 1111), (669, 1084, 548, 1119), (663, 1109, 552, 1136), (651, 1133, 559, 1152), (637, 1157, 569, 1167)],
        "wrist": (6, 13),
        "knuckles": (13, 19),
        # The shoulder heaves: this soft oval of the plate rises (its reach to the sides, up and down), the whole elbow with it.
        "heave": {"at": (375, 1060), "r": (165, 310, 190)},
    },
}


def _curve(points: list[tuple[float, float]], k: int = 8) -> list[tuple[float, float]]:
    """A smooth line through the points (Catmull-Rom)."""
    p = [points[0], *points, points[-1]]
    out = []
    for a, b, c, d in zip(p, p[1:], p[2:], p[3:]):
        for i in range(k):
            t = i / k
            out.append(tuple(0.5 * (2 * b[j] + (c[j] - a[j]) * t + (2 * a[j] - 5 * b[j] + 4 * c[j] - d[j]) * t * t + (3 * b[j] - a[j] - 3 * c[j] + d[j]) * t**3) for j in (0, 1)))
    return [*out, points[-1]]


def _fill(points: list[tuple[float, float]], size: tuple[int, int]) -> np.ndarray:
    im = Image.new("L", (size[0] * 4, size[1] * 4), 0)
    ImageDraw.Draw(im).polygon([(x * 4 + 2, y * 4 + 2) for x, y in points], fill=255)
    return np.array(im.resize(size, Image.BOX)).astype(np.float32) / 255


def _soft(m: np.ndarray, grow: int, blur: float) -> np.ndarray:
    im = Image.fromarray(np.clip(m * 255, 0, 255).astype(np.uint8))
    if grow:
        im = im.filter(ImageFilter.MaxFilter(grow * 2 + 1) if grow > 0 else ImageFilter.MinFilter(-grow * 2 + 1))
    return np.array(im.filter(ImageFilter.GaussianBlur(blur))).astype(np.float32) / 255


def _with(px: np.ndarray, alpha: np.ndarray) -> np.ndarray:
    return np.dstack([px[..., :3], px[..., 3] * alpha])


def _mix(under: np.ndarray, top: np.ndarray, m: np.ndarray) -> np.ndarray:
    """From one picture to another, on premultiplied colour."""
    a = under[..., 3] * (1 - m) + top[..., 3] * m
    rgb = under[..., :3] * (under[..., 3] * (1 - m))[..., None] + top[..., :3] * (top[..., 3] * m)[..., None]
    return np.dstack([rgb / np.maximum(a, 1e-3)[..., None], a])


def _along(piece: dict, xx: np.ndarray, yy: np.ndarray) -> tuple[np.ndarray, np.ndarray, float]:
    (x0, y0), (x1, y1) = piece["from"], piece["to"]
    L = float(np.hypot(x1 - x0, y1 - y0))
    c, s = (x1 - x0) / L, (y1 - y0) / L
    return (xx - x0) * c + (yy - y0) * s, -(xx - x0) * s + (yy - y0) * c, L


def _tube(P: np.ndarray, spec: dict) -> tuple[np.ndarray, np.ndarray, np.ndarray]:
    """The whole upper arm as a tube with a round end: its clean stretch carried on under the forearm, between the
    edges the plate shows. Also: how far along each pixel lies, and how far from the skin's edge."""
    H, W = P.shape[:2]
    yy, xx = np.mgrid[0:H, 0:W].astype(np.float32)
    piece = spec["upper"]
    t, n, L = _along(piece, xx, yy)
    pm = np.dstack([P[..., :3] * P[..., 3:] / 255, P[..., 3]])
    (x0, y0), (x1, y1) = piece["from"], piece["to"]
    c, s = (x1 - x0) / L, (y1 - y0) / L

    def sample(ts: np.ndarray, ns: np.ndarray) -> np.ndarray:
        px, py = x0 + c * ts - s * ns, y0 + s * ts + c * ns
        j, k = px.astype(int), py.astype(int)
        u, v = (px - j)[..., None], (py - k)[..., None]
        return (pm[k, j] * (1 - u) + pm[k, j + 1] * u) * (1 - v) + (pm[k + 1, j] * (1 - u) + pm[k + 1, j + 1] * u) * v

    # Its edges (n), px by px while they are seen; then straight on.
    steps = np.arange(0, 45, 0.25)
    edge = lambda t0, way: way * steps[np.argmax(sample(np.full(len(steps), float(t0)), way * steps)[:, 3] < 128)]
    seen = np.arange(*(int(v * L) for v in spec["skin"]))
    lo_fit = np.polyfit(seen[-50:], [edge(q, -1) for q in seen[-50:]], 1)
    far = np.arange(seen[0], int(L * 0.88))
    hi = np.array([edge(q, 1) for q in far])
    lo = np.array([edge(q, -1) if q <= seen[-1] else np.polyval(lo_fit, q) for q in far])
    mid, half = (np.interp(np.minimum(t, far[-1]), far, v) for v in ((hi + lo) / 2, (hi - lo) / 2))
    # The skin across it, averaged along the clean stretch: 0 is the middle, 1 the edge.
    at_ = np.linspace(-1.15, 1.15, 161)
    prof = np.mean([sample(np.full(len(at_), float(q)), (hi[i] + lo[i]) / 2 + at_ * (hi[i] - lo[i]) / 2) for i, q in enumerate(seen)], axis=0)
    prof[np.abs(at_) > 1.08] = 0
    skin = lambda d: np.stack([np.interp(d, at_, prof[:, i]) for i in range(4)], axis=-1)
    d = (n - mid) / half
    past = np.maximum(t - L, 0) / half
    rho = np.hypot(past, d)
    side = (0.5 + 0.5 * d / np.maximum(rho, 1e-3))[..., None]
    out = np.where((past > 0)[..., None], skin(-rho) * (1 - side) + skin(rho) * side, skin(d))
    return np.dstack([out[..., :3] * 255 / np.maximum(out[..., 3:], 1e-3), out[..., 3]]), t, (1 - rho) * half


def pieces(cid: str, plate: np.ndarray, src_root: str) -> tuple[dict[str, np.ndarray], np.ndarray, dict]:
    """The arm's layers, the body without it, and the arm's rig (source px)."""
    spec = ARMS[cid]
    folder = os.path.join(src_root, "greeting", cid)
    load = lambda n: _floor_alpha(np.array(Image.open(os.path.join(folder, f"{n}.png")).convert("RGBA"))).astype(np.float32)
    H, W = plate.shape[:2]
    _, xx = np.mgrid[0:H, 0:W].astype(np.float32)
    over, hand, seam = _curve(spec["over"]), _curve(spec["hand"]), _curve(spec["seam"])
    # Beyond the plate's own edge the polygons run free, below and to the left of everything.
    fore = _fill([*over, *hand, (470, 1230), (300, 1230), (300, 1172)], (W, H))
    arm = _fill([(560, 890), *seam, *reversed(over), (300, 1172), (300, 1000)], (W, H))
    # The hand's own edge against the cream belly (the painted light round it stays behind).
    b = plate[..., 2]
    on_belly = np.clip((xx - 540) / 8, 0, 1)
    fore = fore * (1 - on_belly * np.clip((b - 135) / 40, 0, 1))
    rest = _with(plate, fore)
    # Under the forearm the upper arm goes on; what is seen of it stays the plate's.
    L = float(np.hypot(*np.subtract(spec["upper"]["to"], spec["upper"]["from"])))
    tube, t, deep = _tube(plate, spec)
    end = tube.copy()
    end[..., 3] *= t > spec["skin"][1] * L
    # Not the forearm's own outline, which the plate paints on it.
    upper = _mix(end, plate, arm * (1 - _soft(fore, 6, 1.5) * np.clip((t - spec["skin"][1] * L) / 6, 0, 1)))
    # Its skin without the outline, over the elbow: soft at both ends.
    core = _with(tube, np.clip((deep - spec["outline"]) / 3, 0, 1) * np.clip((t - (L - 62)) / 24, 0, 1) * np.clip((L + 6 - t) / 12, 0, 1))
    body = _mix(plate, load("armless"), _soft(_fill(spec["side"], (W, H)), 0, 5))
    out = {"arm-upper": upper, "arm-core": core, "arm-rest": rest}
    rig = {"upper": spec["upper"], "core": {"from": tuple(spec["upper"]["from"][i] + (spec["upper"]["to"][i] - spec["upper"]["from"][i]) * (1 - 64 / L) for i in (0, 1)), "to": spec["upper"]["to"], "out": (0, 8), "half": (28, 28)}, "hands": {"rest": spec["rest"]}}
    for name in ("open", "scratch"):
        if os.path.exists(os.path.join(folder, f"{name}.png")):
            out[f"arm-{name}"] = load(name)
            rig["hands"][name] = spec[name]
    return out, body, rig


def _snap(points: list[tuple[float, float]], plate: np.ndarray) -> list[tuple[float, float]]:
    """A line drawn by hand along an outline, moved to the painted outline's outer edge: across it, where the dark line ends."""
    p = np.array(points)
    d = np.gradient(p, axis=0)
    n = np.stack([d[:, 1], -d[:, 0]], axis=1) / np.maximum(np.hypot(d[:, 0], d[:, 1]), 1e-6)[:, None]
    light = plate[..., :3].max(axis=-1)
    ts = np.arange(-7, 9.01, 0.25)
    off = []
    for q, m in zip(p, n):
        xy = q + ts[:, None] * m
        j, k = np.floor(xy[:, 0]).astype(int), np.floor(xy[:, 1]).astype(int)
        u, v = xy[:, 0] - j, xy[:, 1] - k
        row = (light[k, j] * (1 - u) + light[k, j + 1] * u) * (1 - v) + (light[k + 1, j] * (1 - u) + light[k + 1, j + 1] * u) * v
        i = int(np.argmin(row[: len(ts) - 12]))
        level = (row[i] + row[min(i + 20, len(ts) - 1)]) / 2
        over = np.nonzero(row[i:] > level)[0]
        off.append(ts[i + over[0]] if len(over) else np.nan)
    off = np.array(off)
    # One odd reading (a corner, a claw's root) does not move the line.
    mid = np.array([np.nanmedian(off[max(0, i - 4) : i + 5]) for i in range(len(off))])
    off = np.where(np.isfinite(off) & (np.abs(off - mid) < 1.5), off, mid)
    return [tuple(q) for q in p + (off - 0.3)[:, None] * n]


def _match(under: np.ndarray, plate: np.ndarray, hole: np.ndarray) -> np.ndarray:
    """The painted-in picture in the plate's own colours: evenly corrected by what differs round the hole."""
    known = (1 - _soft(hole, 5, 0.1)) * (plate[..., 3] > 250) * (under[..., 3] > 250)
    # Only flat skin tells the tint: not lines that moved a little.
    off = plate[..., :3] - under[..., :3]
    known = known * (np.abs(off).max(axis=-1) < 45)
    bell = np.exp(-0.5 * (np.arange(-78, 79) / 26.0) ** 2)
    line = lambda v: np.convolve(v, bell / bell.sum(), "same")
    blur = lambda a: np.apply_along_axis(line, 0, np.apply_along_axis(line, 1, a.astype(np.float64)))
    # Cream learns from cream, green from green.
    cream = lambda p: (p[..., 0] > p[..., 1] * 1.12).astype(np.float32)
    out = under.copy()
    for kind in (cream(under), 1 - cream(under)):
        w = known * kind
        den = blur(w)
        for i in range(3):
            tint = blur(off[..., i] * w) / np.maximum(den, 1e-4)
            far = float((off[..., i] * w).sum() / max(w.sum(), 1))
            sure = np.clip(den / 0.02, 0, 1)
            out[..., i] += kind * (tint * sure + far * (1 - sure))
    out[..., :3] = np.clip(out[..., :3], 0, 255)
    return out


def limb(cid: str, plate: np.ndarray, src_root: str) -> tuple[np.ndarray, np.ndarray, dict]:
    """The plate's own forearm, the body without it, and its rig (source px)."""
    spec = LIMBS[cid]
    H, W = plate.shape[:2]
    under = _floor_alpha(np.array(Image.open(os.path.join(src_root, "greeting", cid, "armless.png")).convert("RGBA"))).astype(np.float32)
    shape = _fill([*_curve(spec["fold"], 6), *_snap(_curve(spec["edge"], 10), plate), *_curve(spec["crook"], 6)[1:]], (W, H))
    # Where the claws all but touch, the gap itself is the edge.
    x0, x1 = spec["gap"][0][0], spec["gap"][5][0]
    shape = np.maximum(shape, _fill([(x0 - 14, 1105), (x1 + 6, 1105), (x1 + 6, 1130), (x1, 1138), (x0, 1132), (x0 - 14, 1132)], (W, H)))
    under = _match(under, plate, shape)
    yy, xx = np.mgrid[0:H, 0:W].astype(np.float32)
    # The folds of the elbow stay the plate's.
    wide = _soft(_fill(_curve(spec["behind"]["area"]), (W, H)), 0, 6) * np.clip((xx - spec["behind"]["x"]) / 8 + 0.5, 0, 1)
    body = _mix(plate, under, np.maximum(_soft(shape, 7, 3), wide))
    shape = shape * (1 - _fill(spec["gap"], (W, H)))
    # Grown to the upper arm in the crook of the elbow: no edge there.
    ex, ey = spec["elbow"]
    turn = np.degrees(np.arctan2(yy - ey, xx - ex))
    inner = np.clip((np.hypot(xx - ex, yy - ey) - 60) / 10, 0, 1)
    ang = np.where(turn < 0, turn + 360, turn)  # 180 is left, 270 is up
    grown = np.clip((ang - 160) / 30, 0, 1) * np.clip((262 - ang) / 30, 0, 1) * (1 - inner)
    crook = np.clip((np.hypot(xx - ex, yy - ey) - 20) / 22, 0, 1)
    cutout = shape * (1 - grown * crook)
    # Close cross-sections, or the wrist breaks into steps when it unfolds.
    up, down = _curve([r[:2] for r in spec["ribs"]], FINE), _curve([r[2:] for r in spec["ribs"]], FINE)
    rig = {"elbow": spec["elbow"], "ribs": [(*u, *d) for u, d in zip(up, down)], "wrist": [v * FINE for v in spec["wrist"]], "knuckles": [v * FINE for v in spec["knuckles"]], "heave": spec["heave"]}
    return _with(plate, cutout), body, rig


def mouth(cid: str, plate: np.ndarray, src_root: str) -> tuple[np.ndarray, dict]:
    """The open mouth, from the upper lip down: it opens by growing from the lip (Puppet)."""
    spec = MOUTHS[cid]
    H, W = plate.shape[:2]
    yy, xx = np.mgrid[0:H, 0:W].astype(np.float32)
    im = _floor_alpha(np.array(Image.open(os.path.join(src_root, "greeting", cid, "mouth.png")).convert("RGBA"))).astype(np.float32)
    lip = _curve(spec["lip"])
    xs, ys = [p[0] for p in lip], [p[1] for p in lip]
    line = np.interp(xx, xs, ys)
    y1 = spec["bottom"]
    # Only what changes, softly into the plate.
    diff = np.abs(np.dstack([im[..., :3] * im[..., 3:] / 255, im[..., 3]]) - np.dstack([plate[..., :3] * plate[..., 3:] / 255, plate[..., 3]])).max(axis=-1)
    m = (diff > 14) & (yy > line - 6) & (yy < y1) & (xx > xs[0] - 6) & (xx < xs[-1] + 6)
    m = _soft(_soft(m.astype(np.float32), 5, 0.1), -3, 1.5) * _soft(_fill(spec["jaw"], (W, H)), 0, 3)
    rig = {"x": [xs[0] - 8, xs[-1] + 8], "lip": [round(float(np.interp(x, xs, ys)) - 6, 1) for x in np.linspace(xs[0] - 8, xs[-1] + 8, 11)], "bottom": y1 + 6}
    return _with(im, m), rig


def _cell(piece: dict) -> tuple[float, float, float, float]:
    """The upright box round a piece's strip."""
    (x0, y0), (x1, y1) = piece["from"], piece["to"]
    L = float(np.hypot(x1 - x0, y1 - y0))
    c, s = (x1 - x0) / L, (y1 - y0) / L
    pts = [(x0 + c * t - s * n, y0 + s * t + c * n) for t in (-piece["out"][0], L + piece["out"][1]) for n in (-piece["half"][0], piece["half"][1])]
    return min(p[0] for p in pts), min(p[1] for p in pts), max(p[0] for p in pts), max(p[1] for p in pts)


def _loose(name: str, arr: np.ndarray, box: tuple[float, float, float, float], canvas: tuple[int, int], origin: tuple[int, int]) -> list:
    """A piece in the sheet, full and half size, with all of its box, so its strip never reads a neighbour."""
    x0, y0 = (int(np.floor((box[i] - origin[i]) / 2)) * 2 - 2 for i in (0, 1))
    x1, y1 = (int(np.ceil((box[i + 2] - origin[i]) / 2)) * 2 + 2 for i in (0, 1))
    im = Image.fromarray(np.clip(np.rint(arr), 0, 255).astype(np.uint8)).crop((x0 + origin[0], y0 + origin[1], x1 + origin[0], y1 + origin[1]))
    w, h = x1 - x0, y1 - y0
    return [(name, im, (x0, y0, w, h), canvas), (f"{name}@2", _premul_resize(im, (w // 2, h // 2)), (x0 // 2, y0 // 2, w // 2, h // 2), (round(canvas[0] / 2), round(canvas[1] / 2)))]


def build(cid: str, src_root: str, public_root: str, review: str | None) -> None:
    c = cut(cid, src_root, public_root)
    layers, canvas, (ux0, uy0, _, _), frame = c["layers"], c["canvas"], c["crop"], c["frame"]
    if cid in LIMBS:
        build_limb(cid, c, src_root, public_root, review)
        return
    limbs, body, arm = pieces(cid, layers["plate"], src_root)
    lips, gape = mouth(cid, body, src_root)
    # The painted corner frames others read from this sheet stay whole (puppet.py).
    items = _items({**layers, "plate": body}, 1.0, canvas, c["crop"], frame, c["load"])
    boxes = {"arm-upper": _cell(arm["upper"]), "arm-core": _cell(arm["core"]), **{f"arm-{k}": _cell(v) for k, v in arm["hands"].items()}, "mouth": (gape["x"][0], min(gape["lip"]), gape["x"][1], gape["bottom"])}
    for name, arr in {**limbs, "mouth": lips}.items():
        items += _loose(name, arr, boxes[name], canvas, (ux0, uy0))
    page, frames = _pack(items)
    move = lambda p: {k: ([round(v[0] - ux0, 1), round(v[1] - uy0, 1)] if k in ("from", "to") else list(v) if isinstance(v, tuple) else v) for k, v in p.items()}
    sp = RIGS[cid]["spine"]
    rig = {
        "canvas": list(canvas),
        "frame": list(frame),
        "spine": {"x": sp["x"] - ux0, "chest": sp["chest"] - uy0, "chin": sp["chin"] - uy0},
        "eyes": c["eyes"],
        "arm": {"upper": move(arm["upper"]), "core": move(arm["core"]), "hands": {k: move(v) for k, v in arm["hands"].items()}},
        "mouth": {"x": [v - ux0 for v in gape["x"]], "lip": [round(v - uy0, 1) for v in gape["lip"]], "bottom": gape["bottom"] - uy0},
        "decodedBytes": page.width * page.height * 4,
    }
    out = os.path.join(public_root, "assets", "characters", cid, "arm")
    kb = _save_webp(page, os.path.join(out, "arm-0.webp"), QUALITY, 90) / 1024
    texture = {"image": "arm-0.webp", "format": "RGBA8888", "size": {"w": page.width, "h": page.height}, "scale": 1, "frames": frames, "rig": rig}
    with open(os.path.join(out, "arm.json"), "w") as fh:
        json.dump({"textures": [texture], "meta": {"app": "tools/art/arm.py", "version": "1"}}, fh, separators=(",", ":"))
    print(f"{cid} arm: {page.width}x{page.height}, {rig['decodedBytes'] / 2**20:.2f} MiB decoded, {kb:.0f} KB")
    whole_again = _over(limbs["arm-rest"], _over(limbs["arm-upper"], body))
    err = np.abs(whole_again - layers["plate"]).max(axis=-1)
    print(f"{cid} arm at rest vs the plate: max {err.max():.0f}/255, pixels off by > 12: {(err > 12).sum()}, by > 40: {(err > 40).sum()}")
    if review:
        for n, a in {"body": body, "again": whole_again, "plate": layers["plate"], **limbs, "mouth": lips, "gape": _over(lips, body)}.items():
            Image.fromarray(np.clip(a, 0, 255).astype(np.uint8)).save(os.path.join(review, f"{n}.png"))


def build_limb(cid: str, c: dict, src_root: str, public_root: str, review: str | None) -> None:
    layers, canvas, (ux0, uy0, _, _), frame = c["layers"], c["canvas"], c["crop"], c["frame"]
    fore, body, limb_ = limb(cid, layers["plate"], src_root)
    items = _items({**layers, "plate": body}, 1.0, canvas, c["crop"], frame, c["load"])
    xs, ys = [r[i] for r in limb_["ribs"] for i in (0, 2)], [r[i] for r in limb_["ribs"] for i in (1, 3)]
    items += _loose("limb", fore, (min(xs), min(ys), max(xs), max(ys)), canvas, (ux0, uy0))
    page, frames = _pack(items)
    sp = RIGS[cid]["spine"]
    at = lambda p: [round(p[0] - ux0, 1), round(p[1] - uy0, 1)]
    rig = {
        "canvas": list(canvas),
        "frame": list(frame),
        "spine": {"x": sp["x"] - ux0, "chest": sp["chest"] - uy0, "chin": sp["chin"] - uy0},
        "eyes": c["eyes"],
        "limb": {"elbow": at(limb_["elbow"]), "ribs": [[*at(r[:2]), *at(r[2:])] for r in limb_["ribs"]], "wrist": list(limb_["wrist"]), "knuckles": list(limb_["knuckles"]), "heave": {"at": at(limb_["heave"]["at"]), "r": list(limb_["heave"]["r"])}},
        "decodedBytes": page.width * page.height * 4,
    }
    out = os.path.join(public_root, "assets", "characters", cid, "arm")
    os.makedirs(out, exist_ok=True)
    kb = _save_webp(page, os.path.join(out, "arm-0.webp"), QUALITY, 90) / 1024
    texture = {"image": "arm-0.webp", "format": "RGBA8888", "size": {"w": page.width, "h": page.height}, "scale": 1, "frames": frames, "rig": rig}
    with open(os.path.join(out, "arm.json"), "w") as fh:
        json.dump({"textures": [texture], "meta": {"app": "tools/art/arm.py", "version": "1"}}, fh, separators=(",", ":"))
    print(f"{cid} limb: {page.width}x{page.height}, {rig['decodedBytes'] / 2**20:.2f} MiB decoded, {kb:.0f} KB")
    again = _over(fore, body)
    err = np.abs(again - layers["plate"]).max(axis=-1)
    print(f"{cid} limb at rest vs the plate: max {err.max():.0f}/255, pixels off by > 12: {(err > 12).sum()}, by > 40: {(err > 40).sum()}")
    if review:
        for n, a in {"body": body, "again": again, "plate": layers["plate"], "limb": fore}.items():
            Image.fromarray(np.clip(a, 0, 255).astype(np.uint8)).save(os.path.join(review, f"{cid}-{n}.png"))


if __name__ == "__main__":
    root = os.path.normpath(os.path.join(os.path.dirname(os.path.abspath(__file__)), "..", ".."))
    build(sys.argv[3] if len(sys.argv) > 3 else "rocky", sys.argv[1] if len(sys.argv) > 1 else os.path.join(root, "art", "source"), os.path.join(root, "public"), sys.argv[2] if len(sys.argv) > 2 else None)
