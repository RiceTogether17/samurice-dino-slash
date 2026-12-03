'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const { loadScript } = require('./helpers/loadScript');

const { PHONICS_DATA } = loadScript('js/phonicsData.js', { capture: ['PHONICS_DATA'] });
const { STAGE_LAYOUTS } = loadScript('js/levels/stageLayouts.js', { capture: ['STAGE_LAYOUTS'] });

const noop = () => {};
const { ArrayOps } = loadScript('js/core/arrays.js');
const engine = loadScript('js/runnerEngine.js', {
  capture: ['generateRunnerLevel', 'RunnerPlayer', 'RunnerEngine', 'MovingPlatform', 'R_GROUND_H'],
  STAGE_LAYOUTS,
  ArrayOps,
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
    assert.ok(level.coins.every(c => c.worldX >= 800 && c.worldX < level.flag.worldX));
    assert.ok(level.checkpoint.worldX > 800 && level.checkpoint.worldX < level.flag.worldX);
    assert.ok(level.totalWidth > level.flag.worldX);
  }
});

test('no authored gap is impossible: wide ones have a raft or steps across', () => {
  for (const [id, layout] of Object.entries(STAGE_LAYOUTS)) {
    for (const pit of layout.pits) {
      if (pit.w <= BOOSTED_JUMP) continue;
      const raft = (layout.rafts || []).some(r => r.from <= pit.x + 30 && r.to + r.w >= pit.x + pit.w - 30);
      const steps = (layout.platforms || []).filter(p => p.x < pit.x + pit.w && p.x + p.w > pit.x);
      assert.ok(raft || steps.length, `stage ${id}: gap at ${pit.x} (${pit.w}px) has no way across`);
    }
    // Ground between gaps must hold a boosted landing with time to react.
    const pits = [...layout.pits].sort((a, b) => a.x - b.x);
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
      if (rise <= JUMP_UP) continue;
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

test('every word sits on a path a player takes: no sound above the reach of a jump', () => {
  for (const [id, L] of Object.entries(STAGE_LAYOUTS)) {
    const supports = [0, ...(L.terrain || []).map(t => t.up), ...(L.platforms || []).map(p => p.up),
      ...(L.lifts || []).map(l => l.to)];
    const springs = (L.springs || []).length > 0;
    for (const slot of L.words) {
      for (const pt of slot) {
        const reach = Math.max(...supports.filter(u => u <= pt.up + 1)) + (springs ? 380 : 222);
        assert.ok(pt.up <= reach, `stage ${id}: a sound at ${pt.x} is ${pt.up}px up, out of reach`);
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
