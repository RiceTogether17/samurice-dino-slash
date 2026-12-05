'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const { loadScript } = require('./helpers/loadScript');

const { FixedStep } = loadScript('js/core/fixedStep.js', { capture: ['FixedStep'] });
const { Input } = loadScript('js/core/input.js', { capture: ['Input'] });

// Drive a clock at a display rate with ±1ms of timer jitter for 10s;
// return simulation steps per second and how uneven frames were.
function run(hz, seconds = 10, jitterMs = 1) {
  const clock = new FixedStep();
  let seed = 7;
  const rand = () => (seed = (seed * 16807) % 2147483647) / 2147483647;
  let steps = 0, frames = 0, empty = 0;
  for (let t = 0; t < seconds; ) {
    const dt = 1 / hz + (rand() - 0.5) * 2 * jitterMs / 1000;
    t += dt; frames++;
    const n = clock.advance(dt, () => {});
    steps += n;
    if (n === 0) empty++;
  }
  return { perSec: steps / seconds, emptyShare: empty / frames };
}

test('the simulation runs at real-time pace at any refresh rate from 30 to 144Hz', () => {
  for (const hz of [30, 40, 50, 60, 75, 90, 120, 144]) {
    const { perSec } = run(hz);
    assert.ok(Math.abs(perSec - 60) <= 1, `${hz}Hz: ${perSec.toFixed(1)} steps/s`);
  }
});

test('at 60Hz with timer jitter, no frame is left without a step', () => {
  assert.equal(run(60).emptyShare, 0);
});

test('a device too slow to keep up slows down instead of spiralling', () => {
  const clock = new FixedStep();
  let steps = 0;
  for (let i = 0; i < 100; i++) steps += clock.advance(0.2, () => {}); // 5fps
  assert.ok(steps <= 100 * clock.maxSteps);
  assert.ok(clock.acc <= clock.step, 'no backlog carried forward');
});

test('a long pause is not simulated as play', () => {
  const clock = new FixedStep();
  assert.ok(clock.advance(30, () => {}) <= clock.maxSteps);
});

test('one key map: auto-repeat of a held key is not a new jump or slash', () => {
  assert.equal(Input.actionOf('KeyX'), 'slash');
  assert.equal(Input.actionOf('Space'), 'jump');
  assert.equal(Input.is({ code: 'Space', repeat: false }, 'jump'), true);
  assert.equal(Input.is({ code: 'Space', repeat: true }, 'jump'), false);
  assert.equal(Input.is({ code: 'ArrowRight', repeat: true }, 'right', { allowRepeat: true }), true);
});
