'use strict';
// Reachability judged by Riku's real jump, not by hand-picked distances.
//
// The arcs below are recorded by running the game's own RunnerPlayer
// physics (gravity, jump velocity, air control, hold-to-jump-higher) frame
// by frame. Every gap, ledge and sound in all 30 stages is then checked
// against those recorded arcs, with Riku's actual feet and body boxes.
// If someone retunes gravity or the jump, these tests re-judge every stage.
const test = require('node:test');
const assert = require('node:assert/strict');
const { loadScript } = require('./helpers/loadScript');

const noop = () => {};
const { ArrayOps } = loadScript('js/core/arrays.js');
const { STAGE_LAYOUTS } = loadScript('js/levels/stageLayouts.js', { capture: ['STAGE_LAYOUTS'] });
const { RunnerPlayer, R_SPRING_VEL, R_MAX_SPD } = loadScript('js/runnerEngine.js', {
  capture: ['RunnerPlayer', 'R_SPRING_VEL', 'R_MAX_SPD'],
  STAGE_LAYOUTS, ArrayOps,
  document: { addEventListener: noop, removeEventListener: noop },
  AbortController: class { constructor() { this.signal = {}; } abort() {} },
});

const H = 520;          // layouts are authored at this height (k = 1)
const G = 5000;         // a ground line far below: nothing in the way
const make = () => {
  const p = new RunnerPlayer(G, 900, H, {}, {});
  p.terrain = [];
  p.pits = [{ x: -1e9, w: 2e9 }]; // open air under him once he leaves
  p.worldX = 1000; p.screenX = 0;
  p.y = G - p.h; p.onGround = true;
  return p;
};

// Record one arc: feet offset (dx, rise) and body box each frame.
function arc({ spring = false, speed = R_MAX_SPD } = {}) {
  const p = make();
  p.vx = speed;
  if (spring) { p.onGround = false; p.vy = R_SPRING_VEL * p.k; p._holdingJump = false; } else p.jump();
  const x0 = p.worldX, out = [];
  for (let f = 0; f < 240; f++) {
    p.applyInput(speed > 0 ? { right: true } : {}, 1e9);
    p.update(G, []);
    const rise = G - (p.y + p.h);
    const b = p.body();
    out.push({ dx: p.worldX - x0, rise, vy: p.vy, bodyX: b.x - p.screenX, bodyW: b.w, bodyTop: (p.y + p.h) - b.y });
    if (rise < -400) break;
  }
  return out;
}
const p0 = make();
const inset = p0._footInset();
const FEET = p0.w - 2 * inset;      // width of the stance; one foot on an edge holds
const JUMP = arc();
const STILL = arc({ speed: 0 });
const SPRING = arc({ spring: true });
const APEX = Math.max(...JUMP.map(f => f.rise));

// Furthest Riku's front foot gets past his takeoff edge by the time his
// feet come down through height `h` above it (null: the arc never gets there).
function reachAt(trajectory, h) {
  for (let i = 1; i < trajectory.length; i++) {
    const a = trajectory[i - 1], b = trajectory[i];
    if (b.vy > 0 && a.rise >= h && b.rise <= h) return b.dx + FEET;
  }
  return null;
}

function supportsOf(L) {
  const out = [];
  const pits = [...L.pits].sort((a, b) => a.x - b.x);
  let gx = 0;
  for (const p of pits) { out.push({ x0: gx, x1: p.x, up: 0 }); gx = p.x + p.w; }
  out.push({ x0: gx, x1: L.length, up: 0 });
  for (const t of L.terrain || []) if (!t.bamboo) out.push({ x0: t.x, x1: t.x + t.w, up: t.up });
  for (const p of L.platforms || []) out.push({ x0: p.x, x1: p.x + p.w, up: p.up });
  for (const l of L.lifts || []) out.push({ x0: l.x, x1: l.x + l.w, up: l.to });
  for (const r of L.rafts || []) out.push({ x0: r.from, x1: r.to + r.w, up: r.up || 0, raft: true });
  return out;
}
const surfaceAt = (L, x) => Math.max(0, ...(L.terrain || []).filter(t => !t.bamboo && x >= t.x && x < t.x + t.w).map(t => t.up));

test('the recorded jump matches the numbers the stages were designed around', () => {
  // A sanity check that the recorder drives the real physics.
  assert.ok(APEX > 200 && APEX < 240, `apex ${APEX}`);
  const flat = reachAt(JUMP, 0);
  assert.ok(flat > 300 && flat < 420, `flat reach ${flat} (front foot past the takeoff edge)`);
  assert.equal(reachAt(JUMP, APEX + 5), null, 'nothing above the apex is reachable');
  assert.ok(Math.max(...SPRING.map(f => f.rise)) > APEX * 1.5, 'a spring outjumps a jump');
});

test('every gap is crossable on Riku\'s real arc, with 10% to spare for a late takeoff', () => {
  let edges = 0;
  for (const [id, L] of Object.entries(STAGE_LAYOUTS)) {
    for (const pit of L.pits) {
      if ((L.rafts || []).some(r => r.from <= pit.x + 30 && r.to + r.w >= pit.x + pit.w - 30)) continue;
      const near = { x0: -Infinity, x1: pit.x, up: surfaceAt(L, pit.x - 1) };
      const far = { x0: pit.x + pit.w, x1: Infinity, up: surfaceAt(L, pit.x + pit.w + 1) };
      const steps = (L.platforms || []).filter(p => p.x < pit.x + pit.w && p.x + p.w > pit.x)
        .map(p => ({ x0: p.x, x1: p.x + p.w, up: p.up }));
      const nodes = [near, ...steps, far];
      const can = (a, b) => {
        const gap = b.x0 - a.x1;
        if (gap <= 0) return b.up - a.up <= APEX * 0.9; // overlapping: a climb
        const reach = reachAt(JUMP, b.up - a.up);
        return reach !== null && gap <= reach * 0.9;
      };
      const seen = new Set([near]);
      const queue = [near];
      while (queue.length) {
        const a = queue.shift();
        for (const b of nodes) if (!seen.has(b) && can(a, b)) { seen.add(b); queue.push(b); edges++; }
      }
      assert.ok(seen.has(far), `stage ${id}: Riku's jump cannot cross the ${pit.w}px gap at ${pit.x}`);
    }
  }
  assert.ok(edges > 30, `${edges} jumps checked`);
});

test('every ledge is climbable on the real arc, or has a spring or lift beside it', () => {
  for (const [id, L] of Object.entries(STAGE_LAYOUTS)) {
    const terrain = [...(L.terrain || [])].sort((a, b) => a.x - b.x);
    for (const t of terrain) {
      if (t.bamboo) continue; // a grove is cut, not climbed
      const before = terrain.find(u => u.x + u.w === t.x);
      const rise = t.up - (before ? before.up : 0);
      // Feet must clear the lip on the way up and come down onto it.
      if (reachAt(JUMP, rise) !== null && rise <= APEX * 0.95) continue;
      const spring = (L.springs || []).some(sp => sp.x + (sp.w || 84) >= t.x - 10 && sp.x < t.x);
      const lift = (L.lifts || []).some(l => l.x + l.w >= t.x - 10 && l.x < t.x && l.to >= t.up);
      assert.ok(spring || lift, `stage ${id}: ${rise}px ledge at ${t.x} is above the real jump (${APEX.toFixed(0)}px)`);
    }
  }
});

// Can Riku's body, on some arc launched from somewhere on `s`, touch a coin?
// Uses the game's own rule: within 1.18 radii of his body box (less 5px
// for the coin's bob, at its worst).
function touches(trajectories, s, coin) {
  const reach = coin.r * 1.18 - 5;
  for (const tr of trajectories) {
    const frames = [{ dx: 0, rise: 0, bodyX: tr[0].bodyX, bodyW: tr[0].bodyW, bodyTop: p0.h * 0.5 }, ...tr];
    for (const f of frames) {
      // Feet height above the ground line, and the body's vertical span.
      const feet = s.up + f.rise;
      const top = feet + f.bodyTop;
      const dy = coin.h > top ? coin.h - top : coin.h < feet ? feet - coin.h : 0;
      if (dy >= reach) continue;
      // Takeoff can be anywhere on s: the body sweeps an x range.
      const lo = (Number.isFinite(s.x0) ? s.x0 - inset : -Infinity) + f.dx + f.bodyX;
      const hi = (Number.isFinite(s.x1) ? s.x1 - p0.w + inset : Infinity) + f.dx + f.bodyX + f.bodyW;
      const dx = coin.x < lo ? lo - coin.x : coin.x > hi ? coin.x - hi : 0;
      if (Math.hypot(dx, dy) < reach) return true;
    }
  }
  return false;
}

test('every sound can be touched by Riku\'s body on a real jump, a spring, or walking past', () => {
  const R = 34, STAND_MID = Math.round(H * 0.08);
  let checked = 0;
  for (const [id, L] of Object.entries(STAGE_LAYOUTS)) {
    const supports = supportsOf(L);
    const springs = (L.springs || []).map(sp => ({ x0: sp.x, x1: sp.x + (sp.w || 84), up: surfaceAt(L, sp.x) }));
    for (const slot of L.words) {
      for (const pt of slot) {
        const coin = { x: pt.x, h: pt.up + STAND_MID, r: R };
        const ok = supports.some(s => touches([JUMP, STILL], s, coin))
          || springs.some(s => touches([SPRING], s, coin));
        assert.ok(ok, `stage ${id}: the sound at x=${pt.x}, ${pt.up}px up, is out of every real arc`);
        checked++;
      }
    }
  }
  assert.ok(checked > 100, `${checked} sounds`);
});

test('every raft\'s trip touches both banks within a real jump', () => {
  let rafts = 0;
  for (const [id, L] of Object.entries(STAGE_LAYOUTS)) {
    for (const r of L.rafts || []) {
      const pit = L.pits.find(p => r.from <= p.x + 30 && r.to + r.w >= p.x + p.w - 30);
      if (!pit) continue;
      const up = r.up || 0;
      const board = reachAt(JUMP, up - surfaceAt(L, pit.x - 1));
      const alight = reachAt(JUMP, surfaceAt(L, pit.x + pit.w + 1) - up);
      // At the near end of its run the raft is r.from..r.from+w; at the far end r.to..r.to+w.
      assert.ok(board !== null && r.from - pit.x <= board * 0.9, `stage ${id}: raft at ${r.from} too far from the near bank`);
      assert.ok(alight !== null && pit.x + pit.w - (r.to + r.w) <= alight * 0.9, `stage ${id}: raft stops short of the far bank`);
      rafts++;
    }
  }
  assert.ok(rafts > 0);
});

test('the new replay trails are reachable without a power-up or a word boost', () => {
  for (const [id, L] of Object.entries(STAGE_LAYOUTS)) {
    const trail = (L.platforms || []).filter(p => p.trailStep != null)
      .sort((a, b) => a.trailStep - b.trailStep);
    if (!trail.length) continue;
    const first = trail[0];
    assert.ok(!L.pits.some(p => first.x - 100 >= p.x && first.x - 100 < p.x + p.w),
      `stage ${id}: a safe takeoff before the first perch`);
    assert.ok(first.up <= APEX * 0.78, `stage ${id}: first perch within a normal jump`);
    for (let i = 1; i < trail.length; i++) {
      const prev = trail[i - 1], next = trail[i];
      const gap = next.x - prev.x - prev.w;
      const reach = reachAt(JUMP, next.up - prev.up);
      assert.ok(reach !== null && gap <= reach * 0.8, `stage ${id}: perch ${i} is reachable without a boost`);
    }
    assert.ok(L.soundFork.to < L.flag, `stage ${id}: rejoins before the finish`);
  }
});
