'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const { loadScript } = require('./helpers/loadScript');

function tracker(saved) {
  const extra = {};
  const { ProgressTracker, localStorage } = loadScript('js/progressTracker.js', {
    capture: ['ProgressTracker', 'localStorage'],
    ...extra,
  });
  if (saved) localStorage.setItem('samurice_progress_v3', JSON.stringify(saved));
  return new ProgressTracker();
}

test('a Dino Dash game is not an Endless run', () => {
  const t = tracker();
  t.recordEndlessRun(3000, 100, 4);
  t.recordDinoDashRun(50, 'classic');
  assert.equal(t.getEndlessBestDist(), 100, 'Endless best untouched');
  assert.equal(t.getEndlessHighScore(), 3000);
  assert.equal(t.getRecordBook().length, 1, 'only the Endless run is in its book');
  assert.equal(t.getDinoDashBest('classic'), 50);
  assert.ok(!t.data.achievements.includes('dist-500'), 'no distance achievement from pipes');
});

test('Classic and Daily keep separate Dino Dash bests', () => {
  const t = tracker();
  t.recordDinoDashRun(12, 'daily');
  t.recordDinoDashRun(7, 'classic');
  assert.equal(t.getDinoDashBest('daily'), 12);
  assert.equal(t.getDinoDashBest('classic'), 7);
});

test('an old save has its Dino Dash games moved out of the Endless records, nothing else lost', () => {
  const t0 = tracker();
  const save = JSON.parse(JSON.stringify(t0.data));
  delete save.recordsSplitV1; delete save.dinoDash;
  Object.assign(save, {
    riceGrains: 321, endlessHighScore: 4100, endlessBestDist: 600, endlessTotalRuns: 3,
    totalRunDistance: 740, achievements: ['dist-500', 'first-blend'],
    runLog: [
      { name: 'Ana', score: 4100, dist: 140, combo: 6, at: '2026-11-01' },   // Endless
      { name: 'Ana', score: 60, dist: 600, combo: 0, at: '2026-11-02' },     // Dino Dash, filed as 600m
      { name: 'Ana', score: 2900, dist: 0, combo: 0, at: '2026-11-03' },     // Endless, died at the start
    ],
  });
  const t = tracker(save);
  assert.equal(JSON.stringify(t.getRecordBook().map(r => r.score)), '[4100,2900]');
  assert.equal(t.getEndlessBestDist(), 140, 'best distance was the Dino Dash one: repaired');
  assert.equal(t.getEndlessHighScore(), 4100, 'already right: unchanged');
  assert.equal(t.getDinoDashBest('classic'), 60);
  assert.equal(t.data.totalRunDistance, 140);
  assert.equal(t.data.riceGrains, 321, 'rice kept');
  assert.ok(t.data.achievements.includes('dist-500'), 'earned achievements are not taken back');
  // and it runs once
  t.recordEndlessRun(10, 1, 0);
  const again = tracker(t.data);
  assert.equal(again.getRecordBook().length, 3);
});

test('a word built by the auto-blend power-up is not recorded as the child blending it', () => {
  const { SlashGame } = loadScript('js/slashGame.js', {
    capture: ['SlashGame'],
    document: { getElementById: () => null, addEventListener() {}, querySelector: () => null },
  });
  const t = tracker();
  const combos = [];
  const runner = {
    _perfectBlends: 0,
    addCombo: (p) => combos.push(p ? 'perfect' : 'good'), breakCombo: () => combos.push('break'),
    resumeAfterBattle() {},
  };
  let pauseVisible = false;
  const game = { progress: t, endlessRunner: runner, _showPauseBtn: () => { pauseVisible = true; }, endlessBattle: { word: { word: 'cat', phonemes: ['c', 'a', 't'] } } };
  SlashGame.prototype._onEndlessBattleDone.call(game, 'assisted', 1.2);
  assert.equal(t.data.totalWordsBlended || 0, 0);
  assert.equal(t.data.totalPerfectBlends || 0, 0);
  assert.equal(combos.length, 0, 'no combo either way');
  assert.equal(game.state, 'endless-runner', 'and the run goes on');
  assert.ok(pauseVisible, 'running pause control restored');

  game.endlessBattle = { word: { word: 'cat' } };
  SlashGame.prototype._onEndlessBattleDone.call(game, 'perfect', 1.2);
  assert.equal(t.data.totalWordsBlended, 1, 'a real blend still counts');
});

test('the third star needs a full trail and sound accuracy together, and best stars survive retries', () => {
  const t = tracker();
  t.completeStage(1, 40, { accuracy: 1, finished: false, coinShare: 0 });
  assert.equal(t.getStars(1), 2);
  t.completeStage(1, 50, { accuracy: 1, finished: true, coinShare: 0.3 });
  assert.equal(t.getStars(1), 2);
  t.completeStage(1, 55, { accuracy: 0.89, finished: true, coinShare: 1 });
  assert.equal(t.getStars(1), 2);
  t.completeStage(1, 60, { accuracy: 0.9, finished: true, coinShare: 1 / 3 });
  assert.equal(t.getStars(1), 3);
  const restored = tracker(t.data);
  restored.completeStage(1, 0, { accuracy: 0.4, finished: false, coinShare: 0 });
  assert.equal(restored.getStars(1), 3);
});
