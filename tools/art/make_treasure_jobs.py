#!/usr/bin/env python3
"""
Writes art/prompts/jobs-treasures.json: the GPT Imagegen jobs for the new
treasures (owner requests, 14 Oct 2026: eight classic treasures found with the
friends, three only with Giganto). Requests: art/CODEX_REQUEST_TREASURES.md
(feather, amber, giga flower, crystal: delivered) and art/CODEX_REQUEST_FINISH.md
(strawberry and Giganto's badge: to do). Each job carries a `status`.
Run: python3 tools/art/make_treasure_jobs.py

Same method as the motion request (tools/art/make_motion_jobs.py): one
assembled master per treasure first (it is also the game's runtime image),
then, after the owner approves the master, its parts as edits of the master.
"""
from __future__ import annotations

import json
import os

from make_motion_jobs import CANVAS, PART_RULES, STYLE, keep_delivery_records

ROOT = os.path.dirname(os.path.dirname(os.path.dirname(os.path.abspath(__file__))))
OUT = os.path.join(ROOT, "art", "prompts", "jobs-treasures.json")

KIT = (
    "It joins the existing treasure set (coconut, hazelnut, coral hibiscus flower, turquoise pebble, peach spiral shell, "
    "blueberry bunch) and must look like part of the same painted kit: same outline weight, softness, light and scale of detail. "
    "Its silhouette must read clearly at 80 px and differ from every existing treasure, because unfound treasures are shown "
    "as a flat silhouette in the collection."
)

TREASURES: list[dict] = [
    {
        "id": "feather",
        "kind": "classic",
        "names": {"pl": "Piórko", "en": "Feather"},
        "lore": "Miłka/Tiny paints with it when her brush falls apart; Czupur/Rocky wants to fly with it.",
        "master": "One soft, gently curved bird feather lying diagonally (quill at the lower left, tip at the upper right): a golden-yellow vane that warms to orange and a soft coral tip, a few playful separated barbs near the quill, a cream quill.",
        "parts": {
            "quill": "only the cream quill (shaft), continued slightly where the vane covered it",
            "vane-left": "only the vane on the left/upper side of the quill, its root continued slightly under the quill",
            "vane-right": "only the vane on the right/lower side of the quill, its root continued slightly under the quill",
        },
        "motion": "Floats down and lands with a little flutter; in the collection it sways and its barbs ruffle.",
    },
    {
        "id": "strawberry",
        "kind": "classic",
        "names": {"pl": "Truskawka", "en": "Strawberry"},
        "lore": "Dudek's nose finds anything sweet; Rudzia studies why it wears its seeds on the outside.",
        "master": "One ripe, glossy red strawberry, plump and gently heart-shaped, tilted a little to the right: tiny golden seeds dotted over its surface, a fresh green leafy cap (calyx) of five pointed leaves on top and a short curled green stem, a soft highlight on the upper left. Juicy and friendly, clearly a strawberry at 80 px.",
        "parts": {
            "body": "the red berry WITHOUT its highlight and WITHOUT the leafy cap: evenly painted where they were, the top continued a little under the cap",
            "cap": "only the green leafy cap and stem, the leaf bases continued slightly onto where the berry was",
            "glint": "ONLY the soft highlight as a separate translucent white-cream shape, everything else transparent",
        },
        "motion": "Crouches, hops with a stretch and lands with a squash; the leafy cap lags and flutters; the highlight stays put.",
    },
    {
        "id": "amber",
        "kind": "giganto",
        "names": {"pl": "Bursztyn", "en": "Amber"},
        "lore": "One of Giganto's own treasures: a tiny fern leaf sleeps inside.",
        "master": "One chunk of glowing golden amber shaped like a soft rounded TEARDROP with a few smooth broad facets (not a round pebble): translucent honey colour with warm light shining through, a tiny curled green fern leaf clearly visible inside, a bright soft highlight on the upper left. It should feel precious and a little magical.",
        "parts": {
            "body": "the amber WITHOUT its highlight and WITHOUT the leaf: evenly painted translucent honey where they were",
            "leaf": "ONLY the tiny fern leaf inside, as it appears through the amber, everything else transparent",
            "glint": "ONLY the bright highlight as a separate soft translucent white-cream shape, everything else transparent",
        },
        "motion": "Warm light pulses slowly inside; the glint slides across; the leaf seems to sway a hair.",
    },
    {
        "id": "gigaflower",
        "kind": "giganto",
        "names": {"pl": "Gigakwiat", "en": "Giga flower"},
        "lore": "The rare Giga Flower of the series, blooming only once in a long while. Giganto's own.",
        "master": "The rare jungle Giga Flower: one big star-shaped bloom with SIX wide pointed petals in violet and deep purple with lilac edges, a glowing golden centre with a few soft pollen sparkles, a short thick green stem and two broad leaves. It must look clearly different from the small coral five-petal hibiscus treasure: bigger, pointier, purple, glowing.",
        "parts": {
            "center": "only the glowing golden centre",
            **{f"petal-{i}": f"only petal {i} counting clockwise from the top petal; continue its base under the centre" for i in range(1, 7)},
            "stem": "only the stem; continue its top under the flower head",
            "leaf-left": "only the left leaf; continue its base into the stem",
            "leaf-right": "only the right leaf; continue its base into the stem",
        },
        "motion": "Opens from a bud with a staggered petal bloom and a puff of glowing pollen; breathes slowly.",
    },
    {
        "id": "crystal",
        "kind": "giganto",
        "names": {"pl": "Kryształ", "en": "Crystal"},
        "lore": "Something sparkles in Giganto's cave. Giganto's own.",
        "master": "A small cluster of four clear crystals growing from a rounded grey stone base: two tall and two short pointed prisms, pale ice blue shading to soft lavender, crisp facets with bright painted glints. Precious and cave-born, friendly and rounded rather than sharp or threatening.",
        "parts": {
            "base": "only the grey stone base, continued under the crystals",
            "crystal-1": "only the tallest crystal, its foot continued slightly into the base",
            "crystal-2": "only the second tallest crystal, its foot continued slightly into the base",
            "crystal-3": "only the two short crystals together, their feet continued slightly into the base",
            "glint": "ONLY the bright glints and sparkles as separate translucent white shapes, everything else transparent",
        },
        "motion": "Glints run up the facets one after another; on find a star flares at the tip.",
    },
    # The middle row (owner, 9 December 2026; docs/TRAILER_POLISH.md decision 15): four classic
    # treasures in the colours and shapes the collection lacked, one new wish per friend.
    {
        "id": "watermelon",
        "kind": "classic",
        "row": 2,
        "names": {"pl": "Arbuz", "en": "Watermelon"},
        "lore": "Dudek's nose finds something big and green with a pink surprise inside.",
        "master": "One small, round, glossy watermelon, slightly wider than tall, resting as if in a nest: a deep green rind with darker green zigzag stripes and a soft highlight on the upper left. One clean wedge has been cut out of its upper right, and that wedge sits lifted a little out of its notch, tilted outward, so a bright watermelon-pink inside with a few small dark seeds and a thin pale-green rind edge shows both in the notch and on the wedge. Juicy and friendly, clearly a watermelon at 80 px: a striped green ball with a pink bite.",
        "parts": {
            "body": "the striped watermelon WITHOUT the lifted wedge and WITHOUT the highlight: the empty notch painted as pink flesh with seeds and a pale rind edge, so the notch reads when the wedge slides away",
            "wedge": "ONLY the lifted wedge (pink flesh, seeds, pale and green rind), its inner faces continued slightly so it can slide a little without a gap",
            "glint": "ONLY the soft highlight on the rind as a separate translucent white-cream shape, everything else transparent",
        },
        "motion": "Idle: the wedge peeks out a few pixels and slides back; the melon breathes with a hint of squash. Found: hops, the wedge pops out, turns once and clicks back in.",
    },
    {
        "id": "starfish",
        "kind": "classic",
        "row": 2,
        "names": {"pl": "Rozgwiazda", "en": "Starfish"},
        "lore": "Rudzia studies stars; this one lives in the water and has five little arms.",
        "master": "One plump, friendly five-armed starfish lying flat, seen slightly from above, arms softly rounded at the tips and very gently curled, the top arm pointing up: raspberry-pink with a warm coral blush toward the centre, rows of small pale-cream bumps along each arm, a soft glossy highlight on the upper-left arms. Clearly a starfish at 80 px: a bold, simple five-point star silhouette.",
        "parts": {
            "body": "the starfish WITHOUT its upper-right arm and WITHOUT the highlight: where that arm joined, the centre is painted complete and round",
            "arm": "ONLY the upper-right arm, its root continued well under the centre so it can lift and wave a little without a gap",
            "glint": "ONLY the soft highlights as separate translucent white-cream shapes, everything else transparent",
        },
        "motion": "Idle: a slow turn of a few degrees; now and then the upper-right arm gives a tiny wave. Found: a cartwheel, a wave and a sparkle along the bumps.",
    },
    {
        "id": "dandelion",
        "kind": "classic",
        "row": 2,
        "names": {"pl": "Dmuchawiec", "en": "Dandelion"},
        "lore": "Czupur wants to break the blowing record; one toot and the seeds all fly.",
        "master": "One dandelion seed head (a dandelion clock) on a short, slightly curved green stem with two small jagged dandelion leaves at its foot: a perfectly round, fluffy, soft white puff ball made of many tiny seed parachutes, with a faint cool blue-lavender shadow on its lower right so it reads on a cream background, and a warm glow where the light from the upper left touches it. One single seed parachute has just lifted off and floats beside the ball to the upper right. Clearly a dandelion at 80 px: a white ball on a thin stem, like a lollipop.",
        "parts": {
            "stem": "ONLY the green stem and its two leaves, the stem top continued a little up into where the ball was",
            "puff": "ONLY the round white puff ball, WITHOUT the floating seed, complete and round",
            "seed": "ONLY the single floating seed parachute, everything else transparent",
        },
        "motion": "Idle: sways on its stem; every so often a seed lifts off, drifts up and fades, and the ball is whole again. Found: a puff, three or four seeds spiral out and fade, the ball re-fluffs with a pop.",
    },
    {
        "id": "banana",
        "kind": "classic",
        "row": 2,
        "names": {"pl": "Banan", "en": "Banana"},
        "lore": "Miłka says a banana is a smile that fell off a tree.",
        "master": "One plump, ripe, glossy banana lying on its side as a wide, gentle smile (a horizontal crescent, both ends curving up, the left end a short green-brown stalk, the right end a small dark tip): a clean, bright lemon yellow (cool yellow, not orange) with soft green-yellow shading on its underside and a long soft highlight along its upper curve. Clearly a banana at 80 px: a yellow smile.",
        "parts": {
            "banana": "the whole banana WITHOUT its highlight, evenly painted where the highlight was",
            "glint": "ONLY the long soft highlight as a separate translucent white-cream shape, everything else transparent",
        },
        "motion": "Idle: rocks gently like a cradle about its lowest point. Found: a big rock, a quick flip to a frown and back to a smile with a hop, a glint along the curve.",
    },
]

# The four middle-row masters are painted against the whole current kit.
KIT_ROW2 = (
    "It joins an existing painted treasure set (coconut, hazelnut in its husk, coral hibiscus flower, turquoise pebble, peach "
    "spiral shell, blueberry bunch, golden-orange feather, red strawberry; images 2 and 3 are two of them) and must look like "
    "part of the same kit: same outline weight, glossy soft painting, warm light from the upper left, scale of detail. "
    "It is shown at 60 to 120 px inside a round leafy nest, and unfound treasures are shown as a flat silhouette, so its "
    "silhouette must read at a glance and differ from every existing treasure."
)
ROW2_REFS = ["source/treasure-kit-v1.png", "source/treasures-v2/strawberry.png", "source/treasures-v2/feather.png"]

EMBLEM = {
    "id": "giganto-emblem",
    "master": "A small round painted badge for 'Giganto's treasures': Giganto's big three-toed footprint pressed into warm golden sand inside a rounded honey-wood ring with soft gold trim. It must read clearly at 40 px, so keep it bold and simple. No text.",
}

# Delivered and approved (art/CLAUDE_HANDOFF_TREASURES.md); everything else is to do.
DONE = {"feather", "amber", "gigaflower", "crystal"}


def main() -> None:
    jobs = []
    for t in TREASURES:
        folder = f"source/motion/{t['id']}"
        jobs.append({
            "id": f"treasure-{t['id']}-master",
            "output": f"{folder}/master.png",
            "approvedCopy": f"source/treasures-v2/{t['id']}.png",
            "prompt": f"{t['master']} {KIT_ROW2 if t.get('row') == 2 else KIT} {CANVAS} {STYLE}",
            "refs": ROW2_REFS if t.get("row") == 2 else ["source/treasure-kit-v1.png", "source/motion/coconut/master.png", "source/motion/flower/master.png"],
            "alpha": True,
            "priority": 1,
            "status": "done" if t["id"] in DONE else "todo",
            "kind": t["kind"],
            "names": t["names"],
            "lore": t["lore"],
            "motion": t["motion"],
        })
    for t in TREASURES:
        folder = f"source/motion/{t['id']}"
        for name, what in t["parts"].items():
            jobs.append({
                "id": f"treasure-{t['id']}-{name}",
                "output": f"{folder}/{name}.png",
                "edit": f"{folder}/master.png",
                "prompt": f"{PART_RULES}The part to keep: {what}. {STYLE}",
                "alpha": True,
                "priority": 2,
                "status": "done" if t["id"] in DONE else "todo",
            })
    jobs.append({
        "id": f"ui-{EMBLEM['id']}",
        "output": f"source/ui/{EMBLEM['id']}.png",
        "prompt": f"{EMBLEM['master']} Square 1024x1024 canvas, the badge centred and filling about 80%. {STYLE}",
        "refs": ["source/ui-surfaces-v1.png"],
        "alpha": True,
        "priority": 1,
        "status": "todo",
    })
    jobs = keep_delivery_records(OUT, jobs)
    with open(OUT, "w") as fh:
        json.dump({"schemaVersion": 1, "request": "art/CODEX_REQUEST_TREASURES.md", "jobs": jobs}, fh, indent=2, ensure_ascii=False)
    todo = [j for j in jobs if j["status"] == "todo"]
    print(f"wrote {len(jobs)} jobs to {os.path.relpath(OUT, ROOT)} ({len(todo)} to do: {', '.join(j['id'] for j in todo)})")


if __name__ == "__main__":
    main()
