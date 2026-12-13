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
 *   rhythm       hold right, tap jump (and swing the sword) every 40 frames. Run at 8 timing
 *                offsets and reported as a clear rate: against moving
 *                parts a blind rhythm sometimes gets lucky, so one run
 *                says little; how often it gets lucky is the measure.
 *
 * and two that look:
 *
 *   sighted      a careful player: jumps at edges, walls and enemies,
 *                cuts bamboo groves, waits for rafts and lifts, rides them still. Springs fire
 *                when walked onto, so it needs no rule for those.
 *   clumsy       the same plan, carried out like a young child: each jump
 *                anywhere from 20px late to 70px early, held for a random
 *                4–14 frames, plus the odd jump for no reason. After a
 *                fall or a hit it tries again differently and a little
 *                steadier (15% per mistake, never better than half its
 *                starting noise: children do not become precise just
 *                by failing). Run with 8 seeds. Real playtests are rare;
 *                this is the stand-in, and it is generous in one way a
 *                child is not: it knows where everything is.
 *
 * A well-made stage is cleared by `sighted` without a fall or a hit, by
 * `clumsy` nearly always (falls are fine: they cost a retry, not a heart),
 * and rarely by the blind three.
 *
 *   npm run autopilot                       all 30 stages at 900x520
 *   npm run autopilot -- --stages 1,6,30
 *   npm run autopilot -- --stages 6 --sizes 900x520,390x844,1280x720,740x360
 *
 * `--gate` turns it into a CI check: it exits 1 if any stage is cleared
 * by `idle` or `hold-right`, not cleared cleanly by `sighted`, or cleared
 * by `clumsy` fewer than 7 times in 8. The beat-jumper is reported, not
 * gated: an introductory stage may stay easy. `--out file.json` saves
 * every run for comparison between releases.
 */
'use strict';
const http = require('http');
const fs = require('fs');
const path = require('path');
const { chromium } = require('playwright');

const ROOT = path.resolve(__dirname, '..');
const { summarize } = require('./autopilotSummary');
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
const CLUMSY_RUNS = 8;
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
function playStage([stage, policy, seed, maxFrames]) {
  const g = _slashGameInstance;
  g.stageId = stage;
  g._startRunner();
  g._runnerCountdownAge = -1;
  const r = g.runner;
  r._relaxedMode = false;          // timer on, so "idle" can actually lose
  const p = r.player;
  let hits = 0;
  const hitsAt = [];
  const takeDamage = p.takeDamage.bind(p);
  p.takeDamage = a => { const took = takeDamage(a); if (took) { hits++; hitsAt.push(Math.round(p.worldX)); } return took; };

  // Deterministic noise for the clumsy policy.
  let rng = (seed * 2654435761 + 1) >>> 0;
  const rand = () => { rng = (rng * 1664525 + 1013904223) >>> 0; return rng / 4294967296; };
  const clumsy = policy === 'clumsy';
  const leads = new Map();
  // How early (px before the spot a careful player would pick) to act on
  // obstacle `key`. Clumsy picks once per obstacle: from 20px late to 70px early.
  // Distances are in layout px (a 520px-tall screen); K converts.
  const K = p.k || 1;
  // After each mistake (a fall, or getting hurt) the child tries again
  // differently, and a little steadier: timing is re-rolled and the
  // noise shrinks by 15%, down to half at most.
  let steadiness = 1, seenMistakes = 0;
  const lead = (key, base) => {
    if (!clumsy) return base * K;
    const mistakes = (r.pitFalls || 0) + hits;
    if (mistakes !== seenMistakes) { seenMistakes = mistakes; leads.clear(); steadiness = Math.max(0.5, steadiness * 0.85); }
    if (!leads.has(key)) leads.set(key, (base + (rand() * 90 - 20) * steadiness) * K);
    return leads.get(key);
  };
  const holdFor = full => (clumsy ? Math.round(full - rand() * 10 * steadiness) : full);

  const inset = Math.round(p.w * 0.2);
  const pits = r.pits || [];
  const terrain = r.terrain || [];
  const G = r.groundY;
  const lifts = r.movingPlatforms.filter(m => m._moveType === 'v');
  const rafts = r.movingPlatforms.filter(m => m._moveType !== 'v');
  const raftOver = pit => rafts.find(m => m._originX - m._amplitude >= pit.x - 30 * K && m._originX - m._amplitude < pit.x + pit.w);
  const enemies = () => [
    ...r.minions.map(e => ({ e, top: e.groundY, stomp: true })),
    ...r.shellDinos.map(e => ({ e, top: e.groundY, stomp: true })),
    ...r.spinyDinos.map(e => ({ e, top: e.groundY, stomp: false })),
  ].filter(o => !o.e.defeated);

  let f = 0, held = 0;
  const jump = (h) => { p.jump(); held = h; };
  while (!r.done && f < maxFrames) {
    r.keys.right = policy !== 'idle';
    if (policy === 'rhythm') {
      if ((f + seed) % 40 === 0) p.jump();
      if ((f + seed) % 40 === 12) p.releaseJump();
      if ((f + seed) % 40 === 24) p.slash?.(); // mashes every button, sword too
    }
    if (policy === 'sighted' || clumsy) {
      if (held > 0 && --held === 0) p.releaseJump();
      const front = p.worldX + p.w - inset;
      const back = p.worldX + inset;
      const feet = p.y + p.h;
      const ride = r.movingPlatforms.includes(p._standingOn) ? p._standingOn : null;
      if (ride && ride._moveType !== 'v') {
        // Raft: ride still; hop off once it reaches the far bank.
        const pit = pits.find(q => ride.worldX >= q.x - 30 * K && ride.worldX < q.x + q.w);
        r.keys.right = false;
        // (never later than the raft's furthest reach, or it rides forever)
        const reach = ride._originX + ride._amplitude + ride.w - 4 * K;
        const at = pit ? Math.min(reach, pit.x + pit.w - lead('off' + pit.x, 12)) : Infinity;
        if (ride.worldX + ride.w >= at && p.onGround) { r.keys.right = true; jump(6); }
      } else if (ride) {
        // Lift: ride up; step off onto the ledge once above it.
        const ledge = terrain.find(t => t.x >= ride.worldX + ride.w - 10 * K && t.x < ride.worldX + ride.w + 60 * K);
        r.keys.right = !!ledge && ride.worldY < G - ledge.up - 6 * K;
      } else if (p.onGround) {
        // Nearest thing ahead that asks for an action.
        const wall = terrain.filter(t => t.x >= front - 4 && G - t.up < feet - 6).sort((a, b) => a.x - b.x)[0];
        const pitAhead = pits.filter(q => q.x + 4 >= front - 40 * K && q.x + q.w > back).sort((a, b) => a.x - b.x)[0];
        const platEnd = p._standingOn ? p._standingOn.worldX + p._standingOn.w : Infinity;
        const terrUnder = terrain.find(t => back < t.x + t.w && front > t.x && Math.abs(G - t.up - feet) < 3);
        const foe = enemies().map(o => ({ ...o, d: o.e.worldX - front }))
          .filter(o => o.d > -20 * K && o.d < 220 * K && Math.abs(o.top + o.e.h - feet) < 30 * K)
          .sort((a, b) => a.d - b.d)[0];
        // On ice, stopping takes room: Riku slides vx / (1 - 0.965) px. A
        // careful player sees the ice coming, not only once standing on it.
        const icyAhead = p._onIcyPlatform || terrain.some(t => t.icy && t.x < front + 260 * K && t.x + t.w > front);
        const slide = icyAhead ? Math.max(0, p.vx) / 0.035 : 0;
        const lift = wall && lifts.find(l => l.worldX + l.w >= wall.x - 40 && l.worldX < wall.x);
        const pitAfterTerrain = terrUnder && pits.find(q => Math.abs(q.x - (terrUnder.x + terrUnder.w)) < 40 * K);

        if (wall && wall.bamboo && front >= wall.x - lead('cut' + wall.x, 30)) {
          p.slash?.();                    // a grove: cut it (retries until it falls)
        } else if (lift && wall.up > 200 * K && front + slide >= lift.worldX - 40 * K) {
          // Wait for the lift at the bottom, then hop on.
          r.keys.right = false;
          const atBottom = lift.worldY >= lift._originY + lift._amplitude - 6;
          if (atBottom && front >= lift.worldX - 30 * K) { r.keys.right = true; jump(5); }
          else if (front < lift.worldX - 30 * K) r.keys.right = true;
        } else if (pitAhead && raftOver(pitAhead) && front + slide >= pitAhead.x - 30 * K) {
          const ferry = raftOver(pitAhead);
          r.keys.right = false;
          if (ferry.worldX <= pitAhead.x + 25 * K) { r.keys.right = true; jump(5); }
        } else if (foe && foe.d < Math.max(30 * K, lead('foe' + foe.e.worldX, foe.stomp ? 95 : 130) * Math.abs(p.vx) / (6 * K))) {
          // (timed to his speed: slower means jump closer)
          jump(holdFor(14));
        } else if (wall && front >= wall.x - lead('wall' + wall.x, 30) && wall.up - (terrUnder ? terrUnder.up : 0) <= 210 * K) {
          jump(holdFor(14));
        } else if (pitAhead && !p._standingOn && front >= pitAhead.x - lead('pit' + pitAhead.x, 24)) {
          jump(holdFor(14));
        } else if (pitAfterTerrain && front >= terrUnder.x + terrUnder.w - lead('tend' + terrUnder.x, 24)) {
          jump(holdFor(14));
        } else if (front >= platEnd - lead('plat' + platEnd, 24) && !r.platforms.concat(r.movingPlatforms)
          .some(q => q !== p._standingOn && !q.broken && q.worldX <= platEnd + 30 * K && q.worldX + q.w > platEnd
            && Math.abs(q.worldY - p._standingOn.worldY) < 30 * K)
          && pits.some(q => q.x <= platEnd + 10 * K && q.x + q.w > platEnd)) {
          // End of a platform with a gap below and nothing alongside to walk onto.
          jump(holdFor(14));
        } else if (clumsy && rand() < 1 / 240) {
          jump(holdFor(10));           // a jump for no reason, as children do
        }
      }
    }
    const gate = r.soundGate;
    r.keys.left = false;
    if (gate && ['sighted', 'clumsy', 'rhythm'].includes(policy)) {
      if (gate.state === 'hold' || gate.state === 'bounce') r.keys.right = false;
      if (gate.state === 'pick') {
        const attempt = policy === 'rhythm' && gate.misses === 0 ? seed % 2 : gate.correct;
        r.keys.left = attempt === 0;
        r.keys.right = attempt === 1;
      }
    }
    r.update(1 / 60);
    f++;
  }
  const out = { clear: r.outcome === 'flag', outcome: r.outcome || 'stuck',
    secs: +(f / 60).toFixed(1), falls: r.pitFalls || 0, hits,
    byGap: pits.map(q => q._falls || 0), hitsAt, at: Math.round(p.worldX) };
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
      const rhythm = [], clumsy = [];
      for (const o of RHYTHM_OFFSETS) rhythm.push(await play('rhythm', o));
      for (let seed = 1; seed <= CLUMSY_RUNS; seed++) clumsy.push(await play('clumsy', seed));
      rows.push({
        size: `${vw}x${vh}`, stage,
        idle: await play('idle'),
        hold: await play('hold-right'),
        rhythm,
        sighted: await play('sighted'),
        clumsy,
      });
    }
    await page.close();
  }
  await browser.close();
  server.close();

  const run = c => (c.clear ? 'CLEAR' : c.outcome).padEnd(8) + `${c.secs}s`.padStart(6)
    + (c.falls ? ` ${c.falls}f` : '') + (c.hits ? ` ${c.hits}h` : '');
  const rate = rs => `${rs.filter(c => c.clear).length}/${rs.length}`;
  const avg = (rs, k) => (rs.reduce((n, c) => n + c[k], 0) / rs.length).toFixed(1);
  const many = rs => `${rate(rs)} ${avg(rs, 'falls')}f ${avg(rs, 'hits')}h`;
  console.log('size        stage  hold-right        rhythm (blind)       sighted              clumsy');
  for (const r of rows) {
    console.log(`${r.size.padEnd(11)} ${String(r.stage).padStart(5)}  ${run(r.hold).padEnd(18)}`
      + `${many(r.rhythm).padEnd(21)}${run(r.sighted).padEnd(21)}${many(r.clumsy)}`);
  }
  console.log('\n(f = gaps fallen into, h = hearts lost; rhythm and clumsy: clears/8 runs, then averages)\n');
  const runs = rows.length;
  const total = k => rows.reduce((n, r) => n + r[k].filter(c => c.clear).length, 0);
  console.log(`idle        clears ${rows.filter(r => r.idle.clear).length}/${runs}`);
  console.log(`hold-right  clears ${rows.filter(r => r.hold.clear).length}/${runs}`);
  console.log(`rhythm      clears ${total('rhythm')}/${runs * RHYTHM_OFFSETS.length}`);
  console.log(`sighted     clears ${rows.filter(r => r.sighted.clear).length}/${runs}`
    + `, ${rows.filter(r => r.sighted.clear && !r.sighted.falls && !r.sighted.hits).length} without a fall or a hit`);
  console.log(`clumsy      clears ${total('clumsy')}/${runs * CLUMSY_RUNS}`);
  if (process.argv.includes('--json')) console.log(JSON.stringify(rows));
  const outAt = process.argv.indexOf('--out');
  if (outAt > 0) require('fs').writeFileSync(process.argv[outAt + 1], JSON.stringify(rows, null, 1));

  if (process.argv.includes('--gate')) {
    const fails = [];
    for (const r of rows) {
      const at = `stage ${r.stage} at ${r.size}`;
      if (r.idle.clear) fails.push(`${at}: cleared without touching anything`);
      if (r.hold.clear) fails.push(`${at}: cleared by holding right, never jumping`);
      if (!r.sighted.clear) fails.push(`${at}: a careful player could not finish (${r.sighted.outcome} at x=${r.sighted.at})`);
      else if (r.sighted.falls) fails.push(`${at}: a careful player fell ${r.sighted.falls}x (gaps ${JSON.stringify(r.sighted.byGap)})`);
      const c = r.clumsy.filter(x => x.clear).length;
      if (c < CLUMSY_RUNS - 1) fails.push(`${at}: a clumsy player finished only ${c}/${CLUMSY_RUNS}`);
    }
    // Aggregate thresholds (docs/autopilot/thresholds.json): a slow slide
    // across many stages fails CI even when no single stage breaks a rule.
    const th = JSON.parse(fs.readFileSync(path.join(ROOT, 'docs/autopilot/thresholds.json'), 'utf8'));
    const agg = summarize(rows);
    const check = (ok, msg) => { if (!ok) fails.push(msg); };
    check(agg.sightedCleanShare >= th.sightedCleanShareMin, `sighted clean share ${agg.sightedCleanShare} < ${th.sightedCleanShareMin}`);
    check(agg.clumsyClearShare >= th.clumsyClearShareMin, `clumsy clear share ${agg.clumsyClearShare} < ${th.clumsyClearShareMin}`);
    check(agg.clumsyMeanHeartsLost <= th.clumsyMeanHeartsLostMax, `clumsy hearts lost ${agg.clumsyMeanHeartsLost} > ${th.clumsyMeanHeartsLostMax}`);
    check(agg.clumsyMeanFalls <= th.clumsyMeanFallsMax, `clumsy falls ${agg.clumsyMeanFalls} > ${th.clumsyMeanFallsMax}`);
    check(agg.sightedMedianSecs <= th.sightedMedianSecsMax, `sighted median ${agg.sightedMedianSecs}s > ${th.sightedMedianSecsMax}s`);
    if (fails.length) { console.error('\nGATE FAILED\n  ' + fails.join('\n  ')); process.exit(1); }
    console.log('Gate passed.');
  }
})().catch(e => { console.error(e); process.exit(1); });
