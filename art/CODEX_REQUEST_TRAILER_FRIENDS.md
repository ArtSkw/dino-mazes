# Codex art request: A1 + A6 for the other four friends

6–7 December 2026, Claude Code (art producer), after owner decision 8 in
[../docs/TRAILER_POLISH.md](../docs/TRAILER_POLISH.md). The ten frames of the Tiny pilot
([CODEX_REQUEST_TRAILER.md](CODEX_REQUEST_TRAILER.md)) for Bill, Mazu, Rocky and Giganto:
the wave breakdowns W-a/W-b/W-c, the cheer breakdowns C-a/C-b/C-c/C-d, the half smile M-a, and
the gift "awe" awe-1/awe-2. Jobs, every prompt and every attempt:
[prompts/jobs-trailer-friends.json](prompts/jobs-trailer-friends.json). Built and tested locally,
not on `main` until the owner has played them.

## How it was run

Same method as the Tiny pilot: `codex exec … -i <refs> -- "<wrapper + prompt>"`, one job at a
time, Codex's built-in `image_gen` in edit/reference mode, outputs at 1254 × 1254 RGBA with true
alpha. Each attempt is copied to `art/source/trailer/<friend>/candidates/<name>-r<n>.png`; the
selected one to `art/source/trailer/<friend>/<name>.png`, which `npm run art` picks up.

What changed from the pilot, from what the pilot taught:

- **Each friend's breakdowns sit where their own arm travels.** The V3 waves differ: Bill and
  Rocky lift between 16→17 and 18→19, Mazu and Giganto do most of the lift in one step, so their
  W-a/W-b are a third and two thirds of that one step. Placement in code: `WAVE_PLACES` in
  `src/game/actorTiming.ts`.
- **Side of the waving hand named per friend** (image right for Bill and Mazu, image left for
  Rocky and Giganto), so Codex does not mirror the wave.
- **C-a is an edit of idle-00 alone** (the pilot's r3 method), so the head stays registered and
  the code squash carries the sink.
- **Giganto's awe** keeps his short arms together in front of the chest (he cannot reach his chin).

## Checks run on every result

Head registration by phase correlation of canvas rows 60–560 against each neighbour (px at
1254²), alpha on the canvas edges, and a before / new / after strip on cream and dark green.
`npm run art` then checks that no pilot frame paints outside the friend's shared V3 canvas.

## Status per job

42 Codex runs for 40 frames, plus about 23 attempts refused by the ChatGPT usage limit on
6 December (removed from the log; nothing was generated) and one call that hung for 15 minutes
(not logged; the runner now gives up after 10 minutes and moves on).

| Friend | Frames | Runs | Notes |
|---|---|---:|---|
| Bill (Dudek) | all 10 accepted | 10 | Head within 3 px on every breakdown. C-b's painted drag streaks read a little like strands at full size; on screen for 33 ms at corner size. awe-2 moved down 10 px after selection to stay inside the shared canvas; the inhale is 11 px |
| Mazu (Rudzia) | all 10 accepted | 11 | W-c r1 left the hand at 21; r2 (with a revision note) brings it to strap height. C-a sits 10 px lower than 24 (the crouch). awe-2 moved down 6 px for the canvas; inhale 13 px |
| Rocky (Czupur) | all 10 accepted | 11 | W-a r1 copied 17 (the same failure as Tiny's W-a); r2 lifts the hand just off the other hand at belly height. Everything else within 4 px |
| Giganto | 4 in the game (W-a/W-b/W-c, M-a); 6 painted but not used | 10 | **Decision 9 (owner, 7 Dec): Giganto stays minimal**, so the cheer and awe frames are left out of the atlases (`EXTRA_SKIP` in `tools/art/v3.py`). As painted: **C-c is weak**: arms right, head registered to 28, but V3's own head move from 28 to 30 (about 30 px) still lands in one cut, now at C-c→30. awe-1 is a head turn (23 px left, 8 px down), covered by the code squash like Tiny's |

Per-frame head shifts and review notes are in the jobs file (`attempts[].head`, `review`).

**What a demanding art director would still object to.** Bill's C-b streaks. Giganto's V3 28→30
head jump is still in his plain cheer. The owner has seen the new frames for Bill, Mazu and
Rocky locally ("the rest look great", 7 December 2026); no second reviewer from another model family.

## Not done here

- A3 (mini friend from above) for the other four: not asked for.
- A second reviewer from a different model family.
