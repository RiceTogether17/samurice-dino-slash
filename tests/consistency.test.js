'use strict';
// Checkpoint, pause and Relaxed Mode mean the same thing in every mode.
const test = require('node:test');
const assert = require('node:assert/strict');
const { loadScript } = require('./helpers/loadScript');

const noop = () => {};
const { ArrayOps } = loadScript('js/core/arrays.js');
const { Input } = loadScript('js/core/input.js', { capture: ['Input'] });
const { PHONICS_DATA } = loadScript('js/phonicsData.js', { capture: ['PHONICS_DATA'] });
const { STAGE_LAYOUTS } = loadScript('js/levels/stageLayouts.js', { capture: ['STAGE_LAYOUTS'] });

// One sandbox per stored setting, so each engine reads its own storage.
function load(stored) {
  const sb = loadScript('js/core/settings.js', { capture: ['Settings'] });
  if (stored != null) sb.localStorage.setItem('samurice_relaxed', stored);
  const eng = loadScript('js/runnerEngine.js', {
    capture: ['RunnerEngine', 'EndlessRunnerEngine', 'R_GROUND_H', 'makeSoundGateQuestion', 'PowerUpItem'],
    STAGE_LAYOUTS, ArrayOps, Input, PHONICS_DATA, Settings: sb.Settings,
    document: { addEventListener: noop, removeEventListener: noop, createElement: () => ({ getContext: () => ({}) }) },
    AbortController: class { constructor() { this.signal = {}; } abort() {} },
  });
  return { Settings: sb.Settings, ...eng };
}
const canvas = { getContext: () => ({}), addEventListener: noop, removeEventListener: noop };
const stage = id => PHONICS_DATA.getStage(id);

test('Relaxed Mode is on unless turned off, and the runner agrees with the menu', () => {
  const fresh = load(null);
  assert.equal(fresh.Settings.relaxed(), true, 'menu button shows ON for a new player');
  assert.equal(new fresh.RunnerEngine(canvas, stage(3), {}, null, 900, 520, {}, null)._relaxedMode, true,
    'so the runner has no countdown either (it used to show one)');
  const off = load('0');
  assert.equal(off.Settings.relaxed(), false);
  assert.equal(new off.RunnerEngine(canvas, stage(3), {}, null, 900, 520, {}, null)._relaxedMode, false);
  // The toggle flips what is shown, from either starting point.
  fresh.Settings.setRelaxed(!fresh.Settings.relaxed());
  assert.equal(fresh.Settings.relaxed(), false);
});

test('a relaxed run never times out; a timed one does', () => {
  for (const [stored, expectEnd] of [[null, false], ['0', true]]) {
    const { RunnerEngine } = load(stored);
    const e = new RunnerEngine(canvas, stage(3), {}, null, 900, 520, {}, null);
    e.timeLeft = 1;
    e.player.applyInput = noop; // stand still at the start
    for (let i = 0; i < 70 && !e.done; i++) e.update(1 / 60);
    assert.equal(!!e.done, expectEnd, `relaxed=${stored}`);
  }
});

test('a spare life is another try even before the checkpoint', () => {
  const { RunnerEngine } = load(null);
  const e = new RunnerEngine(canvas, stage(5), {}, null, 900, 520, {}, null);
  const start = e.player.worldX;
  e.player.worldX += 600;
  e.player.hp = 0;
  e.update(1 / 60);
  assert.ok(!e.done, 'the stage goes on');
  assert.equal(e.lives, 2);
  assert.equal(e.player.worldX, start, 'from the start, as no checkpoint was reached');
  // The checkpoint, once reached, is where the next try begins.
  e._checkpointWorldX = start + 900;
  e.player.hp = 0;
  e.update(1 / 60);
  assert.equal(e.lives, 1);
  assert.equal(e.player.worldX, start + 900);
  // The last life is the last.
  e.player.hp = 0;
  e.update(1 / 60);
  assert.equal(e.done, true);
});

test('Endless pauses: the pause button no longer throws, nothing moves, keys are ignored', () => {
  const { EndlessRunnerEngine } = load(null);
  const e = new EndlessRunnerEngine(canvas, {}, null, null, 900, 520);
  assert.equal(typeof e._togglePause, 'function');
  e.update(1 / 60);
  const before = JSON.stringify([e._age, e._worldX, e.player.y]);
  e._togglePause();
  for (let i = 0; i < 30; i++) e.update(1 / 60);
  assert.equal(JSON.stringify([e._age, e._worldX, e.player.y]), before);
  let drew = false;
  e._drawScene = noop; e._drawPauseOverlay = () => { drew = true; };
  e.draw();
  assert.ok(drew, 'the pause panel is drawn');
  e._togglePause();
  e.update(1 / 60);
  assert.notEqual(JSON.stringify([e._age, e._worldX, e.player.y]), before, 'and play resumes');
});

test('turning the phone mid-stage keeps Riku on screen and keeps the run', () => {
  const { RunnerEngine } = load(null);
  // Started upright (tall), then turned sideways (short): the case that
  // drew Riku and the ground below the bottom of the screen.
  const old = new RunnerEngine(canvas, stage(7), {}, null, 349, 762, {}, null);
  old.player.worldX += 900;
  old.score = 120; old.lives = 2; old.player.hp = 2;
  const coin = old.coins[0];
  coin.collected = true; old.collectedCoinIds.add(`${coin.wordId}-${coin.phIdx}`);
  old.collectedPhonemes.push(coin.phoneme);
  if (old.minions.length) old.minions[0].defeated = true;
  if (old.checkpoint) { old.checkpoint.activated = true; old._checkpointWorldX = old.player.worldX; }

  const e = new RunnerEngine(canvas, stage(7), {}, null, 762, 349, {}, null);
  e.adoptRun(old);
  const feet = e.player.y + e.player.h;
  assert.ok(feet <= e.H && feet >= e.H * 0.5, `Riku's feet at ${feet} on a ${e.H}px screen`);
  assert.ok(e.player.y >= 0, 'his head is on screen too');
  assert.equal(e.player.worldX, Math.round((old.player.worldX) * 349 / 762), 'same point of the journey');
  assert.ok(e.player.screenX >= 0 && e.player.screenX + e.player.w <= e.W, 'and in view horizontally');
  assert.equal(e.score, 120); assert.equal(e.lives, 2); assert.equal(e.player.hp, 2);
  assert.equal(e.collectedCoinIds.size, 1);
  assert.ok(e.coins[0].collected, 'a collected sound stays collected');
  assert.equal(e.collectedPhonemes.length, 1);
  if (old.minions.length) assert.ok(e.minions[0].defeated, 'a beaten enemy stays beaten');
  if (old.checkpoint) assert.ok(e.checkpoint.activated && e._checkpointWorldX > 0);
  assert.equal(e.pitFalls, old.pitFalls, 'a resize is not counted as a fall');
});

test('turning the phone never respawns cleared enemies or loses unclaimed block rewards', () => {
  const { RunnerEngine, PowerUpItem } = load(null);
  const old = new RunnerEngine(canvas, stage(4), {}, null, 390, 844, {}, null);
  assert.ok(old.minions.length >= 2);
  const first = old.minions[0];
  first.defeat(); first.deathFrames = 46;
  // This is the same compaction the live runner performs after the death animation.
  ArrayOps.compact(old.minions, enemy => !enemy.isGone());
  const survivor = old.minions[0];
  survivor.worldX += 12;
  survivor.vx = Math.abs(survivor.vx);
  const count = old.minions.length;
  const shell = old.shellDinos[0];
  assert.ok(shell);
  assert.equal(shell.takeStompHit(), 'shell');
  shell._wakeTimer = 90;
  old.player.boostFrames = 77;
  const unclaimed = new PowerUpItem(500, old.groundY - 50, 'shield-item', null, 'Shield');
  unclaimed._age = 20;
  unclaimed._groundY = old.groundY;
  const claimed = new PowerUpItem(600, old.groundY - 50, 'shield-item');
  claimed.collected = true;
  old.powerUps.push(unclaimed, claimed);
  const newRunner = new RunnerEngine(canvas, stage(4), {}, null, 844, 390, {}, null);
  newRunner.adoptRun(old);
  assert.equal(newRunner.minions.filter(e => !e.defeated).length, count);
  const enemy = newRunner.minions.find(e => !e.defeated);
  assert.ok(Math.abs(enemy.worldX - survivor.worldX * 390 / 844) < 1);
  assert.ok(enemy.vx > 0, 'the survivor keeps moving in the same direction');
  assert.equal(newRunner.shellDinos[0].inShell, true);
  assert.equal(newRunner.shellDinos[0]._wakeTimer, 90);
  assert.equal(newRunner.player.boostFrames, 77);
  assert.equal(newRunner.powerUps.length, 1);
  assert.equal(newRunner.powerUps[0].label, 'Shield');
  assert.equal(newRunner.powerUps[0]._age, 20);
  assert.ok(Math.abs(newRunner.powerUps[0].worldX - unclaimed.worldX * 390 / 844) < 1);
  assert.equal(newRunner.powerUps[0].collected, false);
  const again = new RunnerEngine(canvas, stage(4), {}, null, 390, 844, {}, null);
  again.adoptRun(newRunner);
  assert.equal(again.minions.filter(e => !e.defeated).length, count);
  assert.equal(again.powerUps.length, 1);
  assert.ok(Math.abs(again.powerUps[0].worldX - unclaimed.worldX) < 1);
});

test('turning the phone during Endless keeps the track and Riku on screen', () => {
  const { EndlessRunnerEngine } = load(null);
  const e = new EndlessRunnerEngine(canvas, {}, null, null, 349, 762);
  e._grains.push({ screenX: 300, y: e.groundY - 40, r: 8, collected: false });
  e.relayout(762, 349);
  assert.ok(e.groundY < 349, `ground at ${e.groundY} on a 349px screen`);
  assert.equal(e.player.y + e.player.h, e.groundY, 'Riku stands on it');
  assert.equal(e._grains.at(-1).y, e.groundY - 40, 'grains move with the ground');
});

test('a caught coin says its sound, not its letters (cake: c · long a · k)', () => {
  const { RunnerEngine } = load(null);
  const e = new RunnerEngine(canvas, stage(16), {}, null, 900, 520, {}, null);
  const cake = e.coins.filter(c => c.word === 'cake').map(c => c.sound).join(' ');
  assert.equal(cake, 'c long_a k');
});

test('campaign routes never halt the run and their cues match the stage words', () => {
  const { RunnerEngine } = load(null);
  for (const s of PHONICS_DATA.stageList) {
    const r = new RunnerEngine(canvas, s, {}, null, 390, 844, {}, null);
    assert.equal(r.soundGate, null, 'no forced question in stage ' + s.id);
    if (s.id === 5 || s.id === 10) continue; // already have a replay route
    const trail = r.soundFork;
    assert.ok(trail && trail.from < trail.to && trail.to < r.flag.worldX, 'stage ' + s.id);
    if (!s.isBoss) {
      assert.ok(s.words.some(word => word.word === trail.cueWord));
      assert.notEqual(trail.upper, trail.lower);
    } else assert.equal(trail.cueWord, undefined);
  }
});

test('later-world trails survive rotation over a pit without losing the perch', () => {
  const { RunnerEngine } = load(null);
  for (const id of [6, 13, 18, 21, 30]) {
    const old = new RunnerEngine(canvas, stage(id), {}, null, 390, 844, {}, null);
    const ledge = old.platforms.find(q => q.trailStep === 2);
    const p = old.player;
    p.worldX = ledge.worldX + ledge.w / 2 - p.w / 2;
    p.y = ledge.worldY - p.h;
    p._standingOn = ledge;
    p.onGround = true;
    const next = new RunnerEngine(canvas, stage(id), {}, null, 844, 390, {}, null);
    next.adoptRun(old);
    assert.equal(next.player._standingOn.trailStep, 2);
    assert.equal(next.player.y + next.player.h, next.player._standingOn.worldY);
  }
});

test('only landing on the last high perch records the shortcut', () => {
  const { RunnerEngine } = load(null);
  for (const id of [6, 13, 18, 21, 28, 30]) {
    let secrets = 0;
    const e = new RunnerEngine(canvas, stage(id), {}, null, 844, 390, {}, { recordSecret() { secrets++; } });
    const { player:p, soundFork:f } = e;
    const first = e.platforms.find(q => q.trailStep === 0);
    const last = e.platforms.filter(q => q.trailStep != null).at(-1);
    p.worldX = first.worldX; p._standingOn = first;
    e._updateSoundFork(); assert.equal(secrets, 0);
    p.worldX = f.x - p.w / 2 + 5; p._standingOn = null;
    e._updateSoundFork(); assert.equal(secrets, 0);
    p._standingOn = last;
    e._updateSoundFork(); e._updateSoundFork();
    assert.equal(secrets, 1);
    assert.equal(f.choice, 'upper');
  }
});

test('the wrong gate sends Riku back without taking a heart', () => {
  const { RunnerEngine, makeSoundGateQuestion } = load(null);
  const e = new RunnerEngine(canvas, stage(6), {}, null, 390, 844, {}, null);
  const q = e.soundGate = { ...makeSoundGateQuestion(e.stage, PHONICS_DATA), x: 2900, state: 'approach', misses: 0 };
  const hp = e.player.hp;
  e.player.worldX = q.x - e.player.w / 2;
  e.keys.right = true;
  e._updateSoundGate();
  assert.equal(q.state, 'hold');
  e._updateSoundGate();
  assert.equal(q.state, 'hold', 'holding right from the run does not choose');
  e.keys.right = false;
  e._updateSoundGate();
  assert.equal(q.state, 'pick');
  e.player.worldX += (q.correct ? -1 : 1) * (e._gateWidth() + 4);
  e._updateSoundGate();
  assert.equal(q.state, 'bounce');
  assert.equal(q.misses, 1);
  assert.equal(e.player.hp, hp);
  for (let i = 0; i < 12; i++) e._updateSoundGate();
  e.player.worldX += (q.correct ? 1 : -1) * (e._gateWidth() + 4);
  e._updateSoundGate();
  assert.equal(q.state, 'solved');
});

test('rotation keeps cut bamboo cleared and its timber bridge restored', () => {
  const { RunnerEngine } = load(null);
  const old = new RunnerEngine(canvas, stage(10), {}, null, 390, 844, {}, null);
  const timber = old.terrain.find(t => t.bamboo && t.fells);
  const wall = old.terrain.find(t => t.bamboo && !t.fells);
  assert.ok(timber && wall);
  old._fell(timber);
  old._cutBambooIds.add(wall.layoutId);
  old.terrain.splice(old.terrain.indexOf(wall), 1);
  const next = new RunnerEngine(canvas, stage(10), {}, null, 844, 390, {}, null);
  next.adoptRun(old);
  assert.ok(!next.terrain.some(t => [timber.layoutId, wall.layoutId].includes(t.layoutId)));
  assert.ok(next.platforms.some(p => p.felled && !p.hidden && !p.broken));
  assert.equal(next.timberFelled, old.timberFelled);
});

test('both forest routes stay playable, with no grade or gated progress', () => {
  const { RunnerEngine } = load(null);
  for (const [w,h] of [[390,844],[844,390],[900,520],[740,360]]) {
    for (const desired of ['upper','ground']) {
      let secrets = 0;
      const e = new RunnerEngine(canvas, stage(1), {}, null, w, h, {},
        { recordSecret(id) { assert.equal(id, 1); secrets++; } });
      const {soundFork:f,player:p} = e;
      assert.equal(e.soundGate, null);
      const hp = p.hp;
      // Begin on the real floor before the fork. Use the actual movement
      // and platform physics, not a mock of the route-selection helper.
      e._setDown(f.from - p.w / 2 - 115 * p.k);
      let jumped = false, held = 0;
      for (let i = 0; i < 380 && p.worldX < f.to + 80 * p.k; i++) {
        e.keys.right = true;
        if (desired === 'upper' && !jumped && p.onGround) {
          p.jump(); jumped = true; held = 20;
        }
        if (held > 0 && --held === 0) p.releaseJump();
        e.update();
      }
      assert.equal(f.choice, desired,`${w}×${h} ${desired}`);
      assert.equal(f.revealed, desired === 'upper');
      assert.equal(secrets, desired === 'upper' ? 1 : 0);
      assert.equal(p.hp, hp);
      assert.equal(e.pitFalls, 0);
      assert.ok(p.worldX >= f.to);
      assert.ok(!e.done); // both continue onwards, not to a penalty screen
    }
  }
});

test('the forest keeps its route, reveal and upper footing through rotation', () => {
  const { RunnerEngine } = load(null);
  const e = new RunnerEngine(canvas, stage(1), {}, null, 390, 844, {}, null);
  const {player:p,soundFork:f} = e;
  const ledge = e.platforms.find(q => q.worldX === f.from);
  p._standingOn = ledge;
  p.y = ledge.worldY - p.h;
  p.worldX = f.x - p.w / 2 + 4;
  e._updateSoundFork();
  assert.equal(f.choice, 'upper');
  const next = new RunnerEngine(canvas, stage(1), {}, null, 844, 390, {}, null);
  next.adoptRun(e);
  assert.ok(next.soundFork.revealed && next.secretFound);
  assert.equal(next.soundFork.choice, 'upper');
  assert.equal(next.player._standingOn.worldX, next.soundFork.from);
  assert.equal(next.player.y + next.player.h, next.player._standingOn.worldY);
});

test('World 1 last-sound, rhyme and middle-sound trails can be crossed without a coin or a prompt', () => {
  const { RunnerEngine } = load(null);
  for (const [id, expected] of [[2, 't'], [3, 'hat'], [4, 'a']]) {
    for (const [w, h] of [[390, 844], [844, 390], [900, 520], [740, 360]]) {
      for (const upper of [false, true]) {
        let discoveries = 0;
        const e = new RunnerEngine(canvas, stage(id), {}, null, w, h, {}, {
          recordSecret() { discoveries++; },
        });
        const { soundFork: f, player: p } = e;
        assert.equal(f.upper, expected);
        assert.equal(e.soundGate, null);
        e._setDown(f.from - p.w / 2 - 95 * p.k);
        if (upper) p.jump();
        for (let i = 0; i < 400 && p.worldX < f.to + 70 * p.k; i++) {
          e.keys.right = true;
          if (upper && i === 21) p.releaseJump();
          if (!upper) p.slash(); // the lower trail is the existing patrol challenge
          e.update();
        }
        assert.equal(f.choice, upper ? 'upper' : 'ground', `${id} at ${w}×${h}`);
        assert.equal(discoveries, upper ? 1 : 0);
        assert.ok(!e.done && e.pitFalls === 0 && p.worldX >= f.to);
        if (upper) assert.equal(p.hp, 3, 'the upper trail really bypasses the patrol');
      }
    }
  }
});

test('campaign braking improves stopping distance without retuning the jump arc', () => {
  const { RunnerEngine } = load(null);
  const one = new RunnerEngine(canvas, stage(1), {}, null, 900, 520, {}, null).player;
  const two = new RunnerEngine(canvas, stage(6), {}, null, 900, 520, {}, null).player;
  two.trailControls = false;
  for (const p of [one, two]) { p.onGround = true; p.vx = 7; p.applyInput({}, 1e6); }
  assert.ok(one.vx < two.vx);
  for (const p of [one, two]) { p.onGround = true; p.vx = 0; p.jump(); p.applyInput({ right: true }, 1e6); }
  assert.equal(one.vy, two.vy);
  assert.equal(one.vx, two.vx);
});

test('late runner pickups speak each sight word once and never read syllable fragments', () => {
  const { RunnerEngine, makeSoundGateQuestion } = load(null);
  for (const [id, name, expected] of [
    [21, 'said', ['said']], [26, 'tiger', ['tiger']], [27, 'cupcake', ['cup','cake','cupcake']],
    [28, 'banana', ['banana']], [29, 'crash', ['c','r','a','sh','crash']], [30, 'cake', ['c','long_a','k','cake']],
  ]) {
    const e = new RunnerEngine(canvas, stage(id), {}, null, 390, 844, {}, null);
    const heard = [];
    e.audio = { sfxCoin: noop, playWord: w => heard.push(w), playPickupPhoneme: s => heard.push(s) };
    const wordId = e.stage.words.findIndex(w => w.word === name);
    for (const tile of PHONICS_DATA.getRunnerCoinTiles(e.stage.words[wordId])) {
      e._onCoinCollect({ ...tile, wordId, word: name, sx: 100, worldY: 300 });
    }
    assert.deepEqual(heard, expected, name);
  }
  const gate = makeSoundGateQuestion(stage(30), PHONICS_DATA);
  const target = stage(30).words.find(w => w.word === gate.target);
  assert.ok(target.chunkWord && !target.compound);
  assert.equal(gate.labels[gate.correct], target.phonemes.length + ' syllables');
});

test('all six sky trails can be cleared using normal jumps and survive a resize', () => {
  const { RunnerEngine } = load(null);
  for (const id of [1,6,11,16,21,26]) {
    const progress = { getStage: () => ({ completedAt: 1 }), recordSkyTrail: () => true };
    const make = (w,h) => new RunnerEngine(canvas, stage(id), {}, null, w,h, {}, progress);
    const e = make(900,520), p = e.player;
    const steps = e.platforms.filter(x => x.skyStep != null);
    assert.equal(steps.length, 3);
    const frame = (keys = {}) => {
      for (const ledge of steps) ledge.updateFragile();
      p.applyInput(keys, e.levelW);
      p.screenX = p.worldX;
      e.platforms.forEach(ledge => ledge.updateScreen(0));
      p.update(e.groundY, e.platforms);
      e._updateSkyTrail();
    };
    frame();
    const leap = step => {
      p.jump();
      const target = step.worldX + step.w / 2;
      for (let f = 0; f < 90 && !p.onGround; f++) {
        const x = p.worldX + p.w / 2;
        frame({ right:x < target - 24, left:x > target + 24 });
      }
      assert.equal(p._standingOn?.skyStep, step.skyStep, 'stage ' + id + ' at ' + p.worldX);
    };
    for (const step of steps) leap(step);
    if (id === 6) { p.slash(); frame(); }
    if (id === 21) for (let i = 0; i < 20; i++) frame();
    if (id === 26) { leap(steps[2]); leap(steps[2]); }
    assert.ok(e._sky.won, 'world ' + e.stage.world);
    const score = e.score;
    frame(); assert.equal(e.score, score);
    const turned = make(390,844);
    turned.adoptRun(e);
    assert.ok(turned._sky.won);
    assert.equal(turned.player._standingOn.skyStep, 2);
  }
});

test('Daily practice waits in relaxed mode and extends the clock without changing Endless', () => {
  for (const relaxed of [true, false]) {
    const { EndlessBattleEngine } = loadScript('js/endlessBattle.js', {
      capture: ['EndlessBattleEngine'], PHONICS_DATA, Settings: { relaxed: () => relaxed },
      document: { addEventListener: noop },
    });
    class Battle extends EndlessBattleEngine {
      _buildOverlay() {}
      _showResult() { this._state = 'result'; }
    }
    const make = daily => new Battle(canvas, {}, { word: 'hope', phonemes: ['h','o','pe'] },
      {}, null, 390, 844, noop, false, 0, daily);
    const daily = make(true), endless = make(false);
    assert.deepEqual([...daily._labels], ['h','o_e','p']);
    endless.update(4.6);
    assert.equal(endless._result, 'timeout');
    daily.update(17.9);
    assert.equal(daily._state, 'blend');
    daily.update(100);
    assert.equal(daily._result, relaxed ? null : 'timeout');
  }
});

test('portrait camera shows more trail without rescaling controls or altering the jump', () => {
  const { RunnerEngine } = load(null);
  const phone = new RunnerEngine(canvas, stage(2), {}, null, 390, 844, {}, null);
  const wide = new RunnerEngine(canvas, stage(2), {}, null, 1200, 844, {}, null);
  assert.ok(phone._viewWidth > 1.4 * phone.W);
  assert.equal(wide._viewWidth, 1200);
  assert.equal(phone.W, 390);
  assert.equal(phone.player.h, wide.player.h);
  phone.player.jump();
  wide.player.jump();
  assert.equal(phone.player.vy, wide.player.vy);
});

test('Hear clue plays a real challenge on approach when the trail has no model', () => {
  const { RunnerEngine } = load(null);
  for (const [id, expected] of [[13, 'ship'], [29, 'crash']]) {
    for (const [w, h] of [[390, 844], [844, 390]]) {
      const e = new RunnerEngine(canvas, stage(id), {}, null, w, h, {}, null);
      const { soundFork: f, player: p } = e;
      const calls = [];
      e.audio = {
        playWord(word) { calls.push(['word', word]); },
        playBlendSequence(sounds) { calls.push(['blend', Array.from(sounds)]); },
      };
      assert.equal(f.modelWord, undefined);
      const moveTo = x => { p.worldX = x - p.w / 2; };
      moveTo(f.x0 - 60 * p.k);
      assert.equal(e._forkClue(), null);
      moveTo(f.x0 - 46 * p.k);
      assert.equal(e._forkClue(), 'choice');
      e._speakForkCue('model'); // an absent example cannot override the clue
      assert.deepEqual(calls, []);
      e._speakForkCue();
      assert.equal(f.cueHighlight, 'choice');
      assert.equal(f.clueHeard, false, 'manual replay does not suppress the automatic cue');
      const word = e.stage.words.find(word => word.word === expected);
      assert.deepEqual(calls, [id === 13
        ? ['word', expected]
        : ['blend', Array.from(PHONICS_DATA.soundsOf(word))]]);
      moveTo(f.to + 1);
      assert.equal(e._forkClue(), null);
    }
  }
});

test('First Sound Forest still offers the worked example before the challenge', () => {
  const { RunnerEngine } = load(null);
  const e = new RunnerEngine(canvas, stage(1), {}, null, 390, 844, {}, null);
  const { soundFork: f, player: p } = e;
  p.worldX = f.x0 - p.w / 2;
  assert.equal(e._forkClue(), 'model');
  p.worldX = f.x1 - p.w / 2;
  assert.equal(e._forkClue(), 'choice');
});
