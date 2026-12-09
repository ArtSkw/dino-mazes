"""
Register the middle-row treasures' parts to their masters (docs/TRAILER_POLISH.md decision 15).

Each part is a GPT Imagegen edit of its master and comes back at the master's size, but Imagegen
does not reliably keep scale and position. For every part this measures the scale and offset that
best lay its painted pixels onto the master's (a coarse search, then a fine one), bakes that
transform into `source/motion/<id>/<part>.png` on the master canvas, keeps the raw edit in
`review/treasures/parts-native/<id>/`, and records draw order, pivots, opacity and the transform in
`review/treasures/registration.json` (read by tools/art/rigs.py). No shapes are drawn by code.

    python3 art/review/treasures/register_row2.py <id> <native-dir>   # e.g. watermelon /tmp/takes
"""
from __future__ import annotations

import json
import shutil
import sys
from pathlib import Path

import numpy as np
from PIL import Image

HERE = Path(__file__).resolve().parent
ART = HERE.parents[1]

# Back-to-front order, opacity, and where each part turns (see rigMotion.ts).
PLAN: dict[str, list[dict]] = {
    "watermelon": [
        {"name": "body", "pivot": "bottom", "opacity": 1},
        {"name": "wedge", "pivot": "toward:body", "opacity": 1},
        {"name": "glint", "pivot": "centre", "opacity": 0.7},
    ],
    "starfish": [
        # The waving arm lies over the body's outline where it joins, its root fading into the
        # body's middle (front_arm), so no seam shows at rest or while it waves.
        {"name": "body", "pivot": "centre", "opacity": 1},
        {"name": "arm", "pivot": "shoulder:body", "opacity": 1},
        {"name": "glint", "pivot": "centre", "opacity": 0.75},
    ],
    "dandelion": [
        {"name": "stem", "pivot": "bottom", "opacity": 1},
        {"name": "puff", "pivot": "centre", "opacity": 1},
        {"name": "seed", "pivot": "centre", "opacity": 1},
    ],
    "banana": [
        {"name": "banana", "pivot": "bottom", "opacity": 1},
        {"name": "glint", "pivot": "centre", "opacity": 0.7},
    ],
}


def rgba(path: Path) -> np.ndarray:
    return np.asarray(Image.open(path).convert("RGBA")).astype(np.float32) / 255


def warp(im: Image.Image, size: tuple[int, int], s: float, tx: float, ty: float) -> Image.Image:
    """Scale by s about the origin, then move by (tx, ty); premultiplied so edges stay clean."""
    return im.convert("RGBa").transform(size, Image.Transform.AFFINE, (1 / s, 0, -tx / s, 0, 1 / s, -ty / s), Image.Resampling.BICUBIC).convert("RGBA")


def score(master: np.ndarray, part: np.ndarray, glint: bool) -> float:
    pa, ma = part[..., 3], master[..., 3]
    if glint:
        # A highlight is light painted over the master: where the glint is strong, the master is bright.
        w = pa * (ma > 0.5)
        lum = master[..., :3].mean(axis=2)
        return -float((w * lum).sum() / max(w.sum(), 1e-6)) + 0.002 * float(abs(pa.sum() - w.sum()))
    w = np.minimum(pa, ma) * (pa > 0.6)
    diff = np.abs(master[..., :3] - part[..., :3]).mean(axis=2)
    outside = float((pa * (1 - ma)).sum() / max(pa.sum(), 1e-6))
    return float((w * diff).sum() / max(w.sum(), 1e-6)) + 0.5 * outside


def register(master_img: Image.Image, part_img: Image.Image, glint: bool) -> tuple[float, float, float]:
    size = master_img.size
    best = (1.0, 0.0, 0.0)
    best_score = float("inf")
    # Coarse: a quarter size, scale ±8 %, offset ±48 px.
    q = 4
    small = (size[0] // q, size[1] // q)
    m = np.asarray(master_img.resize(small, Image.Resampling.LANCZOS)).astype(np.float32) / 255
    p_small = part_img.resize(small, Image.Resampling.LANCZOS)
    cx, cy = size[0] / 2 / q, size[1] / 2 / q
    for s in np.arange(0.92, 1.081, 0.01):
        for dx in range(-12, 13, 2):
            for dy in range(-12, 13, 2):
                tx, ty = cx - cx * s + dx, cy - cy * s + dy
                sc = score(m, np.asarray(warp(p_small, small, s, tx, ty)).astype(np.float32) / 255, glint)
                if sc < best_score:
                    best_score, best = sc, (float(s), tx * q, ty * q)
    # Fine: full size around the coarse answer.
    m = np.asarray(master_img).astype(np.float32) / 255
    s0, tx0, ty0 = best
    for s in np.arange(s0 - 0.008, s0 + 0.0081, 0.004):
        for dx in range(-6, 7, 2):
            for dy in range(-6, 7, 2):
                # Keep the scale centred like the coarse step, then nudge.
                tx = tx0 + (s0 - s) * size[0] / 2 + dx
                ty = ty0 + (s0 - s) * size[1] / 2 + dy
                sc = score(m, np.asarray(warp(part_img, size, s, tx, ty)).astype(np.float32) / 255, glint)
                if sc < best_score:
                    best_score, best = sc, (float(s), tx, ty)
    return best


def alpha_box(a: np.ndarray, floor: float = 0.16) -> tuple[int, int, int, int]:
    ys, xs = np.nonzero(a >= floor)
    return int(xs.min()), int(ys.min()), int(xs.max()) + 1, int(ys.max()) + 1


def pivot_of(kind: str, a: np.ndarray, others: dict[str, np.ndarray]) -> list[int]:
    x0, y0, x1, y1 = alpha_box(a)
    ys, xs = np.nonzero(a >= 0.5)
    centre = [float(xs.mean()), float(ys.mean())]
    if kind == "centre":
        return [round(centre[0]), round(centre[1])]
    if kind == "bottom":
        # The lowest painted point under the part's middle: where it rests.
        mid = (x0 + x1) // 2
        col = np.nonzero(a[:, max(x0, mid - 20):min(x1, mid + 20)].max(axis=1) >= 0.5)[0]
        return [mid, int(col.max())]
    if kind.startswith("toward:"):
        # The part's point nearest the body's centre (a wedge turns where it sat in its notch).
        b = others[kind.split(":")[1]]
        bys, bxs = np.nonzero(b >= 0.5)
        bc = np.array([bxs.mean(), bys.mean()])
        pts = np.stack([xs, ys], axis=1)
        p = pts[np.argmin(((pts - bc) ** 2).sum(axis=1))]
        return [int(p[0]), int(p[1])]
    if kind.startswith("shoulder:"):
        return list(SHOULDER[0]) if SHOULDER else pivot_of("root:" + kind.split(":")[1], a, others)
    if kind.startswith("root:"):
        # A quarter of the way from the body's centre toward the part: the arm's shoulder.
        b = others[kind.split(":")[1]]
        bys, bxs = np.nonzero(b >= 0.5)
        bc = np.array([bxs.mean(), bys.mean()])
        p = bc + 0.25 * (np.array(centre) - bc)
        return [round(float(p[0])), round(float(p[1]))]
    raise ValueError(kind)


SHOULDER: list[tuple[int, int]] = []


def front_arm(folder: Path, body: np.ndarray, arm_img: Image.Image) -> Image.Image:
    """
    The arm, drawn over the body: keep its painting from a little inside the body's outline where
    they join (so it covers that outline) outward, fading out over 14 px toward the body's middle.
    Only the existing paint's alpha changes. Records the shoulder (the fade's middle) as its pivot.
    """
    arm = np.asarray(arm_img).astype(np.float32) / 255
    bys, bxs = np.nonzero(body >= 0.5)
    c = np.array([bxs.mean(), bys.mean()])
    ays, axs = np.nonzero(arm[..., 3] >= 0.5)
    tip = np.array([axs.mean(), ays.mean()])
    u = (tip - c) / np.linalg.norm(tip - c)
    # Walk out from the body's centre toward the arm until the body ends: its outline there.
    d = 0.0
    while True:
        x, y = (c + u * (d + 1)).round().astype(int)
        if not (0 <= x < body.shape[1] and 0 <= y < body.shape[0]) or body[y, x] < 0.5:
            break
        d += 1
    core = d - 34
    h, w = body.shape
    yy, xx = np.mgrid[0:h, 0:w]
    along = (xx - c[0]) * u[0] + (yy - c[1]) * u[1]
    keep = np.clip((along - (core - 14)) / 14, 0, 1)
    out = arm.copy()
    out[..., 3] *= keep
    SHOULDER.append((int(round(c[0] + u[0] * core)), int(round(c[1] + u[1] * core))))
    print(f"starfish/arm: body outline {d:.0f} px out, root fades in at {core - 14:.0f}–{core:.0f} px")
    return Image.fromarray((out * 255).round().astype(np.uint8))


def main() -> None:
    asset, native_dir = sys.argv[1], Path(sys.argv[2])
    folder = ART / "source" / "motion" / asset
    master_img = Image.open(folder / "master.png").convert("RGBA")
    size = master_img.size
    keep = HERE / "parts-native" / asset
    keep.mkdir(parents=True, exist_ok=True)
    parts, alphas = [], {}
    parts_transform = (1.0, 0.0, 0.0)
    for p in PLAN[asset]:
        src = native_dir / f"treasure-{asset}-{p['name']}-1.png"
        shutil.copy(src, keep / f"{p['name']}.png")
        native = Image.open(src).convert("RGBA")
        if native.size != size:
            native = native.resize(size, Image.Resampling.LANCZOS)
        # A highlight has too little of the master's paint to measure against, so it takes the
        # transform its own edit set measured for the painted parts (identity for these edits).
        s, tx, ty = register(master_img, native, False) if p["name"] != "glint" else parts_transform
        if p["name"] != "glint":
            parts_transform = (s, tx, ty)
        out = warp(native, size, s, tx, ty)
        if asset == "starfish" and p["name"] == "arm":
            out = front_arm(folder, alphas["body"], out)
        out.save(folder / f"{p['name']}.png")
        alphas[p["name"]] = np.asarray(out).astype(np.float32)[..., 3] / 255
        parts.append({"name": p["name"], "opacity": p["opacity"], "nativeToCanvas": [s, 0, 0, s, round(tx, 2), round(ty, 2)]})
        print(f"{asset}/{p['name']}: scale {s:.3f}, offset {tx:+.1f} {ty:+.1f}")
    for p, plan in zip(parts, PLAN[asset]):
        p["pivot"] = pivot_of(plan["pivot"], alphas[p["name"]], alphas)
    reg_path = HERE / "registration.json"
    reg = json.loads(reg_path.read_text())
    reg["assets"][asset] = {
        "canvas": list(size),
        "parts": [{"name": p["name"], "pivot": p["pivot"], "opacity": p["opacity"], "nativeToCanvas": p["nativeToCanvas"]} for p in parts],
        "note": "Middle row, 9 Dec 2026: parts registered by register_row2.py (measured scale + offset).",
    }
    reg_path.write_text(json.dumps(reg, indent=2) + "\n")
    # A check sheet: master, the assembled parts, and their difference, on cream and on dark green.
    assembled = Image.new("RGBA", size)
    for p in parts:
        im = Image.open(folder / f"{p['name']}.png").convert("RGBA")
        if p["opacity"] != 1:
            im.putalpha(im.getchannel("A").point(lambda v, o=p["opacity"]: round(v * o)))
        assembled.alpha_composite(im)
    S = 420
    sheet = Image.new("RGBA", (S * 4, S), "#fff3d4")
    for i, (im, bg) in enumerate([(master_img, "#fff3d4"), (assembled, "#fff3d4"), (master_img, "#203f35"), (assembled, "#203f35")]):
        tile = Image.new("RGBA", size, bg)
        tile.alpha_composite(im)
        sheet.paste(tile.resize((S, S), Image.Resampling.LANCZOS), (i * S, 0))
    sheet.save(HERE / f"{asset}-row2-check.png")
    print(f"wrote {folder.relative_to(ART)}/*.png, registration, {asset}-row2-check.png")


if __name__ == "__main__":
    main()
