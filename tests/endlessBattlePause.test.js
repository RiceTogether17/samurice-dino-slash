'use strict';
const { test } = require('node:test');
const assert = require('node:assert/strict');
const { loadScript } = require('./helpers/loadScript');
const noop = () => {};
const { PHONICS_DATA } = loadScript('js/phonicsData.js', { capture: ['PHONICS_DATA'] });
const { EndlessBattleEngine } = loadScript('js/endlessBattle.js', {
  capture: ['EndlessBattleEngine'], PHONICS_DATA,
  Settings: { relaxed: () => true },
  document: { addEventListener: noop, removeEventListener: noop },
});
const canvas = { getContext: () => ({}), focus: noop };
const overlay = { classList: { toggle: noop, remove: noop, add: noop } };
class Battle extends EndlessBattleEngine {
  _buildOverlay() {}
  _showResult() {
    this._state = 'result';
    this._schedule(() => this._dismiss(), 1200);
  }
}
function make(onDone = noop, auto = false, daily = false) {
  return new Battle(canvas, overlay, { word: 'cat', phonemes: ['c','a','t'] },
    {}, null, 390, 844, onDone, auto, 0, daily);
}

test('Endless gate pause freezes time, ordered tiles, and pending events; resume uses the remaining time', () => {
  const b = make();
  b._built.push('c'); b._usedIdx.add(0);
  let event = 0;
  b._schedule(() => event++, 500);
  b.update(.2);
  const remaining = b._timeLeft;
  b._togglePause();
  b._onTap('a', 1, {});
  b._onKeyDownEBE({ key: 'a' });
  b.update(20);
  assert.equal(b._timeLeft, remaining);
  assert.equal(b._built.length, 1);
  assert.equal(b._usedIdx.size, 1);
  assert.equal(event, 0);
  b._togglePause();
  b.update(.31);
  assert.equal(event, 1);
  assert.ok(Math.abs(b._timeLeft - (remaining - .31)) < 1e-8);
  b.update(remaining);
  assert.equal(b._result, 'timeout');
});

test('Pausing after the final tile cannot dismiss or score a result behind the pause panel', () => {
  let calls = 0;
  const b = make((result) => { assert.equal(result, 'perfect'); calls++; });
  b._finish(); b.update(.3);
  b._togglePause();
  b.update(100);
  assert.equal(b._state, 'result');
  assert.equal(calls, 0);
  b._togglePause();
  b.update(.91);
  assert.equal(calls, 1);
  b.update(100);
  b._dismiss();
  assert.equal(calls, 1);
});

test('Auto-Blend does not begin while paused; quitting cancels every pending callback', () => {
  let started = 0, scored = 0;
  const b = make(() => scored++, true);
  b._doAutoBlend = () => { started++; b._schedule(() => b._dismiss(), 500); };
  b._togglePause(); b.update(10);
  assert.equal(started, 0);
  b._togglePause(); b.update(.21);
  assert.equal(started, 1);
  b._togglePause(); b.destroy(); b.update(100);
  assert.equal(scored, 0);
  assert.equal(b._scheduled.length, 0);
});

test('Daily practice retains its independent untimed behaviour', () => {
  const b = make(noop, false, true);
  b._togglePause();
  assert.equal(b._paused, false);
  b.update(100);
  assert.equal(b._timeLeft, 18);
  assert.equal(b._state, 'blend');
});

test('Daily result callback may clear its battle during update without breaking the frame', () => {
  const { SlashGame } = loadScript('js/slashGame.js', {
    capture: ['SlashGame'], document: { addEventListener: noop },
  });
  const g = { _drawDailyBg: noop };
  let drawn = false;
  g._dailyBattle = { update() { g._dailyBattle = null; }, drawFX() { drawn = true; } };
  SlashGame.prototype._updateDaily.call(g);
  assert.equal(g._dailyBattle, null);
  assert.equal(drawn, true);
});
