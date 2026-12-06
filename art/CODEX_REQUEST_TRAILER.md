# Codex art request: trailer polish (Tiny pilot, nests, backdrops)

5 December 2026, Claude Code (art producer), after the owner's decisions on
[../docs/TRAILER_POLISH.md](../docs/TRAILER_POLISH.md) §4b. Executed with **Codex's built-in
image_gen**, driven non-interactively (`codex exec`, one job at a time). Machine-readable jobs,
every prompt and every attempt: [prompts/jobs-trailer.json](prompts/jobs-trailer.json). Review page:
[review/trailer/index.html](review/trailer/index.html). Nothing here is wired into the game.

## Owner decisions this request follows (5 Dec 2026)

- A1 breakdown frames and A6 "awe": **pilot on Miłka (Tiny) only**.
- A3 mini friend from above + painted paw print: a variant behind a switch; **Tiny's mini and the
  paw print only**.
- A4 backdrops and A7 nests: candidates for owner review.

## How it was run

```sh
codex exec --skip-git-repo-check -s read-only -C <scratch> --ephemeral --json \
  -i <ref1.png> -i <ref2.png> ... -- "<wrapper + image prompt>"
```

- The wrapper tells Codex to call the built-in `image_gen` tool exactly once in edit/reference mode
  with the attached images (Image 1, Image 2, … in attach order) and to write no files.
- The image lands in `~/.codex/generated_images/<thread>/exec-*.png`; the runner copies the newest
  one to `art/source/trailer/**/candidates/<name>-r<n>.png` and logs the attempt in the jobs file.
  The selected attempt is copied to the job's `output` path.
- Square outputs come back at **1254 × 1254 RGBA with true alpha**, the same canvas as the V3
  frames, so breakdown frames need no rescaling.
- Every prompt names its reference images and repeats the common rules: same canvas and head
  registration as the neighbour, same brush, outline, palette and upper-left light, true alpha, no
  text, no floor or cast shadow, one frame only.

## Checks run on every result

- Head registration: phase correlation of the head region (canvas rows 60–560) against each
  neighbour, plus frill width ratio. Reported as px at 1254².
- Alpha: share of soft pixels, alpha touching the top/left/right edge.
- Side-by-side with both neighbours, on cream and dark green, onion skin at 50 %, flicker GIF
  (before → new → after) in the scratchpad, and in-motion playback on the §2.1 chart in the review page.

## Status per job

36 Codex runs (plus one probe). Head shift is measured against the named neighbours at 1254²;
"frill" is head width new / neighbour.

| Job | Output (`art/source/trailer/…`) | Neighbours / refs | Runs | Status | Review |
|---|---|---|---:|---|---|
| A1 W-a | `tiny/wave-a.png` | encouragement-16 → 17 | 3 | weak | r1 and r2 copied 17. r3 (edit of 16 alone) is only slightly below 17. Tiny's 16→17 move is small, so this frame adds little. 0 px, frill 0.999 |
| A1 W-b | `tiny/wave-b.png` | 18 → 19 | 1 | accepted | Hand at collar height, 1 px. Reads more like a lower 19 than a drag with trailing fingers |
| A1 W-c | `tiny/wave-c.png` | 22 → 23 | 1 | accepted | Beak half-closed, 0 px. Tiny's arm already drops in 21→22, a jump the chart does not cover |
| A1 C-a | `tiny/cel-a.png` | idle-00 → 24 | 3 | accepted | r1 shrank the head 2.3 %, r2 by 10 %. r3 (edit of idle-00 alone) is registered within 2 px, so the crouch's sink is left to the code squash |
| A1 C-b | `tiny/cel-b.png` | 26 → 27 | 1 | accepted | Painted green smear under the fists, half squint, 0 px |
| A1 C-c | `tiny/cel-c.png` | 28 → 30 | 1 | accepted | Arms bent out at shoulder height, eyes half-open, 0 px |
| A1 C-d | `tiny/cel-d.png` | 30 / 31 | 1 | accepted | Hands about 2 % below rest (a subtle overshoot), 0 px |
| A1 M-a | `tiny/mouth-a.png` | idle-00 → 16 | 1 | accepted | Half-open smile, body identical, 1 px |
| A6 awe-1 | `tiny/awe-1.png` | idle-00 | 1 | accepted | Chin up, pupils up-right, hands clasped under the chin. A real head turn, so the code squash should cover the cut |
| A6 awe-2 | `tiny/awe-2.png` | awe-1 | 1 | accepted | Inhale: head 5 px up and 1 % larger, small "oh", eye sparkle |
| A3 mini | `tiny/mini-top.png` (1024²) | master, 28, style anchor | 2 | candidate | r1 was a rear view with the face craned back. r2 is a true overhead view (beak, horns and frill lead) and reads at 48 px, but with the eyes hidden it reads less as Tiny |
| A3 print | `paw-print.png` (512²) | ground.webp, style anchor | 1 | accepted | Sand impression with inner shadow and lit rim, soft alpha that blends on the board sand |
| A7 empty | `nests/nest-empty.png` (1024²) | collection bg, style anchor | 1 | candidate | Leaf-and-vine ring around a pale sand hollow |
| A7 lit | `nests/nest-gold.png` (1024²) | nest-empty (edit) | 2 | candidate | r1 was a different nest. r2 is the same nest lit (silhouette IoU 0.989), so the two can cross-fade |
| A7 large | `nests/nest-gold-large.png` (1024²) | nest-empty (edit) | 2 | candidate | Same family with two mossy stones. Rounder than the 1.6:1 oval that was asked for, and a more saturated gold than `nest-gold` |
| A4 direct | `backdrops/candidates/jungle-direct-r1.png` | jungle v1 | 1 | probe | Output is limited to **1536 × 1024**, so the plate was built from tiles |
| A4 jungle | `backdrops/jungle-backdrop-v2.png` (2400 × 1600) | 6 v1 crops | 6 | candidate | Tile shifts ≤ 1 px. Local drift ≤ 2 px in every textured 240 px block (limit 24 px). No visible seams |
| A4 collection | `backdrops/collection-backdrop-v2.png` (2400 × 1600) | 6 v1 crops | 6 | candidate | Same result: ≤ 2 px drift, no visible seams in the sky, frame or parchment |

**Tiling method (A4).** 3 × 2 tiles of 960 × 960 target px at x 0/720/1440 and y 0/640. Each
v1 crop is upscaled to 1254² and given to Codex as Image 1, which repaints it at full detail with
the composition locked. The result is downscaled to 960, registered to the v1 crop by phase
correlation, and its low frequencies (24 px Gaussian) are replaced with v1's, so colour, light and
large shapes match v1 exactly while the fine detail is new. The tiles are blended with 160 px
linear feathers. Stitch reports: `art/source/trailer/backdrops/*-stitch-report.json`. Phone 2048
variants are plain downscales and are left to the pipeline.

**What a demanding art director would still object to.** W-a is close to a duplicate of 17. W-b
is a position in-between, not a drag. The wave's real arm drop (21→22) still has no breakdown;
one more frame, *W-c′*, would fix it. C-a no longer sinks, so the code squash has to carry the
crouch. Neither new head turn (awe-1, and the arm changes in general) has been seen in motion at
game size with the breath and blink layers. The mini has lost Tiny's face. The large nest's gold
is hotter than the lit nest's.

## Not done here

- Integration (atlases, `actor.ts` charts, blink patches, loaders): other agents, after owner review.
- The other four friends (A1/A6/A3): only after the Tiny pilot is approved in motion.
- Phone 2048 variants of the backdrops and A5/A8 re-exports: no painting needed, pipeline work.
