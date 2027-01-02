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
  e._specialFx = 28;
  assert.equal(e._resolveRikuSpriteKey(), 'riku-strike');
  e._specialFx = 12;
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

test('the signature portrait is clipped outside the answer field and does not flip Riku', () => {
  for (const [W, H] of [[390, 844], [844, 390]]) {
    const e = Object.assign(battle(), { W, H });
    const L = e._layout();
    const clips = [];
    const labels = [];
    let pose;
    const ctx = {
      save() {}, restore() {}, beginPath() {}, fill() {}, moveTo() {},
      lineTo() {}, closePath() {}, clip() {}, stroke() {}, fillRect() {},
      rect(...opts) { clips.push(opts); }, fillText(...label) { labels.push(label); },
    };
    e._drawFighter = (_ctx, _spot, sprite) => { pose = sprite; };
    assert.equal(e._drawStormPortrait(ctx, L, { text: 'RICE STORM!', color: '#FE8' }, 1), true);
    assert.equal(pose, e.sprites['riku-windup']);
    assert.equal(labels[0][0], 'RICE STORM!');
    assert.ok(clips[0][1] > L.field.y + L.field.h, 'portrait starts below the answer field');
  }
});

test('reduced motion retains the plain badge and never draws the portrait', () => {
  const e = battle({ REDUCED_MOTION: true });
  e._unleashSpecial();
  e._drawStormPortrait = () => { throw new Error('motion art should be skipped'); };
  const labels = [];
  const ctx = {
    save() {}, restore() {}, translate() {}, beginPath() {}, fill() {},
    moveTo() {}, lineTo() {}, closePath() {}, stroke() {},
    fillText(text) { labels.push(text); },
  };
  e._drawBanner(ctx, e._layout());
  assert.deepEqual(labels, ['RICE STORM!']);
});

test('the optional studio portrait advances six authored frames without mirroring or covering answers', () => {
  for (const [W,H] of [[390,844],[844,390]]) {
    const e=Object.assign(battle(),{W,H});
    const L=e._layout();
    const studio={complete:true,naturalWidth:1152,naturalHeight:192};
    e.sprites['riku-studio-storm']=studio;
    const draws=[],clips=[];
    const ctx={
      save(){},restore(){},beginPath(){},fill(){},moveTo(){},lineTo(){},closePath(){},
      clip(){},stroke(){},fillRect(){},fillText(){},
      rect(...a){clips.push(a);},drawImage(...a){draws.push(a);},
    };
    e._drawFighter=()=>{throw Error('studio frame should be used');};
    for(const age of [0,5,10,15,20,25,55]){
      assert.equal(e._drawStormPortrait(ctx,L,{text:'RICE STORM!',color:'#FE8',age},1),true);
    }
    assert.deepEqual(draws.map(a=>a[1]),[0,192,384,576,768,960,960]);
    assert.ok(draws.every(a=>a[3]===192&&a[4]===192&&a[7]>0&&a[8]>0));
    assert.ok(clips.every(a=>a[1]>L.field.y+L.field.h));
  }
});
