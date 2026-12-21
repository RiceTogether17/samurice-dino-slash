# Development pass, December 2026

Branch `ccr-d380d4f1-tlacmc`, compared with `ee34047` (the "before" build).
Every claim below links to a test, a measurement, or a screenshot.

## Change log

### Priority 1 — technical correctness
| Change | Evidence |
|---|---|
| **Shared fixed-step clock** (`js/core/fixedStep.js`) for runner, battle, review, Endless and Dino Dash. Frames within 2 ms of a whole number of steps snap to it (vsync jitter); other frames add exactly, so no display gains or loses time. Found and fixed a bug in my first version that ran 144 Hz screens 4% slow. | `tests/fixedStep.test.js`: 60 ±1 steps/s at 30–144 Hz with jitter, no empty frames at 60 Hz, no spiral of death. `tests/dinoDash.test.js`: 120 ±2 steps in 2 s at 40/60/90/120/144 Hz. |
| **Shared input map** (`js/core/input.js`). Held keys no longer auto-repeat jumps, flaps or swings. | `tests/fixedStep.test.js` (input rules). |
| **Endless Runner coordinate bug**: new chunks were placed in world space on a screen-space track, so difficulty lagged by about half the distance run and off-screen objects piled up. | `tests/endlessRunner.test.js` (failed before the fix: x = 61150). |
| **Pause**: Endless had none. Its pause button called a missing method (TypeError), and auto-pause set a flag that nothing read. It now pauses from the button, P, Escape or a hidden tab. The review battle now also pauses on Escape and on a hidden tab. | `tests/consistency.test.js`. |
| **Relaxed Mode** read differently in each mode: the menu and battles treated "never set" as ON, the runner as OFF. A new player saw "Relaxed: ON" and a countdown. Now one reader (`js/core/settings.js`). | `tests/consistency.test.js` (2 tests). |
| **Checkpoint/lives**: the HUD showed "3 lives", but dying before the checkpoint ended the stage. A spare life now respawns from the checkpoint, or from the start if none was reached. | `tests/consistency.test.js`. |
| **Dino Dash and Endless records separated**: Dash runs had been logged as Endless runs (`dist = score×10`). A one-time migration moves them and repairs only those Endless records they had inflated. Classic and Daily now keep separate bests. | `tests/records.test.js` (4 tests, including migration of an old save). |
| **Auto-completed blends** (the Onigiri Auto power-up) no longer count as the child's mastery, and Endless "perfect" timing uses play time, not wall-clock time. | `tests/records.test.js`. |
| **Resolution-independent scaling** finished: ground strip, platform/raft thickness, springs, ? blocks, power-up pops and all enemy walking speeds now scale with screen height (coins and positions already did). | `tests/stageLayouts.test.js`: >500 objects in all 30 stages are exactly 2× at 1040 px vs 520 px. |

### Priority 2 — gameplay validation
| Change | Evidence |
|---|---|
| **Trajectory reachability** (`tests/trajectory.test.js`): arcs are recorded by driving the game's own `RunnerPlayer` physics. Every gap, ledge, raft and sound in all 30 stages is then checked against them using Riku's real feet and body boxes and the coin-collect rule. | A sweep found the stages stay passable up to gravity 0.95 (game: 0.65) and fail first at stage 9's 260 px gap at 1.05, so the tests detect real breakage. |
| Regression tests for moving platforms, collapsed bridges, checkpoint recovery and coin accessibility. | `tests/stageLayouts.test.js`, `tests/consistency.test.js`, `tests/trajectory.test.js`. |
| **Machine-readable before/after**: `docs/autopilot/before.json`, `after.json`, `comparison.json` (`tools/autopilot-compare.js`). | See results below. |
| **CI thresholds**: `docs/autopilot/thresholds.json` holds aggregate floors that the gate enforces on top of the per-stage rules. CI uploads a comparison against the recorded results. | `.github/workflows/ci.yml`. |

### Priority 3 — Bamboo Dojo showcase (stage 10 only)
- **Set piece:** a giant bamboo at a gap too wide to jump. Slash it and it topples across as a bridge.
- **Main route:** walk, fell the bamboo, climb to the walkway, ride the raft, cut the grove, kick the shell, hop the gorge.
- **Optional route:** three cracking posts over the river, with a ? block between the first two.
- **Secret room:** under the walkway, sealed by a bamboo thicket. Drop down past it, turn round and cut it.
- **Boss transition:** the boss drops in at the dojo gate, the screen brightens, and the fight fades in with no black title card.
- **Giri:** helps only after repeated mistakes. After the third fall at the same gap he places a rice-ball step. After 2.5 s of pushing at bamboo he gives a slash hint. Every second heart lost brings an enemy hint. There is a "Giri: ON/OFF" toggle.
- **Evidence:** `tests/showcase.test.js` (6 tests); autopilot at 4 sizes; `docs/screenshots/dojo-*.png`.

### Priority 4 — Dino Dash
- Fixed-step physics, with sizes scaled to screen height (a flap and a gap are the same share of the screen on any device).
- Input via the shared map.
- Separate Classic and Daily records.
- **One-tap jump-and-slash:** from score 3, some gaps hold a bamboo bar. The flap's swipe cuts it for +1, and an uncut bar blocks you.
- Menu controls no longer cover the playfield during a run. Before this fix, a tap meant as a flap could switch the mode.
- **Evidence:** `tests/dinoDash.test.js` (5 tests); `docs/screenshots/dash-*.png`.

### Curriculum (user report)
Stage 4 "Letter Sound Trail" is now **"Middle Sound Trail"**. World 1's guardian tested middle sounds that no stage taught. The words are unchanged, so saved review history holds. `tests/curriculum.test.js` checks that no guardian tests an untaught skill; it fails on the old data.

**Boss letter-sound question (user report).** The question read "LETTER-SOUND SOUND" with no position named, but only the middle letter counted as correct. It now asks "Which letter makes the /t/ sound?", plays that sound, and the answer can be the first, middle or last letter. In words with a repeated sound such as *pop*, only the sound that appears once is asked. Evidence: `tests/patterns.test.js` (3 tests; 2 fail on the old code) and `docs/screenshots/battle-letter-sound.png`.

**Phone held sideways (user report).** On a screen about 350 px tall, the arrow buttons and the stage-name chip covered Riku, and the SLASH and JUMP buttons covered the sounds ahead. The button sizes followed screen width, so JUMP was 98 px, 28% of the height. On screens under 440 px tall:
- the buttons now follow screen height and sit in the ground strip below Riku's feet;
- the two-row HUD is one row (94 px → 52 px);
- the stage name shows under the HUD, not at Riku's feet.

Taller screens are unchanged apart from where the stage name sits. Evidence: `docs/screenshots/phone-landscape-runner.png`.

**The main cause: turning the phone mid-stage.** A stage set its ground line from the screen height when it started. If it started with the phone upright (762 px tall) and the phone was then turned sideways (349 px), the ground stayed at y = 630. Riku and the ground were drawn below the bottom of the screen, and only the background showed. A change of height now rebuilds the stage at the new size and carries the run across: where Riku is in the journey, hearts, lives, score, collected sounds, beaten enemies, ? blocks and the checkpoint. If Riku would land over a gap, he is placed on the ground just before it, and this is not counted as a fall. Endless moves its track to the new ground line in the same way. One limit: a bamboo wall that was already cut grows back after a rebuild. Evidence: `tests/consistency.test.js` (2 tests); `docs/screenshots/phone-turned-before-after.png` (top: before; bottom: after).

**Every guardian looks different (user report).** From world 3 on, the four practice-stage guardians in each world had different names but drew one shared picture. Each now uses the art its name describes (Temple Tri is the triceratops, Sakura Stego the stegosaurus). Where a world needs the same dinosaur twice, a recoloured copy is made in the browser: Stone Stego is grey, Relic Ptero sepia, Obsidian Dilo black. No new art was drawn. All 30 guardians are distinct, and their attack and hurt poses carry the same colour. Evidence: `docs/screenshots/all-guardians.png`; `tests/curriculum.test.js` ("every guardian in the game looks different" fails on the old data). Limit: browsers with no canvas filter (Safari before 18) show the recoloured guardians in their original colours.

**Long vowels pair the right sound with each tile (user report).** Tiles were played by their letters. So in *cake* (c · a · ke) the **a** played the short /ă/ recording, and the **ke** was read aloud by the device's voice. The vowel teams ai, ay, ee, ea, oa and igh had no recording and went to the device's voice, which tends to say "eye" for *ai*. The long-vowel recordings (`long_a` … `long_u`) were never used. Now `PHONICS_DATA.soundsOf(word)` gives each tile its sound: *cake* is c · /ā/ · k, *rain* is r · /ā/ · n, *light* is l · /ī/ · t, and the s in *rose* and *nose* says /z/. Sight words (*said*, *come*, *have*) are untouched. The tiles themselves are unchanged, so counting and cutting sounds still treat *cake* as three sounds. Runner coins, Endless tiles and the letter-sound question all use it. *oo* (moon) has no recording and falls back to a spoken "ooo". Evidence: `tests/curriculum.test.js` (2 tests) and `tests/consistency.test.js` (the cake coins say c · long a · k). Not checked by ear: the long-vowel recordings are real audio and longer than the short ones, but I could not listen to them.

**New painted scenery (art from `docs/art-requests.md`).** All 27 requested images are in the game. They were made with ChatGPT from the prompts in that document. `tools/import-art.py` prepares them:
- trims the empty margins;
- cuts each strip where its two ends match best, then blends the join, so it repeats with no visible seam;
- shrinks each file to its drawn size.

What changed on screen:
- **Dino Dash:** the purple and green pipes are now bamboo stalks with a sword-cut end. The cuttable bar is a roped bamboo pole. Behind them is a painted sky with rice terraces, clouds and grassy ground.
- **Platforms:**
  - The main game's platforms are bamboo poles (the old rice style) or carved temple stone (the old dojo style). They used to be tall images squashed into dashed lines.
  - Cracking platforms switch to a split-bamboo picture.
  - Moving platforms are a roped raft. Its ends keep their shape and only its plain middle stretches.
- **Ground:** each world has its own painted ground, on raised blocks too:
  - world 1: rice paddy;
  - world 2: forest soil with bamboo shoots;
  - world 3: a petal path;
  - world 4: temple stone;
  - world 5: terrace earth;
  - world 6: volcanic rock.
- **Gaps:** gaps hold painted water, or lava in world 6. World 4's dark shaft is unchanged.
- **Objects:**
  - ? blocks and used blocks;
  - a nori-ball war banner at the end of each stage;
  - a torii where the guardian blocks the dojo;
  - bamboo groves that fall apart when cut;
  - the felled bamboo bridge;
  - Giri's rice-ball step;
  - the secret dojo's painted wall.
- **Giri** now appears beside every line he says.

Every piece is optional: until an image loads, or if it is missing, the old drawing is used. The Dino Dash cut end is drawn a little wider than the stalk's hit box: the slanted rim overhangs, which only makes near misses more forgiving.

Evidence:
- `tests/sceneryArt.test.js` (3 tests: strips meet with no gap, they scroll with the world, and every key is in the load list);
- `docs/screenshots/art-world1-and-lava.jpg`;
- `docs/screenshots/art-worlds-2-6-and-raft.jpg`;
- `docs/screenshots/art-bamboo-dojo.jpg`;
- `docs/screenshots/art-dino-dash.jpg`.

The 27 files add 0.9 MB, fetched once and then cached offline.

## Results

Tests: **175/175 pass** (`npm test`). Lint: 0 errors. Smoke: all checks pass.

Autopilot (all 30 stages × 4 sizes; rhythm and clumsy run 8 times each):

| Metric | Before | After |
|---|---|---|
| idle / hold-right clears | 0 / 0 of 120 | 0 / 0 of 120 |
| careful bot: clears, clean | 120, 119 | 120, **120** |
| clumsy bot: clears | 960/960 | 960/960 |
| clumsy bot: falls per run | 1.44 | **1.26** |
| clumsy bot: hearts lost per run | 0.53 | 0.47 |
| blind rhythm bot: clears | 80.1% | **97.9%** (see below) |

**About the blind bot's rise.** This is not a quality win. The rhythm bot jumps on a beat without looking. It now clears more mainly because a spare life restarts the stage instead of ending it (the lives fix), and on stage 10 because Giri helps. Stages are more forgiving to repeated attempts, as intended for young children. I have not measured how many lives the blind bot spends per clear, so this table says nothing about whether blind play is too easy. The gate's real tests are the idle and hold-right bots, and those still clear nothing.

**Performance** (stage 21 runner, 300 frames, p95 frame ms, 3 runs each): before 1.9–2.3, after 2.0–2.3. The budget is 8; **unchanged within noise**. Battle p95 is 0.8.

## Known limitations
- **Giri has no art.** The repository has no Giri design, so none was invented. He appears as a named speech bubble, and `assets/sprites/giri.webp` is drawn if added.
- **Vertical space is tight.** Riku is 32% of screen height and the HUD covers the top ~18%. So the optional route's ? block cannot be reserved for the high posts; it is easy from the posts and a timed leap from the raft. Stacked routes need a smaller Riku or vertical scrolling.
- Giri, the secret room, the timber bridge and the in-level boss arrival exist **only in stage 10** until play-tested.
- Secrets are recorded but not yet shown on the map.
- An existing Endless feature, a variable-ratio "jackpot" grain cluster commented "keeps players running", conflicts with the no-manipulative-retention principle. **It has been flagged, not removed.**
- The autopilot bots stand in for children; they are no substitute for watching one play.
- Dino Dash in landscape still plays in a narrow portrait column, as before.

## Next priorities
1. Play-test stage 10 with a child. Then roll out Giri campaign-wide (one flag), and the timber and secret beats where they fit.
2. Decide on the Endless jackpot cluster (recommendation: replace it with fixed-interval grain lines).
3. Commission Giri art that matches the established design; the hook is ready.
4. Mark found secrets on the world map.
5. Resolve the vertical budget: either a camera that scrolls vertically on tall stages, or a smaller Riku.

## Bug sweep, 2026-12-21
Main at fb2f05a (after PR #114) was checked as follows:
- **Lint, unit tests (267/267) and smoke:** all passed.
- **Autopilot:** all 30 stages at 900×520 and 740×360.
  - `sighted` cleared 60/60.
  - `clumsy` cleared 480/480.
  - `idle` and `hold-right` cleared 0.
- **Random crawl:** random taps and keys on every screen and mode (home and its panels, Dino Dash in all four modes, map, shop, daily, review, onboarding, campaign runner and battles across worlds, Endless and its battles) at 1280×720, 390×844 and 844×390.
- **Full stage-1 run:** run, battle, win card, next stage.
- **Phone turns:** sideways and back, mid-game, in each mode.

Fixed:
- **Endless ignored the keyboard and taps.**
  - Cause: binding the on-screen jump button reused the AbortController that held the keyboard, canvas-tap and mouse listeners. Binding the button aborted them, so Space, P and tapping the track did nothing; only the jump button worked.
  - Fix: the button now has its own controller.
- **Leaving the game left Endless running.**
  - Cause: `exit()` never stopped an Endless run, an Endless battle or the daily practice battle. Their key handlers and timers kept going after the player went home.
  - Fix: `EndlessBattleEngine` now has `destroy()`, and `exit()` stops all three.
- **Share Progress Report failed silently when the browser refused the clipboard.** It now shows the report so it can be copied by hand.

Three smoke checks cover the Endless fixes. The crawl found no other errors.
