'use strict';
/**
 * Combat patterns.
 *
 * The rebuild exists because the old battle's nine "mini-games" all reduced
 * to `{ answer, options }` — same physical action for every skill. These
 * tests protect the two things that fix: that each pattern has a genuinely
 * different verb, and that every word in the curriculum can still be played.
 */
const test = require('node:test');
const assert = require('node:assert');
const P = require('../js/combat/patterns.js');
const { loadScript } = require('./helpers/loadScript.js');

const { PHONICS_DATA } = loadScript('js/phonicsData.js', { capture: ['PHONICS_DATA'] });

const ENV = {
  W: 900, H: 520, relaxed: true, phase: 1, age: 0, floorY: 406,
  field: { x: 144, y: 125, w: 522, h: 177 },
};
const skillsOf = stage =>
  (stage.activities && stage.activities.length ? stage.activities : ['oral-blend']);

test('every word in every stage can build a playable round', () => {
  const failures = [];
  for (const stage of PHONICS_DATA.stageList) {
    for (const w of stage.words) {
      const built = P.build(skillsOf(stage), w, { words: stage.words, stage, phase: 1 });
      if (!built) failures.push(`stage ${stage.id} "${w.word}"`);
    }
  }
  assert.deepStrictEqual(failures, [], failures.join('\n'));
});

test('every round can be played through to completion', () => {
  // A round that cannot be finished is a soft-lock: the boss never takes
  // damage and the child cannot leave.
  const stuck = [];
  for (const stage of PHONICS_DATA.stageList) {
    for (const w of stage.words) {
      const { pattern, round } = P.build(skillsOf(stage), w,
        { words: stage.words, stage, phase: 1 });
      for (let i = 0; i < 3; i++) pattern.update(round, 1 / 60, { ...ENV, age: i });

      let done = false;
      for (let guard = 0; guard < 40 && !done; guard++) {
        const targets = pattern.targets(round);
        let acted = false;
        for (const t of targets) {
          const r = pattern.resolve(round, t.id);
          if (r && r.correct) { acted = true; done = !!r.complete; break; }
        }
        const ev = pattern.update(round, 1 / 60, ENV) || {};
        if (ev.complete) done = true;
        if (!acted && !targets.length && !ev.complete) break;
        if (!acted && targets.length) break;
      }
      if (!done) stuck.push(`${pattern.id} — stage ${stage.id} "${w.word}"`);
    }
  }
  assert.deepStrictEqual(stuck, [], stuck.join('\n'));
});

test('Blade Rush requires blend order, not just the right sounds', () => {
  const word = { word: 'cat', phonemes: ['c', 'a', 't'] };
  const round = P.bladeRush.build(word, { phase: 1 });
  P.bladeRush.update(round, 1 / 60, ENV);

  const last = round.runes.find(r => r.idx === 2);
  assert.strictEqual(P.bladeRush.resolve(round, last.id).correct, false,
    'jumping to the final sound must not count');

  const first = round.runes.find(r => r.idx === 0);
  assert.strictEqual(P.bladeRush.resolve(round, first.id).correct, true);
});

test('Sound Cleave refuses a cut inside a digraph', () => {
  const word = { word: 'ship', phonemes: ['sh', 'i', 'p'] };
  const round = P.soundCleave.build(word, {});
  assert.deepStrictEqual(round.boundaries, [2, 3]);
  assert.strictEqual(P.soundCleave.resolve(round, 'g1').correct, false,
    'cutting between s and h splits one sound in two');
  assert.strictEqual(P.soundCleave.resolve(round, 'g2').correct, true);
});

test('Sound Cleave declines words whose sounds do not spell them', () => {
  // "to" is /t/ + /oo/. There is no letter boundary to cut at, so the
  // mechanic would be asking for something impossible.
  assert.strictEqual(
    P.soundCleave.canBuild({ word: 'to', phonemes: ['t', 'oo'] }, {}), false);
  assert.strictEqual(
    P.soundCleave.canBuild({ word: 'ship', phonemes: ['sh', 'i', 'p'] }, {}), true);
});

test('Sound Strike answers depend on the position asked for', () => {
  const word = { word: 'cat', phonemes: ['c', 'a', 't'] };
  for (const [which, idx] of [['first', 0], ['middle', 1], ['last', 2]]) {
    const round = P.soundStrike.build(word, { which, phase: 1 });
    assert.strictEqual(round.answerIdx, idx, which);
  }
});

test('Sound Strike will not ask for a middle sound that does not exist', () => {
  const two = { word: 'at', phonemes: ['a', 't'] };
  assert.strictEqual(P.soundStrike.canBuild(two, { which: 'middle' }), false);
  assert.strictEqual(P.soundStrike.canBuild(two, { which: 'first' }), true);
});

test('Echo Duel makes inaction a correct, required response', () => {
  // This is the clearest proof the patterns are not a re-skinned button grid:
  // letting a non-rhyme pass is how you answer it.
  const words = [
    { word: 'cat', phonemes: ['c', 'a', 't'] },
    { word: 'bat', phonemes: ['b', 'a', 't'] },
    { word: 'dog', phonemes: ['d', 'o', 'g'] },
  ];
  const round = P.echoDuel.build(words[0], { words, phase: 1 });
  const nonRhyme = round.stones.find(s => !s.rhymes);
  assert.ok(nonRhyme, 'a non-rhyme must be present to be let through');
  assert.strictEqual(P.echoDuel.resolve(round, nonRhyme.id).correct, false,
    'slashing a non-rhyme is the mistake the pattern exists to surface');
});

test('Echo Duel counts a rhyme that reaches the player as a hit taken', () => {
  const words = [
    { word: 'cat', phonemes: ['c', 'a', 't'] },
    { word: 'bat', phonemes: ['b', 'a', 't'] },
    { word: 'dog', phonemes: ['d', 'o', 'g'] },
  ];
  const round = P.echoDuel.build(words[0], { words, phase: 1 });
  const env = { ...ENV, relaxed: false };
  let breached = false;
  for (let i = 0; i < 5000 && !breached; i++) {
    const ev = P.echoDuel.update(round, 1 / 60, env) || {};
    if (ev.breached) breached = true;
    if (ev.complete) break;
  }
  assert.ok(breached, 'an unslashed rhyme must eventually get through');
});

test('relaxed mode never lets the clock take a round away', () => {
  // Relaxed is the default for new readers. Nothing may advance on them.
  const word = { word: 'cat', phonemes: ['c', 'a', 't'] };
  const round = P.bladeRush.build(word, { phase: 1 });
  for (let i = 0; i < 2000; i++) {
    const ev = P.bladeRush.update(round, 1 / 60, { ...ENV, relaxed: true, age: i }) || {};
    assert.ok(!ev.breached, 'relaxed mode must never breach');
  }
});

test('each pattern implements the whole engine contract', () => {
  const required = ['id', 'title', 'howTo', 'skills', 'canBuild', 'build', 'skill',
                    'instruction', 'targets', 'hitTest', 'resolve', 'update', 'draw'];
  for (const pattern of P.ALL) {
    for (const key of required) {
      assert.ok(pattern[key] !== undefined, `${pattern.id} is missing ${key}`);
    }
    assert.ok(Array.isArray(pattern.skills) && pattern.skills.length,
      `${pattern.id} must declare the skills it plays`);
    // The primer is the only teaching a child gets for a new verb, so it has
    // to describe the action, not the topic.
    assert.ok(pattern.howTo.length > 30, `${pattern.id} needs a usable how-to`);
  }
});

test('every curriculum activity maps to a pattern', () => {
  const declared = new Set();
  for (const stage of PHONICS_DATA.stageList) for (const a of skillsOf(stage)) declared.add(a);
  const unmapped = [...declared].filter(a => !P.BY_SKILL[a]);
  assert.deepStrictEqual(unmapped, [],
    `activities with no mechanic: ${unmapped.join(', ')}`);
});

test('the skills actually spread across different mechanics', () => {
  // The failure being guarded against is the original one: many modes, one
  // play pattern. If everything collapsed onto a single pattern again, this
  // is where it would show.
  const used = new Set();
  for (const stage of PHONICS_DATA.stageList) {
    for (const w of stage.words) {
      const built = P.build(skillsOf(stage), w, { words: stage.words, stage, phase: 1 });
      if (built) used.add(built.pattern.id);
    }
  }
  assert.ok(used.size >= 4,
    `expected the campaign to exercise several mechanics, saw: ${[...used].join(', ')}`);
});

test('a letter-sound question plays the sound, and the answer is not always the middle', () => {
  // Reported from play: the prompt said "letter-sound sound" and only the
  // middle letter counted. The question must say what to find, and the
  // right answer must be wherever that sound is.
  const word = { word: 'map', phonemes: ['m', 'a', 'p'] };
  const seen = new Set();
  for (const r of [0, 0.4, 0.9]) {
    const round = P.soundStrike.build(word, { which: 'letter-sound', phase: 1, rng: () => r });
    const ph = round.phonemes[round.answerIdx];
    assert.equal(P.soundStrike.instruction(round), 'Which letter makes this sound?');
    const heard = [];
    P.soundStrike.speak(round, { playPhoneme: sound => heard.push(sound) });
    assert.deepEqual(heard, [ph]);
    assert.doesNotMatch(P.soundStrike.instruction(round), /letter-sound/);
    // Striking that letter is right; striking the middle when it is not asked is wrong.
    const hit = round.runes.find(t => t.ph === ph);
    assert.strictEqual(P.soundStrike.resolve(round, hit.id).correct, true);
    for (const t of round.runes.filter(t => t.ph !== ph)) {
      assert.strictEqual(P.soundStrike.resolve(round, t.id).correct, false);
    }
    seen.add(round.answerIdx);
  }
  assert.strictEqual(seen.size, 3, 'first, middle and last can all be asked');
  // The sound itself is what is spoken, not the whole word.
  const round = P.soundStrike.build(word, { which: 'letter-sound', phase: 1, rng: () => 0 });
  const said = [];
  P.soundStrike.speak(round, { playPhoneme: p => said.push(['ph', p]), playWord: w => said.push(['w', w]) });
  assert.deepStrictEqual(said, [['ph', 'm']]);
});

test('a letter-sound question never asks for a sound the word has twice', () => {
  const word = { word: 'pop', phonemes: ['p', 'o', 'p'] };
  for (const r of [0, 0.5, 0.99]) {
    const round = P.soundStrike.build(word, { which: 'letter-sound', phase: 1, rng: () => r });
    assert.strictEqual(round.phonemes[round.answerIdx], 'o');
  }
  assert.strictEqual(P.soundStrike.canBuild({ word: 'aa', phonemes: ['a', 'a'] }, { which: 'letter-sound' }), false);
});

test('every curriculum word on a letter-sound stage gets an unambiguous question', () => {
  for (const stage of PHONICS_DATA.stageList.filter(s => (s.activities || []).includes('letter-sound'))) {
    for (const w of stage.words) {
      if (!P.soundStrike.canBuild(w, { which: 'letter-sound' })) continue; // falls back to another activity
      const round = P.soundStrike.build(w, { which: 'letter-sound', phase: 1 });
      const ph = round.phonemes[round.answerIdx];
      assert.strictEqual(round.phonemes.filter(p => p === ph).length, 1, `${stage.name}: ${w.word}`);
    }
  }
});

test('campaign can lead with the named skill and skips Flash Guard for regular words', () => {
  const first = PHONICS_DATA.getStage(1);
  const opened = P.build(skillsOf(first), first.words[0], { words: first.words, orderedSkills: true });
  assert.equal(opened.activity, 'first');
  assert.equal(opened.pattern.id, 'sound-strike');

  const mixed = PHONICS_DATA.getStage(25);
  const sight = mixed.words.find(w => w.sight);
  const regular = mixed.words.find(w => w.word === 'ball');
  assert.equal(P.build(skillsOf(mixed), sight, { words: mixed.words, orderedSkills: true }).pattern.id, 'flash-guard');
  assert.equal(P.build(skillsOf(mixed), regular, { words: mixed.words, orderedSkills: true }).pattern.id, 'echo-duel');
});

test('print blending shows sounds left-to-right and the hear cue plays the next sound', () => {
  const w = { word: 'cat', phonemes: ['c', 'a', 't'] };
  const round = P.bladeRush.build(w, { which: 'blend', phase: 1 });
  assert.deepEqual(round.runes.map(r => r.slot), [0, 1, 2]);
  assert.equal(round.skill, 'blend');
  const heard = [];
  const audio = { playPhoneme: p => heard.push(p) };
  P.bladeRush.speak(round, audio);
  P.bladeRush.resolve(round, 'r0');
  P.bladeRush.speak(round, audio);
  assert.deepEqual(heard, ['c', 'a']);
  assert.ok(!P.bladeRush.instruction(round).includes('cat'));
});

test('portrait sound choices do not overlap and offer a repeated sound only once', () => {
  const w = { word: 'pop', phonemes: ['p', 'o', 'p'] };
  const round = P.soundStrike.build(w, { which: 'last', phase: 1 });
  assert.equal(round.runes.filter(r => r.ph === 'p').length, 1);
  const env = { ...ENV, W: 390, H: 844, field: { x: 62, y: 203, w: 226, h: 287 } };
  P.soundStrike.update(round, 1 / 60, env);
  const b = round.runes.find(t => t.ph === 'p');
  const a = round.runes.find(t => t !== b);
  const radius = P.soundStrike._portraitRadius(env);
  assert.ok(Math.abs(a.x - b.x) > radius * 2);
  assert.equal(P.soundStrike.hitTest(round, b.x, b.y, env), b.id);
  assert.ok(P.soundStrike.resolve(round, b.id).correct);
});

test('a missed rhyme cannot be counted as a correct answer by waiting', () => {
  const stage = PHONICS_DATA.getStage(3);
  const round = P.echoDuel.build(stage.words[0], { words: stage.words, stage: { ...stage, guidedSoundChoices: false }, relaxed: false, phase: 1 });
  let misses = 0;
  for (let i = 0; i < 900; i++) {
    const ev = P.echoDuel.update(round, 1 / 60, { ...ENV, relaxed: false });
    if (ev.breached) misses++;
    assert.ok(!ev.complete);
  }
  assert.ok(misses > 0);
  assert.equal(round.got, 0);
  const calm = P.echoDuel.build(stage.words[0], { words: stage.words, stage, relaxed: true, phase: 1 });
  for (let i = 0; i < 900; i++) assert.ok(!P.echoDuel.update(calm, 1 / 60, ENV).breached);
  assert.ok(calm.stones.every(s => s.alive));
});

test('World 1 gives spoken prompts with shuffled letters and visible rhyme words', () => {
  const stage = PHONICS_DATA.getStage(1);
  const round = P.soundStrike.build(stage.words[0], { stage, which: 'first', phase: 1 });
  assert.ok(round.guidedChoices);
  const rendered = [];
  const gradient = { addColorStop() {} };
  const ctx = new Proxy({
    createLinearGradient: () => gradient,
    measureText: s => ({ width: s.length * 8 }),
    fillText: s => rendered.push(s),
  }, { get: (o, prop) => o[prop] ?? (() => {}) });
  P.soundStrike.update(round, 1 / 60, ENV);
  P.soundStrike.draw(round, ctx, ENV);
  assert.deepEqual(rendered.slice(0, -1).sort(), [...new Set(round.phonemes)].sort());
  const spoken = [];
  P.soundStrike.speak(round, { playWord: word => spoken.push(word) });
  assert.deepEqual(spoken, [round.word.word]);
  assert.ok(!P.soundStrike.instruction(round).includes(round.word.word));
  const slots = new Set();
  for (let i = 0; i < 48; i++) {
    const trial = P.soundStrike.build(stage.words[0], { stage, which: 'first', phase: 1 });
    slots.add(trial.runes.findIndex(r => r.idx === trial.answerIdx));
  }
  assert.ok(slots.size > 1, 'the correct letter is not always in the same slot');
  const rhyme = PHONICS_DATA.getStage(3);
  const echo = P.echoDuel.build(rhyme.words[0], { stage: rhyme, words: rhyme.words, phase: 1 });
  assert.ok(echo.calmChoices);
  assert.ok(P.echoDuel.instruction(echo).includes(echo.word.word));
  rendered.length = 0;
  P.echoDuel.update(echo, 1 / 60, ENV);
  P.echoDuel.draw(echo, ctx, ENV);
  assert.deepEqual(rendered.slice(0, -1), echo.stones.map(tile => tile.word));
});
