'use strict';
const assert = require('node:assert/strict');
const test = require('node:test');
const { loadScript } = require('./helpers/loadScript');

const noop = () => {};
function makeProbe() {
  const listeners = new Map();
  const { RunnerEngine } = loadScript('js/runnerEngine.js', {
    capture: ['RunnerEngine'],
    document: { addEventListener: noop },
    AbortController: class { constructor() { this.signal = {}; } abort() {} },
  });
  const calls = { jump: 0, release: 0 };
  const runner = Object.create(RunnerEngine.prototype);
  runner.canvas = { addEventListener: (event, callback) => listeners.set(event, callback) };
  runner.player = { jump: () => calls.jump++, releaseJump: () => calls.release++ };
  runner._paused = false;
  runner._bindInput();
  const touch = (identifier, clientY) => ({ identifier, clientY });
  const fire = (type, touches, changedTouches) => listeners.get(type)?.({ touches, changedTouches });
  return { runner, calls, touch, fire };
}

test('a second finger can swipe-jump while the first holds movement', () => {
  const { calls, touch, fire } = makeProbe();
  const right = touch(1, 350);
  const start = touch(2, 200);
  const up = touch(2, 140);
  fire('touchstart', [right, start], [start]);
  fire('touchmove', [right, up], [up]);
  assert.equal(calls.jump, 1);
  fire('touchmove', [right, touch(2, 100)], [touch(2, 100)]);
  assert.equal(calls.jump, 1, 'one jump per swipe');
  fire('touchend', [right], [up]);
  assert.equal(calls.release, 1);
});

test('ending or cancelling the tracked swipe cleans up without affecting an unrelated jump', () => {
  const { calls, touch, fire } = makeProbe();
  const a = touch(1, 200), b = touch(2, 270);
  fire('touchstart', [a], [a]);
  fire('touchend', [], [a]);
  assert.equal(calls.release, 0, 'a tap did not initiate a jump');
  fire('touchstart', [a], [a]);
  fire('touchstart', [a, b], [b]);
  fire('touchmove', [a, touch(2, 180)], [touch(2, 180)]);
  assert.equal(calls.jump, 0, 'another touch cannot take over the swipe');
  fire('touchmove', [touch(1, 140), b], [touch(1, 140)]);
  assert.equal(calls.jump, 1);
  fire('touchend', [touch(1, 140)], [b]);
  assert.equal(calls.release, 0);
  fire('touchcancel', [], [touch(1, 140)]);
  assert.equal(calls.release, 1);
  fire('touchstart', [b], [b]);
  fire('touchmove', [touch(2, 200)], [touch(2, 200)]);
  assert.equal(calls.jump, 2, 'fresh swipes work after cancellation');
});

test('resetting a swipe on pause or rotation requires a new finger press', () => {
  const { runner, calls, touch, fire } = makeProbe();
  const a = touch(1, 200), up = touch(1, 140);
  fire('touchstart', [a], [a]);
  runner._resetSwipe();
  fire('touchmove', [up], [up]);
  fire('touchend', [], [up]);
  assert.equal(calls.jump, 0);
  assert.equal(calls.release, 0);
  fire('touchstart', [a], [a]);
  fire('touchmove', [up], [up]);
  assert.equal(calls.jump, 1);
});
