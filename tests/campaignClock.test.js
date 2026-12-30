'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const { loadScript } = require('./helpers/loadScript');
const { FixedStep } = loadScript('js/core/fixedStep.js', { capture: ['FixedStep'] });
const { SlashGame } = loadScript('js/slashGame.js', { capture: ['SlashGame'], FixedStep, document: { addEventListener() {} } });
function probe() {
  const g = Object.create(SlashGame.prototype);
  g._stagePlaySteps = 0;
  g._frameDtSec = 1 / 60;
  return g;
}
function advance(g, mode, engine, frames, hz = 60) {
  g._frameDtSec = 1 / hz;
  for (let i = 0; i < frames; i++) g._simulateCampaign(mode, engine);
}

test('campaign replay clock counts runner and battle simulation, not pauses or unscored practice', () => {
  const g = probe();
  const runner = { update() {} }, battle = { state: 'duel', update() {} };
  advance(g, 'runner', runner, 60);
  runner._paused = true;
  advance(g, 'runner', runner, 6000);
  battle.state = 'first-sound-demo';
  advance(g, 'battle', battle, 6000);
  battle.state = 'primer'; battle._demo = {};
  advance(g, 'battle', battle, 6000);
  battle.state = 'duel'; battle._demo = null;
  advance(g, 'battle', battle, 60);
  assert.equal(g._campaignClearSeconds(), 2);
});

test('the 95-second speed-clear target follows actual playable steps at different refresh rates', () => {
  for (const hz of [30, 60, 120]) {
    const g = probe();
    const engine = { update() {} };
    advance(g, 'runner', engine, 75 * hz, hz);
    advance(g, 'battle', engine, 20 * hz, hz);
    assert.equal(g._campaignClearSeconds(), 95);
    engine.done = true;
    advance(g, 'battle', engine, 60, hz);
    assert.equal(g._campaignClearSeconds(), 95);
    g._stageRetried = true;
    assert.equal(g._campaignClearSeconds(), null, 'checkpoints and retries cannot earn a record');
  }
});
