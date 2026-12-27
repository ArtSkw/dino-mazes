"""
Giganto's whole figure for the walk (src/game/giantFigure.ts), cut from one painting.

The painter delivers the figure, the same figure without its limbs and the limb segments on white
(docs/TRAILER_POLISH.md decision 22). A leg is one mesh here, so its segments are laid back over
each other in the painting's own place: where they overlap they are the same pixels, and no joint has
a cut in it. Nothing is repainted. The far leg is the near one in the far leg's own shade: what the
belly hides in the painting (its thigh) swings into view in the walk, and both legs must be a pair.
The eye is his own from the welcome screen (white, iris, rim, lids): the two faces are the same paint.

  python3 tools/art/giant.py <folder with giganto-side.png, giganto-clean-body.png, limbs.png, joints.json> <out folder>

Writes giganto.webp and giganto.json: the pieces (painter's order) and the joints, in px of the
figure at SIZE.
"""
from __future__ import annotations

import json
import os
import sys

import numpy as np
from PIL import Image, ImageFilter

# The figure's width in the texture: a tablet draws him about this large.
SIZE = 2184
# Mesh cells, px: the toes fold hard at their hinge, the trunk hardly bends.
CELL = {"near-leg": 9, "far-leg": 9, "near-arm": 14, "far-arm": 14}
QUALITY = 88
PAD = 4
# The outermost px of a cut-out are paint mixed with the white behind it: their colour comes from this deep.
EDGE = 3
# The welcome screen's puppet, and where its near iris (px of its largest layers) lies in the figure, and how large.
PUPPET = os.path.join(os.path.dirname(__file__), "../../public/assets/characters/giganto/puppet")
IRIS = (568.5, 309.8)
EYE = {"at": (3364.8, 277.7), "scale": 0.8892}
# The look at the child: the iris goes to the middle of the white, px of the figure.
LOOK = (-11.0, 1.0)


def _grow(mask: np.ndarray) -> np.ndarray:
    out = mask.copy()
    out[1:] |= mask[:-1]
    out[:-1] |= mask[1:]
    out[:, 1:] |= mask[:, :-1]
    out[:, :-1] |= mask[:, 1:]
    return out


def _outwards(rgb: np.ndarray, known: np.ndarray, far: int) -> np.ndarray:
    """The colour of the known px carried `far` px over the others."""
    colour = np.where(known[..., None], rgb, 0).astype(np.float32)
    known = known.copy()
    for _ in range(far):
        total = np.zeros_like(colour)
        count = np.zeros(known.shape, np.float32)
        for dy, dx in ((0, 1), (0, -1), (1, 0), (-1, 0), (1, 1), (1, -1), (-1, 1), (-1, -1)):
            k = np.roll(known, (dy, dx), (0, 1))
            total += np.roll(colour, (dy, dx), (0, 1)) * k[..., None]
            count += k
        new = ~known & (count > 0)
        colour[new] = total[new] / count[new][:, None]
        known |= new
    return colour


def cut_out(rgb: np.ndarray) -> np.ndarray:
    """RGBA from paint on white: only the white that reaches the picture's edge goes; teeth stay."""
    white = rgb.min(axis=2) >= 244
    # Flood from the border, a whole run of px at a time.
    back = np.zeros_like(white)
    back[0], back[-1], back[:, 0], back[:, -1] = white[0], white[-1], white[:, 0], white[:, -1]
    while True:
        before = back.sum()
        for axis in (0, 1):
            for flip in (False, True):
                b = np.flip(back, axis) if flip else back
                w = np.flip(white, axis) if flip else white
                n = np.arange(b.shape[axis]).reshape((-1, 1) if axis == 0 else (1, -1))
                seen = np.maximum.accumulate(np.where(b & w, n, -1), axis)
                wall = np.maximum.accumulate(np.where(~w, n, -1), axis)
                run = w & (seen > wall)
                back |= np.flip(run, axis) if flip else run
        if back.sum() == before:
            break
    # Colour of the edge px: from the nearest px deep enough inside; their cover: how far from white to it.
    ring = back
    for _ in range(EDGE):
        ring = _grow(ring)
    deep = ~ring
    colour = _outwards(rgb, deep, EDGE + 2)
    paint = rgb.astype(np.float32)
    to = colour - 255
    cover = np.clip(((paint - 255) * to).sum(axis=2) / np.maximum((to * to).sum(axis=2), 1), 0, 1)
    alpha = np.where(back, 0, np.where(deep, 1, cover))
    # A px that is not lighter than the paint inside it is an outline: it keeps its own colour.
    own = deep | (paint.sum(axis=2) <= colour.sum(axis=2) + 24)
    alpha = np.where(own & ~back, 1, alpha)
    out = np.where(own[..., None], paint, colour)
    return np.dstack([out, alpha * 255]).round().clip(0, 255).astype(np.uint8)


def over(under: Image.Image, top: Image.Image, at: tuple[int, int]) -> None:
    layer = Image.new("RGBA", under.size)
    layer.paste(top, at)
    under.alpha_composite(layer)


def load(folder: str) -> tuple[dict, dict[str, Image.Image], Image.Image]:
    """The joints, the five pieces in the figure's own px, and the figure itself."""
    joints = json.load(open(os.path.join(folder, "joints.json")))
    size = (joints["width"], joints["height"])
    rgb = lambda name: np.asarray(Image.open(os.path.join(folder, name)).convert("RGB"))
    sheet = rgb(joints["atlas"]["file"])
    parts = joints["atlas"]["parts"]
    order = [n for n in joints["atlas"]["backToFront"] if n in parts]
    pieces = {"body": Image.fromarray(cut_out(rgb(joints["body"])))}
    for piece, prefix, names in (("far-arm", "far", "Arm"), ("far-leg", "far", "Leg"), ("near-leg", "near", "Leg"), ("near-arm", "near", "Arm")):
        whole = Image.new("RGBA", size)
        for n in order:
            if n.startswith(prefix) and (("arm" in n.lower()) == (names == "Arm")):
                x, y, w, h = parts[n]["rect"]
                over(whole, Image.fromarray(cut_out(sheet[y : y + h, x : x + w])), tuple(parts[n]["origin"]))
        pieces[piece] = whole
    return joints, pieces, Image.open(os.path.join(folder, joints["figure"])).convert("RGB")


ORDER = ("far-arm", "far-leg", "tail", "body", "iris", "rim", "lid-half", "lid-closed", "near-leg", "near-arm")
OF = {"near-leg": "near", "far-leg": "far", "near-arm": "nearArm", "far-arm": "farArm"}
# How far the lid is down while each is shown (giantFigure.ts).
EXTRA = {"iris": {"iris": True}, "lid-half": {"lid": [0.35, 0.85]}, "lid-closed": {"lid": [0.85, 1]}}


# The tail is a piece of its own only to lie better in the texture: cut here (share of the tail from its tip),
# and both keep a few px of the other, the same paint, so the filter never finds an edge there.
TAIL_CUT = 0.62
LAP = 3


def packed(sizes: dict[str, tuple[int, int]]) -> tuple[dict[str, tuple[int, int]], int, int]:
    """Where each piece lies in the smallest sheet: rows, the tallest pieces first, at the best of all widths."""
    best: tuple[int, dict[str, tuple[int, int]], int, int] | None = None
    names = sorted(sizes, key=lambda n: -sizes[n][1])
    for wide in range(max(w for w, _ in sizes.values()) + 2 * PAD, 2049, 4):
        at: dict[str, tuple[int, int]] = {}
        # Free strips [x, y, w, h], filled from the top left.
        free = [[PAD, PAD, wide - PAD, 1 << 20]]
        for n in names:
            w, h = sizes[n][0] + PAD, sizes[n][1] + PAD
            spot = min((f for f in free if f[2] >= w and f[3] >= h), key=lambda f: (f[1], f[0]))
            free.remove(spot)
            x, y, fw, fh = spot
            at[n] = (x, y)
            free += [[x + w, y, fw - w, h], [x, y + h, fw, fh - h]]
        tall = max(at[n][1] + sizes[n][1] for n in names) + PAD
        if tall <= 2048 and (best is None or wide * tall < best[0]):
            best = (wide * tall, at, wide, tall)
    assert best, "the pieces do not fit a 2048 px sheet"
    return best[1], best[2], best[3]


def _soft_top(piece: Image.Image, top: float, full: float, wide: float) -> Image.Image:
    """No edge where a limb grows out of the trunk: above `full` its rim thins out over `wide` px, most at `top`."""
    a = np.asarray(piece).astype(np.float32)
    alpha = Image.fromarray(a[..., 3].astype(np.uint8))
    inside = np.clip(np.asarray(alpha.filter(ImageFilter.GaussianBlur(wide / 2))).astype(np.float32) / 127.5 - 1, 0, 1)
    y = np.arange(a.shape[0], dtype=np.float32)[:, None]
    much = np.clip((full - y) / (full - top), 0, 1)
    a[..., 3] *= 1 - much * (1 - inside * inside * (3 - 2 * inside))
    return Image.fromarray(a.round().astype(np.uint8))


def _in_shade(near: Image.Image, far: Image.Image, below: int) -> Image.Image:
    """The near leg as dark as the far one: channel by channel, as their feet (the same shape) differ below `below`."""
    a = np.asarray(near).astype(np.float32)
    b = np.asarray(far)
    steps = np.linspace(1, 99, 25)
    for c in range(3):
        x, y = (np.percentile(q[below:, :, c][q[below:, :, 3] > 250], steps) for q in (a, b))
        a[..., c] = np.interp(a[..., c], np.concatenate([[0], x, [255]]), np.concatenate([[0], np.minimum(x, y), [min(255, y[-1])]]))
    return Image.fromarray(a.round().astype(np.uint8))


def eye(figure: Image.Image) -> dict[str, Image.Image]:
    """The welcome screen's eye laid over the figure's own: the empty white for the body, iris, rim and lids."""
    texture = json.load(open(os.path.join(PUPPET, "puppet.json")))["textures"][0]
    sheet = Image.open(os.path.join(PUPPET, texture["image"])).convert("RGBA")
    frames = {f["filename"]: f for f in texture["frames"]}
    (x, y), s = EYE["at"], EYE["scale"]

    def layer(name: str) -> Image.Image:
        f, at = frames[name]["frame"], frames[name]["spriteSourceSize"]
        whole = Image.new("RGBA", (frames[name]["sourceSize"]["w"], frames[name]["sourceSize"]["h"]))
        whole.paste(sheet.crop((f["x"], f["y"], f["x"] + f["w"], f["y"] + f["h"])), (at["x"], at["y"]))
        return whole.transform(figure.size, Image.AFFINE, (1 / s, 0, IRIS[0] - x / s, 0, 1 / s, IRIS[1] - y / s), Image.BICUBIC)

    plate, closed = layer("plate"), layer("idle-04-l")
    x0, y0, x1, y1 = closed.getbbox()
    # The skin round the eye that both paint, without the eye itself.
    near = np.zeros((figure.height, figure.width), bool)
    near[y0 - 60 : y1 + 60, x0 - 60 : x1 + 60] = True
    near &= (np.asarray(plate)[..., 3] > 250) & (np.asarray(closed)[..., 3] == 0)
    face = lambda im: np.asarray(im.convert("RGB").convert("L"))[near].astype(np.float32)
    same = float(np.corrcoef(face(plate), face(figure))[0, 1])
    if same < 0.9:
        sys.exit(f"The face is not where EYE says (match {same:.2f} of 1): measure EYE again.")
    print(f"the face matches the welcome screen's: {same:.3f} of 1")
    white = np.asarray(plate).copy()
    white[..., 3] = np.minimum(white[..., 3], np.asarray(closed)[..., 3])
    return {"white": Image.fromarray(white), "iris": layer("iris-l"), "rim": layer("rim-l"), "lid-half": layer("idle-03-l"), "lid-closed": closed}


def main(folder: str, out: str) -> None:
    j, pieces, figure = load(folder)
    k = SIZE / j["width"]
    near, far = j["near"], j["far"]
    for name, a, b in (("near-leg", near["hip"], near["knee"]), ("near-arm", near["shoulder"], near["elbow"])):
        top = pieces[name].getbbox()[1]
        pieces[name] = _soft_top(pieces[name], top, a[1] + 0.5 * (b[1] - a[1]), 70)

    pieces["far-leg"] = _in_shade(pieces["near-leg"], pieces["far-leg"], near["ankle"][1])
    pieces |= eye(figure)
    pieces["body"].alpha_composite(pieces.pop("white"))

    small = {n: p.resize((round(p.width * k), round(p.height * k)), Image.LANCZOS) for n, p in pieces.items()}
    cut = round((j["tailTip"][0] + TAIL_CUT * (j["tailRoot"][0] - j["tailTip"][0])) * k)
    body = small["body"]
    small["tail"] = Image.new("RGBA", body.size)
    small["tail"].paste(body.crop((0, 0, cut + LAP, body.height)), (0, 0))
    small["body"] = Image.new("RGBA", body.size)
    small["body"].paste(body.crop((cut - LAP, 0, body.width, body.height)), (cut - LAP, 0))
    boxes = {n: p.getbbox() for n, p in small.items()}
    places, wide, tall = packed({n: (boxes[n][2] - boxes[n][0], boxes[n][3] - boxes[n][1]) for n in ORDER})
    sheet = Image.new("RGBA", (wide, tall))
    listed = []
    for n in ORDER:
        x0, y0, x1, y1 = boxes[n]
        sheet.paste(small[n].crop(boxes[n]), places[n])
        listed.append({"name": n, "of": OF.get(n, "trunk"), "box": [x0, y0, x1 - x0, y1 - y0], "at": list(places[n]), "cell": CELL.get(n, 24), **EXTRA.get(n, {})})

    def at(p: list[float]) -> dict[str, float]:
        return {"x": round(p[0] * k, 1), "y": round(p[1] * k, 1)}

    leg = lambda s: {"hip": at(s["hip"]), "knee": at(s["knee"]), "ankle": at(s["ankle"]), "ball": at(s["toeHinge"]), "tip": at(s["clawTip"])}
    arm = lambda s: {"shoulder": at(s["shoulder"]), "elbow": at(s["elbow"]), "wrist": at(s["wrist"]), "tip": at(s["fingertip"])}
    ground = near["clawTip"][1]
    # A little further away is a little higher, even where the painting keeps both feet on one line.
    farther = max(ground - far["clawTip"][1], 0.014 * (ground - near["hip"][1]))
    across, high = j["belly"]["halfAxes"]
    rig = {
        "head": round(j["headLength"] * k, 1),
        "ground": round(ground * k, 1),
        "farther": round(farther * k, 1),
        "near": leg(near),
        "far": leg(near),
        "nearArm": arm(near),
        "farArm": arm(far),
        "neck": [at(j["neckBase"]), at(j["skullBase"])],
        "tail": [at(p) for p in (*j["tailPoints"], j["tailTip"])],
        # What sags is the underside: the lower part of the trunk's oval.
        "belly": {**at([j["belly"]["center"][0], j["belly"]["center"][1] + 0.75 * high]), "rx": round(0.8 * across * k, 1), "ry": round(0.9 * high * k, 1)},
    }
    os.makedirs(out, exist_ok=True)
    # Past every edge the paint's own colour goes on unseen: the compression smears it into the rim.
    a = np.asarray(sheet)
    a = np.dstack([_outwards(a[..., :3], a[..., 3] >= 16, 16).round().astype(np.uint8), a[..., 3]])
    Image.fromarray(a).save(os.path.join(out, "giganto.webp"), quality=QUALITY, alpha_quality=95, method=6, exact=True)
    with open(os.path.join(out, "giganto.json"), "w") as f:
        json.dump({"scale": 1, "look": {"x": round(LOOK[0] * k, 1), "y": round(LOOK[1] * k, 1)}, "pieces": listed, "rig": rig}, f, indent=1)
    print(f"{sheet.width}x{sheet.height}, {sheet.width * sheet.height * 4 / 2**20:.1f} MiB on the GPU, {os.path.getsize(os.path.join(out, 'giganto.webp')) / 1024:.0f} KB")


if __name__ == "__main__":
    main(sys.argv[1], sys.argv[2])
