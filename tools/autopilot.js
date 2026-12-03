#!/usr/bin/env node
/**
 * tools/autopilot.js — can a player who is not looking finish the runner?
 *
 * A game asks for decisions. If a stage can be cleared by an input policy
 * that never reads the screen, the stage is not asking for any, and the
 * phonics is the only thing a child is actually doing. This is the "remove
 * the phonics — is it still a game?" question, made measurable.
 *
 * Every campaign stage is played, fast-forwarded, by three blind policies:
 *
 *   idle         touch nothing
 *   hold-right   hold right, never jump
 *   rhythm       hold right, tap jump every 40 frames
 *
 * A healthy stage beats `idle`, and should beat `hold-right` once the
 * curriculum is past its first world. `rhythm` clearing everything means
 * the level has no shape a player has to read.
 *
 *   npm run autopilot                 report for all 30 stages
 *   npm run autopilot -- --stages 1,15,30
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

const argStages = (() => {
  const i = process.argv.indexOf('--stages');
  if (i < 0) return null;
  return process.argv[i + 1].split(',').map(Number).filter(Boolean);
})();
const STAGES = argStages || Array.from({ length: 30 }, (_, i) => i + 1);
const POLICIES = ['idle', 'hold-right', 'rhythm'];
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

(async () => {
  const server = await serve(ROOT);
  const browser = await chromium.launch({
    executablePath: process.env.CHROMIUM_PATH || undefined,
    args: ['--mute-audio'],
  });
  const page = await browser.newPage({ viewport: { width: 900, height: 520 } });
  await page.goto(`http://127.0.0.1:${server.address().port}/index.html`, { waitUntil: 'load' });
  await page.evaluate(() => window.launchSlashGame());
  await page.waitForFunction(
    () => typeof _slashGameInstance !== 'undefined' && _slashGameInstance
       && _slashGameInstance._spritesReady && _slashGameInstance._sheetsReady,
    null, { timeout: 30000 });

  const rows = [];
  for (const stage of STAGES) {
    const row = { stage };
    for (const policy of POLICIES) {
      row[policy] = await page.evaluate(([stage, policy, maxFrames]) => {
        const g = _slashGameInstance;
        g.stageId = stage;
        g._startRunner();
        g._runnerCountdownAge = -1;
        const r = g.runner;
        // Timer on, so "idle" can actually lose.
        r._relaxedMode = false;
        let f = 0;
        while (!r.done && f < maxFrames) {
          r.keys.right = policy !== 'idle';
          if (policy === 'rhythm') {
            if (f % 40 === 0) r.player.jump();
            if (f % 40 === 12) r.player.releaseJump();
          }
          r.update(1 / 60);
          f++;
        }
        const out = { outcome: r.outcome || 'stuck', secs: +(f / 60).toFixed(1) };
        r.done = true;
        return out;
      }, [stage, policy, MAX_FRAMES]);
    }
    rows.push(row);
  }

  await browser.close();
  server.close();

  const cell = c => `${c.outcome === 'flag' ? 'CLEAR' : c.outcome}`.padEnd(8) + `${c.secs}s`.padStart(7);
  console.log('stage  ' + POLICIES.map(p => p.padEnd(16)).join(''));
  for (const r of rows) {
    console.log(String(r.stage).padStart(5) + '  ' + POLICIES.map(p => cell(r[p]).padEnd(16)).join(''));
  }
  const cleared = p => rows.filter(r => r[p].outcome === 'flag').length;
  console.log('');
  for (const p of POLICIES) console.log(`${p.padEnd(11)} clears ${cleared(p)}/${rows.length} stages`);
})().catch(e => { console.error(e); process.exit(1); });
