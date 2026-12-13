/* A cold, 390-by-844 Play to Stage 1 timing on the Fast 3G CDP preset. */
'use strict';
const fs = require('node:fs');
const path = require('node:path');
const http = require('node:http');
const { URL } = require('node:url');
const zlib = require('node:zlib');
const { chromium } = require('playwright');
const root = path.resolve(process.argv[2] || path.join(__dirname, '..'));
const mime = { html: 'text/html', js: 'text/javascript', css: 'text/css',
  mp3: 'audio/mpeg', webp: 'image/webp', png: 'image/png',
  jpeg: 'image/jpeg', jpg: 'image/jpeg', json: 'application/json', woff2: 'font/woff2' };

async function main() {
  const server = http.createServer((req, res) => {
    const url = new URL(req.url, 'http://127.0.0.1');
    const file = path.resolve(root, '.' + (url.pathname === '/' ? '/index.html' : url.pathname));
    if (!file.startsWith(root + path.sep)) { res.writeHead(404).end(); return; }
    fs.readFile(file, (err, data) => {
      if (err) { res.writeHead(404).end(); return; }
      const ext = path.extname(file).slice(1);
      res.setHeader('Content-Type', mime[ext] || 'application/octet-stream');
      if (['html', 'js', 'css', 'json'].includes(ext)) {
        res.setHeader('Content-Encoding', 'gzip');
        res.end(zlib.gzipSync(data));
      } else res.end(data);
    });
  });
  await new Promise(r => server.listen(0, '127.0.0.1', r));
  const origin = `http://127.0.0.1:${server.address().port}`;
  const browser = await chromium.launch({
    executablePath: process.env.CHROMIUM_PATH || undefined, args: ['--mute-audio'],
  });
  try {
    const page = await browser.newPage({ viewport: { width: 390, height: 844 }, hasTouch: true });
    page.on('pageerror', e => console.error(String(e)));
    const cdp = await page.context().newCDPSession(page);
    await cdp.send('Network.enable');
    await cdp.send('Network.setCacheDisabled', { cacheDisabled: true });
    await cdp.send('Network.emulateNetworkConditions', { offline: false, latency: 150,
      downloadThroughput: 1_600_000 / 8, uploadThroughput: 750_000 / 8, connectionType: 'cellular3g' });
    // Third-party fonts are not a dependency of the local game.
    await cdp.send('Network.setBlockedURLs', { urls: ['*fonts.googleapis.com*', '*fonts.gstatic.com*'] });
    const early = new Set();
    const tally = x => {
      if (x.url().startsWith(origin)) early.add(new URL(x.url()).pathname);
    };
    page.on('request', tally);
    await page.goto(origin, { waitUntil: 'domcontentloaded' });
    await page.evaluate(() => { window._tapAt = performance.now(); });
    await page.locator('#launchSlashBtn').tap();
    const first = await page.waitForFunction(() => {
      const g = _slashGameInstance;
      if (g?.state === 'stage-brief' && g._campaignCard.open) return 'card';
      if (g?.state === 'runner') return 'runner';
      return false;
    });
    let cardMs = null;
    if (await first.jsonValue() === 'card') {
      cardMs = await page.evaluate(() => performance.now() - window._tapAt);
      await page.getByRole('button', { name: 'Start run', exact: true }).tap();
      await page.waitForFunction(() => _slashGameInstance?.state === 'runner'
        || !!_slashGameInstance?._onboardingTutorial?._skipBtnRect);
      const skip = await page.evaluate(() => {
        const t = _slashGameInstance?._onboardingTutorial?._skipBtnRect;
        if (!t) return null;
        const r = document.getElementById('slashCanvas').getBoundingClientRect();
        return [r.left + t.x + t.w / 2, r.top + t.y + t.h / 2];
      });
      if (skip) await page.touchscreen.tap(...skip);
    }
    await page.waitForFunction(() => _slashGameInstance?.state === 'runner'
      && _slashGameInstance._runnerCountdownAge < 0);
    const readyMs = await page.evaluate(() => performance.now() - window._tapAt);
    page.off('request', tally);
    const delayed = [...early].filter(p =>
      /\/dinosaurs\/(velociraptor|brachiosaurus|ankylosaurus|spinosaurus|dilophosaurus)|(?:arena-|ground-w)[2-6]\./.test(p));
    console.log(JSON.stringify({ cardMs: cardMs === null ? null : Math.round(cardMs), readyMs: Math.round(readyMs),
      requests: early.size, laterWorldArtRequests: delayed }, null, 2));
    if (process.argv.includes('--gate') && (readyMs >= 5000 || delayed.length)) process.exitCode = 1;
  } finally {
    await browser.close();
    server.close();
  }
}
main().catch(e => { console.error(e); process.exit(1); });
