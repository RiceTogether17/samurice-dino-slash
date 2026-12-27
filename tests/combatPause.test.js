'use strict';
const { test } = require('node:test');
const assert = require('node:assert/strict');
const { loadScript } = require('./helpers/loadScript');
const noop = () => {};
const { CombatEngine } = require('../js/combat/combatEngine.js');
const { SlashGame } = loadScript('js/slashGame.js', {
  capture: ['SlashGame'], document: { addEventListener: noop },
});

function fight({ demo = false, stageId = 1 } = {}) {
  const b = Object.create(CombatEngine.prototype);
  const classes = new Set(['active']);
  b.stage = { id: stageId };
  b._paused = false;
  b._demo = demo ? {} : null;
  b._drag = { x: 50 };
  b._trail = [{ x: 50 }];
  b._round = { replayed: false };
  b.overlay = {
    dataset: demo ? { firstSoundDemo: '' } : {},
    classList: { toggle(name, on) { if (on) classes.add(name); else classes.delete(name); } },
  };
  b.canvas = { focus: noop };
  b.audio = { stopSpeech: noop, speakCue: noop };
  return { b, classes };
}

test('auto-pause of combat or review uses the same pause path as the button', () => {
  for (const state of ['battle','review']) {
    const { b, classes } = fight({ demo: true, stageId: state === 'review' ? 0 : 1 });
    const g = { state, [state]: b };
    const round = b._round;
    SlashGame.prototype._autoPauseOnHidden.call(g);
    assert.equal(b._paused, true);
    assert.ok(classes.has('combat-paused'));
    assert.equal(b.overlay.dataset.firstSoundDemo, 'paused');
    assert.equal(b._drag, null);
    assert.deepEqual(b._trail, []);
    SlashGame.prototype._autoPauseOnHidden.call(g);
    assert.equal(b._paused, true, 'a second hidden event cannot resume a fight');
    b._togglePause();
    assert.equal(b._paused, false);
    assert.ok(!classes.has('combat-paused'));
    assert.equal(b.overlay.dataset.firstSoundDemo, '');
    assert.equal(b._round, round);
  }
});

test('ordinary duel and guardian-wave controls are hidden as well as demos', () => {
  const { b, classes } = fight();
  b._togglePause();
  assert.ok(classes.has('combat-paused'));
  assert.equal(b.overlay.dataset.firstSoundDemo, undefined);
  b._togglePause();
  assert.ok(!classes.has('combat-paused'));
});

test('quit review destroys the engine before discarding it', () => {
  const classes = new Set(['active', 'combat-paused']);
  let destroyed = false;
  const g = {
    state: 'review', review: { destroy() { destroyed = true; assert.ok(g.review); } },
    overlay: { innerHTML: 'old', classList: {
      remove(...names) { names.forEach(n => classes.delete(n)); },
      add(name) { classes.add(name); },
    } },
    _hidePauseBtn: noop, audio: { stopMusic: noop },
  };
  SlashGame.prototype._quitReview.call(g);
  assert.equal(destroyed, true);
  assert.equal(g.review, null);
  assert.equal(g.state, 'mode-select');
  assert.equal(g.overlay.innerHTML, '');
  assert.deepEqual([...classes], ['hidden']);
});
