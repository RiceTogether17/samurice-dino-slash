'use strict';

// ============================================================
// DINO DASH — Flappy Bird Style Game
// js/game.js
// ============================================================
//
// ┌─ TUNING GUIDE ─────────────────────────────────────────────┐
// │  Constant          Default  Effect                         │
// │  GRAVITY           0.45     How fast the dino falls        │
// │  JUMP_FORCE       -7.0      Upward impulse on tap/space    │
// │  TERMINAL_VEL      11       Max fall speed (cap)           │
// │  PIPE_SPEED_INIT   2.8      Starting obstacle speed        │
// │  PIPE_SPEED_MAX    7.0      Cap on obstacle speed          │
// │  SPEED_INCREMENT   0.18     Speed added per 10 points      │
// │  GAP_INITIAL       175      Starting pipe gap (px)         │
// │  GAP_MIN           120      Minimum pipe gap (px)          │
// │  GAP_SHRINK        3        Gap reduction per 10 pts       │
// │  PIPE_INTERVAL     1800     Ms between pipe spawns         │
// │  SHAKE_DURATION    18       Frames of screen shake         │
// │  SHAKE_MAG         8        Screen shake intensity (px)    │
// │  PARTICLE_COUNT    22       Confetti pieces per score      │
// └────────────────────────────────────────────────────────────┘

// ── RECORDS ──────────────────────────────────────────────────
// One best per mode. 'dinoDashBest' is the key saves already use, so it
// stays the Classic record.
const DASH_MODE_LABEL = { practice: 'Practice', classic: 'Classic', daily: 'Daily', sound: 'Sound Flight' };
function bestKey(mode) {
  return mode === 'daily' ? 'dinoDashBestDaily' : mode === 'sound' ? 'dinoDashBestSound' : 'dinoDashBest';
}
function readBest(mode) {
  try { return parseInt(localStorage.getItem(bestKey(mode)) || '0', 10) || 0; } catch { return 0; }
}

// ── ROUNDRECT POLYFILL ───────────────────────────────────────
if (!CanvasRenderingContext2D.prototype.roundRect) {
  CanvasRenderingContext2D.prototype.roundRect = function (x, y, w, h, r) {
    r = typeof r === 'number' ? r : (Array.isArray(r) ? r[0] : 0);
    this.beginPath();
    this.moveTo(x + r, y);
    this.lineTo(x + w - r, y);
    this.quadraticCurveTo(x + w, y, x + w, y + r);
    this.lineTo(x + w, y + h - r);
    this.quadraticCurveTo(x + w, y + h, x + w - r, y + h);
    this.lineTo(x + r, y + h);
    this.quadraticCurveTo(x, y + h, x, y + h - r);
    this.lineTo(x, y + r);
    this.quadraticCurveTo(x, y, x + r, y);
    this.closePath();
    return this;
  };
}

// ── CONSTANTS ────────────────────────────────────────────────
const GRAVITY         = 0.45;
const JUMP_FORCE      = -7.0;
const TERMINAL_VEL    = 11;
const PIPE_SPEED_INIT = 2.8;
const PIPE_SPEED_MAX  = 7.0;
const SPEED_INCREMENT = 0.18;
const GAP_INITIAL     = 210;
const GAP_MIN         = 150;
const GAP_SHRINK      = 3;
const PIPE_INTERVAL   = 1800;
const PIPE_WIDTH      = 68;
const DINO_W          = 88;
const DINO_H          = 88;
const DINO_X          = 90;
const GROUND_H        = 60;
const SHAKE_DURATION  = 18;
const SHAKE_MAG       = 8;
const PARTICLE_COUNT  = 22;
// Pipes come every 1.8s of *play*: counted in simulation steps, so the
// spacing no longer changes with the display's refresh rate.
const PIPE_INTERVAL_STEPS = Math.round(PIPE_INTERVAL / (1000 / 60));
const SLASH_STEPS     = 10;   // how long a tap's claw swipe can cut
const PRACTICE_SPEED = 2.15;
const PRACTICE_GAP = 260;
const SOUND_GAP = 198;
const BAR_FROM_SCORE  = 3;    // bamboo bars start once the flapping is learnt

// Every length above is tuned for a 700px-tall playfield. S scales them to
// the real one, so a gap is the same share of the screen — and the game
// the same difficulty — on a landscape phone and a portrait tablet.
const REF_H = 700;
let S = 1;
const px = v => v * S;
function setDashScale(H) { S = H / REF_H; return S; }

// Words already played in the campaign extend the eight warm-up sounds.
function soundFlightBank(progress, data) {
  if (!data) return [];
  const bridge = data.letterBridge.map(({ sound, word }) => ({ letter: sound, sound, word }));
  if (!progress?.isUnlocked?.(6)) return bridge;
  const bank = new Map(bridge.map(entry => [entry.letter, entry]));
  const digraphs = /^(sh|ch|th|wh|ph|ng|ck|qu|ee|oo|ai|ay|oa|ea|oi|oy|ow|ou|aw|au|ar|or|er|ir|ur)$/;
  for (const stage of data.stageList) {
    const result = progress.getStage(stage.id);
    if (!result?.completedAt && !(result?.stars > 0)) continue;
    for (const w of stage.words) {
      for (const { label, sound } of data.getRunnerCoinTiles(w)) {
        if (sound && (/^[a-z]$/.test(label) || digraphs.test(label)) && !bank.has(label)) {
          bank.set(label, { letter: label, sound, word: w.word });
        }
      }
    }
  }
  return [...bank.values()];
}

// Avoid pairs with the same sound (c/k/ck, for instance).
function flightSoundFamily(entry) {
  return ({ c: 'k', ck: 'k', ph: 'f', wh: 'w', qu: 'kw' })[entry.sound] || entry.sound;
}

const SKINS = [
  { name: 'Riku & Ptero', file: 'assets/dash/dash-riku-ptero-1.webp',
    flap: 'assets/dash/dash-riku-ptero-2.webp', right: true, fallback: 'assets/sprites/riku-idle.webp' },
  { name: 'Velociraptor', file: 'assets/dinosaurs/velociraptor.webp', flap: 'assets/dash/velociraptor-flap.webp' },
  { name: 'Stego',        file: 'assets/dinosaurs/stegosaurus.webp', flap: 'assets/dash/stegosaurus-flap.webp' },
  { name: 'Triceratops',  file: 'assets/dinosaurs/triceratops.webp', flap: 'assets/dash/triceratops-flap.webp' },
  { name: 'T-Rex Boss',   file: 'assets/dinosaurs/trex.webp', flap: 'assets/dash/trex-flap.webp' },
];

// Painted scenery (docs/art-requests.md, items 1–6). Every piece is
// optional: until an image has loaded, or if it is missing, the shape-drawn
// version below is used instead.
const DASH_ART = {
  bg:     'assets/dash/dash-bg.jpg',
  body:   'assets/dash/dash-bamboo-body.webp',
  cap:    'assets/dash/dash-bamboo-cap.webp',
  bar:    'assets/dash/dash-bamboo-bar.webp',
  lantern: 'assets/dash/dash-sound-lantern.webp',
  ground: 'assets/dash/dash-ground.webp',
  cloud1: 'assets/dash/dash-cloud-1.webp',
  cloud2: 'assets/dash/dash-cloud-2.webp',
  cloud3: 'assets/dash/dash-cloud-3.webp',
};
// Where the grass top sits in dash-ground.webp, as a share of its height.
const DASH_GROUND_SURFACE = 0.35;
// The image set Dash draws from (filled by FlappyGame._loadSprites).
const dashArt = {};
function dashReady(img) { return !!(img && img.complete && img.naturalWidth > 0); }

// Repeat a strip side by side across [x, x + w), tiles counted from
// `anchor`. Edges are whole pixels, so no hairline shows between tiles.
function dashStripX(ctx, img, x, y, w, h, anchor) {
  const tw = h * img.naturalWidth / img.naturalHeight;
  let k = Math.floor((x - anchor) / tw);
  for (;;) {
    const t0 = anchor + k * tw, d0 = Math.max(Math.round(t0), Math.round(x));
    const d1 = Math.min(Math.round(t0 + tw), Math.round(x + w));
    if (d0 >= Math.round(x + w)) break;
    if (d1 > d0) {
      const u0 = (d0 - t0) / tw * img.naturalWidth, u1 = (d1 - t0) / tw * img.naturalWidth;
      ctx.drawImage(img, u0, 0, Math.max(1, u1 - u0), img.naturalHeight, d0, y, d1 - d0, h);
    }
    k++;
  }
}

// ── SEEDED RANDOM (for Daily Challenge) ─────────────────────
function seededRandom(seed) {
  let s = seed >>> 0;
  return function () {
    s = (Math.imul(1664525, s) + 1013904223) >>> 0;
    return s / 4294967296;
  };
}

function getDailySeed() {
  const d = new Date();
  return d.getFullYear() * 10000 + (d.getMonth() + 1) * 100 + d.getDate();
}

// ── AUDIO MANAGER ────────────────────────────────────────────
// Thin wrapper that delegates to the app-wide shared AudioManager
// (window._sharedAudio) so the whole app runs one AudioContext with
// one mute state and one set of volume settings. If Dino Dash is ever
// hosted standalone (no shared manager), it creates one itself —
// AudioManager is defined in audioManager.js which loads first.
class FlappyAudioManager {
  get _shared() {
    if (!window._sharedAudio && typeof AudioManager !== 'undefined') {
      window._sharedAudio = new AudioManager();
    }
    return window._sharedAudio || null;
  }
  get muted() { return this._shared ? this._shared.isMuted : false; }
  phoneme(sound) { this._shared?.playPhoneme(sound); }

  _tone(freq, type, dur, vol = 0.35, delay = 0) {
    this._shared?._tone(freq, type, dur, vol, delay);
  }

  jump()      { this._tone(520, 'sine', 0.12, 0.35); this._tone(660, 'sine', 0.08, 0.2, 0.07); }
  score()     { [880, 1100, 1320].forEach((f, i) => this._tone(f, 'sine', 0.1, 0.3, i * 0.08)); }
  hit()       { this._tone(180, 'sawtooth', 0.3, 0.5); this._tone(110, 'square', 0.2, 0.4, 0.12); }
  highScore() { [523, 659, 784, 1047].forEach((f, i) => this._tone(f, 'sine', 0.15, 0.4, i * 0.12)); }
  milestone() { [660, 880, 1100, 1320].forEach((f, i) => this._tone(f, 'triangle', 0.12, 0.3, i * 0.06)); }
  nearMiss()  { this._tone(1200, 'sine', 0.06, 0.18); }

  toggleMute() {
    return this._shared ? this._shared.toggleMute() : false;
  }
}

// ── PLAYER ───────────────────────────────────────────────────
class Player {
  constructor(y, sprite, skin = {}) {
    this.x      = px(DINO_X);
    this.w      = px(DINO_W);
    this.h      = px(DINO_H);
    this.y      = y;
    this.slashT = 0;
    this.vy     = 0;
    this.angle  = 0;
    this.sprite = sprite;
    this.skin = skin;
    this.alive  = true;
  }

  // One tap is a flap *and* a claw swipe just ahead: Dino Dash's own move.
  jump() { this.vy = px(JUMP_FORCE); this.slashT = SLASH_STEPS; }

  /** The swipe's reach this step, or null. */
  slashRect() {
    if (this.slashT <= 0) return null;
    return { x: this.x + this.w * 0.55, y: this.y, w: this.w * 0.45 + px(60), h: this.h };
  }

  update(canvasH) {
    if (this.slashT > 0) this.slashT--;
    this.vy = Math.min(this.vy + px(GRAVITY), px(TERMINAL_VEL));
    this.y += this.vy;

    // Smooth rotation: tilt up when rising, nose-dive when falling
    const target = this.vy < 0 ? -25 : Math.min(55, this.vy * 4.5);
    this.angle  += (target - this.angle) * 0.18;

    if (this.y + this.h >= canvasH - px(GROUND_H)) {
      this.y     = canvasH - px(GROUND_H) - this.h;
      this.alive = false;
    }
    if (this.y < 0) { this.y = 0; this.vy = 0; }
  }

  draw(ctx) {
    ctx.save();
    ctx.translate(this.x + this.w / 2, this.y + this.h / 2);
    const reduced = typeof window !== 'undefined' && window.REDUCED_MOTION;
    const showFlap = !reduced && this.slashT > 0 && dashReady(this.skin.flap);
    const sprite = showFlap ? this.skin.flap : dashReady(this.sprite) ? this.sprite : this.skin.fallback;
    if (dashReady(sprite)) {
      // Campaign dinos face left. Riku's writing must never be mirrored.
      if (!this.skin.right) ctx.scale(-1, 1);
      ctx.rotate((this.skin.right ? 1 : -1) * this.angle * Math.PI / 180);
      if (this.slashT > 0 && !reduced && !showFlap) {
        const kick = 0.09 * this.slashT / SLASH_STEPS;
        ctx.scale(1 - kick, 1 + kick);
      }
      const ratio = Math.min(this.w / sprite.naturalWidth, this.h / sprite.naturalHeight);
      const w = sprite.naturalWidth * ratio, h = sprite.naturalHeight * ratio;
      ctx.drawImage(sprite, -w / 2, -h / 2, w, h);
    } else {
      ctx.rotate(this.angle * Math.PI / 180);
      // Pixel-art fallback dino
      ctx.fillStyle = '#5a8a3c';
      ctx.fillRect(-this.w / 2, -this.h / 2, this.w, this.h);
      ctx.fillStyle = '#fff';
      ctx.fillRect(-this.w / 2 + 36, -this.h / 2 + 8, 10, 10);
      ctx.fillStyle = '#000';
      ctx.fillRect(-this.w / 2 + 39, -this.h / 2 + 11, 4, 4);
      ctx.fillStyle = '#3d6b28';
      ctx.fillRect(-this.w / 2 - 12, -this.h / 2 + 16, 14, 10);
    }
    ctx.restore();
    if (this.slashT > 0) {
      // the swipe: a bright crescent sweeping down in front of the snout
      const f = 1 - this.slashT / SLASH_STEPS;
      const cx = this.x + this.w * 0.55, cy = this.y + this.h * 0.5, r = this.w * 0.45 + px(40);
      ctx.save();
      ctx.globalAlpha = Math.sin(f * Math.PI);
      ctx.strokeStyle = '#FFFFFF';
      ctx.shadowColor = '#B3E5FC'; ctx.shadowBlur = 10;
      ctx.lineWidth = Math.max(3, px(6)); ctx.lineCap = 'round';
      ctx.beginPath();
      ctx.arc(cx, cy, r, -1.1 + f * 1.6, -0.2 + f * 1.6);
      ctx.stroke();
      ctx.restore();
    }
  }

  // Slightly inset bounding box for forgiving collision
  getBounds() {
    const inset = px(9);
    return { x: this.x + inset, y: this.y + inset, w: this.w - inset * 2, h: this.h - inset * 2 };
  }
}

// ── OBSTACLE (Pipe Pair) ─────────────────────────────────────
class Obstacle {
  constructor(x, canvasH, gapCenter, gap, withBar = false) {
    this.x         = x;
    this.gap       = gap;
    this.gapCenter = gapCenter;
    this.w         = px(PIPE_WIDTH);
    this.scored    = false;

    const topH = gapCenter - gap / 2;
    const botY = gapCenter + gap / 2;
    const botH = canvasH - px(GROUND_H) - botY;

    this.top = { x, y: 0,    w: this.w, h: topH };
    this.bot = { x, y: botY, w: this.w, h: botH };
    // A cracked bamboo bar across the gap: fly into it and it stops you;
    // tap as you reach it and the swipe cuts it.
    this.bar = withBar ? { dx: this.w * 0.3, x: x + this.w * 0.3, y: topH, w: this.w * 0.4, h: gap, cut: false, cutAge: 0 } : null;

    // Visual variety
    this._variant = Math.floor(Math.random() * 3);
  }

  setSoundGaps(canvasH, entries, correct) {
    const air = canvasH - px(GROUND_H);
    const gap = px(SOUND_GAP), centres = [air * 0.255, air * 0.705];
    this.soundGate = { entries, correct, centres, choice: null, announced: false };
    this.top.h = centres[0] - gap / 2;
    this.divider = { x: this.x, y: centres[0] + gap / 2, w: this.w,
      h: centres[1] - centres[0] - gap };
    this.bot.y = centres[1] + gap / 2;
    this.bot.h = air - this.bot.y;
    this.gapCenter = centres[correct];
  }

  update(speed) {
    this.x    -= speed;
    this.top.x = this.x;
    this.bot.x = this.x;
    if (this.divider) this.divider.x = this.x;
    if (this.bar) { this.bar.x = this.x + this.bar.dx; if (this.bar.cut) this.bar.cutAge++; }
  }

  draw(ctx, canvasH) {
    if (dashReady(dashArt.body)) {
      this._drawStalk(ctx, this.top, false);
      this._drawStalk(ctx, this.bot, true);
      if (this.divider) { this._drawStalk(ctx, this.divider, false); this._drawSoundLanterns(ctx); }
      if (this.bar) this._drawBar(ctx, this.bar);
      return;
    }
    const palettes = [
      { body: '#7a4a1e', cap: '#9b5e25', hi: '#c07a3a', shadow: '#4a2800' },
      { body: '#6B7B6B', cap: '#888A88', hi: '#aaa',    shadow: '#444'    },
      { body: '#4a3580', cap: '#6244aa', hi: '#8866cc', shadow: '#2a1a50' },
    ];
    const p = palettes[this._variant];
    this._drawPipe(ctx, this.top, p, false);
    this._drawPipe(ctx, this.bot, p, true);
    if (this.divider) { this._drawPipe(ctx, this.divider, p, false); this._drawSoundLanterns(ctx); }
    if (this.bar) this._drawBar(ctx, this.bar);
  }

  _drawSoundLanterns(ctx) {
    const { entries, centres } = this.soundGate;
    const w = px(60), h = px(72), x = this.x + this.w / 2;
    ctx.save();
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.font = `700 ${Math.max(18, px(31))}px "Andika", system-ui`;
    entries.forEach((entry, i) => {
      const y = centres[i];
      if (dashReady(dashArt.lantern)) ctx.drawImage(dashArt.lantern, x - w / 2, y - h * .62, w, h);
      else {
        ctx.fillStyle = '#8e2e28';
        ctx.strokeStyle = '#472c1d'; ctx.lineWidth = 2;
        ctx.beginPath(); ctx.roundRect(x - w / 2, y - w / 2, w, w, w * .45); ctx.fill(); ctx.stroke();
        ctx.fillStyle = '#fff1c9';
        ctx.beginPath(); ctx.arc(x, y, w * .38, 0, Math.PI * 2); ctx.fill();
      }
      ctx.fillStyle = '#302016';
      ctx.fillText(entry.letter, x, y, w * .7);
    });
    ctx.restore();
  }

  // A bamboo stalk from the screen edge to the gap. The rings are counted
  // from the gap end, so every opening looks the same, and the end facing
  // the gap is a fresh sword cut.
  _drawStalk(ctx, rect, isBottom) {
    if (rect.h <= 0) return;
    const img = dashArt.body;
    const th = rect.w * img.naturalHeight / img.naturalWidth;
    const end = isBottom ? rect.y : rect.y + rect.h;
    ctx.save();
    ctx.beginPath(); ctx.rect(rect.x - 4, rect.y, rect.w + 8, rect.h); ctx.clip();
    for (let i = 0; i * th < rect.h + th; i++) {
      const ty = isBottom ? end + i * th : end - (i + 1) * th;
      ctx.drawImage(img, Math.round(rect.x), Math.round(ty), Math.round(rect.w), Math.ceil(th) + 1);
    }
    ctx.restore();
    const cap = dashArt.cap;
    if (dashReady(cap)) {
      // The sword-cut end. Its stalk is the picture's 6%–81% across, sized
      // to match this stalk; the slanted rim is at the gap. A top stalk
      // hangs down, so its cut end is the picture upside down.
      const cw = rect.w / 0.75, ch = cw * cap.naturalHeight / cap.naturalWidth;
      ctx.save();
      ctx.translate(rect.x - cw * 0.063, end);
      if (!isBottom) ctx.scale(1, -1);
      ctx.drawImage(cap, 0, -ch * 0.05, cw, ch);
      ctx.restore();
      return;
    }
    // the cut face: a pale ring with the hollow inside
    const cx = rect.x + rect.w / 2, rx = rect.w * 0.47, ry = rect.w * 0.16;
    ctx.save();
    ctx.lineWidth = Math.max(2, rect.w * 0.05);
    ctx.strokeStyle = '#3B2414';
    ctx.fillStyle = '#F4E3A1';
    ctx.beginPath(); ctx.ellipse(cx, end, rx, ry, 0, 0, Math.PI * 2); ctx.fill(); ctx.stroke();
    ctx.fillStyle = '#C79A45';
    ctx.beginPath(); ctx.ellipse(cx, end, rx * 0.66, ry * 0.6, 0, 0, Math.PI * 2); ctx.fill();
    ctx.restore();
  }

  _drawBar(ctx, b) {
    if (b.cut && b.cutAge > 30) return;
    const art = dashReady(dashArt.bar) ? dashArt.bar : null;
    ctx.save();
    const halves = b.cut ? [[b.y, b.h / 2, -1], [b.y + b.h / 2, b.h / 2, 1]] : [[b.y, b.h, 0]];
    for (const [y, h, dir] of halves) {
      ctx.save();
      if (dir) {
        // the cut halves spin away up and down
        ctx.globalAlpha = Math.max(0, 1 - b.cutAge / 30);
        ctx.translate(b.x + b.w / 2, y + h / 2 + dir * b.cutAge * 3);
        ctx.rotate(dir * b.cutAge * 0.08);
        ctx.translate(-(b.x + b.w / 2), -(y + h / 2));
      }
      if (art) {
        // the pole is drawn a little wider than its hit box: the rope
        // bindings stick out past the stalk
        const v0 = (y - b.y) / b.h * art.naturalHeight, vh = h / b.h * art.naturalHeight;
        ctx.drawImage(art, 0, v0, art.naturalWidth, vh, b.x - b.w * 0.25, y, b.w * 1.5, h);
      } else {
        const g = ctx.createLinearGradient(b.x, 0, b.x + b.w, 0);
        g.addColorStop(0, '#5E8F2F'); g.addColorStop(0.5, '#AED581'); g.addColorStop(1, '#4E7A25');
        ctx.fillStyle = g;
        ctx.fillRect(b.x, y, b.w, h);
        ctx.fillStyle = 'rgba(40,70,20,0.8)';
        for (let ny = y + 18; ny < y + h - 6; ny += 34) ctx.fillRect(b.x - 2, ny, b.w + 4, 3);
      }
      if (!dir) { // cracks say "this one breaks"
        ctx.strokeStyle = '#FFF59D'; ctx.lineWidth = 2;
        ctx.beginPath();
        ctx.moveTo(b.x + b.w * 0.3, y + h * 0.35); ctx.lineTo(b.x + b.w * 0.65, y + h * 0.48);
        ctx.lineTo(b.x + b.w * 0.35, y + h * 0.6); ctx.stroke();
      }
      ctx.restore();
    }
    ctx.restore();
  }

  _drawPipe(ctx, rect, p, isBottom) {
    if (rect.h <= 0) return;
    const capH = px(22);
    const capW = rect.w + px(12);
    const capX = rect.x - px(6);

    // Body gradient
    const grad = ctx.createLinearGradient(rect.x, 0, rect.x + rect.w, 0);
    grad.addColorStop(0,   p.shadow);
    grad.addColorStop(0.25, p.body);
    grad.addColorStop(0.65, p.body);
    grad.addColorStop(1,   p.shadow);
    ctx.fillStyle = grad;
    ctx.fillRect(rect.x, rect.y, rect.w, rect.h);

    // Highlight strip
    ctx.fillStyle = 'rgba(255,255,255,0.12)';
    ctx.fillRect(rect.x + 5, rect.y, 8, rect.h);

    // Cap
    const capGrad = ctx.createLinearGradient(capX, 0, capX + capW, 0);
    capGrad.addColorStop(0,   p.shadow);
    capGrad.addColorStop(0.3, p.cap);
    capGrad.addColorStop(0.7, p.cap);
    capGrad.addColorStop(1,   p.shadow);
    ctx.fillStyle = capGrad;
    const capY = isBottom ? rect.y : rect.y + rect.h - capH;
    ctx.fillRect(capX, capY, capW, capH);

    // Cap top edge
    ctx.fillStyle = p.hi;
    ctx.fillRect(capX, isBottom ? capY : capY + capH - 3, capW, 3);
  }

  isOffscreen()       { return this.x + this.w < 0; }
  passedBy(player)    { return !this.scored && player.x > this.x + this.w; }

  collidesWith(player) {
    const b = player.getBounds();
    return this._overlap(b, this.top) || this._overlap(b, this.bot)
      || (!!this.divider && this._overlap(b, this.divider))
      || (!!this.bar && !this.bar.cut && this._overlap(b, this.bar));
  }

  _overlap(a, b) {
    return a.x < b.x + b.w && a.x + a.w > b.x && a.y < b.y + b.h && a.y + a.h > b.y;
  }
}

// ── PARTICLE (score confetti) ─────────────────────────────────
class Particle {
  constructor(x, y) {
    this.x     = x;
    this.y     = y;
    this.vx    = (Math.random() - 0.5) * 7;
    this.vy    = Math.random() * -5 - 1;
    this.size  = Math.random() * 7 + 3;
    this.color = `hsl(${Math.random() * 360}, 90%, 60%)`;
    this.life  = 1;
    this.decay = Math.random() * 0.025 + 0.018;
    this.rot   = Math.random() * Math.PI * 2;
    this.rotV  = (Math.random() - 0.5) * 0.2;
  }

  update() {
    this.x   += this.vx;
    this.y   += this.vy;
    this.vy  += 0.18;
    this.life -= this.decay;
    this.rot  += this.rotV;
  }

  draw(ctx) {
    ctx.save();
    ctx.globalAlpha = Math.max(0, this.life);
    ctx.fillStyle   = this.color;
    ctx.translate(this.x, this.y);
    ctx.rotate(this.rot);
    ctx.fillRect(-this.size / 2, -this.size / 2, this.size, this.size * 0.6);
    ctx.restore();
    ctx.globalAlpha = 1;
  }

  isDead() { return this.life <= 0; }
}

// ── POP ANIMATION ("+1" text) ─────────────────────────────────
class PopAnim {
  constructor(x, y, text) {
    this.x     = x;
    this.y     = y;
    this.text  = text;
    this.life  = 1;
    this.scale = 0.4;
  }

  update() {
    this.life  -= 0.022;
    this.scale  = Math.min(1.2, this.scale + 0.08);
    this.y     -= 1.2;
  }

  draw(ctx) {
    ctx.save();
    ctx.globalAlpha = Math.max(0, this.life);
    ctx.translate(this.x, this.y);
    ctx.scale(this.scale, this.scale);
    ctx.font        = 'bold 30px "Comic Sans MS", system-ui, sans-serif';
    ctx.textAlign   = 'center';
    ctx.lineWidth   = 4;
    ctx.strokeStyle = '#222';
    ctx.strokeText(this.text, 0, 0);
    ctx.fillStyle   = '#FFD700';
    ctx.fillText(this.text, 0, 0);
    ctx.restore();
  }

  isDead() { return this.life <= 0; }
}

// ── CLOUD (parallax layer 1) ──────────────────────────────────
class Cloud {
  constructor(W, H, randomX = true) {
    this.W  = W;
    this.H  = H;
    this.x  = randomX ? Math.random() * W : W + 60;
    this.y  = Math.random() * (H * 0.45);
    this.rx = Math.random() * 50 + 40;
    this.ry = Math.random() * 18 + 14;
    this.sp = Math.random() * 0.5 + 0.25;
    this.op = Math.random() * 0.35 + 0.3;
    this.kind = 1 + Math.floor(Math.random() * 3);   // which painted cloud
  }

  update() {
    this.x -= this.sp;
    if (this.x + this.rx < 0) {
      this.x = this.W + this.rx;
      this.y = Math.random() * (this.H * 0.45);
    }
  }

  draw(ctx) {
    const img = dashArt['cloud' + this.kind];
    if (dashReady(img)) {
      // smaller and see-through: the painting has its own clouds, and these
      // drift past behind the bamboo without hiding the dino
      const w = this.rx * 1.5, h = w * img.naturalHeight / img.naturalWidth;
      ctx.save();
      ctx.globalAlpha = 0.55 + this.op * 0.5;
      ctx.drawImage(img, this.x - w / 2, this.y - h / 2, w, h);
      ctx.restore();
      return;
    }
    ctx.save();
    ctx.globalAlpha = this.op;
    ctx.fillStyle   = '#fff';
    [[0, 0, 1, 1], [-0.3, 0.3, 0.7, 0.8], [0.3, 0.3, 0.7, 0.8]].forEach(([dx, dy, rx, ry]) => {
      ctx.beginPath();
      ctx.ellipse(this.x + dx * this.rx, this.y + dy * this.ry, this.rx * rx, this.ry * ry, 0, 0, Math.PI * 2);
      ctx.fill();
    });
    ctx.restore();
  }
}

// ── HILL (parallax layer 0 — far) ─────────────────────────────
class Hill {
  constructor(W, H) {
    this.W  = W;
    this.H  = H;
    this.x  = Math.random() * W;
    this.r  = Math.random() * 90 + 55;
    this.sp = 0.4;
    this.c  = `hsl(${105 + Math.random() * 30}, 38%, ${30 + Math.random() * 15}%)`;
  }

  update() {
    this.x -= this.sp;
    if (this.x + this.r < 0) this.x = this.W + this.r;
  }

  draw(ctx) {
    ctx.fillStyle = this.c;
    ctx.beginPath();
    ctx.arc(this.x, this.H - px(GROUND_H), this.r, 0, Math.PI * 2);
    ctx.fill();
  }
}

// ── SCORE POP (score ring animation on gap) ──────────────────
class ScoreRing {
  constructor(x, y) {
    this.x    = x;
    this.y    = y;
    this.r    = 10;
    this.life = 1;
  }

  update() {
    this.r    += 5;
    this.life -= 0.06;
  }

  draw(ctx) {
    ctx.save();
    ctx.globalAlpha  = Math.max(0, this.life);
    ctx.strokeStyle  = '#FFD700';
    ctx.lineWidth    = 3;
    ctx.beginPath();
    ctx.arc(this.x, this.y, this.r, 0, Math.PI * 2);
    ctx.stroke();
    ctx.restore();
  }

  isDead() { return this.life <= 0; }
}

// ── GROUND TILE SCROLLER ──────────────────────────────────────
class Ground {
  constructor(W) {
    this.W      = W;
    this.offset = 0;
    this.tileW  = 40;
    this.scroll = 0;   // total distance, for the painted strip
  }

  update(speed) {
    this.offset = (this.offset + speed) % this.tileW;
    this.scroll += speed;
  }

  draw(ctx, H) {
    const art = dashArt.ground;
    if (dashReady(art)) {
      const g = px(GROUND_H);
      const h = g / (1 - DASH_GROUND_SURFACE);
      ctx.fillStyle = '#5B3A22';   // under the strip, should it end short
      ctx.fillRect(0, H - g * 0.5, this.W, g * 0.5);
      dashStripX(ctx, art, 0, H - g - h * DASH_GROUND_SURFACE, this.W, h, -this.scroll);
      return;
    }
    // Dirt base
    ctx.fillStyle = '#8B6040';
    ctx.fillRect(0, H - px(GROUND_H), this.W, px(GROUND_H));

    // Grass strip
    ctx.fillStyle = '#5a8a3c';
    ctx.fillRect(0, H - px(GROUND_H), this.W, 14);

    // Grass tufts scrolling
    ctx.fillStyle = '#4a7a2c';
    for (let x = -this.tileW + this.offset; x < this.W + this.tileW; x += this.tileW) {
      ctx.beginPath();
      ctx.moveTo(x, H - px(GROUND_H) + 14);
      ctx.lineTo(x + 6, H - px(GROUND_H) + 4);
      ctx.lineTo(x + 12, H - px(GROUND_H) + 14);
      ctx.fill();
    }

    // Ground stones
    ctx.fillStyle = '#6e4e2e';
    for (let x = -this.tileW + this.offset * 0.6; x < this.W + this.tileW; x += this.tileW * 1.5) {
      ctx.beginPath();
      ctx.ellipse(x + 20, H - px(GROUND_H) + 30, 12, 6, 0, 0, Math.PI * 2);
      ctx.fill();
    }
  }
}

// ── MAIN GAME CLASS ───────────────────────────────────────────
class FlappyGame {
  constructor(canvasId) {
    this.canvas = document.getElementById(canvasId);
    this.ctx    = this.canvas.getContext('2d');
    this.audio  = new FlappyAudioManager();

    // Match SlashGame's policy: cap DPR at 2 (LOW_FX devices render 1×)
    this._dpr   = window.LOW_FX ? 1 : Math.min(window.devicePixelRatio || 1, 2);
    this._setupCanvas();

    // Game state
    this.state     = 'start';   // start | playing | paused | gameover
    this.mode      = 'classic'; // practice | classic | daily | sound
    this.score     = 0;
    this.bestScore = readBest('classic');
    this.isNewBest = false;

    // Collections
    this.obstacles  = [];
    this.particles  = [];
    this.popAnims   = [];
    this.rings      = [];
    this.clouds     = [];
    this.hills      = [];

    this.shakeFrames    = 0;
    this.speed          = PIPE_SPEED_INIT;
    this.currentSkin    = 0;
    this.sprites        = {};
    this._simSteps      = 0;
    this._lastPipeStep  = 0;
    this.slices         = 0;
    this._clock         = new FixedStep();
    this._lastNow       = null;
    this.rng            = Math.random.bind(Math);

    this.ground = new Ground(this.W);

    this._loadSprites();
    this._initBackground();
    this._bindEvents();
    this._updateSkinDisplay();
    this._updateModeButtons();
    this._syncState();

    this._loop = this._loop.bind(this);
    this._rafId = requestAnimationFrame(this._loop);
  }

  // ── CANVAS SETUP ─────────────────────────────────────────
  _setupCanvas() {
    const dpr  = this._dpr;
    const wrap = this.canvas.parentElement;
    const resize = () => {
      if (!wrap.clientWidth || !wrap.clientHeight) return;
      const W = wrap.clientWidth, H = wrap.clientHeight;
      if (W === this.W && H === this.H) return;
      if (this.H && this.player && ['playing', 'paused', 'gameover'].includes(this.state)) {
        this._scaleFlight(H / this.H);
        if (this.state === 'playing') this._pause('Screen resized. Resume when you’re ready.');
      }
      this.canvas.width = W * dpr;
      this.canvas.height = H * dpr;
      this.canvas.style.width = W + 'px';
      this.canvas.style.height = H + 'px';
      this.ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
      this.W = W;
      this.H = H;
      setDashScale(H);
      const scroll = this.ground && this.H ? this.ground.scroll : 0;
      this.ground = new Ground(W);
      this.ground.scroll = scroll;
      this._initBackground();
    };
    this._resize = resize;
    resize();
    window.addEventListener('resize', resize);
    document.addEventListener('fullscreenchange', () => requestAnimationFrame(resize));
  }

  _scaleFlight(factor) {
    const scale = (o, keys) => keys.forEach(k => { o[k] *= factor; });
    scale(this.player, ['x', 'y', 'w', 'h', 'vy']);
    for (const o of this.obstacles) {
      scale(o, ['x', 'gap', 'gapCenter', 'w']);
      for (const bounds of [o.top, o.bot, o.bar, o.divider]) {
        if (bounds) scale(bounds, ['x', 'y', 'w', 'h']);
      }
      if (o.bar) o.bar.dx *= factor;
      if (o.soundGate) o.soundGate.centres = o.soundGate.centres.map(y => y * factor);
    }
    this.particles.length = this.popAnims.length = this.rings.length = 0;
  }

  // ── BACKGROUND ───────────────────────────────────────────
  _initBackground() {
    this.clouds = Array.from({ length: 7 }, () => new Cloud(this.W, this.H, true));
    this.hills  = Array.from({ length: 5 }, () => new Hill(this.W, this.H));
  }

  // ── SPRITE LOADING ────────────────────────────────────────
  _loadSprites() {
    for (const [key, url] of Object.entries(DASH_ART)) {
      if (dashArt[key]) continue;
      const img = new Image();
      img.src = url;
      dashArt[key] = img;
    }
    for (const skin of SKINS) {
      for (const url of [skin.file, skin.flap, skin.fallback]) {
        if (!url || this.sprites[url]) continue;
        const img = new Image();
        img.src = url;
        this.sprites[url] = img;
      }
    }
  }

  _sprite() { return this.sprites[SKINS[this.currentSkin].file]; }

  // ── EVENTS ───────────────────────────────────────────────
  _bindEvents() {
    const button = (id, fn) => document.getElementById(id)?.addEventListener('click', fn);
    this.canvas.addEventListener('pointerdown', (e) => {
      if (!e.isPrimary || e.button !== 0) return;
      e.preventDefault();
      if (this.state === 'playing') this._jump();
    });

    document.addEventListener('keydown', (e) => {
      if (!this._isVisible() || e.defaultPrevented || e.repeat) return;
      if (Input.is(e, 'pause') || e.code === 'Escape') {
        if (this.state === 'playing' || this.state === 'paused') {
          e.preventDefault();
          this._togglePause();
        }
        return;
      }
      // Let Space and Enter activate the real button when one has focus.
      if (e.target.closest?.('button, input, textarea, select, a, [contenteditable]')) return;
      if (Input.is(e, 'jump') || Input.is(e, 'slash') || (e.code === 'Enter' && this.state !== 'playing')) {
        e.preventDefault();
        this._handleAction();
      }
    });
    document.addEventListener('visibilitychange', () => {
      if (document.hidden && this._isVisible()) this._pause('Your flight paused while you were away.');
    });
    button('dashStartBtn', () => this._startGame());
    button('dashRetryBtn', () => this._startGame());
    button('dashResumeBtn', () => this._resume());
    button('flappyPauseBtn', () => this._togglePause());
    button('dashSetupBtn', () => this._showSetup());
    button('dashQuitBtn', () => this._showSetup());
    button('modeBtnPractice', () => this._setMode('practice'));
    button('modeBtnSound', () => this._setMode('sound'));
    button('dashHearSound', () => this._replaySound());
    button('muteBtn', () => {
      this.audio.toggleMute();
      this._syncMute();
    });

    document.getElementById('prevSkin')?.addEventListener('click', (e) => {
      e.stopPropagation();
      this.currentSkin = (this.currentSkin - 1 + SKINS.length) % SKINS.length;
      this._updateSkinDisplay();
    });

    document.getElementById('nextSkin')?.addEventListener('click', (e) => {
      e.stopPropagation();
      this.currentSkin = (this.currentSkin + 1) % SKINS.length;
      this._updateSkinDisplay();
    });

    document.getElementById('modeBtnClassic')?.addEventListener('click', (e) => {
      e.stopPropagation();
      this._setMode('classic');
    });

    document.getElementById('modeBtnDaily')?.addEventListener('click', (e) => {
      e.stopPropagation();
      this._setMode('daily');
    });

    button('shareBtn', async () => {
      const status = document.getElementById('dashShareStatus');
      const mode = DASH_MODE_LABEL[this.mode];
      const score = this.score;
      const text = `I scored ${score} in Dino Dash (${mode})! 🦖`;
      try {
        await navigator.clipboard.writeText(text);
        if (this.state !== 'gameover' || this.score !== score) return;
        status.textContent = 'Score copied!';
      } catch {
        if (this.state !== 'gameover' || this.score !== score) return;
        status.textContent = text;
      }
      status.hidden = false;
    });
  }

  _isVisible() {
    return document.getElementById('flappyScreen')?.classList.contains('active');
  }

  _handleAction() {
    if (this.state === 'paused') this._resume();
    else if (this.state === 'playing') this._jump();
    else this._startGame();
  }

  _syncMute() {
    const btn = document.getElementById('muteBtn');
    if (!btn) return;
    btn.textContent = this.audio.muted ? '🔇' : '🔊';
    btn.setAttribute('aria-pressed', String(this.audio.muted));
  }

  _syncState(focus = false) {
    if (typeof document === 'undefined') return;
    const el = id => document.getElementById(id);
    const screen = el('flappyScreen');
    if (!screen) return;
    screen.dataset.state = this.state;
    el('dashOverlay').hidden = this.state === 'playing';
    for (const [state, id] of [['start', 'dashStart'], ['paused', 'dashPaused'], ['gameover', 'dashResults']]) {
      el(id).hidden = this.state !== state;
    }
    el('flappyPauseBtn').hidden = this.state !== 'playing';
    this._syncSoundButton();
    if (focus && this._isVisible()) {
      const target = { start: 'dashStartBtn', playing: 'flappyCanvas', paused: 'dashResumeBtn', gameover: 'dashRetryBtn' };
      el(target[this.state]).focus({ preventScroll: true });
    }
  }

  _pause(reason = 'Your flight is paused.') {
    if (this.state !== 'playing') return;
    this.state = 'paused';
    this._clock.reset();
    this._lastNow = null;
    const hint = document.getElementById('dashPauseReason');
    if (hint) hint.textContent = reason;
    this._syncState(!document.hidden);
  }

  _resume() {
    if (this.state !== 'paused') return;
    this.state = 'playing';
    this._lastNow = null;
    this._clock.reset();
    this._syncState(true);
  }

  _togglePause() {
    if (this.state === 'playing') this._pause();
    else if (this.state === 'paused') this._resume();
  }

  _showSetup() {
    this.state = 'start';
    this._updateModeButtons();
    this._syncState(true);
  }

  _setMode(mode) {
    if (this.state !== 'start') return;
    this.mode = mode;
    this.bestScore = mode === 'practice' ? 0 : readBest(mode);
    this._updateModeButtons();
  }

  _updateModeButtons() {
    for (const [mode, id] of [['practice', 'modeBtnPractice'], ['classic', 'modeBtnClassic'], ['daily', 'modeBtnDaily'], ['sound', 'modeBtnSound']]) {
      const btn = document.getElementById(id);
      btn?.classList.toggle('fd-active', this.mode === mode);
      btn?.setAttribute('aria-pressed', String(this.mode === mode));
    }
    const hint = document.getElementById('dashModeHint');
    if (hint) {
      const lines = {
        practice: 'Wider gaps and slower bamboo. No records are saved.',
        classic: `Fly for your best score. Best: ${this.bestScore}`,
        daily: `The same route all day. Best: ${this.bestScore}`,
        sound: `Listen, then fly through the matching lantern. Best: ${this.bestScore}`,
      };
      hint.textContent = lines[this.mode];
    }
  }

  _updateSkinDisplay() {
    const skin = SKINS[this.currentSkin];
    const name = document.getElementById('skinName');
    if (name) name.textContent = skin.name;
    const preview = document.getElementById('dashPreview');
    if (preview) {
      preview.onerror = () => {
        preview.onerror = null;
        preview.src = skin.fallback || 'assets/sprites/riku-idle.webp';
      };
      preview.src = skin.file;
    }
  }

  // ── GAME FLOW ─────────────────────────────────────────────
  _startGame() {
    this.score         = 0;
    this.isNewBest     = false;
    this.obstacles     = [];
    this.particles     = [];
    this.popAnims      = [];
    this.rings         = [];
    this.speed         = ['practice', 'sound'].includes(this.mode) ? PRACTICE_SPEED : PIPE_SPEED_INIT;
    this.shakeFrames   = 0;
    this._simSteps     = 0;
    this._lastPipeStep = 0;
    this.slices        = 0;
    this._barTold      = false;
    this._pipeCount    = 0;
    this._heardGate    = null;
    this._lastSound    = null;
    if (!window._progressTracker && typeof ProgressTracker !== 'undefined') {
      window._progressTracker = new ProgressTracker();
    }
    this._soundBank = this.mode === 'sound' && typeof PHONICS_DATA !== 'undefined'
      ? soundFlightBank(window._progressTracker, PHONICS_DATA) : [];
    this._tip          = null;
    this._clock.reset();

    this.rng = this.mode === 'daily' ? seededRandom(getDailySeed()) : Math.random;

    const skin = SKINS[this.currentSkin];
    this.player = new Player(this.H / 2 - px(DINO_H) / 2, this._sprite(), {
      right: skin.right, flap: this.sprites[skin.flap], fallback: this.sprites[skin.fallback],
    });
    this.state = 'playing';
    this._lastNow = null;
    this._jump();
    this._syncState(true);
  }

  _jump() {
    this.player.jump();
    this.audio.jump();
  }

  _gameOver(cause = 'bamboo') {
    this.state       = 'gameover';
    this.shakeFrames = SHAKE_DURATION;
    this.audio.hit();

    // Dino Dash keeps its own records, one per mode: a seeded Daily run is
    // not comparable with Classic, and neither is comparable with Endless
    // (which this used to be filed as, with dist = score × 10).
    try {
      if (this.mode !== 'practice') window._progressTracker?.recordDinoDashRun?.(this.score, this.mode);
    } catch { /* tracker optional when Dino Dash runs standalone */ }
    if (this.mode !== 'practice' && this.score > this.bestScore) {
      this.bestScore = this.score;
      this.isNewBest = true;
      try { localStorage.setItem(bestKey(this.mode), this.bestScore); } catch { /* private mode */ }
      setTimeout(() => this.audio.highScore(), 350);
    }
    this._showResults(cause);
  }

  _showResults(cause) {
    const el = id => document.getElementById(id);
    const practice = this.mode === 'practice';
    const mode = DASH_MODE_LABEL[this.mode];
    el('dashResultMode').textContent = this.isNewBest ? `${mode} · New best!` : mode;
    el('dashResultScore').textContent = practice ? `Score: ${this.score}` : `Score: ${this.score} · Best: ${this.bestScore}`;
    el('dashResultTip').textContent = cause === 'ground'
      ? 'Try small, steady taps to stay above the ground.'
      : this.mode === 'sound' ? 'Tap the ear to hear a sound again.'
        : 'Aim through the middle of each gap. Tap near a bar to cut it.';
    el('shareBtn').hidden = practice;
    el('dashShareStatus').hidden = true;
    this._syncState(true);
  }

  // ── SPAWNING ─────────────────────────────────────────────
  _spawnObstacle() {
    if (this._simSteps - this._lastPipeStep < PIPE_INTERVAL_STEPS) return;
    this._lastPipeStep = this._simSteps;

    const gap    = px(['practice', 'sound'].includes(this.mode) ? PRACTICE_GAP
      : Math.max(GAP_MIN, GAP_INITIAL - Math.floor(this.score / 10) * GAP_SHRINK));
    const margin = px(80);
    const center = margin + gap / 2 + this.rng() * (this.H - px(GROUND_H) - margin * 2 - gap);
    // Bamboo bars: from a few points in, about a third of gaps, never two
    // in a row at first, so there is time to see what the first one asks.
    const prevBar = this.obstacles.length && this.obstacles[this.obstacles.length - 1].bar;
    const chance = this.score < BAR_FROM_SCORE ? 0 : Math.min(0.45, 0.25 + this.score * 0.005);
    const withBar = this.mode !== 'sound' && (!prevBar || this.score >= 15) && this.rng() < chance;
    const pipe = new Obstacle(this.W + px(20), this.H, center, gap, withBar);
    this._pipeCount = (this._pipeCount || 0) + 1;
    if (this.mode === 'sound' && this._pipeCount % 3 === 0) this._setSoundGate(pipe);
    this.obstacles.push(pipe);
    if (withBar && !this._barTold) {
      this._barTold = true;
      this._tip = { text: 'Tap beside the bamboo bar to slice it', life: Math.ceil((this.W - this.player.x) / px(this.speed)) + 90 };
    }
  }

  // Each tap's swipe cuts any bar it reaches: +1, and the way is open.
  _checkSlices() {
    const r = this.player.slashRect();
    if (!r) return;
    for (const obs of this.obstacles) {
      const b = obs.bar;
      if (!b || b.cut || !obs._overlap(r, b)) continue;
      b.cut = true;
      this.slices++;
      this.score++;
      this.audio.score();
      this.popAnims.push(new PopAnim(b.x, b.y + b.h / 2, 'SLICE +1'));
      for (let i = 0; i < 10; i++) this.particles.push(new Particle(b.x + b.w / 2, b.y + b.h / 2));
    }
  }

  _setSoundGate(pipe) {
    const bank = this._soundBank;
    if (!bank || bank.length < 2) return;
    const draw = pool => pool[Math.floor(this.rng() * pool.length)];
    const fresh = bank.filter(e => e !== this._lastSound);
    const target = draw(fresh.length ? fresh : bank);
    const distractors = bank.filter(e => e.letter !== target.letter && flightSoundFamily(e) !== flightSoundFamily(target));
    if (!distractors.length) return;
    const decoy = draw(distractors), correct = this.rng() < .5 ? 0 : 1;
    pipe.setSoundGaps(this.H, correct === 0 ? [target, decoy] : [decoy, target], correct);
    this._lastSound = target;
  }

  _syncSoundButton() {
    if (typeof document === 'undefined') return;
    const b = document.getElementById('dashHearSound');
    if (b) b.hidden = this.state !== 'playing' || this.mode !== 'sound' || !this._heardGate;
  }

  _replaySound() {
    if (this.state !== 'playing' || !this._heardGate) return;
    this.audio.phoneme?.(this._heardGate.entries[this._heardGate.correct].sound);
  }

  _checkSoundGates() {
    for (const o of this.obstacles) {
      const gate = o.soundGate;
      if (!gate) continue;
      const x = this.player.x + this.player.w / 2;
      if (!gate.announced && o.x < Math.min(this.W - o.w, x + px(255))) {
        gate.announced = true;
        this._heardGate = gate;
        this._replaySound();
        this._syncSoundButton();
      }
      if (gate.choice == null && x > o.x + o.w / 2) {
        const y = this.player.y + this.player.h / 2;
        gate.choice = y < o.divider.y + o.divider.h / 2 ? 0 : 1;
      }
    }
  }

  // ── SCORING ──────────────────────────────────────────────
  _checkScoring() {
    for (const obs of this.obstacles) {
      if (!obs.passedBy(this.player)) continue;
      obs.scored = true;
      const gate = obs.soundGate;
      if (gate && gate.choice !== gate.correct) {
        this._heardGate = gate;
        const target = gate.entries[gate.correct];
        this._tip = { text: `Listen: /${target.letter}/ like ${target.word}`, life: 160 };
        this._replaySound();
        continue; // wrong gap is not a collision or a lost life
      }
      const points = gate ? 2 : 1;
      this.score += points;
      // Milestone fanfare every 10 pipes; ordinary ding otherwise
      if (this.score % 10 === 0) this.audio.milestone?.();
      else this.audio.score();

      // Speed ramp every 10 points
      if (!['practice', 'sound'].includes(this.mode)) this.speed = Math.min(PIPE_SPEED_MAX, PIPE_SPEED_INIT + Math.floor(this.score / 10) * SPEED_INCREMENT);

      // Confetti
      const px = obs.x + obs.w / 2;
      const py = obs.gapCenter;
      for (let i = 0; i < PARTICLE_COUNT; i++) this.particles.push(new Particle(px, py));

      // Pop text
      this.popAnims.push(new PopAnim(this.W / 2, this.H * 0.3, `+${points}`));
      this.rings.push(new ScoreRing(px, py));
    }
  }

  // ── MAIN LOOP ─────────────────────────────────────────────
  _loop(now) {
    this._rafId = requestAnimationFrame(this._loop);
    const elapsed = this._lastNow == null ? 0 : (now - this._lastNow) / 1000;
    this._lastNow = now;
    // Off screen (the main game is open): draw nothing, simulate nothing.
    if (!this._isVisible()) return;
    const ctx = this.ctx;
    ctx.clearRect(0, 0, this.W, this.H);

    // Screen shake
    let sx = 0, sy = 0;
    if (this.shakeFrames > 0) {
      const mag = SHAKE_MAG * (this.shakeFrames / SHAKE_DURATION);
      if (typeof window === 'undefined' || !window.REDUCED_MOTION) {
        sx = (Math.random() - 0.5) * mag;
        sy = (Math.random() - 0.5) * mag;
      }
      this.shakeFrames--;
    }
    ctx.save();
    ctx.translate(sx, sy);

    if (this.state === 'start') this._drawBg();
    else if (this.state === 'playing')  {
      this._clock.advance(elapsed, () => { if (this.state === 'playing') this._update(); });
      this._drawFrame();
    }
    else { this._drawFrame(); }

    ctx.restore();
  }

  // One simulation step (1/60s), whatever the display's refresh rate.
  _update() {
    this._simSteps++;
    if (this._tip && --this._tip.life <= 0) this._tip = null;
    // Background
    this.clouds.forEach(c => c.update());
    this.hills.forEach(h => h.update());
    this.ground.update(px(this.speed));

    // Player
    this.player.update(this.H);
    if (!this.player.alive) { this._gameOver('ground'); return; }

    // Obstacles
    this._spawnObstacle();
    this.obstacles.forEach(o => o.update(px(this.speed)));
    this._checkSlices();
    this.obstacles = this.obstacles.filter(o => !o.isOffscreen());
    if (this.mode === 'sound') this._checkSoundGates();

    // Collision
    for (const obs of this.obstacles) {
      if (obs.collidesWith(this.player)) {
        this.player.alive = false;
        this._gameOver();
        return;
      }
    }

    this._checkScoring();

    // Particles / anims
    this.particles.forEach(p => p.update());  this.particles = this.particles.filter(p => !p.isDead());
    this.popAnims.forEach(a => a.update());   this.popAnims  = this.popAnims.filter(a => !a.isDead());
    this.rings.forEach(r => r.update());      this.rings     = this.rings.filter(r => !r.isDead());
  }

  // ── DRAWING ───────────────────────────────────────────────
  _drawBg() {
    const ctx  = this.ctx;
    if (!this._skyGrad || this._skyGradH !== this.H) {
      const grad = ctx.createLinearGradient(0, 0, 0, this.H);
      grad.addColorStop(0,   '#5baee8');
      grad.addColorStop(0.6, '#c5e8f8');
      grad.addColorStop(1,   '#8BC34A');
      this._skyGrad  = grad;
      this._skyGradH = this.H;
    }
    ctx.fillStyle = this._skyGrad;
    ctx.fillRect(0, 0, this.W, this.H);

    const bg = dashArt.bg;
    if (dashReady(bg)) {
      // Cover the screen. The painting keeps its bottom eighth empty for
      // the ground, so its 7/8 line sits on the ground's top edge; on a
      // wide screen that shows the terraces and mountains, not the sand.
      const s = Math.max(this.W / bg.naturalWidth, this.H / bg.naturalHeight);
      const w = bg.naturalWidth * s, h = bg.naturalHeight * s;
      const y = Math.min(0, Math.max(this.H - h, this.H - px(GROUND_H) - h * 0.875));
      ctx.drawImage(bg, (this.W - w) / 2, y, w, h);
    } else {
      this.hills.forEach(h => h.draw(ctx));
    }
    this.clouds.forEach(c => c.draw(ctx));
    this.ground.draw(ctx, this.H);
  }

  _drawFrame() {
    this._drawBg();
    this.rings.forEach(r => r.draw(this.ctx));
    this.obstacles.forEach(o => o.draw(this.ctx, this.H));
    this.particles.forEach(p => p.draw(this.ctx));
    this.player.draw(this.ctx);
    this.popAnims.forEach(a => a.draw(this.ctx));
    this._drawHUD();
  }

  _drawHUD() {
    const ctx = this.ctx;
    ctx.textAlign = 'center';
    if (this._tip && this.state === 'playing' && this._tip.life > 0) {
      const size = Math.max(14, Math.min(20, Math.round(this.W / 26)));
      ctx.save();
      ctx.globalAlpha = Math.min(1, this._tip.life / 30);
      ctx.font = `bold ${size}px system-ui, sans-serif`;
      const w = Math.min(this.W - 24, ctx.measureText(this._tip.text).width + 28);
      ctx.fillStyle = 'rgba(20,40,20,0.82)';
      ctx.beginPath(); ctx.roundRect(this.W / 2 - w / 2, this.H * 0.16, w, size + 18, 12); ctx.fill();
      ctx.fillStyle = '#F1F8E9';
      ctx.fillText(this._tip.text, this.W / 2, this.H * 0.16 + size + 3, w - 20);
      ctx.restore();
    }

    // Score shadow
    ctx.font      = 'bold 46px "Comic Sans MS", system-ui, sans-serif';
    ctx.fillStyle = 'rgba(0,0,0,0.28)';
    ctx.fillText(this.score, this.W / 2 + 2, 62);

    // Score
    ctx.fillStyle = '#fff';
    ctx.fillText(this.score, this.W / 2, 60);

    // Mode badge
    ctx.font      = 'bold 13px system-ui, sans-serif';
    ctx.textAlign = 'left';
    ctx.fillStyle = this.mode === 'daily' ? '#FFD700' : 'rgba(255,255,255,0.85)';
    // Below the round buttons in the corners (they end ~62px down), which
    // used to cover these labels.
    ctx.fillText(DASH_MODE_LABEL[this.mode].toUpperCase(), 14, 84);

    // Best score (small)
    ctx.textAlign = 'right';
    ctx.fillStyle = 'rgba(255,255,255,0.8)';
    if (this.mode !== 'practice') ctx.fillText(`Best: ${this.bestScore}`, this.W - 14, 84);
  }

  onShow() {
    this._resize();
    this._syncMute();
    this._showSetup();
  }

  onHide() {
    // Returning through the launcher opens setup, so don't leave a run ticking.
    this.state = 'start';
    this._clock.reset();
    this._lastNow = null;
    this._syncState();
  }
}

// ── GLOBAL INIT ──────────────────────────────────────────────
function launchFlappyGame() {
  document.querySelectorAll('.screen').forEach(s => s.classList.remove('active'));
  document.getElementById('flappyScreen').classList.add('active');

  if (!window._flappyGame) {
    window._flappyGame = new FlappyGame('flappyCanvas');
  }
  window._flappyGame.onShow();
}

function exitFlappy() {
  if (window._flappyGame) window._flappyGame.onHide();
  document.querySelectorAll('.screen').forEach(s => s.classList.remove('active'));
  document.getElementById('modeChooser').classList.add('active');
  document.getElementById('launchFlappyBtn')?.focus({ preventScroll: true });
}

// launchSlashGame() is defined in slashGame.js (loaded before this file)
