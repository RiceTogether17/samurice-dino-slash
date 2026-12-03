'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const { loadScript } = require('./helpers/loadScript');

const { PHONICS_DATA } = loadScript('js/phonicsData.js', { capture: ['PHONICS_DATA'] });
const { STAGE_LAYOUTS } = loadScript('js/levels/stageLayouts.js', { capture: ['STAGE_LAYOUTS'] });

const noop = () => {};
const { ArrayOps } = loadScript('js/core/arrays.js');
const engine = loadScript('js/runnerEngine.js', {
  capture: ['generateRunnerLevel', 'RunnerPlayer', 'RunnerEngine', 'R_GROUND_H'],
  STAGE_LAYOUTS,
  ArrayOps,
  document: { addEventListener: noop, removeEventListener: noop },
  AbortController: class { constructor() { this.signal = {}; } abort() {} },
});
const { generateRunnerLevel, RunnerPlayer, RunnerEngine, R_GROUND_H } = engine;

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

test('stages without a layout still use the generator', () => {
  const level = generateRunnerLevel(PHONICS_DATA.getStage(7), H, {});
  assert.deepEqual(level.pits, undefined);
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
