'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const { loadScript } = require('./helpers/loadScript');

const { CheckpointFlag, EndFlag } = loadScript('js/runnerEngine.js', {
  capture: ['CheckpointFlag', 'EndFlag'],
  document: { addEventListener() {}, removeEventListener() {} },
  REDUCED_MOTION: true,
});

function canvasCalls() {
  const calls = [];
  const ctx = new Proxy({}, {
    get: (obj, method) => obj[method] ?? ((...args) => {
      calls.push([method, ...args]);
      if (method === 'createRadialGradient') return { addColorStop() {} };
      return undefined;
    }),
  });
  return { calls, ctx };
}

test('checkpoint shares the finish banner but is smaller; saving adds a tick', () => {
  const banner = { complete: true, naturalWidth: 166, naturalHeight: 384 };
  const sprites = { 'goal-banner': banner, 'checkpoint-flag': {} };
  const flag = new CheckpointFlag(600, 300);
  flag.updateScreen(500);
  const runner = canvasCalls();
  const goal = canvasCalls();
  const k = 0.75;

  flag.draw(runner.ctx, 300, sprites, k);
  const checkpointImage = runner.calls.find(([fn]) => fn === 'drawImage');
  new EndFlag(700, 300).draw(goal.ctx, 300, sprites, k);
  const finishImage = goal.calls.find(([fn]) => fn === 'drawImage');
  assert.equal(checkpointImage[1], banner);
  assert.equal(finishImage[1], banner);
  assert.ok(checkpointImage[5] < finishImage[5]);
  assert.equal(checkpointImage[3] + checkpointImage[5], 0, 'pole is anchored to the ground');
  assert.ok(!runner.calls.some(([fn]) => fn === 'arc'), 'no saved badge before activation');

  assert.equal(flag.check({ screenX: 74, w: 52 }), true);
  assert.equal(flag.check({ screenX: 74, w: 52 }), false, 'saves only once');
  const saved = canvasCalls();
  flag.draw(saved.ctx, 300, sprites, k);
  assert.ok(saved.calls.some(([fn]) => fn === 'arc'), 'saved badge is visible');
  assert.equal(saved.calls.filter(([fn]) => fn === 'lineTo').length, 2, 'badge draws the tick');
});

test('checkpoint has a banner fallback and a saved indicator before art loads', () => {
  const flag = new CheckpointFlag(100, 300);
  flag.updateScreen(0);
  assert.equal(flag.check({ screenX: 75, w: 50 }), true);
  const { calls, ctx } = canvasCalls();
  flag.draw(ctx, 300, { 'goal-banner': { complete: false, naturalWidth: 0 } });
  assert.ok(calls.some(([fn]) => fn === 'fillRect'));
  assert.ok(calls.some(([fn]) => fn === 'arc'));
  assert.ok(!calls.some(([fn]) => fn === 'drawImage'));
});
