'use strict';
// The painted scenery (docs/art-requests.md): strips must tile with no gap
// or overlap, and every art key the engine asks for must be in the load list.
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const path = require('path');
const { loadScript, ROOT } = require('./helpers/loadScript');

const { drawStripX } = loadScript('js/runnerEngine.js', {
  capture: ['drawStripX'],
  document: { addEventListener() {}, removeEventListener() {} },
});

// Record where each tile lands on screen.
function spans(x, w, h, anchor, img = { naturalWidth: 300, naturalHeight: 100 }) {
  const out = [];
  drawStripX({ drawImage: (_i, _sx, _sy, _sw, _sh, dx, _dy, dw) => out.push([dx, dx + dw]) },
    img, x, 0, w, h, anchor);
  return out;
}

test('a strip covers its span in whole pixels, end to end, with no gap or overlap', () => {
  for (const [x, w, h, anchor] of [[0, 900, 40, -1234.5], [17.3, 251.9, 27, 17.3], [-50, 400, 61, 3.7]]) {
    const s = spans(x, w, h, anchor);
    assert.ok(s.length > 1, 'more than one tile');
    assert.equal(s[0][0], Math.round(x));
    assert.equal(s[s.length - 1][1], Math.round(x + w));
    for (let i = 0; i < s.length; i++) {
      assert.ok(Number.isInteger(s[i][0]) && Number.isInteger(s[i][1]), 'whole pixels');
      assert.ok(s[i][1] > s[i][0], 'no empty tile');
      if (i) assert.equal(s[i][0], s[i - 1][1], 'tiles meet');
    }
  }
});

test('the strip is anchored to the world: scrolling moves the joins with it', () => {
  const a = spans(0, 900, 40, 0).map(t => t[0]);
  const b = spans(0, 900, 40, -50).map(t => t[0]);
  // tile width 120: a join at 120 moves to 70 when the world scrolls 50
  assert.ok(a.includes(120) && b.includes(70));
});

test('every scenery key the engine draws is in the game\'s load list', () => {
  const engine = fs.readFileSync(path.join(ROOT, 'js/runnerEngine.js'), 'utf8');
  const game = fs.readFileSync(path.join(ROOT, 'js/slashGame.js'), 'utf8');
  const keys = ['platform-bamboo', 'platform-stone', 'platform-cracked', 'bamboo-fallen',
    'riceball-step', 'question-block', 'question-block-used', 'goal-banner', 'torii-gate',
    'bamboo-wall', 'dojo-wall', 'water-strip', 'lava-strip', 'ground-w1', 'ground-w2', 'ground-w3', 'ground-w4', 'ground-w5', 'ground-w6',
    'raft', 'giri'];
  for (const k of keys) {
    assert.ok(engine.includes(`'${k}'`) || k.startsWith('ground-w') || k === 'giri', `engine uses ${k}`);
    assert.ok(game.includes(`'${k}': 'assets/`), `${k} is loaded`);
  }
});
