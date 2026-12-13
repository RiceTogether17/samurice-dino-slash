#!/usr/bin/env node
/**
 * tools/screenshot.js — capture gameplay screenshots for visual review.
 * Usage: node tools/screenshot.js --stage 1 --out shots/
 */
'use strict';
const http = require('http');
const fs = require('fs');
const path = require('path');
const { chromium } = require('playwright');

const ROOT = path.resolve(process.env.GAME_SCREENSHOT_ROOT || path.join(__dirname, '..'));
const MIME = { '.html': 'text/html', '.js': 'text/javascript', '.css': 'text/css',
  '.png': 'image/png', '.webp': 'image/webp', '.woff2': 'font/woff2', '.json': 'application/json', '.mp3': 'audio/mpeg' };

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
  const args = process.argv.slice(2);
  const get = (k, d) => { const i = args.indexOf(k); return i < 0 ? d : args[i + 1]; };
  const stage = Number(get('--stage', 1));
  const outDir = path.resolve(ROOT, get('--out', 'shots'));
  const label = get('--label', 'shot');
  fs.mkdirSync(outDir, { recursive: true });

  const server = await serve(ROOT);
  const port = server.address().port;
  const browser = await chromium.launch({
    executablePath: process.env.CHROMIUM_PATH || undefined,
    args: ['--mute-audio'],
  });
  const page = await browser.newPage({ viewport: { width: Number(get('--width', 900)), height: Number(get('--height', 520)) } });
  if (args.includes('--no-cache')) {
    await page.addInitScript(() => { window.__DISABLE_SPRITE_CACHE = true; });
  }
  await page.goto(`http://127.0.0.1:${port}/index.html`, { waitUntil: 'load' });
  // DOM screens (the mode chooser and its panels) are captured without ever
  // entering the canvas game.
  const domScreen = get('--screen', null);
  if (domScreen) {
    if (domScreen !== 'modeChooser') {
      await page.evaluate(id => {
        document.querySelectorAll('.screen').forEach(s => s.classList.remove('active'));
        document.getElementById(id)?.classList.add('active');
      }, domScreen);
    }
    await page.waitForTimeout(1200);
    const out = path.join(outDir, `${label}.png`);
    await page.screenshot({ path: out });
    console.log(out);
    await browser.close();
    server.close();
    return;
  }

  if (args.includes('--dash')) {
    await page.getByRole('button', { name: 'Dino Dash', exact: true }).click();
    const makeGate = args.includes('--sound-gate') && await page.getByRole('button', { name: 'Sound Flight', exact: true }).count();
    if (makeGate) {
      await page.getByRole('button', { name: 'Sound Flight', exact: true }).click();
      await page.getByRole('button', { name: 'Start flight' }).click();
      await page.evaluate(() => {
        const g = window._flappyGame;
        g._pipeCount = 2;
        g._simSteps = g._lastPipeStep + 120;
        g._spawnObstacle();
        const gate = g.obstacles.find(o => o.soundGate);
        gate.x = g.W * 0.65;
        gate.update(0);
        g._heardGate = gate.soundGate;
        g._syncSoundButton();
        // Keep drawing the real flap and lane geometry without auto-crashing
        // while the review assets finish loading.
        g._update = () => {};
      });
    }
    await page.waitForTimeout(750);
    const out = path.join(outDir, `${label}.png`);
    await page.screenshot({ path: out });
    console.log(out);
    await browser.close();
    server.close();
    return;
  }

  await page.evaluate(() => window.launchSlashGame());
  await page.waitForFunction(
    () => typeof _slashGameInstance !== 'undefined' && _slashGameInstance
       && _slashGameInstance._spritesReady && _slashGameInstance._sheetsReady,
    null, { timeout: 30000 });
  const state = get('--state', 'runner');
  if (state === 'daily-list') {
    // Keep the before/after list identical regardless of the calendar date.
    await page.evaluate(s => {
      const g = _slashGameInstance;
      g._startDaily();
      g._dailySet = { emoji: '📖', theme: 'Practice words' };
      g._dailyWords = PHONICS_DATA.getStage(s).words.filter(w =>
        ['bag', 'map', 'net', 'bat', 'dog', 'leg'].includes(w.word)).slice(0, 6);
      g._dailyGolden = false;
    }, stage);
    await page.waitForTimeout(500);
  } else if (state === 'stage-brief') {
    await page.evaluate(s => {
      const g = _slashGameInstance;
      g.progress.unlockStage(s);
      g._launchStage(s);
    }, stage);
    await page.getByRole('dialog').waitFor();
  } else if (state === 'runner') {
    await page.evaluate(s => {
      const g = _slashGameInstance;
      g.stageId = s; g._startRunner();
      g._runnerCountdownAge = -1;   // skip the 3-2-1 intro (lives on the game)
    }, stage);
    const forest = get('--forest-mark', null);
    if (forest) {
      await page.evaluate(mark => {
        const g = _slashGameInstance, r = g.runner, p = r.player, f = r.soundFork;
        if (!f) throw new Error('Select a campaign stage with a replay trail.');
        const x = mark === 'reveal' ? (f.trail ? f.x + 15 * p.k : f.to - 192 * p.k)
          : mark === 'challenge' ? 2050 * p.k : f.from - 108 * p.k;
        r.camOffset = Math.max(0, x - r.W * .28);
        r._setDown(x - p.w / 2);
        if (mark === 'reveal') {
          const ledge = f.trail ? r.platforms.filter(q => q.trailStep != null).at(-1)
            : r.platforms.find(q => q.worldX === f.from);
          p._standingOn = ledge;
          p.y = ledge.worldY - p.h;
          r.update(1 / 60);
          r._age += 26;
        } else {
          r.update(1 / 60);
        }
        g._simulate = () => {};
      }, forest);
    }
    if (args.includes('--sound-gate')) {
      await page.evaluate(() => {
        const g = _slashGameInstance, r = g.runner, p = r.player;
        const centre = r.soundGate?.x ?? r.flag.worldX - p.w * .85;
        p.worldX = centre - p.w / 2;
        r.camOffset = Math.max(0, Math.min(centre - r.W / 2, r.levelW - r.W));
        p.screenX = p.worldX - r.camOffset;
        r.update(1 / 60);
        g._simulate = () => {};
      });
    }
    const coinWord = get('--coin-word', null);
    if (coinWord) {
      // Frame the real collectibles in place without playing past them.
      await page.evaluate(word => {
        const runner = _slashGameInstance.runner;
        const coins = runner.coins.filter(c => c.word?.word === word || runner.stage.words[c.wordId]?.word === word);
        if (!coins.length) throw new Error(`No runner coins for ${word}`);
        const narrow = runner.W < runner.H;
        const anchor = narrow ? (coins[1] || coins[0]) : coins[0];
        runner.camOffset = Math.max(0, anchor.worldX - runner.W * (narrow ? 0.64 : 0.54));
        runner.player.screenX = Math.round(runner.W * (narrow ? 0.04 : 0.28));
        runner.player.worldX = runner.camOffset + runner.player.screenX;
        for (const entities of Object.values(runner)) {
          if (!Array.isArray(entities)) continue;
          for (const entity of entities) entity?.updateScreen?.(runner.camOffset);
        }
        for (const entity of [runner.flag, runner.checkpoint]) entity?.updateScreen?.(runner.camOffset);
        runner.update = () => {};
      }, coinWord);
      await page.waitForTimeout(500);
    } else {
      await page.keyboard.down('ArrowRight');
      await page.waitForTimeout(2500);
      await page.keyboard.up('ArrowRight');
    }
  } else if (state === 'battle') {
    // Reach the battle the way a player does: finish the runner and let the
    // engine run its own handoff. Forcing the state directly skips the
    // transition that repaints the screen, so the capture would show stale
    // runner pixels that no real player ever sees.
    await page.evaluate(s => {
      const g = _slashGameInstance;
      g.stageId = s;
      g._startRunner();
      g._runnerCountdownAge = -1;
      g.runner.coins.forEach(c => { c.collected = true; });
      g.runner.done = true;
      g.runner.outcome = 'flag';
    }, stage);
    await page.waitForFunction(() => _slashGameInstance.state === 'battle',
      null, { timeout: 20000 });
    // Combat picks a pattern at random from the stage's activities; force one
    // so each mechanic can be reviewed on demand rather than by re-rolling.
    const forced = get('--pattern', null);
    if (forced) {
      await page.evaluate(({ id, sample }) => {
        const be = _slashGameInstance.battle;
        const pattern = window.CombatPatterns.ALL.find(p => p.id === id);
        const stage = be.stage;
        const word = (stage.words || []).find(w =>
          (!sample || w.word === sample) && pattern.canBuild(w, { words: stage.words, stage, phase: 1,
                                which: pattern.skills[0] }));
        if (!word) throw new Error(`no word in this stage supports ${id}`);
        be._pattern = pattern;
        be._round = pattern.build(word, { words: stage.words, stage, phase: 1,
                                          which: pattern.skills[0] });
        be._attemptInRound = 0;
        be.state = 'duel';
        be._say(pattern.instruction(be._round), 'neutral', 8000);
      }, { id: forced, sample: get('--word', null) });
    }
    if (get('--victory', null)) {
      await page.evaluate(() => {
        const be = _slashGameInstance.battle;
        if (be.state === 'primer') { be._primerAge = 999; be._dismissPrimer(); }
        be.bossHp = 0; be._win();
      });
      await page.waitForTimeout(Number(get('--victory-ms', 700)));
    } else if (get('--skip-primer', null)) {
      await page.evaluate(() => {
        const be = _slashGameInstance.battle;
        if (be.state === 'primer') { be._primerAge = 999; be._dismissPrimer(); }
      });
    }
    await page.waitForTimeout(get('--victory', null) ? 0 : 2500);
  } else {
    await page.evaluate(({ st, world }) => { _slashGameInstance._worldSel = world - 1; _slashGameInstance.state = st; }, { st: state, world: Number(get('--world', 1)) });
    await page.waitForTimeout(1200);
  }
  await page.evaluate(() => document.fonts.ready);
  const out = path.join(outDir, `${label}.png`);
  await page.screenshot({ path: out });
  console.log(out);
  await browser.close();
  server.close();
})();
