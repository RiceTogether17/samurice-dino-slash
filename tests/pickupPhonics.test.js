'use strict';

const { readFileSync } = require('node:fs');
const test = require('node:test');
const assert = require('node:assert/strict');
const { loadScript } = require('./helpers/loadScript');

const { PHONICS_DATA } = loadScript('js/phonicsData.js', { capture: ['PHONICS_DATA'] });
const { AudioManager, phonemeClipKeys } = loadScript('js/audioManager.js', {
  capture: ['AudioManager', 'phonemeClipKeys'], PHONICS_DATA,
});
const samples = new Set(JSON.parse(readFileSync('assets/audio/manifest.json')).files);
const clips = (...sounds) => sounds.flatMap(sound => Array.from(phonemeClipKeys(sound)));

test('initial and final blends have separate component sounds but digraphs do not', () => {
  assert.deepEqual(clips('cl', 'nd', 'st', 'mp', 'spr', 'shr', 'thr', 'nk'),
    ['c', 'l', 'n', 'd', 's', 't', 'm', 'p', 's', 'p', 'r', 'sh', 'r', 'th', 'r', 'ng', 'k']);
  assert.deepEqual(clips('sh', 'ck', 'th', 'ch', 'wh', 'ng'), ['sh', 'k', 'th', 'ch', 'w', 'ng']);
  assert.deepEqual(clips('ing', 'all', 'ə', 'long_a'), ['i', 'ng', 'aw', 'l', 'schwa', 'long_a']);
  assert.deepEqual(clips('q', 'qu'), ['k', 'w', 'k', 'w']);
});

test('all 30 stages resolve each non-word and non-syllable pickup to shipped recordings', () => {
  for (const stage of PHONICS_DATA.stageList) {
    for (const word of stage.words) {
      for (const tile of PHONICS_DATA.getRunnerCoinTiles(word)) {
        if (tile.sight || tile.chunk) continue;
        const keys = phonemeClipKeys(tile.sound);
        assert.ok(keys.length, word.word);
        for (const key of keys) assert.ok(samples.has(`phonemes/${key}.mp3`), `${stage.id}: ${word.word} → ${key}`);
      }
    }
  }
});

test('cold sound pickups wait for decode, play recorded components in order, and never invoke TTS', async () => {
  const a = Object.create(AudioManager.prototype);
  a.ctx = { currentTime: 1 };
  a.buffers = {};
  const callbacks = new Map();
  const played = [];
  a._preload = (key) => new Promise(resolve => callbacks.set(key, duration => {
    if (duration) a.buffers[key] = { duration };
    resolve(a.buffers[key] || null);
  }));
  a._playBuffer = (key, volume, at) => {
    if (!a.buffers[key]) return false;
    played.push({ key, at, volume });
    return true;
  };
  a._speak = () => assert.fail('spoke a letter name');
  const first = a.playPickupPhoneme('shr');
  const second = a.playPickupPhoneme('nd');
  callbacks.get('ph_d')(0.15);
  callbacks.get('ph_n')(0.15);
  await Promise.resolve();
  assert.deepEqual(played, []);
  callbacks.get('ph_r')(0.15);
  callbacks.get('ph_sh')(0.3);
  await Promise.all([first, second]);
  assert.deepEqual(played.map(p => p.key), ['ph_sh', 'ph_r', 'ph_n', 'ph_d']);
  assert.ok(played.every((p, i) => i === 0 || p.at > played[i - 1].at));

  const miss = a.playPhoneme('zz');
  callbacks.get('ph_z')(null);
  await miss;
  assert.equal(played.length, 4, 'silence is preferable to the wrong letter name');
});
