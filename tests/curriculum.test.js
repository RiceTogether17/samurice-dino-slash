'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const { loadScript } = require('./helpers/loadScript');
const { PHONICS_DATA } = loadScript('js/phonicsData.js', { capture: ['PHONICS_DATA'] });

test('a guardian only tests what its world taught first', () => {
  // World 1's guardian tests first, last, middle and rhyme; until stage 4
  // became Middle Sound Trail, nothing before it taught middle sounds.
  const worlds = [...new Set(PHONICS_DATA.stageList.map(s => s.world))];
  for (const w of worlds) {
    const stages = PHONICS_DATA.stageList.filter(s => s.world === w);
    const guardian = stages[stages.length - 1];
 // Taught anywhere earlier in the game: a later guardian may review old skills.
    const earlier = PHONICS_DATA.stageList.filter(s => s.id < guardian.id);
    const taught = new Set(earlier.flatMap(s => s.activities || []));
    const untaught = (guardian.activities || []).filter(a => !taught.has(a));
    assert.equal(untaught.length, 0, `world ${w}: "${guardian.name}" tests ${untaught.join(', ')} before teaching it`);
  }
});

test('World 1 runs first, last, rhyme, middle, then the guardian', () => {
  const lead = PHONICS_DATA.stageList.slice(0, 4).map(s => s.activities[0] === 'oral-blend' ? s.activities[1] : s.activities[0]);
  assert.equal(JSON.stringify(lead), JSON.stringify(['first', 'last', 'rhyme', 'middle']));
  assert.equal(PHONICS_DATA.getStage(4).name, 'Middle Sound Trail');
});

const fs = require('node:fs');
const recorded = new Set(fs.readdirSync('assets/audio/phonemes').map(f => f.replace(/\.mp3$/, '')));
const D = PHONICS_DATA;

test('a long vowel sounds long: magic-e and vowel teams use the long recordings', () => {
  const by = word => D.stageList.flatMap(s => s.words).find(w => w.word === word);
  assert.equal(JSON.stringify(D.soundsOf(by('cake'))), '["c","long_a","k"]', 'cake: c · /ā/ · k (silent e)');
  assert.equal(JSON.stringify(D.soundsOf(by('bike'))), '["b","long_i","k"]');
  assert.equal(JSON.stringify(D.soundsOf(by('rose'))), '["r","long_o","z"]', 'the s in rose says /z/');
  assert.equal(JSON.stringify(D.soundsOf(by('rain'))), '["r","long_a","n"]');
  assert.equal(JSON.stringify(D.soundsOf(by('play'))), '["pl","long_a"]');
  assert.equal(JSON.stringify(D.soundsOf(by('boat'))), '["b","long_o","t"]');
  assert.equal(JSON.stringify(D.soundsOf(by('light'))), '["l","long_i","t"]');
  // Short-vowel words and irregular sight words are left alone.
  assert.equal(JSON.stringify(D.soundsOf(by('ship'))), '["sh","i","p"]');
  assert.equal(JSON.stringify(D.soundsOf(by('come'))), '["c","o","me"]', 'come is a sight word, not magic-e');
  assert.equal(JSON.stringify(D.soundsOf(by('said'))), '["s","ai","d"]', 'said is a sight word');
});

test('every sound in the long-vowel world has a recording (or a spoken fallback for oo)', () => {
  for (const s of D.stageList.filter(st => st.world === 4)) {
    for (const w of s.words) {
      D.soundsOf(w).forEach((snd, i) => {
        const ok = recorded.has(snd) || snd === 'oo' || /^[a-z]{2,3}$/.test(snd) && /^(?:[bcdfghjklmnpqrstvwxyz]+)$/.test(snd);
        assert.ok(ok, `stage ${s.id} "${w.word}" tile ${w.phonemes[i]} plays "${snd}", which has no recording`);
      });
    }
  }
});

test('every guardian in the game looks different', () => {
  const src = fs.readFileSync('js/slashGame.js', 'utf8');
  const spriteKeys = new Set([...src.matchAll(/^\s*'([a-z0-9-]+)':\s*'assets\//gm)].map(m => m[1]));
  const tints = new Set([...src.slice(src.indexOf('const BOSS_TINTS')).matchAll(/^\s{2}(\w+):\s*'/gm)].map(m => m[1]));
  const files = D.stageList.map(s => s.bossFile);
  const dupes = files.filter((f, i) => files.indexOf(f) !== i);
  assert.equal(dupes.length, 0, `stages share boss art: ${[...new Set(dupes)].join(', ')}`);
  for (const s of D.stageList) {
    const [base, tint] = s.bossFile.split('~');
    assert.ok(spriteKeys.has(base), `stage ${s.id} boss art "${base}" is not loaded`);
    if (tint) assert.ok(tints.has(tint), `stage ${s.id} tint "${tint}" is not defined`);
  }
});

test('the eight early practice stages stick to one activity, with paired CVC word lists', () => {
  const activities = D.stageList.filter(s => s.world <= 2 && !s.isBoss).map(s => s.activities.join(','));
  assert.deepEqual(Array.from(activities), ['first', 'last', 'rhyme', 'middle', 'blend', 'segment-it', 'blend', 'segment-it']);
  for (const id of [6, 8]) {
    const words = s => D.getStage(s).words.filter(w => !w.reviewOnly).map(w => w.word).join(',');
    assert.equal(words(id), words(id + 1));
  }
});

test('all 24 practice stages have one playable skill, never a silent fallback', () => {
  const patterns = require('../js/combat/patterns.js');
  const stages = D.stageList.filter(s => !s.isBoss);
  assert.equal(stages.length, 24);
  for (const s of stages) {
    assert.equal(s.activities.length, 1, s.name);
    assert.ok(s.focusedLesson, s.name);
    const words = s.words.filter(w => !w.reviewOnly);
    for (const word of words) {
      const round = patterns.build(s.activities, word, { words, orderedSkills: true });
      assert.equal(round?.activity, s.activities[0], `${s.name}: ${word.word}`);
    }
  }
});

test('every guardian uses words and skills taught in its world', () => {
  const patterns = require('../js/combat/patterns.js');
  const guardians = D.stageList.filter(s => s.isBoss);
  assert.equal(guardians.length, 6);
  for (const guardian of guardians) {
    const lessons = D.stageList.filter(s => s.world === guardian.world && !s.isBoss);
    assert.equal(guardian.lessonBlocks.length, 4);
    for (const block of guardian.lessonBlocks) {
      const taught = new Set(lessons.filter(s => s.activities.includes(block.skill)).flatMap(s => s.words.map(w => w.word)));
      const words = guardian.words.filter(w => block.words.includes(w.word));
      assert.equal(words.length, block.words.length);
      assert.ok(words.length >= block.rounds);
      for (const word of words) {
        assert.ok(taught.has(word.word), `stage ${guardian.id} ${word.word}: unfamiliar example`);
        const result = patterns.build([block.skill], word, { words, orderedSkills: true });
        assert.equal(result?.activity, block.skill, `stage ${guardian.id} ${word.word}: don't silently switch skills`);
      }
    }
  }
});

test('blends keep separate sounds while digraphs and syllable chunks stay intact', () => {
  const sounds = (id, word) => Array.from(D.getStage(id).words.find(w => w.word === word).phonemes);
  assert.deepEqual(sounds(13, 'ship'), ['sh', 'i', 'p']);
  assert.deepEqual(sounds(11, 'clap'), ['c', 'l', 'a', 'p']);
  assert.deepEqual(sounds(24, 'jump'), ['j', 'u', 'm', 'p']);
  assert.deepEqual(sounds(28, 'volcano'), ['vol', 'ca', 'no']);
  assert.deepEqual(sounds(29, 'shrub'), ['sh', 'r', 'u', 'b']);
});

test('vowel questions name the actual spelling, including split digraphs', () => {
  const patterns = require('../js/combat/patterns.js');
  for (const [id, example, expected] of [[16,'cake','a_e'], [17,'rose','o_e'],
    [18,'play','ay'],[19,'moon','oo'],[19,'light','igh']]) {
    const stage = D.getStage(id);
    const word = stage.words.find(w => w.word === example);
    const { pattern, round } = patterns.build(stage.activities, word, { words: stage.words });
    assert.equal(pattern.id, 'sound-strike');
    const options = pattern.targets(round);
    assert.equal(new Set(options.map(x => x.ph)).size, 3);
    const correct = options.filter(t => pattern.resolve(round, t.id).correct);
    assert.equal(correct.length, 1);
    assert.equal(correct[0].ph, expected);
  }
});

test('the PhonicsQuest code order is preserved before long vowels', () => {
  assert.deepEqual(Array.from(D.stageList.filter(s => s.guidedSoundChoices), s => s.id), [1, 2, 3, 4, 5]);
  assert.ok(D.letterBridge.length && D.letterBridge.every(q =>
    q.choices.filter(c => c === q.sound).length === 1));
  assert.ok([...('aeiou')].every(v => D.letterBridge.some(q => q.sound === v)));
  const stages = [11, 12, 13, 14].map(id => D.getStage(id));
  assert.deepEqual(stages.map(s => s.skill),
    ['Initial Consonant Blends', 'Final Consonant Blends', 'Consonant Digraphs', 'Both-end Consonant Blends']);
  for (const [word, sounds, id] of [['clap',4,11], ['hand',4,12], ['ship',3,13], ['stamp',5,14]]) {
    assert.equal(D.getStage(id).words.find(w => w.word === word).phonemes.length, sounds);
  }
});

test('reading scrolls stay inside their reviewed code and explicit heart-word preview', () => {
  const code = new Set();
  // Reviewed word-level budget, not an automatic English pronunciation
  // classifier. A new story word requires a deliberate code audit.
  const release = {
    2: 'sam can hop big dog run cat sat on mat hit in at',
    3: 'crab snap chad spot fish and',
    4: 'rain boat goat see kite cave',
    5: 'jump duck swim',
    6: 'rabbit sunset robot stop tiger sprint',
  };
  const guardians = D.stageList.filter(s => s.isBoss);
  assert.equal(guardians[0].storyMode, 'listen');
  for (const stage of guardians.slice(1)) {
    for (const word of release[stage.world].split(' ')) code.add(word);
    const storyWords = stage.sentences.join(' ').toLowerCase().match(/[a-z]+/g);
    for (const word of storyWords) {
      assert.ok(code.has(word) || stage.heartWords.includes(word), `World ${stage.world}: re-audit ${word}`);
    }
  }
});
