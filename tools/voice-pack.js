#!/usr/bin/env node
'use strict';
// Print the recording list, or validate and import a complete UK voice pack.
// node tools/voice-pack.js [directory containing words/ and syllables/]
const fs = require('node:fs');
const path = require('node:path');
const { execFileSync } = require('node:child_process');
const { PHONICS_DATA: data } = require('../tests/helpers/loadScript').loadScript('js/phonicsData.js');
const names = new Map();
for (const entry of [...data.stageList.flatMap(s => s.words), ...data.getEndlessWords(Infinity),
  ...data.dailySets.flatMap(s => s.wordObjs)]) {
  const { word, phonemes, chunkWord, compound } = entry;
  names.set('words/' + word + '.mp3', word);
  if (chunkWord) phonemes.forEach((part, i) => {
    if (compound) names.set('words/' + part + '.mp3', part);
    else names.set('syllables/' + word + '-' + (i + 1) + '.mp3', word + ' / ' + (i + 1) + ' / ' + part);
  });
}
const dir = process.argv[2];
const files = [...names.keys()].sort();
if (!dir) {
  for (const file of files) console.log(file + '\t' + names.get(file));
} else {
  const missing = files.filter(file => !fs.existsSync(path.resolve(dir, file)));
  if (missing.length) throw new Error('Missing recordings\n' + missing.join('\n'));
  // Reject empty, truncated or silent takes before installing any recording.
  for (const file of files) {
    const pcm = execFileSync('ffmpeg', ['-v','error','-xerror','-i',path.resolve(dir,file),
      '-ac','1','-ar','16000','-f','s16le','-']);
    const samples = new Int16Array(pcm.buffer, pcm.byteOffset, pcm.length / 2);
    if (samples.length < 1280 || samples.length > 64000 || !samples.some(v => Math.abs(v) > 320))
      throw new Error('Check duration or volume of ' + file);
  }
  // Group by first appearance in the campaign. Keep individual MP3
  // boundaries so the browser can decode just the requested takes.
  const dest = path.resolve(__dirname, '../assets/audio/uk');
  fs.mkdirSync(dest, { recursive:true });
  const index = {};
  let bank = [], offset = 0, number = 1;
  const flush = () => {
    fs.writeFileSync(path.join(dest, 'voice-' + number + '.bin'), Buffer.concat(bank));
    number++;
    bank = [];
    offset = 0;
  };
  for (const file of names.keys()) {
    const bytes = fs.readFileSync(path.resolve(dir,file));
    if (offset && offset + bytes.length > 150000) flush();
    const key = file.replace('syllables/', 'beat_').replace('words/', 'word_').replace('.mp3','');
    index[key] = [number, offset, bytes.length];
    bank.push(bytes);
    offset += bytes.length;
  }
  if (offset) flush();
  fs.writeFileSync(path.join(dest, 'index.json'), JSON.stringify(index) + '\n');
}
