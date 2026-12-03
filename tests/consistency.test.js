'use strict';
// Checkpoint, pause and Relaxed Mode mean the same thing in every mode.
const test = require('node:test');
const assert = require('node:assert/strict');
const { loadScript } = require('./helpers/loadScript');

const noop = () => {};
const { ArrayOps } = loadScript('js/core/arrays.js');
const { Input } = loadScript('js/core/input.js', { capture: ['Input'] });
const { PHONICS_DATA } = loadScript('js/phonicsData.js', { capture: ['PHONICS_DATA'] });
const { STAGE_LAYOUTS } = loadScript('js/levels/stageLayouts.js', { capture: ['STAGE_LAYOUTS'] });

// One sandbox per stored setting, so each engine reads its own storage.
function load(stored) {
  const sb = loadScript('js/core/settings.js', { capture: ['Settings'] });
  if (stored != null) sb.localStorage.setItem('samurice_relaxed', stored);
  const eng = loadScript('js/runnerEngine.js', {
    capture: ['RunnerEngine', 'EndlessRunnerEngine', 'R_GROUND_H'],
    STAGE_LAYOUTS, ArrayOps, Input, PHONICS_DATA, Settings: sb.Settings,
    document: { addEventListener: noop, removeEventListener: noop, createElement: () => ({ getContext: () => ({}) }) },
    AbortController: class { constructor() { this.signal = {}; } abort() {} },
  });
  return { Settings: sb.Settings, ...eng };
}
const canvas = { getContext: () => ({}), addEventListener: noop, removeEventListener: noop };
const stage = id => PHONICS_DATA.getStage(id);

test('Relaxed Mode is on unless turned off, and the runner agrees with the menu', () => {
  const fresh = load(null);
  assert.equal(fresh.Settings.relaxed(), true, 'menu button shows ON for a new player');
  assert.equal(new fresh.RunnerEngine(canvas, stage(3), {}, null, 900, 520, {}, null)._relaxedMode, true,
    'so the runner has no countdown either (it used to show one)');
  const off = load('0');
  assert.equal(off.Settings.relaxed(), false);
  assert.equal(new off.RunnerEngine(canvas, stage(3), {}, null, 900, 520, {}, null)._relaxedMode, false);
  // The toggle flips what is shown, from either starting point.
  fresh.Settings.setRelaxed(!fresh.Settings.relaxed());
  assert.equal(fresh.Settings.relaxed(), false);
});

test('a relaxed run never times out; a timed one does', () => {
  for (const [stored, expectEnd] of [[null, false], ['0', true]]) {
    const { RunnerEngine } = load(stored);
    const e = new RunnerEngine(canvas, stage(3), {}, null, 900, 520, {}, null);
    e.timeLeft = 1;
    e.player.applyInput = noop; // stand still at the start
    for (let i = 0; i < 70 && !e.done; i++) e.update(1 / 60);
    assert.equal(!!e.done, expectEnd, `relaxed=${stored}`);
  }
});

test('a spare life is another try even before the checkpoint', () => {
  const { RunnerEngine } = load(null);
  const e = new RunnerEngine(canvas, stage(5), {}, null, 900, 520, {}, null);
  const start = e.player.worldX;
  e.player.worldX += 600;
  e.player.hp = 0;
  e.update(1 / 60);
  assert.ok(!e.done, 'the stage goes on');
  assert.equal(e.lives, 2);
  assert.equal(e.player.worldX, start, 'from the start, as no checkpoint was reached');
  // The checkpoint, once reached, is where the next try begins.
  e._checkpointWorldX = start + 900;
  e.player.hp = 0;
  e.update(1 / 60);
  assert.equal(e.lives, 1);
  assert.equal(e.player.worldX, start + 900);
  // The last life is the last.
  e.player.hp = 0;
  e.update(1 / 60);
  assert.equal(e.done, true);
});

test('Endless pauses: the pause button no longer throws, nothing moves, keys are ignored', () => {
  const { EndlessRunnerEngine } = load(null);
  const e = new EndlessRunnerEngine(canvas, {}, null, null, 900, 520);
  assert.equal(typeof e._togglePause, 'function');
  e.update(1 / 60);
  const before = JSON.stringify([e._age, e._worldX, e.player.y]);
  e._togglePause();
  for (let i = 0; i < 30; i++) e.update(1 / 60);
  assert.equal(JSON.stringify([e._age, e._worldX, e.player.y]), before);
  let drew = false;
  e._drawScene = noop; e._drawPauseOverlay = () => { drew = true; };
  e.draw();
  assert.ok(drew, 'the pause panel is drawn');
  e._togglePause();
  e.update(1 / 60);
  assert.notEqual(JSON.stringify([e._age, e._worldX, e.player.y]), before, 'and play resumes');
});
