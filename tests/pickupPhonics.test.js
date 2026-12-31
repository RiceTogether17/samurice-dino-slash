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

test('mixed boss vocabulary never changes the sound units of an expert blend', () => {
  for (const id of [29, 30]) {
    const words = PHONICS_DATA.getStage(id).words;
    const sounds = name => Array.from(PHONICS_DATA.soundsOf(words.find(w => w.word === name)));
    assert.deepEqual(sounds('crash'), ['c','r','a','sh']);
    assert.deepEqual(sounds('blend'), ['b','l','e','n','d']);
    assert.deepEqual(words.filter(w => w.chunkWord && ['cake','frog','jump','light','the','crash','blend'].includes(w.word)).length, 0);
  }
  const boss = PHONICS_DATA.getStage(30).words;
  assert.ok(boss.find(w => w.word === 'robot').chunkWord);
  assert.ok(boss.find(w => w.word === 'cupcake').compound);
});

test('daily and endless words resolve to the intended recordings or whole words', () => {
  const words = [...PHONICS_DATA.getEndlessWords(3000), ...PHONICS_DATA.dailySets.flatMap(s => s.wordObjs)];
  for (const w of words) {
    if (w.sight || w.chunkWord) continue;
    for (const key of clips(...PHONICS_DATA.soundsOf(w))) {
      assert.ok(samples.has('phonemes/' + key + '.mp3'), w.word + ' → ' + key);
    }
  }
  for (const [name, expected] of Object.entries({
    rice: ['r','long_i','s'], nose: ['n','long_o','z'], fuse: ['f','long_u','z'],
    shout: ['sh','ow','t'], what: ['w','o','t'], rose: ['r','long_o','z'], cake: ['c','long_a','k'],
  })) {
    for (const w of words.filter(x => x.word === name)) assert.deepEqual(clips(...PHONICS_DATA.soundsOf(w)), expected);
  }
  const { EndlessBattleEngine } = loadScript('js/endlessBattle.js', { capture: ['EndlessBattleEngine'], PHONICS_DATA });
  const heard = [];
  const audio = { playPhoneme: p => heard.push(p), sfxCoin: () => heard.push('beat') };
  for (const name of ['said', 'come', 'have', 'banana', 'tiger', 'cake']) {
    const word = words.find(w => w.word === name);
    EndlessBattleEngine.prototype._hearTile.call({ audio, word }, 1);
  }
  assert.deepEqual(heard, ['beat','beat','beat','beat','beat','long_a']);
});

test('examples model natural words then count syllables or say real compound parts', () => {
  const { AudioManager: Manager } = loadScript('js/audioManager.js', {
    capture: ['AudioManager'], setTimeout: fn => fn(),
  });
  const heard = [];
  const a = Object.assign(Object.create(Manager.prototype), {
    _speak(word, rate, pitch, end) { heard.push(word); end(); },
    playWord(word) { heard.push(word); }, _tone() { heard.push('beat'); },
  });
  for (const id of [26, 27, 28]) a.playChunkExample(PHONICS_DATA.getStage(id).words[0], () => true);
  assert.deepEqual(heard, ['robot','beat','beat','cupcake','cup','cake','volcano','beat','beat','beat']);
});

test('completion waits for the decoded final pickup and respects a stage change', async () => {
  const waits = [], said = [];
  const { AudioManager: Manager } = loadScript('js/audioManager.js', {
    capture: ['AudioManager'], setTimeout: (fn, ms) => waits.push({ fn, ms }),
  });
  const a = Object.assign(Object.create(Manager.prototype), {
    ctx: { currentTime: 1 }, playWord: w => said.push(w),
    _pickupPhonemes: Promise.resolve().then(() => { a._pickupPhonemeAt = 1.5; }),
  });
  let active = true;
  const run = a.playAfterPickups('cake', () => active);
  await new Promise(resolve => setTimeout(resolve, 0));
  assert.equal(waits[0].ms, 500);
  assert.deepEqual(said, []);
  waits[0].fn();
  await run;
  const next = a.playAfterPickups('rose', () => active);
  await new Promise(resolve => setTimeout(resolve, 0));
  active = false;
  waits[1].fn();
  await next;
  assert.deepEqual(said, ['cake']);
});

test('the UK pack covers all learning modes, including position-specific syllables', () => {
  const dir = 'assets/audio/uk/';
  const index = JSON.parse(readFileSync(dir + 'index.json'));
  const expected = new Set();
  for (const w of [...PHONICS_DATA.stageList.flatMap(s => s.words), ...PHONICS_DATA.getEndlessWords(Infinity),
    ...PHONICS_DATA.dailySets.flatMap(s => s.wordObjs)]) {
    expected.add('word_' + w.word);
    if (w.chunkWord) w.phonemes.forEach((part, i) =>
      expected.add(w.compound ? 'word_' + part : 'beat_' + w.word + '-' + (i + 1)));
  }
  assert.deepEqual(new Set(Object.keys(index)), expected);
  const end = {};
  for (const [key, [bank, offset, length]] of Object.entries(index)) {
    assert.equal(offset, end[bank] || 0, key);
    assert.ok(length > 0);
    end[bank] = offset + length;
  }
  for (const [bank, size] of Object.entries(end)) assert.equal(readFileSync(dir + 'voice-' + bank + '.bin').length, size);
  assert.notDeepEqual(index['beat_banana-2'], index['beat_banana-3']);
});

test('recorded syllables and the complete word play sequentially, including repeated spellings', () => {
  const a = Object.create(AudioManager.prototype);
  a.ctx = { currentTime: 1 };
  a.buffers = {};
  const played = [];
  a._playBuffer = (key, volume, at) => { played.push([key, at]); return true; };
  const banana = PHONICS_DATA.getStage(28).words.find(w => w.word === 'banana');
  const keys = ['beat_banana-1','beat_banana-2','beat_banana-3','word_banana'];
  keys.forEach(key => { a.buffers[key] = { duration: .44 }; });
  banana.phonemes.forEach((_, i) => a.playPart(banana, i));
  a.playWord('banana');
  assert.deepEqual(played.map(([key]) => key), keys);
  assert.ok(played.every(([, at], i) => !i || at - played[i - 1][1] > .44));
});

test('stale decoded phoneme does not play after a prompt has been cancelled', async () => {
  const a = Object.assign(Object.create(AudioManager.prototype), {
    ctx: { currentTime: 1 }, buffers: {}, played: [],
    _preload(key) { return new Promise(resolve => {
      this.finish = () => { this.buffers[key] = { duration: .2 }; resolve(); };
    }); },
    _playBuffer(key) {
      if (!this.buffers[key]) return false;
      this.played.push(key); return true;
    },
  });
  const old = a.playPhoneme('sh');
  a.stopSpeech();
  a.finish();
  await old;
  assert.deepEqual(a.played, []);
  await a.playPhoneme('sh');
  assert.deepEqual(a.played, ['ph_sh']);
});

test('replaying a blend cancels its delayed phonemes even when the prompt is still visible', async () => {
  const a = Object.assign(Object.create(AudioManager.prototype), {
    ctx: { currentTime: 1 }, buffers: {}, heard: [],
    _preload(key) { return new Promise(resolve => {
      this.finish = () => { this.buffers[key] = { duration: .1 }; resolve(); };
    }); },
    _playBuffer(key) {
      if (!this.buffers[key]) return false;
      this.heard.push(key); return true;
    },
    playWord(word) { this.heard.push(word); },
  });
  const stale = a.playBlendSequence(['c','r','a','sh'], 'crash');
  a.stopSpeech();
  a.finish();
  await stale;
  assert.deepEqual(a.heard, []);
});

test('cancelling learning audio drops old pickups and their final word without delaying new ones', async () => {
  const a = Object.assign(Object.create(AudioManager.prototype), {
    ctx: { currentTime: 1 }, buffers: {}, heard: [],
    _preload(key) { return new Promise(resolve => {
      this.finish = () => { this.buffers[key] = { duration: .1 }; resolve(); };
    }); },
    _playBuffer(key, volume, at, lane) {
      if (!this.buffers[key]) return false;
      this.heard.push([key, lane]); return true;
    },
    playWord(word) { this.heard.push(word); },
  });
  const stale = a.playPickupPhoneme('sh');
  const finishOld = a.finish;
  const done = a.playAfterPickups('fish', () => true);
  a.stopLearningAudio();
  const fresh = a.playPickupPhoneme('t');
  a.finish();
  await fresh;
  finishOld();
  await Promise.all([stale, done]);
  assert.deepEqual(a.heard, [['ph_t', 'pickup']]);
});

test('ordinary cue replay stops prompt sources but preserves the independent pickup lane', () => {
  const stopped = [];
  const a = Object.assign(Object.create(AudioManager.prototype), {
    _phonemeSources: new Set([{ stop: () => stopped.push('phoneme') }]),
    _voiceSources: new Set([{ stop: () => stopped.push('voice') }]),
    _pickupSources: new Set([{ stop: () => stopped.push('pickup') }]),
  });
  a.stopSpeech();
  assert.deepEqual(stopped, ['voice', 'phoneme']);
  assert.equal(a._pickupSources.size, 1);
  a.stopLearningAudio();
  assert.deepEqual(stopped, ['voice', 'phoneme', 'pickup']);
  assert.equal(a._pickupSources.size, 0);
});

test('mute then unmute does not revive a previously requested recording', async () => {
  const a = Object.assign(Object.create(AudioManager.prototype), {
    ctx: { currentTime: 1 }, buffers: {}, heard: [],
    _preload(key) { return new Promise(resolve => {
      this.finish = () => { this.buffers[key] = { duration: .1 }; resolve(); };
    }); },
    _playBuffer(key) {
      if (!this.buffers[key]) return false;
      this.heard.push(key); return true;
    },
    stopMusic() {},
  });
  const pending = a.playPhoneme('sh');
  a.toggleMute();
  a.toggleMute();
  a.finish();
  await pending;
  assert.deepEqual(a.heard, []);
});
