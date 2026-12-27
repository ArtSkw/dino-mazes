"""
The two painted frames a friend still needs from sheets that otherwise held her painted wave, which is not shown any
more (src/game/greetings.ts): the half-open mouth between a painted smile and the plate (`wave` atlas), and the plate at
the size of the quest card (`stage` atlas), where the bending picture is drawn over it.

  python3 tools/art/still.py

Reads the atlases v3.py made; writes public/assets/characters/<id>/still/mouth.json and stage.json. The game loads them
under the same keys as the sheets they stand for (src/game/puppet.ts).
"""
from __future__ import annotations

import json
import os

from PIL import Image

from v3 import CHAR_IDS, pack_atlas


def main() -> None:
    root = os.path.normpath(os.path.join(os.path.dirname(os.path.abspath(__file__)), "..", "..", "public"))
    for cid in CHAR_IDS:
        folder = os.path.join(root, "assets", "characters", cid)
        out = os.path.join(folder, "still")
        os.makedirs(out, exist_ok=True)
        for sheet, frame, name in (("wave", "mouth-a", "mouth"), ("stage", "idle-00", "stage")):
            with open(os.path.join(folder, f"{sheet}.json")) as fh:
                pages = json.load(fh)["textures"]
            page, f = next((p, f) for p in pages for f in p["frames"] if f["filename"] == frame)
            r, s, full = f["frame"], f["spriteSourceSize"], f["sourceSize"]
            im = Image.open(os.path.join(folder, page["image"])).convert("RGBA").crop((r["x"], r["y"], r["x"] + r["w"], r["y"] + r["h"]))
            info = pack_atlas([(frame, im, (s["x"], s["y"], s["w"], s["h"]), (full["w"], full["h"]))], out, name, root, quality=90)
            print(f"{cid} {name}: {info['decodedBytes'] / 2**20:.2f} MiB decoded, {info['bytes'] / 1024:.0f} KB")


if __name__ == "__main__":
    main()
