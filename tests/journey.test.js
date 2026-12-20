'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const { loadScript } = require('./helpers/loadScript');
const { PHONICS_DATA } = loadScript('js/phonicsData.js', { capture: ['PHONICS_DATA'] });
const { generateRunnerLevel } = loadScript('js/runnerEngine.js', { capture: ['generateRunnerLevel'] });
const { CombatEngine } = loadScript('js/combat/combatEngine.js');

test('all 30 generated routes have a safe start, reachable checkpoint, and complete sound groups', () => {
  for (const stage of PHONICS_DATA.stageList) {
    const level = generateRunnerLevel(stage, 520, {});
    const words = stage.words.slice(0, stage.journey.words);
    assert.equal(level.coins.length, words.reduce((n, w) => n + (w.sight ? 1 : w.phonemes.length), 0), `stage ${stage.id}`);
    assert.ok(level.coins.every(c => c.worldX >= 800));
    assert.ok(level.checkpoint.worldX > 800 && level.checkpoint.worldX < level.flag.worldX);
    assert.ok(level.totalWidth > level.flag.worldX);
    for (const p of [...level.platforms, ...level.movingPlatforms]) assert.ok(Number.isFinite(p.worldX));
  }
});

test('every chapter builds up practice and ends with a longer guardian fight', () => {
  for (const world of PHONICS_DATA.WORLDS) {
    const stages = world.stageIds.map(id => PHONICS_DATA.getStage(id));
    for (let i = 1; i < stages.length; i++) {
      assert.ok(stages[i].journey.words >= stages[i - 1].journey.words);
      assert.ok(stages[i].roundsToWin >= stages[i - 1].roundsToWin);
      assert.ok(stages[i].journey.terrain >= stages[i - 1].journey.terrain);
    }
    assert.ok(stages[4].roundsToWin > stages[0].roundsToWin);
  }
});

test('bamboo introduces fragile platforms after its opening stage', () => {
  const intro = generateRunnerLevel(PHONICS_DATA.getStage(6), 520, {});
  const practice = generateRunnerLevel(PHONICS_DATA.getStage(7), 520, {});
  assert.ok(intro.platforms.every(p => !p.fragile));
  assert.ok(practice.platforms.some(p => p.fragile));
});

test('real combat damage keeps each stage within a bounded answer session', () => {
  for (const stage of PHONICS_DATA.stageList) {
    for (const clean of [true, false]) {
      const e = Object.create(CombatEngine.prototype);
      Object.assign(e, { bossMaxHp: stage.bossHp, bossHp: stage.bossHp, _roundsToWin: stage.roundsToWin,
        _streak: 0, _attemptInRound: clean ? 0 : 1, _pool: null, score: 0, _correctBlends: 0,
        _charge: 0, _chargeMax: 6, _learned: new Set(), stage, audio: null, progress: null });
      e._hit = (_, damage) => { e.bossHp -= damage; };
      e._showBanner = e._say = e._endRound = () => {};
      e._ladder = () => null;
      // Coaching has its own tests; isolate the live damage calculation here.
      const sandbox = loadScript('js/combat/combatEngine.js', { Coach: { praise: () => '' } });
      let rounds = 0;
      while (e.bossHp > 0 && rounds < 30) {
        sandbox.CombatEngine.prototype._completeRound.call(e, {}, stage.words[0], 'first');
        if (clean) e._streak++;
        rounds++;
      }
      assert.ok(rounds >= (stage.isBoss ? 5 : 3) && rounds <= (stage.isBoss ? 17 : 6),
        `stage ${stage.id}: ${rounds} answers`);
    }
  }
});

test('campaign guardian offers each word before repeating, even after misses', () => {
  const engine = Object.create(CombatEngine.prototype);
  Object.assign(engine, {
    _words: ['map', 'cat', 'bat', 'mat'].map(word => ({ word })),
    _wordMisses: new Map([['map', 9]]),
    _wordVisits: new Map(),
    _ladder: () => ({ dueWords: () => ['map'] }),
  });
  const lap = () => Array.from({ length: 4 }, () => {
    const word = engine._pickWord().word;
    assert.notEqual(word, engine._lastWord);
    engine._lastWord = word;
    return word;
  });
  assert.equal(new Set(lap()).size, 4);
  assert.equal(new Set(lap()).size, 4);
});

test('runner sounds give a graded charge and a full collection adds an opening hit', () => {
  for (const [fraction, expectedCharge, expectedHp] of [
    [0, 0, 200], [1 / 3, 1, 200], [2 / 3, 2, 200], [1, 2, 184],
  ]) {
    const engine = Object.assign(Object.create(CombatEngine.prototype), {
      _charge: 0, _chargeMax: 6, bossHp: 200, bossMaxHp: 200,
    });
    engine.applyCoinBonus(fraction);
    assert.equal(engine._charge, expectedCharge);
    assert.equal(engine.bossHp, expectedHp);
  }
});

test('a discovered upper trail grants one charge without answering a word', () => {
  const engine = Object.assign(Object.create(CombatEngine.prototype), {
    _charge: 0, _chargeMax: 6, bossHp: 200, bossMaxHp: 200, _correctBlends: 0,
  });
  engine.applyCoinBonus(0, true);
  assert.equal(engine._charge, 1);
  assert.equal(engine._correctBlends, 0);
  assert.equal(engine.bossHp, 200);
});

test('guardian jump protects the skill count, and Relaxed Mode nudges without damage', () => {
  for (const relaxed of [true, false]) {
    const engine = Object.assign(Object.create(CombatEngine.prototype), {
      relaxed, _age: 100, _lessonSolved: 3, rikuHp: 100, _jumpBtn: {}, canvas: {},
      _hit(who, damage) { assert.equal(who, 'riku'); this.rikuHp -= damage; },
      _nextRound() { this.state = 'primer'; },
    });
    engine._startGuardianWave();
    assert.equal(engine._jumpGuardianWave(), false, 'no jumping before the telegraph');
    engine._age += 60;
    engine._updateGuardianWave();
    assert.equal(engine._jumpBtn.disabled, false);
    engine._age += 300;
    engine._updateGuardianWave();
    assert.equal(engine._lessonSolved, 3);
    if (relaxed) {
      assert.equal(engine.rikuHp, 100);
      assert.ok(engine._rikuKnock < 0);
      assert.equal(engine._jumpGuardianWave(), false);
    } else {
      assert.equal(engine.rikuHp, 88);
      assert.equal(engine._jumpGuardianWave(), false);
    }
    engine._age += 45;
    engine._updateGuardianWave();
    assert.equal(engine._lessonSolved, 3);
    assert.equal(engine.state, 'primer');
  }
});

test('retired Auto-Blend purchases are refunded once without changing other inventory', () => {
  const { ProgressTracker } = loadScript('js/progressTracker.js', { capture: ['ProgressTracker'] });
  const previous = new ProgressTracker();
  previous.data.riceGrains = 50;
  previous.data.inventoryPowerups = { 'pu-autoblend': 2, 'pu-shield': 1 };
  previous._save();
  const migrated = new ProgressTracker();
  assert.equal(migrated.getRiceGrains(), 290);
  assert.equal(migrated.getPowerupCount('pu-shield'), 1);
  assert.equal(migrated.getPowerupCount('pu-autoblend'), 0);
  assert.equal(migrated.buyItem('pu-autoblend'), false);
  assert.equal(new ProgressTracker().getRiceGrains(), 290);
});

test('all campaigns use three boost types and the same split vowel labels as Daily and Endless', () => {
  const D = PHONICS_DATA;
  assert.deepEqual([...new Set(D.stageList.map(s => s.quest.runnerType))].sort(), ['glyph-boots', 'shield-item', 'star']);
  const banks = [D.stageList.flatMap(s => s.words), D.dailySets.flatMap(s => s.wordObjs), D.getEndlessWords(3000)];
  for (const words of banks) {
    const split = words.filter(w => ['hope', 'rope', 'bone'].includes(w.word));
    assert.ok(split.length);
    for (const w of split) {
      assert.deepEqual([...D.tileLabels(w)], [w.word[0], 'o_e', w.word[2]]);
      assert.deepEqual([...D.soundsOf(w)], [w.word[0], 'long_o', w.word[2]]);
      assert.equal(w.phonemes.join(''), w.word);
    }
  }
});
