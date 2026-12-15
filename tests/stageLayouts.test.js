'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const { loadScript } = require('./helpers/loadScript');

const { PHONICS_DATA } = loadScript('js/phonicsData.js', { capture: ['PHONICS_DATA'] });
const { STAGE_LAYOUTS } = loadScript('js/levels/stageLayouts.js', { capture: ['STAGE_LAYOUTS'] });

const noop = () => {};
const { ArrayOps } = loadScript('js/core/arrays.js');
const { Settings } = loadScript('js/core/settings.js', { capture: ['Settings'] });
const engine = loadScript('js/runnerEngine.js', {
  capture: ['generateRunnerLevel', 'RunnerPlayer', 'RunnerEngine', 'MovingPlatform', 'R_GROUND_H'],
  STAGE_LAYOUTS,
  ArrayOps, Settings,
  document: { addEventListener: noop, removeEventListener: noop },
  AbortController: class { constructor() { this.signal = {}; } abort() {} },
});
const { generateRunnerLevel, RunnerPlayer, RunnerEngine, MovingPlatform, R_GROUND_H } = engine;

const H = 520;
const groundY = H - R_GROUND_H;
// A full jump covers ~310px at run speed and ~470px boosted. Anything wider
// than that, net of Riku's feet, needs something to stand on in between.
const BOOSTED_JUMP = 470;

test('authored stages place every word sound, after a safe start, before the flag', () => {
  for (const id of Object.keys(STAGE_LAYOUTS).map(Number)) {
    const stage = PHONICS_DATA.getStage(id);
    const layout = STAGE_LAYOUTS[id];
    assert.equal(layout.words.length, stage.journey.words, `stage ${id}: one slot per journey word`);
    const level = generateRunnerLevel(stage, H, {});
    const words = stage.words.slice(0, stage.journey.words);
    assert.equal(level.coins.length, words.reduce((n, w) => n + (w.sight ? 1 : w.phonemes.length), 0));
    const safeRunway = id === 1 ? 140 : 800;
    assert.ok(level.coins.every(c => c.worldX >= safeRunway && c.worldX < level.flag.worldX));
    assert.ok(level.checkpoint.worldX > 800 && level.checkpoint.worldX < level.flag.worldX);
    assert.ok(level.totalWidth > level.flag.worldX);
  }
});

// What Riku can stand on near x in a layout: ground (where there is no
// gap), raised terrain, platforms, the top of a lift's run, a raft's path.
function supportsOf(L) {
  const out = [];
  const pits = [...L.pits].sort((a, b) => a.x - b.x);
  let gx = 0;
  for (const p of pits) { out.push({ x0: gx, x1: p.x, up: 0 }); gx = p.x + p.w; }
  out.push({ x0: gx, x1: L.length, up: 0 });
  for (const t of L.terrain || []) if (!t.bamboo) out.push({ x0: t.x, x1: t.x + t.w, up: t.up });
  for (const p of L.platforms || []) out.push({ x0: p.x, x1: p.x + p.w, up: p.up });
  for (const l of L.lifts || []) out.push({ x0: l.x, x1: l.x + l.w, up: l.to });
  for (const r of L.rafts || []) out.push({ x0: r.from, x1: r.to + r.w, up: r.up || 0, raft: true });
  return out;
}
const surfaceAt = (L, x) => Math.max(0, ...(L.terrain || []).filter(t => !t.bamboo && x >= t.x && x < t.x + t.w).map(t => t.up));
const gapDist = (x, s) => Math.max(0, s.x0 - x, x - s.x1);

test('every gap can be crossed by a chain of jumps from where Riku stands', () => {
  // An unboosted jump covers ~310px; leave a little. A word's boost
  // (~470px) is a bonus, never something a gap may require.
  const HOP = 290, RISE = 210;
  for (const [id, L] of Object.entries(STAGE_LAYOUTS)) {
    for (const pit of L.pits) {
      if ((L.rafts || []).some(r => r.from <= pit.x + 30 && r.to + r.w >= pit.x + pit.w - 30)) continue;
      const near = { x0: -Infinity, x1: pit.x, up: surfaceAt(L, pit.x - 1) };
      const far = { x0: pit.x + pit.w, x1: Infinity, up: surfaceAt(L, pit.x + pit.w + 1) };
      const steps = (L.platforms || []).filter(p => p.x < pit.x + pit.w && p.x + p.w > pit.x)
        .map(p => ({ x0: p.x, x1: p.x + p.w, up: p.up }));
      const nodes = [near, ...steps, far];
      const seen = new Set([near]);
      const queue = [near];
      while (queue.length) {
        const a = queue.shift();
        for (const b of nodes) {
          if (seen.has(b) || b.x0 - a.x1 > HOP || b.up - a.up > RISE) continue;
          seen.add(b); queue.push(b);
        }
      }
      assert.ok(seen.has(far), `stage ${id}: no chain of jumps across the ${pit.w}px gap at ${pit.x}`);
    }
    // Ground between gaps must hold a landing with time to react.
    const pits = [...L.pits].sort((a, b) => a.x - b.x);
    for (let i = 1; i < pits.length; i++) {
      const land = pits[i].x - (pits[i - 1].x + pits[i - 1].w);
      assert.ok(land >= 300, `stage ${id}: only ${land}px of ground between gaps at ${pits[i].x}`);
    }
  }
});

test('every campaign stage has a handcrafted layout; anything else falls back to the generator', () => {
  for (const stage of PHONICS_DATA.stageList) assert.ok(STAGE_LAYOUTS[stage.id], `stage ${stage.id}`);
  const unlisted = { ...PHONICS_DATA.getStage(7), id: 999 };
  assert.equal(generateRunnerLevel(unlisted, H, {}).pits, undefined);
});

test('no gap is impossible from where Riku stands: walls and rises fit the jump', () => {
  const JUMP_UP = 210; // a full jump lifts his feet 222px; leave a little room
  for (const [id, L] of Object.entries(STAGE_LAYOUTS)) {
    const terrain = [...(L.terrain || [])].sort((a, b) => a.x - b.x);
    for (const t of terrain) {
      // what Riku stands on just left of this block
      const before = terrain.find(u => u.x + u.w === t.x);
      const rise = t.up - (before ? before.up : 0);
      if (rise <= JUMP_UP || t.bamboo) continue; // a grove is cut, not climbed
      const spring = (L.springs || []).some(sp => sp.x + (sp.w || 84) >= t.x - 10 && sp.x < t.x);
      const lift = (L.lifts || []).some(l => l.x + l.w >= t.x - 10 && l.x < t.x && l.to >= t.up);
      assert.ok(spring || lift, `stage ${id}: ${rise}px wall at ${t.x} with no spring or lift`);
    }
  }
});

test('enemies patrol clear of gap edges, so a landing never lands on one', () => {
  for (const [id, L] of Object.entries(STAGE_LAYOUTS)) {
    const foes = [...(L.minions || []), ...(L.shells || []), ...(L.spinies || [])].filter(f => !f.on);
    for (const f of foes) {
      for (const p of L.pits) {
        const nearEnd = Math.min(Math.abs(f.from - (p.x + p.w)), Math.abs(f.to - p.x));
        assert.ok(f.to < p.x - 200 || f.from > p.x + p.w + 200,
          `stage ${id}: enemy walk ${f.from}-${f.to} within 200px of the gap at ${p.x} (${nearEnd}px)`);
      }
    }
  }
});

test('every sound is in reach of something nearby: a jump from a surface, or a spring', () => {
  // Checked against what is within one jump of the coin, not against the
  // highest thing anywhere in the stage.
  const NEAR = 320, JUMP = 222, SPRING = 372;
  for (const [id, L] of Object.entries(STAGE_LAYOUTS)) {
    const supports = supportsOf(L);
    for (const slot of L.words) {
      for (const pt of slot) {
        const fromSurface = supports.some(s => gapDist(pt.x, s) <= NEAR && pt.up - s.up <= JUMP);
        const fromSpring = (L.springs || []).some(sp => gapDist(pt.x, { x0: sp.x, x1: sp.x + (sp.w || 84) }) <= NEAR
          && pt.up - surfaceAt(L, sp.x) <= SPRING);
        assert.ok(fromSurface || fromSpring, `stage ${id}: the sound at x=${pt.x}, ${pt.up}px up, is out of reach`);
      }
    }
  }
});

test('World 2 opens with gaps alone, and brings cracking bamboo in its second stage', () => {
  assert.ok((STAGE_LAYOUTS[6].platforms || []).every(p => !p.fragile));
  assert.ok(STAGE_LAYOUTS[7].platforms.some(p => p.fragile));
  for (let id = 1; id <= 5; id++) assert.equal(STAGE_LAYOUTS[id].pits.length, 0, `World 1 stage ${id} has no gaps`);
});

function playerOverGap(worldX) {
  const p = new RunnerPlayer(groundY, 900, H, {}, {});
  p.pits = [{ x: 400, w: 240 }];
  p.worldX = worldX;
  p.screenX = worldX;
  for (let i = 0; i < 30; i++) { p.applyInput({}, 5000); p.update(groundY, []); }
  return p;
}

test('Riku falls only when both feet are over the gap', () => {
  const p0 = new RunnerPlayer(groundY, 900, H, {}, {});
  const inset = Math.round(p0.w * 0.2);
  // One foot still on the bank: stands.
  const edge = playerOverGap(400 - p0.w + inset + 10);
  assert.equal(edge.y, groundY - edge.h);
  assert.equal(edge._inPit, null);
  // Both feet over: drops below the rim and cannot walk out sideways.
  const over = playerOverGap(400 - inset + 20);
  assert.ok(over.y + over.h > groundY + 20);
  assert.ok(over._inPit);
  over.applyInput({ left: true }, 5000);
  for (let i = 0; i < 60; i++) over.applyInput({ left: true }, 5000);
  assert.ok(over.worldX >= 400 - inset, 'pit wall holds');
});

function makeEngine(stageId) {
  const canvas = { getContext: () => ({}), addEventListener: noop };
  return new RunnerEngine(canvas, PHONICS_DATA.getStage(stageId), {}, null, 900, H, {}, null);
}

test('a fall lifts Riku back to solid ground before the gap, without costing a heart', () => {
  const e = makeEngine(6);
  const p = e.player;
  const gap = e.pits[2]; // the one after the island
  p.worldX = gap.x + 40;
  p.y = groundY + R_GROUND_H; // already falling
  p.vy = 10;
  p._inPit = gap;
  e.update(1 / 60);
  assert.equal(e.pitFalls, 1);
  assert.equal(p.hp, 3);
  assert.equal(p.y, groundY - p.h);
  assert.ok(p.worldX + p.w <= gap.x, 'back before the gap');
  for (const q of e.pits) assert.ok(p.worldX + p.w <= q.x || p.worldX >= q.x + q.w, 'not over any gap');
  assert.ok(e._tip && e._tip.text.length > 0, 'and says what to try');
});

test('a raft carries the player standing on it', () => {
  const e = makeEngine(6);
  const raft = e.movingPlatforms[0];
  for (let i = 0; i < 40; i++) raft.update(); // get it moving
  const p = e.player;
  p.worldX = raft.worldX + 10;
  e.camOffset = 0;
  p.screenX = p.worldX;
  p.y = raft.sy - p.h;
  p.vy = 0;
  p._standingOn = raft;
  const offset = p.worldX - raft.worldX;
  for (let i = 0; i < 30; i++) e.update(1 / 60);
  assert.ok(Math.abs((p.worldX - raft.worldX) - offset) < 2, 'stays at the same spot on the raft');
});

test('raised terrain is a wall from the side and a floor from above', () => {
  const p = new RunnerPlayer(groundY, 900, H, {}, {});
  p.terrain = [{ x: 400, w: 300, up: 120 }];
  p.worldX = 200; p.screenX = 200;
  for (let i = 0; i < 90; i++) { p.applyInput({ right: true }, 5000); p.update(groundY, []); }
  const inset = Math.round(p.w * 0.2);
  assert.equal(p.worldX, 400 - p.w + inset, 'stopped at the wall');
  assert.equal(p.y + p.h, groundY, 'still on the ground');
  p.jump();
  for (let i = 0; i < 90; i++) { p.applyInput({ right: true }, 5000); p.update(groundY, []); if (p.onGround && p.worldX > 420) break; }
  assert.equal(p.y + p.h, groundY - 120, 'landed on top');
});

test('a bridge that crumbled is back for the next try', () => {
  const e = makeEngine(7);
  const bridge = e.platforms.filter(q => q.fragile);
  assert.ok(bridge.length);
  bridge.forEach(q => { q.breakTimer = 0; q.updateFragile(); q.updateFragile(); });
  assert.ok(bridge.every(q => q.broken));
  const gap = e.pits.find(q => bridge.some(b => b.worldX < q.x + q.w && b.worldX + b.w > q.x));
  e.player.worldX = gap.x + 20;
  e.player.y = groundY + R_GROUND_H;
  e.player._inPit = gap;
  e.update(1 / 60);
  assert.equal(e.pitFalls, 1);
  assert.ok(bridge.every(q => !q.broken && q.breakTimer === -1 && q.worldY === q._homeY));
});

test('a stage scales with the screen: twice as tall plays twice as big', () => {
  const stage = PHONICS_DATA.getStage(15);
  const a = generateRunnerLevel(stage, 520, {});
  const b = generateRunnerLevel(stage, 1040, {});
  assert.equal(b.totalWidth, a.totalWidth * 2);
  assert.deepEqual(b.pits.map(p => [p.x, p.w]), a.pits.map(p => [p.x * 2, p.w * 2]));
  assert.deepEqual(b.terrain.map(t => t.up), a.terrain.map(t => t.up * 2));
  assert.equal(b.coins[0].r, a.coins[0].r * 2, 'coins too');
  const pa = new RunnerPlayer(520 - R_GROUND_H, 900, 520, {}, {});
  const pb = new RunnerPlayer(1040 - R_GROUND_H, 900, 1040, {}, {});
  const apex = p => { const g = p.y + p.h; p.jump(); let top = 0; for (let i = 0; i < 80; i++) { p.update(p._groundY, []); top = Math.max(top, g - (p.y + p.h)); } return top; };
  assert.ok(Math.abs(apex(pb) - 2 * apex(pa)) < 2, 'jump height scales too');
});

test('a rising lift catches Riku on a tall screen, even just above the ground', () => {
  // At 720px tall a lift climbs ~3.5px a frame; landing must not miss it
  // because it moved, or because the ground caught him first.
  const H2 = 720, g = H2 - R_GROUND_H;
  const p = new RunnerPlayer(g, 1280, H2, {}, {});
  const lift = new MovingPlatform(300, g - 110, 220, 'dojo', 'v', 110, 0.016, Math.PI / 2);
  for (let i = 0; i < 28; i++) lift.update(); // ~10px off the bottom, rising
  lift.updateScreen(0);
  p.worldX = 320; p.screenX = 320;
  p.y = lift.sy - p.h - 4; p.vy = 18; // lands past the ground in one frame p.onGround = false;
  lift.update(); lift.updateScreen(0);
  p.update(g, [lift]);
  assert.equal(p._standingOn, lift);
  assert.equal(p.y + p.h, lift.sy);
});

// Dying anywhere must respawn Riku standing still on the ground at the
// checkpoint, with nothing carried over from how he died.
function dieAndRespawn(stageId, setup) {
  const e = makeEngine(stageId);
  const p = e.player;
  e._checkpointWorldX = e.checkpoint ? e.checkpoint.worldX : 2000;
  e.lives = 3;
  setup(e, p);
  p.hp = 0;
  e.update(1 / 60);
  return { e, p };
}

function assertStanding(e, p, why) {
  assert.equal(p.worldX, e._checkpointWorldX, `${why}: at the checkpoint`);
  assert.equal(p.y + p.h, (p.floorY(e.groundY) ?? e.groundY), `${why}: feet on the floor`);
  assert.equal(p.vx, 0); assert.equal(p.vy, 0);
  assert.equal(p._standingOn, null, `${why}: not riding anything`);
  assert.equal(p._inPit, null, `${why}: not in a gap`);
  assert.equal(p.groundPounding, false);
  assert.equal(p._onIcyPlatform, false, `${why}: not sliding`);
  assert.ok(p.hp > 0 && e.lives === 2, `${why}: one life spent`);
}

test('respawn after dying on a raft, mid-jump, ground-pounding, on ice or over a gap', () => {
  const cases = {
    'riding a raft': [6, (e, p) => { const r = e.movingPlatforms[0]; p._standingOn = r; p.y = r.sy - p.h; p.vx = 4; }],
    'mid-jump': [6, (e, p) => { p.y -= 150; p.vy = -12; p.onGround = false; p._holdingJump = true; }],
    'ground-pounding': [6, (e, p) => { p.y -= 100; p.groundPounding = true; p.vy = 16; }],
    'sliding on ice': [21, (e, p) => { p._onIcyPlatform = true; p.vx = 8; }],
    'over a gap': [6, (e, p) => { const g = e.pits[0]; p.worldX = g.x + 10; p._inPit = g; p.y = e.groundY + 30; }],
  };
  for (const [why, [id, setup]] of Object.entries(cases)) {
    const { e, p } = dieAndRespawn(id, setup);
    assertStanding(e, p, why);
  }
});

test('respawn after a bridge collapsed: the bridge is back', () => {
  const { e } = dieAndRespawn(7, e => {
    for (const q of e.platforms.filter(q => q.fragile)) { q.breakTimer = 0; q.updateFragile(); q.updateFragile(); }
  });
  assert.ok(e.platforms.filter(q => q.fragile).every(q => !q.broken && q.worldY === q._homeY));
});

test('a pit rescue gives no protection from enemies', () => {
  const e = makeEngine(6);
  const p = e.player;
  const gap = e.pits[0];
  p.worldX = gap.x + 40; p.y = groundY + R_GROUND_H; p.vy = 10; p._inPit = gap;
  e.update(1 / 60);
  assert.equal(e.pitFalls, 1);
  assert.equal(p.invincible, 0);
});

// ── Bamboo Slash ─────────────────────────────────────────────
function walkInto(e, frames, keys = { right: true }) {
  for (let i = 0; i < frames; i++) { Object.assign(e.keys, keys); e.update(1 / 60); }
}

test('a bamboo grove is a wall until Riku cuts it, then the way is open', () => {
  const e = makeEngine(8);
  const p = e.player;
  const grove = e.terrain.find(t => t.bamboo);
  assert.ok(grove, 'stage 8 has a grove');
  p.worldX = grove.x - p.w - 60; e.camOffset = Math.max(0, p.worldX - 200);
  walkInto(e, 60);
  const inset = Math.round(p.w * 0.2);
  assert.equal(p.worldX, grove.x - p.w + inset, 'stopped by the stalks');
  p.jump(); walkInto(e, 60);
  assert.ok(p.worldX + p.w - inset <= grove.x + 1, 'too tall to jump over');
  walkInto(e, 30, {});
  assert.equal(p.slash(), true);
  walkInto(e, 16, {});
  assert.ok(!e.terrain.includes(grove), 'cut down');
  assert.equal(e.bambooCut, 1);
  walkInto(e, 60);
  assert.ok(p.worldX > grove.x, 'and walked through');
});

test('the sword defeats walking dinos but only clangs off spiny ones', () => {
  const e = makeEngine(17);
  const p = e.player;
  const put = foe => { p.worldX = foe.worldX - p.w * 0.6; e.camOffset = p.worldX - 200; p.screenX = p.worldX - e.camOffset; foe.updateScreen(e.camOffset); };
  const spiny = e.spinyDinos[0];
  put(spiny); spiny.vx = 0;
  p.slash();
  for (let i = 0; i < 16; i++) { p._slashFrames--; p._slashCooldown--; spiny.updateScreen(e.camOffset); e._resolveSlash(); }
  assert.equal(spiny.defeated, false, 'spines win');
  const minion = e.minions[0];
  put(minion); minion.vx = 0;
  p._slashCooldown = 0; p.slash();
  for (let i = 0; i < 16; i++) { p._slashFrames--; minion.updateScreen(e.camOffset); e._resolveSlash(); }
  assert.equal(minion.defeated, true);
});

test('mashing the sword is no faster than swinging it', () => {
  const p = new RunnerPlayer(groundY, 900, H, {}, {});
  let swings = 0;
  for (let i = 0; i < 120; i++) { if (p.slash()) swings++; p.update(groundY, []); }
  assert.ok(swings <= 6, `${swings} swings in two seconds`);
});

test('every stage object scales with the screen: sizes, heights above ground and speeds', () => {
  // Build each authored stage at 520px and at 1040px tall. Every object a
  // player touches must be exactly twice as big, twice as far and twice
  // as fast, measured from the ground line, or a jump that works on a
  // phone fails on a monitor.
  const kinds = ['platforms', 'movingPlatforms', 'springs', 'questionBlocks', 'coins',
    'minions', 'shellDinos', 'spinyDinos', 'flyingEnemies'];
  const shape = (o, gy) => ({
    x: o.worldX, up: gy - (o.worldY ?? o.y ?? o.groundY ?? gy),
    w: o.w ?? o.r * 2, h: o.h ?? o.r * 2, vx: o.vx ?? 0,
  });
  let compared = 0;
  for (const id of Object.keys(STAGE_LAYOUTS).map(Number)) {
    const a = generateRunnerLevel(PHONICS_DATA.getStage(id), 520, {});
    const b = generateRunnerLevel(PHONICS_DATA.getStage(id), 1040, {});
    const gyA = 520 - R_GROUND_H;
    const gyB = 1040 - R_GROUND_H * 2;
    for (const kind of kinds) {
      assert.equal(a[kind].length, b[kind].length, `stage ${id} ${kind}`);
      a[kind].forEach((oa, i) => {
        const sa = shape(oa, gyA), sb = shape(b[kind][i], gyB);
        for (const key of Object.keys(sa)) {
          assert.ok(Math.abs(sb[key] - 2 * sa[key]) <= 2.5,
            `stage ${id} ${kind}[${i}].${key}: ${sa[key]} at 520px, ${sb[key]} at 1040px`);
        }
        compared++;
      });
    }
  }
  assert.ok(compared > 500, `compared ${compared} objects`);
});

test('the last life uses a lit checkpoint only in Relaxed mode', () => {
  for (const relaxed of [true, false]) {
    const r = makeEngine(8);
    r._relaxedMode = relaxed;
    r.checkpoint.activated = true;
    r._checkpointWorldX = r.checkpoint.worldX;
    r.lives = 1;
    r.player.hp = 0;
    r.update();
    assert.equal(r.done, !relaxed);
    if (relaxed) {
      assert.equal(r.player.hp, 2);
      assert.equal(r.player.worldX, r._checkpointWorldX);
      assert.equal(r.lives, 1);
    }
  }
});

test('completing a word in every world rewards a shield without changing jump speed', () => {
  for (const id of [1, 6, 7, 8, 9, 10, 11, 14, 15, 16, 19, 20, 21, 24, 26]) {
    const e = makeEngine(id);
    const word = e.stage.words[0];
    const needed = word.sight ? 1 : word.phonemes.length;
    e.player.vx = 4;
    e.player.shieldActive = false;
    for (let i = 0; i < needed; i++) e.collectedCoinIds.add(`0-${i}`);
    e._checkWordCompletion(0, needed - 1);
    assert.ok(e.completedWords.includes(0));
    assert.equal(e.player.vx, 4);
    assert.equal(e.player.shieldActive, true);
    assert.equal(e.player.boostFrames > 0, false);
  }
});

test('the second crossing in 2-2 has a safe pier between two fragile spans', () => {
  const e = makeEngine(7);
  const p = e.player;
  const gap = e.pits.at(-1);
  const spans = e.platforms.filter(q => q.worldX + q.w > gap.x && q.worldX < gap.x + gap.w);
  assert.equal(spans.length, 3);
  assert.deepEqual(Array.from(spans, q => q.fragile), [true, false, true]);
  const pier = spans[1];
  e._setDown(pier.worldX + (pier.w - p.w) / 2);
  p.y = pier.worldY - p.h;
  p._standingOn = pier;
  walkInto(e, 120, {});
  assert.equal(p._standingOn, pier);
  assert.equal(e.pitFalls, 0);
});

test('2-3 teaches the bridge slash separately and the bridge survives a viewport rebuild', () => {
  const original = makeEngine(8);
  const stalk = original.terrain.find(t => t.fells);
  const p = original.player;
  original._bambooTold = true; // already cut the ordinary grove at the start
  original._setDown(stalk.x - p.w * 1.12);
  assert.ok(original.platforms.some(q => q.felled && q.hidden && q.broken));
  walkInto(original, 16);
  assert.match(original._tip.text, /make a bridge/);
  assert.equal(p.slash(), true);
  walkInto(original, 60, {});
  assert.equal(original.timberFelled, 1);
  assert.ok(original.platforms.some(q => q.felled && !q.hidden && !q.broken));
  const rebuilt = makeEngine(8);
  rebuilt.adoptRun(original);
  assert.equal(rebuilt._timberTold, true);
  assert.equal(rebuilt.timberFelled, 1);
  assert.ok(rebuilt.platforms.some(q => q.felled && !q.hidden && !q.broken));
  assert.ok(!rebuilt.terrain.some(t => t.fells));
});

test('the temple roof is a real optional spring route; both word trails are shared', () => {
  const authored = STAGE_LAYOUTS[14];
  const fork = authored.soundFork;
  const [step, roof] = authored.platforms.filter(q => q.trailStep != null);
  const spring = authored.springs.find(q => q.on === step.up);
  assert.ok(spring && spring.x >= step.x && spring.x + spring.w <= step.x + step.w);
  assert.equal(roof.x + roof.w, fork.to);
  assert.ok(authored.words[0].every(coin => coin.x < step.x));
  const balcony = authored.terrain.find(t => t.x > roof.x && t.up === 278);
  assert.ok(authored.words.slice(1, 3).flat().every(coin => coin.x > balcony.x && coin.up === balcony.up));

  const high = makeEngine(14);
  const p = high.player;
  high._setDown(step.x - p.w / 2 - 110);
  p.jump();
  walkInto(high, 165);
  assert.equal(high.soundFork.choice, 'upper');
  assert.equal(high.secretFound, true);
  assert.equal(high.pitFalls, 0);
  assert.equal(p.hp, 3);
  // A player taking the shortcut never boards the lift.
  for (const span of high.platforms.filter(q => [1, 2, 3].includes(q.trailStep))) {
    for (let i = 0; i < 180 && p.worldX + p.w / 2 < span.worldX + span.w - 70; i++) walkInto(high, 1);
    assert.equal(p._standingOn, span);
    p.jump();
    assert.ok(p.vy < 0);
    walkInto(high, 47);
  }
  for (let i = 0; i < 28 && !p.onGround; i++) walkInto(high, 1);
  assert.equal(p._standingOn, null);
  assert.ok(p.worldX + p.w / 2 >= balcony.x);
  assert.equal(p.y + p.h, high.groundY - balcony.up);

  const low = makeEngine(14);
  const q = low.player;
  low._setDown(step.x - q.w / 2 - 110);
  walkInto(low, 265);
  assert.equal(low.soundFork.choice, 'ground');
  assert.equal(low.secretFound, false);
  assert.equal(low.pitFalls, 0);
  assert.equal(q.hp, 3);
});

test('Ruins 4-4 lets a player cross the crumbling gallery without facing the patrol', () => {
  const layout = STAGE_LAYOUTS[19];
  const e = makeEngine(19);
  const p = e.player;
  const route = e.platforms.filter(s => s.trailStep != null);
  assert.deepEqual(Array.from(route, q => q.fragile), [false, true, true, false]);
  assert.ok(route[1].stoneFragile && route[2].stoneFragile);
  assert.ok(!makeEngine(7).platforms.find(s => s.fragile).stoneFragile);
  assert.ok(layout.words[4].every(c => c.x < layout.soundFork.from));
  assert.ok(layout.words[5].every(c => c.x > layout.soundFork.to));

  e._setDown(route[0].worldX - p.w / 2 - 106);
  p.jump();
  walkInto(e, 39);
  for (let i = 0; i < 3; i++) {
    const s = route[i];
    for (let n = 0; n < 45 && p.worldX + p.w / 2 < s.worldX + s.w - 58; n++) walkInto(e, 1);
    assert.equal(p._standingOn?.trailStep, i);
    if (s.fragile) assert.ok(s.breakTimer > 0, 'stone visibly starts cracking before the next jump');
    p.jump();
    const landing = route[i + 1];
    for (let n = 0; n < 65 && p._standingOn !== landing; n++) {
      walkInto(e, 1, { right: p.worldX + p.w / 2 < landing.worldX + landing.w * 0.55 });
    }
    assert.equal(p._standingOn?.trailStep, i + 1);
  }
  walkInto(e, 15);
  assert.equal(e.soundFork.choice, 'upper');
  assert.equal(e.secretFound, true);
  assert.equal(e.pitFalls, 0);
  assert.equal(p.hp, 3);
});

test('a missed first gallery stone drops Riku onto safe lower ground', () => {
  const e = makeEngine(19);
  const p = e.player;
  const tile = e.platforms.find(s => s.trailStep === 1);
  e._setDown(tile.worldX - p.w / 2 + 52);
  p._standingOn = tile;
  p.y = tile.worldY - p.h;
  tile.breakTimer = 1;
  walkInto(e, 64, {});
  assert.equal(tile.broken, true);
  assert.equal(p.y + p.h, e.groundY);
  assert.equal(e.pitFalls, 0);
  assert.equal(p.hp, 3);
  assert.equal(e.soundFork.revealed, false);
});

test('Mountain 5-4 rewards coasting along the ice ridge and landing on dry ground', () => {
  const e = makeEngine(24);
  const p = e.player;
  const route = e.platforms.filter(s => s.trailStep != null);
  assert.deepEqual(Array.from(route, q => q.icy), [false, true, false]);
  assert.ok(STAGE_LAYOUTS[24].words[4].every(c => c.x < STAGE_LAYOUTS[24].soundFork.from));
  assert.ok(STAGE_LAYOUTS[24].words[5].every(c => c.x > STAGE_LAYOUTS[24].soundFork.to));
  e._setDown(route[0].worldX - p.w / 2 - 106);
  p.jump();
  for (let n = 0; n < 65 && p._standingOn !== route[0]; n++) {
    walkInto(e, 1, { right: p.worldX + p.w / 2 < route[0].worldX + 80 });
  }
  assert.equal(p._standingOn, route[0]);
  for (let i = 0; i < 2; i++) {
    const step = route[i], next = route[i + 1];
    const edge = step.worldX + step.w;
    for (let n = 0; n < 90 && p.worldX + p.w / 2 < edge - (i ? 115 : 65); n++) walkInto(e, 1);
    if (i) {
      const before = p.worldX;
      walkInto(e, 8, {});
      assert.ok(p.worldX - before > 32, 'Riku carries speed after letting go on ice');
    }
    assert.equal(p._standingOn, step);
    p.jump();
    for (let n = 0; n < 65 && p._standingOn !== next; n++) {
      walkInto(e, 1, { right: p.worldX + p.w / 2 < next.worldX + next.w * 0.55 });
    }
    assert.equal(p._standingOn, next);
  }
  walkInto(e, 12);
  assert.equal(e.soundFork.choice, 'upper');
  assert.ok(e.secretFound);
  assert.equal(e.pitFalls, 0);
  assert.equal(p.hp, 3);
});

test('each Mountain raft starts beyond a dry braking strip', () => {
  for (const id of [21, 22, 23, 24, 25]) {
    const layout = STAGE_LAYOUTS[id];
    const raftGap = layout.pits.find(p => layout.rafts.some(r => r.from === p.x + 10));
    const ice = layout.terrain.find(t => t.icy && t.x + t.w === raftGap?.x - 110);
    assert.ok(ice && raftGap, `stage ${id} has 110px of dry bank`);
  }
});

test('Volcano finale upper route crosses two cracking rocks at ordinary speed', () => {
  const e = makeEngine(30);
  const p = e.player;
  const steps = e.platforms.filter(s => s.trailStep != null);
  const layout = STAGE_LAYOUTS[30];
  assert.deepEqual(Array.from(steps, q => q.fragile), [false, true, true, false]);
  assert.ok(steps.every(q => q.style === 'basalt'));
  assert.ok(layout.words[3].every(c => c.x < layout.soundFork.from));
  assert.ok(layout.words[4].every(c => c.x > layout.soundFork.to));

  e._setDown(steps[0].worldX - p.w / 2 - 105);
  const hopTo = (target) => {
    p.jump();
    for (let n = 0; n < 65 && p._standingOn !== target; n++) {
      walkInto(e, 1, { right: p.worldX + p.w / 2 < target.worldX + target.w * 0.52 });
    }
    assert.equal(p._standingOn, target);
  };
  hopTo(steps[0]);
  for (let i = 0; i < 3; i++) {
    const step = steps[i];
    const launchX = step.worldX + step.w - 40;
    for (let n = 0; n < 35 && p.worldX + p.w / 2 < launchX; n++) walkInto(e, 1);
    assert.equal(p._standingOn, step);
    if (step.fragile) assert.ok(step.breakTimer > 0, 'jump before the rock gives way');
    hopTo(steps[i + 1]);
  }
  walkInto(e, 10);
  assert.equal(e.soundFork.choice, 'upper');
  assert.ok(e.secretFound);
  assert.equal(e.pitFalls, 0);
  assert.equal(p.hp, 3);
  assert.equal(p.boostFrames, 0);
});

test('Volcano finale ferry crosses without the rock route or its reward', () => {
  const e = makeEngine(30);
  const p = e.player;
  const ferry = e.movingPlatforms.find(q => q.style === 'basalt');
  const gap = e.pits.find(q => q.w === 700);
  assert.ok(ferry && gap);
  e._setDown(gap.x - p.w / 2 - 40);
  for (let n = 0; n < 800 && (p._standingOn || p.worldX + p.w / 2 < gap.x + gap.w + 45); n++) {
    const reach = ferry.worldX + ferry.w, onFerry = p._standingOn === ferry;
    const near = ferry.worldX - gap.x < 35, far = reach > gap.x + gap.w - 45;
    const right = onFerry ? far : (p.worldX + p.w / 2 > gap.x + 30 || near);
    walkInto(e, 1, { right });
  }
  assert.ok(p.worldX + p.w / 2 >= gap.x + gap.w + 45);
  assert.equal(p.hp, 3);
  assert.equal(e.pitFalls, 0);
  assert.equal(e.secretFound, false);
});

test('a missed Volcano crossing resets to the near bank without losing a heart', () => {
  const e = makeEngine(30);
  const p = e.player;
  const gap = e.pits.find(q => q.w === 700);
  const rock = e.platforms.find(q => q.trailStep === 1);
  rock.broken = true;
  rock.breakTimer = 0;
  p.worldX = gap.x + 255;
  p.y = groundY + R_GROUND_H;
  p.vy = 10;
  p._inPit = gap;
  e.update(1 / 60);
  assert.equal(e.pitFalls, 1);
  assert.ok(p.worldX + p.w <= gap.x);
  assert.equal(rock.broken, false);
  assert.equal(rock.breakTimer, -1);
  assert.equal(p.hp, 3);
  assert.equal(e.secretFound, false);
});
