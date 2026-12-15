'use strict';
// ============================================================
// HANDCRAFTED STAGE LAYOUTS — js/levels/stageLayouts.js
//
// Every campaign runner stage is built from a layout here instead of
// the procedural generator. The difference is the order of design:
// the generator lays a section per word, so the words *are* the
// level. Here the level is designed first, as terrain a player has
// to read, and the words are placed into it afterwards — where they
// teach the terrain: a word's sound-coins arc over a gap along the
// path of a good jump, climb a lift, ride a raft.
//
// Each world brings one new idea, met in five beats (Discover,
// Practice, Explore, Challenge, Guardian), and keeps the old ones:
//   1 Rice Paddy   jump *up*: terraces and stairs; stomp; springs
//   2 Bamboo       gaps, islands, rafts, bamboo that cracks underfoot;
//                  groves too tall to jump, cut with Riku's sword
//                  (one grove in each later world keeps the sword in use)
//   3 Blossom      lifts and springs to high walls; birds to walk under
//   4 Ruins        spiny dinos (jump over, not on); crumbling stone
//   5 Mountain     ice: stop early, you slide
//   6 Volcano      all of it, over lava
// Falling never costs a heart: Riku is lifted back with a tip.
//
// Units: px on a 520px-tall screen; the engine scales the whole layout
// (and Riku's physics) to the real screen, so a stage plays the same
// everywhere. x is from the level start (Riku spawns near x≈100; the
// first 800px stay empty). `up` is height above the ground line. A
// coin's `up` is how high the middle of Riku's body is when he collects
// it, measured from where it is when he stands on the ground: `up: 0`
// is collected walking, a ledge's own height standing on that ledge.
//
// Physics budget at 520px: a full jump rises 222px and covers ~310px
// at run speed, ~470px boosted by explicit power-ups.
// Riku is 133px wide; his feet span the middle 79px, and a gap is only
// fallen into when both feet are over it. Springs launch to ~370px.
//
// Check a stage with `npm run autopilot -- --stages <id>`: it plays
// it blind, carefully, and clumsily, at the sizes you give it.
// ============================================================

// ── Beats ────────────────────────────────────────────────────
// A course is a cursor moving right. Each beat lays its terrain from the
// cursor and moves it on. Pass `true` as a beat's last argument to place
// the next stage word along the path that beat asks for.
function course() {
  let x = 800;
  const L = {
    pits: [], terrain: [], platforms: [], rafts: [], lifts: [], springs: [],
    thorns: [], words: [], minions: [], shells: [], spinies: [], flyers: [], blocks: [],
    chambers: [],
  };
  const word = (on, pts) => { if (on) L.words.push(pts.map(p => ({ x: Math.round(p.x), up: Math.round(p.up) }))); };
  const c = {
    // Open ground.
    walk(len = 500, w = false) {
      word(w, [{ x: x + 80, up: 0 }, { x: x + len - 80, up: 0 }]);
      x += len; return c;
    },
    // Breathing room; optionally the checkpoint and a ? block.
    rest(len = 400, { checkpoint = false, block = null } = {}) {
      if (checkpoint) L.checkpoint = x + len / 2;
      if (block) L.blocks.push({ x: x + len / 2 - 22, reward: block });
      x += len; return c;
    },
    // A raised paddy terrace: jump up, walk across, drop off.
    terrace(up, wid = 320, w = false, opts = {}) {
      const tx = x + 220;
      L.terrain.push({ x: tx, w: wid, up, icy: !!opts.icy });
      word(w, [{ x: tx - 90, up: up * 0.7 }, { x: tx + wid / 2, up }, { x: tx + wid + 90, up: up * 0.7 }]);
      x = tx + wid + 240; return c;
    },
    // A wide terrace with something walking on top of it.
    // Its walk keeps 440px clear of the terrace's near edge, where Riku lands.
    terraceFoe(up, wid = 860, w = false, kind = 'minion') {
      const tx = x + 220;
      L.terrain.push({ x: tx, w: wid, up });
      const foe = { x: tx + wid - 260, on: up, from: tx + 440, to: tx + wid - 40 };
      if (kind === 'spiny') L.spinies.push(foe); else L.minions.push(foe);
      word(w, [{ x: tx + 100, up }, { x: tx + wid - 200, up: up + 150 }, { x: tx + wid + 90, up: up * 0.7 }]);
      x = tx + wid + 240; return c;
    },
    // Adjacent steps, up and/or down. Each rise must be ≤ 140.
    stairs(ups, stepW = 220, w = false, opts = {}) {
      const tx = x + 220;
      ups.forEach((up, i) => L.terrain.push({ x: tx + i * stepW, w: stepW, up, icy: !!opts.icy }));
      word(w, ups.map((up, i) => ({ x: tx + i * stepW + stepW / 2, up })));
      x = tx + ups.length * stepW + 240; return c;
    },
    // A gap to jump; the word draws the jump's arc.
    ditch(wid = 220, w = false, hint) {
      const px = x + 220;
      L.pits.push({ x: px, w: wid, ...(hint ? { hint } : {}) });
      const cx = px + wid / 2, spread = Math.max(110, wid / 2);
      word(w, [{ x: cx - spread, up: 100 }, { x: cx, up: 190 }, { x: cx + spread, up: 100 }]);
      x = px + wid + 320; return c;
    },
    // Gap, an island wide enough to stop on, and a second gap.
    island(w1 = 220, iw = 460, w2 = 240, w = false) {
      const p1 = x + 220, p2 = p1 + w1 + iw;
      L.pits.push({ x: p1, w: w1, hint: 'Land on the island, then jump again' });
      L.pits.push({ x: p2, w: w2, hint: 'Land on the island, then jump again' });
      word(w, [{ x: p1 + w1 / 2, up: 150 }, { x: p1 + w1 + iw / 2, up: 0 }, { x: p2 + w2 / 2, up: 150 }]);
      x = p2 + w2 + 320; return c;
    },
    // Too wide to jump: wait for the raft, ride it still.
    river(wid = 640, w = false, { thorns = false, icyBank = false } = {}) {
      const px = x + 220;
      // Ice leads onto a dry boarding strip: a visible place to stop,
      // even if the raft is halfway across when the player arrives.
      if (icyBank) L.terrain.push({ x: x + 20, w: px - x - 130, up: 0, icy: true });
      L.pits.push({ x: px, w: wid, hint: icyBank
        ? 'Let go on the dry bank, then wait for the raft'
        : 'Too far to jump — wait for the raft!' });
      L.rafts.push({ from: px + 10, to: px + wid - 210, w: 200, up: 10, speed: 0.018 });
      if (thorns) L.thorns.push({ x: px + 250, w: 180, up: 10, hint: 'Ouch! Stay still under the thorns' });
      word(w, [{ x: px + 170, up: 30 }, { x: px + wid - 170, up: 30 }]);
      x = px + wid + 320; return c;
    },
    // Finale: read the crossing from a solid lookout. Take the ferry
    // below, or link two fragile jumps to a stable ledge on the far bank.
    caldera(w = false) {
      const px = x + 220, pw = 700;
      L.pits.push({ x: px, w: pw, hint: 'Ride the ferry or keep hopping on cracked rock' });
      L.rafts.push({ from: px + 10, to: px + pw - 210, w: 200, up: 0, speed: 0.018 });
      const rocks = [[-150, 170, 94], [100, 174, 136], [348, 164, 162], [608, 206, 110]]
        .map(([dx, width, up], i) => ({ x: px + dx, w: width, up,
          style: 'basalt', fragile: i === 1 || i === 2, trailStep: i }));
      L.platforms.push(...rocks);
      const end = rocks.at(-1);
      L.soundFork = { trail: true, x0: x - 150, x1: x - 100, from: rocks[0].x,
        to: end.x + end.w, x: end.x + 76, up: rocks[0].up, revealUp: end.up, lowReward: true };
      // Both routes pass this word's sounds before choosing where to jump.
      word(w, [{ x: x - 160, up: 0 }, { x: x + 9, up: 0 }]);
      x = px + pw + 320; return c;
    },
    // Steps hanging over a gorge; the last overlaps the far bank.
    gorge(ups = [60, 130, 60], w = false) {
      const px = x + 220, n = ups.length;
      const pw = 30 + (n - 1) * 230 + 170;
      L.pits.push({ x: px, w: pw, hint: 'Hop along the steps' });
      ups.forEach((up, i) => L.platforms.push({ x: px + 30 + i * 230, w: i === n - 1 ? 200 : 170, up, style: 'dojo' }));
      word(w, ups.map((up, i) => ({ x: px + 30 + i * 230 + 85, up })));
      x = px + pw + 320; return c;
    },
    // A bridge that cracks once stood on: keep moving.
    crack(n = 3, w = false, hint = 'It cracks! Keep moving across') {
      const px = x + 220, pw = n * 190 - 40;
      L.pits.push({ x: px, w: pw, hint });
      for (let i = 0; i < n; i++) L.platforms.push({ x: px - 20 + i * 190, w: 190, up: 0, fragile: true, style: 'dojo' });
      word(w, [{ x: px + 20, up: 0 }, { x: px + pw - 20, up: 0 }]);
      x = px + pw + 320; return c;
    },
    // Safe pier between two cracking spans. The rise asks for a hop;
    // once on the pier the player can watch the far bank before jumping.
    splitBridge(w = false) {
      const px = x + 220, pw = 630;
      L.pits.push({ x: px, w: pw, hint: 'Hop onto the solid bamboo pier' });
      L.platforms.push(
        { x: px - 20, w: 216, up: 0, fragile: true, style: 'dojo' },
        { x: px + 216, w: 217, up: 60, style: 'bamboo' },
        { x: px + 455, w: 207, up: 0, fragile: true, style: 'dojo' },
      );
      word(w, [{ x: px + 65, up: 0 }, { x: px + 320, up: 60 }, { x: px + 596, up: 0 }]);
      x = px + pw + 320; return c;
    },
    // Ruins mastery fork: two fragile stones between stable ledges.
    // Missing a stone drops Riku onto the main path, not into a pit. Read
    // the spiny patrol below, or keep moving before the old stones fall.
    crumblingGallery(clue, w = false) {
      const from = x + 175;
      const stones = [[0, 187, 96], [250, 184, 128], [492, 182, 145], [742, 212, 112]]
        .map(([offset, width, up], i) => ({ x: from + offset, w: width, up,
          fragile: i === 1 || i === 2, trailStep: i, style: 'dojo' }));
      const end = stones.at(-1);
      L.platforms.push(...stones);
      L.spinies.push({ x: x + 790, from: x + 680, to: x + 915 });
      L.soundFork = {
        trail: true, x0: x - 114, x1: x + 10, from, to: end.x + end.w,
        up: stones[0].up, revealUp: end.up, x: end.x + 65, ...clue,
      };
      // Finish this word on the shared approach; the next word is on
      // the island crossing after the paths meet again.
      word(w, [{ x: x - 58, up: 0 }, { x: x + 28, up: 0 }, { x: x + 122, up: 0 }]);
      x += 1320; return c;
    },
    // A wall too tall to jump, with a spring right at its foot: whoever
    // walks up to the wall is standing on the spring.
    springWall(wallUp = 280, wallW = 360, w = false) {
      const sx = x + 300, wx = sx + 84;
      L.springs.push({ x: sx, w: 84 });
      L.terrain.push({ x: wx, w: wallW, up: wallUp });
      word(w, [{ x: sx + 42, up: 90 }, { x: sx + 60, up: wallUp + 40 }, { x: wx + wallW / 2, up: wallUp }]);
      x = wx + wallW + 260; return c;
    },
    // A wall too tall to jump, with a lift beside it.
    liftWall(wallUp = 300, wallW = 360, w = false) {
      const lx = x + 260, wx = lx + 164;
      L.lifts.push({ x: lx, w: 160, from: 0, to: wallUp + 20, speed: 0.016 });
      L.terrain.push({ x: wx, w: wallW, up: wallUp });
      word(w, [{ x: lx + 80, up: 60 }, { x: lx + 80, up: wallUp * 0.6 }, { x: wx + wallW / 2, up: wallUp }]);
      x = wx + wallW + 260; return c;
    },
    // A bamboo grove too tall to jump: the only way on is Riku's sword.
    // The word's middle sound hangs inside the grove, so it is collected
    // through the gap the cut opens.
    grove(len = 600, w = false) {
      const gx = x + len / 2 - 45;
      L.terrain.push({ x: gx, w: 90, up: 320, bamboo: true });
      word(w, [{ x: gx - 150, up: 0 }, { x: gx + 45, up: 30 }, { x: gx + 240, up: 0 }]);
      x += len; return c;
    },
    // A dino on open ground; the word arcs over it like a stomp.
    stomp(len = 760, w = false) {
      L.minions.push({ x: x + len / 2 - 70, from: x + 250, to: x + len - 250 });
      const cx = x + len / 2;
      word(w, [{ x: cx - 120, up: 120 }, { x: cx, up: 180 }, { x: cx + 120, up: 120 }]);
      x += len; return c;
    },
    // A low patrol and an OPTIONAL upper trail through the same stretch. No
    // gate, compulsory answer, score advantage or currency on the bypass.
    bypass(clue, w = false) {
      const from = x + 260, to = x + 1010, up = clue.up ?? 151;
      L.platforms.push({ x: from, w: to - from, up, style: 'rice' });
      L.minions.push({ x: x + 730, from: x + 575, to: x + 930 });
      L.soundFork = { ...clue, from, to, up, x: from + 125, x0: x - 332, x1: x + 70 };
      word(w, [{ x: x + 170, up: 0 }, { x: x + 340, up: 0 }, { x: x + 460, up: 0 }]);
      x = to + 245;
      return c;
    },
    // A shell dino: stomp it, then kick the shell.
    shell(len = 760, w = false) {
      L.shells.push({ x: x + len / 2 - 50, from: x + 250, to: x + len - 250 });
      const cx = x + len / 2;
      word(w, [{ x: cx - 120, up: 110 }, { x: cx, up: 170 }, { x: cx + 120, up: 110 }]);
      x += len; return c;
    },
    // Mountain mastery fork. Coast across the long ice shelf and jump
    // from its far end; the last ledge is dry so the player can stop.
    // A missed jump drops to the main route rather than into water.
    iceRidge(clue, w = false) {
      const from = x + 190, shelf = from + 240, landing = shelf + 610;
      L.platforms.push(
        { x: from, w: 178, up: 94, style: 'dojo', trailStep: 0 },
        { x: shelf, w: 452, up: 135, style: 'dojo', icy: true, trailStep: 1 },
        { x: landing, w: 236, up: 111, style: 'dojo', trailStep: 2 },
      );
      L.shells.push({ x: x + 974, from: x + 880, to: x + 1065 });
      L.soundFork = {
        trail: true, x0: x - 105, x1: x + 30, from, to: landing + 236,
        x: landing + 65, up: 94, revealUp: 111, lowReward: true, ...clue,
      };
      word(w, [{ x: x - 58, up: 0 }, { x: x + 33, up: 0 }, { x: x + 120, up: 0 }]);
      x += 1590; return c;
    },
    // A spiny dino: jump over it, never on it.
    spiny(len = 640, w = false) {
      const cx = x + len / 2;
      L.spinies.push({ x: cx - 34, from: cx - 100, to: cx + 100 });
      word(w, [{ x: cx - 130, up: 110 }, { x: cx, up: 200 }, { x: cx + 130, up: 110 }]);
      x += len; return c;
    },
    // A bird gliding just above Riku's head: walk under, don't jump.
    flyer(len = 900, w = false) {
      L.flyers.push({ x: x + len / 2 - 56, up: 240, from: x + 150, to: x + len - 150 });
      word(w, [{ x: x + 150, up: 0 }, { x: x + len - 150, up: 0 }]);
      x += len; return c;
    },
    // Low path: pass beneath the bird and take a lift. High path: spring
    // onto the roof, then hop the hanging steps to reach the same balcony
    // without waiting for the lift. Both paths get the same sound trails.
    blossomRoof(clue, w = false) {
      const step = x + 165, roof = x + 550, roofEnd = x + 1515, up = 265;
      const lift = x + 2264, balcony = lift + 164, balconyUp = 278;
      L.platforms.push(
        { x: step, w: 226, up: 92, style: 'dojo', trailStep: 0 },
        { x: roof, w: roofEnd - roof, up, style: 'dojo', trailStep: 1 },
        { x: x + 1640, w: 204, up: 252, style: 'dojo', trailStep: 2 },
        { x: x + 1960, w: 280, up: 244, style: 'dojo', trailStep: 3 },
      );
      L.springs.push({ x: x + 285, w: 98, on: 92 });
      L.flyers.push({ x: x + 950, from: x + 720, to: x + 1360, up: 242 });
      L.lifts.push({ x: lift, w: 160, from: 0, to: balconyUp + 20, speed: 0.016 });
      L.terrain.push({ x: balcony, w: 470, up: balconyUp });
      L.soundFork = {
        trail: true, x0: x - 90, x1: x + 24, from: step, to: roofEnd,
        x: roof + 325, up: 92, revealUp: up, lowReward: true, ...clue,
      };
      word(w, [{ x: x - 30, up: 0 }, { x: x + 90, up: 0 }]);
      word(w, [{ x: balcony + 28, up: balconyUp }, { x: balcony + 190, up: balconyUp }]);
      word(w, [{ x: balcony + 256, up: balconyUp }, { x: balcony + 432, up: balconyUp }]);
      x = balcony + 470 + 260; return c;
    },
    // An icy patch of ground.
    ice(len = 600, w = false) {
      L.terrain.push({ x, w: len, up: 0, icy: true });
      word(w, [{ x: x + 80, up: 0 }, { x: x + len - 80, up: 0 }]);
      x += len; return c;
    },
    // SET PIECE. A giant bamboo at the edge of a gap too wide to jump.
    // Cut it and it topples across as a bridge: the sword changes the
    // level, not just clears it.
    timber(gapW = 380, w = false) {
      const bx = x + 260, px = bx + 70, tall = 440;
      L.terrain.push({ x: bx, w: 60, up: tall, bamboo: true, fells: true });
      L.pits.push({ x: px, w: gapW, hint: 'Too far to jump! Cut the giant bamboo' });
      L.platforms.push({ x: bx + 30, w: tall, up: 0, felled: true, style: 'bamboo' });
      word(w, [{ x: px + 60, up: 0 }, { x: px + gapW / 2, up: 40 }, { x: px + gapW - 60, up: 0 }]);
      x = px + gapW + 320; return c;
    },
    // Steps up to a walkway over a SECRET ROOM. Its left wall is the high
    // step, its right a bamboo thicket under the walkway's end; the walkway
    // is solid from above. The way in is to drop down past the thicket,
    // turn round and cut it. Lanterns inside are visible from the walkway.
    canopy(w = false) {
      const tx = x + 220, c0 = tx + 400, c1 = c0 + 720, walk = 240;
      L.terrain.push({ x: tx, w: 200, up: 120 });
      L.terrain.push({ x: tx + 200, w: 200, up: walk });
      L.platforms.push({ x: tx + 380, w: c1 + 260 - (tx + 380), up: walk, style: 'dojo' });
      L.terrain.push({ x: c1, w: 110, up: walk - 20, bamboo: true });
      L.blocks.push({ x: c0 + 220, up: 214, reward: 'powerup' }, { x: c0 + 460, up: 214, reward: 'coin' });
      L.chambers.push({ x0: c0, x1: c1, up: walk - 20 });
      L.secret = { x0: c0 + 40, x1: c1 - 40 };
      word(w, [{ x: tx + 100, up: 120 }, { x: tx + 300, up: walk }, { x: c0 + 360, up: walk }, { x: c1 + 380, up: 0 }]);
      x = c1 + 520; return c;
    },
    // A river with two ways over: the raft (wait, ride) or, for the bold,
    // three narrow cracking posts above it (a rider can hop up onto them
    // from the raft, too). A ? block hangs between
    // the first two posts: an easy hop from the posts, a well-timed leap
    // from the moving raft. (It cannot be posts-only: anything higher
    // would sit behind the HUD, which covers the top ~18% of the screen.)
    craneRiver(wid = 680, w = false) {
      const px = x + 220;
      L.pits.push({ x: px, w: wid, hint: 'Wait for the raft, or hop the high posts!' });
      L.rafts.push({ from: px + 10, to: px + wid - 210, w: 200, up: 10, speed: 0.018 });
      [110, 140, 120].forEach((up, i) =>
        L.platforms.push({ x: px + 20 + i * 200, w: 90, up, fragile: true, style: 'dojo' }));
      L.blocks.push({ x: px + 133, up: 334, reward: 'powerup' });
      word(w, [{ x: px + 170, up: 30 }, { x: px + wid - 170, up: 30 }]);
      x = px + wid + 320; return c;
    },
    done() {
      L.flag = x + 300;
      L.length = x + 800;
      return L;
    },
  };
  return c;
}

const STAGE_LAYOUTS = {
  // ── World 1 · Rice Paddy Valley · jump up ───────────────────
  // No gaps yet. The verbs are walk, jump up onto, drop down, stomp.
  1: {
    // Safe first hop, then a choice of routes on the same stretch of land.
    // Fork geometry uses the same authored units as the rest of the stage.
    length: 4280, flag: 3780, checkpoint: 1980, pits: [],
    soundFork: {
      x0: 195, x1: 770, from: 920, x: 1180, to: 1655, up: 111,
      modelWord: 'sun', modelSound: 's', cueWord: 'dog', upper: 'd', lower: 'm',
    },
    terrain: [
      { x: 260, w: 295, up: 53 },  // safe, wide first hop
      { x: 2090, w: 185, up: 76 }, { x: 2275, w: 150, up: 137 },
      { x: 2425, w: 150, up: 82 }, // two tighter steps and a drop
      { x: 3230, w: 180, up: 108 }, // taller final hop after the dino
    ],
    platforms: [{ x: 920, w: 735, up: 111, style: 'rice' }],
    minions: [{ x: 2790, from: 2670, to: 3080 }],
    // Keep all five campaign words and their coin IDs; the reward branch
    // contains no exclusive coin, so either route can reach the same bonus.
    words: [
      [{ x: 224, up: 0 }, { x: 315, up: 72 }, { x: 433, up: 53 }],
      [{ x: 1700, up: 0 }, { x: 1790, up: 0 }, { x: 1880, up: 0 }],
      [{ x: 1940, up: 0 }, { x: 2020, up: 0 }, { x: 2155, up: 76 }],
      [{ x: 2235, up: 76 }, { x: 2340, up: 137 }, { x: 2510, up: 82 }],
      [{ x: 2605, up: 0 }, { x: 3105, up: 0 }, { x: 3330, up: 108 }],
    ],
  },
  // 1-2: tap for a low hop, then repeat on narrow steps. The upper
  // last-sound trail skips the patrol but leaves the last staircase intact.
  2: course()
    .walk(360, true)
    .terrace(50, 320, true)
    .stairs([50, 105, 55], 180, true)
    .rest(300, { checkpoint: true })
    .bypass({ modelWord: 'bus', modelSound: 's', cueWord: 'cat', upper: 't', lower: 's',
      prompt: 'Last sound', decor: 'echo-imp', up: 153 }, true)
    .stairs([65, 125, 175, 95], 165, true)
    .walk(345, true)
    .done(),
  // 1-3: the spring is safe to meet, then use it to climb. The higher
  // rhyme route rewards a deliberate jump instead of stopping the run.
  3: course()
    .walk(360, true)
    .springWall(235, 405, true)
    .rest(300, { checkpoint: true })
    .bypass({ modelWord: 'man', modelPair: 'pan', cueWord: 'cat', upper: 'hat', lower: 'dog',
      prompt: 'Rhymes with', decor: 'rhyme-sprite', up: 151 }, true)
    .springWall(285, 315, true)
    .stairs([50, 125, 65], 185, true)
    .walk(360, true)
    .done(),
  // 1-4: practise timing a stomp on flat ground, then meet a shell and
  // finish by alternating landings and a patrol on a raised terrace.
  4: course()
    .walk(360, true)
    .stomp(760, true)
    .shell(760, true)
    .rest(330, { checkpoint: true })
    .bypass({ modelWord: 'kit', modelSound: 'i', cueWord: 'van', upper: 'a', lower: 'i',
      prompt: 'Middle sound', decor: 'sound-sprout', up: 158 }, true)
    .terraceFoe(110, 830, true)
    .stairs([50, 125, 175, 115, 45], 165, true)
    .walk(345, true)
    .done(),
  // 1-5: the guardian course combines the moves. After the checkpoint,
  // the upper platform can be used to skip the shell without earning points.
  5: (() => {
    const L = course()
      .walk(400, true)
      .terrace(70, 320, true)
      .stomp(760, true)
      .springWall(275, 340, true)
      .rest(340, { checkpoint: true, block: 'powerup' })
      .shell(790, true)
      .terraceFoe(105, 840, true)
      .stomp(730, true)
      .stairs([60, 135, 185, 120, 60], 170, true)
      .done();
    L.platforms.push({ x: L.shells[0].x - 250, w: 660, up: 156, style: 'rice' });
    return L;
  })(),

  // ── World 2 · Bamboo Dojo Forest · gaps ─────────────────────
  // ── Stage 6 · World 2 opener · Bamboo Dojo Forest ─────────────
  // One new idea, gaps, taught in four beats:
  //   1. see it     — a narrow stream; the "hat" coins draw the jump
  //   2. repeat it  — two gaps around an island, one sound each. The
  //                   island gives room to land, stop and read the next gap.
  //                   Finishing a word does not change jump distance.
  //   3. twist it   — a river too wide to jump; ride the raft *still*
  //                   under the thorns, or take the optional high trail
  //   4. combine    — bamboo steps over a gorge, up then down; then one
  //                   dino on open ground, stomped as in World 1
  // Nothing here costs a heart: a fall lifts Riku back to the near
  // bank with a tip. The cost of a mistake is the retry, not the run.
  6: {
    name: 'River Crossing',
    length: 6700,
    flag: 6200,
    checkpoint: 3260,
    pits: [
      { x: 1250, w: 180, hint: 'Splash! Hold jump to leap farther' },
      { x: 2050, w: 190, hint: 'Land on the island, then jump again' },
      { x: 2700, w: 205, hint: 'Land on the island, then jump again' },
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
      [{ x: 1230, up: 100 }, { x: 1340, up: 180 }, { x: 1450, up: 100 }],  // the jump's arc
      [{ x: 2145, up: 150 }, { x: 2480, up: 0 }, { x: 2800, up: 150 }],    // hop, island, hop
      [{ x: 3680, up: 30 }, { x: 3980, up: 30 }],                          // ride the raft
      [{ x: 4675, up: 60 }, { x: 4905, up: 130 }, { x: 5140, up: 60 }],    // up the steps, down
    ],
    // One dino, on open ground after the gorge: its walk stays 300px
    // clear of the last landing, so there is time to see it and stomp.
    minions: [
      { x: 5650, from: 5500, to: 5900 },
    ],
    blocks: [
      { x: 3160, reward: 'powerup' },
    ],
  },
  7: course()                        // bamboo that cracks underfoot
    .walk(500, true)
    .ditch(200, true)
    .crack(3, true, 'The bamboo cracks — keep moving!')
    .rest(400, { checkpoint: true })
    .island(200, 500, 220, true)
    .stomp(760, true)
    .splitBridge(true)
    .done(),
  8: course()
    .grove(600, true)                // Bamboo Slash, first met
    .river(640, true)
    .rest(400, { checkpoint: true, block: 'powerup' })
    .gorge([60, 130, 60], true)
    .shell(760, true)
    .crack(4, true, 'The bamboo cracks — keep moving!')
    .timber(380, true)
    .done(),
  9: course()
    .island(200, 500, 220, true)
    .crack(3, true, 'The bamboo cracks — keep moving!')
    .river(680, true, { thorns: true })
    .rest(400, { checkpoint: true })
    .gorge([70, 140, 70], true)
    .grove(600, true)
    .ditch(260, true)
    .stairs([70, 140], 220, true)
    .done(),
  // THE BAMBOO DOJO — World 2's guardian and the showcase stage.
  // Main route: walk, fell the giant bamboo, climb to the walkway, ride
  // the raft, cut the grove, kick the shell, hop the gorge, reach the dojo
  // gate, where the boss lands in the level and the fight follows.
  // Optional: the high posts over the river (a ? block, no waiting).
  // Secret: the room under the walkway, through the thicket.
  // Giri chips in after repeated mistakes.
  10: Object.assign(course()
    .walk(500, true)
    .timber(380, true)                // set piece: the bamboo becomes the bridge
    .rest(300)
    .canopy(true)                     // walkway; the secret room below it
    .rest(400, { checkpoint: true, block: 'powerup' })
    .craneRiver(680, true)            // raft, or the high cracking posts
    .grove(600, true)
    .shell(760, true)
    .gorge([70, 140, 70], true)
    .terrace(110, 320, true)
    .done(), { bossGate: true, giri: true }),

  // ── World 3 · Cherry Blossom Temple · up and down ───────────
  // Temple walls too tall to jump: ride a lift or take a spring.
  // Birds glide just over Riku's head: the move is to *not* jump.
  11: course()
    .walk(500, true)
    .liftWall(300, 360, true)
    .rest(400, { checkpoint: true })
    .flyer(900, true)
    .ditch(195, true)
    .springWall(280, 360, true)
    .done(),
  12: course()
    .flyer(900, true)
    .liftWall(320, 360, true)
    .stomp(760, true)
    .rest(400, { checkpoint: true, block: 'powerup' })
    .springWall(300, 360, true)
    .ditch(215, true)
    .liftWall(340, 320, true)
    .done(),
  13: course()
    .liftWall(300, 360, true)
    .flyer(900, true)
    .rest(400, { checkpoint: true })
    .gorge([70, 140, 70], true)
    .springWall(320, 320, true)
    .grove(600, true)
    .crack(3, true)
    .done(),
  14: course()
    .rest(60)
    .blossomRoof({ cueWord: 'stamp', upper: 'stamp', lower: 'stand',
      prompt: 'Blend the sounds', cueMode: 'blend' }, true)
    .rest(400, { checkpoint: true, block: 'powerup' })
    .island(215, 510, 215, true)
    .shell(760, true)
    .liftWall(300, 320, true)
    .ditch(225, true)
    .done(),
  15: course()                       // guardian
    .walk(400, true)
    .liftWall(320, 360, true)
    .flyer(900, true)
    .springWall(300, 360, true)
    .rest(400, { checkpoint: true, block: 'powerup' })
    .river(640, true)
    .stomp(760, true)
    .liftWall(340, 320, true)
    .gorge([70, 140, 70], true)
    .done(),

  // ── World 4 · Ancient Rice Ruins · not everything is stomped ─
  // Spiny dinos hurt to land on: jump over them. Old stone crumbles.
  16: course()
    .walk(500, true)
    .spiny(640, true)
    .terrace(100, 360, true)
    .rest(400, { checkpoint: true })
    .spiny(640, true)
    .ditch(200, true)
    .done(),
  17: course()
    .spiny(640, true)
    .stairs([80, 160, 80], 220, true)
    .crack(3, true, 'Old stones crumble — keep moving!')
    .rest(400, { checkpoint: true, block: 'powerup' })
    .stomp(760, true)
    .spiny(640, true)
    .terraceFoe(110, 860, true, 'spiny')
    .done(),
  18: course()
    .ditch(220, true)
    .spiny(640, true)
    .liftWall(300, 360, true)
    .rest(400, { checkpoint: true })
    .gorge([70, 140, 70], true)
    .shell(760, true)
    .spiny(640, true)
    .done(),
  19: course()
    .stairs([90, 180], 220, true)
    .spiny(640, true)
    .crack(4, true, 'Old stones crumble — keep moving!')
    .rest(400, { checkpoint: true, block: 'powerup' })
    .springWall(300, 360, true)
    .crumblingGallery({ cueWord: 'light', upper: 'igh', lower: 'oa', prompt: 'Vowel spelling' }, true)
    .island(215, 510, 215, true)
    .grove(600, true)
    .done(),
  20: course()                       // guardian
    .walk(400)
    .spiny(640, true)
    .ditch(220, true)
    .stairs([80, 160, 80], 220, true)
    .rest(400, { checkpoint: true, block: 'powerup' })
    .liftWall(320, 360, true)
    .crack(4, true, 'Old stones crumble — keep moving!')
    .spiny(640, true)
    .shell(760, true)
    .gorge([70, 140, 70], true)
    .done(),

  // ── World 5 · Mountain Terraces · ice ───────────────────────
  // Ice keeps you sliding when you let go: stop early to wait.
  21: course()
    .ice(700, true)
    .terrace(90, 360, true, { icy: true })
    .rest(400, { checkpoint: true })
    .ditch(220, true)
    .river(640, true, { icyBank: true })
    .flyer(900, true)
    .done(),
  22: course()
    .stairs([70, 140, 70], 220, true, { icy: true })
    .ditch(240, true)
    .river(680, true, { icyBank: true })
    .rest(400, { checkpoint: true, block: 'powerup' })
    .liftWall(320, 360, true)
    .grove(600, true)
    .springWall(300, 360, true)
    .done(),
  23: course()
    .flyer(900, true)
    .stairs([80, 160, 80], 220, true, { icy: true })
    .island(240, 460, 240, true)
    .rest(400, { checkpoint: true })
    .river(680, true, { icyBank: true })
    .spiny(640, true)
    .gorge([70, 140, 70], true)
    .done(),
  24: course()
    .ice(600, true)
    .liftWall(340, 360, true)
    .crack(3, true)
    .rest(400, { checkpoint: true, block: 'powerup' })
    .river(700, true, { icyBank: true })
    .iceRidge({ cueWord: 'hand', upper: 'n · d', lower: 'm · p', prompt: 'Ending blend' }, true)
    .stairs([90, 180, 90], 220, true, { icy: true })
    .flyer(900, true)
    .done(),
  25: course()                       // guardian
    .terrace(100, 360, true, { icy: true })
    .ditch(240, true)
    .flyer(900, true)
    .liftWall(340, 360, true)
    .rest(400, { checkpoint: true, block: 'powerup' })
    .river(700, true, { icyBank: true })
    .spiny(640, true)
    .springWall(300, 360, true)
    .stairs([80, 160, 80], 220, true, { icy: true })
    .done(),

  // ── World 6 · Volcanic Peak · everything, over lava ─────────
  26: course()
    .grove(600, true)
    .ditch(220, true)
    .river(640, true)
    .rest(400, { checkpoint: true })
    .spiny(640, true)
    .gorge([70, 140, 70], true)
    .done(),
  27: course()
    .island(240, 460, 240, true)
    .crack(3, true, 'The rock crumbles — keep moving!')
    .liftWall(320, 360, true)
    .rest(400, { checkpoint: true, block: 'powerup' })
    .flyer(900, true)
    .river(680, true)
    .stairs([80, 160, 80], 220, true)
    .done(),
  28: course()
    .ditch(260, true)
    .springWall(300, 360, true)
    .gorge([70, 140, 70], true)
    .rest(400, { checkpoint: true })
    .spiny(640, true)
    .crack(4, true, 'The rock crumbles — keep moving!')
    .liftWall(340, 320, true)
    .done(),
  29: course()
    .crack(4, true, 'The rock crumbles — keep moving!')
    .grove(600, true)
    .river(700, true)
    .rest(400, { checkpoint: true, block: 'powerup' })
    .island(260, 460, 260, true)
    .liftWall(340, 360, true)
    .spiny(640, true)
    .gorge([70, 140, 70], true)
    .done(),
  30: course()                       // the last guardian: everything
    .walk(400)
    .ditch(240, true)
    .springWall(300, 360, true)
    .crack(4, true, 'The rock crumbles — keep moving!')
    .rest(400, { checkpoint: true, block: 'powerup' })
    .caldera(true)
    .liftWall(340, 360, true)
    .spiny(640, true)
    .shell(760, true)
    .gorge([70, 140, 70], true)
    .done(),
};

// Optional replay trails over real obstacles rather than a quiz at the
// finish. Each anchor is a late crossing or patrol, after the stage has
// already let the player learn its main move. The existing route stays.
// [start of obstacle, width, optional phonics cue]
const REPLAY_TRAILS = {
  6: [3510, 640, ['cat', 'cat', 'cap', 'Blend the sounds', 'blend']],
  7: [5070, 390, ['net', 'n · e · t', 'n · e · d', 'Separate the sounds']],
  8: [4290, 430, ['sit', 'sit', 'sip', 'Blend the sounds', 'blend']],
  9: [6970, 260, ['dog', 'd · o · g', 'd · o · t', 'Separate the sounds']],
  // The dojo already has its own high posts, raft and secret room.
  11: [3864, 220, ['clap', 'cl', 'cr', 'Beginning blend']],
  12: [5128, 240, ['jump', 'm · p', 'n · d', 'Ending blend']],
  13: [3364, 660, ['ship', 'sh', 'ch', 'Beginning sound']],
  15: [4768, 640],
  16: [3230, 410, ['cake', 'a-e', 'i-e', 'Vowel spelling']],
  17: [4860, 410, ['hope', 'o-e', 'i-e', 'Vowel spelling']],
  18: [5690, 410, ['rain', 'ai', 'ay', 'Vowel spelling']],
  20: [6510, 430],
  21: [3700, 640, ['said', 'said', 'was', 'Match the word']],
  22: [2920, 680, ['some', 'some', 'come', 'Match the word']],
  23: [4920, 680, ['ball', 'call', 'ring', 'Rhymes with']],
  25: [4964, 700],
  26: [2380, 640, ['robot', '2 beats', '3 beats', 'Count the beats']],
  27: [5914, 680, ['cupcake', 'cup + cake', 'cup + cap', 'Find the two words']],
  28: [5064, 720, ['volcano', '3 beats', '2 beats', 'Count the beats']],
  29: [5240, 260, ['crash', 'crash', 'crab', 'Blend the sounds', 'blend']],
};
// A last deliberate hop after the lift's landing in 3-2. Without it a
// player could hold right and let the lift, spring and gap rescue carry
// them through the entire stage once the old mandatory gate was removed.
STAGE_LAYOUTS[12].terrain.push({ x: STAGE_LAYOUTS[12].flag - 155, w: 205, up: 104 });

const TRAIL_SHAPES = {
  2: { heights: [106, 148, 121], widths: [168, 151, 168], style: 'rice' },
  3: { heights: [135, 191, 153], widths: [168, 140, 155], style: 'dojo' },
  4: { heights: [120, 162, 137], widths: [168, 146, 151], style: 'dojo', fragile: true },
  5: { heights: [112, 152, 123], widths: [170, 156, 164], style: 'dojo', icy: true },
  6: { heights: [141, 190, 150, 178], widths: [166, 133, 145, 140], style: 'dojo', fragile: true },
};
for (const [raw, [obstacle, span, cue]] of Object.entries(REPLAY_TRAILS)) {
  const id = Number(raw), layout = STAGE_LAYOUTS[id];
  const shape = TRAIL_SHAPES[Math.ceil(id / 5)];
  const from = obstacle - 174, last = obstacle + span - 30;
  const number = Math.max(3, Math.ceil((last - from) / 227) + 1);
  const platforms = Array.from({ length: number }, (_, i) => {
    const j = i % shape.heights.length;
    return { x: Math.round(from + (last - from) * i / (number - 1)), w: shape.widths[j],
      up: shape.heights[j], style: shape.style, trailStep: i,
      fragile: !!shape.fragile && i > 0 && i < number - 1,
      icy: !!shape.icy && i > 0 };
  });
  const tail = platforms.at(-1);
  layout.platforms = [...(layout.platforms || []), ...platforms];
  layout.soundFork = {
    trail: true, x0: from - 175, x1: from - 140, x: tail.x + 38,
    from, to: tail.x + tail.w, up: platforms[0].up, revealUp: tail.up,
    ...(cue ? { cueWord: cue[0], upper: cue[1], lower: cue[2], prompt: cue[3], cueMode: cue[4] } : {}),
  };
}
window.STAGE_LAYOUTS = STAGE_LAYOUTS;
