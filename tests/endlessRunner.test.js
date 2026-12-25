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

test('rotating Endless keeps Riku at the left, preserves approach distances and flying hazard altitude', () => {
  const e = makeEndless(844, 390);
  e._distM = 320;
  e._worldX = 19200;
  e.score = 1234;
  e._nextChunkX = e._worldX + 1100;
  const ptero = { screenX: e.player.x + 220, y: e.groundY - 90, amplitude: 20, phase: .5 };
  e._pterodactyls.push(ptero);
  e._updatePtero();
  const oldAltitude = e.groundY - ptero.y;
  const oldLead = ptero.screenX - (e.player.x + e.player.w / 2);
  const oldChunkLead = e._nextChunkX - e._worldX - (e.player.x + e.player.w / 2);
  const oldGrainLead = e._grains[0].screenX - (e.player.x + e.player.w / 2);
  for (const [W, H] of [[390, 844], [844, 390], [320, 390]]) {
    e.relayout(W, H);
    const centre = e.player.x + e.player.w / 2;
    e._updatePtero();
    assert.equal(e.player.x, Math.round(W * .28));
    assert.ok(Math.abs(e.groundY - ptero.y - oldAltitude) < .001);
    assert.equal(ptero.screenX - centre, oldLead);
    assert.equal(e._nextChunkX - e._worldX - centre, oldChunkLead);
    assert.equal(e._grains[0].screenX - centre, oldGrainLead);
    assert.equal(e.player.y + e.player.h, e.groundY);
    assert.equal(e.score, 1234);
    assert.equal(e._distM, 320);
  }
});

test('Endless HUD leaves separate spaces for rice, distance and hearts at phone widths', () => {
  for (const W of [320, 390, 844]) {
    const e = makeEndless(W);
    e.grains = 12345;
    e.score = 12345678;
    e._distM = 12345;
    const labels = [];
    const ctx = {
      save: noop, restore: noop, beginPath: noop, roundRect: noop, fill: noop,
      fillText(text, x, y, width) {
        const left = this.textAlign === 'center' ? x - width / 2 : x;
        labels.push({ text, left, right: left + width });
      },
    };
    e._drawHUD(ctx);
    const rice = labels.find(l => l.text.includes('🌾'));
    const distance = labels.find(l => l.text.endsWith('m'));
    const heart = labels.find(l => l.text === '❤️');
    assert.ok(rice.left >= 62 && rice.right <= distance.left);
    assert.ok(distance.right <= heart.left + .001);
    assert.ok(labels.at(-1).right <= W - 116 + .001);
  }
});

test('Endless entry requests matching first-stage backdrops and ground for every world', () => {
  const { SlashGame, SLASH_SPRITES } = loadScript('js/slashGame.js', {
    capture: ['SlashGame', 'SLASH_SPRITES'], PHONICS_DATA,
    document: { getElementById: () => null, addEventListener: noop, querySelector: () => null },
    EndlessRunnerEngine: class {},
  });
  const requests = [];
  const game = {
    _requestArt(keys, priority = 'low') { requests.push({ keys, priority }); },
    _showPauseBtn: noop,
  };
  SlashGame.prototype._startEndlessRunner.call(game);
  assert.equal(requests[0].priority, 'high');
  for (const w of PHONICS_DATA.WORLDS) {
    const bg = PHONICS_DATA.getStage(w.startId).bg;
    const owner = requests.find(r => r.keys.includes(bg));
    assert.ok(owner, bg);
    assert.ok(owner.keys.includes('ground-w' + w.id));
    assert.ok(SLASH_SPRITES[bg]);
    assert.ok(SLASH_SPRITES['ground-w' + w.id]);
  }
  assert.ok(requests.every(r => r.keys.every(Boolean)));
});

test('Endless terrain tiles stop at clipped and overlapping gaps, on either screen width', () => {
  for (const W of [390, 844]) {
    const e = makeEndless(W);
    const ground = { complete: true, naturalWidth: 900, naturalHeight: 600 };
    e.sprites['ground-w1'] = ground;
    e._platforms = [];
    e._spikes = [
      { type: 'gap', screenX: -20, w: 70 },
      { type: 'gap', screenX: 150, w: 60 },
      { type: 'gap', screenX: 200, w: 50 },
      { type: 'gap', screenX: W - 40, w: 100 },
    ];
    const tiles = [];
    const ctx = { fillRect: noop,
      drawImage(img, _sx, _sy, _sw, _sh, x, _y, w) {
        if (img === ground) tiles.push([x, x + w]);
      },
    };
    e._drawEndlessTerrain(ctx, 1, e._currentZone);
    assert.ok(tiles.length > 0);
    assert.equal(tiles[0][0], 50);
    assert.equal(tiles.at(-1)[1], W - 40);
    for (const [a, b] of tiles) {
      assert.ok((a >= 50 && b <= 150) || (a >= 250 && b <= W - 40));
    }
  }
});
