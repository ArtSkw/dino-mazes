# Dev-only: contact sheets for tools/dev/review-pilot.mjs captures, one row per
# half second (15 frames at 30 fps), each tile labelled with its time and frame.
# Usage: python3 tools/dev/pilot-sheet.py <captureDir> <outDir> [tileWidth]
import json
import os
import sys

from PIL import Image, ImageDraw

src, out = sys.argv[1], sys.argv[2]
tile_w = int(sys.argv[3]) if len(sys.argv) > 3 else 180
os.makedirs(out, exist_ok=True)
for clip in sorted(d for d in os.listdir(src) if os.path.isfile(os.path.join(src, d, "frames.json"))):
    log = json.load(open(os.path.join(src, clip, "frames.json")))
    first = Image.open(os.path.join(src, clip, "000.png"))
    tile_h = round(first.height * tile_w / first.width)
    cols, label = 15, 26
    rows = (len(log) + cols - 1) // cols
    sheet = Image.new("RGB", (cols * tile_w, rows * (tile_h + label)), (250, 247, 238))
    d = ImageDraw.Draw(sheet)
    prev = None
    for k, s in enumerate(log):
        im = Image.open(os.path.join(src, clip, f"{s['i']:03d}.png")).convert("RGB").resize((tile_w, tile_h), Image.LANCZOS)
        x, y = (k % cols) * tile_w, (k // cols) * (tile_h + label)
        sheet.paste(im, (x, y + label))
        key = s["frame"] + (f"+{s['eyes'][-2:]}" if s["eyes"] else "")
        changed = key != prev
        prev = key
        d.text((x + 3, y + 2), f"{s['t']}ms", fill=(90, 90, 90))
        d.text((x + 3, y + 13), key.replace("encouragement", "enc").replace("celebration", "cel"), fill=(200, 60, 0) if changed else (120, 120, 120))
    sheet.save(os.path.join(out, f"pilot-{clip}.png"))
    print(os.path.join(out, f"pilot-{clip}.png"), f"{len(log)} frames")
