'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const sharp = require('sharp');
const { loadScript } = require('./helpers/loadScript');
const { PHONICS_DATA } = loadScript('js/phonicsData.js', { capture: ['PHONICS_DATA'] });
const { pathFor, listeningCue } = require('../js/learn/wordPictures');

test('all World 1–2 words have transparent square cards', async () => {
  const words = new Set(PHONICS_DATA.stageList.filter(s => s.world <= 2)
    .flatMap(s => s.words.map(w => w.word)));
  assert.equal(words.size, 56);
  for (const word of words) {
    const file = pathFor(word);
    assert.ok(file && fs.existsSync(file), word);
    const { width, height, hasAlpha, format } = await sharp(file).metadata();
    assert.deepEqual([width, height, hasAlpha, format], [256, 256, true, 'webp'], word);
  }
});

test('only World 1 sound-position and rhyme patterns reveal a picture', () => {
  for (const world of [1, 2, 3, 4, 5, 6]) {
    for (const skill of ['first', 'middle', 'last', 'rhyme', 'oral-blend', 'sight-word', 'vowel-pattern']) {
      assert.equal(listeningCue('blade-rush', skill, world), false);
      assert.equal(listeningCue('flash-guard', skill, world), false);
      assert.equal(listeningCue('sound-strike', skill, world), world === 1 && ['first', 'middle', 'last'].includes(skill));
      assert.equal(listeningCue('echo-duel', skill, world), world === 1 && skill === 'rhyme');
    }
  }
});
