# Dino Mazes — implementation status log

Last updated: 28 December 2026 (round 38, the solved message and the buttons' sounds). Evidence below was produced on a MacBook (Apple
silicon, macOS 27) with Node 24.15, Playwright 1.64 (Chromium 1248 headless shell,
WebKit 2370). Nothing here was measured on an iPad, Android tablet or with children
yet; those rows are marked **pending**, never passed.

## Phase summary

| Phase | Status | Evidence |
|---|---|---|
| 0 — Foundation | Done | Vite 8.3.4, TypeScript 6.0.3 strict, Phaser **4.2.1** pinned, ESLint 10, Vitest 5, Playwright 1.64. `npm run build`, `lint`, `typecheck` clean. PL default + EN switch. |
| 1 — Maze engine + honest drawing | Done | 98 domain tests (1,000 seeds per profile; tunnelling, corner cuts, outside shortcuts, reversing, lift/resume, keyboard, restore, random-scribble property test). |
| 2 — Vertical slice | Done | Bill/coconut intro maze with real art, live trail, reset, celebration, persisted award. Screenshots reviewed at 1180×820 (DPR 2). |
| 3 — Replay, collection, settings | Done | 4 friends + Giganto, 6 treasures, 12 + 2 quests + generic special, cadence 6/11/16…, easier maze, 3 difficulties, hint, collection, settings, save/resume, recovery. |
| 4 — Motion, sound, usability | Done in code; **child sessions, in-motion art review and on-device audio pending** | Treasure-specific motions, collection arrival, companion reactions with cooldowns, Web Audio set, reduced motion, focus states. No supervised play sessions yet. |
| 5 — Performance, offline, packaging | Done locally; **real devices + HTTPS deploy pending** | Budgets measured (below); offline relaunch test passes; README written. Not deployed. |

## Owner review, round 2 (13 October 2026)

The owner reviewed screenshots and asked for nine changes. All are implemented and covered by
tests or screenshots; device checks are still pending as before.

| # | Request | What changed | Evidence |
|---|---|---|---|
| 1 | Centre the welcome card | Card centred on screen; nudged up only as far as needed to stay clear of the cast and the cluster | e2e "no UI overlap"; `tools/dev/review-welcome.mjs` at 4 viewports |
| 2 | One settings button, no duplicated language/sound | Top cluster is now collection + settings only; language and sound (On/Off segment) live only in "Dla rodziców" | e2e "settings is the only place for language and sound" |
| 3 | Close button cut by the panel graphic; no UI overlap | Panel leaf split out of the 9-slice (`split_panel_leaf` in `tools/art/extract.py`), placed as a non-interactive corner decoration; close button in a header row inside the frame. Also fixed: portrait intro card under the cluster, rotate toast over the board, danger button inner rectangle | e2e "no UI overlap"; layout unit tests now check hint, reset, cluster and speech area against each other and the board |
| 4 | Intro box less far right; Polish names | Friend + card centred as one group. Polish dub names (Wikipedia, *Gigantozaur*, "Wersja polska"): Bill = **Dudek**, Tiny = **Miłka**, Mazu = **Rudzia**, Rocky = **Czupur**, Giganto = Giganto. All Polish quest prompts re-declined | unit test "Polish dub names"; e2e names test |
| 5 | One friend on the play screen, clickable with a bubble; butterfly only after 2–3 resets; smaller treasure | Quest chip removed. Tapping the corner friend shows a speech bubble (quest first, then the friend's own lines and kind lines). (A chat cue badge added here was removed in round 3.) Butterfly appears after **2** resets that cleared real drawing (count saved with the maze), flies in and settles on its button, in the rail opposite the friend. Treasure size 0.84 → 0.62 of a cell | e2e bubble + butterfly tests; storage tests for the reset count |
| 6 | "Kolejna przygoda" in wood, centred | Wooden 9-slice button centred on the screen | e2e checks class and centre |
| 7 | Apply "make interfaces feel better" | See [UI_POLISH_REVIEW.md](UI_POLISH_REVIEW.md) | — |
| 8 | Consistent icons from a library | Phosphor Icons 2.1.1 (MIT), bold weight, one family everywhere | — |
| 9 | Sharper characters, double frames, more 2D ideas | Codex/GPT Imagegen handoff: [../art/CODEX_REQUEST_V3.md](../art/CODEX_REQUEST_V3.md) with 185 jobs | Not generated yet (Codex) |

## Owner review, round 3 (13 October 2026)

| # | Request | What changed | Evidence |
|---|---|---|---|
| 1 | Remove the chat badge stuck on the friend | Badge removed. A tap makes the friend squash-and-stretch at once, play its wave, and show the speech bubble; nothing is drawn over the artwork | e2e checks the friend's button has no children |
| 2 | Settings button jumps between screens; collection and settings sizes differ; basket looks like e-commerce | `clusterSpec` in `src/platform/layout.ts` gives one size and one top-right row for every screen (column only if a landscape rail is too narrow). Basket replaced by Phosphor's treasure chest (bold). A painted chest is proposed for Codex | layout unit test; e2e compares both buttons across welcome, intro and play |
| 3 | Polish letters look different from the rest | Root cause: Fredoka 5.3.0 contains only ó and ł of the Polish set; ą ć ę ń ś ź ż (and capitals) came from a fallback font. Replaced by **Baloo 2** (OFL), declared in `src/fonts.css` with per-subset unicode-range, weights 600/700/800, woff2 only (≈ 105 KB) | `tests/domain/fonts.test.ts` reads each woff2 cmap; it fails on Fredoka (missing ąćęńśźżĄĆĘŃŚŹŻ) and passes on Baloo 2 |

## Owner review, round 4 (13 October 2026)

| # | Request | What changed | Evidence |
|---|---|---|---|
| 1 | Welcome card centred in the empty space; Giganto a bit bigger, the four friends a bit smaller | The card centres between the top controls/foliage and the heads of the friends standing under it, and never touches any painted friend. Cast slots use each friend's real frame aspect and a target height (Giganto 1.08 × base, friends 0.88 ×), Giganto hugs the left edge, plants stand in the seams below the faces | `tools/dev/review-welcome.mjs` at 4 viewports; layout unit test (Giganto taller, nobody off-screen) |
| 2 | "Ekran startowy" out of settings; next to the other buttons while playing, hidden on the home page | Home button removed from settings; a round home button joins the top-right row on the intro, play and reward screens (to the left, so chest and settings never move) | e2e: absent on welcome and in settings, present and equal size in the maze, returns to the welcome screen |
| 3 | Friends (Giganto especially) larger in the maze; butterfly after 3 resets, beside the friend; nicer flight | Friends are sized by target height (≈ 36 % of the viewport, Giganto ×1.22, may bleed 12 % off the left edge); the board leans away from the friend when there is spare width. Butterfly unlocks after **3** fresh starts and waits beside the friend (above the head in landscape, by the paws in portrait). New flight: smooth spline at constant speed, banking, speed-linked wing beats, sparkle trail, a loop around the friend's head, slow landing, the friend waves, and the button appears exactly on landing. Speech bubbles sit beside the butterfly and use an SVG tail aimed at the friend's head | layout unit tests for all five friends × six viewports; e2e "butterfly after three fresh starts … lands beside the friend" |

Measured visible-content boxes per character frame are now part of the asset manifest
(`content`, `contentActive`, written by `tools/art/extract.py`); only JSON changed when re-run.

## Owner review, round 38 (28 December 2026): the solved message, the sound of buttons

Two remarks after playing the live version ([TRAILER_POLISH.md](TRAILER_POLISH.md) decision 26).

- **"Nowy skarb: …!" is centred on the screen** (`layout.ts` `bannerRect`), not on the board, which stands
  off the middle beside a friend. It still keeps clear of the round buttons and of the first row's
  corridors; only on a 320 px phone it covers a little of the solved maze (it had no room there before).
- **Two button sounds, by what a button is made of** (`ui.ts` `button`): a leaf rustles, all others click.
  Buttons that were silent (the confirm dialog, "easier maze", start over, the motion switch) follow it too.
- **The first tap of a visit beeped:** the recording was not decoded yet and a synthesised stand-in played.
  The two button sounds are fetched ahead and the first tap waits for its own. Measured on a new visit:
  the leaf 56 ms after the tap, where the version before played the beep at 57 ms.

Tests: `tests/domain/buttonSound.test.ts`, layout tests, e2e "a leaf button sounds like a leaf". Not
checked: by ear, on a real iPad or phone.

## Round 37 (28 December 2026): six small things left over from round 36. Live (#9)

- **Friends on an upright phone's first screen** are a fifth bigger: they huddle, with backs and arms
  overlapping and every face free (`castSlots`). Tablets and sideways phones as before.
- **The opening's sweep on a phone:** the fan stands before the banana leaf, so the cut end of its stalk
  is never seen; the copper twig grows from behind the fan too.
- **"Kolejna przygoda":** beside the words is the arrow's place. On a rail too narrow for that it stands above
  them, as big as the one on "Wróć", which has the same place while drawing.
- **Settings on an upright phone:** the help text that does not fit fades out at the panel's edge. Sideways a
  switch stands there, so the edge is only soft and the switch's word keeps its contrast.
- **A new quest in another place** can be read about 1.8 s after "Graj" (was 2.2): the leaves go at the
  pace of all the others, the place is empty for 0.4 s (was 0.5) and the card follows the friend by 0.28 s
  (was 0.4). Giganto's walk keeps its times.
- **The offline test of Giganto's walk** runs on a small screen (720 x 500). With all
  drawing done by the processor, as on GitHub, it takes 31 s in all; on 1180 x 820 one of its waits ran into
  its 30 s limit, the same failure that stopped the release of #7. No limit was raised.

## Owner review, round 36 (28 December 2026): quieter places, leaves in the jungle. Live (#8)

- **The line** (`ribbon.ts`) was drawn anew each frame from up to 40 000 corners, in every place; that,
  not the water, was the slowness. It is now about a quarter of that. Frame with the GPU's work while
  drawing, on a MacBook: jungle 5.5 ms, shallows 5.4, glade 5.4, gully 4.6.
- **Shallows:** fewer, fainter, slower rings. **Glade:** no pool of light on the path, dimmer fireflies,
  never more than 3 flowers open at once. **Gully:** as it was.
- **Jungle:** single leaves over the path, on a share of the straight edges, never by the treasure or
  the way in. The line pushes them aside and they swing back.
- **The leaves before Giganto's walk** stood shut for 0.8 to 0.9 s, now 0.1 to 0.3 s. His pictures are
  unpacked before they are needed, and the work begins as soon as the leaves hide the screen. Memory at
  the worst moment stays at 87.7 MiB (limit 96).
- **Independent review** of this part: one must-fix (below 21 frames a second the leaves' spring swung
  itself up without end; it now takes short steps whatever the frame, and a test plays a slow tablet)
  and smaller ones, fixed: softer leaves in two greens, longer on phones; unpacked pictures are let go of
  once they are on the GPU; a film that is fetched but not unpacked is waited for up to 1.5 s.
- **Friends' reactions:** talking, cheering, marvelling and standing by the treasure board are now done by
  the same bending figure that greets, for all five. No painted reaction frame is drawn any more, and a
  test fails if one is. Giganto got a jaw of his own cut from his plate, and he uses it only to speak.
  The painted reaction sheets left the game: the build is 8.0 MB smaller, the offline download 1.36 MB.
- **Settings:** "start over" is offered on the first screen too, as soon as there is something to clear.
  The "friend runs the path" trial is gone: it had a picture for one friend only.
- **The first screen is a place of its own** (TRAILER_POLISH decisions 24 and 25): the waterfall behind the
  friends, the sign on a mossy branch, a hibiscus and a hummingbird on it and on the start view's leaves.
  Every way between it and a maze, also in the jungle, goes through the leaf curtains, shut for 0.18 to 0.26 s
  (0.6 to 0.7 s at first, which felt like waiting). The friends and the quest card come up behind them:
  after "Graj" the quest can be read and pressed at 0.8 to 1 s (was 2.2 to 2.4 s), at home everybody is
  there at 0.7 s (was 2.1 s). `tests/e2e/pace.spec.ts` holds this on a stepped clock. A new quest in
  another place, the passages between places and Giganto's walk keep their times.
- **The leaf curtain is new: giant leaves** (TRAILER_POLISH decision 25). Nine pictures instead of eight
  layers, every leaf another kind: 0.68 MB (was 1.21), 6.47 megapixels (was 6.55). `tests/domain/leafCurtain.test.ts`
  proves for 19 screen shapes from 320 x 568 to 2560 x 1080 that the shut curtain has no gap, also while it
  sways, that no straight picture edge shows, and that in the opening's sweep nothing shows through the
  joint; looked at in ten sizes from 360 to 1920 px wide. The times of the ways are as before (above).
- **Memory:** first screen 51.8 MiB on a tablet and 51.4 on a phone (was 52.7 on both), home again after a
  maze 57.1 and 56.5 (was 79.1 and 71.0): the ground and the waterfall take turns. The whole first
  opening stays under 96 MiB: 95.6 at its worst with the new leaves, where the first touch used to reach 101.2. First load
  +125 KB on a tablet, +108 KB on a phone. Frames on the first screen: 16.7 ms as before.
- **Little motion, phone:** the title was too small and its vines hung beside the rope loops, because the
  sign was measured a millisecond before it had its width. Fixed, with a test.
- **Open:** the test "when its music cannot be fetched the discovery is left bare" waits a fixed time and
  fails now and then when many tests run at once, on the code before this change too (4 of 6 runs).

Checks of this part: 908 of 908 unit tests; places and walk pass in Chromium and in WebKit (53 of 53
there); offline 5 of 5 on the release build. **Open:** "tiny greets on one picture" measures 1.015
against a limit of 1 in Chromium 1255. The code of round 35 gives the same number, so this round did
not cause it; the newer browser is the likely reason, not proven. The limit was not raised.

### Buttons: leaf and wood (28 December 2026)

One family for every button and switch ([TRAILER_POLISH.md](TRAILER_POLISH.md) decision 23): the painted leaf
leads, wood is the second choice (and "Kolejna przygoda", where a leaf got lost in the green), tools sit on a maple disc, red wood erases the game. The switches in settings
are one width and say "Tak" / "Nie". The two old 9-slice pictures are gone.
On phones the count ("×2") sits on the nest's corner and no longer covers the treasure.

### Before the release (28 December 2026)

Merged with the saving and offline fixes (#6). A code review of the whole round found seven rare faults, all
fixed: the waterfall went missing when a phone was turned and turned back before the other picture came, or
came late and was not shown; without WebGL the game did not start (the water's shader); on a very slow network
the stage chest could be left out; the friend by the board could stand upside down as a still picture, show
an empty picture after a failed load, or freeze when reduced motion was switched on and off. Tests:
`tests/domain/firstPlace.test.ts`, `tests/e2e/friend.spec.ts`.

An independent look at the whole said ship. What it left for later is round 37.

## Owner review of 2.0, round 35 (27 December 2026): a new opening, greetings, Giganto in full view

The owner played 2.0 and asked for a better opening, natural tap greetings without squeaks, and for
Giganto to be seen walking to the next place. Direction in [TRAILER_POLISH.md](TRAILER_POLISH.md)
decisions 20 to 22. **Live on `main` 27 December 2026** (pull request 5).

- **Opening "The hill blinks"** (`openingHill.ts`): 8 s on the day's first launch, 2.5 s later that
  day, a calm fade with reduced motion, with one piece of music made for it (`hillMusic.ts`).
- **Greetings and gestures** (`greetings.ts`, `gestures.ts`, `arm.ts`): each of the five is one bending
  picture with the arm as its own piece. The four small friends say a short hello or laugh, and the
  mouth follows the recording; Giganto lowers his head and rumbles. While the child does nothing,
  they look around, scratch, sniff or giggle, each in their own manner.
- **Giganto's walk** (`giantPassage.ts`, `giantRoute.ts`, `giantWalk.ts`): four ways, each with its own
  scenery and landing (water, grass, dust, leaves) and the sound of its ground. The old shadow
  behind the leaves is gone. Only the coming way is loaded, during Giganto's maze: 1.0 to 1.5 MB
  each, 4.25 MB for all four.
- **Sideways phones:** the sign stands beside the buttons and "Graj" covers nobody.
- **Offline voices:** the page used to keep none of them on the first visit; now it keeps them all.
- **Memory** (textures, counted, limit 96 MiB): the opening's close-up 95.5; the four ways 85.1, 87.7,
  86.8 and 84.9, from the reward screen until the next friend stands there, whatever loads early or late.
- **Independent review** of the opening and the greetings: one must-fix (a friend kept the hand up when
  "Szukajmy!" was pressed during the hello) and smaller ones, all fixed. While checking them, two
  faults of the opening on upright screens were found and fixed (a straight edge of the big
  leaves; friends ending above the foot of the screen).
- **Independent review** of the walk: one must-fix (Giganto's own sheets stayed beside the film for its
  first second, up to 130 MiB, and the memory test began too late to see it) and smaller ones,
  all fixed. His figure is now prepared in slices of 4 ms during his maze.

Checks: 902 unit tests; e2e 155 passed in Chromium and 151 in WebKit (three run in Chromium only). One
more WebKit test asked too early whether the figure was prepared; it now waits, passes five times
of five, and still fails when the preparation is taken out. Offline 5 of 5 on the release build. The first screen is 4.90 MB (2.0: 5.26), the
whole build 35 MB (28).

Not checked: a real iPad or phone, and loudness by ear on a device. On an old tablet putting up a
film may still hold the shut leaves for a second or two.

## Version 2.0, round 34 (26 December 2026): the maze travels, the friends bend

**Live on `main` 27 December 2026** (pull request 4). After each of Giganto's mazes the place changes:
jungle, shallows, glade, gully. All five friends are one bending painting each. Decisions 17 to 19 in
[TRAILER_POLISH.md](TRAILER_POLISH.md). Its opening and its passage behind the leaves were replaced in
round 35.

## Trailer polish, round 33 (9 December 2026): a middle row of treasures

The collection was two rows of four with an empty band between them. Four new classic treasures
(watermelon, starfish, dandelion, banana) are now its middle row, 12 classics in 3 × 4; direction
and the as-built motion in [TRAILER_POLISH.md](TRAILER_POLISH.md) decision 15. **Live on `main`
9 December 2026**, after the owner's look and a pre-release security and performance review (one
must-fix, the portrait scene left out of the offline cache, fixed with a gate; four should-fix
items fixed).

- Art: Codex masters on the kit references, painted parts as edits of each master, registered with
  `art/review/treasures/register_row2.py` (the starfish arm is drawn over the body with a soft
  root). The rig atlas is now two pages (743 KB).
- Content: each new treasure is wished for by two friends (8 new quests, 24 in all, six per
  friend), names, "found again" lines, voice lines in Polish and English (ElevenLabs, checked with
  Scribe: 273 takes, 0 flagged) and four find sounds (provisional take 1, waiting for the owner's
  ear).
- Load: treasure stills are no longer preloaded. Each maze fetches its own still and releases the
  earlier ones; the collection's images come with the first maze or when the collection opens.
  A still that arrives late skips the reveal flight and appears in its clearing; one that fails
  leaves the clearing empty instead of an error screen. Tablet profile: 4.93 → 4.77 MB, welcome
  3.7–4.3 → 3.5–4.0 s. The collection opened before any maze now shows its nests (it used to show
  empty-image frames).
- The collection board (owner, same day; [TRAILER_POLISH.md](TRAILER_POLISH.md) decision 16): a
  painted 9-slice board over its own scene (landscape and portrait), the close button on its
  frame corner, one inset to the title on every screen, the scene visible above and below it
  (on phones it fills almost all). With "Kolejna przygoda", the board keeps clear of the button
  as fitted to its label.
- Checks: 373 unit tests; e2e 120 passed, 2 skipped (Chromium + WebKit), including the middle row, the board clearances at four sizes, the first screen
  fetching no treasure, a new treasure's find and a late still. A fresh-context review found two
  must-fix items (an old e2e count, the starfish arm stacking its idle and find waves past 16°)
  and late-still edge cases; all fixed.

## Trailer polish, round 32 (5 December 2026): living friends, the reward journey

The owner's trailer brief and its reward addendum; direction in
[TRAILER_POLISH.md](TRAILER_POLISH.md). Branch `game-fixes-repo-onboardin-2c67120e`, not yet
on `main` (waiting for the owner's look). **Live on `main` 6 December 2026** after the owner's
review (one cheer per treasure, one-line buttons, no sound rattle) and a pre-release security and
performance review (no must-fix; six should-fix items fixed).

**Friend temperaments, live on `main` 6 December 2026** (6942216). Mazu, Rocky and Bill now play
their existing frames in their own temperament (`TEMPERS` in `src/game/actorTiming.ts`): tempo,
wind-up squash, landing and pump beats, happy bounces on the held smile, and a look at the gift
before smiling. At the landing there are sparkles and a light ring; at the gift, a soft glow
(the existing `spark` texture). No new art and no change in tablet load time (drawable ~3.6–4.0 s,
4.76 MB, same as before). Tiny and Giganto are unchanged. Checks: 359 unit tests; e2e 96 passed,
2 skipped (Chromium + WebKit).

**Navigation icons "stamped wood", live on `main` 7 December 2026** (after the owner played it;
pre-release security and performance review: no must-fix, two minor items fixed). Decision 14 in [TRAILER_POLISH.md](TRAILER_POLISH.md): home, settings, Wróć, Kolejna
przygoda, ✕ and Graj use the game's own chunky glyphs (`src/ui/icons.ts`) instead of thin Phosphor
outlines; the painted chest is smaller (70 % of the disc) and its reward flight measures the chest's
resting box. Each button has one gesture on hover (mouse) and press. A fresh-context review found
three must-fix items (hover hid the press, reduced motion stripped the cog's teeth and the press
feedback) and two should-fix (the chest landing 14 % small on its stepped-back disc, the cog
jumping back on a mouse click); all fixed, with e2e checks. Button sounds (`ui-home`, `ui-gear`,
`ui-back`, `ui-chest`) are in `audio/cues.json` but not generated: the ElevenLabs account returned
"payment_required" (failed or incomplete invoice). Owner round 2 the same evening: chest 70 % of the disc;
on the hover its lid lifts off the base (the hinge turn looked like caving in) and on the press it
shows its painted open pose; every arrow beside a label is the label's ink and weight (the cream
arrows on Wróć and Kolejna przygoda were their own colour), now one shared rule with an e2e gate
("glyph ink matches its label", proven to fail on the old arrows). Checks: 372 unit tests; e2e 104
passed on Chromium and WebKit (in the last full run three known timing flakes; on a repeat 17/18,
the "Kolejna przygoda" position flake once); one sheet of every button on every screen; real-time hover/press
captures at 1180×820; the next label stays on one line at 390 px. Not checked: iPad and phone at their real frame
rate, `:active` on a real iOS device.

**Calmer passages and Giganto's greeting, live on `main` 7 December 2026** (after the owner played
it). Owner decisions 11 and 12 in [TRAILER_POLISH.md](TRAILER_POLISH.md): the bush
parts first and the friend rises through it on a calmer spring per temperament, she sinks with a
settle squash and the bush closes after her; the welcome cast sinks and rises in order; in the
collection she sinks before the circle folds shut. Giganto answers a tap with one slow raised hand
(≈ 2 s) instead of the quick double wave. Bug fixed on the way: after "Kolejna przygoda" the old
friend popped up for a moment at the lower left and vanished (closing the collection scheduled her
return; the next maze's duck did not cancel it). Decision 13: no plant covers a friend's face
(Miłka's fern hid her beak on the quest stage). Pre-release performance, leak and security review:
no must-fix; four minor items fixed (a stale cast-drop handler, ducks on destroyed sprites, idle
iris style writes, a forced layout on every close); the sinking cast keeps breathing. Checks: 372
unit tests; e2e 98 passed on Chromium and WebKit (the known "Kolejna przygoda" position flake 1/8
on a repeat); real-time captures of every passage (1180×820); game bundle +2.2 kB gzip, no new
assets. Not checked: tablets and phones at their real frame rate.

**A1 + A6 for the friends, live on `main` 7 December 2026** (bcc1a8a, after the owner played
it locally). Owner decisions 8 and 9 in [TRAILER_POLISH.md](TRAILER_POLISH.md): Bill, Mazu and
Rocky get Tiny's ten pilot frames; Giganto stays minimal and gets only the wave breakdowns and
the half-open jaw (40 Codex frames painted, 34 in the game; request and per-frame review in
[../art/CODEX_REQUEST_TRAILER_FRIENDS.md](../art/CODEX_REQUEST_TRAILER_FRIENDS.md)). Each
friend's wave breakdowns sit where their own arm travels (`WAVE_PLACES`, `placeBreakdowns` in
`src/game/actorTiming.ts`); the temperaments keep playing on top of the breakdowns; Tiny's
charts and atlases are unchanged. GPU, play and reward, corner set: Bill 28.6, Rocky 34.0,
Mazu 42.4, Giganto 42.8 MiB (worst friend within PRD §9's 96 MiB; with Giganto's full set it was
52.6 MiB and over). Decision 10: Giganto no longer cheers; at the solve he studies the board
and stomps once, and the ground answers (shake, "bum", plants shiver, leaves). The friend's hello
wave on arrival no longer cuts a solve short (it was forced; a fast solve lost its cheer).
Checks: 366 unit tests; e2e 97 passed, 2 skipped, 1 known flake (the collection's "Kolejna
przygoda" position is read mid-animation; it fails 2 in 10 on the previous `main` too).

- **Friends.** A new actor (`actor.ts`, `actorTiming.ts`) plays painted frames on timing charts:
  breath, glances, blinks (33/83/50 ms), anticipation; the corner swap happens hidden: she ducks
  behind her bush and pops up through it in the corner, plants grow and duck with her.
- **Tiny pilot (A1/A6).** Eight breakdown frames (wave, celebration, mouth) and two "awe" frames,
  lazy in the play atlases; `actor.awe()` plays at the gift reveal; other friends hold the
  content smile.
- **Mazes.** The maze grows out of the quest treasure's landing (spring from the clearing); the
  old one sinks toward its clearing, prints sink into the sand, the solved line draws back.
- **Act 1 (scene).** The line glows, a light runs it and presses painted prints in its wake;
  found: burst in two sizes, a ring of gold through the hedge, a canopy shower; a new treasure
  rises to hero size over a dimmed board (awe), the stage chest (512 px) hops down, opens and
  catches it; a repeat find goes straight in and the chest hops home.
- **Act 2 (UI, `collectionLife.ts`).** The collection opens out of the chest, the treasure flies
  into its painted nest, the friend celebrates inside, "Kolejna przygoda" in the lower right off
  the line; the banner is centred on the board.
- **Trial switch (A3):** "Przyjaciel biegnie po ścieżce" (off by default): a top-down mini runs
  the line instead of the light.
- **Backdrops.** HD jungle and collection (2400×1600) load after the first maze and blend in.
- **Load (tablet profile, 10 Mbps/40 ms, 3 runs each vs `main`):** gate 3.2 s, welcome 3.4 s,
  drawable 3.7 s — unchanged; the reaction atlas lands ≈ 0.2 s later (+0.2 MB, Tiny's new
  frames), after the friend has already entered.
- **Checks:** `npm run check` 354 passed; build clean; e2e Chromium + WebKit 95 passed,
  2 skipped, 1 flaky under load (reward journey, Chromium; 3/3 alone).
- **Not done:** blink patches for half-lids (K2) were declined by the actor agent; awe has no
  blink; the stage tier blinks fully closed; no breakdown between wave frames 21→22.

## Owner tablet test, round 31 (29 October 2026): a lost touch no longer blocks drawing

On an older iPad, in Giganto's giga flower maze (the 7th or 8th), no touch could start the
path: everything else worked (animations, "Wróć", the home screen, tapping Giganto).

- Cause: `PointerAdapter` draws with one pointer at a time and ignored every press while it still
  held one. When the browser never delivers a pointerup or pointercancel (a system gesture, a
  palm), that stale pointer stayed held forever. Neither "Wróć", nor the home screen, nor a new
  maze released it. Only an overlay, a resize or hiding the page did.
- Fix: a new *primary* pointer replaces a stale one (a primary touch means every earlier touch has
  ended). "Wróć", a new maze and leaving the play screen interrupt any held stroke, so its late
  moves draw nothing.
- Not reproducible from here: WebKit at 1024×768, 1080×810 and 1112×834 (both orientations), the
  real maze 5 → Giganto flow and Chromium at 6× CPU throttling all drew normally. So the lost
  pointerup is the cause that matches the owner's report, not one observed on the device.
- Still open: a thumb or palm resting on the screen *before* the drawing finger lands makes that
  finger non-primary, and it is ignored by design (plan §4.2). The owner decides whether to accept it.
- Evidence: e2e "a touch whose end never arrives blocks neither the next touch nor "Wróć""
  fails on the previous code (route 0 instead of 3) and passes now. Full check, 321 unit tests and
  88 e2e (Chromium + WebKit) are green.

## Owner review, round 30 (24 October 2026): a slip at a junction is not a choice

The ink got stuck when a finger drifted a little toward a side opening at a junction, or
overshot a turn into the corridor straight ahead: the route committed to that corridor once the
ink was 0.22 of a cell into it (about 15 px, 3 mm on a tablet), and since the trail cannot go
back, only "Wróć" helped. Measured on 150 9 × 9 mazes: a drift of 0.25 cell stuck the ink at
every junction (859 of 859 straight past a side branch, 486 of 486 overshoots at a turn).

- `commitDepth`: the route commits to a corridor only once the ink is 0.7 of a cell into it
  (first 0.45; the owner then dipped a finger a little way into a wrong corridor and could not
  come back, so it was widened). Deeper is a real choice, and "Wróć" stays the way back.
- Corner assist also goes straight on: ink that drifted into a side opening comes back out
  through the junction's centre instead of stopping at the hedge corner.
- The ink drawn in an opening the route did not commit to is dropped when the ink leaves it, so
  a slip leaves no spike in the trail.
- Result: drifting up to 0.4 cell beside a junction, or dipping 0.6 cell into a wrong corridor
  and back, never blocks; going 0.9 cell in commits to that corridor.
- Tests: "a finger drifting into a side opening at a junction can still carry on" and "a finger
  that dips into a wrong corridor and comes back can still carry on, unless it went deep" (both
  fail on the previous engine). 321 unit, 87 e2e passed (1 skipped).

## Owner review, round 29 (24 October 2026): tablets keep big-screen mazes

Landscape iPads got simpler mazes than a computer: 7 × 7 on a 1180 × 820 iPad, and 5 × 5 at
every level on 1024 × 768, 1080 × 810 and 1366 × 1024. Two causes: a 9 × 9 maze has 40–45 px
corridors there (the floor was 48), and the friend-room check rejected every grid but the
smallest on 4:3 screens, although a smaller grid gave the friend hardly more room.

- Corridor floor 48 → 40 px (`MIN_CORRIDOR_PX`), owner's choice of complexity over width.
- `boardPitch`: in landscape the board is drawn smaller rather than squeeze the friend below
  85 % of its full height (`FRIEND_KEEP`); the strip check and `minFriendStrip` are gone. The
  grid is fitted for the friend who hosts the maze.
- Landscape candidates gain a tall 7 × 9 before 9 × 7: on 4:3 iPads it leaves the wider friends
  room where 9 × 9 cannot.
- Effective grids, hard → grand (corridor px): 1024 × 768 7 × 9 or 9 × 9 (41–44); 1080 × 810
  9 × 9 or 7 × 9 (41–44); 1133 × 744 9 × 9 (40); 1180 × 820 and 1194 × 834 9 × 9 (43–45);
  1366 × 1024 9 × 9 (52–56), 11 × 9 at master/grand (43–47). Computers gain too: 1366 × 768
  9 × 9 (was 9 × 7), and 11 × 9 at master/grand there and on 1440 × 900 (was 9 × 9).
- Tests: iPad sizes added to the layout collision tests; new tests for 9-row mazes on every
  landscape iPad and every friend, and for FRIEND_KEEP. `tools/dev/review-tablet.mjs` shoots
  mazes at iPad sizes. 319 unit, 87 e2e passed (1 skipped).
- Pending: drawing a 40 px corridor with a child's finger on the family iPad.

## Owner review, round 28 (16 October 2026): banner, hideouts, resume fix

- "Nowy skarb" is about the whole quest, so it sits at the top middle of the screen, not of the
  maze: 44 px from the top where the round buttons leave room (landscape), else 38 px under them
  (lowered a little for air above it, checked at 393×852, 852×393, 1180×820 and 1440×900).
- No "turn your device" suggestion on phones any more (their mazes follow the screen); portrait
  tablets keep it.
- Opening: the four friends' leafy hideouts form a group centred on the screen (`popupSpots`), a
  row in landscape (raised a little so the left one clears Giganto) and two rows of two in
  portrait. On a 393×852 phone they are about 164 px instead of 79, on 852×393 178 instead of 118.
  The hop down to the cast slots is unchanged.
- Fix: a game started at 'master' or 'grand' was dropped by the save validator on reload, so
  "Graj dalej" never came back at the top levels. Both are now valid.

## Owner review, round 27 (16 October 2026): phone mazes follow the screen

- Phones always got a 5×5 square: no grid reaches the 48 px tablet corridor there, so the fitter
  fell back to the smallest. Phones now have their own grids along the screen (`phoneGridCandidates`:
  5×9, 5×7, 5×5 in portrait; 9×5, 7×5, 5×5 in landscape) and their own floor (30 px, or 88 % of a
  5×5 on the same screen for the smallest phones). 393×852 and 360×780 get 5×9, their landscape
  sides 9×5, 375×667 gets 5×7 / 7×5; the tutorial stays the fixed 5×5. On a landscape phone the
  9×5 corridors are as wide as the old 5×5.
- New 'medium' profiles for 9×5 and 5×9: 3–5 real branches, route ≥ 13 cells (the old phone 5×5:
  2–4 and ≥ 7; a 9×7 tablet maze has a median of 4 branches, route 13). The level cap stays 'medium'.
- Rotating the screen turns the same maze, trail and all (owner decision): `turnMaze` mirrors it
  across its diagonal, so the bottom entrance moves to the right side and back, never to the
  friend's lower-left corner. The session stores `turned`, and a saved game resumes turned, or
  turns back if the screen was rotated meanwhile. The friend stays; only the board is repainted.
  Applies wherever a non-square maze would get clearly wider corridors turned (tablets too).
- Tests: 1,000-seed validity for both new profiles, turn invariants (valid tree, same route,
  entrance side and half, twice = original, a trail turns and still leads on, exact rebuild),
  phone grid choices and corridor floors, the `turned` save flag, and an e2e that draws in
  portrait, rotates, reloads, rotates back and solves (Chromium and WebKit).

## Owner review, round 25 (16 October 2026): treasure stings that do not echo the win tune

The flower's and the strawberry's magical stings (a harp run, a pizzicato hop with a celesta
twinkle) sounded like the win tune they follow. Both are remade as quiet, non-melodic textures
(petals unfolding with one faint shimmer; a ripe strawberry picked with a soft pop), mastered a
little quieter (−18 LUFS); take 1 is in the game until the owner picks on the listening page.
Round 26: the strawberry's take 1 kept; the flower's was dry and buzzed at its end, so it is made
again like the feather (an airy swish, one soft round chime, the `gentle` style) with soft leaves.
The owner picked its take 2.

## Owner review, round 24 (16 October 2026): the vines, the quest card on small phones

- The vines above the sign looked cropped: on a phone the sign hangs low, so a vine must be about
  twice as tall as its art, and `object-fit: cover` enlarged it and cut its leaves along a straight
  line. The vine is now its looped end at its own proportions with a stem segment repeating above
  it (`VINE_STEM`, source rows 454–864: only stem on both rows, same place and width, so the tiles
  join without a seam). Nothing is stretched or cropped any more.
- The quest card's treasure, name, text and button scale with the height on short screens
  (portrait under 760 px, landscape phones), and the card measures its content after it is placed
  and grows around its middle when something would stick out, never past the top bar or the
  screen. Checked at 360×640, 375×667, 360×740, 390×844, 844×390 and 667×375: all content inside
  the frame.

## Owner review, round 23 (16 October 2026): no double sound, phone proportions

- Tapping a friend no longer plays the little pop before its voice: the pop plays only when
  nothing is said (voices off, or a line without a clip).
- Button words never wrap (`white-space: nowrap`): "Graj dalej" had broken onto two lines on a
  phone, where the leaf frame leaves about 150 px for text.
- Phones: the welcome sign takes 92 % of the width (was 74 %) and the "Graj" button is a size
  smaller (1.45 rem, 68 px tall), so the sign leads; "Szukajmy!" on the quest card is smaller too
  (1.4 rem, 64 px), and the card hugs its content a little closer (46 % of the height).
- Tried and dropped: making the five welcome friends larger on a narrow phone. They are limited by
  the width; letting the row run past the edge clipped Bill's face, so the row still fits the
  screen.

## Codex delivery: a high-fidelity, layered entry (16 October 2026)

The start screen's curtains looked low-res on a desktop (one 1024 × 1536 painting per side,
stretched about 3× on a large Retina window). Codex delivered layered curtains
(art/CLAUDE_HANDOFF_ENTRY.md): back, mid, front-top and front-bottom per side on one canvas, a
painted backing (a glowing clearing seen between the curtains) and six single leaves.

- `tools/art/entry.py` trims each layer to its painted area with its canvas offset, stores the
  soft back layer at 75 % size, and compresses back/mid harder than the sharp front leaves
  (1.40 MB in all; the old pair was 0.39 MB). The old one-piece curtains are gone.
- The curtains are sized by the screen's height now (each still covers at least 42 % of a very
  wide window) with Codex's 48-canvas-px margin beyond the outer, top and bottom edges, and the
  backing shows between them: about 1.2× magnification on a 1440 × 900 window at 2× instead of 3×.
- While waiting, every layer sways in its own rhythm (front most, back least, within Codex's
  tested ±24 px / ±1.5°) and on a desktop the layers follow the mouse at three depths. The start
  leaf bursts into the painted leaves; parting, the front layers go first and the back last, and a
  few painted leaves drift down over the opening.
- The curtain images load only when an opening is planned (never in the test hooks), with high
  fetch priority, since they are the loading screen.
- Measured (production, 10 Mbps profile): without an opening, drawable 3.7 s, 4.57 MB. A first
  visit with the full opening shows the start button at 5.1 s (6.9 MB: the opening's own art plus
  the curtains), about 0.85 s later than with the old curtains; later visits come from the cache.
- Codex's review JPGs and GIFs stay out of the repository (`.gitignore`).

## Owner review, round 21 (16 October 2026): banner, quest card, name, README

- "Nowy skarb" sits in the free space above the maze when there is room (portrait phones),
  centred on the board; on tablets it stays over the board's top edge. The rotate hint shows only
  while drawing, so it never covers the banner.
- Portrait quest card: even gaps above (to the top bar) and below (to the friend's head), 43 px on
  a 390×844 phone (round 22: one spacing step lower than round 21's 45/55 split).
- Round 22: on a portrait phone the friend's speech bubble stands above its head and may use the
  screen's width (up to 300 px) instead of the narrow strip beside it, so lines read in two rows.
- The browser tab and the installed app are called "Dino Mazes" in every language (title, web app
  manifest, iOS home-screen title); the painted sign keeps "Dino Labirynty" in Polish.
- README: a preview of the welcome screen (`.github/preview.jpg`, English, 1600×1000) and lines
  on the voices, sound and phones.

## Owner review, round 20 (15 October 2026): phones

The game is made for tablets; phones (shorter side under 500 px, `isPhone`) now get their own
touches:

- Round buttons (home, chest, settings, butterfly) are 62 px instead of 56.
- Portrait: the maze sits in the middle of the screen (clamped so the friend and "Wróć" keep their
  strip); the quest card is centred with the friend smaller (32 % of the height instead of 42 %)
  and clear of the card; the "rotate" suggestion sits under the top bar, full width, instead of
  squeezing between the buttons.
- Mazes stay simple on phones: the level is capped at `medium` (`PHONE_LEVEL`, `capDifficulty`);
  the grid is 5×5 there anyway, so this keeps the topology gentle. Progress still counts.
- Settings fill the screen (safe areas respected); in portrait each setting is its label over a
  full-width switch. The collection keeps its treasures together (two compact rows of four, then
  Giganto's box) instead of stretching rows over the whole height.
- Found on the way: a visitor started before the maze's first frame was sent away at once (the
  layout counted as new); `Visitors.start` now records the layout. This was the occasional WebKit
  failure of the visitor test.

Checks: unit tests for button size, centring, the quest card and the level cap at five phone sizes;
a browser test at 390×844 and 844×390 (buttons ≥ 56 px, settings and collection inside the screen);
`tools/dev/review-phone.mjs` screenshots every screen at phone sizes. Security: `npm audit` clean,
no secrets tracked or built, the only HTML sink takes the bundle's own SVG icons. Performance
(production, 10 Mbps profile): welcome 3.5 s, drawable maze 3.9 s, 4.95 MB before play.

## Owner review, round 19 (15 October 2026): consistent buttons, a livelier start

- The confirm dialog's two buttons ("Anuluj", "Tak, od nowa") are one size: a two-column grid,
  and the red pill (rim drawn outside its box) is inset to match the wooden plank's art.
- "Wróć" clicks like every wooden button (`ui-wood`); the leaf-broom sweep is retired.
- The start screen breathes while it waits: the leaf curtains sway in a breeze and pollen drifts
  up in the light. Pressed, the leaf button gives under the finger; released, it squashes, pops
  into a burst of leaves, the curtains rustle, and the opening begins (0.42 s later).
- Browsers that report that sound may start on its own (`navigator.getAutoplayPolicy`, Firefox)
  skip the start screen; Safari and Chrome cannot tell in advance, so they show it.

## Owner review, round 18 (15 October 2026): tap to start

Browsers allow sound only after a tap, and a tap skipped the opening, so its footsteps and theme
were rarely heard. Now, when an opening with sound is planned (full or short), the game loads
behind the closed leaf curtains and waits: a large glowing leaf button "Dotknij, żeby zacząć" /
"Tap to start" sits on the curtains, and a tap anywhere (or any key) starts the opening with sound
(`awaitingTap`, `Controller.start`). Reduced motion has no opening and no start screen. Tests: the
gate holds the welcome screen until the tap, then the opening plays and its theme is fetched; no
gate with reduced motion; the e2e boot helper and the opening review tools press start.

## Owner review, round 17 (15 October 2026): sound after the tablet test

- The rainforest no longer falls silent in the maze: the same ambience keeps playing at about
  45 % of its welcome level on the quest card, the maze and the reward (music channel), so the
  child draws in the heart of the jungle (PRD §7 updated: the soft bed is the one continuous sound).
- Voices are 3 dB quieter (voice channel at 0.7), and the tap on a friend at half level.
- Buttons: new plain sounds instead of the pilot's: a soft wooden click for the wooden and round
  buttons and toggles (`ui-wood`), a leaf pressed into soil for the green ones, "Graj" and
  "Szukajmy!" (`ui-leaf`); the old five UI sounds are retired.
- The jungle visitors have one quiet sound each from their side of the screen (stereo pan): the
  ladybug's wings at take-off, the frog's croak once it sits, the snail's rustle as it arrives.
- The new takes are in the game provisionally (take 1) and on the listening page for the owner.
- Round 7: the leaf press (take 2) and the frog (take 2) chosen. The ladybug and snail were too
  strong and hard: remade "barely audible" and mastered at −24 LUFS (frog −22), played at 0.45. No
  wooden click was liked: remade as one plain knock, and mastering keeps only its first 0.18 s
  (`maxSeconds`), so nothing rings after it; takes 1 and 4 measure as one clean hit, take 1 is in
  the game until the owner picks.
- Round 8: the owner picked the wooden knock take 3 (as trimmed to 0.18 s), the ladybug take 2
  and the snail take 1. Every sound in the game is now the owner's choice.

## Sound phase 2 and 3: sound in the game (15 October 2026)

The owner's picks are mastered into the game (`tools/audio/master.mjs`: loudness-matched AAC,
content-hashed names, `src/data/audioManifest.json`): 37 effects, 4 music pieces and 206 voice
clips (six voices, Polish and English, `eleven_v4`). The new player (`src/game/audio.ts`) has
three channels the parents switch apart in settings (Dźwięki, Muzyka, Głosy; older saves that were
silenced stay silent), dips the music under speech, plays one voice at a time and varies effect
pitch slightly; synthesised stand-ins cover the moment before a file is decoded, and sounds asked
for by the first tap wait for Safari's asynchronous audio start.

What sounds where: the opening (curtains, footsteps, bush pops, Czupur's toot, the sign, the
sprout, the theme), the welcome screen (a looping music bed over a quiet rainforest; distant
footsteps), every button, the maze (reveal, the first step, "Wróć" sweeps the path, the line
reaching the clearing, the win tune, each treasure's own sting, the flight and the chest, the
badge), the hint (butterfly, pollen, and the narrator saying the butterfly is here), the friends
(tap, hops, the sleepy friend's snore and yawn). Voices: a tapped friend says its line (bubbles
last at least as long as the clip), the narrator reads every quest card and announces each
treasure. Music never plays in a maze.

Offline: effects and music are precached; voices are fetched in the background for the chosen
language only into the service worker's `dino-voices` cache and pruned when re-recorded.
Download: the build was already about 12.4 MB before sound (the art grew in rounds 12–14);
effects and music add 0.9 MB and one language's voices 1.9 MB, about 15 MB in all (deviation from
PRD §9's 12 MB, accepted for full voicing; see Deviations). Tests: every line the game can show has
a clip in both languages, every manifest file exists with a hashed name, budgets per channel; the
settings switches; a tapped friend fetches its line and the welcome screen its bed (Chromium and
WebKit); offline, the chosen language's voices are kept and a friend still speaks.

Browsers allow sound only after a tap: since round 18 a "tap to start" curtain comes before the
opening, so its footsteps and theme are heard.

## Sound phase 1: the pilot (15 October 2026)

The ElevenLabs pilot is generated (docs/SOUND_PLAN.md §0): offline tools in `tools/audio/`
(generator, Scribe check, listening page), cues in `audio/cues.json`; the key stays in
`.env.local`, takes in `art/source/audio/` (both ignored). Nothing ships to the game yet; the
owner picks takes, the model and the casting on the listening page first.

## Owner review, round 16 (15 October 2026): a Giganto favicon

The favicon and app icons still showed the first version's Bill. They are now Giganto peeking
in from the jungle (the opening's painted peek cell, his straight cuts clipped outside a round
sand-coloured window), made by `tools/art/make_icons.py` into `public/icons/giganto-*.png`:
a rounded green tile for the manifest (192, 512), a full square for iOS (180), a maskable 512
with the window inside the safe zone, and favicons (16, 32, 48) that are the window alone,
closer on his face with a thicker ring, so the red spikes, eye and teeth read in a browser tab.
New file names, so browsers and installed apps fetch the new icons instead of the cached Bill.
Test: every icon the page and the manifest point to exists at its declared size.

## Owner review, round 15 (15 October 2026): Giganto's peek without a cut

In the opening, Giganto leans in from the left after the two footsteps. His peek cells are cut
straight on the left and bottom, and the sprite sat at the screen edge, so the cut showed as a
straight line along his side. Now `tools/art/v3.py` fades the cells' left and bottom cut edges
(smoothstep over 6 % of the cell, `PEEK_FADE`) and records where the cut is (`cut` in the
manifest); the peek rests so the cut edges and most of their fade stay beyond the screen edges
the whole time, including the slide in, the sniffing bob and the third footstep's shake
(`peekRest` in `src/platform/layout.ts`). Giganto shows as before; only about 6 % of the cell is
moved off screen. Tests: a unit test across five viewport heights, and a browser test that
follows the peek in every frame of the full opening (shake included) in Chromium and WebKit.

## Owner review, round 14 (15 October 2026): critters at the screen's edges

The hidden critters on the hedges were hard to see on the detailed hedge texture. They are now
**jungle visitors** (`src/game/visitors.ts`, paths in `src/game/visitorPath.ts`): during play,
now and then a ladybug, snail or frog comes out of the jungle at the left or right screen edge,
where the butterflies fly, wanders over the stones and leaves and goes back off screen (the
ladybug opens its wing cases and flies away, the snail pulls into its shell for a moment, the frog
hops). Only in landscape, only on the free side strips (below the corner buttons, above the friend
or "Wróć", never over the board), one at a time: the first after 12–20 s, then every 25–45 s;
never with reduced motion; each rests a random 2–3 s longer than its base (owner request), so it
is easy to spot and no two visits feel the same. The hedge spot finder and the board-tap event
were removed. Tests: every
visit starts and ends beyond the edge and stays on its strip (5 viewports × 3 kinds × 25 seeds),
strips clear of every control, none in portrait; a browser test watches a frog come in.

## Codex delivery: the last polish (15 October 2026)

Every asset of the motion plan is in the game.

- **Stone and shell** became rigs like the other nine treasures (stills from the approved
  masters): glints drift and pulse within Codex's tested ±6 % / 130 %; on find the stone's glint
  slides and a star flares, the shell turns over.
- **Painted confetti** (`src/game/confetti.ts`) replaces the code-drawn leaves: six painted
  pieces burst, flip edge-on only briefly, spin and drift down with drag (a unit test caught an
  upside-down gravity before it shipped).
- **Plants** (banana, fern, monstera) on the welcome screen and in the maze corner are rigs that
  share out the existing wind: the base sways less, the back and front leaves follow a beat later,
  never more than ±6° against the base.
- **The first-maze hand** is the painted one: fingertip down while it draws, up as it leaves,
  swapped without a crossfade.
- **Hidden critters** (`src/game/critters.ts`, spots in `src/domain/critterSpots.ts`): at most one
  per maze on about half the mazes, never in the first maze or with reduced motion, only on hedge
  (wall middles and the frame, never a corridor, away from the entrance and the treasure), after
  ten seconds of play and four quiet ones, still while the child draws. Tapped: the ladybug opens
  its wing cases and flies off, the snail hides and peeks out, the frog hops to another hedge. A tap
  on a critter never draws.
- **Refactor:** rig data and limits in a Phaser-free `rigData.ts`; one `RigFollowers` manager for
  every stand-in (butterflies, plants, the flying treasure), released at once when reduced motion
  is switched on.
- **Budgets:** one atlas of 20 rigs (80 frames, 650 KB, 14.3 MiB on the GPU, inside the 96 MiB
  test), offline total 9.43 MB, first visit 4.9 MB, maze drawable in about 4 s on the production
  build; `npm audit` clean.

## Sound plan (15 October 2026)

[SOUND_PLAN.md](SOUND_PLAN.md): effects, music and fully voiced friends in Polish and English with
the owner's ElevenLabs account; generated offline (the API key only in `.env.local`, now ignored by
git), mastered with ffmpeg, played by a new Web Audio player with effects / music / voices
switches. Waiting for the owner's go and the pilot.

## Codex plan: the last polish (15 October 2026)

[../art/CODEX_REQUEST_POLISH.md](../art/CODEX_REQUEST_POLISH.md): the motion plan's priorities 2
and 3 as 37 jobs (stone, shell, confetti, the three plants, the pointer hand, ladybug, snail,
frog), each with a stress test matching the motion it will get. Plants and critters are now one
asset per canvas, confetti six separate pieces. The jobs generators keep Codex's delivery
records (dates, QA, prompt files, done status) when they are run again.

## Codex delivery: strawberry, badge, parts of the six (15 October 2026)

- **All eleven treasures in the game**, each but the stone and the shell drawn from its painted
  parts. New stills from the approved masters: the nut now sits in its leafy cup, the berries are
  five; the strawberry joins (collection 4 + 4). Giganto's badge replaces the drawn footprint.
- **Rigs** (`src/game/rig.ts`, `src/game/rigMotion.ts`, `tools/art/rigs.py`): one atlas for nine
  treasures and the butterfly (51 frames, 377 KB, 8.3 MiB on the GPU, counted in the budget test).
  Parts can ride on other parts (the coconut's tuft on the husk, the strawberry's cap on the
  berry). Motion within Codex's limits: husk ±3° (on find ≤ ±10°) under a still sheen, tuft ≤ ±5°,
  the nut hops out of its cup by ≤ 6 % and lands with a squash, flower petals ±2.5° and a bloom,
  berries jiggle one by one within 85–115 %, the strawberry hops as a whole while its cap swings
  ≤ ±6°. The flying treasure keeps its parts, so a rig never switches to a still mid-celebration.
- **Butterflies** are rigs that follow the existing flight code: its narrowed width becomes wings
  narrowing toward the body (never below 20 %, never mirrored); a perched butterfly fades to the
  folded side pose. The hint button shows the new butterfly.
- **Collection button:** the painted chest; when a treasure arrives it pops open (the open pose),
  then the lid snaps shut on a little spring about its right-hand hinge.
- Reduced motion keeps every still. Tests: rig assets, each motion limit, no jump at the start or
  end of a celebration, blooms finished before the flight, butterflies and chest in the browser.

## Owner review, round 13 (14 October 2026): an eighth classic treasure, the Codex plan

- **Truskawka / Strawberry** joins the classic treasures, so the collection reads 4 + 4 (in
  portrait too). It is the only red one and has its own silhouette; quests: Dudek sniffs out
  something sweet, Rudzia studies why it wears its seeds outside. Every friend now has four
  quests and every classic treasure two (unit test). Like the others it switches on once its
  approved art exists; today the game shows seven classic treasures.
- **Giganto's badge** is ready in code: the art export picks up `art/source/ui/giganto-emblem.png`
  and the collection shows it instead of the drawn footprint.
- **One plan for Codex:** [../art/CODEX_REQUEST_FINISH.md](../art/CODEX_REQUEST_FINISH.md) covers the
  strawberry (master, approval, parts, registration), the badge and the parts of the six approved
  motion masters (padding first, registration in the treasures' format, stress tests that match
  the planned motion). Both jobs files now carry a `status`: 35 jobs to do.

## Codex delivery: four treasures with parts (14 October 2026)

- **All ten treasures are in the game.** `npm run art` exported Piórko, Bursztyn, Gigakwiat and
  Kryształ from the approved masters (`art/source/treasures-v2/`), so quests, the maze, the
  celebration and the collection with Giganto's golden box now use them. Total runtime download
  9.35 MB (budget 12 MB).
- **Living treasures** (`src/game/treasureRig.ts`, `src/game/rigMotion.ts`): the 21 painted parts
  are packed into one atlas (`tools/art/rigs.py`, 159 KB, 3.5 MiB on the GPU) with Codex's draw
  order, pivots and opacity (`art/review/treasures/registration.json`). In the maze the treasure
  is drawn from its parts; the still stays as an invisible stand-in that all existing motion
  animates, and the rig follows it. Idle motion stays within Codex's reviewed amplitudes (feather
  vanes ±2.5° against the quill, petals ±3°, glints as pulses); on find the feather swings, the
  amber flares, the giga flower closes and blooms petal by petal, the crystals light up one after
  another. Reduced motion keeps the still. Collection and quest card show the stills.
- Tests: rig assets and motion limits (unit), no jump at the start or end of a celebration, the
  bloom finished before the flight to the collection, rig vs still in the browser and with
  reduced motion; the twenty-maze run now collects all ten treasures.
- **Still open:** the six approved motion masters (butterfly, coconut, nut, flower, berries,
  chest) have no parts yet, so their animations wait for Codex; the optional Giganto badge was
  not generated (a drawn footprint is used).

## Owner review, round 12 (14 October 2026): one corner for the friend, ten treasures

- **The friend always at the lower left, "Wróć" always at the lower right** (`FRIEND_CORNER`), so
  the reset button never jumps between mazes. Checked on the V3 frames: Giganto, Rudzia and Dudek
  face right, Czupur and Miłka face front (`FACING`), so from the left everyone looks at the maze
  and no art needs mirroring (unit test). The welcome screen keeps its arrangement.
- **Entrances never on the left** (GENERATOR_VERSION 4): wide and square grids open in the right
  half of the bottom edge, tall grids on the right side; the introductory maze is mirrored. A
  layout test checks that no possible entrance runs into the friend or "Wróć". Square grids no
  longer open on a side, which widened the board and shrank the friend by about a fifth. A maze
  saved by an older version starts fresh (the save never reinterprets an old trail).
- **Ten treasures:** seven classic (new: Piórko / Feather) and three of Giganto's own (Bursztyn /
  Amber, Gigakwiat / Giga flower, Kryształ / Crystal) with new quests (Miłka's paintbrush,
  Czupur wants to fly, Giganto's cave…). A treasure enters the game only once its art is in the
  manifest (`treasureHasArt`), so today's game is unchanged until Codex delivers
  ([../art/CODEX_REQUEST_TREASURES.md](../art/CODEX_REQUEST_TREASURES.md), 26 jobs); then
  `npm run art` switches them on. Until then Giganto keeps his old quests.
- **Collection:** classic treasures in centred rows (4 + 3), Giganto's in a golden "Skarby
  Giganto" box with his footprint, beside them in landscape and below in portrait; nests stay
  round at any size. Checked with stand-in art on 1180 × 820, 820 × 1180 and 667 × 375.

## Owner review, round 11 (14 October 2026): what the friends say

The owner found generic lines and a factual slip (Miłka "has three horns"; the art has two).
Research on the friends from the series is in [CHARACTER_VOICES.md](CHARACTER_VOICES.md).

- **Quests:** every card is a tiny scene from the friend's character (Dudek sniffs out a coconut
  but is scared to go alone, Rudzia builds a coconut phone, Czupur wants to break a record…), and
  each quest has its own first speech bubble in the friend's voice (`ask`).
- **Speech bubbles:** each friend has its own hello, three little things about itself and two
  cheers of its own (`VOICES`), replacing the shared generic lines. Miłka tells jokes, written
  separately in each language. Giganto roars and says a word or two, as in the cartoon.
- **UI:** natural Polish and English per the miodkuj rules ("Gość specjalny", "na zwykłym
  poziomie", "Spróbuj jeszcze raz", "W kolekcji: 3", "Znowu kokos!", a plainer parents' help).
- **Guards (unit tests):** length limits, no gendered past forms for the child in Polish, nothing
  judges the route, Miłka never counts three horns, each friend introduces itself by name.

## Owner review, round 10 (14 October 2026): the waist cut in the opening

The friends are busts cut flat at the waist. Their springy rise (Back.easeOut) overshot and
lifted that edge up to ~29 px into view; greeting hops could stack and leave a friend raised;
the quest-intro entrance showed it too (`tools/dev/review-cut.mjs` measured every frame).

- **Pinned pop-up** (`src/game/motion.ts`): a damped spring moves the friend until it first
  arrives, then its overshoot becomes stretch and squash around the base, so the head still
  bounces while the base stays below the screen. Used by the opening rise and the quest-intro
  entrance. `spring(t, ζ, f)` is the pure function planned in MOTION_PROPOSAL.md.
- **Hops** lift only within the hidden band (the rest is stretch), always start from the resting
  pose, and never stack. A tap bounce also returns the friend to its resting place.
- **Soft cut:** `tools/art/v3.py` fades the bottom 3 % of every character frame to transparent
  (`cutFade` in the manifest). At rest that band sits below the screen edge (`baseHidden`), so a
  camera shake can at most show a soft fade, never a line.
- Regression test: e2e "the friends' flat waist cut never rises into view" (fails on the old code
  at -28.5 px, passes now).

## Owner review, round 9 (14 October 2026)

- **Loader:** a spinning ring of jungle vine (`src/ui/vineSpinner.ts`, canvas): the ring turns at a
  steady rate while the vine's head grows ahead and its tail catches up, leaves unfurl at the head
  and curl away at the tail, a tendril leads. It runs only while on screen; reduced motion shows a
  still ring. Used on the loading screen and the closed-curtain loader.
- **Art plan for rigged assets:** [../art/CODEX_REQUEST_MOTION.md](../art/CODEX_REQUEST_MOTION.md)
  and [../art/prompts/jobs-motion.json](../art/prompts/jobs-motion.json) (58 jobs: butterfly,
  six treasures, chest, confetti, plants, pointer, optional critters, each as an assembled master
  plus parts made as edits of it). Waiting for Codex.

## Owner review, round 8 (14 October 2026)

Living-world details built in code (no new art): wind, sun spots, falling leaves, perching
butterflies, daylight colour, treasure twinkle, sand under the drawing tip, paw prints after a
solve, friends saying hello on the welcome screen, Giganto's distant footsteps, and a sleepy
friend after a long pause. All outside the board or on the solved path, off with reduced motion.
Details and further ideas: [MOTION_PROPOSAL.md](MOTION_PROPOSAL.md) §6. New e2e tests: greeting
bubble (does not cover "Graj"), paw prints (none with reduced motion), sleepy friend wakes on tap.

## Owner review, round 7 (14 October 2026)

- Difficulty now steps up every **4** generated mazes (was 3): hard 1–4, expert 5–8,
  master 9–12, grand 13+ (`LEVEL_EVERY` in `src/domain/progress.ts`; parent help text updated).
- Research on living, high-fidelity small assets (samyost1/3dicon, the "Opus 5.5 Motion Lab"
  article) and a place-by-place proposal: [MOTION_PROPOSAL.md](MOTION_PROPOSAL.md). Not built yet.

## Owner review, round 6 (14 October 2026)

| # | Request | What changed | Evidence |
|---|---|---|---|
| 1 | Start harder; first levels still too easy | Levels are now hard → expert → master → grand (one step every 3 mazes); `GENERATOR_VERSION` 3. On a 1180×820 tablet the first mazes average 5.4 branch choices and a 22-cell route (was 3.9 / 19), climbing to 7.2 branches. Wider screens get 9×7, 9×9 or 11×9. Non-square grids open on one axis only, which is what lets 9×7 fit with ≥ 48 px corridors. A grid is used only if the friend keeps ≥ 85 % of its old size (9×7 on the tablet would have cut it by a third) | maze tests (1,000 seeds per profile and grid, < 1 % fallbacks; worst case ≈ 6 ms per maze); layout tests for grid choice and friend size |
| 2 | No friend name on the quest card | Removed (the friend is right next to it; the "Specjalny gość" ribbon stays for Giganto) | screenshots |
| 3 | Loader should be a real textured leaf | The loading screen and the closed-curtain loader show the painted seedling growing through three stages (popping in on the same soil mound) and swaying. Sprout stages are now aligned on the soil in the pipeline, and the "Graj" sprout stays within the button's height | `tools/dev/review-loader.mjs` |

## V3 characters and the opening animation (14 October 2026)

Codex delivered 180 character frames (36 per friend, 1254 px each) and 12 intro assets
(art/CLAUDE_HANDOFF_V3.md, art/INTRO_ASSET_HANDOFF.md). Integrated as planned:

- **Characters** (`tools/art/v3.py`, `src/game/characterTextures.ts`, `src/game/actor.ts`):
  trimmed Phaser multiatlases in two tiers. Corner tier, 512 px subject height, as three
  atlases loaded independently: `idle`, `wave` and `more` (drawing, celebration, talk). Stage
  tier, 800 px, for the quest-intro pose: key poses only (4 breathing, 6 wave). Frame rates
  doubled (7/11/11/14 fps), so reactions last as long as before. New talk mouth poses play
  while the speech bubble is up. Reduced motion shows one static pose per state.
- **Registration:** Codex's shared canvas is kept, with no automatic shifting. The back
  contour is stable within 2–3 source px. Correlation-based shifts were misled by asymmetric
  poses and would have added pops. Head-centroid steps between frames are the intended nods
  and bounces. Details are in art/review/RUNTIME_QA.md.
- **Atlases load on demand and are released:**

  | Screen | Atlases in GPU memory |
  |---|---|
  | Welcome | every friend's `idle`; a tap adds that friend's `wave` for the wave |
  | Quest intro | host `stage` + `idle` |
  | Play and reward | host `idle` + `wave` + `more`; stage released after the reveal |

  The reveal swaps tiers without a visible jump (measured: position and size continuous).
- **Opening** (`src/game/opening.ts`, DOM parts in `src/ui/ui.ts`): concept A. The full
  version (≈ 7.5 s, first launch of the day): curtains part, two footsteps with shake, dust and
  a sweeping shadow, Giganto peeks over the bottom-left plants and stands up, the friends pop
  up from bushes and hop to the front, the title sign drops on vines, "Graj" sprouts. The short
  version (≈ 1.8 s) plays on later launches that day, and reduced motion gets a 0.5 s fade.
  A tap or key skips. The closed curtains double as the loading screen. Opening textures are
  released at the end. The welcome screen's cream card became the hanging wooden sign (live
  text), sized to fit above the friends.
- **Budgets** (10 Mbps, cache and service worker disabled, 3 runs, production build):

  | Measure | Result | Target |
  |---|---|---|
  | First visit transfer (with opening) | 4.91 MB | ≤ 5 MB |
  | Complete offline download | ≈ 10.2 MB | ≤ 12 MB |
  | Welcome screen ready | 3.42–3.46 s | — |
  | Maze drawable | 3.83–3.84 s | ≤ 4 s |
  | Friend fully animated | ≈ 4.9 s | atlases stream in the background |

  GPU estimate (tests/domain/assets.test.ts) for the worst friend per screen:

  | Screen | Estimate | Budget |
  |---|---|---|
  | Welcome during the opening | ≈ 77 MiB | ≤ 96 MiB |
  | Quest intro | ≈ 68 MiB | ≤ 96 MiB |
  | Play | ≈ 74 MiB | ≤ 96 MiB |
- **Pending:** watching the loops and the opening on the family tablet at real frame rate; owner
  likeness approval of every generated pose (the handoff records permission to proceed, not a
  per-pose sign-off).

## Owner tablet test: sharp hedge corners (13 October 2026)

Drawing by touch, the ink stuck at the sharp inside corners of turns. Cause: the ink moves
towards the finger in a straight line, and a finger that cuts the inside of a turn drags that
line across the hedge corner, so the ink stopped there until the finger came back.

- **Corner assist** (`TrailEngine.turnCorner`): when the finger is already in the next
  corridor but the straight line crosses the corner, the ink goes in two legs through a pivot
  inside the junction (the inside corner of the turn, else nearer the node centre). Each leg
  lies inside one convex capsule, so the ink still never enters a hedge or a passage that is
  not adjacent to the head.
- **Rounded hedge corners** (`innerCorners`, `WALL_ROUNDING` = 0.2 of a cell): every sharp
  outside corner of the hedge is rounded and hedge tips between parallel passages become
  semicircles. Purely visual; collision geometry is unchanged.
- Tests: "a finger cutting the inside of a turn carries the ink round the corner" and "wide
  curved swipes over hedge corners …" fail on the previous engine and pass now; a geometry
  test checks the rounding never touches a corridor or approaches another passage. A
  touch-emulated drag that cuts every corner solves the maze (`tools/dev/review-corners.mjs`).

## Deployment (13 October 2026)

Live at https://artskw.github.io/dino-mazes/ from the public repository
`ArtSkw/dino-mazes`. Every push to `main` runs type check, lint, domain tests and the
production-build tests, then publishes to GitHub Pages (`.github/workflows/deploy.yml`).
Security and performance audits: `reports/security_audit_20261013-1845.md`,
`reports/performance_audit_20261013-1845.md`. The site is public (with `noindex`), not
access-restricted; official show images and source art are kept out of the repository.

## Owner review, round 5 (13 October 2026)

| # | Request | What changed | Evidence |
|---|---|---|---|
| 1 | Replace "clear collection" with a game/progress reset, offered only from the maze view | "Zacznij grę od nowa" (with confirmation) resets treasures, the current maze, the tutorial, Giganto's cadence and the difficulty climb; settings and language stay. Shown in settings only on the intro, play and reward screens; afterwards the welcome screen offers "Graj" and the tutorial maze starts again | storage unit test (`restartedSave`); e2e restart test (hidden on welcome, works from the maze, tutorial again) |
| 2 | No difficulty choice; start at medium or a bit higher and grow every few mazes | Difficulty row removed. Five levels (medium → medium-plus → harder → hard → expert), one step every 3 completed mazes after the tutorial, Giganto one level above. `GENERATOR_VERSION` 2 (a maze in progress from an older build is replaced once; treasures are kept) | progress unit test (`levelFor`); maze tests: 1,000 seeds per level and grid, fallbacks < 1 %; generation ≈ 0.3 ms per maze on average |
| 3 | Butterfly button top-left with the same spacing as the right-hand buttons; more helpful hint | The button mirrors the cluster (same size and margins). The arriving butterfly passes the friend (who waves) and lands in the corner. A tap shows the next **two** moves (to the cell after the second branch decision) and leaves golden pollen dots that fade after a moment | trail unit test (two decisions); layout test (mirror position); e2e hint test |
| 4 | Intro animation ideas and an imagegen plan | [../art/INTRO_ANIMATION_PLAN.md](../art/INTRO_ANIMATION_PLAN.md) and [../art/prompts/jobs-intro.json](../art/prompts/jobs-intro.json) (proposal, not built) | — |

Also fixed: the random-scribble property test found that pulling ink back onto a corridor edge
could leave a point 2·10⁻¹⁵ units outside it through rounding. Projections now land 10⁻⁹ units
inside the wall (`closestInCapsule`).

## Test results

| Suite | Command | Result |
|---|---|---|
| Domain unit + property | `npm test` | 250 passed |
| Browser flows (Chromium + WebKit) | `npm run test:e2e` | 85 passed, 1 skipped (synthetic-touch test is Chromium-only by design) |
| Production build (offline relaunch, painted UI surfaces) | `npm run test:offline` | 3 passed |
| Types / lint | `npm run typecheck`, `npm run lint` | clean |

E2E coverage: fresh install in Polish under an English browser locale; language
switch mid-maze keeps the trail and persists; pointer solve awards exactly once
across a reload during the celebration; double-tap on "Next" makes one session;
disconnected tap / fast swipe cannot solve; "Wróć" keeps the seed and the entrance
works within 250 ms; lift + press elsewhere does not draw; collection/settings
round-trip restores the exact trail; hint never extends the trail; keyboard solve +
skippable celebration; resize while drawing; corrupt storage recovery; twenty
completions with ten collection round-trips (Giganto at 6, 11, 16; all six
treasures; one award each; board textures released); touch pointer drawing with a
second finger ignored; Giganto difficulty step + "Łatwiejszy labirynt"; full English
parity; welcome wave.

## Measured budgets

| Target (PRD §9) | Measured | Notes |
|---|---|---|
| Initial transfer ≤ 5 MB, complete ≤ 12 MB | **4.57 MB** before play without an opening, 6.9 MB with the full opening (16 Oct 2026); complete about 15 MB with one language's voices (see Deviations) | gzip for text; images WebP, audio AAC. |
| First playable ≤ 4 s at 10 Mbps | **3.7 s** drawable without an opening (16 Oct 2026); with a first visit's full opening the start button appears at **5.1 s** (over target, see Deviations) | Chromium, 10 Mbps down / 5 up / 40 ms, cache + SW disabled, local preview server. |
| GPU memory ≤ 96 MiB, atlas edge ≤ 2048 | ≈ 50 MiB estimated | Characters 24.6 MiB decoded (all five), board ≤ 2048² (≤ 16 MiB), backgrounds 6 MiB, kits ≈ 7 MiB. |
| 60 fps / ≥ 30 fps oldest tablet | **pending on devices** | Headless WebKit: median 17 ms, p95 22 ms per frame while drawing a 9×9 maze. Headless Chromium uses software GL at 2880×1800 (83 ms/frame), not representative. |
| Input response ≤ 50 ms | engine ≈ 0.001 ms/move; frame JS ≈ 0.8 ms | Trail redraw cost cut from 4.4 ms to 0.8 ms per frame (600-point trail) by drawing joints only at bends. |
| Corridor ≥ 48 CSS px | 49–70 px at all six reference layouts | Enforced by `fitGrid`; covered by layout tests. |

Effective grids chosen at the reference layouts (requested → effective):
easy 5×5 everywhere; medium 7×7 (7×5 at 1024×600); harder 9×9 at 1440×900,
9×7 at 1366×768, 7×7 at 1024×768 / 1180×820, 7×5 at 1024×600, 7×7 portrait.

## Deviations from the plan (and why)

- **A first visit's opening reaches its start button at about 5.1 s on 10 Mbps (16 Oct 2026),**
  over the 4 s first-playable target: the full opening's art and the high-fidelity curtains are
  6.9 MB. The curtains show at once as the loading screen; every later visit is served from the
  offline cache.

- **Complete download about 15 MB instead of ≤ 12 MB (15 Oct 2026).** The painted art and its
  motion already reached about 12.4 MB; full voicing adds 1.9 MB per language and effects and
  music 0.9 MB. Voices are cached for the chosen language only, so the second language never
  downloads unless chosen. First playable is unchanged (sound loads after the first tap).

1. **Corridor geometry instead of wall polygons.** Walkable space is the union of
   round-capped capsules around graph edges; walls are its exact complement. One
   data set drives rendering, collision and decoration (`src/domain/types.ts`).
2. **"Meaningful" branch choices** count decisions whose wrong branch is at least
   two cells deep; one-cell pockets are visible at a glance. Easy also caps all
   decision points at 5, dead ends at 4 cells and the route at 15 cells. With the
   literal count, 5×5 easy mazes failed the 1–3 rule 3–34 % of the time.
3. **Rectangular fallbacks** (9×7, 7×5) when a square nominal grid would shrink
   corridors below 48 px; the closest achievable branch target is used.
4. **Ergonomic corridor tolerance.** A pointer that strays slightly into a hedge
   keeps drawing at the closest point inside the *current* corridor (never another
   passage); a larger stray stops the ink until the child returns to the endpoint.
5. **Hint from a wrong branch:** the butterfly flies to "Wróć" and it glows (no
   solution is drawn and nothing is announced as wrong).
6. **Phaser `maxTextures: 1`.** Phaser 4.2.1 multi-texture batching drew pieces of
   character sheets inside foliage quads in desktop Chromium. One texture per batch
   (Phaser's own default on iOS/Android) fixed it; draw-call cost is negligible here.
7. **Controller lives in `src/app/`** (not listed in the plan's tree) to keep
   gameplay state in one place between UI and renderer.
8. **Giganto always uses the lower-left corner.** His sheet faces right and is
   cropped on the left, so he faces the maze from there with the crop at the screen edge.
9. **No difficulty setting** (owner decision, 13 Oct, round 5): difficulty grows automatically
   with progress; the PRD's three parent presets were replaced.
10. **Language and sound only in settings** (owner decision, 13 Oct). The home button lives
   with the corner controls on maze screens (round 4), not in settings. PRD §2, §4.1 and §6
   were updated; the PRD previously asked for a visible PL/EN switch and mute control.
11. **Butterfly hint is gated** behind three fresh starts that cleared real drawing in the same
    maze (owner decision; two in round 2, three since round 4). The reset count is saved with the session; the easier-maze restart
    sets it back to zero.
12. **No quest chip**: the corner friend is the quest reminder (tap → speech bubble).

## Pending / not verified

- Real-device input comfort: iPad Safari touch, Android tablet Chrome, MacBook
  trackpad. Use `npm run dev` and open the LAN URL it prints.
- Supervised child play sessions (finding "Wróć", resuming at the endpoint, hint use).
- Owner approval of cartoon likeness for all five characters (see art QA).
- Audio on real devices (iOS unlock on first touch, mute, background pause).
- Offline install on the iPad from the live URL; real access restriction if the family wants the site private.
- Real-GPU frame rates on the oldest family tablet.
- Watching the new UI motion (bubble, butterfly arrival, staggered entrances) at 10 % speed in
  a real browser's Animations panel; only headless screenshots were taken.
- Codex v3 character art, then extraction, trimmed atlas packing, 2× frame rates and the talk loop.

## Art requests for Codex

Current request: [art/CODEX_REQUEST_V3.md](../art/CODEX_REQUEST_V3.md) (one frame per image,
32 frames per friend plus an optional talk loop, owner likeness sign-off on five masters before
the rest). Earlier notes: [art/review/RUNTIME_QA.md](../art/review/RUNTIME_QA.md). Nothing
blocks release.
