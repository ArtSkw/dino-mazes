#!/usr/bin/env python3
"""The first screen's own art (docs/TRAILER_POLISH.md decision 24, manifest key `welcome`).

Sources (local, art/source/welcome/; the prompts are in art/prompts/jobs-welcome.json):
  falls-wide.png  1298 x 902   the place under the waterfall, cut from the painting for a wide
                               screen, graded and with its distance out of focus
  falls-tall.png  704 x 1524   the same for a phone held upright
  hibiscus.png    286 x 268    cut from the sheet of guests
  sunbird.png     222 x 185    cut from the same sheet, looking to the left

A picture whose source is not here keeps the WebP that ships.
"""
from __future__ import annotations

import os

from PIL import Image

# What the code needs to know about the two paintings (src/game/assets.ts FallsPicture), in their px.
FALLS = {
    "falls-wide": {"hang": 56, "spare": 45, "water": [50, 145, 315, 360], "pond": [[800, 505, 260, 40]]},
    "falls-tall": {"hang": 124, "spare": 20, "water": [30, 275, 505, 590], "pond": [[60, 985, 170, 60], [400, 1150, 250, 70]]},
}
QUALITY = {"falls-wide": 90, "falls-tall": 90, "hibiscus": 84, "sunbird": 84}


def process_welcome(src_root: str, public_root: str, report: dict) -> dict:
    out_dir = os.path.join(public_root, "assets", "welcome")
    os.makedirs(out_dir, exist_ok=True)

    def pack(name: str) -> dict:
        source = os.path.join(src_root, "welcome", f"{name}.png")
        path = os.path.join(out_dir, f"{name}.webp")
        if os.path.exists(source):
            im = Image.open(source)
            im.convert("RGB" if name in FALLS else "RGBA").save(path, "WEBP", quality=QUALITY[name], method=6)
        with Image.open(path) as im:
            return {"image": f"assets/welcome/{name}.webp", "width": im.width, "height": im.height, "bytes": os.path.getsize(path), **FALLS.get(name, {})}

    wide, tall, hibiscus, sunbird = (pack(n) for n in QUALITY)
    m = {"falls": {"wide": wide, "tall": tall}, "hibiscus": hibiscus, "sunbird": sunbird}
    m["bytes"] = sum(p["bytes"] for p in (wide, tall, hibiscus, sunbird))
    report["welcome"] = {"bytes": m["bytes"]}
    return m
