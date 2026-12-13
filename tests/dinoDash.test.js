'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const { loadScript } = require('./helpers/loadScript');

const { FixedStep } = loadScript('js/core/fixedStep.js', { capture: ['FixedStep'] });
const { Input } = loadScript('js/core/input.js', { capture: ['Input'] });
const D = loadScript('js/game.js', {
  capture: ['Player', 'Obstacle', 'FlappyGame', 'setDashScale', 'GAP_INITIAL', 'PIPE_INTERVAL_STEPS', 'GROUND_H', 'REF_H', 'bestKey', 'soundFlightBank'],
  FixedStep, Input,
  CanvasRenderingContext2D: { prototype: { roundRect() {} } },
  requestAnimationFrame: () => 0,
});

// Highest point of one flap, as a share of the screen height.
function flapShare(H) {
  D.setDashScale(H);
  const p = new D.Player(H / 2, null);
  const y0 = p.y;
  p.jump();
  let top = y0;
  for (let i = 0; i < 60; i++) { p.update(H); top = Math.min(top, p.y); }
  return (y0 - top) / H;
}

test('a flap and a gap are the same share of the screen on any device', () => {
  const sizes = [360, 520, 700, 844, 1180];
  const flaps = sizes.map(flapShare);
  for (const f of flaps) assert.ok(Math.abs(f - flaps[2]) < 0.002, `flap ${flaps.map(x => x.toFixed(3))}`);
  const gaps = sizes.map(H => { D.setDashScale(H); return new D.Obstacle(500, H, H / 2, H * D.GAP_INITIAL / D.REF_H).gap / H; });
  for (const g of gaps) assert.ok(Math.abs(g - gaps[0]) < 1e-9);
});

// A stand-in for the game: real loop and update logic, no canvas.
function bareGame(H = 700) {
  D.setDashScale(H);
  const g = Object.create(D.FlappyGame.prototype);
  const ctx = new Proxy({}, { get: () => () => {} });
  Object.assign(g, {
    ctx, W: 900, H, state: 'playing', score: 0, speed: 2.8, mode: 'classic',
    obstacles: [], particles: [], popAnims: [], rings: [], clouds: [], hills: [],
    ground: { update() {}, draw() {} }, shakeFrames: 0, rng: () => 0.5,
    _clock: new FixedStep(), _lastNow: null, _simSteps: 0, _lastPipeStep: 0, slices: 0,
    audio: { score() {}, jump() {}, hit() {} }, _drawBg() {}, _drawFrame() {}, _isVisible: () => true,
  });
  g.player = new D.Player(H / 2, null);
  return g;
}

test('Dino Dash runs at the same pace on a 40Hz phone and a 144Hz monitor', () => {
  for (const hz of [40, 60, 90, 120, 144]) {
    const g = bareGame();
    let steps = 0;
    g._update = () => { steps++; };
    for (let t = 0; t <= 2000; t += 1000 / hz) g._loop(t);
    assert.ok(Math.abs(steps - 120) <= 2, `${hz}Hz: ${steps} steps in 2s`);
  }
});

test('pipes are spaced in play time, not wall-clock time', () => {
  const g = bareGame();
  g.player.update = () => {};           // hover: only spawning is under test
  for (let i = 0; i < D.PIPE_INTERVAL_STEPS * 3; i++) g._update();
  assert.equal(g.obstacles.length, 3);
});

test('a bamboo bar stops the dino unless a tap reaches it, and slicing scores', () => {
  const H = 700;
  const g = bareGame(H);
  const p = g.player;
  const bar = () => {
    const o = new D.Obstacle(p.x + p.w * 0.7, H, p.y + p.h / 2, 300, true);
    return o;
  };
  // No tap: flying into the bar is a crash.
  const o1 = bar();
  for (let i = 0; i < 20 && !o1.collidesWith(p); i++) o1.update(4);
  assert.ok(o1.collidesWith(p), 'the bar blocks');
  // Tap as it arrives: the swipe cuts it, +1, and the way is open.
  const o2 = bar();
  g.obstacles = [o2];
  p.jump();
  g._checkSlices();
  assert.equal(o2.bar.cut, true);
  assert.equal(g.score, 1);
  assert.equal(g.slices, 1);
  for (let i = 0; i < 40; i++) { o2.update(4); assert.ok(!o2._overlap(p.getBounds(), o2.bar) || o2.bar.cut); }
});

test('no bars before the flapping is learnt', () => {
  const g = bareGame();
  g.rng = () => 0;                      // as bar-happy as the dice allow
  g.player.update = () => {};
  for (let i = 0; i < D.PIPE_INTERVAL_STEPS * 3; i++) g._update();
  assert.ok(g.obstacles.every(o => !o.bar));
});

test('practice keeps wider gaps and does not ramp speed', () => {
  const g = bareGame();
  g.mode = 'practice';
  g.speed = 2.15;
  g.score = 9;
  g._simSteps = D.PIPE_INTERVAL_STEPS;
  g._spawnObstacle();
  assert.ok(g.obstacles[0].gap > D.GAP_INITIAL);
  g.obstacles[0].x = 0;
  g._checkScoring();
  assert.equal(g.score, 10);
  assert.equal(g.speed, 2.15);
});

test('rotation preserves flight geometry, cut bars and score', () => {
  const g = bareGame();
  g.obstacles = [new D.Obstacle(380, 700, 350, 210, true)];
  g.obstacles[0].bar.cut = true;
  g.player.vy = -4;
  g.score = 7;
  g._scaleFlight(0.5);
  assert.equal(g.player.y, 175);
  assert.equal(g.player.vy, -2);
  assert.equal(g.obstacles[0].gap, 105);
  assert.equal(g.obstacles[0].bot.y, 227.5);
  assert.equal(g.obstacles[0].bar.x, g.obstacles[0].x + g.obstacles[0].bar.dx);
  assert.equal(g.obstacles[0].bar.cut, true);
  assert.equal(g.score, 7);
});

test('Sound Flight starts with just the eight warm-up sounds, then adds learnt sounds', () => {
  const { PHONICS_DATA } = loadScript('js/phonicsData.js', { capture: ['PHONICS_DATA'] });
  const newcomer = D.soundFlightBank(null, PHONICS_DATA);
  assert.deepEqual(Array.from(newcomer, x => x.letter), ['s', 'm', 't', 'a', 'e', 'i', 'o', 'u']);
  const progress = { isUnlocked: () => true, getStage: id => id === 11 ? { stars: 1 } : {} };
  const learner = D.soundFlightBank(progress, PHONICS_DATA);
  const stageLetters = new Set(PHONICS_DATA.getStage(11).words.flatMap(w =>
    PHONICS_DATA.getRunnerCoinTiles(w).map(t => t.label)));
  assert.ok(learner.length > newcomer.length);
  for (const entry of learner) {
    assert.ok(newcomer.some(x => x.letter === entry.letter) || stageLetters.has(entry.letter), entry.letter);
  }
});

test('every third Sound Flight pair has two separate, open paths and replays its sound', () => {
  const g = bareGame();
  g.mode = 'sound';
  g._soundBank = [{ letter: 'm', sound: 'm', word: 'map' }, { letter: 's', sound: 's', word: 'sun' }];
  for (let i = 1; i <= 6; i++) {
    g._simSteps = D.PIPE_INTERVAL_STEPS * i;
    g._spawnObstacle();
  }
  assert.deepEqual(Array.from(g.obstacles, o => !!o.soundGate), [false, false, true, false, false, true]);
  const o = g.obstacles[2];
  assert.ok(o.divider.h > 0);
  o.x = g.player.x;
  o.update(0);
  for (const y of o.soundGate.centres) {
    g.player.y = y - g.player.h / 2;
    assert.equal(o.collidesWith(g.player), false, 'both lantern lanes are safe');
  }
  const calls = [];
  g.audio.phoneme = s => calls.push(s);
  g._checkSoundGates();
  g._checkSoundGates();
  g._replaySound();
  const gate = o.soundGate;
  assert.deepEqual(calls, [gate.entries[gate.correct].sound, gate.entries[gate.correct].sound]);
});

test('a correct lantern adds two points; a wrong lantern coaches without a crash', () => {
  for (const correct of [true, false]) {
    const g = bareGame();
    g.mode = 'sound';
    const gate = new D.Obstacle(0, 700, 300, 210);
    gate.setSoundGaps(700, [{ letter: 'm', sound: 'm', word: 'map' }, { letter: 's', sound: 's', word: 'sun' }], 0);
    gate.soundGate.choice = correct ? 0 : 1;
    const calls = [];
    g.audio.phoneme = s => calls.push(s);
    g.obstacles = [gate];
    g._checkScoring();
    g._checkScoring();
    assert.equal(g.score, correct ? 2 : 0);
    assert.equal(g.state, 'playing');
    assert.equal(gate.scored, true);
    assert.deepEqual(calls, correct ? [] : ['m']);
    if (!correct) assert.equal(g._tip.text, 'Listen: /m/ like map');
  }
  assert.equal(new Set(['classic', 'daily', 'sound'].map(D.bestKey)).size, 3);
});

test('Sound Flight lanterns and the centre bamboo scale after rotation', () => {
  const g = bareGame();
  const gate = new D.Obstacle(400, 700, 300, 210);
  gate.setSoundGaps(700, [{ letter: 'm', sound: 'm', word: 'map' }, { letter: 's', sound: 's', word: 'sun' }], 1);
  g.obstacles = [gate];
  const lowerBefore = gate.soundGate.centres[1], dividerBefore = gate.divider.h;
  g._scaleFlight(.5);
  assert.equal(gate.soundGate.centres[1], lowerBefore / 2);
  assert.equal(gate.divider.h, dividerBefore / 2);
});
