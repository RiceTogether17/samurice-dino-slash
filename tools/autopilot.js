#!/usr/bin/env node
/**
 * tools/autopilot.js — can a player who is not looking finish the runner?
 *
 * A game asks for decisions. If a stage can be cleared by an input policy
 * that never reads the screen, the stage is not asking for any, and the
 * phonics is the only thing a child is actually doing. This is the "remove
 * the phonics — is it still a game?" question, made measurable.
 *
 * Every stage is played, fast-forwarded, by three blind policies:
 *
 *   idle         touch nothing
 *   hold-right   hold right, never jump
 *   rhythm       hold right, tap jump every 40 frames. Run at 8 timing
 *                offsets and reported as a clear rate: against moving
 *                parts a blind rhythm sometimes gets lucky, so one run
 *                says little; how often it gets lucky is the measure.
 *
 * and one that looks, as a stand-in for a careful child:
 *
 *   sighted      jump at the end of whatever it is standing on; at a gap
 *                with a raft, wait for the raft, hop on, ride still, hop off
 *
 *                It reads terrain only: it does not dodge or stomp enemies,
 *                so on stages built around enemies it dies to them. Read a
 *                `sighted` loss there as a gap in the bot, not in the stage.
 *
 * A well-made stage is cleared by `sighted` without falls, and rarely or
 * never by the blind three. Falls (into gaps) cost a retry, not a heart.
 *
 *   npm run autopilot                       all 30 stages at 900x520
 *   npm run autopilot -- --stages 1,6,30
 *   npm run autopilot -- --stages 6 --sizes 900x520,390x844,1280x720,740x360
 *
 * Report only, not a CI gate (yet): the numbers are the baseline that
 * handcrafted level work should move.
 */
'use strict';
const http = require('http');
const fs = require('fs');
const path = require('path');
const { chromium } = require('playwright');

const ROOT = path.resolve(__dirname, '..');
const MIME = { '.html': 'text/html', '.js': 'text/javascript', '.css': 'text/css',
  '.png': 'image/png', '.webp': 'image/webp', '.json': 'application/json',
  '.svg': 'image/svg+xml', '.mp3': 'audio/mpeg', '.wav': 'audio/wav' };

function arg(name, fallback) {
  const i = process.argv.indexOf(name);
  return i < 0 ? fallback : process.argv[i + 1];
}
const STAGES = arg('--stages', null)?.split(',').map(Number).filter(Boolean)
  || Array.from({ length: 30 }, (_, i) => i + 1);
const SIZES = arg('--sizes', '900x520').split(',').map(v => v.split('x').map(Number));
const RHYTHM_OFFSETS = [0, 5, 10, 15, 20, 25, 30, 35];
const MAX_FRAMES = 60 * 180;

function serve(root) {
  const s = http.createServer((req, res) => {
    const u = decodeURIComponent(req.url.split('?')[0]);
    const f = path.join(root, u === '/' ? '/index.html' : u);
    fs.readFile(f, (e, d) => {
      if (e) { res.writeHead(404); res.end(); return; }
      res.writeHead(200, { 'Content-Type': MIME[path.extname(f)] || 'application/octet-stream' });
      res.end(d);
    });
  });
  return new Promise(r => s.listen(0, '127.0.0.1', () => r(s)));
}

/** Runs in the page: play one stage with one policy, fast-forwarded. */
function playStage([stage, policy, offset, maxFrames]) {
  const g = _slashGameInstance;
  g.stageId = stage;
  g._startRunner();
  g._runnerCountdownAge = -1;
  const r = g.runner;
  r._relaxedMode = false;          // timer on, so "idle" can actually lose
  const p = r.player;
  let hits = 0;
  const takeDamage = p.takeDamage.bind(p);
  p.takeDamage = a => { const took = takeDamage(a); if (took) hits++; return took; };

  const inset = Math.round(p.w * 0.2);
  const pits = r.pits || [];
  // Where the thing Riku stands on ends, looking ahead from his front foot.
  const supportEnd = () => {
    if (p._standingOn) return p._standingOn.worldX + p._standingOn.w;
    const front = p.worldX + p.w - inset;
    const ahead = pits.filter(q => q.x + 4 >= front - 40).sort((a, b) => a.x - b.x)[0];
    return ahead ? ahead.x : Infinity;
  };
  const raftOver = pit => r.movingPlatforms.find(m => m.worldX >= pit.x - 20 && m.worldX < pit.x + pit.w);

  let f = 0, held = 0;
  while (!r.done && f < maxFrames) {
    r.keys.right = policy !== 'idle';
    if (policy === 'rhythm') {
      if ((f + offset) % 40 === 0) p.jump();
      if ((f + offset) % 40 === 12) p.releaseJump();
    }
    if (policy === 'sighted') {
      if (held > 0 && --held === 0) p.releaseJump();
      const front = p.worldX + p.w - inset;
      const raft = r.movingPlatforms.includes(p._standingOn) ? p._standingOn : null;
      if (raft) {
        // Ride still; hop off once the raft reaches the far bank.
        const pit = pits.find(q => raft.worldX >= q.x - 20 && raft.worldX < q.x + q.w);
        r.keys.right = false;
        if (pit && raft.worldX + raft.w >= pit.x + pit.w - 12 && p.onGround) {
          r.keys.right = true; p.jump(); held = 6;
        }
      } else if (p.onGround) {
        const end = supportEnd();
        const pit = pits.find(q => Math.abs(q.x - end) < 2);
        const ferry = pit && raftOver(pit);
        if (ferry && front >= end - 30) {
          // Wait at the bank until the raft is right there, then a small hop on.
          r.keys.right = false;
          if (ferry.worldX <= pit.x + 25) { r.keys.right = true; p.jump(); held = 5; }
        } else if (front >= end - 24) {
          p.jump(); held = 14;
        }
      }
    }
    r.update(1 / 60);
    f++;
  }
  const out = { clear: r.outcome === 'flag', outcome: r.outcome || 'stuck',
    secs: +(f / 60).toFixed(1), falls: r.pitFalls || 0, hits,
    byGap: pits.map(q => q._falls || 0) };
  r.done = true;
  return out;
}

(async () => {
  const server = await serve(ROOT);
  const browser = await chromium.launch({
    executablePath: process.env.CHROMIUM_PATH || undefined,
    args: ['--mute-audio'],
  });

  const rows = [];
  for (const [vw, vh] of SIZES) {
    const page = await browser.newPage({ viewport: { width: vw, height: vh } });
    await page.goto(`http://127.0.0.1:${server.address().port}/index.html`, { waitUntil: 'load' });
    await page.evaluate(() => window.launchSlashGame());
    await page.waitForFunction(
      () => typeof _slashGameInstance !== 'undefined' && _slashGameInstance
         && _slashGameInstance._spritesReady && _slashGameInstance._sheetsReady,
      null, { timeout: 30000 });
    for (const stage of STAGES) {
      const play = (policy, offset = 0) => page.evaluate(playStage, [stage, policy, offset, MAX_FRAMES]);
      const rhythm = [];
      for (const o of RHYTHM_OFFSETS) rhythm.push(await play('rhythm', o));
      rows.push({
        size: `${vw}x${vh}`, stage,
        idle: await play('idle'),
        hold: await play('hold-right'),
        rhythm,
        sighted: await play('sighted'),
      });
    }
    await page.close();
  }
  await browser.close();
  server.close();

  const run = c => (c.clear ? 'CLEAR' : c.outcome).padEnd(8) + `${c.secs}s`.padStart(6)
    + (c.falls ? ` ${c.falls}f` : '') + (c.hits ? ` ${c.hits}h` : '');
  const rate = rs => `${rs.filter(c => c.clear).length}/${rs.length}`;
  console.log('size        stage  idle              hold-right        rhythm   sighted');
  for (const r of rows) {
    console.log(`${r.size.padEnd(11)} ${String(r.stage).padStart(5)}  ${run(r.idle).padEnd(18)}`
      + `${run(r.hold).padEnd(18)}${rate(r.rhythm).padEnd(9)}${run(r.sighted)}`);
  }
  console.log('\n(f = gaps fallen into, h = hearts lost; rhythm = clears over 8 timing offsets)\n');
  const runs = rows.length;
  console.log(`idle        clears ${rows.filter(r => r.idle.clear).length}/${runs}`);
  console.log(`hold-right  clears ${rows.filter(r => r.hold.clear).length}/${runs}`);
  console.log(`rhythm      clears ${rows.reduce((n, r) => n + r.rhythm.filter(c => c.clear).length, 0)}/${runs * RHYTHM_OFFSETS.length}`);
  console.log(`sighted     clears ${rows.filter(r => r.sighted.clear).length}/${runs}`);
})().catch(e => { console.error(e); process.exit(1); });
