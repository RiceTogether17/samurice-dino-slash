'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const sharp = require('sharp');
const { loadScript } = require('./helpers/loadScript');
const { RunnerPlayer, drawRikuFrame, R_SLASH_FRAMES } = loadScript('js/runnerEngine.js',
  { capture: ['RunnerPlayer', 'drawRikuFrame', 'R_SLASH_FRAMES'] });

test('campaign chooses distinct grounded, airborne and sword poses', () => {
  const p = Object.create(RunnerPlayer.prototype);
  Object.assign(p, { k: 1, onGround: true, vx: 0, vy: 0, _runCycle: 0, _landSquash: 0, _slashFrames: 0 });
  assert.equal(p._poseKey(), 'riku-idle');
  p.vx = 3;
  assert.equal(p._poseKey(), 'riku-walk-1');
  p._runCycle = 3;
  assert.equal(p._poseKey(), 'riku-walk-4');
  p.onGround = false; p.vy = -6;
  assert.equal(p._poseKey(), 'riku-jump-1');
  p.vy = 2;
  assert.equal(p._poseKey(), 'riku-fall');
  p.onGround = true; p._landSquash = 9;
  assert.equal(p._poseKey(), 'riku-land');
  p._slashFrames = R_SLASH_FRAMES;
  assert.equal(p._poseKey(), 'riku-windup');
  p._slashFrames -= 5;
  assert.equal(p._poseKey(), 'riku-strike');
  p._slashFrames = 2;
  assert.equal(p._poseKey(), 'riku-recover');
  p._hurtPose = 1;
  assert.equal(p._poseKey(), 'riku-hurt');
});

test('a left step uses a left drawing, with readable unmirrored fallback', () => {
  const make = () => ({ complete: true, naturalWidth: 427, naturalHeight: 640 });
  const idle = make(), left = make(), walk = make();
  const sprites = { 'riku-idle': idle, 'riku-idle-left': left, 'riku-walk-1-left': walk };
  const calls = [], ctx = { drawImage: (...args) => calls.push(args) };
  drawRikuFrame(ctx, sprites, 'riku-walk-1', -1, 100, 300, 90, 100);
  assert.equal(calls.at(-1)[0], walk);
  assert.ok(calls.at(-1)[3] > 0 && calls.at(-1)[4] > 0);
  assert.ok(Math.abs(calls.at(-1)[2] + calls.at(-1)[4] * 552 / 640 - 300) < 0.001);
  drawRikuFrame(ctx, sprites, 'riku-jump-1', -1, 100, 300, 90, 100);
  assert.equal(calls.at(-1)[0], left);
  drawRikuFrame(ctx, { 'riku-idle': idle }, 'riku-jump-1', -1, 100, 300, 90, 100);
  assert.equal(calls.at(-1)[0], idle);
  assert.equal(drawRikuFrame(ctx, {}, 'riku-jump-1', 1, 0, 0, 90, 100), false);
});

test('every left and right animation file ships with its original registration canvas', async () => {
  const manifest = fs.readFileSync('js/slashGame.js', 'utf8');
  const groups = [
    { names: ['idle','walk-1','walk-2','walk-3','walk-4','run','jump-1','fall','land','hurt','windup'], dimensions: [427,640] },
    { names: ['strike','recover'], dimensions: [560,319] },
  ];
  for (const group of groups) for (const name of group.names) for (const suffix of ['', '-left']) {
    const file = `assets/sprites/riku-${name}${suffix}.webp`;
    assert.ok(manifest.includes(file));
    const meta = await sharp(file).metadata();
    assert.deepEqual([meta.width, meta.height, meta.hasAlpha], [...group.dimensions, true], file);
  }
});
