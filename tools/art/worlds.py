#!/usr/bin/env python3
"""Package the painted environments. Run python3 tools/art/worlds.py [world ...].

Keep backdrop.png, materials.png and kit.png per world under .plan/dino-2/worlds.
Use --check to rebuild proofs and measurements from runtime WebPs alone.
"""
from __future__ import annotations

import json
import random
import sys
from io import BytesIO
from pathlib import Path

import numpy as np
from PIL import Image, ImageDraw, ImageFilter, ImageOps

from extract import label_components, premul_resize

ROOT = Path(__file__).resolve().parents[2]
ART = ROOT / ".plan/dino-2/worlds"
ASSETS = ROOT / "public/assets"
WORLDS = ("shallows", "glade", "gully")
ITEMS = ("wall-a", "wall-b", "stamp-a", "stamp-b", "plant-fern", "plant-monstera", "plant-banana")
MATERIALS = ("wall", "ground")
SIZES = {"backdrop": (1536, 1024), "wall": (1024, 1024), "ground": (1024, 1024)}


def lightness(image):
    """CIE L* of sRGB pixels with D65 white."""
    v = np.asarray(image, dtype=np.float32)[:, :, :3] / 255
    rgb = np.where(v <= .04045, v / 12.92, ((v + .055) / 1.055) ** 2.4)
    y = (rgb * [.2126729, .7151522, .0721750]).sum(axis=2)
    return np.where(y > (6 / 29) ** 3, 116 * np.cbrt(y) - 16, (29 / 3) ** 3 * y)


def tile(half):
    # Overlap opposite strips in each axis with smooth weights. Offset the
    # join inside the image so its actual wrap runs through continuous paint.
    a = np.asarray(half.resize((1152, 1152), Image.Resampling.LANCZOS), dtype=np.float32)
    t = np.linspace(0, 1, 128, dtype=np.float32)[:, None, None]
    weight = t * t * (3 - 2 * t)
    for _ in range(2):
        overlap = a[:128] * weight + a[-128:] * (1 - weight)
        a = np.concatenate((a[576:-128], overlap, a[128:576]))
        # Equalise the boundary samples before WebP compresses them in
        # separate blocks. Taper the correction over five neighbouring pixels.
        ramp = np.linspace(0, 1, 6, dtype=np.float32)[:, None, None]
        edge = (a[0] + a[-1]) / 2
        for side in (a, a[::-1]):
            side[:6] = side[:6] * ramp + edge * (1 - ramp)
        a = a.swapaxes(0, 1)
    return Image.fromarray(a.round().astype(np.uint8))


def cutouts(kit):
    """Group disconnected parts by cell, even where leaves cross a gutter."""
    alpha = np.asarray(kit.getchannel("A"))
    labels, count = label_components(alpha[::2, ::2] >= 40)
    areas = np.bincount(labels.ravel())
    cells = np.zeros(count + 1, dtype=np.uint8)
    for part in np.flatnonzero(areas[1:] >= 32) + 1:
        y, x = np.where(labels == part)
        cx = x.mean() / labels.shape[1]
        cells[part] = 1 + int(4 * cx) if y.mean() < .42 * labels.shape[0] else 5 + int(3 * cx)
    groups = Image.fromarray(cells[labels]).resize(kit.size, Image.Resampling.NEAREST)
    # Discard faint background residue while retaining antialiasing and fine tips.
    clean = kit.getchannel("A").point(lambda x: (x - 18) * 255 / 221)
    for i, name in enumerate(ITEMS, 1):
        mask = groups.point(lambda x: 255 if x == i else 0)
        bounds = mask.getbbox()
        if not bounds:
            raise ValueError(f"Missing cutout {name}")
        x, y, right, bottom = bounds
        box = (x - 4, y - 4, right + 4, bottom + 4)
        im = kit.crop(box)
        mask = mask.crop(box).filter(ImageFilter.MaxFilter(7))
        im.putalpha(Image.composite(clean.crop(box), Image.new("L", im.size), mask))
        im = im.crop(im.getbbox())
        size = tuple(round(dim * 384 / max(im.size)) for dim in im.size)
        yield name, premul_resize(im, size)


def pack(world):
    source = ART / world
    images = {"backdrop": Image.open(source / "backdrop.png").convert("RGB").resize(SIZES["backdrop"])}
    sheet = Image.open(source / "materials.png").convert("RGB")
    mid = sheet.width // 2
    for name, left, right in (("wall", 0, mid - 12), ("ground", mid + 12, sheet.width)):
        images[name] = tile(sheet.crop((left, 0, right, sheet.height)))
    # Match the daylight path colours and allow room for short wall shadows.
    offsets = {"glade": (-7, 11, 38), "gully": (-2, 9, 26)}
    if world in offsets:
        images["ground"] = images["ground"].point([x + d for d in offsets[world] for x in range(256)])
    images.update(cutouts(Image.open(source / "kit.png")))
    if world == "gully":
        # Stacked highlights brighten the wall when many stones overlap.
        # Keep the sunny rims, deepen the midtones and preserve alpha.
        curve = [round(x * (.77 + .23 * x / 255)) for x in range(256)]
        for key in ("wall-a", "wall-b"):
            images[key] = images[key].point(curve * 3 + list(range(256)))
    folder = ASSETS / "worlds" / world
    folder.mkdir(exist_ok=True, parents=True)
    for name, im in images.items():
        limit = 180000 if name == "backdrop" else 110000
        for quality in range(90, 49, -4):
            buffer = BytesIO()
            im.save(buffer, "WEBP", quality=quality, method=6)
            if buffer.tell() <= limit:
                (folder / f"{name}.webp").write_bytes(buffer.getvalue())
                print(world, name, im.size, quality, buffer.tell())
                break
        else:
            raise ValueError(f"WebP over budget: {world}/{name}")


def repeated(tile):
    out = Image.new("RGB", (2048, 2048))
    for x in (0, 1024):
        for y in (0, 1024):
            out.paste(tile, (x, y))
    return out


def proofs(world, images):
    folder = ART / world
    folder.mkdir(exist_ok=True, parents=True)
    for name in MATERIALS:
        repeated(images[name]).save(folder / f"{name}-2x2.png")
    edges = Image.new("RGB", (1600, 1600))
    for i, name in enumerate(ITEMS):
        im = images[name]
        for j, bg in enumerate(("#fff9eb", "#111922")):
            x, y = (i % 4) * 400, (i // 4 + 2 * j) * 400
            edges.paste(bg, (x, y, x + 400, y + 400))
            edges.paste(im, (x + (400 - im.width) // 2, y + (400 - im.height) // 2), im)
    for j in (0, 800):
        # Inspect the finest tips twice as large in the spare cell.
        edges.paste(edges.crop((100, 400 + j, 300, 600 + j)).resize((400, 400)), (1200, j + 400))
    edges.save(folder / "edges.png")


def jungle():
    names = ("hedge-a", "hedge-b", "flower-bush", "rocks", "fern", "monstera", "banana-plant")
    images = {key: Image.open(ASSETS / f"foliage/{name}.webp") for key, name in zip(ITEMS, names)}
    images["ground"] = Image.open(ASSETS / "bg/ground.webp")
    images["backdrop"] = Image.open(ASSETS / "bg/jungle-hd.webp")
    images["wall"] = Image.new("RGB", (1024, 1024), "#357a29")
    return images


def patch(world, images):
    """Same six by three cell detail for all four worlds, without game UI."""
    size = (768, 384)
    pitch = 128
    rng = random.Random(12)
    wall = images["wall"].resize((512, 512))
    paint = Image.new("RGB", size)
    paint.paste(wall)
    paint.paste(wall, (512, 0))

    def stamp(key, x, y, width, angle=0):
        art = ImageOps.contain(images[key], (width, width))
        art = art.rotate(angle, Image.Resampling.BICUBIC, expand=True)
        paint.paste(art, (x - art.width // 2, y - art.height // 2), art)

    if world != "shallows":
        step, turn = {"jungle": (46, 180), "glade": (51, 20), "gully": (54, 7)}[world]
        for y in range(0, size[1] + step, step):
            for x in range(0, size[0] + step, step):
                stamp(rng.choice(ITEMS[:2]), x + rng.randint(-10, 10), y + rng.randint(-10, 10),
                      rng.randint(66, 85), rng.randint(-turn, turn))

    # A continuous hedge with .4-cell walls and round ends. Inset the
    # edge colour on the wall so the .6-cell walking space stays clear.
    def hedge(inset):
        mask = Image.new("L", (1536, 768))
        pen = ImageDraw.Draw(mask)
        r = 52 - 2 * inset
        pen.rectangle((0, 0, 1536, 80 + r), 255)
        pen.rectangle((0, 0, 80 + r, 768), 255)
        for segment in ((1, 1, 1, 4), (2, 1, 3, 1),
                        (2, 1, 2, 2), (2, 2, 4, 2), (4, 1, 4, 2), (5, 0, 5, 2)):
            x, y, u, v = [80 + 2 * pitch * k for k in segment]
            pen.rounded_rectangle((x - r, y - r, u + r, v + r), r, 255)
        # Fill the square slivers outside the circular inside turns.
        for col, row, dx, dy in ((0, 0, 1, 1), (2, 1, 1, 1), (2, 2, 1, -1), (4, 2, -1, -1),
                                 (5, 0, -1, 1), (5, 0, 1, 1)):
            x, y = 80 + col * 2 * pitch, 80 + row * 2 * pitch
            u, v = x + dx * pitch, y + dy * pitch
            pen.rectangle((min(x, u), min(y, v), max(x, u), max(y, v)), 255)
            f = pitch - r
            pen.ellipse((u - f, v - f, u + f, v + f), 0)
        return mask.resize(size, Image.Resampling.LANCZOS)

    mask = hedge(0)
    interior = hedge(10)
    ground = images["ground"].resize((768, 768)).crop((0, 0, *size))
    ground = Image.blend(ground, Image.new("RGB", size, "#fff6dd"), .25)
    if world == "shallows":
        rim = Image.new("RGB", size, "#d8b478")
        rim.paste("#fff6e2", (0, 0, *size), hedge(3))
        foam = hedge(6)
        rim.paste("#3aa3a6", (0, 0, *size), foam)
        shade = ImageOps.invert(foam).filter(ImageFilter.GaussianBlur(8))
        paint.paste("#054861", (0, 0, *size), shade)
        rim.paste(paint, mask=interior)
        paint = rim
        stamp("wall-a", 168, 172, 37)
        stamp("wall-b", 423, 296, 39)
        stamp("wall-a", 549, 30, 50, 12)
        stamp("wall-b", 30, 261, 46)
        stamp("wall-b", 360, 168, 38)
    else:
        shade = {"jungle": "#163412", "glade": "#18262c", "gully": "#5d2c1b"}[world]
        shadow = Image.new("L", size)
        shadow.paste(mask, (5, 9))
        ground.paste(Image.blend(ground, Image.new("RGB", size, shade), .39),
                     mask=shadow.filter(ImageFilter.GaussianBlur(8)))
        edge = Image.blend(paint, Image.new("RGB", size, shade), .74)
        paint = Image.composite(paint, edge, hedge(5))

    stamp("stamp-a", 296, 31, 48)
    stamp("stamp-b", 298, 294, 39)
    stamp("stamp-a", 680, 168, 39, -8)
    result = Image.composite(paint, ground, mask)
    values = lightness(result)
    # Exclude the transition (foam, wet sand or crevice), retain the
    # decorations on the wall and the shadow on the path.
    means = [values[np.asarray(interior) == 255].mean(), values[np.asarray(mask) == 0].mean()]
    return result, means


def sheet(world, images):
    proof = Image.new("RGB", (1596, 1060), "#222725")
    for col, (name, art) in enumerate(((world, images), ("jungle", jungle()))):
        x = 20 + col * 788
        maze, values = patch(name, art)
        if col == 0:
            measured = values
        title = {"shallows": "The Shallows", "glade": "Firefly Glade",
                 "gully": "Stone Gully", "jungle": "Jungle"}[name]
        pen = ImageDraw.Draw(proof)
        pen.text((x, 13), title, fill="#fff6e8", font_size=26)
        pen.text((x + 768, 22), "Maze detail    %.1f wall    %.1f path    %.1f L* apart" %
                 (values[0], values[1], values[1] - values[0]), anchor="ra", fill="#dfdecf", font_size=17)
        backdrop = art["backdrop"].resize((1536, 1024))
        proof.paste(backdrop.resize((510, 340)), (x, 56))
        proof.paste(backdrop.crop((407, 0, 1129, 1024)).resize((240, 340)), (x + 528, 56))
        proof.paste(maze, (x, 412))
        plants = backdrop.crop((384, 385, 1152, 613))
        for i, key in enumerate(ITEMS[4:]):
            plant = ImageOps.contain(art[key], (244, 216))
            plants.paste(plant, (128 + i * 256 - plant.width // 2, 222 - plant.height), plant)
        proof.paste(plants, (x, 812))
    proof.save(ART / world / "sheet.jpg", quality=96, subsampling=0)
    return measured


def verify(world):
    folder = ASSETS / "worlds" / world
    images, files = {}, {}
    for name in (*SIZES, *ITEMS):
        path = folder / f"{name}.webp"
        im = images[name] = Image.open(path, formats=("WEBP",))
        info = files[name] = {"size": im.size, "bytes": path.stat().st_size}
        if name in SIZES:
            if im.mode != "RGB" or im.size != SIZES[name]:
                raise ValueError(f"{path.name} must be opaque RGB at {SIZES[name]}")
            if info["bytes"] > (180000 if name == "backdrop" else 110000):
                raise ValueError(f"{path.name} exceeds its byte budget")
            continue
        if im.mode != "RGBA" or max(im.size) != 384 or im.getbbox() != (0, 0, *im.size):
            raise ValueError(f"{path.name} needs a trimmed 384 px RGBA cutout")
        rgba = np.asarray(im)
        alpha = rgba[:, :, 3]
        info["alpha"] = im.getchannel("A").getextrema()
        # Flag white or black matte contamination. Inspect coloured
        # fringes separately against the light and dark fields of edges.png.
        edge = rgba[(alpha > 24) & (alpha < 220), :3]
        info["edgePixels"] = len(edge)
        info["mattePixels"] = int(((edge.max(1) < 12) | (edge.min(1) > 244)).sum())
        if info["alpha"] != (0, 255) or not len(edge) or info["mattePixels"]:
            raise ValueError(f"{path.name} needs alpha cleanup")
        if name.startswith("plant-"):
            base = alpha[-im.height // 10:, 2 * im.width // 5:3 * im.width // 5]
            if not (base > 150).any():
                raise ValueError(f"{path.name} must be rooted at bottom centre")

    means = []
    for name in MATERIALS:
        values = lightness(images[name])
        means.append(values.mean())
        # Small local differences are normal across a lossy WebP boundary.
        jumps = [np.abs(a[0] - a[-1]).mean() for a in (values.T, values)]
        files[name]["meanAbsSeamLStarXY"] = [round(v, 3) for v in jumps]
        if max(jumps) > 1:
            raise ValueError(f"{world}/{name} has a visible seam risk: {jumps}")

    proofs(world, images)
    report = {"files": files, "totalBytes": sum(f["bytes"] for f in files.values())}
    for key, (wall, path) in (("tiles", means), ("mock", sheet(world, images))):
        gap = path - wall
        report[key] = {"wallLStar": round(wall, 3), "pathLStar": round(path, 3), "gapLStar": round(gap, 3)}
        print(f"{world} {key}: wall {wall:.3f}, path {path:.3f}, gap {gap:.3f} L*")
        if gap < 35 or (world == "gully" and (wall > 62 or path < 90)):
            raise ValueError(f"Insufficient contrast in {world} {key}")
    (ART / world / "checks.json").write_text(json.dumps(report, indent=2) + "\n")
    print(f"{world}: {len(files)} WebPs, {report['totalBytes']} bytes, see {world}/sheet.jpg")


if __name__ == "__main__":
    args = sys.argv[1:]
    check_only = "--check" in args
    selected = [w for w in args if w != "--check"] or WORLDS
    if not set(selected).issubset(WORLDS):
        raise SystemExit("Usage: python3 tools/art/worlds.py [--check] [shallows glade gully]")
    for world in selected:
        if not check_only:
            pack(world)
        verify(world)
