# Trailer polish: creative and motion direction

Owner decisions, 5 December 2026 (on the direction below, written by a Fable creative-direction pass):

1. **A3, the mini friend running the child's line:** build it as a **variant behind a switch**
   (owner is not sure it will look good). The default stays the version without new art (the solve
   light stamps the prints).
2. **A1 breakdown frames and A6 "awe" pose:** approved as a **pilot on Miłka (Tiny)** first; the
   other four friends only after the owner reviews the pilot in motion.
3. **Reward length** (≈ 4.4 s for a new treasure, ≈ 2.6 s for a repeat) and a complete download of
   about 18.7 MB (first play unchanged): **accepted**.

Owner review of the build, 5–6 December 2026:

4. **No rattling sounds.** Prints are silent; the friend's pop through her bush makes no sound; a
   hop sound plays at most once per 1.5 s.
5. **The friend in the collection keeps her painted proportions** (whole untrimmed frames,
   `object-fit: contain`).
6. **Button labels are always one line** ("Kolejna przygoda" never wraps): the button grows to the
   left (never beside the maze, never over the entrance stub, never over the friend), and only a
   very short rail (a landscape phone) makes the label smaller.
7. **The friend cheers once per treasure: at the solve.** She holds her happy face (and, for
   Tiny, the awe pose at the gift) through the ceremony; no second cheer when the chest catches
   the treasure, none in the collection (not when it opens, not at the landing). Tapping a treasure
   or the friend in the collection only makes her blink. Repetitive, low-effort triggers of the
   same effect are not wanted (owner, 6 December 2026).

8. **A1 and A6 for all five** (owner, 6 December 2026, after the Tiny pilot): Bill, Mazu, Rocky and
   Giganto get the same ten frames, built and tested locally first (not on `main` until the owner
   has played them). Each friend's wave breakdowns sit where *their* arm travels
   (`WAVE_PLACES` in `src/game/actorTiming.ts`; jobs in `art/prompts/jobs-trailer-friends.json`).
   The temperaments stay and play with the breakdowns; Miłka's charts are unchanged.

9. **Giganto is minimal** (owner, 7 December 2026, after playing decision 8 locally): he is not a
   small cheerful hero but an enigmatic, slightly frightening giant, and his range of emotion and
   motion stays small to match. He keeps only the breakdowns that smooth moves he already had
   (W-a/W-b/W-c, M-a); the bouncy cheer breakdowns (C-a…C-d) and the clasped-hands awe are left
   out (`EXTRA_SKIP` in `tools/art/v3.py`; the painted files stay in `art/source`). Bill, Mazu and
   Rocky keep all ten frames ("the rest look great"). This also brings play and reward back under
   PRD §9's 96 MiB.

10. **Giganto stomps instead of cheering** (owner, 7 December 2026, direction C of three: heavy and
    slow / no cheer, a nod / a stomp). At the solve he turns to the board and studies it
    (drawing-09 → 10, 0.4 s), turns back, rises slowly onto his closed smile as he lifts a foot,
    and stomps: a hard squash (−7 %) that rings out, and on the same frame the ground answers like
    his footsteps on the welcome screen but close by: a short shake (200 ms, 0.004), the near
    "bum", every plant shivers, a few leaves jump at his feet. No arms up, no hop at the find, no
    sparkles, no light ring, no bounces; he never stomps twice for one treasure. The stomp lands
    ≈ 0.9 s after the solve, before the treasure performs (1.2 s), so the ground seems to wake
    it. At the gift he only looks at it, then holds the smile. Reduced motion: the closed smile,
    no shake. Code: `TEMPERS.giganto`, `stompChart` (`src/game/actorTiming.ts`), `friendStomp`
    (`src/game/scene.ts`). There is no growl in the sound set; the "bum" carries it.

11. **The bush breathes her out** (owner, 7 December 2026, direction C of three after the owner
    found the friends' entrances and exits "fast and nervous"; directions by Fable 5.2: retuned
    springs / peek-a-boo / one overlapped action). Bush and friend are one action: the bush parts
    first (spring ζ 0.65, 2 Hz, 700 ms, ±4° swing), she rises 140 ms later on a nearly critically
    damped spring whose overshoot becomes a little stretch, and the bush sways once away from her
    (3°, 450 ms) as she arrives. She sinks with a 2.5 % settle squash (110 ms), then down ease-in;
    the bush closes 90 ms after her descent starts (to 35 %, 260 ms). Per friend
    (`PASSAGES` in `src/game/actorTiming.ts`): Miłka ζ 0.75, 1.1 Hz on the stage / 1.3 Hz in the
    corner, sink 300 ms; Rudzia and Czupur ζ 0.7, quicker; Dudek ζ 0.8, slower, sink 340 ms;
    Giganto ζ 0.85, 1 Hz, no visible bounce, sink 420 ms. The hello wave waits 320 ms after
    she arrives. Choreography: the welcome cast sinks from the middle outward (50 ms apart) and
    the host rises once it is down; "Szukajmy!" sinks her, a rustle, the corner bush parts 90 ms
    later; after a reward journey the collection's copy of her sinks first and the circle
    (300 ms, from the chest at the top right) reaches her corner only as she is gone, so it never
    slices her; the friend on the maze then rises again (✕) or the next friend rises on an empty
    glade ("Kolejna przygoda"); after an ordinary open she stays put over the friend standing
    beneath. Home again, the cast rises left to right (110 ms apart), after any cast still sinking.
    A tap or a neighbour's hop never cuts a rise or a sink short. The owner accepted that the friend is fully up ≈ 0.4 s later
    than before; nothing waits for her ("Szukajmy!" and the board are live at once). From the
    second maze of a visit every passage runs at 0.85×. Reduced motion is unchanged.

12. **Giganto acknowledges you instead of waving** (owner, 7 December 2026, direction B of three:
    the same wave slower / one raised hand / no wave). His V3 wave opens and shuts a jaw as big as
    the small friends' heads twelve times in 0.8 s, which read as nervous. A tap now plays
    `greetChart`: the jaw opens once, the hand rises slowly (a breath in on 19), holds up (420 ms),
    makes one unhurried beat (20 → 21) and goes down, ≈ 2 s, on the frames he has (no new art).
    No boop squash, only a slow 2 % press; his neighbours keep still (the small friends' neighbours
    still hop, now smaller). The quest intro uses the same greeting. Reduced motion: the hand up
    (encouragement-20) for 600 ms.

13. **No plant ever covers a friend's face** (owner, 7 December 2026, after Miłka's fern hid her
    beak on the quest stage; it happened before this round too). Each friend has a face box in
    her frame (`FACE` in `src/game/assets.ts`, measured on the V3 idle pose); a plant of her bush
    that would reach into it moves a little to the side (up to 12 % of her width) and then lower
    (`plantClearOfFace` in `src/platform/layout.ts`), so she still stands among the leaves. It
    applies on the quest stage, in the maze corner, in the collection and to the welcome cast's
    seam plants (those only go lower).

14. **Navigation icons, direction A: "stamped wood"** (owner, 7 December 2026, from three Codex
    concept mocks: A carved glyphs, B painted trinkets, C living cut-outs). The painted chest was
    the only button with character; home and settings were thin Phosphor outlines. Now the
    navigation glyphs (home, settings, Wróć, Kolejna przygoda, ✕, Graj) are the game's own set in
    `src/ui/icons.ts`: solid chunky rounded shapes in warm brown (`--glyph-ink`) with one cream
    cut-out and a soft top-left highlight; on the labelled buttons the arrows are in their label's
    ink with its light emboss (rule: a glyph beside a label is the label's ink, never its own
    colour; e2e "glyph ink matches its label" checks every labelled button). The
    chest stays the one painted button, smaller (70 % of the disc) so it sits with the glyphs.
    Each button has one gesture, hover (mouse only) shows its start, a press finishes it, once per
    tap: the house's door opens on warm light, the cog turns a notch, the chest lid lifts off its
    base on the hover and the chest opens (its painted open pose) on the press, the Wróć
    arrow winds back and springs, the next arrow (ink like its label) dashes, ✕ turns or pinches, the play triangle
    swells. Nothing moves on its own; reduced motion keeps only the press. The parents' settings
    toggles stay Phosphor. Sounds per button (`ui-home`, `ui-gear`, `ui-back`, `ui-chest` in
    `audio/cues.json`) are written but not generated yet (the ElevenLabs account had a payment
    issue); the buttons keep `ui-wood` until the owner picks takes.

15. **A middle row of four classic treasures** (owner, 9 December 2026, from eight candidates;
    the recommended set). Up close the collection was two rows of four with an empty band of
    parchment between them, on the screen the trailer ends on. Four classic treasures in the
    colours and shapes the set lacked (green, pink, white, lemon yellow; ball, star, lollipop,
    crescent) become the middle row, so the classics read 3 × 4 = 12 (Giganto's three stay in
    his box). Like every classic treasure, each is wished for by two different friends (so every
    friend now has six wishes), and each has a small secret:
    - **Arbuz / Watermelon**, Dudek and Czupur: a striped green ball whose cut wedge peeks out to
      show the pink inside; on find it pops out, turns once and clicks back.
    - **Rozgwiazda / Starfish**, Rudzia and Miłka: a raspberry-pink star that turns slowly and
      waves one arm (the arm only lifts, at most 16°: lowering it would show the body's edge);
      on find a cartwheel and a bigger wave.
    - **Dmuchawiec / Dandelion**, Czupur and Dudek: a white puff on a stem; now and then one seed
      drifts away and a new one grows back; on find the seed flies off and the ball puffs up.
    - **Banan / Banana**, Miłka and Rudzia ("a smile that fell off a tree"): rocks like a cradle;
      on find a big rock and a squash.
    The second wish per treasure and the "flip to a frown" banana idea from the candidates were
    changed while building (the rule that two friends wish for each treasure; a frown needs a
    second painted banana and reads as sad).
    Same pipeline and gates as the strawberry: Codex masters on the shared kit references
    (owner approves), then parts as edits, registration, `tools/art/rigs.py`; voice lines and a
    find sound through `tools/audio`. They switch on only with their art (`treasureHasArt`), and
    the game must load no slower on a tablet than before (baseline 9 December 2026, the
    `tools/dev/load-time.mjs` profile: welcome ≈ 3.4 s, drawable ≈ 3.7 s, 4.93 MB). Rejected:
    raspberry (reads as the strawberry in silhouette), clover (green on the green nest); kept as
    alternatives: glowing mushroom, egg, pumpkin, pineapple.
    **Load, as built:** the treasure stills are no longer preloaded at boot. Each maze fetches its
    own still (Phaser) and releases the earlier ones; the collection's images come with the first
    maze or when the collection opens. Measured 9 December 2026, the same profile, two series of
    three runs on a loaded machine: before 4.93 MB, welcome 3.7–4.3 s, drawable 4.2–5.2 s; after
    4.77 MB, welcome 3.5–4.0 s, drawable 4.2–5.0 s. The painted parts atlas grew to two pages
    (743 KB). The voice budget per language rose from 2.5 to 2.75 MB: voices are cached in the
    background after play starts, not on the way to the first screen.

16. **The collection is a board standing in its own scene** (owner, 9 December 2026). The old
    collection was one painting (board, frame and jungle in one plate, cover-fitted), with the
    content and the close button laid over it on their own: the space above the title changed
    from screen to screen, the parchment ran on below the bottom rail (the sand under it had the
    same colour), and the close button sat on the board on one screen and in the air on another.
    Now:
    - the **scene** is its own painting, one per orientation (`collection-scene-v1.png`,
      `collection-scene-portrait-v1.png`): sky, cliffs and the waterfall above, a green clearing
      below, so the board visibly ends;
    - the **board** is a painted 9-slice (`collection-board-v1.png`, flower clusters only in the
      corners, plain rails that stretch) sized to the screen: sky above it, the clearing below,
      the same inset from its frame to the title on every screen; on phones it fills almost
      the whole screen;
    - the **close button** is part of the board: on its top-right frame corner (inside the
      corner on phones), and the title keeps clear of it;
    - with "Kolejna przygoda" (the reward journey), the board keeps clear of the button as it
      really is after its label is fitted (measured unseen before it appears, and the host's
      place is kept from the first frame, so the board never moves). Equal side rails first;
      if they leave it too narrow, each rail only as wide as what it keeps clear (the friend on
      the left, the button on the right); on a landscape phone a band along the bottom instead,
      and that low board lays the
      classics out in two rows of six with Giganto's three side by side (the only screen
      without three rows of four).
    - on a phone in portrait the title keeps one step to the treasures and Giganto's box
      stands on the bottom rail.
    The scene and the board come with the nests 3 s into the first maze (after its own treasure),
    or at once when the collection is opened first; never at boot. The middle of each scene,
    always under the board, is exported softened (`soften_centre` in `tools/art/extract.py`):
    the same look at about two thirds of the bytes. Budgets (unit test): each scene ≤ 260 KB,
    the board ≤ 200 KB; every image the game draws is precached for offline play (a test checks
    the service worker's exclusion list). The one-piece HD plate (`collection-hd.webp`) is gone.
    Pre-release review, 9 December 2026: no secrets or private data; first screen ~260 KB
    lighter; final tablet profile welcome ≈ 2.9 s (was ≈ 3.4 s), drawable ≈ 3.2 s (was ≈ 3.7 s).
    GPU memory has little headroom (≈ 95.5 of 96 MiB at the quest intro): the next rigged art
    should load per maze instead of in the boot atlas.
    Done on 26 December 2026: one shared atlas at boot and one per treasure, loaded and freed with
    its still. Worst friend in play on a full-size board: 91.6 MiB; first screen 475 KB lighter.
    The board never changes size while it is on screen (owner, 9 December 2026: it jumped after
    "Kolejna przygoda" and on a first open). Its layout is not recomputed while it folds away
    (the next maze is already set up behind it); in a maze the host's place is kept from the
    first frame, not from when her painted frames arrive; and the chest opens the collection
    only once the board and its scene are decoded (the lid lifts at once; the art is fetched
    4 s into the welcome screen, so this wait is only ever seen in a very first launch's first
    seconds, at most 4 s). Gated by e2e tests that sample the board every frame.

17. **The maze travels** (owner, 26 December 2026, from working builds): three new places are on for
    everyone, the shallows, the glade and the gully. The place changes after each of Giganto's
    mazes: jungle, shallows, glade, gully, and round again. The glade is the **warm** one (dark green
    walls, a rosy dusk); the cold navy look is dropped.
18. **The friends move as one bending picture each** (owner, 26-27 December 2026): one sharp painting
    bends, looks along the child's line and blinks, instead of swapping paintings (`MOVES` in
    `src/game/puppet.ts`). Dudek first, calm rather than stronger; then the other four, from films
    beside the old motion. Tempers differ in kind: Miłka's eyes go first and her head floats after
    them; Rudzia darts, cocks her head and holds still; Czupur swings past once; Giganto hardly
    moves (decision 9) and stomps on his old beat. At "Wróć" they dip their heads instead of waving,
    and the expression changes only at the find. The painted wave, cheer, awe and stomp stayed
    at first; the owner saw their colours blink in play, so since 28 December 2026 those are the
    same bending picture too, also by the treasure board (decision 20).
    At least 600 ms between two blinks.
19. **Version 2.0 goes out as a whole** (owner, 27 December 2026): the opening (one friend, one
    sound), the worlds and the friends' new motion.

20. **Anything that moves is one painting** (owner, 27 December 2026, after playing 2.0): frames
    painted one by one differ in colour and in parts, and it shows (Rudzia's belly and eyes, Miłka's
    outline, Dudek's hand, Giganto's changing arm). The tap greetings are made again with the arm as
    its own piece on the one bending picture. Giganto's greeting (decision 12) moved stiffly: it is
    made again too, still slow and enigmatic (decision 9): **he lowers his great head, looks and
    breathes out so that the leaves lean**, no paw (owner, same day, from the films). Czupur's greeting
    and gestures are the model; Miłka, Rudzia and Dudek follow, each in their own manner.
21. **The opening is "The hill blinks"** (owner, 27 December 2026, from three painted directions: the
    hill blinks / the travelling flower / the maze inside Graj). A butterfly lands on a green ridge;
    the ridge opens an eye: it is Giganto. His breath carries it to Czupur's crest. Later launches
    the same day play it in one breath, 2.5 s. No squeaks: the jungle, a low rumble from Giganto, and
    a short friendly greeting or a joyful laugh from the others, never from him. **Its music is one piece** (owner,
    same day, from the films): it starts with the hill, builds a light tension, and turns into the
    cheerful, gentle jungle theme of today, so that picture and music belong together. The theme arrives
    with the clearing; while the butterfly sits still on Czupur's crest the music holds its breath
    for one beat (owner, from two mixes).
22. **Giganto walks to the next place in full view** (owner, 27 December 2026, from: at his side / a
    world in one footprint / after you), in place of the shadow behind the leaves: the whole figure,
    one painting cut into pieces, with the child keeping pace beside him. His build follows the owner's
    references: a deep heavy trunk, long legs, strong arms, a thigh that grows out of the flank. The tail
    is long, 2.7 times his head (3.1 made him hard to place on small screens), and he takes 1.3 s for a step (owner, from pictures and films).
    The first film, jungle to lagoon, is approved (owner, 27 December 2026): the other three routes
    follow it, each with its own scenery and its own landing in place of the wash of water, and his
    last step sounds like the ground it meets (water, grass, stones; at most 300 credits).
23. **One family of buttons: leaf and wood** (author, 28 December 2026, from three: leaf and wood / amber
    and sandstone / water and river stone). Every button has one of five roles, and the role decides how it looks:
    - **leaf** is the way forward and the first thing seen: the start, "Graj", "Szukajmy!",
      "Spróbuj jeszcze raz". Over the closed leaves of the start it has a warm light behind it;
    - **wood** is the quieter second choice: "Wróć", "Łatwiejszy labirynt", "Anuluj". **"Kolejna przygoda" stays
      wood too**: it stands among leaves and hedges, and a leaf there was measured on the same screens in
      four kinds of light. The wood stood out 2.1 times as much as the screen's average, the best leaf 1.7;
    - a **round disc of maple** is a tool: chest, settings, home, butterfly, every ✕. Its middle is
      lighter than the wood, so that the painted chest and the butterfly stand out;
    - **red wood** erases the game: "Tak, od nowa". The way there is only a quiet underlined word;
    - a **switch** is a sunk track with one leaf that moves to the chosen half. All are one width with one right
      edge, without icons, and say "Tak" / "Nie" ("On" / "Off").

    Rules: a painting is never stretched. A button shows its left half from the left and its right half from
    the right at one scale, and they melt together in the middle (`.face` in `src/styles.css`,
    `tools/art/buttons.py`), so one picture serves every width and word. The hit box never moves: the
    face goes down onto its own side when pressed. Every target is at least 56 px, the thin friends on a
    phone's first screen too (`tapStrips` in `src/platform/layout.ts`). Gate: `tests/e2e/buttons.spec.ts` measures
    every button on every screen, in both languages and four sizes, and reads the contrast from the pixels.
24. **The first screen is a waterfall that steps back** (owner, 28 December 2026). Three detailed
    painted places were beautiful but swallowed the friends and the buttons, so the place is painted
    in few large soft shapes: friends and "Graj" first, the sign second, the place last. Chosen from:
    softened trail / quiet clearing / far valley / waterfall / fireflies. A hummingbird visits the
    hibiscus on the sign.
    **As built** (`firstPlace.ts`, `fallsLife.ts`, `ui/signDressing.ts`): two crops of one painting, the
    tall one for a phone held upright, the wide one for everything else; the sign hangs from the painted
    branch. Life: light runs down the falling water, thin mist at its foot, and every 4 to 8 s one small
    thing, a glint on the pond or the bird drinking, never by a face or "Graj". The maze's sun spots,
    butterflies and falling leaves stay in the mazes. The first screen is a place of its own, so every
    way between it and a maze goes through the leaf curtains, also in the jungle; the ground and the
    waterfall take turns on the GPU behind them.
    **Pace** (`scene.ts` `QUICK`): the leaves part as soon as they have shut, and nobody comes on after
    them. The friends and the quest card start behind the leaves and are on the last third of their way
    when they are uncovered. What the other side needs is unpacked in a quiet moment before the press.
    A new quest in another place keeps its first look at the empty place (2.0), 0.4 s long,
    behind leaves as quick as the others.
25. **The leaf curtain is made of giant leaves** (owner, 28 December 2026: shut, the old one looked like
    the same few leaves copied left and right; chosen from one painting / **giant leaves** / a hanging
    garden). A few huge leaves of different kinds fill the screen: no leaf is there twice, none is mirrored,
    the light comes from the upper left. The guests stay: on the start view the hummingbird drinks from a
    hibiscus and leaves at the first touch; in the short passages only the flower is there, on the banana
    leaf, and it moves with it.
    **As built** (`platform/leafCurtain.ts` where each leaf stands, `ui/curtainParts.ts`, `tools/art/curtain.py`):
    nine pictures. Two dark banks at the back close any screen by themselves; seven leaves in front carry
    the look. The composition is drawn for a tablet on its side and for a phone held upright, and every
    other shape gets a mix of the two by its proportions. Each leaf turns about its own hinge and goes to
    its own edge at its own moment, the front ones first. The shadows are painted into the pictures. The
    first opening leads the same leaves: aside, over the foot of an upright screen, and all in one sweep.
26. **A button sounds like what it is made of; the solved message stands in the middle of the screen**
    (owner, 28 December 2026, after playing the live version). A leaf (start, "Graj", "Szukajmy!", the
    halves of a switch) rustles, `ui-leaf`; every other button clicks, `ui-wood`, always at one loudness.
    The rule lives in one place (`ui.ts` `button`), so no button has a sound of its own. The first button
    of a visit used to beep: its recording was not decoded yet and a stand-in played. It is fetched
    ahead now and waited for. "Nowy skarb: …!" is centred on the screen, not on the board (this
    replaces the addendum's §4).

Everything else in section 4a (code only) is approved to build. New art in 4b other than A1/A3/A6
follows the same rule: pilot, then owner review.

### In 2.0, not commented on by the owner

- **Opening: one friend, one sound.** The friend is heard at the bush in the back; the rise in front
  is silent. Order: Czupur toot, Miłka pop, Rudzia hop, Dudek a lower pop (`openingBeats` in
  `src/game/opening.ts`). The short opening has two sounds. Checked in the sound log, not by ear.
- The collection stays in the jungle; the welcome screen has a place of its own (decision 24).

---

# Dino Mazes — creative and motion direction for the trailer polish

Status: proposal for the owner. Nothing here is built. Section 4b lists everything that needs
approval before anyone paints or adds a character move.

Sources checked: `src/game/actor.ts`, `scene.ts`, `motion.ts`, `confetti.ts`, `characterTextures.ts`,
`src/ui/ui.ts`, `src/styles.css`, `public/assets/manifest.json`, the painted V3 frames in
`art/source/character-*-v3/`, the captured frame timelines (iPad 1180×820 and phone 390×844), and
`docs/STATUS.md` budgets. Numbers marked *(estimate)* are not measured.

---

## 1. The feeling

A pop-up picture book that is awake. The friend is never a picture waiting for an event: she
breathes, blinks, looks at what the child does, and arrives and leaves through her own bush like a
puppet through a stage. Nothing fades into existence; things grow, hop, duck, drop and settle, with
weight, and each one makes a small soft sound. The child's golden line is the most important object on
the screen, and the reward is staged as a present: a pause, a reveal, a name, a place to keep it, and a
friend who is as pleased as the child. Calm between events, generous at the events.

References (principles only):

| Reference | What we take |
|---|---|
| **Naughty Dog** | Polished character animation and seamless moves between play and "story": no cut, no cross-fade between the intro pose and the play pose; one continuous actor. Accessibility as part of the bar (reduced motion is a designed version, not a switch-off). |
| **Not Boring** | Game feel on a simple tool: physics, sound and touch answer every action; one thing per moment; the collectible is an object you want to look at. |
| **Tiimo** | A gentle, non-judgemental tone; calm colour and pacing; nothing startles. The ceiling on how loud our celebration may get. |

Skills for the implementer (CRAFT §Before starting): `motion-design` (timing charts and the 12
principles, at build), `animate` (interruptions and exits, at build), `animation-performance` (old
iPad frame budget, at finish), `review-animations` in a fresh context on contact sheets (review).

Three motion rules per class of object, used everywhere below:

| Class | Rule |
|---|---|
| **Friend (bust)** | Enters and leaves only through the bottom edge, base pinned (`pinnedPopUp`). Never fades, never cross-fades, never changes size on screen. Spring ζ 0.55, 1.8 Hz. |
| **World objects** (maze, plants, chest, treasure, prints) | Grow from where they are rooted, settle with a spring ζ 0.6–0.7; leave by ducking or sinking, 40–50 % shorter, ease-in. Opacity only as a 120–180 ms helper under a transform, never as the transition itself. |
| **Text** (banner, names, buttons) | Arrives fast (≤ 320 ms), then does not move while it can be read. Hold ≥ 0.3 s per word + 0.5 s. |

---

## 2. The nine issues

### 2.1 The friends move stiffly

**Root cause (it is not the frame rate).**

1. *No timing chart.* Every animation plays its frames at one even rate (`FPS` in `actor.ts`). A blink
   at 7 fps is half-lid 143 ms → closed 143 ms → half-lid 143 ms: 430 ms, a slow wink. On the stage
   tier the half-lids are dropped (`stageSequences.idle = 00/02/04/06` at 3.5 fps), so the eyes go
   open → closed → open at 286 ms each. A real blink is about 170 ms and asymmetric.
2. *The idle is a still.* `scheduleIdle` plays the 8 idle frames once every 2–4 s and then holds
   `idle-00` with no motion at all. Most of the time the friend is a photograph.
3. *Blink and glance are one clip.* Frames 01–02 (glance) and 03–05 (blink) always play in the same
   order, so it reads as a loop within three repeats.
4. *Missing breakdowns.* In the painted frames the arm travels from the chest to full height in two
   steps (`encouragement-16 → 17`, `18 → 19`), fists go from the chest to overhead across
   `celebration-26 → 27 → 28`, and the arms come all the way down in one step (`29 → 30`). The mouth
   goes closed → wide open in one frame (`idle-00 → encouragement-16`). There is no anticipation
   before and no settle after any of them.
5. *Every frame is a separate painting.* I diffed `idle-00` against `idle-03/04/05` for all five
   friends: the difference covers the whole figure, not just the eyes (Tiny 49–56 k pixels, Giganto
   325–331 k at 1254²). So each frame change makes the whole body shimmer by a pixel or two. More
   frames at the same registration would add more shimmer, not more smoothness.

**Directions**

- **A. Safe — retime only (code).** Per-frame durations (Phaser's `AnimationFrame.duration`, present
  in 4.2.1), split blink from glance, randomise both, add a breath. Fixes the eyes and the dead
  holds. Arm and mouth still jump, just with better timing around the jump.
- **B. Bold — full in-betweening.** Double every reaction to 16 painted frames. Smoothest on paper;
  in practice doubles the body shimmer (cause 5), doubles download and GPU per friend, and 200+
  generated frames is a likeness lottery.
- **C. Medium-native — "steady plate, living layers" (pick).** Treat each state as one rock-steady
  painted pose that code keeps alive, with the small fast things (eyelids) as separate registered
  layers, and paint only the handful of breakdown frames where a limb really travels. This is how
  the treasures already work here (painted parts, animated in code).

**Pick: C, delivered in two steps: C1 is code and pipeline only, C2 is new painted frames (approval).**

**C1 — code and pipeline (no new painting)**

*Breath (always on, both tiers).* About the pinned base: scaleY 1 → 1.012, scaleX 1 → 0.995,
sine, period 3.4 s. A second slower lean of ±0.4° with period 5.3 s so the two never line up. This is
ambient: under 5 % of any hero move. It pauses during a reaction's first 300 ms and returns over
400 ms.

*Blink as a layer.* The eye region of `idle-03` (half), `idle-04` (closed) and `idle-05` (half) is
cut out in `tools/art/v3.py`, registered to `idle-00` on the eye whites (local shift search, ±6 px),
feather-masked 6 px, and packed as three small patches per tier. The game draws the patch on top of
the idle plate. The body no longer shimmers when she blinks, and the three full frames leave the idle
atlas (this is what pays for everything else in the load budget, see §5).
Chart (60 Hz time, not fps): half **33 ms** → closed **83 ms** → half **50 ms** → open. Total
166 ms. Next blink in 2.6–5.5 s (random); 15 % are a double blink with a 140 ms gap. A blink always
precedes a glance and any pose change that starts from idle (eyes change direction under the lid).
`sleep()` uses the closed patch. If the patch seam shows on any friend, that friend gets painted lids
(§4b, A2).

*Glance (separate, rarer).* Every 6–11 s: blink → `01` 50 ms → `02` hold 700–1100 ms → `01` 66 ms →
`00`. Half of the glances go toward the child's ink tip while drawing (if the tip is on her side of
the board), so it reads as attention, not a tic.

*Stage tier gets the same chart.* 3.5 fps disappears: the stage idle is plate + breath + blink
patches, exactly like the corner. Glance uses `00/02` with a 50 ms code "dip" (scaleY −0.6 %) in
place of the missing `01`.

*Anticipation and settle around every pose change (code).* Before a reaction: squash 4 % for 80 ms
(ease-out). On the extreme pose: stretch overshoot from `spring(t, 0.5, 3.2)` scaled to 3 % (wave) or
6 % (celebration), 260 ms. Position and scale may bounce; nothing else does.

*Talk.* `TALK_ORDER` stays, but frames follow the voice clip's loudness envelope in three levels
(closed / half / open) sampled every 66 ms, instead of a fixed 9 fps loop; ends closed.

*Interrupts.* A higher-priority reaction cuts in at the next frame boundary with its own
anticipation squash (which hides the cut). Blink and breath never block anything.

*Reduced motion.* No breath, no lean, no squash. Blink stays (it is not motion in the vestibular
sense, and without it she is a photograph): plain open/closed swap, 100 ms closed, every 4–6 s.
Reactions stay one static pose each, as now.

**C2 — painted breakdown frames (approval, §4b A1).** Seven corner-tier frames per friend at the
places listed in cause 4. With them, the charts become:

| Reaction | Chart (ms per frame; *new* frames in italics) |
|---|---|
| Wave | code squash 80 → `16` 50 → *W-a* 33 → `17` 50 → `18` 50 → *W-b* 33 → `19` 66 (+3 % stretch) → `20` 83 ↔ `21` 83 ×2 → `22` 66 → *W-c* 50 → `23` 100 → idle plate |
| Celebration | *C-a* (anticipation crouch) 100 → `24` 33 → `25` 33 → `26` 50 → *C-b* (smear) 33 → `27` 33 → `28` 130 (+6 % stretch, `hop`) → `29` 83 ↔ `28` 83 ×3 → *C-c* 50 → *C-d* 66 → `30` 83 → `31` hold 2200 |
| Mouth | *M-a* (half-open smile) 33 between the idle plate and any open-mouth pose, both directions |

**Where C1 alone still falls short of a top studio:** the arm will still teleport across the two
largest gaps. Good timing makes it read as a snappy cartoon pop rather than a glitch, but up close
in a trailer it is visible. C2 is what fixes it at the source.

---

### 2.2 New quest: cross-fade with a second copy, then a pop to a new size

**Root cause.** Three things in `scene.ts`:
- `buildMaze` slides the old friend down *and fades her* over 380 ms while `introEntrance` fades the
  new one in from 120 ms. For 260 ms two friends are on screen, both half transparent. When the same
  friend hosts again, it is two of her.
- The quest pose and the corner pose are different sizes, and the move between them is a 650 ms
  position + scale tween of a waist-cut bust (`placeCompanion(true)`), during which `setTier` swaps
  the texture to `idle-00` (pose pop).
- In the captured frames that tween does not even survive: on the iPad she is already at corner size
  80 ms after "Szukajmy!", on the phone between 80 and 200 ms. Something calls
  `placeCompanion(false)` right after (it kills tweens and snaps). The implementer should find the
  caller first; likely candidates are the `layout` event path (`placeEverything`) and
  `ui.setCompanionRect`.

**Directions**
- **A. Safe.** Sequence the fades (old fully out, then new in) and protect the 650 ms tween.
  No doubles, but still a shrinking floating torso and still a fade.
- **B. Bold.** Paint a real travel move (turn, two hops across, turn back) per friend. Lovely, but
  5 friends × ~10 frames for a one-second move.
- **C. Medium-native — "through the bushes" (pick).** A bust can only do one thing honestly: go
  down behind something and come up somewhere else. So she never changes size on screen, never
  fades, and every change of place or person is a duck and a pop.

**Pick: C.**

| Moment | Beats |
|---|---|
| **Intro → play** ("Szukajmy!") | t0 squash 4 % 70 ms → duck straight down 200 ms `Cubic.easeIn` (her bush dips with her, see 2.3) → t≈270 she is below the edge: swap tier, size and place while hidden → a rustle travels along the bottom edge toward her corner: 3 confetti leaves puff at the old spot, the corner bush shakes ±5° twice (160 ms) → t≈430 `popUp` in the corner (ζ 0.55, 1.8 Hz, amount 0.4; arrives ≈ 190 ms later) → bush springs outward as she lands. Total ≈ 800 ms; the maze is growing in at the same time (2.7) so the eye has a hero (maze) and a secondary (friend, starts 150 ms later). |
| **New quest, different friend** | Old friend: wave-less duck 200 ms ease-in. 80 ms empty beat (bush still swaying). New friend pops in the quest spot, then her wave as today (+500 ms). |
| **New quest, same friend** | She stays where she is for the duck, and comes up in the quest spot: same duck-and-pop, one actor, never two. |
| **Sound** | `ui-leaf` (exists, 0.5 s) at the duck, `hop` at 0.6 on arrival (exists). Visual first, sound one frame later. |
| **Interrupt** | A second tap during the move fast-forwards to the hidden point and pops immediately. A resize during the move snaps to the end state (as now), which is safe because the swap happens off screen. |
| **Reduced motion** | No travel: old pose off, new pose on, with a 150 ms opacity step of the *whole swap* (the one place a fade is allowed, because nothing else may move). |

---

### 2.3 Tall screens: the quest pose ends in a soft line across her belly

**Root cause.** The frames are busts with a straight cut; `v3.py` fades the last 3 % (`CUT_FADE`)
and `baseHidden` rests that band 3 % + 2 px below the screen edge. In play, two foreground plants
also cover it. In the quest pose they are switched off (`p.setVisible(!intro)`), so on the intro the
only thing hiding the cut is a 2 px margin; on tall screens (browser toolbars, safe areas, any hop or
stretch of the base) the faded band shows as a soft line.

**Directions**
- **A. Safe.** Sink her deeper: `baseHidden` 3 % → 8 % of height in the quest pose, clamp every
  stretch so the base never rises. Fixes the line; she is still a torso standing in bare sand.
- **B. Bold — real frame extension.** Outpaint hips, legs and tail for the stage tier so she stands
  on the ground. Changes the look of an approved pose and costs ~10 large frames per friend.
- **C. Medium-native — "her bush" (pick).** The friend always lives in a painted bush: the fern and
  the monstera that already frame her in the corner (rigged, already swaying in the breeze, already
  loaded) are *hers* and go wherever she goes, scaled to her size. In the quest pose they stand in
  front of her waist; plus A's deeper rest.

**Pick: C + A's margin.** It fixes the line at the source of the problem (a bust needs something to
stand behind), costs no bytes, and it removes the plant pop-in of 2.7 because plants now have a
reason to move: they are the first thing to appear (bush springs up 180 ms before she does:
anticipation) and the last to settle. Bush scale: fern width = 0.5 × her frame width (as in the
corner), monstera 0.42 ×.

Honest limit: on the phone quest pose the bush will cover the paws at her chest for some friends.
Check each friend's `contentActive` box; if paws are hidden, lower the bush until it covers only the
bottom 12 % of the frame.

---

### 2.4 Flat paw prints with nobody walking; the trail vanishes in one frame

**Root cause.** `walkPrints` stamps code-drawn `paw` images (a flat brown vector shape from
`pawTexture`) along the path 350 ms *after* the celebration is over, in 1.6 s, with nothing causing
them, no sound, and the treasure they lead to already gone. `drawTrail(false)` switches the trail's
glow off in one frame at `finishCelebration`; `buildMaze` clears trail and prints at once
(`clearPrints` destroys them).

**Directions**
- **A. Safe (code).** Keep the idea, fix the logic: the prints stamp *during* the solve run, in the
  wake of the light that already runs along the line (so something visibly makes them), each with a
  4 % press-in, three sand grains (the `sand` emitter) and a soft pat. Prints and trail leave by
  sinking into the sand along the path.
- **B. Bold — she runs the path (pick, needs approval).** The game's promise is "draw a route so
  your friend can reach the treasure". Today the friend never does. A small top-down painted figure
  of the host trots along the golden line, leaving the prints under her feet, and reaches the
  treasure. The prints finally belong to someone, and the solve becomes the story's payoff.
- **C. Medium-native — the line blooms.** No walker: as the light runs the line, painted petals and
  tiny flowers open along it ("your line made the jungle bloom"). Pretty, and all painted parts
  exist, but it replaces the owner's paw prints rather than fixing them.

**Pick: B, with A as the version that ships if the art is not approved.** Both use the same slot in
the beat sheet (§3, beat 2), so A can go in first and B replace the light later.

*Taken out on 28 December 2026 (owner): B was only ever a trial switch in the settings, painted for
Miłka alone, and nobody saw it. The light along the line (A) stays.*

*B in detail.*
- The corner bust ducks first (200 ms), so there are never two of her. The mini appears at the maze
  entrance with a 1.15 → 1 scale pop, 160 ms.
- Size 0.9 × corridor pitch (≈ 40–60 px on a tablet). One painted image per friend (three-quarter
  view from above, head leading); the walk is code: ±7° waddle and a 6 % bob at 5.5 steps/s, body
  turns to the path direction over 120 ms at corners (never snaps).
- Speed: whole path in `clamp(700, 90 ms × cells, 1300)` ms, `Sine.easeInOut` over the run, so long
  mazes do not make the child wait.
- Each step stamps one print under the trailing foot: scale 1.25 → 1 in 110 ms `Back.easeOut`,
  alpha straight to 0.9 (prints do not fade in), 2 sand grains, `hop` sample at 0.18 volume with pitch
  alternating ±2 semitones (left/right foot). At most 3 sounds per second on reduced-flash grounds
  is not an issue here (it is sound), but cap at 6 pats per second so it stays a patter.
- At the clearing she hops (existing `hop` maths, 0.26 pitch) and the treasure answers with its
  signature motion: that is the celebration's start (2.6).
- She leaves by hopping behind the hedge (scale 1 → 0.8, down 0.3 pitch, 160 ms ease-in, 3 leaves),
  and the bust pops back up in her corner 250 ms later, in time for the chest.
- Prints: replace the flat vector with one painted sand impression (soft inner shadow, lit rim; in
  the look of the board's sand), two mirrored. This is the "flat" fix at the source (§4b A3).

*Leaving (both A and B).* When the next maze is requested, or 6 s after the ceremony: prints sink in
walk order, each scale 1 → 0.85 + alpha → 0 over 220 ms `Sine.easeIn`, 30 ms stagger, capped at
600 ms total. The trail's glow eases off over 300 ms instead of one frame. On a new maze the golden
line itself retracts from the entrance toward the clearing in 320 ms (`Cubic.easeIn`), shedding 6–8
of the existing gold sparkles, and is gone before the old board finishes leaving. The line's look
does not change.

*Reduced motion.* No walker, no stamping sequence: all prints appear together with a 150 ms opacity
step when the celebration settles, and leave the same way.

---

### 2.5 The treasure flies off into empty space

**Root cause.** `flyToCollection` shrinks the treasure to 44 px, spins it 360° and sends it to the
centre of the collection button. The chest on that button only opens *after* arrival
(`ui.pulse('collection')` in `onComplete`), so during the whole flight the destination is a closed
44 px icon in a corner. The treasure, the hero of the shot, gets smaller and leaves; the eye is left
with nothing. On a phone the button is far from the maze and above it, so it reads as flying away.

**Directions**
- **A. Safe (code).** Open the chest 250 ms *before* the treasure leaves (anticipation at the
  destination), light a soft path, drop the spin, land with a real lid snap. Still a tiny target.
- **B. Bold.** A dedicated full-screen reward scene. Breaks "the full maze always visible" and the
  rhythm of quick replays.
- **C. Medium-native — the chest comes to the treasure (pick).** The chest hops down from its button
  onto the stage, large, opens, receives the treasure in front of the child, shuts, and hops home.
  The child sees where treasures live *and* the gift moment happens centre-stage at readable size.

**Pick: C.** Full beats in §3. Key numbers:
- Chest leaves the button: the button's disc stays (empty, soft inner shadow), the chest arcs to its
  stage spot in 420 ms `Sine.easeInOut`, growing from button size to `min(0.26 × vw, 0.22 × vh)`,
  landing squash 8 % then `spring(t, 0.5, 3)`.
- Stage spot: on the sand under the maze's clearing column when there is room below the board,
  otherwise bottom centre; never over the friend's rect or the "Wróć" rect (use the layout's reserved
  rects). It may overlap the lower hedge rows for 2 s; the route and clearing stay visible.
- Treasure into chest: no 360° spin. It rises 0.4 pitch (anticipation, 140 ms), then one arc into the
  open chest, 520 ms, position on `Sine.easeInOut`, scale to 70 % of the chest's opening, rotation
  following the arc's tangent by at most 25°. A rigged treasure keeps its parts moving (as now).
- Lid: shuts 90 ms after the treasure is inside, 110 ms `Quad.easeIn`, chest squashes 10 %, then
  the existing snap wobble (2° → −3° → 0.8° → 0). `chest` sound one frame after contact.
- Home: chest hops back to its button, 380 ms, shrinking; the button does the existing `pulse` and
  the badge count ticks up on arrival (one frame before `badge`).
- Needs the chest at stage size: the painted source is 1632², the shipped one is 192 × 186. A
  512 px re-export of the same three painted layers (§4b A5); no new painting.

---

### 2.6 The celebration is a small burst

**Root cause.** `confettiBurst(..., 18)` with pieces of 0.3 × pitch (about 15–20 px on a tablet) and
12 additive sparkles, all from one point, all at once, all gone in 1.7 s. The rest of the screen does
nothing: the friend cheers in her corner, unconnected.

**Directions**
- **A. Safe.** More and bigger: 30 pieces at 0.45 × pitch, two waves.
- **B. Bold.** Full-screen celebration with screen flash and camera shake. Wrong tone for this owner
  (soft, sweet, magical) and for a five-year-old next to a parent.
- **C. Medium-native — the whole clearing joins in, in three depths (pick).** One hero, then the
  world answers outward from it like a ripple.

**Pick: C.**

| Layer | What | Numbers |
|---|---|---|
| Hero | Treasure signature motion (unchanged) | as today, starts when the walker/light arrives |
| 1. Burst at the treasure | Painted confetti, two sizes | 14 pieces at 0.42 × pitch + 10 at 0.26 × pitch; fan as today; the big ones leave 60 ms later |
| 2. Ripple through the hedge | The board itself answers: a ring of the existing gold sparkles travels outward from the clearing over the hedge | radius 0 → board diagonal in 700 ms `Sine.easeOut`, 1 sparkle per ~40 px of circumference, each 300 ms; starts +120 ms |
| 3. Canopy shower | Leaves and petals shaken loose from the painted foliage at the top edge drift down over the whole screen | 16 pieces, 0.5–0.8 × pitch, spawn over 600 ms from random x along the top, gravity 40 % of the burst's, flip 0.8–1.4 Hz, life 2.6 s; starts +250 ms. Depth above the board, below the UI |
| Friend | Cheers *at* the treasure | celebration starts +120 ms after the hero; `hop` on her `28` pose |
| Butterflies (kept) | Lift off and circle once | any butterfly on screen takes the existing arc upward; no new ones |
| Camera | none | no zoom, no shake, no flash |

Secondary motion travels 50–70 % of the hero's and starts 100–200 ms later; the shower is ambient.
Total pieces alive at once ≤ 40 (one texture, one batch: the rig atlas).
Reduced motion: no pieces, no ripple; the trail glows and the treasure brightens for 400 ms.

---

### 2.7 Mazes appear and leave with a plain fade; plants pop in

**Root cause.** `applyScreen` fades the board's alpha 0 → 1 in 520 ms (`fade`), `buildMaze` fades the
old board out in 320 ms, and the two corner plants are switched with `setVisible(!intro)` in
`placeCompanion`: one frame. In the phone capture the plants are already at full size at +80 ms
while the friend is still in the middle of the screen.

**Directions**
- **A. Safe.** Scale + short fade: board 0.94 → 1 with `spring(t, 0.7, 2.2)`, alpha in 160 ms;
  out 1 → 0.95 and alpha → 0 in 200 ms ease-in. Plants grow from the root.
- **B. Bold.** Hedges that grow corridor by corridor. Needs the board repainted per frame (a
  2048² canvas upload each frame) or a new tile pipeline. Too heavy for old tablets.
- **C. Medium-native — the maze grows from its treasure (pick).** The treasure on the quest card is
  the same object as the one in the maze, so it travels: on "Szukajmy!" it hops off the card and
  lands in its clearing, and the maze grows outward from where it landed. Phaser 4 ships a `Mask`
  filter (`node_modules/phaser/src/filters/Mask.js`); a soft-edged circle grows over the board image.

**Pick: C, with A as the automatic fallback** (if the mask filter costs more than 4 ms a frame on
the oldest iPad, or with reduced motion, use A; decide after a 30-minute spike, not by taste).

| Beat (ms after "Szukajmy!") | What |
|---|---|
| 0 | Card: its treasure lifts 8 px and scales 1.08 (120 ms), card and button sink away (scale 0.96, alpha 0, 180 ms ease-in). Friend starts her duck (2.2). |
| 120–560 | Treasure flies card → clearing: one arc, 440 ms `Sine.easeInOut`, no spin, shrinking to its maze size. |
| 560 | Lands: squash 12 %, `spring(t, 0.5, 3)`, 4 sand grains. `maze-reveal` (exists) one frame later. |
| 560–1100 | The board grows from the clearing: mask radius 0 → covering diagonal, 540 ms `Cubic.easeOut`, 24 px soft edge; under it the board scales 0.97 → 1 (ζ 0.7). The golden entrance marker and hand demo wait until 1100. |
| 700–1000 | Friend pops up in her corner (2.2), her bush springs. |
| Leaving (next maze) | Trail retracts (2.4) → board sinks: mask shrinks to the clearing in 260 ms `Cubic.easeIn` (exit ≈ half of the entry), board 1 → 0.97. Then the new quest card. |

Plants (both the friend's bush and any other framing plant): grow from the root, scaleY 0.2 → 1 and
scaleX 0.7 → 1 with `spring(t, 0.5, 2.4)`, plus a ±6° swing that decays in 500 ms; 90 ms stagger;
leave with a 180 ms duck. They hand over to the breeze (`ambient.ts`) by blending the swing into
`baseAngle` over the last 200 ms, so there is no seam.

Repeat visits: from the second maze of a session on, the same beats run at 0.8 × duration; a tap on
the board at any point completes the reveal at once and starts drawing (input is never blocked).
Reduced motion: A's opacity step only, 150 ms.

---

### 2.8 The backdrop looks soft next to the characters

**Root cause.** `jungle.webp` is 1536 × 1024 and is drawn to cover the canvas
(`Math.max(w / bg.width, h / bg.height)`): on the 1180 × 820 iPad at DPR 2 that is 1.6 × upscaling,
on a 390 × 844 phone 1.65 ×, while the friends are shipped at about 1 : 1. The source painting is
also 1536 × 1024 (`art/source/jungle-backdrop-v1.png`), so there is no sharper original to export.
`collection.webp` has the same problem, and the trailer shows it.

**Directions**
- **A. Safe.** Upscale the existing file 1.6 × with a good resampler and a little sharpening. More
  bytes, no new detail; leaves get crisp edges and mushy insides. Not a source fix.
- **B. Bold — repaint at 2400 × 1600 (pick, needs approval).** Same composition, painted detail
  where the eye lands (leaf veins, flower centres, moss on the stones). The image generator's canvas
  is smaller than the target, so it is painted as six overlapping tiles guided by v1 and stitched
  (§4b A4).
- **C. Medium-native — depth instead of resolution.** Leave the plate soft and add a crisp, living
  middle layer: more of the already-loaded rigged plants along the rim, swaying, so the soft painting
  reads as "further away". Zero bytes.

**Pick: B for the plate, plus a restrained C** (four to six extra rigged plants where the friend
and the chest stand; not a border all the way round, which would crowd the maze). B loads *after*
first play: the game boots on today's 137 KB file exactly as now, fetches the large one when the
first maze is drawable and the network is idle, and swaps it with a 600 ms opacity blend (a static
picture getting sharper is the one place a cross-fade is invisible). The service worker caches it, so
from the second visit it is there from the start. Phones get a 2048-long variant.

Honest limit of C alone: next to the friend's sharp outline the soft leaves are still soft; C makes
it read as intended, it does not fix it.

---

### 2.9 Summary of what stays untouched in these fixes

The golden line's look and drawing behaviour, the strawberry's sparkle, the butterflies' flight, each
treasure's signature motion, the friend's corner (lower left) and "Wróć" (lower right), the full maze
visible top-down, no failure states.

---

## 3. The reward sequence: receiving a little gift

Two lengths, on purpose. **A new treasure** gets the full ceremony (≈ 4.4 s to the "Kolejna
przygoda" button). **A treasure found before** gets the quick, happy version (≈ 2.6 s): children
replay a lot, and a ceremony repeated every 40 seconds stops being a gift. Any tap skips to the end
state (existing `skip-celebration`), which must look finished: chest home, badge updated, friend up.

T = ms after the line touches the clearing. Sounds are existing cues unless marked *new*; each
visual hit lands one frame (16 ms) before its sound.

### 3.1 New treasure (first find)

| T | Beat | Picture | Friend | Sound |
|---|---|---|---|---|
| 0 | **Got it** | Trail glow on (as today). Marker and ring off. | Squash 80 ms, then starts her cheer at once: the child's success is answered in under 100 ms. | `maze-arrive` at 16 |
| 300 | **She goes to fetch it** | Bust ducks into her bush (200 ms). Mini pops at the entrance and trots the line; prints stamp under her (2.4). *Without approved art: the light runs the line and the prints stamp in its wake.* | (off stage as the bust) | `jingle-success` at 300 (as today); pats per step |
| ≈ 1200 | **Found** (hero) | She hops at the clearing; the treasure does its signature motion. Burst, hedge ripple, canopy shower (2.6). | Mini hops, then slips behind the hedge at ≈ 1500. | `treasure-<id>` at 1216 |
| 1700 | **The reveal** | The treasure rises out of the maze to the gift spot (upper third, centred on the board), growing to hero size `min(0.3 × vw, 0.24 × vh)`: 480 ms, `Cubic.easeOut`, with its rig parts alive. The board dims to 82 % brightness under it (tint, 300 ms), still fully visible. Then it **holds 700 ms**, turning ±6° once, slowly. This pause is the gift: nothing else moves. | Bust pops back up in her corner at 1950, looking up, hands together (*new "awe" pose*, §4b A6; until then: the `31` content smile). | `treasure-<id>-magic` where it exists, at 1716 |
| 2200 | **Its name** | Banner arrives under the treasure: scale 0.9 → 1, 8 px rise, 280 ms ease-out, then still. Text: "Nowy skarb: kokos!" It holds until 4000 (3 words → ≥ 1.4 s; it gets 1.5 s still). The small treasure icon inside the banner is removed (the real one is right above it). | | Narrator says the line at 2300 (today: 1100, before anything has happened) |
| 2500 | **The chest comes** | Chest hops down from its button to the stage spot, opens on landing (lid to −70°, 140 ms, `Back.easeOut`) (2.5). | Turns the cheer toward the chest: her anticipation squash at 2800. | `pop` at 2516 (leaving the button), `ui-wood` at 2936 (landing) |
| 3050 | **In it goes** | Treasure rises 0.4 pitch (140 ms), arcs into the chest (520 ms). | | `reward-fly` at 3066 |
| 3700 | **Shut** | Lid shuts, squash, snap wobble. Six gold sparkles from the seam. Board brightness returns (300 ms). | Full celebration (`28` pose) and `hop` exactly on the lid: she and the chest land together. | `chest` at 3716 |
| 3950 | **Home** | Chest hops back to its button (380 ms); button pulse; badge ticks. Banner leaves (180 ms ease-in). | Settles to her content smile (`31`), holds 2.2 s, back to breathing. | `badge` at 4346 |
| 4400 | **What next** | "Kolejna przygoda" rises from the bottom of the board area (existing wooden button; scale 0.92 → 1, ζ 0.7). Today it lands on top of the clearing; place it below the board, or over the lowest hedge row when there is no room, so the solved route and prints stay in view. | | `ui-wood` |

### 3.2 A treasure found before

0 Got it → 300 fetch → ≈ 1200 Found (burst and ripple; a lighter canopy shower of 8 pieces) → 1500
chest hops down and opens → 1750 treasure arcs straight from the clearing into the chest (no rise to
hero size, no dim) → 2300 shut, friend's `hop` on the lid → 2400 chest home; the banner (today's
"again" line) shows 1300–2500 at the top as it does now → 2600 "Kolejna przygoda".

### 3.3 Muted

Every beat has a visible contact: step → print, landing → squash, lid → wobble and sparkles, badge →
tick. The name is on the banner. Nothing depends on hearing.

### 3.4 Reduced motion

T 0 trail glows, friend's static cheer pose → 450 treasure brightens, banner appears (150 ms opacity
step) → 900 the button's chest shows its open pose, the treasure steps out (150 ms), chest closed,
badge updated → 1300 next button. Same sounds on the same beats.

### 3.5 Opening the collection (the trailer's last shot)

*Root cause of today's flatness:* the overlay simply appears; slots are CSS circles with dashed
borders and a radial gradient (the least painted thing in the whole game); hidden treasures are 12 %
black silhouettes; the new one scales in for 1.1 s while everything else is still; the friend is not
there.

| T after tapping the chest | Beat |
|---|---|
| 0 | The chest on the button opens (lid −70°, 140 ms). |
| 120 | The collection opens *out of the chest*: a circle grows from the button over the screen, 420 ms `Cubic.easeOut` (`clip-path: circle()` on the overlay; transform/opacity-class cost). Close reverses in 240 ms. |
| 400 | Title "Moje skarby" is already in place when the circle passes it (text never moves). |
| 450 → | Nests settle in reading order: scale 0.9 → 1, ζ 0.7, 50 ms stagger (11 slots → 500 ms). Found treasures arrive *in* their nests with them. |
| 1000 | **If there is a new treasure:** its nest is still empty. The treasure drops in from above (from the direction of the chest), 360 ms `Quad.easeIn`, squash 10 % on landing, the nest lights from sand to gold over 300 ms, 6 sparkles, then its name appears below (120 ms opacity, no movement). `badge` one frame after the landing. |
| 1100 | The friend pops up at the lower left (pinned pop-up, in her bush), cheers once, then breathes and blinks. She is the same friend who hosts the current maze. |
| idle | Found treasures breathe: ±2° tilt and 2 % bob, period 3–4 s, each on its own phase. Hidden ones are still. |
| tap, found | As today (the treasure's sound), plus a 6 % hop. |
| tap, hidden | The nest wiggles ±4° twice (240 ms) and a leaf sound plays: "not yet", never "no". The friend glances at it. |

Hidden treasures should look like a promise, not a lock: a painted empty nest with the treasure's
shape as a soft hollow in the sand (§4b A7). Until that art exists, keep the silhouettes and replace
only the dashed border with a solid soft ring.

The friend on this screen is an HTML image over the overlay (the Phaser canvas is underneath it):
two re-exported frames per friend from the existing paintings (idle plate, cheer), swapped in CSS,
with the blink patch. Only the current host's pair is fetched, on first open.

---

## 4. Art vs code

### 4a. Code and pipeline only (can start now)

| # | Change | Where |
|---|---|---|
| K1 | Timing charts with per-frame durations; blink/glance split and randomised; breath and lean; anticipation and settle; stage tier on the same chart | `actor.ts` |
| K2 | Blink patches cut and registered from `idle-03/04/05`; drop those three full frames from the idle atlases; `sleep()` on the closed patch | `tools/art/v3.py`, `actor.ts`, manifest |
| K3 | Duck-and-pop for every change of place, size or friend; no alpha on friends; find and remove the snap that kills today's tween | `scene.ts` (`buildMaze`, `applyScreen`, `placeCompanion`, `toCornerTier`) |
| K4 | "Her bush": the two plants follow the friend into the quest pose; deeper rest (8 %); plants grow from the root and duck out | `scene.ts`, `ambient.ts` |
| K5 | Prints stamped in the wake of the solve light with press, grains and pats; prints and trail leave gracefully; trail retracts on a new maze | `scene.ts` (`walkPrints`, `clearPrints`, `drawTrail`) |
| K6 | Chest staged centre-screen and home again; treasure arc without spin; lid contact | `scene.ts` (`flyToCollection`), `ui.ts`, `styles.css`; needs A5's re-export |
| K7 | Celebration in three depths | `confetti.ts`, `scene.ts` |
| K8 | Maze grows from its treasure (mask filter spike, spring fallback); card treasure → clearing | `scene.ts`, `ui.ts` |
| K9 | Two-length reward ceremony, banner timing and placement, next-button placement | `scene.ts`, `ui.ts`, `styles.css` |
| K10 | Collection: opens from the chest, nests settle, new treasure drops in, hidden-tap wiggle, idle breathing | `ui.ts`, `styles.css` |
| K11 | Late, idle-time loader for everything in 4b; swap-in of the sharp backdrop | `scene.ts`, service worker list |
| K12 | Reduced-motion versions of all of the above; unit tests for the new pure timing functions (as `motion.ts` does today); contact sheets at 1180 × 820 and 390 × 844 for review in a fresh context | tests, `tools/dev/` |

### 4b. New art and new character moves — owner approval first

Common rules for every Codex job: paint from the approved V3 master of that friend as the reference
image; same brush, outline weight, palette and light direction; true alpha; same canvas and
registration as the neighbouring frames (1254² source, head and eye position matched to the frame
before); deliver through the existing review page (`art/review/v3/`) with a flicker test against
both neighbours. **Pilot on Miłka (Tiny) only, review in motion at game size, then the other four.**

| # | Job | What to paint | Count and size | Download / GPU | How it loads |
|---|---|---|---|---|---|
| **A1** | **Breakdown frames** (fixes arm and mouth jumps at the source) | Per friend: *W-a* arm leaving the chest, *W-b* arm mid-raise with the hand trailing, *W-c* arm coming down with the mouth closing; *C-a* anticipation crouch (new move: knees-bend feeling in a bust: shoulders up, fists tucked, eyes wide), *C-b* fists mid-rise with a painted smear, *C-c* arms halfway down with eyes opening, *C-d* arms slightly past rest (overshoot); *M-a* half-open smile on the idle pose | 8 corner frames × 5 friends = 40. Stage tier: *W-a/b/c* and *M-a* re-exported larger from the same paintings (no extra painting) | ≈ +30 KB per corner frame → ≈ +240 KB per friend in `wave`/`more`; stage ≈ +55 KB × 4 = +220 KB per friend *(estimates from today's atlas sizes)*. GPU ≈ +8 MiB for the one loaded host | `wave`/`more` already load on entering play, non-blocking. Stage extras go in a separate `stage-extra` atlas fetched after the quest pose is on screen; if it is late, today's sequence plays |
| **A2** | **Painted eyelids** (only for friends whose pipeline-cut patch shows a seam) | On top of `idle-00`, unchanged: half-closed and closed lids only | 2 small layers × affected friends, both tiers | ≈ 10–15 KB per friend | Replaces the patches in the idle atlas; no net change |
| **A3** | **Mini friend, seen from above, and a painted paw print** (new character view: "she runs the path") | Each friend in three-quarter top view, head leading, readable at 48 px: one pose, alpha, no ground shadow (code adds it). One sand-impression paw print in the board's sand look (Giganto: a larger three-toed one) | 5 minis at 256², 2 prints at 128² | ≈ 70 KB total; GPU ≈ 1.5 MiB | Fetched during the first maze (idle time); until then the light-and-prints version plays |
| **A4** | **Backdrop v2 at 2400 × 1600** (jungle and collection) | Same composition as v1 (the layout reads painted areas, so trunks, stones and the sand clearing must stay within 1 % of their v1 positions). Painted as 6 overlapping tiles, each guided by the matching v1 crop, stitched with feathered seams; accepted only if a 1536-wide downscale matches v1 structurally | 2 plates; phone variants 2048 on the long side | ≈ 350–450 KB each *(estimate)*; GPU +9 MiB each when shown (collection only while open) | After first play, idle time, opacity swap; boot keeps today's files. Cached for later visits |
| **A5** | **Chest at stage size** | No painting: re-export `art/source/motion/chest/{base,lid,open}.png` (1632²) at 512 px | 3 layers | ≈ 70 KB *(estimate)*; GPU ≈ 3 MiB | With A3, during the first maze; until loaded, today's flight to the button plays |
| **A6** | **New move: "awe"** (the friend receiving the gift with the child) | Per friend, 2 frames: looking up, eyes wide, hands together under the chin; second frame a small delighted inhale. From idle, back to idle | 10 corner frames | ≈ 60 KB per friend in `more` | With `more`, as today |
| **A7** | **Painted nests for the collection** | One empty leaf-and-sand nest, one lit golden nest, one larger golden nest for Giganto's three; the treasure's hollow stays a code-made soft silhouette on top | 3 images at 256² | ≈ 40 KB | On first open of the collection |
| **A8** | **Friend on the collection screen** | No painting: re-export idle plate and cheer pose per friend as two standalone images at corner size | 10 images | ≈ 60 KB per friend, host only | On first open of the collection |

Not proposed: a full 16-frame redo, leg/tail frame extensions, a painted travel move, a separate
reward scene. Each costs more than it adds for the trailer.

---

## 5. Load and performance

Today: **4.57 MB before play, first playable 3.7 s at 10 Mbps.** The rule used here: nothing new is
in the boot preload or blocks the first drawable maze; new art loads in idle time after it, through
the existing serialised `CharacterTextures.ensure` queue or a plain late image load, and every
feature has a no-art path that plays until its art is there.

| Change | Before first play | After first play (lazy) | GPU | Frame cost |
|---|---|---|---|---|
| K1 timing, breath, charts | 0 | 0 | 0 | negligible (two tweens per friend) |
| K2 blink patches replace 3 of 8 idle frames | **≈ −290 KB** *(estimate: idle atlases are 931 KB for five friends; −3/8 of frames, + ≈ 12 KB of patches each)* | 0 | −9 MiB for the welcome cast | one extra small sprite per friend |
| K3–K5, K9, K10 | 0 | 0 | 0 | negligible |
| K7 celebration | 0 | 0 | 0 | ≤ 40 sprites from one atlas for 2.6 s |
| K8 maze mask | 0 | 0 | one board-sized render target for ≈ 0.6 s (≤ 16 MiB, transient) | **to measure** on the oldest iPad; fallback is free |
| A1 breakdowns | 0 | ≈ +460 KB for the current host; +2.3 MB over all five | +8 MiB (host only) | 0 |
| A3 minis and print, A5 chest | 0 | ≈ +140 KB | ≈ +4.5 MiB | 0 |
| A4 backdrops | 0 | ≈ +0.8 MB | +9 MiB (+9 while the collection is open) | 0 |
| A6 awe, A7 nests, A8 collection friend | 0 | ≈ +100 KB + 60 KB per host | ≈ +2 MiB | 0 |
| **Total** | **≈ 4.3 MB (−0.3), first playable no later than today** | first session ≈ +1.6 MB in the background; complete download ≈ +3.7 MB | ≈ 50 → ≈ 65 MiB of 96 | — |

Two things to state plainly:
- The complete download grows from about 15 MB to about 18.7 MB *(estimate)*. PRD §9 says 12 MB and
  15 was already an accepted deviation. First play is not affected, but the owner should accept the
  new total (question 3).
- The ≈ −290 KB depends on the blink patches registering cleanly (K2). If a friend needs to keep her
  three full frames, her saving disappears; the budget is still not exceeded, it is just not improved.
  Measure with the existing 10 Mbps script after K2 and after K11, and record both in `STATUS.md`.

---

## 6. Banned defaults, and what must not change

**Banned in this game**
- A friend fading, cross-fading, or changing size while visible. Two of the same friend on screen.
- Opacity as the whole transition for anything in the world (maze, plants, chest, prints, nests).
- Fade-and-slide-up on UI; everything arriving at once; text moving while it can be read.
- Even frame rates for character animation: every clip has a chart with holds.
- A pose change with no anticipation and no settle.
- Spinning an object to make a flight "interesting" (the 360° treasure).
- Glow, lens flare, radial-gradient halos and dashed borders standing in for painted art. (The
  treasure's spark, the trail's glow and the strawberry's sparkle are deliberate and stay.)
- Decorative particles with no source: every leaf, petal, grain and sparkle comes from something
  that was just touched, shaken or landed on.
- Screen shake, flashes, camera zooms, bounce on opacity or colour.
- A sound with no visible cause, or a visible hit that lands after its sound.
- Dry, sharp or startling sounds; anything that could read as "wrong".
- Blocking input for a transition; a ceremony that cannot be skipped; a skipped state that looks
  unfinished.
- Loading anything new before the first drawable maze.

**Must not change**
- The golden line: its look, width, glow on solve and honest drawing rules.
- The strawberry's sparkle; the butterflies and their flight; each treasure's signature motion.
- Friend lower left, "Wróć" lower right; the whole maze visible, strictly top-down.
- No failure states, no timers, no score; a hidden treasure is "not yet".
- Character likeness and the approved V3 poses (new frames sit between them, they do not replace
  them).
- Reduced motion keeps working, as a designed version.
- Polish first; existing voices and cues; GPU ≤ 96 MiB; atlas edge ≤ 2048.

---

## 7. Priority for the trailer, and questions

Charm per hour, highest first:

1. **K1 + K2 — the friend comes alive** (code and pipeline). She is on screen in every shot; breath,
   a real blink and charts change the whole game's feel for about a day's work, and K2 pays the
   load budget for the rest.
2. **K3 + K4 — duck-and-pop and her bush.** One mechanism removes four listed defects: the double,
   the size pop, the belly line and the plant pop-in.
3. **K6 + K9 with A5 — the chest comes to the treasure, two-length ceremony, banner on the right
   beat.** The trailer's reward shot. A5 is a re-export, so it is not blocked on painting.
4. **K7 — celebration in three depths.** Half a day, visible in the same shot.
5. **K8 — the maze grows from its treasure** (after the mask spike).
6. **K5 — prints with a cause; trail and prints leave gracefully.**
7. **A1 pilot on Miłka** — the breakdown frames; start the Codex job in parallel with 1–3 because
   review rounds take calendar time.
8. **K10 + A7 + A8 — the collection shot.**
9. **A4 — sharp backdrops** (in parallel; pure art job plus a small loader).
10. **A3 — the mini friend running the line**, and **A6 — awe**. The most charming ideas here and
    the riskiest art; pilot one friend, cut without regret if the likeness is not there.

For the trailer itself: cast **Miłka** as the hero, pilot every art job on her, and record on the
iPad layout first; the phone cut is its own composition (bigger key poses, the gift spot higher).

**Questions for the owner**

1. **May the friend run the child's line as a small top-down figure** (A3: one new painted view per
   friend, pilot on Miłka)? It is the strongest answer to "prints with nobody walking", and it means
   the corner friend ducks away for about a second during the solve. If not, the prints are stamped
   by the light that already runs the line.
2. **Breakdown frames and the "awe" pose** (A1, A6): approve a pilot on Miłka (8 + 2 frames)
   before the other four friends? Without A1 the arm still pops across two gaps, only better timed.
3. **Ceremony length and total size:** is ≈ 4.4 s right for a *new* treasure (≈ 2.6 s for one found
   before), and do you accept the complete download growing from about 15 MB to about 18.7 MB, with
   first play unchanged or slightly faster?

---

## Not checked, and risks

- Nothing here was run: timings are designed on paper against the captured frames and the code.
  They need two to four review rounds on contact sheets, as CRAFT expects.
- The caller that snaps the intro → corner tween was not identified, only observed in the frames.
- Blink-patch registration (K2) is untested; the diff shows the frames are separate paintings, so a
  seam is possible on some friends (A2 is the fallback).
- The mask filter's cost on an old iPad is unknown (K8 has a fallback).
- All byte and GPU figures for new art are estimates from today's atlas sizes.
- The frame captures were taken with a keyboard solve in `?test` mode; reward timings in them
  differ from a touch solve, so §3's "today" times come from the code, not from the captures.
- Generated in-betweens and a new top-down view carry real likeness risk; that is why both are
  pilots on one friend.

---

# Addendum: the reward journey (owner brief 2, 5 December 2026)

Replaces §3.1, §3.2 and §3.5 above.

# Reward sequence — addendum to docs/TRAILER_POLISH.md §3

Replaces §3.1, §3.2 and §3.5 of the direction; §2.5 (chest comes to centre stage) and §2.6
(celebration in three depths) stay as written. Nothing here is built or run; every time is designed
on paper against the code (`scene.ts` `celebrate` / `flyToCollection`, `ui.ts` `celebrationBanner` /
`render` / `renderCollection`, `styles.css`, `layout.ts`). Layout rules in §4 need a unit test over
the reference viewports before anyone trusts the numbers.

Written for the default build: the mini friend (A3) is off, so the friend's bust stays on stage the
whole time and the solve light stamps the prints.

## 1. Decisions

| Question | Decision | Why |
|---|---|---|
| Does the collection open by itself? | **Yes, for a new treasure only.** A treasure found before keeps the short version and never opens it. | The journey has to end "among the others" to be a gift; there are 11 treasures, so the long form plays 11 times in the game's life. |
| How does the child return? | **A button, never a timer.** Inside the collection the wooden "Kolejna przygoda →" sits lower right and goes straight to the next quest (one tap, not close-then-next). The existing ✕ (top right) returns to the solved maze, where the same button waits in the same place. | Taking the collection away while a child is looking at it is the one thing that would feel like losing the gift. Lower right is already "the way on" (it is where "Wróć" lives while drawing). |
| How long? | **≈ 6.0 s** unskipped to the button for a new treasure (was 4.4 s, extended by this brief); **≈ 2.6 s** for a repeat. | Act 1 (maze → chest) 3.9 s, act 2 (collection → nest) 2.1 s. |
| Skipping | A tap skips the current act. Tap in act 1 → chest centre stage with the treasure in it, act 2 starts at once. Tap in act 2 → treasure in its nest, name shown, button there. So at most two taps to the finished state from anywhere, and the finished state always looks finished. A resize ends in the solved maze (chest home, badge updated), collection closed. | |
| Friend | Her energy has two peaks (found, landed in the nest) and a floor: from T 0 until the button appears she is never on the plain idle plate. The floor is the content smile `celebration-31` with breath and blink. | Today: one celebration clip (≈ 1.1 s), `31` held, then idle while the treasure is still performing. |

## 2. New treasure — one journey

T = ms after the line touches the clearing. Sounds are existing cues; each visual hit lands one frame
before its sound. Frame numbers are the V3 frames; *italics* are the approved pilot frames (A1, A6).

**Act 1 — out of the maze, into the chest**

| T | Picture | Friend | Sound |
|---|---|---|---|
| 0 | Trail glow on. | Squash 80 ms → *C-a* → `24 25 26` → *C-b* → `27` → `28` with `hop` at ≈ 430. | `maze-arrive` |
| 300 | Light runs the line (750 ms); prints stamp in its wake. | Cheer loop `28 ↔ 29` ×3 (83 ms each), eyes on the board. | `jingle-success`; pats |
| 1200 | **Found** (peak 1): treasure's signature motion; burst, hedge ripple, canopy shower. | Second `hop` on the treasure's hit, holding `28`. | `treasure-<id>` |
| 1700 | **Reveal**: treasure rises to the middle of the board, hero size `min(0.3 vw, 0.24 vh)`, 480 ms `Cubic.easeOut`; board to 82 % brightness. Then 700 ms still. | Arms come down *C-c* → *C-d* → `30`, straight into *awe* (looking up, hands together), held with breath and blink. Until A6 exists: `31`. | `treasure-<id>-magic` where it exists |
| 2200 | **Its name**: banner on the board's top edge (§4), 280 ms in, then still. | Holds *awe*. | Narrator at 2300 |
| 2500 | **The chest comes**: hops down from its button to the stage spot (420 ms), lands with an 8 % squash, lid opens to −70°. | Welcomes it: wave `16` → *W-a* → `17 18` → *W-b* → `19`, `20 ↔ 21` ×2, toward the chest. | `pop`, then `ui-wood` on landing |
| 3050 | **In it goes**: treasure lifts 0.4 pitch (140 ms), one arc into the chest (520 ms), no spin. | *W-c* → `23` → anticipation squash at 3550. | `reward-fly` |
| 3700 | **Caught** (the lid does *not* shut): chest squashes 10 % and bounces (ζ 0.5, 3 Hz), warm light at its mouth, 6 sparkles. Banner leaves (180 ms). | Cheer `26` → *C-b* → `27` → `28`, `hop` exactly on the catch. | `chest` |

**Act 2 — out of the chest, into its place**

| T | Picture | Friend | Sound |
|---|---|---|---|
| 3900 | **The chest opens into the collection**: lid flips wide (120 ms); a circle grows from the chest's mouth over the whole screen, 480 ms `Cubic.easeOut`, with a 4 px gold rim on its edge. Inside the circle is the collection, already laid out. Its title reads "Nowy skarb: kokos!" for this visit (static; back to "Moje skarby" on ordinary opens). | Ducks with her bush (200 ms) as the circle reaches her. | `ui-open` |
| 4050 | Nests settle outward from the chest's point, nearest first: scale 0.92 → 1, ζ 0.7, 40 ms stagger. Found treasures sit in theirs; the new one's nest is empty and dim. | | |
| 4350 | The treasure is the one thing that crosses the cut: it floats at the chest's point at hero size, then lifts 24 px (280 ms). | Pops up lower left in the collection (pinned pop-up, 190 ms to arrive) in the cheer pose `28`. | `hop` (0.6) |
| 4550 | Its nest answers before it leaves: rocks ±4° and brightens (200 ms). The eye is led to the destination first. | Turns to *awe* (`31` until A6). | |
| 4730 | **The flight**: one arc to the nest, 640 ms `Sine.easeInOut`, arc height 18 % of the distance, scale hero → nest size on the same curve, tilt along the arc ≤ 20°. Three sparkles trail it. | Holds *awe*; a 2 % lean toward the nest. | `reward-fly` (0.7) |
| 5370 | **Landing** (peak 2): the treasure arrives *as* the flyer (same element, no swap): squash 12 % → `spring(ζ 0.5, 3 Hz)`; the nest turns gold over 300 ms; 8 sparkles; the two neighbouring nests nudge 3 % away and back (40 ms later). | Cheer `28` with a hop on the landing, then `28 ↔ 29` ×2. | `badge` |
| 5650 | Its name appears under the nest (120 ms opacity, no movement). The treasure starts breathing. | `30` → `31`, held with breath and blink. This is the floor; she stays here. | |
| 6000 | "Kolejna przygoda →" rises lower right (scale 0.92 → 1, ζ 0.7). Behind the overlay: chest is back on its button, badge updated, board bright, prints and line in place. | Blinks, glances at the new treasure every 6–11 s. | `ui-wood` |

Leaving: "Kolejna przygoda →" closes the circle onto the chest button (240 ms `Cubic.easeIn`) and
starts the next quest. ✕ closes the same way and leaves the solved maze with its button.

The treasure crossing the cut: the stage treasure is a Phaser object under the HTML overlay, so at
3900 an HTML copy of the treasure's still is placed at the same screen position and size, and the
Phaser one is hidden one frame later. Its rig parts stop at that moment; the float and breathing are
CSS from then on. That copy becomes the slot's own image on landing (today `renderCollection` adds
`just-found`, which scales a new image in from 0.2: that is the pop).

## 3. A treasure found before (≈ 2.6 s, collection stays closed)

| T | Picture | Friend | Sound |
|---|---|---|---|
| 0–1200 | As act 1: glow, light and prints, found, burst (lighter shower: 8 pieces). | As act 1: cheer, loop, second hop. | as act 1 |
| 1300 | Banner on the board's top edge ("again" line), holds until 3300: 2.0 s still. | `28` held. | Narrator 1400 |
| 1500 | Chest hops down and opens. | Wave toward it (`16`–`19`, `20 ↔ 21` ×1). | `pop`, `ui-wood` |
| 1750 | Treasure arcs from its clearing straight into the chest (520 ms). No reveal, no dim. | Anticipation squash at 2150. | `reward-fly` |
| 2300 | Lid shuts (110 ms), 10 % squash, snap wobble, sparkles from the seam. | Cheer `26`–`28`, `hop` on the lid. | `chest` |
| 2400 | Chest hops home (380 ms); button pulse; the slot's ×N count is what changed, not the badge. | `30` → `31`, held 2.2 s, then idle. | |
| 2600 | "Kolejna przygoda →" lower right. | | `ui-wood` |

## 4. Placement rules

**Chest button at rest.** `clusterSpec` and `controlSize` do not change (68 px on the iPad, 62 px on
phones; layout tests depend on them). The chest inside grows from ≈ 36 px to **the full button
width** (62–68 px): it stands *on* the disc and overlaps its rim by about 10 % at the top, like an
object on a coaster, instead of an icon inside a circle. The shipped 192 px chest is enough for that
at DPR 2. With the chest centre stage during the ceremony, the lid no longer has to read at button
size; at rest it only has to be recognisable as the same chest. While the chest is away, the disc
stays, empty, with a soft inner shadow.

**Banner.** *(Replaced by decision 26: centred on the screen.)* Centred on the *board*, not the screen: `x = board.x + board.w / 2 − bw / 2`, clamped
to 12 px from the screen edges. This replaces the 16 Oct rule (top middle of the screen), which is
what puts it over the maze's corner when the board leans away from the friend.
- Width `min(340, board.w − 16)`, height 64 (74 today; the treasure icon inside it goes, the real
  treasure is on screen).
- Vertical: fully above the board when there is room, `y = board.y − bh − 8`, provided it clears the
  cluster and home rects and stays ≥ 8 px from the top. Otherwise it straddles the board's top edge,
  `y = board.y − bh / 2`, covering only the outer hedge frame, never a corridor cell.
- Hold: new treasure 2200 → 3700 on the maze (1.5 s still), then the same words are the collection's
  title until the child moves on, so the name never disappears before she does. Repeat: 2.0 s.

**"Kolejna przygoda".** Never on the board. It takes the lower-right slot that "Wróć" uses while
drawing ("Wróć" is hidden on the reward screen): right edge `vw − 12`, bottom `vh − 12`, anchored
like `layout.reset`.
- iPad 1180 × 820 (landscape): inside the right rail, width `min(280, railWidth − 20)`, height 84;
  the label may wrap to two lines ("Kolejna / przygoda →") rather than shrink below 1.3 rem.
- Phone 390 × 844 (portrait): in the bottom band, from 8 px right of `friendVisible` to `vw − 12`,
  height 72, same two-line rule.
- Test to add: for all reference layouts and all five friends, `next` overlaps neither `board`
  (including the entrance stub) nor `friendVisible`, and no route point of a solved maze lies inside
  it. If a layout fails, the button narrows; it does not move onto the board.
- The same button, same size, same corner, is used inside the collection during the ceremony.

## 5. The collection's own life (any time it is open)

| What | Numbers |
|---|---|
| Opens out of the chest | Ordinary opens too: chest on the button opens, circle from the button, 420 ms; closes in 240 ms. No 200 ms fade. |
| Found treasures breathe | ±2° tilt, 2 % bob, period 3–4 s, each on its own phase. |
| Hidden nests keep a promise | Every 8–14 s one random hidden nest stirs: ±2° wiggle (240 ms) and a single sparkle. Tap: ±4° wiggle twice and a leaf sound; never a "no". |
| A butterfly visits | Every 12–20 s the existing butterfly image crosses on a slow curve and rests 2–3 s on a *found* nest's rim, wings closing and opening (scaleX), then leaves. One at a time. |
| The friend is there | Lower left, in her bush: breath, blink, glances at the butterfly or the newest treasure. Tap: a hop and her tap sound. |
| Tapping a found treasure | As today (its motion and sound), plus the friend's small cheer (`28` for 400 ms). |

Hierarchy: at most one ambient event at a time besides breathing; nothing ambient moves while the
new treasure is in flight.

## 6. Reduced motion

No travel, no circle, no squash. New treasure: T 0 trail glows, friend's static cheer → 450 treasure
brightens, banner on (150 ms opacity step) → 1200 chest button shows its open pose, treasure steps
out → 1700 collection appears (150 ms opacity step) with the treasure already in its gold nest and
its name shown; friend's static cheer pose lower left → 2300 button. Repeat: as §3.4 of the
direction. Same sounds on the same beats. In the open collection: no breathing, no butterfly, no
stirring nests; blink stays.

## 7. Art this needs

| Item | Status | Change |
|---|---|---|
| A5 chest at 512 px (re-export) | covered by the approved direction | Required for acts 1 and 2. No painting. |
| A6 *awe* (Miłka pilot approved) | approved | Now used three times (reveal, flight, and as an HTML frame). Until it exists, `31` stands in. |
| **A8 friend on the collection screen** | **scope grows: please confirm** | Four standalone frames per friend instead of two: idle plate, cheer `28`, content smile `31`, *awe*. Re-exports, no painting. ≈ 120 KB for the current host, fetched during the first maze (it is now needed at the first new treasure, not on first manual open). |
| **A7 painted nests** | **still awaiting approval** | Matters more now: the nest is where the journey ends, and today it is a dashed CSS circle. Until approved: a solid soft ring instead of the dashes. Must be fetched during the first maze as well (≈ 40 KB). |
| Gold rim of the opening circle, sparkles, butterfly | none | Code, with images already loaded. |

Load: nothing before first play. About +160 KB moves from "on first open of the collection" to
"during the first maze" (estimate).

## 8. Not checked

- No timing was run; expect two to four rounds on contact sheets.
- The placement rules were derived from `layout.ts` and the two captures, not computed for every
  viewport; the rail may be too narrow for a one-line label at some sizes (hence the two-line rule).
- Whether the two-line "Kolejna przygoda →" at 1.3 rem fits a 390 px phone beside the widest friend
  (Mazu, Giganto) is untested.
- The HTML copy of the treasure taking over from the Phaser one at 3900 must line up to the pixel at
  DPR 2; a one-frame double or gap there would be the new "pop".
