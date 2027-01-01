#!/usr/bin/env node
/**
 * tools/smoke.js — end-to-end check that the game still plays.
 *
 * Boots the real page, walks a stage from the world map through the runner
 * and the boss battle to the win screen, and fails on any page error or
 * failed request. Unit tests cover the pieces; this covers the wiring, which
 * is where a renamed asset or a load-order slip actually shows up.
 */
'use strict';
const http = require('http');
const fs = require('fs');
const path = require('path');
const { chromium } = require('playwright');

const ROOT = path.resolve(__dirname, '..');
const MIME = { '.html': 'text/html', '.js': 'text/javascript', '.css': 'text/css',
  '.png': 'image/png', '.jpg': 'image/jpeg', '.webp': 'image/webp', '.json': 'application/json',
  '.woff2': 'font/woff2', '.mp3': 'audio/mpeg', '.wav': 'audio/wav', '.ogg': 'audio/ogg' };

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

const steps = [];
const fail = [];
function check(name, ok, detail = '') {
  steps.push(`${ok ? 'ok  ' : 'FAIL'}  ${name}${detail ? ' — ' + detail : ''}`);
  if (!ok) fail.push(name);
}

(async () => {
  const server = await serve(ROOT);
  const port = server.address().port;
  const browser = await chromium.launch({
    executablePath: process.env.CHROMIUM_PATH || undefined,
    args: ['--mute-audio'],
  });
  const page = await browser.newPage({ viewport: { width: 900, height: 520 } });

  const pageErrors = [];
  const badRequests = [];
  page.on('pageerror', e => pageErrors.push(String(e)));
  page.on('response', r => {
    // Google Fonts is blocked in sandboxed CI; it is not a game asset.
    if (r.status() >= 400 && !r.url().includes('fonts.googleapis')) {
      badRequests.push(`${r.status()} ${r.url()}`);
    }
  });

  await page.goto(`http://127.0.0.1:${port}/index.html`, { waitUntil: 'load' });
  check('page loads', true);
  check('desktop home does not show the phone landscape tip',
    !await page.locator('#mc-landscape-tip').isVisible());

  // Use the actual home-screen launcher and controls on a narrow touch device.
  // A headless native-fullscreen window cannot be resized by Playwright's
  // desktop window API. Emulate Android’s viewport and screen orientation
  // independently, keeping the actual DOM fullscreen session alive.
  const turn = (cdp, width, height, mobile) => cdp.send('Emulation.setDeviceMetricsOverride', {
    mobile, width, height, screenWidth: width, screenHeight: height, deviceScaleFactor: 1,
    screenOrientation: width > height ? { type: 'landscapePrimary', angle: 90 }
      : { type: 'portraitPrimary', angle: 0 },
  });
  {
    const phone = await browser.newPage({ viewport: { width: 390, height: 844 }, hasTouch: true, isMobile: true });
    phone.on('pageerror', e => pageErrors.push(String(e)));
    await phone.goto(`http://127.0.0.1:${port}/index.html`, { waitUntil: 'domcontentloaded' });
    const installBanner = phone.locator('#pwa-install-banner');
    await phone.evaluate(() => window.dispatchEvent(new window.Event('beforeinstallprompt', { cancelable: true })));
    check('the install offer stays off the title before the first clear', !await installBanner.isVisible());
    await phone.locator('#launchSlashBtn').tap();
    await phone.waitForFunction(() => _slashGameInstance?.state === 'runner');
    await phone.setViewportSize({ width: 844, height: 390 });
    await phone.waitForFunction(() => _slashGameInstance.W === 844 && _slashGameInstance.runner._age > 2);
    check('the opening does not give away a sound at spawn',
      await phone.evaluate(() => _slashGameInstance.runner.collectedCoinIds.size === 0));
    await phone.locator('#slashExitBtn').tap();
    check('an accidental exit tap opens pause without leaving the run',
      await phone.evaluate(() => _slashGameInstance.state === 'runner' && _slashGameInstance.runner._paused));
    await phone.locator('#slashPauseBtn').tap();
    if (process.env.POLISH_SHOTS) {
      fs.mkdirSync(process.env.POLISH_SHOTS, { recursive: true });
      await phone.waitForFunction(() => _slashGameInstance._stateEntryFade < 0.05);
      await phone.screenshot({ path: path.join(process.env.POLISH_SHOTS, 'opening-844x390.png') });
    }
    check('the install offer cannot cover the runner controls', !await installBanner.isVisible());

    // Enter the first arena from the actual runner handoff. Use touch for the
    // demo and real letter tile, not the combat engine's internal resolver.
    await phone.evaluate(() => {
      const g = _slashGameInstance;
      window.testCues = [];
      g.audio.speakCue = (line, after) => { window.testCues.push(line); after?.(); };
      g.audio.playPhoneme = sound => window.testCues.push(sound);
      g.runner.done = true;
      g.runner.outcome = 'flag';
    });
    const demo = phone.getByRole('region', { name: 'Practise first sounds with Giri' });
    await demo.waitFor();
    await phone.locator('#slashPauseBtn').tap();
    check('the demo does not cover the pause menu', !await demo.isVisible());
    await phone.locator('#slashPauseBtn').tap();
    // Simulate the visibility event an incoming call or app switch sends.
    await phone.evaluate(() => {
      Object.defineProperty(document, 'hidden', { configurable: true, get: () => true });
      document.dispatchEvent(new window.Event('visibilitychange'));
      delete document.hidden;
    });
    await phone.waitForFunction(() => _slashGameInstance.battle._paused && _slashGameInstance.battle._pauseResumeBtnRect);
    check('auto-pause also hides Giri’s demo', !await demo.isVisible());
    const resumeDemo = await phone.evaluate(() => {
      const g = _slashGameInstance, r = g.battle._pauseResumeBtnRect, b = g.canvas.getBoundingClientRect();
      return [b.left + (r.x + r.w / 2) * b.width / g.W, b.top + (r.y + r.h / 2) * b.height / g.H];
    });
    await phone.touchscreen.tap(...resumeDemo);
    await phone.waitForFunction(() => !_slashGameInstance.battle._paused);
    check('auto-paused demo resumes from its canvas button', await demo.isVisible());
    const snapDemo = async size => {
      if (!process.env.DEMO_SHOTS) return;
      fs.mkdirSync(process.env.DEMO_SHOTS, { recursive: true });
      await phone.screenshot({ path: path.join(process.env.DEMO_SHOTS, `giri-first-sound-${size}.png`) });
    };
    const stateBefore = await phone.evaluate(() => {
      const b = _slashGameInstance.battle;
      return [b.rikuHp, b.bossHp, b.score, b._attempts, b._charge, b._roundNum];
    });
    await demo.getByRole('button', { name: 'Hear Giri' }).tap();
    check('Giri models sun and points to s',
      await demo.locator('[data-demo-cue]').textContent() === 's'
      && await phone.evaluate(() => window.testCues.at(-2)?.startsWith('Sun.') && window.testCues.at(-1) === 's'));
    await snapDemo('844x390');
    await demo.getByRole('button', { name: 'Your turn' }).tap();
    await phone.setViewportSize({ width: 390, height: 844 });
    await phone.waitForFunction(() => _slashGameInstance.battle.W === 390);
    check('the rotated rehearsal fits on screen',
      await demo.evaluate(el => {
        const r = el.getBoundingClientRect();
        return r.top >= 0 && r.bottom <= window.innerHeight && r.left >= 0 && r.right <= window.innerWidth;
      }));
    await demo.getByRole('button', { name: 's', exact: true }).tap();
    check('a practice miss points to m without spending health, score or charge',
      await demo.locator('[data-demo-cue]:visible').textContent() === 'm'
      && await phone.evaluate(before => {
        const b = _slashGameInstance.battle;
        return [b.rikuHp, b.bossHp, b.score, b._attempts, b._charge, b._roundNum]
          .every((n, i) => n === before[i]);
      }, stateBefore));
    await snapDemo('390x844');
    await demo.getByRole('button', { name: 'm', exact: true }).tap();
    await phone.waitForFunction(() => {
      const b = _slashGameInstance.battle;
      return b.state === 'duel' && b._roundNum === 1 && b._round?.runes?.every(r => r.x > 0 && r.y > 0)
        && window.testCues.at(-1)?.includes('What sound comes first in');
    });
    const firstDuel = await phone.evaluate(() => {
      const g = _slashGameInstance, b = g.battle;
      const rune = b._round.runes.find(r => r.idx === b._round.answerIdx);
      const rect = g.canvas.getBoundingClientRect();
      return { bossHp: b.bossHp, x: rect.left + rune.x * rect.width / g.W,
        y: rect.top + rune.y * rect.height / g.H };
    });
    await phone.touchscreen.tap(firstDuel.x, firstDuel.y);
    check('a real first-sound answer still damages Sound Sprout',
      await phone.evaluate(hp => _slashGameInstance.battle.bossHp < hp, firstDuel.bossHp));
    await phone.evaluate(() => {
      const b = _slashGameInstance.battle;
      b.rikuHp = 0;
      b._checkLose();
    });
    await phone.getByRole('button', { name: 'Retry guardian' }).tap();
    check('a rematch goes directly to the live first-sound question',
      !await demo.isVisible() && await phone.evaluate(() => _slashGameInstance.battle.state === 'duel'));
    await phone.evaluate(() => {
      const g = _slashGameInstance;
      g.battle.bossHp = 0;
      g.battle._win();
    });
    await phone.getByRole('heading', { name: 'Stage cleared!' }).waitFor();
    check('the install offer stays off the results screen', !await installBanner.isVisible());
    await phone.getByRole('button', { name: 'World map' }).tap();
    await phone.locator('#slashExitBtn').tap();
    await installBanner.waitFor();
    check('the install offer appears on the title after stage 1 is cleared', await installBanner.isVisible());
    await phone.locator('#launchSlashBtn').tap();
    check('the install offer hides again when leaving the title', !await installBanner.isVisible());
    await phone.close();
  }

  const dash = await browser.newPage({ viewport: { width: 390, height: 660 }, hasTouch: true });
  dash.on('pageerror', e => pageErrors.push(String(e)));
  dash.on('response', r => {
    if (r.status() >= 400 && r.url().startsWith(`http://127.0.0.1:${port}/`)) {
      badRequests.push(`${r.status()} ${r.url()}`);
    }
  });
  await dash.goto(`http://127.0.0.1:${port}/index.html`, { waitUntil: 'domcontentloaded' });
  await dash.getByRole('button', { name: 'Dino Dash', exact: true }).tap();
  await dash.getByRole('button', { name: 'Practice', exact: true }).tap();
  check('Dino Dash practice is selected on touch', await dash.getByRole('button', { name: 'Practice', exact: true }).getAttribute('aria-pressed') === 'true');
  await dash.getByRole('button', { name: 'Start flight' }).tap();
  check('Dino Dash starts with an upward flap', await dash.evaluate(() => window._flappyGame.player.vy < 0));
  await dash.getByRole('button', { name: 'Pause Dino Dash' }).tap();
  const frozen = await dash.evaluate(() => window._flappyGame._simSteps);
  await dash.waitForTimeout(100);
  check('Dino Dash touch pause freezes simulation', await dash.evaluate(n => window._flappyGame._simSteps === n, frozen));
  await dash.locator('#flappyFsBtn').tap();
  await dash.waitForFunction(() => document.fullscreenElement === document.documentElement);
  await turn(await dash.context().newCDPSession(dash), 740, 360, false);
  await dash.waitForFunction(() => window._flappyGame.H === 360);
  check('Dino Dash stays paused after rotating', await dash.getByRole('button', { name: 'Resume flight' }).isVisible());
  await dash.evaluate(() => { window._flappyGame.score = 3; });
  await dash.getByRole('button', { name: 'Resume flight' }).tap();
  await dash.waitForFunction(n => window._flappyGame._simSteps > n, frozen);
  await dash.getByRole('button', { name: 'Fly again' }).waitFor();
  check('Dino Dash gives a ground-collision hint and keeps practice out of records',
    await dash.locator('#dashResultTip').innerText() === 'Try small, steady taps to stay above the ground.'
    && await dash.getByRole('button', { name: 'Copy score' }).count() === 0
    && await dash.evaluate(() => window.localStorage.getItem('dinoDashBest') === null));
  await dash.getByRole('button', { name: 'Change setup' }).tap();
  await dash.getByRole('button', { name: 'Daily', exact: true }).tap();
  await dash.getByRole('button', { name: 'Start flight' }).focus();
  await dash.keyboard.press('Enter');
  await dash.keyboard.press('p');
  check('Dino Dash accepts keyboard start and pause', await dash.getByRole('button', { name: 'Resume flight' }).isVisible());
  await dash.getByRole('button', { name: 'Back to main menu' }).tap();
  check('Dino Dash returns focus to its home launcher', await dash.evaluate(() => document.activeElement.id === 'launchFlappyBtn'));
  await dash.waitForFunction(() => !document.fullscreenElement);
  await dash.close();

  // Native fullscreen with touch: turn the phone during a live finger hold.
  const phone = await browser.newPage({ viewport: { width: 390, height: 844 }, hasTouch: true, isMobile: true });
  phone.on('pageerror', e => pageErrors.push(String(e)));
  await phone.goto(`http://127.0.0.1:${port}/index.html`, { waitUntil: 'domcontentloaded' });
  const landscapeTip = phone.locator('#mc-landscape-tip');
  const touch = await phone.context().newCDPSession(phone);
  check('the portrait phone tip is directly below Play',
    await landscapeTip.isVisible() && await landscapeTip.evaluate(tip => tip.previousElementSibling.id === 'launchSlashBtn'));
  await turn(touch, 844, 390, true);
  await landscapeTip.waitFor({ state: 'hidden' });
  check('the phone tip hides when turned sideways', !await landscapeTip.isVisible());
  await turn(touch, 390, 844, true);
  await landscapeTip.waitFor({ state: 'visible' });
  await phone.locator('#launchSlashBtn').tap();
  await phone.waitForFunction(() => _slashGameInstance?.state === 'runner'
    && _slashGameInstance.runner._age > 0);
  check('Play starts the forest without a modal, tutorial or countdown',
    await phone.getByRole('dialog').count() === 0);
  await phone.locator('#slashFsBtn').tap();
  await phone.waitForFunction(() => document.fullscreenElement === document.documentElement);
  const holdRight = async () => {
    // Resume restores controls on the next rendered frame. Wait for the real
    // touch target before measuring it; the engine's pause flag changes first.
    const right = phone.locator('#dpadRight');
    await right.waitFor({ state: 'visible' });
    const b = await right.boundingBox();
    if (!b) throw new Error('The right D-pad did not have a visible hit target');
    await touch.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: [{ x: b.x + b.width / 2, y: b.y + b.height / 2 }] });
    await phone.waitForFunction(() => _slashGameInstance.runner.keys.right);
  };
  const release = () => touch.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] });
  await holdRight();
  await turn(touch, 844, 390, true);
  await phone.waitForFunction(() => {
    const g = _slashGameInstance;
    return g.W > g.H && g.runner._builtH === g.H && !g.runner.keys.right;
  });
  await release();
  check('turning in fullscreen cancels the previous finger hold',
    !await phone.locator('#dpadRight').evaluate(b => b.classList.contains('held')));
  await phone.locator('#slashPauseBtn').tap();
  await phone.waitForFunction(() => _slashGameInstance.runner._paused && _slashGameInstance.runner._pauseResumeBtnRect);
  const resume = await phone.evaluate(() => {
    const g = _slashGameInstance, r = g.runner._pauseResumeBtnRect, b = g.canvas.getBoundingClientRect();
    return [b.left + (r.x + r.w / 2) * b.width / g.W, b.top + (r.y + r.h / 2) * b.height / g.H];
  });
  await phone.touchscreen.tap(...resume);
  await phone.waitForFunction(() => !_slashGameInstance.runner._paused);
  const from = await phone.evaluate(() => _slashGameInstance.runner.player.worldX);
  await holdRight();
  await phone.waitForFunction(x => _slashGameInstance.runner.player.worldX > x + 3, from);
  await release();
  check('after fullscreen rotation, Resume and the touch D-pad work', true);
  await phone.evaluate(() => {
    const g = _slashGameInstance;
    g.runner.destroy(); g.runner = null; g._hideDpad();
    window.Review.shared().introduce(PHONICS_DATA.getStage(1).words[0].word, 1);
    g._startReview();
  });
  await turn(touch, 390, 844, true);
  await phone.waitForFunction(() => {
    const g = _slashGameInstance;
    return g.W < g.H && g.review?.W === g.W && g.review?.H === g.H;
  });
  check('Daily Review uses the new portrait coordinates in fullscreen', true);
  await phone.evaluate(() => {
    const be = _slashGameInstance.review;
    be._primerAge = 999;
    be._dismissPrimer();
  });
  await phone.waitForFunction(() => {
    const b = _slashGameInstance.review;
    return b.state === 'duel' && b._round?.runes?.some(r => r.x > 0 && r.y > 0);
  });
  const strikeAt = await phone.evaluate(() => {
    const g = _slashGameInstance, b = g.review;
    const rune = b._round.runes.find(r => r.idx === b._round.answerIdx);
    const r = g.canvas.getBoundingClientRect();
    return [r.left + rune.x * r.width / g.W, r.top + rune.y * r.height / g.H];
  });
  await phone.touchscreen.tap(...strikeAt);
  await phone.waitForFunction(() => _slashGameInstance.review?._correctBlends > 0
    || _slashGameInstance.state === 'review-done');
  check('an on-screen review answer registers after rotating in fullscreen', true);
  await phone.locator('#slashExitBtn').tap();
  await phone.waitForFunction(() => !document.fullscreenElement);
  check('leaving a fullscreen game restores the title screen', await phone.locator('#launchSlashBtn').isVisible());
  await phone.getByRole('button', { name: 'Stage 1 help', exact: true }).tap();
  await phone.getByRole('button', { name: 'Watch tutorial', exact: true }).tap();
  await phone.waitForFunction(() => _slashGameInstance?.state === 'onboarding');
  check('Stage 1 help still offers the full tutorial', true);
  await phone.close();

  await page.evaluate(() => window.launchSlashGame());
  await page.waitForFunction(
    () => typeof _slashGameInstance !== 'undefined' && _slashGameInstance
       && _slashGameInstance._spritesReady && _slashGameInstance._sheetsReady,
    null, { timeout: 30000 });
  check('assets finish loading', true);

  check('both local Andika weights load and are ready for offline use', await page.evaluate(async () => {
    const available = await Promise.all([400, 700].map(w => document.fonts.load(`${w} 20px Andika`, 'ag')));
    if (!available.every(faces => faces.some(face => face.family === 'Andika' && face.status === 'loaded'))) return false;
    const sw = await Promise.race([
      window.navigator.serviceWorker.ready,
      new Promise(resolve => setTimeout(() => resolve(null), 5000)),
    ]);
    if (!sw) return false;
    return !!(await window.caches.match(new window.URL('assets/fonts/Andika-Regular.woff2', window.location.href)))
      && !!(await window.caches.match(new window.URL('assets/fonts/Andika-Bold.woff2', window.location.href)));
  }));
  const manifestSession = await page.context().newCDPSession(page);
  const appManifest = await manifestSession.send('Page.getAppManifest');
  const appIcons = JSON.parse(appManifest.data).icons;
  check('Chromium discovers the deadpan Riku install icons and caches them offline',
    appIcons.length === 3 && appIcons.every(icon => icon.src.includes('/riku-'))
    && await page.evaluate(async urls => {
      await window.navigator.serviceWorker.ready;
      return (await Promise.all(urls.map(url => window.caches.match(new window.URL(url, window.location.href)))))
        .every(response => response?.ok);
    }, appIcons.map(icon => icon.src)));
  check('core modules present', await page.evaluate(
    () => !!(window.SpriteCache && window.Quality && window.ArrayOps && window.UI)));

  // Exactly one screen may be visible. An id selector setting `display` on a
  // screen outranks `.screen { display: none }`, which once left the title
  // screen painted on top of the running game.
  const visible = await page.evaluate(() => [...document.querySelectorAll('.screen')]
    .filter(el => getComputedStyle(el).display !== 'none')
    .map(el => el.id));
  check('exactly one screen is visible', visible.length === 1, visible.join(', '));
  check('texture cache installed', await page.evaluate(
    () => !!CanvasRenderingContext2D.prototype.drawImage.__spriteCached));

  // Endless once bound its jump button with the same AbortController as its
  // keyboard and canvas listeners, cancelling them: Space, P and a tap on
  // the track did nothing. Leaving the game also left the run listening.
  await page.evaluate(() => _slashGameInstance._startEndlessRunner());
  await page.waitForTimeout(400);
  await page.keyboard.press('Space');
  await page.waitForTimeout(80);
  check('Endless jumps on Space', await page.evaluate(() => _slashGameInstance.endlessRunner.player.vy < 0));
  await page.keyboard.press('KeyP');
  check('Endless pauses on P', await page.evaluate(() => _slashGameInstance.endlessRunner._paused === true));
  await page.evaluate(() => { window.__endless = _slashGameInstance.endlessRunner; window.__endless._paused = false; window.exitSlash(); });
  await page.keyboard.press('KeyP');
  check('leaving the game stops the Endless run listening', await page.evaluate(() => window.__endless._paused === false));
  await page.evaluate(() => window.launchSlashGame());
  await page.waitForFunction(() => _slashGameInstance?._spritesReady && _slashGameInstance._sheetsReady, null, { timeout: 30000 });

  // A later campaign stage starts and restarts through the same controls as
  // Stage 1. Never skip a timer in the test: that used to mask this delay.
  for (const [width, height] of [[390, 844], [844, 390]]) {
    const quick = await browser.newPage({ viewport: { width, height }, hasTouch: true, isMobile: true });
    quick.on('pageerror', e => pageErrors.push(String(e)));
    await quick.goto(`http://127.0.0.1:${port}/index.html?s=12`, { waitUntil: 'domcontentloaded' });
    await quick.getByRole('button', { name: 'Start run', exact: true }).tap();
    await quick.waitForFunction(() => _slashGameInstance?.runner?._age > 0, null, { timeout: 1000 });
    const cdp = await quick.context().newCDPSession(quick);
    const right = await quick.locator('#dpadRight').boundingBox();
    const point = { x: right.x + right.width / 2, y: right.y + right.height / 2, id: 0 };
    const release = () => cdp.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] });
    const move = async () => {
      const from = await quick.evaluate(() => _slashGameInstance.runner.player.worldX);
      await cdp.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: [point] });
      await quick.waitForFunction(x => _slashGameInstance.runner.player.worldX > x + 12, from, { timeout: 1000 });
      await release();
    };
    await move();
    check(`later campaign stages accept touch immediately at ${width}×${height}`, true);
    await cdp.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: [point] });
    await quick.waitForFunction(() => _slashGameInstance.runner.keys.right);
    await quick.evaluate(() => {
      const g = _slashGameInstance;
      window.beforeFullRetry = g.runner;
      g.runner.lives = 1;
      g.runner.player.hp = 0;
    });
    await quick.waitForFunction(() => {
      const g = _slashGameInstance;
      return g.state === 'runner' && g.runner !== window.beforeFullRetry
        && g._stageRetried && g.runner._age > 0;
    }, null, { timeout: 1000 });
    check(`full restart clears the old held input at ${width}×${height}`,
      await quick.evaluate(() => !_slashGameInstance.runner.keys.right)
      && !await quick.locator('#dpadRight').evaluate(b => b.classList.contains('held')));
    await release();
    await move();
    check(`a full restart accepts a fresh touch at ${width}×${height}`, true);
    if (process.env.QUICK_RUN_SHOTS) {
      fs.mkdirSync(process.env.QUICK_RUN_SHOTS, { recursive: true });
      await quick.screenshot({ path: path.join(process.env.QUICK_RUN_SHOTS, `restart-${width}x${height}.png`) });
    }
    await quick.close();
  }

  // Runner
  await page.evaluate(() => {
    const g = _slashGameInstance;
    g.progress.unlockStage(3);
    g._launchStage(3);
  });
  const startRun = page.getByRole('button', { name: 'Start run', exact: true });
  await startRun.waitFor();
  check('campaign stage card previews the named skill and has word audio',
    await page.getByRole('heading', { name: 'Rhyme Rice Fields' }).isVisible()
    && await page.locator('#campaignWords button').count() === 3
    && await page.getByRole('button', { name: 'Hear example' }).isVisible());
  const relaxed = page.getByRole('button', { name: 'Relaxed mode', exact: true });
  await relaxed.click();
  check('Relaxed mode can be changed before play', await relaxed.getAttribute('aria-pressed') === 'false');
  await relaxed.click();
  await startRun.focus();
  await page.keyboard.press('Enter');
  await page.waitForFunction(() => _slashGameInstance.state === 'runner');
  await page.keyboard.down('ArrowRight');
  await page.waitForTimeout(2000);
  const moved = await page.evaluate(() => _slashGameInstance.runner.player.worldX);
  await page.keyboard.up('ArrowRight');
  check('runner advances the player', moved > 150, `worldX=${Math.round(moved)}`);
  check('texture cache is being hit', await page.evaluate(
    () => window.SpriteCache.stats.hits > 100),
    await page.evaluate(() => JSON.stringify(window.SpriteCache.stats)));

  await page.waitForFunction(() => _slashGameInstance.sprites['riku-strike']?.naturalWidth > 0);
  const trailStrike = await page.evaluate(() => {
    const g = _slashGameInstance, r = g.runner, ctx = r.ctx;
    // Dispatch the campaign keyboard action and step through the active part
    // of the slash. Track the actual sprite blit, not just the loaded image.
    document.dispatchEvent(new window.KeyboardEvent('keydown', { code: 'KeyX', key: 'x' }));
    for (let i = 0; i < 4; i++) r.update(1 / 60);
    const original = ctx.drawImage;
    let drew = false;
    ctx.drawImage = function (sprite, ...args) {
      if (sprite === g.sprites['riku-strike']) drew = true;
      return original.call(this, sprite, ...args);
    };
    try { r.player.draw(ctx, g.sprites); } finally { ctx.drawImage = original; }
    return { drew, active: !!r.player.slashRect() };
  });
  check('campaign runner draws the strike on the active slash frames',
    trailStrike.active && trailStrike.drew);

  // Runner -> battle handoff
  await page.evaluate(() => {
    const r = _slashGameInstance.runner;
    r.coins.forEach(c => { c.collected = true; });
    r.collectedPhonemes = r.coins.map(c => c.phoneme);
    r.score = 500;
    r.done = true;
    r.outcome = 'flag';
  });
  await page.waitForFunction(() => _slashGameInstance.state === 'battle',
    null, { timeout: 20000 });
  check('battle starts', true);
  check('boss art resolves', await page.evaluate(
    () => !!_slashGameInstance.battle._resolveBossSpriteKey()));

  // Combat is the point of the rebuild, so check it actually fights: a round
  // exists, striking the right target damages the boss, and a wrong strike
  // draws a coaching line instead of the answer.
  // A first-time player meets a new mechanic behind a primer card that
  // explains its verb. Check it appears, then dismiss it the way a tap would.
  check('a new mechanic is taught before it is played', await page.evaluate(
    () => _slashGameInstance.battle.state === 'primer'),
    await page.evaluate(() => _slashGameInstance.battle._pattern?.howTo || 'no primer'));

  await page.evaluate(() => {
    const be = _slashGameInstance.battle;
    be._primerAge = 999;
    be._dismissPrimer();
  });

  check('a duel round is live', await page.evaluate(() => {
    const be = _slashGameInstance.battle;
    return be.state === 'duel' && !!be._round && !!be._pattern;
  }), await page.evaluate(() => _slashGameInstance.battle._pattern?.id || 'none'));

  const fight = await page.evaluate(() => {
    const be = _slashGameInstance.battle;
    const before = be.bossHp;
    let guard = 0;
    // Play the current round correctly until it completes.
    while (guard++ < 60) {
      if (be.state === 'primer') { be._primerAge = 999; be._dismissPrimer(); continue; }
      if (be.state !== 'duel') break;
      const targets = be._pattern.targets(be._round);
      if (!targets.length) { be.update(1 / 60); continue; }
      let acted = false;
      for (const t of targets) {
        const r = be._pattern.resolve(be._round, t.id);
        if (r && r.correct) { be._apply(r); acted = true; break; }
      }
      if (!acted) break;
    }
    return { before, after: be.bossHp, streak: be._streak, score: be.score };
  });
  check('correct play damages the boss', fight.after < fight.before,
    `${fight.before} -> ${fight.after}`);

  const coached = await page.evaluate(() => {
    const be = _slashGameInstance.battle;
    if (be.state === 'primer') { be._primerAge = 999; be._dismissPrimer(); }
    // Force a Sound Strike round and hit a rune that is knowably wrong.
    // Probing targets by calling resolve() would not do: resolve mutates the
    // round, so a probe that happened to be correct would consume it.
    const pattern = window.CombatPatterns.soundStrike;
    const stage = be.stage;
    const word = (stage.words || []).find(w => (w.phonemes || []).length >= 3);
    if (!word) return null;
    be._pattern = pattern;
    be._round = pattern.build(word, { words: stage.words, stage, phase: 1, which: 'first' });
    be._attemptInRound = 0;
    be.state = 'duel';
    const wrong = be._round.runes.find(r => r.idx !== be._round.answerIdx);
    const res = pattern.resolve(be._round, wrong.id);
    be._apply(res);
    return { text: be._feedback.text, tone: be._feedback.tone,
             revealsAnswer: be._feedback.text.includes(word.phonemes[be._round.answerIdx]) };
  });
  check('a first miss coaches instead of failing the child',
    !!coached && coached.tone === 'coach',
    coached ? `"${coached.text}"` : 'no miss produced');

  // ── Taking a hit ───────────────────────────────────────────
  // Riku was hard-coded to riku-idle: no pose change when he was hurt, and
  // the only cue was a white tint on a white rice ball. riku-hurt had been
  // sitting unused in the manifest the whole time.
  const hurt = await page.evaluate(() => {
    const be = _slashGameInstance.battle;
    // Start from a swing: being hit has to interrupt it, not queue behind it.
    be._rikuHurtHold = 0;
    be._hit('boss', 5);
    const before = be._resolveRikuSpriteKey();
    const sprite = be.sprites['riku-strike'];
    delete be.sprites['riku-strike'];
    const fallback = be._resolveRikuSpriteKey();
    be.sprites['riku-strike'] = sprite;
    const hpBefore = be.rikuHp;
    be._hit('riku', 12);
    const during = be._resolveRikuSpriteKey();
    // The pose must outlast the tint, or it is gone before anyone sees it.
    const poseFrames = be._rikuHurtHold;
    let tintFrames = 0;
    for (let f = be._rikuFlash; f > 0.02; f -= 0.07) tintFrames++;
    return { before, during, fallback, poseFrames, tintFrames, hpBefore, hpAfter: be.rikuHp,
             hasArt: !!be.sprites['riku-hurt'] };
  });
  check('Riku changes pose when he is hit',
    hurt.hasArt && hurt.during === 'riku-hurt' && hurt.before !== 'riku-hurt',
    `${hurt.before} -> ${hurt.during}`);
  check('landing a hit switches to the new strike sprite and has a fallback',
    hurt.before === 'riku-strike' && hurt.fallback === 'riku-run',
    `impact ${hurt.before}, fallback ${hurt.fallback}`);
  check('the hurt pose outlasts the flash',
    hurt.poseFrames > hurt.tintFrames,
    `pose ${hurt.poseFrames} frames vs tint ${hurt.tintFrames}`);

  // Both fighters must stay on screen however hard they are knocked.
  const onScreen = await page.evaluate(() => {
    const be = _slashGameInstance.battle;
    const L = be._layout();
    const widthOf = (key) => {
      const sp = be.sprites[key];
      const box = be._contentBox(sp);
      return (L.riku.size / box.h) * (sp.naturalWidth / sp.naturalHeight);
    };
    // The widest pose Riku has, shoved as hard as the engine can shove him.
    const w = Math.max(widthOf('riku-idle'), widthOf('riku-hurt'));
    be._hit('riku', be.rikuMaxHp);
    return { knock: be._rikuKnock, x: L.riku.x, w, W: be.W };
  });
  check('a knocked-back fighter stays on screen',
    onScreen.x + onScreen.knock - onScreen.w / 2 > -onScreen.w,
    `x=${Math.round(onScreen.x)} knock=${Math.round(onScreen.knock)} w=${Math.round(onScreen.w)}`);

  // Lose once, then use the real button at phone-landscape dimensions.
  await page.evaluate(() => _slashGameInstance.battle._checkLose());
  const retry = page.getByRole('button', { name: 'Retry guardian' });
  await retry.waitFor();
  await page.setViewportSize({ width: 740, height: 360 });
  await retry.click();
  check('a guardian rematch keeps the runner score and sound bonus',
    await page.evaluate(() => {
      const g = _slashGameInstance, be = g.battle;
      return g.state === 'battle' && !g.runner && g._lastRunnerScore === 500
        && be._collected.length > 0 && be._charge === 2 && be.bossHp < be.bossMaxHp
        && be.rikuHp === be.rikuMaxHp;
    }));
  const riceBefore = await page.evaluate(() => _slashGameInstance.progress.getRiceGrains());
  await page.evaluate(() => {
    const be = _slashGameInstance.battle;
    be.bossHp = 0;
    be._win();
  });
  await page.getByRole('heading', { name: 'Stage cleared!' }).waitFor();
  check('a rematch clear unlocks the next stage without uninterrupted-clear medals',
    await page.evaluate(before => {
      const g = _slashGameInstance, p = g.progress;
      return p.isUnlocked(4) && !p.getStageMastery(3).noHit && !p.getStageMastery(3).speedClear
        && g._battleResults.riceEarned === p.getRiceGrains() - before;
    }, riceBefore));
  await page.getByRole('button', { name: 'World map' }).click();

  // ── The shareable end card ─────────────────────────────────
  const card = await page.evaluate(async () => {
    const g = _slashGameInstance;
    const stage = PHONICS_DATA.stageList[2];
    g.stageId = 3;
    g._battleResults = { learnedWords: stage.words.slice(0, 4).map(w => w.word) };
    const blob = await g._composeEndCard(stage);
    if (!blob) return { ok: false, why: 'no blob' };
    const bitmap = await createImageBitmap(blob);
    return { ok: true, bytes: blob.size, w: bitmap.width, h: bitmap.height, type: blob.type };
  });
  check('the win composes a shareable card',
    card.ok && card.w === 1200 && card.h === 630 && card.bytes > 20000 && card.bytes < 600000,
    card.ok ? `${card.w}x${card.h}, ${Math.round(card.bytes / 1024)}KB ${card.type}` : card.why);

  // The capstone buttons used to run off short screens. Test the actual
  // story controls on a phone-sized viewport and ensure replay isn't paid twice.
  const storyBefore = await page.evaluate(() => {
    const g = _slashGameInstance;
    g.stageId = 5;
    g.progress.completeStage(5, 0);
    g.state = 'stage-win';
    g._showCampaignCard('won');
    return g.progress.getRiceGrains();
  });
  const read = page.getByRole('button', { name: 'Listen with Riku' });
  const nextSentence = page.getByRole('button', { name: 'Next sentence' });
  const listenSentence = page.getByRole('button', { name: 'Read to me' });
  for (let replay = 0; replay < 2; replay++) {
    await read.click();
    const count = await page.evaluate(() => PHONICS_DATA.getStage(5).sentences.length);
    for (let i = 0; i < count; i++) { await listenSentence.click(); await nextSentence.click(); }
  }
  check('the story scroll can be read in phone landscape and rewards once',
    await page.evaluate(before => _slashGameInstance.progress.getRiceGrains() - before === 50, storyBefore));
  await page.getByRole('button', { name: 'World map' }).click();

  // ── The review loop ────────────────────────────────────────
  // The ladder is the game's reason to come back, so the whole round trip is
  // checked here: due words in, a fight that ends with the list, grades out.
  const review = await page.evaluate(async () => {
    const g = _slashGameInstance;
    const L = window.Review.shared();
    L.reset();
    const seed = [];
    for (const st of PHONICS_DATA.stageList.slice(0, 4)) {
      for (const w of st.words.slice(0, 2)) seed.push(w.word);
    }
    seed.forEach(w => L.introduce(w, 1));
    const due = L.todaysQueue().length;

    g.battle = null;
    g.state = 'mode-select';
    g._startReview();
    if (g.state !== 'review') return { failed: 'did not enter review', due };
    const engine = g.review;
    const words = engine.stage.words.length;
    const notAStage = engine.stage.id === 0;

    for (let i = 0; i < 900 && g.state === 'review'; i++) {
      const be = g.review;
      if (!be) break;
      if (be.state === 'primer') { be._primerAge = 999; be._dismissPrimer(); }
      else if (be.state === 'duel') {
        for (const t of be._pattern.targets(be._round) || []) {
          const r = be._pattern.resolve(be._round, t.id);
          if (r && r.correct) { be._apply(r); break; }
        }
      }
      await new Promise(r => setTimeout(r, 30));
    }
    return {
      due, words, notAStage,
      state: g.state,
      disposed: engine._destroyed,
      summary: g._reviewSummary,
      after: L.stats(),
    };
  });
  check('a review session is built from the words that are due',
    review.words === review.due && review.due > 0,
    `${review.words} words for ${review.due} due`);
  check('a review clears no campaign progress', review.notAStage === true);
  check('a review ends when its word list does', review.state === 'review-done',
    review.summary ? `${review.summary.correct}/${review.summary.words} first try` : review.state);
  check('a completed review releases its old combat input handlers', review.disposed === true);
  check('answering moves words up the ladder',
    review.after && review.after.doneToday >= review.words && review.after.due === 0,
    JSON.stringify(review.after));

  // The stopping cue: once the day's practice is done the game says so.
  const stop = await page.evaluate(() => {
    const L = window.Review.shared();
    return { done: L.doneForToday(), queue: L.todaysQueue().length };
  });
  check('the game stops asking once the day is done',
    stop.done === true && stop.queue === 0, JSON.stringify(stop));

  // A shared ?s=<stage> link must land on that stage without granting it.
  {
    const p2 = await browser.newPage({ viewport: { width: 390, height: 660 }, hasTouch: true });
    p2.on('pageerror', e => pageErrors.push(String(e)));
    await p2.goto(`http://127.0.0.1:${port}/index.html?s=12`, { waitUntil: 'domcontentloaded' });
    const startPreview = p2.getByRole('button', { name: 'Start run' });
    await startPreview.waitFor();
    check('the shared stage card fits portrait touch screens',
      await p2.getByRole('dialog').evaluate(el => {
        const r = el.getBoundingClientRect();
        return r.top >= 0 && r.bottom <= window.innerHeight && el.scrollHeight <= r.height + 1;
      }));
    await startPreview.tap();
    const landed = await p2.waitForFunction(
      () => typeof _slashGameInstance !== 'undefined' && _slashGameInstance
         && _slashGameInstance.state === 'runner',
      null, { timeout: 45000 }).then(() => true).catch(() => false);
    const info = landed ? await p2.evaluate(() => ({
      stage: _slashGameInstance.stageId,
      preview: !!_slashGameInstance._previewStage,
      ownNext: _slashGameInstance.progress.nextStageId(30),
    })) : null;
    check('a shared link opens the stage it names', !!info && info.stage === 12,
      info ? `stage ${info.stage}, preview ${info.preview}` : 'never reached the runner');
    check('a shared link grants no progress', !!info && info.ownNext === 1,
      info ? `their own next stage is still ${info.ownNext}` : '');
    const baseline = await p2.evaluate(() => {
      const g = _slashGameInstance;
      const r = g.runner;
      const before = JSON.stringify(g.progress.data);
      r.coins[0].collected = true;
      r.done = true;
      r.outcome = 'flag';
      return before;
    });
    await p2.waitForFunction(() => _slashGameInstance.state === 'battle');
    const portraitArena = await p2.evaluate(() => {
      const be = _slashGameInstance.battle;
      const { riku, boss } = be._layout();
      return riku.maxWidth + boss.maxWidth <= be.W
        && riku.size <= be.W * 0.28 + 1 && boss.size <= be.W * 0.34 + 1;
    });
    check('portrait arena leaves room for both fighters', portraitArena);
    await p2.evaluate(() => {
      const be = _slashGameInstance.battle;
      be._completeRound({ expected: '' }, be._words[0], 'first');
      be.bossHp = 0;
      be._win();
    });
    await p2.getByRole('heading', { name: 'Stage cleared!' }).waitFor();
    check('playing and winning a preview writes no campaign or review progress',
      await p2.evaluate(before => JSON.stringify(_slashGameInstance.progress.data) === before
        && window.Review.shared().stats().total === 0, baseline));
    await p2.getByRole('button', { name: 'Start my adventure' }).tap();
    check('a preview links back to the player’s own adventure',
      await p2.getByRole('heading', { name: 'First Sound Forest' }).isVisible());
    await p2.evaluate(() => {
      const g = _slashGameInstance;
      g.progress.unlockStage(6);
      g._launchStage(6);
    });
    await p2.getByRole('button', { name: 'Start run' }).tap();
    await p2.getByRole('heading', { name: 'Match sounds to letters' }).waitFor();
    await p2.getByRole('button', { name: 'Hear the sound' }).tap();
    await p2.getByRole('button', { name: 'm', exact: true }).tap();
    check('a warm-up slip cues another listen without advancing',
      await p2.getByText('Listen once more and try again.').isVisible());
    const bank = await p2.evaluate(() => PHONICS_DATA.letterBridge.map(q => q.sound));
    for (let i = 0; i < bank.length; i++) {
      await p2.getByRole('button', { name: bank[i], exact: true }).tap();
      await p2.getByRole('button', { name: i === bank.length - 1 ? 'Start run' : 'Next sound' }).tap();
    }
    check('the letter bridge leads directly to the first CVC run',
      await p2.evaluate(() => _slashGameInstance.state === 'runner'
        && _slashGameInstance.stageId === 6 && window.localStorage.getItem('samurice_letter_bridge') === 'done'));
    await p2.close();
  }

  // Exercise the World 1 runner and rhyme controls on a phone, using the live
  // buttons and canvas taps. Audio is optional and never submits an answer.
  const soundPage = await browser.newPage({ viewport: { width: 390, height: 660 }, hasTouch: true });
  soundPage.on('pageerror', e => pageErrors.push(String(e)));
  await soundPage.goto(`http://127.0.0.1:${port}/index.html?s=3`, { waitUntil: 'domcontentloaded' });
  await soundPage.getByRole('button', { name: 'Hear example' }).waitFor();
  check('the World 1 stage guide displays the worked rhyme',
    await soundPage.getByText(/Example: .* rhymes with/i).isVisible());
  await soundPage.getByRole('button', { name: 'Start run' }).tap();
  await soundPage.waitForFunction(() => _slashGameInstance.state === 'runner');
  const coinCheck = await soundPage.evaluate(() => {
    const g = _slashGameInstance;
    const c = g.runner.coins[0];
    const art = g.sprites['phonics-coin'];
    if (!c || !art?.naturalWidth) return false;
    const label = c.phoneme;
    const fallback = c.constructor._sprite(label, c.r);
    const drawn = c.constructor._sprite(label, c.r, art);
    const px = canvas => Array.from(canvas.getContext('2d').getImageData(
      0, 0, canvas.width, canvas.height).data);
    const blank = px(c.constructor._sprite('', c.r, art));
    const rendered = px(drawn);
    return /[a-z]/.test(label) && fallback !== drawn
      && rendered.some((channel, i) => channel !== blank[i])
      && drawn === c.constructor._sprite(label, c.r, art);
  });
  check('the runner uses loaded coin art and caches its live letter overlay', coinCheck);
  await soundPage.evaluate(() => {
    const g = _slashGameInstance;
    g.runner.done = true;
    g.runner.outcome = 'flag';
  });
  await soundPage.waitForFunction(() => _slashGameInstance.battle?.state === 'primer'
    && _slashGameInstance.battle._primerAge > 20);
  await soundPage.evaluate(() => _slashGameInstance.battle.canvas.focus());
  await soundPage.keyboard.press('Enter');
  await soundPage.waitForFunction(() => _slashGameInstance.battle?.state === 'duel');
  const hearWord = soundPage.getByText('Listen to a word', { exact: true });
  await hearWord.tap();
  const audioPick = soundPage.getByRole('group', { name: 'Listen to a rhyme choice' })
    .getByRole('button').first();
  const previewed = await audioPick.innerText();
  await soundPage.evaluate(() => {
    const be = _slashGameInstance.battle;
    window._heardRhyme = [];
    be.audio.playWord = word => window._heardRhyme.push(word);
  });
  await audioPick.tap();
  check('optional rhyme audio plays only the selected word and never answers the question',
    await soundPage.evaluate(word => {
      const be = _slashGameInstance.battle;
      return window._heardRhyme.at(-1) === word && be._round.choicePreviewed
        && be._round.got === 0 && be._attempts === 0;
    }, previewed));
  await hearWord.tap();
  const rightRhyme = await soundPage.evaluate(() => {
    const be = _slashGameInstance.battle;
    const t = be._round.stones.find(stone => stone.rhymes);
    const bounds = be.canvas.getBoundingClientRect();
    return { x: bounds.left + t.x * bounds.width / be.W, y: bounds.top + t.y * bounds.height / be.H };
  });
  await soundPage.touchscreen.tap(rightRhyme.x, rightRhyme.y);
  check('a visible rhyme word can be tapped directly',
    await soundPage.evaluate(() => _slashGameInstance.battle._round.got === 1));
  await soundPage.close();

  // Verify all six guardians from real campaign links. Use the public
  // start buttons on mobile and advance the actual combat engine between
  // rounds, rather than assuming the phase data reaches the UI.
  for (const id of [5, 10, 15, 20, 25, 30]) {
    const guided = await browser.newPage({ viewport: { width: 390, height: 660 }, hasTouch: true });
    guided.on('pageerror', e => pageErrors.push(String(e)));
    await guided.goto(`http://127.0.0.1:${port}/index.html?s=${id}`, { waitUntil: 'domcontentloaded' });
    await guided.getByRole('button', { name: 'Start run' }).tap();
    await guided.waitForFunction(() => _slashGameInstance.state === 'runner');
    await guided.evaluate(() => {
      const g = _slashGameInstance;
      g.runner.done = true;
      g.runner.outcome = 'flag';
    });
    const begin = guided.getByRole('button', { name: 'Start this part' });
    const actual = [];
    const plan = await guided.evaluate(n => PHONICS_DATA.getStage(n).lessonBlocks, id);
    let total = 0;
    for (let block = 0; block < plan.length; block++) {
      if (block % 2 === 1) {
        const jump = guided.getByRole('button', { name: 'Jump', exact: true });
        await jump.waitFor();
        const priorHp = await guided.evaluate(() => _slashGameInstance.battle.rikuHp);
        if (id === 5 && block === 1 && process.env.POLISH_SHOTS) {
          await guided.setViewportSize({ width: 390, height: 844 });
          await guided.waitForFunction(() => {
            const b = _slashGameInstance.battle;
            return b.H === 844 && b._age - b._wave.start > 70;
          });
          await guided.screenshot({ path: path.join(process.env.POLISH_SHOTS, 'guardian-390x844.png') });
        }
        await jump.tap();
        await begin.waitFor();
        check(`guardian ${id} jump returns to phonics without skipping a skill`,
          await guided.evaluate(hp => _slashGameInstance.battle.rikuHp === hp, priorHp));
      } else await begin.waitFor();
      check(`guardian ${id} announces part ${block + 1} without a rotate overlay`,
        (await guided.locator('.cb-coach').innerText()).includes(`Part ${block + 1} of 4`)
        && !await guided.locator('#rotatePrompt').isVisible());
      await begin.tap();
      const played = await guided.evaluate(({first, rounds}) => {
        const be = _slashGameInstance.battle;
        const skills = [];
        let protectedFromSkip = true;
        if (first) {
          be._charge = be._chargeMax;
          be._streak = 100;
          be._unleashSpecial();
          protectedFromSkip = be._lessonSolved === 0 && be.bossHp >= 1 && be.state === 'duel';
          be._streak = 0;
          // A coached miss cannot advance a part.
          be._apply({ correct: false, given: 'wrong', expected: 'sound' });
          protectedFromSkip &&= be._lessonSolved === 0;
        }
        for (let i = 0; i < rounds; i++) {
          if (be.state !== 'duel') return { skills, protectedFromSkip };
          const round = be._round;
          skills.push(be._pattern.skill(round));
          const targets = be._pattern.targets(round).filter(t =>
            be._pattern.id === 'sound-strike' ? t.idx === round.answerIdx :
              be._pattern.id === 'echo-duel' ? t.rhymes :
                be._pattern.id === 'flash-guard' ? t.correct :
                  be._pattern.id === 'sound-cleave' ? round.boundaries.includes(t.gap) : true);
          for (const t of targets) {
            const result = be._pattern.resolve(round, t.id);
            if (result?.correct) be._apply(result);
          }
          be._freeze = 0;
          be._age = be._nextRoundAt;
          be.update(1 / 60);
        }
        return { skills, protectedFromSkip, cleared: be._lessonSolved };
      }, { first: block === 0, rounds: plan[block].rounds });
      actual.push(...played.skills);
      total += plan[block].rounds;
      check(`guardian ${id} part ${block + 1} needs ${plan[block].rounds} correct rounds`,
        played.protectedFromSkip && played.skills.length === plan[block].rounds && played.cleared === total);
    }
    const expected = plan.flatMap(part => Array(part.rounds).fill(part.skill));
    check(`guardian ${id} uses only its announced skill in each block`,
      actual.join(',') === expected.join(','), actual.join(', '));
    await guided.getByRole('heading', { name: id === 30 ? 'Journey complete!' : 'World complete!' }).waitFor();
    await guided.close();
  }

  // Isolate these real touch presses in fresh mobile pages: pause and
  // swipe probes elsewhere in this smoke run deliberately manipulate focus.
  for (const [width, height] of [[844, 390], [390, 844]]) {
    const phone = await browser.newPage({ viewport: { width, height }, hasTouch: true, isMobile: true });
    phone.on('pageerror', e => pageErrors.push(String(e)));
    await phone.goto(`http://127.0.0.1:${port}/index.html`, { waitUntil: 'domcontentloaded' });
    await phone.locator('#launchSlashBtn').tap();
    await phone.waitForFunction(() => _slashGameInstance?.state === 'runner' &&
      _slashGameInstance.runner._age > 2 && _slashGameInstance._stateEntryFade < 0.05);
    // Pin simulation just above a landing so browser frame timing cannot
    // make a real touch tap miss the ten-frame jump buffer window.
    const shortVy = await phone.evaluate(() => {
      const r = _slashGameInstance.runner, p = r.player;
      r.update = () => {};
      r._setDown(r._startWorldX);
      p.jump(); p.releaseJump();
      const expected = p.vy;
      r._setDown(r._startWorldX);
      p.y -= 2 * p.k;
      p.onGround = false;
      p.vy = 4 * p.k;
      return expected;
    });
    await phone.locator('#dpadJump').tap();
    check(`a real early touch tap queues a jump at ${width}×${height}`, await phone.evaluate(() => {
      const p = _slashGameInstance.runner.player;
      return p._jumpBuffer > 0 && !p._bufferedJumpHeld;
    }));
    check(`released buffered touch keeps the short hop at ${width}×${height}`, await phone.evaluate(expected => {
      const r = _slashGameInstance.runner, p = r.player;
      p.update(r.groundY, [], r.audio);
      return Math.abs(p.vy - expected) < 0.001 && !p._holdingJump && !p._jumpBuffer;
    }, shortVy));
    await phone.evaluate(() => {
      const r = _slashGameInstance.runner, p = r.player;
      r._setDown(r._startWorldX);
      p.y -= 2 * p.k;
      p.onGround = false;
      p.vy = 4 * p.k;
    });
    await phone.locator('#dpadJump').tap();
    await phone.locator('#slashPauseBtn').tap();
    await phone.waitForFunction(() => _slashGameInstance.runner._paused);
    check(`pausing clears a queued touch jump at ${width}×${height}`, await phone.evaluate(() =>
      _slashGameInstance.runner.player._jumpBuffer === 0));
    await phone.locator('#slashPauseBtn').tap();
    await phone.waitForFunction(() => !_slashGameInstance.runner._paused);
    check(`Resume allows a normal landing, not a surprise hop at ${width}×${height}`, await phone.evaluate(() => {
      const r = _slashGameInstance.runner, p = r.player;
      p.update(r.groundY, [], r.audio);
      delete r.update;
      return p.onGround && !p._holdingJump && p.vy === 0;
    }));
    if (process.env.PAUSE_SHOTS) {
      fs.mkdirSync(process.env.PAUSE_SHOTS, { recursive: true });
      await phone.locator('#runnerControls').waitFor({ state: 'visible' });
      await phone.screenshot({ path: path.join(process.env.PAUSE_SHOTS, `buffered-jump-${width}x${height}.png`) });
    }
    await phone.close();
  }

  // A Resume gesture is not a playfield gesture. Reproduce the drag on
  // both phone orientations while Giri's real Stage 1 clue is available.
  for (const [width, height] of [[844, 390], [390, 844]]) {
    const phone = await browser.newPage({ viewport: { width, height }, hasTouch: true, isMobile: true });
    phone.on('pageerror', e => pageErrors.push(String(e)));
    await phone.goto(`http://127.0.0.1:${port}/index.html`, { waitUntil: 'domcontentloaded' });
    await phone.locator('#launchSlashBtn').tap();
    await phone.waitForFunction(() => _slashGameInstance?.state === 'runner' && _slashGameInstance.runner._age > 2);
    await phone.evaluate(() => {
      const r = _slashGameInstance.runner, f = r.soundFork;
      r.player.worldX = f.x0 - r.player.w / 2 + 10 * r.player.k;
      r.player.y = r.groundY - r.player.h;
      r.player.vx = 0;
    });
    const hear = phone.locator('#hearRunnerGate'), controls = phone.locator('#runnerControls');
    await hear.waitFor({ state: 'visible' });
    await phone.locator('#slashPauseBtn').tap();
    await phone.waitForFunction(() => _slashGameInstance.runner._paused && _slashGameInstance.runner._pauseResumeBtnRect);
    const steps = await phone.evaluate(() => _slashGameInstance._stagePlaySteps);
    await phone.waitForTimeout(300);
    check(`pause hides clue and D-pad at ${width}×${height}`,
      !await hear.isVisible() && !await controls.isVisible());
    check(`pause does not consume replay time at ${width}×${height}`,
      await phone.evaluate(n => _slashGameInstance._stagePlaySteps === n, steps));
    const cdp = await phone.context().newCDPSession(phone);
    const resume = await phone.evaluate(() => {
      const g = _slashGameInstance, r = g.runner._pauseResumeBtnRect, b = g.canvas.getBoundingClientRect();
      return { x: b.left + (r.x + r.w / 2) * b.width / g.W, y: b.top + (r.y + r.h / 2) * b.height / g.H };
    });
    await cdp.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: [{ ...resume, id: 1 }] });
    await phone.waitForFunction(() => !_slashGameInstance.runner._paused);
    await cdp.send('Input.dispatchTouchEvent', { type: 'touchMove', touchPoints: [{ x: resume.x, y: resume.y - 75, id: 1 }] });
    check(`dragging during Resume does not jump at ${width}×${height}`, await phone.evaluate(() => {
      const r = _slashGameInstance.runner;
      return !r._swipeJumped && !r.player._holdingJump;
    }));
    await cdp.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] });
    await hear.waitFor({ state: 'visible' });
    check(`clue and movement controls return on Resume at ${width}×${height}`, await controls.isVisible());
    if (process.env.PAUSE_SHOTS) {
      fs.mkdirSync(process.env.PAUSE_SHOTS, { recursive: true });
      await phone.screenshot({ path: path.join(process.env.PAUSE_SHOTS, `resumed-${width}x${height}.png`) });
    }
    await cdp.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: [{ ...resume, id: 2 }] });
    await cdp.send('Input.dispatchTouchEvent', { type: 'touchMove', touchPoints: [{ x: resume.x, y: resume.y - 75, id: 2 }] });
    check(`fresh playfield swipe still jumps at ${width}×${height}`,
      await phone.evaluate(() => _slashGameInstance.runner._swipeJumped));
    await cdp.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] });
    // Enter the late blend trail. Hold a genuine recorded /c/ decode until
    // after pause/resume, then verify it cannot leak into the resumed run.
    await phone.evaluate(async () => {
      const g = _slashGameInstance;
      g.stageId = 29;
      g._previewStage = true;
      g._startRunner();
      const r = g.runner, f = r.soundFork, a = g.audio;
      f.clueHeard = true;
      r.player.worldX = f.x0 - r.player.w / 2 - 40 * r.player.k;
      r.player.y = r.groundY - r.player.h;
      const pre = a._preloadPhoneme.bind(a), realPlay = a._playBuffer.bind(a);
      const buffer = await pre('c');
      if (!buffer) throw new Error('Missing recorded /c/ clip');
      delete a.buffers.ph_c;
      // Startup preloads can refill ph_c on a fast browser. Force the
      // controlled cold decode rather than relying on an empty cache race.
      let held = true;
      const pending = new Promise(resolve => { window.releaseClue = () => {
        held = false;
        a.buffers.ph_c = buffer;
        a._preloadPhoneme = pre;
        resolve(buffer);
      }; });
      window.cluePlays = [];
      window.clueWaits = 0;
      a._preloadPhoneme = key => {
        if (key === 'c') { window.clueWaits++; return pending; }
        return pre(key);
      };
      a._playBuffer = (...args) => {
        if (held && args[0] === 'ph_c') return false;
        const played = realPlay(...args);
        if (played && args[0].startsWith('ph_')) window.cluePlays.push(args[0]);
        return played;
      };
    });
    // The old stage's touch gesture and DOM button can still be settling.
    // Exercise the same production clue handler deterministically; the
    // pause/resume below exercises the production pause handler.
    await phone.evaluate(() => {
      const r = _slashGameInstance.runner;
      if (r.stage.id !== 29 || r.soundFork?.cueWord !== 'crash') {
        throw new Error('Expected the Stage 29 crash clue');
      }
      r._speakForkCue('choice');
      if (!window.clueWaits) {
        throw new Error('Cold blend did not request /c/: ' + JSON.stringify({
          paused: r._paused, done: r.done, muted: r.audio?.isMuted,
          sound: r.soundFork?.cueWord, mode: r.soundFork?.cueMode,
        }));
      }
    });
    await phone.evaluate(() => {
      // The pause buttons and touch gestures were exercised immediately
      // above on Stage 1. This separate regression controls the actual
      // runner pause state while the real recording is held in decode.
      const r = _slashGameInstance.runner;
      r._togglePause();
      if (!r._paused) throw new Error('Stage 29 did not pause');
      r._togglePause();
      if (r._paused) throw new Error('Stage 29 did not resume');
      window.releaseClue();
    });
    await phone.waitForTimeout(500);
    check(`cold old blend stays silent after Resume at ${width}×${height}`,
      await phone.evaluate(() => window.cluePlays.length === 0));
    await phone.evaluate(() => _slashGameInstance.runner._speakForkCue('choice'));
    await phone.waitForFunction(() => window.cluePlays.includes('ph_sh'), null, { timeout: 10000 });
    check(`fresh clue plays the four recorded sounds at ${width}×${height}`,
      await phone.evaluate(() => window.cluePlays.join(',') === 'ph_c,ph_r,ph_a,ph_sh'));
    if (process.env.PAUSE_SHOTS) {
      await phone.screenshot({ path: path.join(process.env.PAUSE_SHOTS, `blend-clue-${width}x${height}.png`) });
    }
    await phone.close();
  }

  // The shop used to buy on touchstart, before a swipe could scroll.
  // Use actual Chromium touch events over an affordable item at both
  // phone sizes, then prove a deliberate tap still buys exactly once.
  for (const [width, height] of [[844, 390], [390, 844]]) {
    const phone = await browser.newPage({ viewport: { width, height }, hasTouch: true, isMobile: true });
    phone.on('pageerror', e => pageErrors.push(String(e)));
    await phone.goto(`http://127.0.0.1:${port}/index.html`, { waitUntil: 'domcontentloaded' });
    await phone.locator('#mc-modes-link').tap();
    await phone.waitForFunction(() => _slashGameInstance?.state === 'mode-select'
      && _slashGameInstance._modeSelectRects?.length);
    const point = async r => phone.evaluate(r => {
      const g = _slashGameInstance, b = g.canvas.getBoundingClientRect();
      return { x: b.left + (r.x + r.w / 2) * b.width / g.W,
        y: b.top + (r.y + r.h / 2) * b.height / g.H };
    }, r);
    const tap = async r => {
      const p = await point(r);
      await phone.touchscreen.tap(p.x, p.y);
    };
    const shop = await phone.evaluate(() => {
      const g = _slashGameInstance;
      g.progress.addRiceGrains(2000);
      return g._modeSelectRects.find(r => r.action === 'shop');
    });
    await tap(shop);
    await phone.waitForFunction(() => _slashGameInstance.state === 'shop'
      && _slashGameInstance._shopListBand);
    const read = () => phone.evaluate(() => {
      const g = _slashGameInstance;
      return { rice: g.progress.getRiceGrains(),
        owned: g.progress.ownsItem('sword-golden'), scroll: g._shopScroll, state: g.state };
    });
    const buy = () => phone.evaluate(() => {
      const r = _slashGameInstance._shopItemRects.find(r => r.item.id === 'sword-golden');
      return { x: r.bx, y: r.by, w: r.bw, h: r.bh };
    });
    const cdp = await phone.context().newCDPSession(phone);
    const at = await point(await buy());
    const before = await read();
    await cdp.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: [{ ...at, id: 1 }] });
    const down = await read();
    for (let i = 1; i <= 8; i++) {
      await cdp.send('Input.dispatchTouchEvent', {
        type: 'touchMove', touchPoints: [{ x: at.x, y: at.y - i * 12, id: 1 }],
      });
    }
    await cdp.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] });
    await phone.waitForTimeout(100);
    const after = await read();
    check(`shop swipe never spends rice at ${width}×${height}`,
      !down.owned && !after.owned && down.rice === before.rice
      && after.rice === before.rice && after.state === 'shop'
      && (width < height || after.scroll > 0));
    // Blank space above the cards has no invisible purchase or Back target.
    await tap({ x: 8, y: 87, w: 5, h: 5 });
    check(`a blank shop tap stays in the shop at ${width}×${height}`,
      (await read()).state === 'shop');
    await tap(await buy());
    await phone.waitForFunction(() => _slashGameInstance.progress.ownsItem('sword-golden'));
    await phone.waitForTimeout(350);
    check(`a deliberate shop tap spends exactly 300 rice at ${width}×${height}`,
      (await read()).rice === before.rice - 300);
    if (process.env.SHOP_SHOTS) {
      fs.mkdirSync(process.env.SHOP_SHOTS, { recursive: true });
      await phone.screenshot({ path: path.join(process.env.SHOP_SHOTS, `shop-${width}x${height}.png`) });
    }
    await tap(await phone.evaluate(() => _slashGameInstance._shopBackRect));
    check(`the explicit Back button works at ${width}×${height}`, (await read()).state === 'mode-select');
    await phone.close();
  }

  check('no page errors', pageErrors.length === 0, pageErrors.slice(0, 3).join(' | '));
  check('no failed requests', badRequests.length === 0, badRequests.slice(0, 3).join(' | '));

  await browser.close();
  server.close();

  console.log(steps.join('\n'));
  if (fail.length) {
    console.error(`\n${fail.length} smoke check(s) failed: ${fail.join(', ')}`);
    process.exitCode = 1;
  } else {
    console.log('\nAll smoke checks passed.');
  }
})();
