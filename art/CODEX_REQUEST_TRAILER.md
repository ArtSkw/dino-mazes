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

STATUS_TABLE

## Not done here

- Integration (atlases, `actor.ts` charts, blink patches, loaders): other agents, after owner review.
- The other four friends (A1/A6/A3): only after the Tiny pilot is approved in motion.
- Phone 2048 variants of the backdrops and A5/A8 re-exports: no painting needed, pipeline work.
