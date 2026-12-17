'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const { loadScript } = require('./helpers/loadScript');

function battle(options = {}) {
  const { CombatEngine } = loadScript('js/combat/combatEngine.js', options);
  const sprite = { complete: true, naturalWidth: 128 };
  return Object.assign(Object.create(CombatEngine.prototype), {
    W: 844, H: 390, state: 'duel', _charge: 6, _chargeMax: 6,
    bossMaxHp: 200, bossHp: 45, rikuMaxHp: 100, rikuHp: 78, score: 0,
    _streak: 2, _specialFx: 0, _rikuHurtHold: 0, _rikuSwingHold: 0,
    _flash: 0, _freeze: 0, _floaters: [], _lessonBlocks: [{ skill: 'first' }],
    _lessonSolved: 1,
    sprites: Object.fromEntries(['riku-windup', 'riku-strike', 'riku-recover'].map(key => [key, sprite])),
    _burst() { throw new Error('Rice Storm has its own local impact'); },
    _endRound() { throw new Error('Rice Storm cannot skip a guardian round'); },
  });
}

test('Rice Storm preserves the charge, damage, heal and round contract without an arena flash', () => {
  const e = battle();
  const round = { id: 'same' };
  e._round = round;
  assert.equal(e._unleashSpecial(), true);
  assert.equal(e._charge, 0);
  assert.equal(e.score, 176); // (16% of 200 + 2 * 6) * 4
  assert.equal(e.bossHp, 1);
  assert.equal(e._bossHpBeforeStorm, 45);
  assert.equal(e._stormBeforeImpact(), true);
  assert.equal(e._floaters[0].storm, true);
  assert.equal(e.rikuHp, 90);
  assert.equal(e._lessonSolved, 1);
  assert.equal(e._round, round);
  assert.equal(e.state, 'duel');
  assert.equal(e._flash, 0);
  assert.equal(e._bossFlash, 0);
  assert.equal(e._unleashSpecial(), false, 'a duplicate tap cannot fire again');
});

test('Rice Storm uses Riku’s approved wind-up, strike and recovery poses in order', () => {
  const e = battle();
  e._unleashSpecial();
  assert.equal(e._resolveRikuSpriteKey(), 'riku-windup');
  e._specialFx = 50 - 21;
  assert.equal(e._resolveRikuSpriteKey(), 'riku-strike');
  e._specialFx = 50 - 29;
  assert.equal(e._resolveRikuSpriteKey(), 'riku-recover');
  e._specialFx = 0;
  e._rikuSwingHold = 0;
  assert.equal(e._resolveRikuSpriteKey(), 'riku-idle');
});

test('reduced motion uses one pose and a fixed slash with sparse grains', () => {
  const e = battle({ REDUCED_MOTION: true });
  e._unleashSpecial();
  assert.equal(e._bossKnock, 0);
  assert.equal(e._resolveRikuSpriteKey(), 'riku-strike');
  assert.equal(e._stormBeforeImpact(), false);
  e._drawStormCutIn = () => { throw Error('reduced motion must skip camera cut-in'); };
  const snap = () => {
    const ellipses = [];
    const arcs = [];
    const ctx = {
      save() {}, restore() {}, beginPath() {}, fill() {}, moveTo() {},
      ellipse(...pts) { ellipses.push(pts); },
      bezierCurveTo(...pts) { arcs.push(pts); },
    };
    e._drawSpecial(ctx, e._layout());
    return { ellipses, arcs };
  };
  const early = snap();
  assert.equal(early.ellipses.length, 5);
  e._specialFx = 10;
  assert.deepEqual(snap(), early);
});


test('the cinematic clock plays during existing hit-stop, without advancing a phonics round', () => {
  const e = battle();
  e._age = 42;
  e._round = { unchanged: true };
  const original = e._round;
  e._unleashSpecial();
  const frames = e._freeze;
  const remaining = e._specialFx;
  assert.ok(frames > 0);
  for (let i = 0; i < frames; i++) e.update();
  assert.equal(e._freeze, 0);
  assert.equal(e._specialFx, remaining - frames);
  assert.equal(e._age, 42);
  assert.equal(e._round, original);
});

test('a lethal Rice Storm still plays its own dedicated opening before the victory pose', () => {
  const e = battle();
  e.state = 'boss-defeated';
  e.sprites['riku-victory'] = { complete: true, naturalWidth: 128 };
  e._specialFx = 50;
  assert.equal(e._resolveRikuSpriteKey(), 'riku-windup');
  e._specialFx = 0;
  assert.equal(e._resolveRikuSpriteKey(), 'riku-victory');
});
