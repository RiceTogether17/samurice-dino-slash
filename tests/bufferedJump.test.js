'use strict';
const assert = require('node:assert/strict');
const test = require('node:test');
const { loadScript } = require('./helpers/loadScript');
const { RunnerPlayer, RunnerEngine, R_JUMP_VEL, R_JUMP_CUT } = loadScript('js/runnerEngine.js', {
  capture: ['RunnerPlayer', 'RunnerEngine', 'R_JUMP_VEL', 'R_JUMP_CUT'],
});
const ground = 600;
function falling(h = 520) {
  const p = new RunnerPlayer(ground, 900, h, {}, {});
  p.y = ground - p.h - 2 * p.k;
  p.onGround = false;
  p.vy = 4 * p.k;
  return p;
}
test('a released buffered tap launches a short hop at landing and plays one jump sound', () => {
  for (const h of [390, 520, 844]) {
    const p = falling(h);
    let sounds = 0;
    const audio = { sfxJump: () => sounds++ };
    p.jump(audio);
    assert.ok(p._jumpBuffer > 0);
    assert.equal(sounds, 0, 'no sound until it actually launches');
    p.releaseJump();
    p.update(ground, [], audio);
    assert.equal(p.vy, R_JUMP_VEL * p.k * R_JUMP_CUT);
    assert.equal(p._holdingJump, false);
    assert.equal(p._jumpBuffer, 0);
    assert.equal(sounds, 1);
    p.update(ground, [], audio);
    assert.equal(sounds, 1);
  }
});
test('a held buffered jump keeps the complete original arc and remains releasable', () => {
  const p = falling();
  p.jump();
  p.update(ground, []);
  assert.equal(p.vy, R_JUMP_VEL * p.k);
  assert.ok(p._holdingJump);
  p.releaseJump();
  assert.equal(p.vy, R_JUMP_VEL * p.k * R_JUMP_CUT);
});
test('a paused late jump cannot fire after Resume without a fresh press', () => {
  const p = falling();
  const runner = Object.create(RunnerEngine.prototype);
  runner.player = p;
  runner.keys = { left: true, right: false };
  runner._paused = false;
  p.jump();
  runner._togglePause();
  assert.equal(p._jumpBuffer, 0);
  assert.equal(p._bufferedJumpHeld, false);
  runner._togglePause();
  p.update(ground, []);
  assert.equal(p.onGround, true, 'land normally after Resume');
  p.jump();
  assert.equal(p.vy, R_JUMP_VEL * p.k, 'a fresh jump still works');
});
test('an expired or explicitly cancelled buffer does not reappear on landing', () => {
  const p = falling();
  p.y -= 200;
  p.jump();
  for (let i = 0; i < 12; i++) p.update(ground, []);
  assert.equal(p._jumpBuffer, 0);
  assert.equal(p._bufferedJumpHeld, false);
  const q = falling();
  q.jump();
  q.cancelBufferedJump();
  q.update(ground, []);
  assert.ok(q.onGround);
});
