'use strict';
// The Bamboo Dojo (stage 10): the felled-bamboo bridge, the secret room,
// the high route, the in-level boss arrival, and Giri.
const test = require('node:test');
const assert = require('node:assert/strict');
const { loadScript } = require('./helpers/loadScript');

const noop = () => {};
const { ArrayOps } = loadScript('js/core/arrays.js');
const { Input } = loadScript('js/core/input.js', { capture: ['Input'] });
const { PHONICS_DATA } = loadScript('js/phonicsData.js', { capture: ['PHONICS_DATA'] });
const { STAGE_LAYOUTS } = loadScript('js/levels/stageLayouts.js', { capture: ['STAGE_LAYOUTS'] });

function load(giri = null) {
  const sb = loadScript('js/core/settings.js', { capture: ['Settings'] });
  if (giri != null) sb.localStorage.setItem('samurice_giri', giri);
  return loadScript('js/runnerEngine.js', {
    capture: ['RunnerEngine', 'R_FELL_FRAMES', 'R_GATE_INTRO', 'R_SLASH_FRAMES'],
    STAGE_LAYOUTS, ArrayOps, Input, PHONICS_DATA, Settings: sb.Settings,
    document: { addEventListener: noop, removeEventListener: noop },
    AbortController: class { constructor() { this.signal = {}; } abort() {} },
  });
}
const E = load();
const canvas = { getContext: () => ({}), addEventListener: noop, removeEventListener: noop };
const make = (lib = E, H = 520) => {
  const e = new lib.RunnerEngine(canvas, PHONICS_DATA.getStage(10), {}, null, 900, H, {}, null);
  e._relaxedMode = true;
  return e;
};
// Put Riku at worldX on the floor there, the camera on him.
const place = (e, x) => { e._setDown(x); e.camOffset = Math.max(0, x - 200); e.player.screenX = x - e.camOffset; };
const swing = e => { e.player._slashCooldown = 0; e.player.slash(); for (let i = 0; i < 12; i++) e.update(1 / 60); };

test('the giant bamboo is a wall, and once cut it falls across the gap as a bridge', () => {
  const e = make();
  const stalk = e.terrain.find(t => t.fells);
  const bridge = e.platforms.find(q => q.felled);
  assert.ok(stalk && bridge && bridge.hidden, 'a standing stalk and no bridge yet');
  const pit = e.pits.find(p => p.x > stalk.x && p.x < stalk.x + 200);
  assert.ok(pit.w > 360, 'the gap is too wide for a standing jump');
  place(e, stalk.x - e.player.w + e.player._footInset() - 2);
  e.player._facing = 1;
  swing(e);
  assert.ok(stalk._felling != null, 'the cut starts the fall');
  assert.ok(e.terrain.includes(stalk) || !bridge.hidden, 'still a wall while it topples');
  for (let i = 0; i < E.R_FELL_FRAMES + 2; i++) e.update(1 / 60);
  assert.ok(!e.terrain.includes(stalk), 'the stalk is down');
  assert.ok(!bridge.hidden && !bridge.broken, 'and is the bridge');
  assert.ok(bridge.worldX <= pit.x && bridge.worldX + bridge.w >= pit.x + pit.w, 'spanning the whole gap');
  // Walk across without jumping.
  e.keys.right = true;
  for (let i = 0; i < 240 && e.player.worldX < pit.x + pit.w + 40; i++) e.update(1 / 60);
  assert.equal(e.pitFalls, 0);
  assert.ok(e.player.worldX > pit.x + pit.w, 'over to the far side on foot');
});

test('the secret room is sealed until the thicket is cut, and finding it is rewarded', () => {
  const e = make();
  const [x0, x1] = [e.secret.x0, e.secret.x1];
  const thicket = e.terrain.find(t => t.bamboo && !t.fells && t.x >= x1);
  const walkway = e.platforms.find(q => q.style === 'dojo' && q.worldX < x0 && q.worldX + q.w > thicket.x + thicket.w);
  assert.ok(thicket && walkway, 'a thicket under the end of a walkway that spans the room');
  // Walking along the walkway does not drop Riku into the room.
  place(e, x0 - 300);
  e.player.y = walkway.worldY - e.player.h;
  e.keys.right = true;
  for (let i = 0; i < 300; i++) e.update(1 / 60);
  assert.equal(e.secretFound, false, 'the walkway is a roof');
  // From outside, facing back at the thicket: cut it, walk in.
  e.keys.right = false;
  place(e, thicket.x + thicket.w - e.player._footInset() + 2);
  e.player._facing = -1;
  swing(e);
  assert.ok(!e.terrain.includes(thicket), 'the thicket is cut');
  let recorded = null;
  e.progress = { recordSecret: id => { recorded = id; } };
  const score = e.score;
  e.keys.left = true;
  for (let i = 0; i < 200 && !e.secretFound; i++) e.update(1 / 60);
  assert.equal(e.secretFound, true);
  assert.equal(e.score - score >= 500, true);
  assert.equal(recorded, 10);
});

test('the high route: posts above the raft, and a ? block in view that a hop from the posts reaches', () => {
  const H = 520, e = make(E, H);
  const river = e.pits.find(p => e.movingPlatforms.some(mp => mp.worldX >= p.x && mp.worldX < p.x + p.w));
  const posts = e.platforms.filter(q => q.fragile && q.worldX >= river.x && q.worldX < river.x + river.w && q.worldY < e.groundY - 80);
  assert.equal(posts.length, 3, 'three cracking posts over the river');
  const block = e.questionBlocks.find(b => b.worldX > posts[0].worldX && b.worldX < posts[1].worldX);
  assert.ok(block, 'a ? block between the first two posts');
  assert.ok(block.worldY >= H * 0.18, 'below the HUD, where it can be seen');
  // From the post, head to the block's underside is a short hop (a full jump rises 222px).
  const fromPost = (posts[0].worldY - e.player.h) - (block.worldY + block.h);
  assert.ok(fromPost >= 0 && fromPost < 120, `a hop from the post reaches it (${fromPost}px)`);
});

test('the boss arrives in the level: no instant cut when Riku reaches the gate', () => {
  const e = make();
  place(e, e.flag.worldX - 60);
  e.keys.right = true;
  for (let i = 0; i < 60 && !e._gateIntro; i++) e.update(1 / 60);
  assert.ok(e._gateIntro, 'the arrival starts');
  assert.equal(e.done, false);
  for (let i = 0; i < E.R_GATE_INTRO + 2; i++) e.update(1 / 60);
  assert.equal(e.done, true);
  assert.equal(e.outcome, 'flag');
});

test('Giri: a rice-ball step after the third fall at one gap, once, and only if he is on', () => {
  for (const [setting, expectStep] of [[null, true], ['0', false]]) {
    const e = make(load(setting));
    const pit = e.pits.find(p => !e.movingPlatforms.some(mp => mp.worldX < p.x + p.w && mp.worldX + mp.w > p.x)); // not the river
    const before = e.platforms.length;
    for (let n = 0; n < 4; n++) {
      e.player.worldX = pit.x + pit.w / 2;
      e.player.y = e.groundY + e.groundH;
      e.player._inPit = pit;
      e.update(1 / 60);
    }
    assert.equal(e.pitFalls, 4);
    const steps = e.platforms.length - before;
    assert.equal(steps, expectStep ? 1 : 0, `giri=${setting}`);
    if (expectStep) {
      const step = e.platforms[e.platforms.length - 1];
      assert.ok(step.worldX > pit.x && step.worldX + step.w < pit.x + pit.w, 'in the middle of the gap');
      assert.ok(e._giri && /rice-ball/.test(e._giri.text));
    }
  }
});

test('Giri: pushing at bamboo for a while without swinging earns a hint', () => {
  const e = make();
  const grove = e.terrain.find(t => t.bamboo && !t.fells && t.up >= 300);
  place(e, grove.x - e.player.w + e.player._footInset() - 1);
  e.keys.right = true;
  for (let i = 0; i < 170; i++) e.update(1 / 60);
  assert.ok(e._giri && /SLASH/.test(e._giri.text), 'Giri says to slash');
});
