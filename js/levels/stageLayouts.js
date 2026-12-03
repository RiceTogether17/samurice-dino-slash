'use strict';
// ============================================================
// HANDCRAFTED STAGE LAYOUTS — js/levels/stageLayouts.js
//
// A stage listed here is built from this layout instead of the
// procedural generator. The difference is the order of design:
// the generator lays a section per word, so the words *are* the
// level. Here the level is designed first, as terrain a player has
// to read, and the words are placed into it afterwards — and placed
// where they teach the terrain: a word's sound-coins arc over a gap
// along the path of a good jump, so following the sounds is how
// you learn to cross.
//
// Units: x is world px from the level start (the player spawns near
// x≈100; keep the first 800px empty). Heights (`up`) are px above
// the ground line. A coin's `up` is the height of Riku's *middle*
// above where it is when he stands on the ground, so `up: 0` is
// collected by walking and a platform's own height collects a coin
// by standing on it.
//
// Physics budget (js/runnerEngine.js): a full jump rises ~220px and
// covers ~310px at full run. Riku's size scales with the screen, so
// gaps are judged by `w - feet` (feet ≈ 60% of his width, 55–125px):
// a gap is only fallen into when both feet are over it.
//
// Check a layout with `npm run autopilot -- --stages <id>`: a stage
// that a blind input policy clears is not asking for decisions.
// ============================================================

const STAGE_LAYOUTS = {
  // ── Stage 6 · World 2 opener · Bamboo Dojo Forest ─────────────
  // One new idea, gaps, taught in four beats:
  //   1. see it     — a narrow stream; the "hat" coins draw the jump
  //   2. repeat it  — two gaps around an island, one sound each. The
  //                   island is wide enough to land a *boosted* jump
  //                   (finishing a word speeds Riku up 1.5x) with time
  //                   to see the next gap.
  //   3. twist it   — a river too wide to jump; wait for the raft, and
  //                   ride it *still*: thorns hang over mid-river
  //   4. combine    — bamboo steps over a gorge, up then down
  // Nothing here costs a heart: a fall lifts Riku back to the near
  // bank with a tip. The cost of a mistake is the retry, not the run.
  6: {
    name: 'River Crossing',
    length: 6200,
    flag: 5700,
    checkpoint: 3260,
    pits: [
      { x: 1250, w: 200, hint: 'Splash! Hold jump to leap farther' },
      { x: 2050, w: 210, hint: 'Land on the island, then jump again' },
      { x: 2700, w: 230, hint: 'Land on the island, then jump again' },
      { x: 3510, w: 640, hint: 'Too far to jump — wait for the raft!' },
      { x: 4560, w: 640, hint: 'Hop along the bamboo steps' },
    ],
    platforms: [
      { x: 4590, w: 170, up: 60,  style: 'dojo' },
      { x: 4820, w: 170, up: 130, style: 'dojo' },
      { x: 5050, w: 180, up: 60,  style: 'dojo' },
    ],
    // A raft shuttles across a river: its left edge travels from
    // `from` to `to`. It starts at the near bank.
    rafts: [
      { from: 3520, to: 3940, w: 200, up: 10, speed: 0.018 },
    ],
    // Tips sit just above Riku's head on the raft: jumping here hurts.
    thorns: [
      { x: 3700, w: 180, up: 10, hint: 'Ouch! Stay still under the thorns' },
    ],
    // One slot per stage word, in order. Coins are spread along the
    // polyline, so a word with more or fewer sounds still fits.
    words: [
      [{ x: 820, up: 0 }, { x: 980, up: 0 }],                              // walk
      [{ x: 1240, up: 100 }, { x: 1350, up: 190 }, { x: 1460, up: 100 }],  // the jump's arc
      [{ x: 2155, up: 150 }, { x: 2480, up: 0 }, { x: 2815, up: 150 }],    // hop, island, hop
      [{ x: 3680, up: 30 }, { x: 3980, up: 30 }],                          // ride the raft
      [{ x: 4675, up: 60 }, { x: 4905, up: 130 }, { x: 5140, up: 60 }],    // up the steps, down
    ],
    minions: [
      { x: 1750, from: 1580, to: 1900 },
      // after the gorge, not on the raft's far bank: stepping off a
      // raft straight into a dino leaves no time to see it
      { x: 5420, from: 5300, to: 5600 },
    ],
    blocks: [
      { x: 3160, reward: 'powerup' },
    ],
  },
};

window.STAGE_LAYOUTS = STAGE_LAYOUTS;
