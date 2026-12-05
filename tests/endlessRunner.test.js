'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const { loadScript } = require('./helpers/loadScript');

const noop = () => {};
const { ArrayOps } = loadScript('js/core/arrays.js');
const { PHONICS_DATA } = loadScript('js/phonicsData.js', { capture: ['PHONICS_DATA'] });
const { EndlessRunnerEngine } = loadScript('js/runnerEngine.js', {
  capture: ['EndlessRunnerEngine'],
  PHONICS_DATA, ArrayOps,
  document: { addEventListener: noop, removeEventListener: noop, createElement: () => ({ getContext: () => ({}) }) },
  AbortController: class { constructor() { this.signal = {}; } abort() {} },
});

function makeEndless(W = 900, H = 520) {
  const canvas = { getContext: () => ({}), addEventListener: noop, removeEventListener: noop };
  return new EndlessRunnerEngine(canvas, {}, null, null, W, H);
}

// Everything the run has spawned, in screen space.
const spawned = e => [...e._platforms, ...e._spikes, ...e._grains, ...e._powerItems, ...e._pterodactyls]
  .map(o => o.screenX);

test('a chunk generated late in a run appears just past the screen edge, not far off it', () => {
  const e = makeEndless();
  // Fast-forward the world as if 1,000m had been run, then ask for a chunk.
  e._worldX = 60000;
  e._distM = 1000;
  e._nextChunkX = e._worldX + e.W + 100;
  const before = new Set(spawned(e));
  e._generateNextChunk();
  const fresh = spawned(e).filter(x => !before.has(x));
  assert.ok(fresh.length, 'the chunk spawned something');
  for (const x of fresh) {
    assert.ok(x > e.W - 50 && x < e.W + 1200, `spawned at screen x=${Math.round(x)}, ${e.W}px wide screen`);
  }
});
