'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const { CombatEngine } = require('../js/combat/combatEngine.js');

function arena(W, H) {
  return Object.assign(Object.create(CombatEngine.prototype), {
    W, H, stage: { bossFile: 'rex~red' }, _age: 100, state: 'guardian-wave',
    _wave: { start: 44 }, sprites: {
      rex: { src: 'assets/trex.webp' }, 'trex-attack~red': {}, 'trex-hurt~red': {},
      'riku-windup': { naturalWidth: 1 }, 'riku-strike': { naturalWidth: 1 },
      'riku-recover': { naturalWidth: 1 }, 'riku-victory': { naturalWidth: 1 },
    },
  });
}

test('charge and finale keep both fighters in view without changing input geometry', () => {
  for (const [w, h] of [[568, 320], [390, 844], [900, 480]]) {
    const game = arena(w, h);
    const layout = game._layout();
    for (const f of [-1, 16, 31, 75]) {
      if (f >= 0) {
        game._wave = null;
        game._win();
        game._defeatFrames -= f;
      }
      let dx = 0, scale = 1;
      const scene = game._arenaCamera({ translate(x) { dx = x; }, scale(x) { scale = x; } }, layout);
      if (f === 31) assert.equal(scale, 1);
      else assert.ok(scale > 1);
      assert.ok(dx + scene.riku.x * scale >= layout.riku.x - .001);
      assert.ok(dx + scene.boss.x * scale <= layout.boss.x + .001);
      assert.deepEqual(layout, game._layout());
    }
  }
});

test('charged attack, finishing strike and recovery use the correct poses and tint', () => {
  const game = arena(900, 480);
  assert.equal(game._resolveBossSpriteKey(), 'trex-attack~red');
  game._wave = null;
  game._coachEl = { textContent: 'Try again' };
  game._win();
  assert.equal(game._coachEl.textContent, '');
  assert.equal(game._coachEl.hidden, true);
  assert.equal(game._defeatFrames, 120);
  assert.equal(game._resolveRikuSpriteKey(), 'riku-windup');
  game._defeatFrames -= 30;
  assert.equal(game._resolveRikuSpriteKey(), 'riku-strike');
  assert.equal(game._resolveBossSpriteKey(), 'trex-hurt~red');
  game._defeatFrames -= 10;
  assert.equal(game._resolveRikuSpriteKey(), 'riku-recover');
  game._defeatFrames -= 20;
  assert.equal(game._resolveRikuSpriteKey(), 'riku-victory');
});

test('reduced motion skips camera moves and goes straight to the victory pose', t => {
  const game = arena(390, 844);
  const layout = game._layout();
  t.after(() => { delete globalThis.REDUCED_MOTION; });
  globalThis.REDUCED_MOTION = true;
  assert.equal(game._arenaCamera({}, layout), layout);
  game._wave = null;
  game._win();
  assert.equal(game._arenaCamera({}, layout), layout);
  assert.equal(game._resolveRikuSpriteKey(), 'riku-victory');
});
