# ⚔️ Samurice Dino Slash

Riku the Samurice fights dinosaurs using phonics power!
Blend words correctly to unleash devastating sword moves.

A kid-friendly, arcade-style phonics action game — run, jump, collect phoneme coins, and battle dinosaur bosses by blending words.

## Play

Deployed on GitHub Pages:
**https://RiceTogether17.github.io/samurice-dino-slash/**

## Controls

**Desktop**
- Arrow keys — move / jump
- X, J or K — slash (cuts bamboo, defeats dinos)
- Enter — confirm
- Escape / P — pause
- Q (while paused) — quit to map

**Mobile**
- On-screen D-pad — move & jump; ⚔ SLASH beside JUMP
- Tap phoneme tiles in order to blend words

## Game Modes

**Campaign (main mode)** — a Mario-style world map: **6 Worlds × 5 stages = 30 stages**,
sequenced by the science-of-reading progression so children master every phonics process:

| World | Theme | Phonics Skill |
|-------|-------|---------------|
| 1 · Rice Paddy Valley | 🌾 | Phonemic Awareness & Letter Sounds (first/last/middle sounds, rhyming, letter→sound) |
| 2 · Bamboo Dojo Forest | 🎋 | CVC Blending & Segmenting (short a/e/i/o/u) |
| 3 · Cherry Blossom Temple | 🌸 | Digraphs (sh, ch, th, wh) & Consonant Blends |
| 4 · Ancient Rice Ruins | 🏯 | Long Vowels — Magic-e & Vowel Teams |
| 5 · Mountain Terraces | ⛰️ | Sight Words & Word Families |
| 6 · Volcanic Peak | 🌋 | Multisyllabic Words & Mastery |

Each stage opens with an illustrated card: see the skill and guardian, tap
three example words to hear them, then start the run. Collecting sounds
charges Rice Storm in the guardian fight (one charge for a third, two for
two-thirds). Collecting every sound also lands an opening hit. A loss to
the guardian offers a rematch with the same runner bonus and full health,
or an option to replay the trail. A rematch clears the stage normally but
doesn't count for the uninterrupted speed or no-hit medals.

**All six worlds: one task at a time.** Each practice stage stays on one
named skill and gives a worked audio example before the run. World 1
separates first, last and middle sounds from rhyming. World 2 pairs
blending and segmenting with the same short-vowel words. World 3 goes from starting blends to ending blends, then digraphs and
blends at both ends, before long vowels. World 4 practises vowel spellings, including split spellings
like a_e. World 5 separates whole-word recognition, rhyming and final
consonant blends. World 6 distinguishes syllables, compound words and
phoneme blending in longer words.

Every world guardian reviews familiar words and skills in four announced
parts. A part usually needs three correct rounds; the four-team vowel
review needs four so all four spellings appear. A Rice Storm can help
but cannot skip a part. Relaxed rhyme rounds hold the choices still and
can read them aloud. Daily Review stays a short, mixed session using the
skill associated with each due word.

The campaign follows the foundational code order in
[PhonicsQuest](docs/PHONICSQUEST-CROSSWALK.md) without claiming equivalent
coverage or mastery. World 1 uses listening choices; an optional
letter-sound warm-up bridges into World 2. The World 1 scroll is a
read-aloud, and later scrolls are matched to the code taught so far.

Each stage = an auto-runner (collect phoneme coins = **segmenting**) + a **boss
fight where the phonics *is* the fighting**. Sounds arrive on the field as runes
and you act on them directly — each skill has its own mechanic, not a shared
grid of buttons:

| Mechanic | What you do | Trains |
|---|---|---|
| ⚔️ **Blade Rush** | Slash the sounds in blend order before they reach you | Oral blending |
| 🪓 **Sound Cleave** | Cut a solid word apart at its sound boundaries | Segmenting, sound counting |
| 🎯 **Sound Strike** | Strike the sound in a named position out of a turning ring | First / last / middle sounds |
| 🛡️ **Echo Duel** | Deflect the words that rhyme — **let the others fly past** | Rhyme |
| ⚡ **Flash Guard** | The word flashes, then hides; strike the shield that carried it | Sight words |

**Handcrafted runner stages.** All 30 campaign stages are designed as
places first, with the words placed into them afterwards. A word's
sound-coins trace the move the terrain asks for: an arc over a gap, a climb
up a lift, a ride across a river. (The old generator laid one section per
word, so the words *were* the level, and a blind "hold right and jump on a
beat" bot cleared 29 of 30.) Each world brings one new idea and keeps the
old ones:

| World | New idea |
|---|---|
| 1 Rice Paddy | jumping *up*: terraces, stairs, stomping, springs (no gaps yet) |
| 2 Bamboo | gaps, islands, rafts, bamboo bridges that crack underfoot, and **Bamboo Slash**: groves too tall to jump, cut with Riku's sword |
| 3 Blossom | lifts and springs to walls too tall to jump; birds to walk under |
| 4 Ruins | spiny dinos to jump over, not on |
| 5 Mountain | ice: stop early, because you slide |
| 6 Volcano | all of it, over lava |

Riku is a samurai, so the sword is a platforming tool, not decoration:
SLASH (the ⚔ button, or X/J/K) cuts bamboo groves and defeats walking and
shell dinos. Spiny dinos only clang: spines mean jump over. After World 2,
one grove per world keeps the sword in use.

Falling into a gap costs a retry, never a heart: Riku is lifted back to the
near bank, crumbled bridges come back, and a tip says what to try. The whole
layout and Riku's physics scale with screen height, so a stage plays the same
on a phone and a laptop. Layouts live in
[`js/levels/stageLayouts.js`](js/levels/stageLayouts.js).

`npm run autopilot` plays every stage with simulated players: blind
(holding right, or jumping on a beat), careful (looks ahead), and clumsy (a
stand-in for a child: jumps early or late, taps instead of holding, sometimes
jumps for no reason, and gets steadier after each fall). The bar is that a
careful player clears every stage cleanly, a clumsy one clears nearly always,
and blind play costs many falls. Narrow it with `--stages 6,7` and
`--sizes 390x844,1280x720`. CI runs it with `--gate` at four screen sizes
and fails the build if a stage stops meeting that bar (the beat-jumper is
reported, not gated: an introductory stage may stay easy). The bots read
the engine's state directly, so they test whether a stage *can* be played,
not whether a child can read it — that still needs a real child.

Echo Duel is the one to try first: letting a non-rhyme through is how you
answer it, so *not acting* is a real move.

**Teaching design (teach → then test):**

- 🎓 **A coach, not an answer key** — get something wrong and the first reply is
  a cue and something to listen for, with the answer withheld. Only on a second
  miss does the game name the slip, give the rule and show the answer. Get it
  right and it tells you *why* it worked, not just "correct".
- 😌 **Relaxed Mode** removes most time pressure and, once you reach a runner checkpoint,
  lets you retry from it even after the last life. Timed mode keeps the original life limit.
- 👁️ **Sight words stay whole** — in the runner, irregular sight words (the, was, said…)
  are collected as one whole-word coin instead of being sounded out letter-by-letter.
- 😊 **Relaxed Mode on by default** for new readers (no timer pressure); the timer can be
  switched on from a stage card or the stage-select screen for an extra challenge.

**Daily Review** — the words come back. Every word a child answers is filed on
a six-box [Leitner ladder](docs/ARCHITECTURE.md#the-review-ladder--jslearnreviewjs);
the box decides how many days pass before it is asked again (0, 1, 2, 4, 8, 16).
Right answers move a word up and quieten it; misses drop it back and it returns
the same day. Review is fought as a boss fight using each word's own mechanic,
not a worksheet.

The session is deliberately finite. The day's queue is capped, so two weeks
away does not present sixty words, and when the practice is done the game says
so and offers "that's enough for today" as a real button. There is no
countdown, no random-prize spin and nothing to buy to protect a streak — a
missed day is forgiven for free. The reason to come back is that the words you
nearly knew are due. See [Retention](docs/ARCHITECTURE.md#retention) for what
was removed and why it must not come back.

Plus shop, achievements, daily challenge, and an endless mode.

**Record book** — Dino Dash keeps the runs that happened on this device, with
an optional player name for a shared tablet. No invented rivals: an empty
book says so.

**For grown-ups** — the Progress screen leads with the review ladder: how many
words are learning, coming back at longer gaps, or known; what is due today;
and the words that keep slipping, *by name*, so there is something to read
together tonight. The sound map only claims a sound is solid when there is a
record of the child getting it right.

**Dino Dash** — Tap or press Space to flap through bamboo, and flap near a bar to cut it. Practice has slower obstacles and wider gaps without saving scores. Classic and Daily keep separate records. Use the on-screen pause button or P; switching tabs or resizing pauses the run without discarding it.

## Development

Static site — no build step required. Open `index.html` directly or deploy to
any static host (GitHub Pages, Netlify, Vercel, etc.).

Tooling is dev-only; the shipped game has no dependencies.

```bash
npm install
npm test              # unit tests (node --test)
npm run smoke         # end-to-end playthrough in headless Chromium
npm run lint          # eslint
npm run profile       # measure frame cost in headless Chromium
npm run perf:check    # the performance budget CI enforces
npm run screenshot    # capture gameplay stills for visual review
npm run autopilot     # can a player who isn't looking clear each runner stage?
```

After changing art or audio:

```bash
npm run optimize-assets -- --write   # re-encode art to WebP
npm run audio:manifest               # rebuild the shipped-audio manifest
```

See [docs/ARCHITECTURE.md](docs/ARCHITECTURE.md) for how the pieces fit
together, why rendering goes through a texture cache, and which performance
numbers matter.

Made with ❤️ — Educational phonics + cute action = perfect for kids.
