'use strict';
/**
 * Where a returning player is dropped, and what a shared link may not do.
 */
const test = require('node:test');
const assert = require('node:assert');
const { loadScript } = require('./helpers/loadScript.js');

function tracker(seed = {}) {
  const { ProgressTracker } = loadScript('js/progressTracker.js',
    { capture: ['ProgressTracker'] });
  const t = new ProgressTracker();
  for (const [id, patch] of Object.entries(seed)) {
    Object.assign(t.getStage(Number(id)), patch);
  }
  return t;
}

test('a brand new player is dropped on stage 1', () => {
  assert.strictEqual(tracker().nextStageId(30), 1);
});

test('a returning player is dropped on their first uncleared stage', () => {
  const t = tracker({ 1: { unlocked: true, stars: 3 }, 2: { unlocked: true, stars: 2 },
                      3: { unlocked: true, stars: 0 } });
  assert.strictEqual(t.nextStageId(30), 3);
});

test('a player who has cleared everything unlocked lands on the last one', () => {
  const t = tracker({ 1: { unlocked: true, stars: 3 }, 2: { unlocked: true, stars: 1 } });
  assert.strictEqual(t.nextStageId(30), 2, 'not stage 3, which is still locked');
});

test('the drop-in stage is never a locked stage', () => {
  // PLAY launches this directly, so a locked answer would dead-end the button.
  for (const seed of [{}, { 1: { unlocked: true, stars: 3 } },
                      { 1: { unlocked: true, stars: 3 }, 2: { unlocked: true, stars: 3 } }]) {
    const t = tracker(seed);
    assert.ok(t.isUnlocked(t.nextStageId(30)));
  }
});

test('a shared link cannot hand out progress', () => {
  // Deep links play a locked stage as a preview so the link lands on what was
  // shared. The rule that makes that safe: a preview grants nothing. This
  // pins the guard that enforces it.
  const fs = require('fs');
  const path = require('path');
  const { ROOT } = require('./helpers/loadScript.js');
  const src = fs.readFileSync(path.join(ROOT, 'js/slashGame.js'), 'utf8');

  assert.match(src, /if \(!this\._previewStage\) this\.progress\.completeStage\(/,
    'completeStage must be gated on not being a preview');
  assert.match(src, /_launchStage\(wanted, \{ preview: true \}\)/,
    'a locked deep-link target must launch as a preview');
  assert.match(src, /this\._previewStage = !!opts\.preview;/,
    '_launchStage must set the preview flag from its options');
});

 test('clearing a stage with no stars still moves the next adventure forward', () => {
  const t = tracker({ 1: { unlocked: true, stars: 0, completedAt: 123 }, 2: { unlocked: true, stars: 0 } });
  assert.strictEqual(t.nextStageId(30), 2);
});

test('a story scroll pays once, after a real stage clear', () => {
  const t = tracker();
  const before = t.getRiceGrains();
  assert.equal(t.completeStoryScroll(5), false);
  t.getStage(5).completedAt = 123;
  assert.equal(t.completeStoryScroll(5), true);
  assert.equal(t.completeStoryScroll(5), false);
  assert.equal(t.getRiceGrains() - before, 50);
});

test('guided success can earn game credit without being recorded as mastery', () => {
  const t = tracker();
  for (let i = 0; i < 3; i++) t.recordBlend(1, 'cat', true, true, ['c','a','t'], { independent: false });
  assert.equal(t.getStage(1).correctBlends, 3);
  assert.deepEqual(Array.from(t.getMasteredWords(1)), []);
  t.recordBlend(1, 'cat', true, true, ['c','a','t'], { independent: true });
  assert.deepEqual(Array.from(t.getMasteredWords(1)), []);
  t.recordBlend(1, 'cat', true, true, ['c','a','t'], { independent: true });
  assert.deepEqual(Array.from(t.getMasteredWords(1)), ['cat']);
});

test('sky trail and guardian rewards survive refresh and cannot be bought', () => {
  const { ProgressTracker } = loadScript('js/progressTracker.js', { capture: ['ProgressTracker'] });
  const p = new ProgressTracker();
  p.addRiceGrains(9999);
  for (const item of ['hat-sakura','hat-night','sword-jade','sword-solar']) {
    assert.equal(p.buyItem(item), false);
    assert.equal(p.ownsItem(item), false);
  }
  assert.equal(p.recordSkyTrail(1), false);
  for (const id of [1,6,11]) {
    p.completeStage(id, 50);
    assert.ok(p.recordSkyTrail(id));
    assert.equal(p.recordSkyTrail(id), false);
    assert.equal(p.ownsItem('hat-night'), id === 11);
  }
  p.completeStage(10, 100);
  p.equip('hat','hat-night');
  p.equip('sword','sword-jade');
  const reloaded = new ProgressTracker();
  assert.equal(reloaded.getEquipped().hat,'hat-night');
  assert.equal(reloaded.getEquipped().sword,'sword-jade');
  assert.equal(reloaded.ownsItem('sword-solar'), false);
  reloaded.completeStage(30, 100);
  assert.ok(reloaded.ownsItem('sword-solar'));
});

test('target sounds transfer across words without changing the fixed review order or mastery', () => {
  const p = tracker();
  const { PHONICS_DATA } = loadScript('js/phonicsData.js');
  const rng = Object.create(Math);
  rng.random = () => .60;
  const { CombatEngine } = loadScript('js/combat/combatEngine.js', { PHONICS_DATA, Math:rng });
  const e = Object.assign(Object.create(CombatEngine.prototype), {
    progress:p, stage:{ activities:['first'] }, _wordVisits:new Map(), _wordMisses:new Map(),
  });
  const words = ['ship','chip'].map(name => PHONICS_DATA.getStage(13).words.find(w => w.word === name));
  assert.equal(e._pickWord(words).word, 'chip');
  e._wordVisits.clear();
  const shop = PHONICS_DATA.getStage(13).words.find(w => w.word === 'shop');
  p.recordSoundPractice(e._practiceKey(shop, 'first'), false);
  assert.equal(e._pickWord(words).word, 'ship');
  assert.equal(e._pickWord(words).word, 'chip');
  assert.equal(p.soundPriority('o'), 0);
  assert.equal(p.soundPriority('p'), 0);
  p.recordSoundPractice('sh', true);
  assert.equal(p.soundPriority('sh'), 1);
  assert.equal(Object.keys(p.getPhonemeStats()).length, 0);
  e._pool = [words[1],words[0]];
  assert.equal(e._pickWord(words).word, 'chip');
  assert.equal(e._practiceKey(PHONICS_DATA.getStage(16).words[0], 'vowel-pattern'), 'long_a');
});
