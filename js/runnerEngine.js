'use strict';
// === CHANGE LOG ===
// Step 1 (Visuals & Polish): sprite-sheet animation hooks, particle system FX,
// stronger parallax, DinoGate pulse visuals, and themed rice HUD glow.
// Step 3 (Runner Mechanics): delta-time simulation for endless runner,
// object pooling for hazards/rice grains, chunk variety, and rice/shop tuning.
// Step 6 (Technical): ES6 DinoGate entity + constructor ordering fix for starter shield.
// ============================================================
// RUNNER ENGINE — js/runnerEngine.js
// Mario-style auto-scroller. Riku runs right automatically;
// player can hold RIGHT / tap-hold to speed up, SPACE / tap to jump.
//
// World coordinates: X grows right, Y grows down.
// Camera: player is pinned at PLAYER_SCREEN_X; world scrolls left.
// Screen X of any world object = obj.worldX - camera.offsetX
// ============================================================

// ── Painted scenery ──────────────────────────────────────────
// The art from docs/art-requests.md. Every piece is optional: a sprite
// that has not loaded (or is not in the set) falls back to the shapes.
function artReady(img) { return !!(img && img.complete !== false && img.naturalWidth > 0); }

// The approved sprite frames share a bottom registration line. Never
// transform these sprites with a negative X scale: Riku’s writing is art.
function drawRikuFrame(ctx, sprites, key, direction, cx, feet, size, maxWidth) {
  const left = direction < 0;
  const chosen = left ? [key + '-left', 'riku-idle-left', 'riku-idle']
    : [key, 'riku-idle'];
  const img = chosen.map(k => sprites?.[k]).find(artReady);
  if (!img) return false;
  const blade = img.naturalWidth === 560 && img.naturalHeight === 319;
  const ref = blade ? 240 : 370;
  const scale = Math.min(size / ref, (blade ? maxWidth * 2.5 : maxWidth) / img.naturalWidth);
  const anchorX = blade ? (img.gameAnchorX ?? (left ? 0.67 : 0.33)) : 0.5;
  const bottom = blade ? 307 : 552;
  ctx.drawImage(img, cx - img.naturalWidth * scale * anchorX, feet - bottom * scale,
    img.naturalWidth * scale, img.naturalHeight * scale);
  return true;
}

// Where the walking surface sits in each strip, as a share of its height
// (measured from the files: the first row the art fills edge to edge).
// `ground` is per world, 1 to 6.
const ART_SURFACE = { ground: [0.31, 0.47, 0.15, 0.15, 0.12, 0.15], water: 0.11, lava: 0.24, platform: 0.1 };

// Repeat a strip side by side across [x, x + w), tiles counted from
// `anchor` (a screen x). Edges land on whole pixels so no hairline shows
// between tiles.
// v0..v1 picks a band of the picture (shares of its height), drawn into h.
function drawStripX(ctx, img, x, y, w, h, anchor, v0 = 0, v1 = 1) {
  const sy = img.naturalHeight * v0, sh = img.naturalHeight * (v1 - v0);
  const tw = h * img.naturalWidth / sh;
  if (!(tw > 0) || w <= 0) return;
  const xEnd = Math.round(x + w);
  for (let k = Math.floor((x - anchor) / tw); ; k++) {
    const t0 = anchor + k * tw;
    const d0 = Math.max(Math.round(t0), Math.round(x)), d1 = Math.min(Math.round(t0 + tw), xEnd);
    if (d0 >= xEnd) break;
    if (d1 <= d0) continue;
    const u0 = (d0 - t0) / tw * img.naturalWidth, u1 = (d1 - t0) / tw * img.naturalWidth;
    ctx.drawImage(img, u0, sy, Math.max(1, u1 - u0), sh, d0, y, d1 - d0, h);
  }
}

// ── Constants ────────────────────────────────────────────────
const R_GROUND_H   = 90;    // height of ground strip on a 520px-tall screen
// The ground strip scales with the screen like everything standing on it,
// so a phone and a monitor see the same share of sky above the platforms.
function groundHeight(canvasH) { return Math.round(R_GROUND_H * canvasH / 520); }
const R_PLAYER_SCR = 0.28;  // fraction of canvas width where player is pinned
const R_GRAVITY    = 0.65;
const R_JUMP_VEL   = -17.0;
const R_JUMP_CUT   = 0.45;  // vy multiplier on early jump release (variable height)
const R_JUMP_HOLD  = 12;    // frames of grace window for variable jump
const R_ACCEL      = 0.55;  // px/frame² acceleration
const R_MAX_SPD    = 6.0;   // max run speed
const R_FRICTION   = 0.78;  // velocity multiplier when no key held
const R_BOOST_DUR  = 240;   // frames of speed boost from pickups and Worlds 5–6 word rewards
const R_COIN_R     = 34;    // coin collision radius
const R_SLASH_FRAMES = 16;  // one sword swing
const R_LEVEL_W    = 7800;  // world width per level (px)
const R_WORDS_PER_STAGE = 8; // words shown in each runner level

// ── Scoring constants ─────────────────────────────────────────
const R_SCORE_COIN    = 50;
const R_SCORE_STOMP   = 100;
const R_SCORE_BLOCK   = 200;
const R_SCORE_POWERUP = 500;

// ── Advanced mechanics constants ──────────────────────────────
const R_COYOTE_FRAMES  = 6;    // frames after leaving edge where jump still works
const R_JUMP_BUFFER    = 10;   // frames to queue a jump before landing
const R_SPRING_VEL     = -22;  // spring pad launch velocity
const R_STAR_DUR       = 480;  // 8 seconds of star invincibility (60 fps)


class SpriteAnimator {
  constructor(sheetMeta) { this.sheet = sheetMeta || null; }
  draw(ctx, animName, x, y, w, h, age, fps = 9) {
    // If the sprite sheet is missing and we generated a placeholder, do NOT draw it
    // for gameplay characters. Returning false lets the caller fall back to the
    // per-frame PNG sprites so Riku always renders in campaign runner mode.
    if (!this.sheet || this.sheet.placeholder || !this.sheet.image || !this.sheet.animations) return false;
    const frames = this.sheet.animations[animName];
    if (!frames || !frames.length) return false;
    const img = this.sheet.image;
    if (typeof img.naturalWidth === 'number' && img.naturalWidth <= 0) return false;
    const cols = Math.max(1, Math.floor((img.naturalWidth || img.width) / this.sheet.frameW));
    const idx = frames[Math.floor(age / Math.max(1, Math.floor(60 / fps))) % frames.length];
    const sx = (idx % cols) * this.sheet.frameW;
    const sy = Math.floor(idx / cols) * this.sheet.frameH;
    ctx.drawImage(img, sx, sy, this.sheet.frameW, this.sheet.frameH, x, y, w, h);
    return true;
  }
}

class ParticleSystem {
  constructor() { this.items = []; }
  spawn(kind, x, y, count = 12) {
    for (let i = 0; i < count; i++) {
      const ang = (Math.PI * 2 * i) / Math.max(1, count) + Math.random() * 0.6;
      const spd = 1 + Math.random() * 4;
      this.items.push({ kind, x, y, vx: Math.cos(ang) * spd, vy: Math.sin(ang) * spd - 1.5, life: 18 + Math.random() * 20, age: 0 });
    }
  }
  update(dt = 1 / 60) {
    this.items.forEach(p => { p.x += p.vx; p.y += p.vy; p.vy += 0.16; p.vx *= 0.96; p.age++; });
    ArrayOps.compact(this.items, p => p.age < p.life);
  }
  draw(ctx) {
    this.items.forEach(p => {
      const t = 1 - p.age / p.life;
      ctx.save();
      ctx.globalAlpha = Math.max(0, t);
      ctx.fillStyle = p.kind === 'rice' ? '#FFE082' : (p.kind === 'hit' ? '#FF6E6E' : '#B3E5FC');
      ctx.beginPath();
      if (p.kind === 'hit') ctx.rect(p.x - 2, p.y - 2, 4, 4);
      else ctx.arc(p.x, p.y, 1.5 + t * 2.5, 0, Math.PI * 2);
      ctx.fill();
      ctx.restore();
    });
  }
}

// ─────────────────────────────────────────────────────────────
// RUNNER PLAYER
// ─────────────────────────────────────────────────────────────
class RunnerPlayer {
  constructor(groundY, canvasW, canvasH, sprites, sheetMeta) {
    // Scale to canvas — looks good in both landscape and portrait
    this.h       = Math.round(canvasH * 0.32);
    this.w       = Math.round(this.h * 0.80);
    // Riku scales with the screen, so his physics must too, or a tall
    // phone gets a giant Riku with the same 220px jump (and dinos he can no
    // longer clear). k = 1 at the 520px reference height layouts use.
    this.k       = canvasH / 520;
    this.worldX  = Math.round(canvasW * 0.12);  // start near left
    this.vx      = 0;
    this.y       = groundY - this.h;
    this.vy      = 0;
    this.onGround = true;
    this.hp      = 3;
    this.invincible = 0;
    this.boostFrames = 0;
    this.shieldActive = false;
    this.sprites = sprites || {};
    this.sheetAnimator = new SpriteAnimator(sheetMeta?.rikuSheet);
    this._frame  = 0;
    this._runCycle = 0;
    this._hurtPose = 0;
    this._facing = 1;   // 1=right, -1=left
    this._slashFrames   = 0;  // >0 while the sword swing plays
    this._slashCooldown = 0;
    // Variable jump
    this._holdingJump  = false;
    this._jumpFrames   = 0;
    // Shop progression perk: optional permanent double-jump
    this.canDoubleJump = false;
    this._doubleJumpUsed = false;
    // Power-up state
    this.powerUp = null;
    // Advanced movement
    this._coyoteFrames      = 0;   // frames remaining where late jump is allowed
    this._jumpBuffer        = 0;   // frames remaining for buffered jump input
    this._bufferedJumpHeld  = false; // whether the queued press is still held at landing
    this.groundPounding     = false;
    this._groundPoundLanded = false;
    this._starTimer         = 0;   // frames of star-power remaining
    this._landSquash        = 0;   // frames of landing squash animation
    // Gaps in the ground (world-x spans), set by the engine from the level.
    this.pits        = [];
    this.terrain     = [];    // solid raised ground: { x, w, up }
    this._groundY    = groundY;
    this._inPit      = null;  // the pit Riku has dropped below the rim of
    this._standingOn = null;  // platform under his feet, so a raft can carry him
    // Score & lives tracked externally by RunnerEngine
  }

  get alive() { return this.hp > 0; }

  activateBoost() {
    this.boostFrames  = R_BOOST_DUR;
    this.shieldActive = true;
  }

  jump(audio) {
    const canJump = this.onGround || this._coyoteFrames > 0 || (this.canDoubleJump && !this._doubleJumpUsed);
    if (!canJump) {
      // Buffer the jump — execute automatically the moment we land
      this._jumpBuffer = R_JUMP_BUFFER;
      this._bufferedJumpHeld = true;
      return;
    }
    if (!this.onGround && this._coyoteFrames <= 0 && this.canDoubleJump) this._doubleJumpUsed = true;
    this._launchJump(audio, true);
  }

  _launchJump(audio, held) {
    this.cancelBufferedJump();
    this.groundPounding = false;
    // A queued tap released before landing must be the same short hop
    // as a tap on the ground. A held press retains the full designed arc.
    this.vy = R_JUMP_VEL * this.k * (held ? 1 : R_JUMP_CUT);
    this.onGround = false;
    this._coyoteFrames = 0;
    this._holdingJump = held;
    this._jumpFrames = 0;
    audio?.sfxJump?.();
  }

  cancelBufferedJump() {
    this._jumpBuffer = 0;
    this._bufferedJumpHeld = false;
  }

  // Down key while airborne — slam to ground at maximum speed
  groundPound() {
    if (this.onGround || this.groundPounding) return;
    this.groundPounding = true;
    this.vy = 16 * this.k; // immediate downward burst
    this._holdingJump = false;
  }

  // Call when jump button is released — cuts the jump short (variable height)
  releaseJump() {
    if (this._holdingJump && this.vy < 0) {
      this.vy *= R_JUMP_CUT;
    }
    this._holdingJump = false;
    // Keep the short buffered tap, but remember its release.
    this._bufferedJumpHeld = false;
  }

  // Move horizontally based on input keys; called before physics
  applyInput(keys, levelW) {
    const boost = (this.boostFrames > 0 ? 1.5 : 1);
    // Keep jump reach, top speed and air steering intact. On the campaign trails,
    // brake sooner on the ground so stopping on a small step is deliberate.
    const groundedTrail = this.trailControls && this.onGround && !this._onIcyPlatform;
    const turn = groundedTrail && ((keys.right && this.vx < 0) || (keys.left && this.vx > 0)) ? 1.32 : 1;
    if (keys.right) {
      this.vx = Math.min(this.vx + R_ACCEL * turn * this.k * boost, R_MAX_SPD * this.k * boost);
      this._facing = 1;
    } else if (keys.left) {
      this.vx = Math.max(this.vx - R_ACCEL * turn * this.k * boost, -R_MAX_SPD * this.k * boost);
      this._facing = -1;
    } else {
      // Friction — icy platforms (World 5) barely slow you down
      this.vx *= this._onIcyPlatform ? 0.965 : groundedTrail ? 0.69 : R_FRICTION;
      if (Math.abs(this.vx) < 0.2) this.vx = 0;
    }
    const prevX = this.worldX;
    this.worldX = Math.max(0, Math.min(this.worldX + this.vx, levelW - this.w));
    this._collideWalls(prevX);
    // Below the rim of a gap the pit walls are solid: no walking out sideways.
    if (this._inPit) {
      const inset = this._footInset();
      const lo = this._inPit.x - inset;
      const hi = this._inPit.x + this._inPit.w - this.w + inset;
      if (this.worldX < lo) { this.worldX = lo; this.vx = 0; }
      else if (this.worldX > hi) { this.worldX = hi; this.vx = 0; }
    }
  }

  // Raised terrain is solid from the side. A ledge no higher than a small
  // step (6px) is walked onto; anything taller has to be jumped.
  _collideWalls(prevX) {
    if (!this.terrain.length) return;
    const inset = this._footInset();
    const feet = this.y + this.h;
    for (const t of this.terrain) {
      if (feet <= this._groundY - t.up + 6) continue;
      const l = this.worldX + inset, r = this.worldX + this.w - inset;
      if (r <= t.x || l >= t.x + t.w) continue;
      const cameFromLeft = prevX + this.w / 2 < t.x + t.w / 2;
      this.worldX = cameFromLeft ? t.x - this.w + inset : t.x + t.w - inset;
      this.vx = 0;
    }
  }

  // ── Sword ─────────────────────────────────────────────────
  // A swing lasts R_SLASH_FRAMES; it cuts during the middle of it, in an
  // arc reaching a little past his nose. Short cooldown, so mashing the
  // button is no better than one clean swing.
  slash(audio) {
    if (this._slashCooldown > 0) return false;
    this._slashFrames = R_SLASH_FRAMES;
    this._slashCooldown = R_SLASH_FRAMES + 6;
    if (audio) audio.sfxSlash?.();
    return true;
  }

  // World-space rect the blade covers this frame, or null between cuts.
  slashRect() {
    const f = R_SLASH_FRAMES - this._slashFrames;
    if (this._slashFrames <= 0 || f < 3 || f > 11) return null;
    const reach = this.w * 0.75;
    const x = this._facing === 1 ? this.worldX + this.w * 0.5 : this.worldX + this.w * 0.5 - reach;
    return { x, y: this.y + this.h * 0.1, w: reach, h: this.h * 0.9 };
  }

  // Top of the solid ground under Riku's feet: the highest raised terrain
  // they overlap, else the ground line, else null when over a gap.
  floorY(groundY) {
    const inset = this._footInset();
    const l = this.worldX + inset, r = this.worldX + this.w - inset;
    let top = null;
    this._floorTerrain = null;
    for (const t of this.terrain) {
      if (r > t.x && l < t.x + t.w) {
        const y = groundY - t.up;
        if (top === null || y < top) { top = y; this._floorTerrain = t; }
      }
    }
    if (top !== null) return top;
    return this.pitUnder() ? null : groundY;
  }

  // Feet are narrower than the sprite. A gap is only fallen into when both
  // feet are over it, which keeps edges forgiving for small hands.
  _footInset() { return Math.round(this.w * 0.2); }

  pitUnder() {
    if (!this.pits.length) return null;
    const inset = this._footInset();
    const l = this.worldX + inset;
    const r = this.worldX + this.w - inset;
    for (const p of this.pits) if (l >= p.x && r <= p.x + p.w) return p;
    return null;
  }

  // Vertical physics update
  update(groundY, platforms, audio = null) {
    if (this.boostFrames > 0) this.boostFrames--;
    if (this.invincible > 0)  this.invincible--;
    if (this._hurtPose > 0) this._hurtPose--;
    if (this._landSquash > 0) this._landSquash--;
    if (this._starTimer > 0 && --this._starTimer === 0) this.powerUp = null;
    if (this._jumpBuffer > 0 && --this._jumpBuffer === 0) this._bufferedJumpHeld = false;
    if (this._slashFrames > 0)   this._slashFrames--;
    if (this._slashCooldown > 0) this._slashCooldown--;

    // Variable jump: track hold duration
    if (this._holdingJump) {
      this._jumpFrames++;
      if (this._jumpFrames > R_JUMP_HOLD) this._holdingJump = false;
    }

    const _wasOnGround = this.onGround;

    // Ground pound: slam downward at max speed
    const maxFall = (this.groundPounding ? 26 : 20) * this.k;
    if (this.groundPounding) this.vy = Math.max(this.vy, 16 * this.k);
    this.vy = Math.min(this.vy + R_GRAVITY * this.k, maxFall);
    this.y += this.vy;

    // Ground landing
    this._groundY = groundY;
    this.onGround = false;
    // (before the floor below can zero vy: platforms judge the landing on it)
    this._prevBottom = this.y - this.vy + this.h;
    const floor = this.floorY(groundY);
    const pit = floor === null ? this.pitUnder() : null;
    if (pit && this.y + this.h > groundY + 2) this._inPit = pit;
    else if (this._inPit && this.y + this.h <= groundY) this._inPit = null;
    if (floor !== null && !this._inPit && this.y + this.h >= floor) {
      this.y = floor - this.h; this.vy = 0; this.onGround = true;
    }

    // Platform landing
    this._onIcyPlatform = false;
    this._standingOn = null;
    if (this.vy >= 0) {
      for (const p of platforms) {
        if (p.broken) continue; // fallen bamboo no longer supports
        if (this._overlapsPlatform(p)) {
          this.y = p.sy - this.h; this.vy = 0; this.onGround = true;
          this._standingOn = p;
          if (p.fragile && p.breakTimer < 0) p.breakTimer = 45; // crack!
          if (p.icy) this._onIcyPlatform = true;
          break;
        }
      }
    }

    // Icy terrain (World 5) slides like icy platforms.
    if (this.onGround && !this._standingOn && this._floorTerrain?.icy) this._onIcyPlatform = true;

    if (this.y > groundY + 200) this.hp = 0;

    // ── Coyote time: walked off edge without jumping ─────────
    if (_wasOnGround && !this.onGround && this.vy > 0) {
      this._coyoteFrames = R_COYOTE_FRAMES;
    } else if (this.onGround) {
      this._coyoteFrames = 0;
      this._doubleJumpUsed = false;
    } else if (this._coyoteFrames > 0) {
      this._coyoteFrames--;
    }

    // ── Landing events ───────────────────────────────────────
    if (this.onGround && !_wasOnGround) {
      this._landSquash = 10; // trigger squash-and-stretch on any landing
      if (this.groundPounding) {
        this.groundPounding      = false;
        this._groundPoundLanded  = true;
        this.cancelBufferedJump(); // don't auto-jump after ground pound
      } else if (this._jumpBuffer > 0) {
        // One press, one launch, with the same sound and height as a fresh jump.
        this._launchJump(audio, this._bufferedJumpHeld);
      }
    }

    this._frame++;
    if (this._frame % 7 === 0 && this.onGround && Math.abs(this.vx) >= 0.5) {
      this._runCycle = (this._runCycle + 1) % 4;
    }
  }

  // screenX is set externally by RunnerEngine from camOffset
  get sy() { return this.y; }

  // Platform overlap — uses screenX set by engine
  _overlapsPlatform(p) {
    const prevBottom = this._prevBottom ?? (this.y - this.vy + this.h);
    const curBottom  = this.y + this.h;
    const sx = this.screenX || 0;
    // Compare with where the platform's top was last frame: a rising lift
    // must not slip up past his feet between two frames.
    return prevBottom <= p.sy - (p._dy || 0) + 4 * (this.k || 1) &&
           curBottom  >= p.sy &&
           sx + this.w - 6 > p.sx &&
           sx + 6          < p.sx + p.w;
  }

  takeDamage(audio) {
    if (this.invincible > 0) return false;
    if (this._starTimer > 0) return false;        // star power: total immunity
    if (this.shieldActive) { this.shieldActive = false; return false; }
    this.hp--;
    this.damageTaken = (this.damageTaken || 0) + 1;
    this.invincible = 80;
    this._hurtPose = 16;
    if (audio) audio.sfxHurt();
    return true;
  }

  // The part of the box Riku's art actually fills, in screen space.
  // Measured from the sprites: 20%–80% of the width (the same span as his
  // feet), and the lower half of the height standing, ~60% mid-jump with
  // arms up. The old hitbox was the whole box, so enemies and hazards could
  // hit an invisible space as tall again as Riku above his head.
  body() {
    const top = this.y + this.h * (this.onGround ? 0.5 : 0.4);
    return {
      x: (this.screenX || 0) + this.w * 0.2,
      y: top,
      w: this.w * 0.6,
      h: this.y + this.h - top,
    };
  }

  // Hits are judged a little inside the body, so a graze is a miss.
  bounds() {
    const b = this.body();
    const inset = 4;
    return { x: b.x + inset, y: b.y + inset, w: b.w - inset * 2, h: b.h - inset * 2 };
  }

  _poseKey() {
    if (this._hurtPose > 0) return 'riku-hurt';
    if (this._slashFrames > 0) {
      const age = R_SLASH_FRAMES - this._slashFrames;
      return age < 3 ? 'riku-windup' : age < 12 ? 'riku-strike' : 'riku-recover';
    }
    if (!this.onGround) return this.vy < -0.75 * this.k ? 'riku-jump-1' : 'riku-fall';
    if (this._landSquash > 6) return 'riku-land';
    if (Math.abs(this.vx) < 0.5) return 'riku-idle';
    if (this.boostFrames > 0 && this._runCycle % 2 === 0) return 'riku-run';
    return `riku-walk-${this._runCycle + 1}`;
  }

  draw(ctx, sprites) {
    const dx = this.screenX || 0;
    const y = this.y;
    ctx.save();
    // Invincibility: red glow, Riku stays fully opaque.
    if (this.invincible > 0 && Math.floor(this.invincible / 6) % 2 === 0) {
      ctx.shadowColor = '#FF4444';
      ctx.shadowBlur = 22;
    }
    ctx.globalAlpha = 1;
    if (!drawRikuFrame(ctx, sprites, this._poseKey(), this._facing, dx + this.w / 2,
      y + this.h, this.h * (this.onGround ? 0.63 : 0.71), this.w * 1.02)) {
      this._drawFallback(ctx, dx, y);
    }

    // Star power: rainbow cycling glow (drawn before boost ring)
    if (this._starTimer > 0) {
      const hue   = (this._frame * 10) % 360;
      const pulse = 0.45 + 0.30 * Math.sin(this._frame * 0.5);
      ctx.globalAlpha = pulse;
      ctx.strokeStyle = `hsl(${hue},100%,65%)`;
      ctx.shadowColor = `hsl(${hue},100%,65%)`;
      ctx.shadowBlur  = 28;
      ctx.lineWidth   = 5;
      ctx.beginPath();
      ctx.ellipse(dx + this.w / 2, y + this.h / 2, this.w / 2 + 14, this.h / 2 + 14, 0, 0, Math.PI * 2);
      ctx.stroke();
      // Second ring offset
      ctx.globalAlpha = pulse * 0.5;
      ctx.strokeStyle = `hsl(${(hue + 120) % 360},100%,65%)`;
      ctx.lineWidth   = 2;
      ctx.beginPath();
      ctx.ellipse(dx + this.w / 2, y + this.h / 2, this.w / 2 + 22, this.h / 2 + 22, 0, 0, Math.PI * 2);
      ctx.stroke();
    }

    // Boost glow ring
    if (this.boostFrames > 0) {
      const pulse = 0.35 + 0.2 * Math.sin(this._frame * 0.3);
      ctx.globalAlpha = pulse;
      ctx.strokeStyle = '#FFD700';
      ctx.shadowColor = '#FFD700';
      ctx.shadowBlur  = 18;
      ctx.lineWidth   = 3;
      ctx.beginPath();
      ctx.ellipse(dx + this.w / 2, y + this.h / 2, this.w / 2 + 8, this.h / 2 + 8, 0, 0, Math.PI * 2);
      ctx.stroke();
    }
    ctx.restore();
  }

  // Canvas fallback — scales proportionally to this.w / this.h
  _drawFallback(ctx, x, y) {
    const s  = this.h / 96;   // scale factor relative to original 96px design
    const cx = x + this.w / 2;
    const bob = this.onGround ? Math.sin(this._runCycle * Math.PI / 2) * 3 * s : 0;
    const ty  = y + bob;
    const r   = 22 * s;  // body radius

    ctx.save();
    // Body
    ctx.fillStyle = '#F5F5F0';
    ctx.beginPath(); ctx.ellipse(cx, ty + 32*s, r, r*1.18, 0, 0, Math.PI * 2); ctx.fill();
    ctx.strokeStyle = '#ddd'; ctx.lineWidth = 1.5; ctx.stroke();
    // Nori
    ctx.fillStyle = '#1a1a1a';
    ctx.fillRect(cx - 20*s, ty + 24*s, 40*s, 12*s);
    // Face
    ctx.fillStyle = '#fff9e0';
    ctx.beginPath(); ctx.ellipse(cx, ty + 16*s, 17*s, 16*s, 0, 0, Math.PI * 2); ctx.fill();
    // Eyes
    ctx.fillStyle = '#222';
    ctx.beginPath(); ctx.ellipse(cx - 6*s, ty + 13*s, 3*s, 3.5*s, 0, 0, Math.PI * 2); ctx.fill();
    ctx.beginPath(); ctx.ellipse(cx + 6*s, ty + 13*s, 3*s, 3.5*s, 0, 0, Math.PI * 2); ctx.fill();
    // Cheeks
    ctx.fillStyle = 'rgba(255,150,150,0.5)';
    ctx.beginPath(); ctx.ellipse(cx - 11*s, ty + 17*s, 4*s, 2.5*s, 0, 0, Math.PI * 2); ctx.fill();
    ctx.beginPath(); ctx.ellipse(cx + 11*s, ty + 17*s, 4*s, 2.5*s, 0, 0, Math.PI * 2); ctx.fill();
    // Headband
    ctx.fillStyle = '#ff3322';
    ctx.fillRect(cx - 17*s, ty + 4*s, 34*s, 5*s);
    // Katana
    const swing = this.onGround ? Math.sin(this._runCycle * Math.PI / 2) * 0.3 : -0.5;
    ctx.translate(cx + 10*s, ty + 30*s); ctx.rotate(swing);
    ctx.fillStyle = '#ccc'; ctx.fillRect(0, -2*s, 28*s, 4*s);
    ctx.fillStyle = '#8B4513'; ctx.fillRect(-2*s, -5*s, 5*s, 10*s);
    ctx.restore();
    // Legs
    const leg = this.onGround ? Math.sin(this._runCycle * Math.PI / 2) * 8 * s : 0;
    ctx.fillStyle = '#1a1a1a';
    ctx.beginPath(); ctx.ellipse(cx - 8*s, ty + 56*s + leg,  7*s, 5*s, 0, 0, Math.PI * 2); ctx.fill();
    ctx.beginPath(); ctx.ellipse(cx + 8*s, ty + 56*s - leg,  7*s, 5*s, 0, 0, Math.PI * 2); ctx.fill();
  }
}

// ─────────────────────────────────────────────────────────────
// PLATFORM
// ─────────────────────────────────────────────────────────────
// Use the same high-contrast surface cue on ground ice and floating ice.
function drawIceCap(ctx, x, y, w, k) {
  ctx.fillStyle = 'rgba(112, 204, 250, 0.82)';
  ctx.fillRect(x, y - 2*k, w, 11*k);
  ctx.fillStyle = '#d7f7ff';
  ctx.fillRect(x, y - 2*k, w, 3*k);
  ctx.fillStyle = 'rgba(236, 252, 255, 0.8)';
  for (let d = 12*k; d + 13*k < w; d += 48*k) {
    ctx.fillRect(x+d, y+4*k, 13*k, 2*k);
  }
}

class RunnerPlatform {
  constructor(worldX, worldY, w, style = 'rice') {
    this.worldX = worldX;
    this.worldY = worldY;
    this.w      = w;
    this.h      = 20;
    this.style  = style; // 'rice' | 'dojo'
    this.sx     = 0;     // screen X (set by camera)
    this.sy     = worldY; // for non-scrolling Y
    // World-mechanic flags (set by the level generator):
    this.fragile    = false; // W2 bamboo — cracks when stood on, then falls
    this.icy        = false; // W5 terraces — slippery surface
    this.breakTimer = -1;    // frames until a cracked platform gives way
    this.broken     = false;
    this._fallVy    = 0;
    this._homeY     = worldY;
  }

  // Put a cracked or fallen platform back, as it was.
  restore() {
    this.broken = false; this.breakTimer = -1; this._fallVy = 0;
    this.worldY = this._homeY; this.sy = this._homeY;
  }

  // Fragile platform lifecycle (no-op for normal platforms)
  updateFragile() {
    if (!this.fragile) return;
    if (this.broken) {
      this._fallVy += 0.6;
      this.worldY  += this._fallVy;
      this.sy       = this.worldY;
      return;
    }
    if (this.breakTimer > 0) this.breakTimer--;
    else if (this.breakTimer === 0) { this.broken = true; }
  }

  updateScreen(camOffsetX) { this.sx = this.worldX - camOffsetX; }

  isVisible(canvasW) { return this.sx + this.w > -10 && this.sx < canvasW + 10; }

  draw(ctx, tileSprites) {
    if (this.hidden) return;
    ctx.save();
    // Cracking bamboo: jitter + fade; broken: falls with spin-less drop
    if (this.fragile && this.breakTimer >= 0 && !this.broken) {
      ctx.translate((Math.random() - 0.5) * 3, (Math.random() - 0.5) * 2);
    }
    if (this.broken) ctx.globalAlpha = Math.max(0, 1 - this._fallVy / 14);
    this._drawBody(ctx, tileSprites);
    // Crack lines while the timer runs (the painted cracked strip has its own)
    if (this.fragile && this.breakTimer >= 0 && !this.broken && this.style !== 'basalt'
        && (this.stoneFragile || !artReady(tileSprites?.cracked))) {
      ctx.strokeStyle = 'rgba(60,30,0,0.7)'; ctx.lineWidth = 2;
      for (let cx2 = this.sx + 14; cx2 < this.sx + this.w - 8; cx2 += 34) {
        ctx.beginPath();
        ctx.moveTo(cx2, this.sy + 2); ctx.lineTo(cx2 + 5, this.sy + 10); ctx.lineTo(cx2 - 2, this.sy + 18);
        ctx.stroke();
      }
    }
    // Icy sheen (World 5)
    if (this.icy && !this.broken) {
      drawIceCap(ctx, this.sx, this.sy, this.w, this.h / 20);
    }
    ctx.restore();
  }

  _drawBody(ctx, tileSprites) {
    const t = tileSprites || {};
    if (this.style === 'basalt') {
      const x = this.sx, y = this.sy, h = this.h;
      ctx.fillStyle = '#272237';
      ctx.beginPath(); ctx.roundRect(x, y, this.w, h, h * 0.28); ctx.fill();
      ctx.fillStyle = this.fragile ? '#bd8994' : '#e0cbb8';
      ctx.fillRect(x + h * 0.26, y, this.w - h * 0.52, h * 0.2);
      if (this.fragile) {
        ctx.strokeStyle = this.breakTimer >= 0 ? '#ffe1a5' : '#bf7872';
        ctx.lineWidth = h * 0.09;
        for (let d = h; d < this.w - h; d += h * 1.9) {
          ctx.beginPath();
          ctx.moveTo(x + d, y + h * 0.2);
          ctx.lineTo(x + d + h * 0.18, y + h * 0.46);
          ctx.lineTo(x + d - h * 0.09, y + h * 0.76);
          ctx.stroke();
        }
      }
      return;
    }
    // Giri's rice-ball step: one onigiri sitting in the gap, its top the floor.
    if (this.giri && artReady(t.giri)) {
      const w = this.w * 1.1, h = w * t.giri.naturalHeight / t.giri.naturalWidth;
      ctx.drawImage(t.giri, this.sx + (this.w - w) / 2, this.sy - h * 0.1, w, h);
      return;
    }
    // The felled giant bamboo: one stalk lying across the gap.
    if (this.style === 'bamboo') {
      if (artReady(t.bamboo)) {
        const h = this.h * 3;   // the trunk is the middle ~43% of the picture
        ctx.drawImage(t.bamboo, this.sx - this.h * 0.4, this.sy - h * 0.31, this.w + this.h * 0.8, h);
      } else this._drawFallback(ctx);
      return;
    }
    // Painted platforms repeat sideways from the platform's own left end,
    // drawn a little taller than the hit box so the poles have their round.
    const cracking = this.fragile && (this.breakTimer >= 0 || this.broken);
    const strip = cracking && !this.stoneFragile && artReady(t.cracked) ? t.cracked : t[this.style];
    if (artReady(strip)) {
      const h = this.h * 1.25;
      drawStripX(ctx, strip, this.sx, this.sy - h * ART_SURFACE.platform, this.w, h, this.sx);
      return;
    }
    const sp = t[this.style + 'Old'];
    if (sp && sp.complete && sp.naturalWidth > 0) {
      // Tile the sprite across the platform width at its native aspect
      // (previously the whole texture was squashed into the 20px strip)
      const tileW = Math.max(12, Math.round(this.h * sp.naturalWidth / sp.naturalHeight));
      for (let tx = 0; tx < this.w; tx += tileW) {
        const w = Math.min(tileW, this.w - tx);
        ctx.drawImage(sp, 0, 0, sp.naturalWidth * (w / tileW), sp.naturalHeight,
                      this.sx + tx, this.sy, w, this.h);
      }
    } else {
      this._drawFallback(ctx);
    }
  }

  _drawFallback(ctx) {
    if (this.style === 'bamboo') {
      // A felled giant stalk lying across a gap: one green trunk with nodes.
      const g = ctx.createLinearGradient(0, this.sy, 0, this.sy + this.h);
      g.addColorStop(0, '#9CCC65'); g.addColorStop(0.5, '#689F38'); g.addColorStop(1, '#33691E');
      ctx.fillStyle = g;
      ctx.beginPath(); ctx.roundRect(this.sx, this.sy, this.w, this.h, this.h / 2); ctx.fill();
      ctx.fillStyle = 'rgba(30,60,10,0.55)';
      for (let nx = this.sx + 40; nx < this.sx + this.w - 10; nx += 70) ctx.fillRect(nx, this.sy, 3, this.h);
      ctx.fillStyle = 'rgba(255,255,255,0.35)';
      ctx.fillRect(this.sx + 6, this.sy + 3, this.w - 12, 2);
      return;
    }
    if (this.style === 'rice') {
      // Rice bundle: warm yellow-green, rounded
      ctx.fillStyle = '#8BC34A';
      ctx.beginPath();
      ctx.roundRect(this.sx, this.sy, this.w, this.h, 6);
      ctx.fill();
      // Rice grain texture
      ctx.fillStyle = '#F9FBE7';
      for (let x = this.sx + 8; x < this.sx + this.w - 8; x += 18) {
        ctx.beginPath(); ctx.ellipse(x, this.sy + 7, 6, 3, 0.3, 0, Math.PI * 2); ctx.fill();
        ctx.beginPath(); ctx.ellipse(x + 9, this.sy + 13, 5, 3, -0.2, 0, Math.PI * 2); ctx.fill();
      }
      // Top edge highlight
      ctx.fillStyle = 'rgba(255,255,255,0.4)';
      ctx.fillRect(this.sx + 2, this.sy + 1, this.w - 4, 3);
    } else {
      // Dojo block: brown wood planks
      ctx.fillStyle = '#6D4C41';
      ctx.fillRect(this.sx, this.sy, this.w, this.h);
      // Plank lines
      ctx.fillStyle = '#5D4037';
      for (let x = this.sx; x < this.sx + this.w; x += 24) {
        ctx.fillRect(x, this.sy, 1, this.h);
      }
      // Top groove
      ctx.fillStyle = '#8D6E63';
      ctx.fillRect(this.sx, this.sy, this.w, 4);
      ctx.fillStyle = '#4E342E';
      ctx.fillRect(this.sx, this.sy + this.h - 3, this.w, 3);
    }
  }
}

// ─────────────────────────────────────────────────────────────
// PHONEME COIN
// ─────────────────────────────────────────────────────────────
// Stand-alone runner tests also construct minimal words without the game data.
function runnerCoinTiles(word) {
  if (typeof PHONICS_DATA !== 'undefined' && PHONICS_DATA.getRunnerCoinTiles) {
    return PHONICS_DATA.getRunnerCoinTiles(word);
  }
  const phonemes = word.sight ? [word.word] : word.phonemes;
  return phonemes.map((phoneme, phIdx) => ({ phoneme, phIdx, sight: word.sight }));
}

class PhonemeCoin {
  constructor(worldX, worldY, phoneme, wordId, phIdx, hint, word) {
    this.worldX   = worldX;
    this.worldY   = worldY;
    this.phoneme  = phoneme;
    this.wordId   = wordId;
    this.phIdx    = phIdx;
    this.hint     = hint;
    this.word     = word;
    this.collected = false;
    this.r        = R_COIN_R; // handcrafted stages scale it with the screen
    this.sx       = 0;
    this._bob     = Math.random() * Math.PI * 2; // phase offset for bobbing
    this._age     = 0;
  }

  updateScreen(camOffsetX) { this.sx = this.worldX - camOffsetX; }

  isVisible(canvasW) { return this.sx + 30 > 0 && this.sx - 30 < canvasW; }

  update() { this._age++; }

  // Returns true if the coin touches Riku's visible body
  checkCollect(player) {
    if (this.collected) return false;
    const cx  = this.sx;
    const cy  = this.worldY + Math.sin(this._age * 0.07 + this._bob) * 5;
    const b   = player.body();
    const dx  = cx - Math.max(b.x, Math.min(cx, b.x + b.w));
    const dy  = cy - Math.max(b.y, Math.min(cy, b.y + b.h));
    return Math.sqrt(dx * dx + dy * dy) < this.r * 1.18;
  }

  draw(ctx, art) {
    if (this.collected) return;
    const bob = Math.sin(this._age * 0.07 + this._bob) * 5;
    const cy  = this.worldY + bob;
    const cx  = this.sx;
    const r   = this.r;
    // Bake each letter overlay once; each coin costs one draw per frame.
    const spr = PhonemeCoin._sprite(this.label || this.phoneme, r, art);
    ctx.drawImage(spr, cx - r * 1.5, cy - r * 1.5);
    if (window.LOW_FX || window.REDUCED_MOTION) return;
    const glint = Math.sin(this._age * .055 + this._bob);
    if (glint > .4) {
      ctx.save();
      ctx.translate(cx + r * .64, cy - r * .73);
      ctx.scale(r * (glint - .4), r * (glint - .4));
      ctx.fillStyle = '#fffbe2';
      ctx.beginPath(); ctx.moveTo(0, -1); ctx.lineTo(.15, -.15); ctx.lineTo(.8, 0);
      ctx.lineTo(.15, .15); ctx.lineTo(0, 1); ctx.lineTo(-.15, .15);
      ctx.lineTo(-.8, 0); ctx.lineTo(-.15, -.15); ctx.fill();
      ctx.restore();
    }
  }

  static _sprite(phoneme, r, art) {
    if (!PhonemeCoin._cache) {
      PhonemeCoin._cache = new Map();
      // Re-render once webfonts land so cached text isn't stuck in a fallback face
      document.fonts?.load('700 16px Andika').then(() => PhonemeCoin._cache.clear()).catch(() => {});
    }
    const painted = artReady(art);
    const key = `${phoneme}@${r}@${painted}`;
    const hit = PhonemeCoin._cache.get(key);
    if (hit) return hit;

    const size = Math.ceil(r * 3);
    const c   = document.createElement('canvas');
    c.width = c.height = size;
    const ctx = c.getContext('2d');
    const cx = size / 2, cy = size / 2;

    // Glow ring
    const glow = ctx.createRadialGradient(cx, cy, r * 0.4, cx, cy, r * 1.5);
    glow.addColorStop(0,   'rgba(255,215,0,0.45)');
    glow.addColorStop(1,   'rgba(255,215,0,0)');
    ctx.fillStyle = glow;
    ctx.beginPath();
    ctx.arc(cx, cy, r * 1.5, 0, Math.PI * 2);
    ctx.fill();

    if (painted) {
      ctx.drawImage(art, cx - r, cy - r, 2 * r, 2 * r);
    } else {
      // Offline or loading fallback: keep the letter readable.
      ctx.fillStyle = '#FFF2AA';
      ctx.strokeStyle = '#9A5617';
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.arc(cx, cy, r - 1, 0, Math.PI * 2);
      ctx.fill();
      ctx.stroke();
    }

    const label = phoneme.replaceAll('_', '-');
    ctx.font = `700 ${Math.round(r * (label.length === 1 ? 1.22 : 1.02))}px "Andika", system-ui, sans-serif`;
    ctx.textAlign = 'center';
    ctx.textBaseline = 'alphabetic';
    const metrics = ctx.measureText(label);
    ctx.fillStyle = '#46250E';
    ctx.fillText(label, cx, cy + (metrics.actualBoundingBoxAscent - metrics.actualBoundingBoxDescent) / 2, r * 1.32);

    PhonemeCoin._cache.set(key, c);
    return c;
  }
}

// ─────────────────────────────────────────────────────────────
// MINION DINO
// ─────────────────────────────────────────────────────────────
class MinionDino {
  // sprite: the 'minion-dino' Image object (or null → canvas fallback)
  constructor(worldX, groundY, platform = null, sprite = null, size = 72) {
    this.worldX   = worldX;
    this.w        = size;
    this.h        = size;
    // Plant minion so its feet are on the ground (or platform top)
    const baseY = platform ? platform.worldY : groundY;
    this.groundY  = baseY - this.h;
    this.vx       = -1.2;   // walks left (toward player)
    this.defeated = false;
    this.deathFrames = 0;
    this.sx       = 0;
    this._age     = 0;
    this._patrolMin = worldX - 120;
    this._patrolMax = worldX + 120;
    this._sprite  = sprite;   // Image | null
    this.armor    = 0;        // 0=none, 1=armored (needs 2 stomps)
    this._armorBroken = false;
  }

  // Returns 'stomp', 'armor-break', or calls nothing for already-defeated.
  // Engine must NOT call defeat() separately when using this method.
  takeStompHit() {
    if (this.armor > 0 && !this._armorBroken) {
      this._armorBroken = true;
      this.armor = 0;
      return 'armor-break';
    }
    this.defeat();
    return 'stomp';
  }

  updateScreen(camOffsetX) { this.sx = this.worldX - camOffsetX; }

  update(dt = 1 / 60) {
    if (this.defeated) { this.deathFrames++; return; }
    this._age++;
    this.worldX += this.vx;
    // Turn around at the same speed (which a stage may have scaled).
    if (this.worldX < this._patrolMin) { this.vx =  Math.abs(this.vx); }
    if (this.worldX > this._patrolMax) { this.vx = -Math.abs(this.vx); }
  }

  // The rectangle the art actually covers. World minions are portrait art
  // fitted into a square box, so they fill only ~2/3 of its width; hitting
  // the whole box meant being hurt by empty air beside them.
  hitRect() {
    let dw = this.w, dh = this.h;
    const img = this._sprite;
    if (img && img.naturalWidth > 0) {
      const s = Math.min(this.w / img.naturalWidth, this.h / img.naturalHeight);
      dw = img.naturalWidth * s; dh = img.naturalHeight * s;
    }
    return { x: this.sx + (this.w - dw) / 2 + 4, y: this.groundY + this.h - dh + 4, w: dw - 8, h: dh - 8 };
  }

  // AABB hit vs player — returns 'stomp' | 'hit' | null
  checkCollision(player) {
    if (this.defeated) return null;
    const pb = player.bounds();
    const mb = this.hitRect();
    const overlapX = pb.x < mb.x + mb.w && pb.x + pb.w > mb.x;
    const overlapY = pb.y < mb.y + mb.h && pb.y + pb.h > mb.y;
    if (!overlapX || !overlapY) return null;
    // Stomp: player is falling and above minion center
    if (player.vy >= 0 && pb.y + pb.h < mb.y + mb.h / 2 + 10) return 'stomp';
    return 'hit';
  }

  defeat() {
    this.defeated    = true;
    this.deathFrames = 0;
  }

  isGone() { return this.defeated && this.deathFrames > 45; }

  draw(ctx) {
    if (this.isGone()) return;
    const x = this.sx;
    const y = this.groundY;

    ctx.save();
    if (this.defeated) {
      ctx.globalAlpha = Math.max(0, 1 - this.deathFrames / 45);
      ctx.translate(x + this.w / 2, y + this.h / 2);
      ctx.rotate(this.deathFrames * 0.15);

      // Sprite path on defeat
      if (this._sprite && this._sprite.complete && this._sprite.naturalWidth > 0) {
        ctx.scale(this.vx < 0 ? 1 : -1, 1);
        this._drawSpriteFit(ctx);
        this._drawDeathStars(ctx);
        ctx.restore();
        return;
      }
    }

    // Sprite path — flip horizontally to face walking direction
    if (this._sprite && this._sprite.complete && this._sprite.naturalWidth > 0) {
      if (!this.defeated) ctx.translate(x + this.w / 2, y + this.h / 2);
      // Walk wobble
      const wobble = Math.sin(this._age * 0.25) * 0.08;
      ctx.rotate(wobble);
      ctx.scale(this.vx < 0 ? 1 : -1, 1);
      this._drawSpriteFit(ctx);
      if (this.defeated) this._drawDeathStars(ctx);
      ctx.restore();
      return;
    }

    // Canvas fallback — original drawn relative to origin (translate below)
    if (!this.defeated) ctx.translate(x + this.w / 2, y + this.h / 2);
    const faceDir = this.vx < 0 ? 1 : -1;
    ctx.scale(faceDir, 1);

    // Armored shell overlay (silver ring before drawing body)
    if (this.armor > 0 && !this._armorBroken) {
      ctx.strokeStyle = '#B0BEC5';
      ctx.lineWidth   = 5;
      ctx.shadowColor = '#78909C';
      ctx.shadowBlur  = 8;
      ctx.beginPath();
      ctx.ellipse(0, 4, 20, 18, 0, 0, Math.PI * 2);
      ctx.stroke();
      ctx.shadowBlur  = 0;
    }

    // Body
    ctx.fillStyle = this.armor > 0 && !this._armorBroken ? '#607D8B' : '#558B2F';
    ctx.beginPath();
    ctx.ellipse(0, 6, 16, 14, 0, 0, Math.PI * 2);
    ctx.fill();

    // Head
    ctx.fillStyle = '#689F38';
    ctx.beginPath();
    ctx.ellipse(14, -4, 12, 10, 0.2, 0, Math.PI * 2);
    ctx.fill();

    // Eye
    ctx.fillStyle = '#fff';
    ctx.beginPath(); ctx.ellipse(19, -6, 4, 4, 0, 0, Math.PI * 2); ctx.fill();
    ctx.fillStyle = '#222';
    ctx.beginPath(); ctx.ellipse(20, -6, 2, 2, 0, 0, Math.PI * 2); ctx.fill();

    // Tiny arms
    ctx.fillStyle = '#558B2F';
    ctx.fillRect(4, 2, 8, 5);
    ctx.fillRect(4, 8, 6, 5);

    // Tail
    ctx.beginPath();
    ctx.moveTo(-16, 6);
    ctx.quadraticCurveTo(-22, -6, -20, -14);
    ctx.lineWidth = 6;
    ctx.strokeStyle = '#558B2F';
    ctx.stroke();

    if (this.defeated) { this._drawDeathStars(ctx); }

    ctx.restore();
  }

  // Draw the sprite inside the w×h box preserving its aspect ratio,
  // anchored at the feet (portrait art must not be squashed square).
  _drawSpriteFit(ctx) {
    const nw = this._sprite.naturalWidth, nh = this._sprite.naturalHeight;
    const s  = Math.min(this.w / nw, this.h / nh);
    const dw = nw * s, dh = nh * s;
    ctx.drawImage(this._sprite, -dw / 2, this.h / 2 - dh, dw, dh);
  }

  _drawDeathStars(ctx) {
    for (let i = 0; i < 3; i++) {
      const a = (i / 3) * Math.PI * 2 + this.deathFrames * 0.2;
      const r = 20 + this.deathFrames * 0.4;
      ctx.font = '12px serif';
      ctx.textAlign = 'center';
      ctx.fillStyle = '#FFD700';
      ctx.fillText('⭐', Math.cos(a) * r, Math.sin(a) * r - 10);
    }
  }
}

// ─────────────────────────────────────────────────────────────
// SHELL DINO — Koopa Troopa equivalent.
// Normal: patrols left/right. Stomped: retreats into shell.
// Stationary shell: kick sideways. Moving shell: defeats other enemies.
// ─────────────────────────────────────────────────────────────
class ShellDino {
  constructor(worldX, groundY, sprite = null, size = 72, shellSprite = null) {
    this.worldX          = worldX;
    this.w               = size;
    this.h               = size;
    this.groundY         = groundY - this.h;
    this.vx              = -1.0;
    this.defeated        = false;
    this.deathFrames     = 0;
    this.sx              = 0;
    this._age            = 0;
    this._patrolMin      = worldX - 140;
    this._patrolMax      = worldX + 140;
    this._sprite         = sprite;
    this._shellSprite    = shellSprite;
    this.inShell         = false;
    this.shellVx         = 0;
    this._shellKickTimer = 0;
    this._wakeTimer      = 0;
  }

  takeStompHit() {
    if (!this.inShell) {
      this.inShell     = true;
      this.vx          = 0;
      this.shellVx     = 0;
      this._wakeTimer  = 180;
      return 'shell';
    }
    if (Math.abs(this.shellVx) < 0.5) {
      this.shellVx         = this.sx < 240 ? 9 : -9;
      this._shellKickTimer = 10;
      return 'shell-kick';
    }
    this.defeat();
    return 'stomp';
  }

  updateScreen(camOffsetX) { this.sx = this.worldX - camOffsetX; }

  update(dt = 1 / 60) {
    if (this.defeated) { this.deathFrames++; return; }
    this._age++;
    if (this.inShell) {
      if (this._wakeTimer > 0) this._wakeTimer--;
      else { this.inShell = false; this.vx = -(this._walk || 1.0); }
      if (this._shellKickTimer > 0) this._shellKickTimer--;
      this.worldX += this.shellVx;
      if (Math.abs(this.shellVx) > 0.1) this.shellVx *= 0.99;
    } else {
      this.worldX += this.vx;
      if (this.worldX < this._patrolMin) this.vx =  Math.abs(this.vx);
      if (this.worldX > this._patrolMax) this.vx = -Math.abs(this.vx);
    }
  }

  checkCollision(player) {
    if (this.defeated) return null;
    const pb = player.bounds();
    // The shell-dino art leaves the top fifth of its frame empty.
    const mb = { x: this.sx + 4, y: this.groundY + this.h * 0.2 + 4, w: this.w - 8, h: this.h * 0.8 - 8 };
    if (pb.x >= mb.x + mb.w || pb.x + pb.w <= mb.x ||
        pb.y >= mb.y + mb.h || pb.y + pb.h <= mb.y) return null;
    if (player.vy >= 0 && pb.y + pb.h < mb.y + mb.h / 2 + 10) return 'stomp';
    if (this.inShell && Math.abs(this.shellVx) > 2 && this._shellKickTimer <= 0) return 'hit';
    if (this.inShell) return 'stomp';
    return 'hit';
  }

  checkShellHitsMinion(minion) {
    if (!this.inShell || Math.abs(this.shellVx) < 2) return false;
    if (minion.defeated) return false;
    return !(this.sx + this.w < minion.sx || this.sx > minion.sx + minion.w ||
             this.groundY + this.h < minion.groundY || this.groundY > minion.groundY + minion.h);
  }

  defeat() { this.defeated = true; this.deathFrames = 0; }
  isGone()  { return this.defeated && this.deathFrames > 45; }

  draw(ctx) {
    if (this.isGone()) return;
    const x = this.sx;
    const y = this.groundY;
    ctx.save();
    if (this.defeated) {
      ctx.globalAlpha = Math.max(0, 1 - this.deathFrames / 45);
      ctx.translate(x + this.w / 2, y + this.h / 2);
      ctx.rotate(this.deathFrames * 0.18);
    } else {
      ctx.translate(x + this.w / 2, y + this.h / 2);
    }
    // Sprite paths — walking body or retracted shell
    const walkOk  = this._sprite && this._sprite.complete && this._sprite.naturalWidth > 0;
    const shellOk = this._shellSprite && this._shellSprite.complete && this._shellSprite.naturalWidth > 0;
    if (this.inShell && shellOk) {
      // Moving shell spins; kicked shell flashes gold
      if (Math.abs(this.shellVx) > 0.5) ctx.rotate(-this.shellVx * this._age * 0.02);
      if (this._shellKickTimer > 0) { ctx.shadowColor = '#FFD700'; ctx.shadowBlur = 22; }
      else if (Math.abs(this.shellVx) > 2) { ctx.shadowColor = '#4FC3F7'; ctx.shadowBlur = 14; }
      ctx.drawImage(this._shellSprite, -this.w / 2, -this.h / 2, this.w, this.h);
      ctx.shadowBlur = 0;
    } else if (!this.inShell && walkOk) {
      const walk = Math.sin(this._age * 0.18) * 0.08;
      ctx.rotate(walk);
      ctx.scale(this.vx > 0 ? -1 : 1, 1);
      ctx.drawImage(this._sprite, -this.w / 2, -this.h / 2, this.w, this.h);
    } else if (this.inShell) {
      const pulse = Math.abs(this.shellVx) > 2 ? 0.2 : 0;
      ctx.fillStyle = this._shellKickTimer > 0 ? '#FFD700' : '#0288D1';
      ctx.shadowColor = '#0288D1'; ctx.shadowBlur = pulse * 20;
      ctx.beginPath(); ctx.ellipse(0, 2, this.w * 0.42, this.h * 0.38, 0, 0, Math.PI * 2); ctx.fill();
      ctx.strokeStyle = '#01579B'; ctx.lineWidth = 2;
      ctx.beginPath(); ctx.arc(0, 0, this.w * 0.3, 0, Math.PI * 1.5); ctx.stroke();
      ctx.beginPath(); ctx.arc(0, 0, this.w * 0.18, Math.PI * 0.5, Math.PI * 1.8); ctx.stroke();
      ctx.fillStyle = 'rgba(255,255,255,0.22)';
      ctx.beginPath(); ctx.ellipse(-4, -4, 8, 5, -0.4, 0, Math.PI * 2); ctx.fill();
      ctx.shadowBlur = 0;
    } else {
      const walk = Math.sin(this._age * 0.18) * 0.08;
      ctx.rotate(walk);
      ctx.scale(this.vx > 0 ? -1 : 1, 1);
      ctx.fillStyle = '#4CAF50';
      ctx.beginPath(); ctx.ellipse(0, 4, this.w * 0.38, this.h * 0.34, 0, 0, Math.PI * 2); ctx.fill();
      ctx.strokeStyle = '#2E7D32'; ctx.lineWidth = 2;
      ctx.beginPath(); ctx.arc(0, 2, this.w * 0.28, 0, Math.PI * 2); ctx.stroke();
      ctx.fillStyle = '#66BB6A';
      ctx.beginPath(); ctx.ellipse(this.w * 0.28, -this.h * 0.12, this.w * 0.24, this.h * 0.22, 0.2, 0, Math.PI * 2); ctx.fill();
      ctx.fillStyle = '#fff';
      ctx.beginPath(); ctx.arc(this.w * 0.34, -this.h * 0.16, 4, 0, Math.PI * 2); ctx.fill();
      ctx.fillStyle = '#1a1a1a';
      ctx.beginPath(); ctx.arc(this.w * 0.35, -this.h * 0.16, 2, 0, Math.PI * 2); ctx.fill();
      ctx.fillStyle = '#388E3C';
      ctx.fillRect(-this.w * 0.24, this.h * 0.28, this.w * 0.16, this.h * 0.14);
      ctx.fillRect( this.w * 0.06, this.h * 0.28, this.w * 0.16, this.h * 0.14);
    }
    if (this.defeated) {
      for (let i = 0; i < 3; i++) {
        const a = (i / 3) * Math.PI * 2 + this.deathFrames * 0.2;
        const r = 20 + this.deathFrames * 0.4;
        ctx.font = '12px serif'; ctx.textAlign = 'center'; ctx.fillStyle = '#FFD700';
        ctx.fillText('⭐', Math.cos(a) * r, Math.sin(a) * r - 10);
      }
    }
    ctx.restore();
  }
}

// ─────────────────────────────────────────────────────────────
// SPINY DINO — immune to stomps, only ground-pound defeats it.
// Walks slowly with menacing spines; warns player visually.
// ─────────────────────────────────────────────────────────────
class SpinyDino {
  constructor(worldX, groundY, sprite = null, size = 68) {
    this.worldX      = worldX;
    this.w           = size;
    this.h           = Math.round(size * 0.72);
    this.groundY     = groundY - this.h;
    this.vx          = -0.85;
    this.defeated    = false;
    this.deathFrames = 0;
    this.sx          = 0;
    this._age        = 0;
    this._patrolMin  = worldX - 110;
    this._patrolMax  = worldX + 110;
    this._sprite     = sprite;
  }

  updateScreen(camOffsetX) { this.sx = this.worldX - camOffsetX; }

  update(dt = 1 / 60) {
    if (this.defeated) { this.deathFrames++; return; }
    this._age++;
    this.worldX += this.vx;
    if (this.worldX < this._patrolMin) this.vx =  Math.abs(this.vx);
    if (this.worldX > this._patrolMax) this.vx = -Math.abs(this.vx);
  }

  checkCollision(player) {
    if (this.defeated) return null;
    const pb = player.bounds();
    // Forgiving: only the middle of the body stings, so a hop that just
    // clips its nose or tail is let off. Children tap jump as often as
    // they hold it, and a short hop should be able to scrape over.
    const ix = Math.round(this.w * 0.2), iy = Math.round(this.h * 0.25);
    const mb = { x: this.sx + ix, y: this.groundY + iy, w: this.w - 2 * ix, h: this.h - iy };
    if (pb.x >= mb.x + mb.w || pb.x + pb.w <= mb.x ||
        pb.y >= mb.y + mb.h || pb.y + pb.h <= mb.y) return null;
    return 'hit'; // always hurts — even a stomp attempt
  }

  takeGroundPound() { this.defeat(); return 'stomp'; }

  defeat() { this.defeated = true; this.deathFrames = 0; }
  isGone()  { return this.defeated && this.deathFrames > 45; }

  draw(ctx) {
    if (this.isGone()) return;
    const x = this.sx;
    const y = this.groundY;
    ctx.save();
    if (this.defeated) {
      ctx.globalAlpha = Math.max(0, 1 - this.deathFrames / 45);
      ctx.translate(x + this.w / 2, y + this.h / 2);
      ctx.rotate(this.deathFrames * 0.15);
    } else {
      ctx.translate(x + this.w / 2, y + this.h / 2);
    }
    ctx.scale(this.vx > 0 ? -1 : 1, 1);
    const bob = Math.sin(this._age * 0.14) * 1.5;

    // Sprite path — draw square art anchored at feet (spikes rise above
    // the hitbox), keep the pulsing red danger glow so kids read "don't stomp"
    if (this._sprite && this._sprite.complete && this._sprite.naturalWidth > 0) {
      const dw = this.w * 1.1;
      ctx.drawImage(this._sprite, -dw / 2, this.h / 2 - dw + bob, dw, dw);
      const wp2 = 0.3 + 0.15 * Math.sin(this._age * 0.20);
      ctx.strokeStyle = `rgba(255,50,0,${wp2})`; ctx.lineWidth = 3;
      ctx.shadowColor = '#FF0000'; ctx.shadowBlur = 10 * wp2;
      ctx.beginPath(); ctx.ellipse(0, 3 + bob, this.w * 0.5, this.h * 0.46, 0, 0, Math.PI * 2); ctx.stroke();
      ctx.shadowBlur = 0;
      if (this.defeated) {
        for (let i = 0; i < 3; i++) {
          const a = (i / 3) * Math.PI * 2 + this.deathFrames * 0.2;
          const r = 22 + this.deathFrames * 0.5;
          ctx.font = '12px serif'; ctx.textAlign = 'center'; ctx.fillStyle = '#FFD700';
          ctx.fillText('💥', Math.cos(a) * r, Math.sin(a) * r - 10);
        }
      }
      ctx.restore();
      return;
    }

    ctx.fillStyle = '#B71C1C';
    ctx.beginPath(); ctx.ellipse(0, 3 + bob, this.w * 0.4, this.h * 0.38, 0, 0, Math.PI * 2); ctx.fill();
    ctx.fillStyle = '#FF8F00';
    ctx.strokeStyle = '#E65100'; ctx.lineWidth = 1.5;
    for (let i = 0; i < 5; i++) {
      const sx2 = (i - 2) * (this.w * 0.18);
      const baseY2 = -this.h * 0.08 + bob;
      const tipY  = -this.h * 0.44 + bob + (Math.abs(i - 2) * 4);
      ctx.beginPath();
      ctx.moveTo(sx2 - 4, baseY2); ctx.lineTo(sx2, tipY); ctx.lineTo(sx2 + 4, baseY2);
      ctx.closePath(); ctx.fill(); ctx.stroke();
    }
    ctx.fillStyle = '#C62828';
    ctx.beginPath(); ctx.ellipse(this.w * 0.3, -this.h * 0.05 + bob, this.w * 0.22, this.h * 0.2, 0.2, 0, Math.PI * 2); ctx.fill();
    ctx.fillStyle = '#FF6D00';
    ctx.beginPath(); ctx.arc(this.w * 0.36, -this.h * 0.10 + bob, 5, 0, Math.PI * 2); ctx.fill();
    ctx.fillStyle = '#1a1a1a';
    ctx.beginPath(); ctx.arc(this.w * 0.37, -this.h * 0.10 + bob, 2.5, 0, Math.PI * 2); ctx.fill();
    ctx.strokeStyle = '#FF6D00'; ctx.lineWidth = 2;
    ctx.beginPath(); ctx.moveTo(this.w * 0.28, -this.h * 0.17 + bob); ctx.lineTo(this.w * 0.42, -this.h * 0.14 + bob); ctx.stroke();
    const wp = 0.3 + 0.15 * Math.sin(this._age * 0.20);
    ctx.strokeStyle = `rgba(255,50,0,${wp})`; ctx.lineWidth = 3;
    ctx.shadowColor = '#FF0000'; ctx.shadowBlur = 10 * wp;
    ctx.beginPath(); ctx.ellipse(0, 3 + bob, this.w * 0.44, this.h * 0.42, 0, 0, Math.PI * 2); ctx.stroke();
    ctx.shadowBlur = 0;
    if (this.defeated) {
      for (let i = 0; i < 3; i++) {
        const a = (i / 3) * Math.PI * 2 + this.deathFrames * 0.2;
        const r = 22 + this.deathFrames * 0.5;
        ctx.font = '12px serif'; ctx.textAlign = 'center'; ctx.fillStyle = '#FFD700';
        ctx.fillText('💥', Math.cos(a) * r, Math.sin(a) * r - 10);
      }
    }
    ctx.restore();
  }
}

// ─────────────────────────────────────────────────────────────
// BOMB MINION — Bullet Bill equivalent.
// Launched from the right edge of the screen, flies straight left.
// Can be stomped mid-air for a big score reward.
// ─────────────────────────────────────────────────────────────
class BombMinion {
  constructor(worldX, worldY, speed = 4.5, sprite = null) {
    this._sprite     = sprite;
    this.worldX      = worldX;
    this.worldY      = worldY;
    this.w           = 56;
    this.h           = 50;
    this.vx          = -speed;
    this.defeated    = false;
    this.deathFrames = 0;
    this.sx          = 0;
    this._age        = 0;
  }

  updateScreen(camOffsetX) { this.sx = this.worldX - camOffsetX; }

  update(dt = 1 / 60) {
    if (this.defeated) { this.deathFrames++; return; }
    this._age++;
    this.worldX += this.vx;
  }

  checkCollision(player) {
    if (this.defeated) return null;
    const pb = player.bounds();
    const mb = { x: this.sx + 6, y: this.worldY + 6, w: this.w - 12, h: this.h - 12 };
    if (pb.x >= mb.x + mb.w || pb.x + pb.w <= mb.x ||
        pb.y >= mb.y + mb.h || pb.y + pb.h <= mb.y) return null;
    if (player.vy >= 0 && pb.y + pb.h < mb.y + mb.h / 2 + 10) return 'stomp';
    return 'hit';
  }

  defeat() { this.defeated = true; this.deathFrames = 0; }
  isGone()  { return (this.defeated && this.deathFrames > 45) || this.sx + this.w < -140; }

  draw(ctx) {
    if (this.isGone()) return;
    const x   = this.sx;
    const y   = this.worldY;
    const bob = Math.sin(this._age * 0.10) * 2;

    ctx.save();
    if (this.defeated) {
      ctx.globalAlpha = Math.max(0, 1 - this.deathFrames / 45);
      ctx.translate(x + this.w / 2, y + this.h / 2 + bob);
      ctx.rotate(this.deathFrames * 0.22);
      ctx.translate(-this.w / 2, -this.h / 2);
    }
    // Smoke trail
    if (!this.defeated) {
      for (let i = 1; i <= 3; i++) {
        ctx.save();
        ctx.globalAlpha = 0.07 * i;
        ctx.fillStyle = '#bbb';
        ctx.beginPath(); ctx.arc(x + this.w * 0.8 + i * 14, y + this.h / 2 + bob, 8 - i * 1.5, 0, Math.PI * 2); ctx.fill();
        ctx.restore();
      }
    }
    const cx  = this.defeated ? x + this.w / 2 : x + this.w / 2;
    const cy2 = this.defeated ? y + this.h / 2 : y + this.h / 2 + bob;

    // Sprite path — subtle flight tilt; smoke trail already drawn above
    if (this._sprite && this._sprite.complete && this._sprite.naturalWidth > 0) {
      const dw = this.w * 1.15, dh = this.h * 1.15;
      if (this.defeated) {
        ctx.drawImage(this._sprite, -this.w / 2 - (dw - this.w) / 2, -this.h / 2 - (dh - this.h) / 2, dw, dh);
      } else {
        ctx.save();
        ctx.translate(cx, cy2);
        ctx.rotate(Math.sin(this._age * 0.08) * 0.08);
        ctx.drawImage(this._sprite, -dw / 2, -dh / 2, dw, dh);
        ctx.restore();
      }
      ctx.restore();
      return;
    }

    const grad = ctx.createRadialGradient(cx - this.w * 0.12, cy2 - this.h * 0.14, 2, cx, cy2, this.w * 0.46);
    grad.addColorStop(0, '#424242');
    grad.addColorStop(1, '#1a1a1a');
    ctx.fillStyle = grad;
    ctx.beginPath(); ctx.ellipse(cx, cy2, this.w * 0.46, this.h * 0.44, 0, 0, Math.PI * 2); ctx.fill();
    const ey = cy2 - this.h * 0.07;
    ctx.fillStyle = '#fff';
    ctx.beginPath(); ctx.ellipse(cx - this.w * 0.15, ey, 7, 6, -0.15, 0, Math.PI * 2); ctx.fill();
    ctx.beginPath(); ctx.ellipse(cx + this.w * 0.06, ey, 7, 6,  0.15, 0, Math.PI * 2); ctx.fill();
    ctx.fillStyle = '#1a1a1a';
    ctx.beginPath(); ctx.arc(cx - this.w * 0.15, ey, 3.5, 0, Math.PI * 2); ctx.fill();
    ctx.beginPath(); ctx.arc(cx + this.w * 0.06, ey, 3.5, 0, Math.PI * 2); ctx.fill();
    ctx.strokeStyle = '#8D6E63'; ctx.lineWidth = 3; ctx.lineCap = 'round';
    ctx.beginPath();
    ctx.moveTo(cx, cy2 - this.h * 0.44);
    ctx.lineTo(cx - this.w * 0.06, cy2 - this.h * 0.56);
    ctx.stroke();
    if (!this.defeated && this._age % 6 < 3) {
      ctx.shadowColor = '#FF6D00'; ctx.shadowBlur = 10;
      ctx.fillStyle = '#FFD700';
      ctx.beginPath(); ctx.arc(cx - this.w * 0.06, cy2 - this.h * 0.56, 4, 0, Math.PI * 2); ctx.fill();
      ctx.shadowBlur = 0;
    }
    ctx.restore();
  }
}

// ─────────────────────────────────────────────────────────────
// END FLAG
// ─────────────────────────────────────────────────────────────
class EndFlag {
  constructor(worldX, groundY) {
    this.worldX  = worldX;
    this.groundY = groundY;
    this.sx      = 0;
    this.reached = false;
    this._age    = 0;
  }

  updateScreen(camOffsetX) { this.sx = this.worldX - camOffsetX; }

  check(player) {
    if (this.reached) return false;
    const dist = Math.abs(this.sx - (player.screenX + player.w / 2));
    if (dist < 60) { this.reached = true; return true; }
    return false;
  }

  draw(ctx, groundY, sprites, k = 1) {
    this._age++;
    const x  = this.sx;
    const flagWave = Math.sin(this._age * 0.12) * 8;

    const banner = sprites && sprites['goal-banner'];
    if (artReady(banner)) {
      // A war banner on a bamboo pole. The pole is the picture's left
      // eighth, so it stands where the old flag pole stood; the cloth sways.
      const h = 170 * k, w = h * banner.naturalWidth / banner.naturalHeight;
      const glow = ctx.createRadialGradient(x + w * 0.4, groundY - h * 0.6, 5, x + w * 0.4, groundY - h * 0.6, h * 0.55);
      glow.addColorStop(0, 'rgba(255,215,0,0.35)');
      glow.addColorStop(1, 'rgba(255,215,0,0)');
      ctx.fillStyle = glow;
      ctx.fillRect(x - h * 0.3, groundY - h * 1.2, w + h * 0.6, h * 1.2);
      ctx.save();
      ctx.translate(x, groundY);
      ctx.scale(1 + Math.sin(this._age * 0.08) * 0.04, 1);
      ctx.drawImage(banner, -w * 0.12, -h, w, h);
      ctx.restore();
      return;
    }

    // Pole
    ctx.strokeStyle = '#888';
    ctx.lineWidth   = 4;
    ctx.beginPath();
    ctx.moveTo(x, groundY - 10);
    ctx.lineTo(x, groundY - 110);
    ctx.stroke();

    // Flag body (rice flag — red with white rice grain)
    ctx.fillStyle = '#e53935';
    ctx.save();
    ctx.translate(x, groundY - 110);
    ctx.beginPath();
    ctx.moveTo(0, 0);
    ctx.quadraticCurveTo(35 + flagWave, 15, 40, 30);
    ctx.quadraticCurveTo(35 + flagWave, 44, 0, 30);
    ctx.closePath();
    ctx.fill();

    // Rice grain on flag
    ctx.fillStyle = 'rgba(255,255,255,0.85)';
    ctx.font      = '14px serif';
    ctx.textAlign = 'center';
    ctx.fillText('🍚', 20, 18);
    ctx.restore();

    // Glow ring near flag when close
    const glow = ctx.createRadialGradient(x, groundY - 70, 5, x, groundY - 70, 45);
    glow.addColorStop(0, 'rgba(255,215,0,0.3)');
    glow.addColorStop(1, 'rgba(255,215,0,0)');
    ctx.fillStyle = glow;
    ctx.beginPath();
    ctx.arc(x, groundY - 70, 45, 0, Math.PI * 2);
    ctx.fill();
  }
}

// ─────────────────────────────────────────────────────────────
// MOVING PLATFORM
// Oscillates horizontally or vertically — classic Mario challenge.
// ─────────────────────────────────────────────────────────────
class MovingPlatform extends RunnerPlatform {
  constructor(worldX, worldY, w, style, moveType, amplitude, speed = 0.022, phase = null) {
    super(worldX, worldY, w, style);
    this._moveType  = moveType;   // 'h' | 'v'
    this._amplitude = amplitude;
    this._speed     = speed;
    this._originX   = worldX;
    this._originY   = worldY;
    // A handcrafted level fixes the phase so the raft is where it was designed to be.
    this._phase     = phase ?? Math.random() * Math.PI * 2;
    this._age       = 0;
  }

  update(dt = 1 / 60) {
    this._age++;
    const t = this._age * this._speed + this._phase;
    if (this._moveType === 'h') {
      this.worldX = this._originX + Math.sin(t) * this._amplitude;
    } else {
      const y = this._originY + Math.sin(t) * this._amplitude;
      this._dy    = y - this.worldY;
      this.worldY = y;
      this.sy     = this.worldY;
    }
  }

  // Override to also update screen X with latest worldX
  updateScreen(camOffsetX) {
    this.sx = this.worldX - camOffsetX;
  }

  draw(ctx, tiles) {
    // The Volcano ferry is a stone slab, not a bamboo raft in lava.
    if (this.style === 'basalt') { super.draw(ctx, tiles); return; }
    // Rafts and lifts: the raft art if there is one, else the bamboo platform.
    const raft = tiles && (artReady(tiles.raftArt) ? tiles.raftArt : null);
    if (raft) {
      // Three slices: the roped ends keep their shape, the plain middle
      // stretches to the platform's width. Its top pole is the floor.
      const h = this.h * 2.2, iw = raft.naturalWidth, ih = raft.naturalHeight;
      const end = Math.min(this.w * 0.35, h * (iw * 0.2) / ih), y = this.sy - h * 0.06;
      ctx.drawImage(raft, 0, 0, iw * 0.2, ih, this.sx, y, end, h);
      ctx.drawImage(raft, iw * 0.2, 0, iw * 0.6, ih, this.sx + end, y, this.w - 2 * end, h);
      ctx.drawImage(raft, iw * 0.8, 0, iw * 0.2, ih, this.sx + this.w - end, y, end, h);
      return;
    }
    if (tiles && artReady(tiles.raft)) {
      super.draw(ctx, { rice: tiles.raft, dojo: tiles.raft });
      return;
    }
    super.draw(ctx, null); // use fallback (no tile sprites for moving)
    // Pulsing outline to hint movement
    ctx.save();
    ctx.strokeStyle = 'rgba(255,220,0,0.55)';
    ctx.lineWidth   = 2;
    ctx.beginPath();
    ctx.roundRect(this.sx, this.sy, this.w, this.h, 6);
    ctx.stroke();
    ctx.restore();
  }
}

// ─────────────────────────────────────────────────────────────
// QUESTION BLOCK — hit from below to reveal bonus
// ─────────────────────────────────────────────────────────────
class QuestionBlock {
  constructor(worldX, worldY, rewardType = 'coin') {
    this.worldX     = worldX;
    this.worldY     = worldY;
    this.w          = 44;
    this.h          = 44;
    this.sx         = 0;
    this.sy         = worldY;
    this.rewardType = rewardType; // 'coin' | 'powerup'
    this.hit        = false;
    this._age       = 0;
    this._bounce    = 0;  // upward bounce animation frames
  }

  updateScreen(camOffsetX) {
    this.sx = this.worldX - camOffsetX;
    this.sy = this.worldY - (this._bounce > 0 ? Math.sin(this._bounce / 8 * Math.PI) * 10 : 0);
  }

  update(dt = 1 / 60) {
    this._age++;
    if (this._bounce > 0) this._bounce--;
  }

  isVisible(canvasW) { return this.sx + this.w > -20 && this.sx < canvasW + 20; }

  // Returns true if player hits block from below (head-butt)
  checkHit(player) {
    if (this.hit) return false;
    const pb = player.bounds();
    // Player must be moving upward and head must touch block bottom
    const headY = pb.y;
    const headX = pb.x;
    return player.vy < 0 &&
      headX + pb.w > this.sx + 4 &&
      headX < this.sx + this.w - 4 &&
      Math.abs(headY - (this.sy + this.h)) < 12;
  }

  activate() {
    if (this.hit) return null;
    this.hit     = true;
    this._bounce = 8;
    return this.rewardType;
  }

  draw(ctx, sprites) {
    const x = this.sx;
    const y = this.sy;
    const w = this.w;
    const h = this.h;
    const pulse = this.hit ? 0 : 0.08 * Math.sin(this._age * 0.15);

    const art = sprites && sprites[this.hit ? 'question-block-used' : 'question-block'];
    if (artReady(art)) {
      // drawn a touch larger than the hit box; an unopened one breathes
      const s = 1.15 + pulse * 0.4;
      ctx.drawImage(art, x + w / 2 - w * s / 2, y + h / 2 - h * s / 2, w * s, h * s);
      return;
    }

    ctx.save();
    // Block body
    const grad = ctx.createLinearGradient(x, y, x, y + h);
    if (this.hit) {
      grad.addColorStop(0, '#8D6E63');
      grad.addColorStop(1, '#5D4037');
    } else {
      grad.addColorStop(0, '#FFD54F');
      grad.addColorStop(0.5, '#FFA000');
      grad.addColorStop(1, '#E65100');
    }
    ctx.fillStyle = grad;
    ctx.beginPath(); ctx.roundRect(x, y, w, h, 6); ctx.fill();

    // Dark border with 3D shadow
    ctx.strokeStyle = this.hit ? '#3E2723' : '#7f5700';
    ctx.lineWidth   = 2.5;
    ctx.stroke();
    // Inner highlight
    ctx.fillStyle = this.hit ? 'rgba(255,255,255,0.05)' : 'rgba(255,255,255,0.35)';
    ctx.fillRect(x + 4, y + 3, w - 8, 5);
    // Bottom dark shadow
    ctx.fillStyle = this.hit ? 'rgba(0,0,0,0.2)' : 'rgba(0,0,0,0.25)';
    ctx.fillRect(x + 3, y + h - 6, w - 6, 4);

    // Question mark or empty
    if (!this.hit) {
      ctx.font        = `bold ${Math.round(h * 0.58 + pulse * h)}px "Nunito", "Comic Sans MS", system-ui`;
      ctx.textAlign   = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillStyle   = '#fff';
      ctx.shadowColor = '#FF6F00'; ctx.shadowBlur = 6;
      ctx.fillText('?', x + w / 2, y + h / 2 + 1);
      ctx.shadowBlur  = 0;
    } else {
      // Spent block shows empty circle
      ctx.fillStyle   = 'rgba(255,255,255,0.15)';
      ctx.beginPath(); ctx.arc(x + w / 2, y + h / 2, w * 0.22, 0, Math.PI * 2); ctx.fill();
    }
    ctx.restore();
  }
}

// ─────────────────────────────────────────────────────────────
// POWER-UP ITEM — emerges from question block and bounces
// Shield, double jump or temporary star power.
// ─────────────────────────────────────────────────────────────
class PowerUpItem {
  constructor(worldX, worldY, type, spriteKey = null, label = '') {
    this.worldX    = worldX;
    this.worldY    = worldY;
    this.w         = 36;
    this.h         = 36;
    this.type      = type;
    this.spriteKey = spriteKey;
    this.label     = label;
    this.vx        = 1.8;
    this.vy        = -5;
    this.sx        = 0;
    this.collected = false;
    this._age      = 0;
    this._gravity  = 0.45;
    this._groundY  = worldY;   // set by engine after creation
    this.sprites   = null;     // set by engine so quest badges can render
  }

  updateScreen(camOffsetX) { this.sx = this.worldX - camOffsetX; }

  update(groundY, platforms, dtScale = 1) {
    if (this.collected) return;
    this._age++;
    const g = this._gravity / 0.45; // 1 unless the screen scaled it
    this.vy = Math.min(this.vy + this._gravity, 14 * g);
    this.worldY += this.vy;
    this.worldX += this.vx;

    // Ground bounce
    const gnd = groundY - this.h;
    if (this.worldY >= gnd) {
      this.worldY = gnd;
      this.vy     = -4.5 * (this._gravity / 0.45);  // bounce
    }

    // Platform bounce
    for (const p of platforms) {
      if (this.vy >= 0) {
        const prevBottom = this.worldY - this.vy + this.h;
        const curBottom  = this.worldY + this.h;
        const sx = this.sx;
        if (prevBottom <= p.sy + 4 && curBottom >= p.sy &&
            sx + this.w > p.sx && sx < p.sx + p.w) {
          this.worldY = p.sy - this.h;
          this.vy = -4.5;
        }
      }
    }

    // Reverse on world edges
    if (this.worldX < 0) this.vx = Math.abs(this.vx);
  }

  isVisible(canvasW) { return this.sx + this.w > -10 && this.sx < canvasW + 10; }

  checkCollect(player) {
    if (this.collected) return false;
    const pb = player.bounds();
    return pb.x < this.sx + this.w && pb.x + pb.w > this.sx &&
           pb.y < this.worldY + this.h && pb.y + pb.h > this.worldY;
  }

  draw(ctx) {
    if (this.collected) return;
    const x = this.sx;
    const y = this.worldY;
    const w = this.w;
    const h = this.h;
    const bob = Math.sin(this._age * 0.14) * 2;

    ctx.save();
    // Glow (star power gets rainbow pulse)
    if (this.type === 'star') {
      const hue = (this._age * 8) % 360;
      ctx.shadowColor = `hsl(${hue},100%,65%)`;
    } else {
      ctx.shadowColor = this.type === 'glyph-boots' ? '#8BC34A' : '#00B0FF';
    }
    ctx.shadowBlur  = 14;

    // Icon based on type; quest power-ups use the stage reward badge art.
    const sprite = this.spriteKey && this.sprites?.[this.spriteKey];
    if (sprite && sprite.complete && sprite.naturalWidth > 0) {
      ctx.drawImage(sprite, x - 4, y - 4 + bob, w + 8, h + 8);
    } else {
      ctx.font         = `${Math.round(h * 0.85)}px serif`;
      ctx.textAlign    = 'center';
      ctx.textBaseline = 'middle';
      const icon = this.type === 'star' ? '⭐' : this.type === 'glyph-boots' ? '🥾' : '🛡️';
      ctx.fillText(icon, x + w / 2, y + h / 2 + bob);
    }

    // Highlight ring
    ctx.strokeStyle = 'rgba(255,255,255,0.7)';
    ctx.lineWidth   = 2;
    ctx.beginPath(); ctx.arc(x + w / 2, y + h / 2 + bob, w / 2 + 3, 0, Math.PI * 2); ctx.stroke();
    ctx.restore();
  }
}

// ─────────────────────────────────────────────────────────────
// FLYING ENEMY — Pterodactyl that patrols at height
// Can be defeated by jumping on top; can't be stomped from front.
// ─────────────────────────────────────────────────────────────
class FlyingEnemy {
  constructor(worldX, worldY, sprite = null) {
    this.worldX   = worldX;
    this.w        = 112;
    this.h        = 84;
    this._baseY   = worldY;
    this.worldY   = worldY;
    this.vx       = -1.4;
    this.defeated = false;
    this.deathFrames = 0;
    this.sx       = 0;
    this._age     = 0;
    this._bobPhase = Math.random() * Math.PI * 2;
    this._bobAmplitude = 28;
    this._sprite  = sprite;
    this._patrolMin = worldX - 160;
    this._patrolMax = worldX + 160;
  }

  updateScreen(camOffsetX) {
    this.sx = this.worldX - camOffsetX;
  }

  update(dt = 1 / 60) {
    if (this.defeated) { this.deathFrames++; return; }
    this._age++;
    this.worldX += this.vx;
    this.worldY = this._baseY + Math.sin(this._age * 0.055 + this._bobPhase) * this._bobAmplitude;
    if (this.worldX < this._patrolMin) this.vx =  Math.abs(this.vx);
    if (this.worldX > this._patrolMax) this.vx = -Math.abs(this.vx);
  }

  checkCollision(player) {
    if (this.defeated) return null;
    const pb = player.bounds();
    const mb = { x: this.sx + 6, y: this.worldY + 6, w: this.w - 12, h: this.h - 12 };
    if (pb.x >= mb.x + mb.w || pb.x + pb.w <= mb.x ||
        pb.y >= mb.y + mb.h || pb.y + pb.h <= mb.y) return null;
    // Stomp: player falling, feet above enemy center
    if (player.vy >= 0 && pb.y + pb.h < mb.y + mb.h / 2 + 8) return 'stomp';
    return 'hit';
  }

  defeat() { this.defeated = true; this.deathFrames = 0; }
  isGone()  { return this.defeated && this.deathFrames > 50; }

  draw(ctx) {
    if (this.isGone()) return;
    const x = this.sx;
    const y = this.worldY;
    const wingFlap = Math.sin(this._age * 0.22) * 0.4;

    if (this._sprite && this._sprite.complete && this._sprite.naturalWidth > 0) {
      ctx.save();
      if (this.defeated) {
        ctx.globalAlpha = Math.max(0, 1 - this.deathFrames / 50);
        ctx.translate(x + this.w / 2, y + this.h / 2);
        ctx.rotate(this.deathFrames * 0.18);
      } else {
        ctx.translate(x + this.w / 2, y + this.h / 2);
        ctx.scale(this.vx < 0 ? 1 : -1, 1);
      }
      // Aspect-fit inside the hitbox with a gentle wing-flap tilt
      const nw = this._sprite.naturalWidth, nh = this._sprite.naturalHeight;
      const s  = Math.min(this.w / nw, this.h / nh) * 1.25;
      if (!this.defeated) ctx.rotate(wingFlap * 0.25);
      ctx.drawImage(this._sprite, -nw * s / 2, -nh * s / 2, nw * s, nh * s);
      ctx.restore();
      return;
    }

    ctx.save();
    if (this.defeated) {
      ctx.globalAlpha = Math.max(0, 1 - this.deathFrames / 50);
      ctx.translate(x + this.w / 2, y + this.h / 2);
      ctx.rotate(this.deathFrames * 0.18);
    } else {
      ctx.translate(x + this.w / 2, y + this.h / 2);
      ctx.scale(this.vx < 0 ? 1 : -1, 1);
    }

    // Body (pterodactyl silhouette in canvas)
    const c = this.defeated ? '#444' : '#7B1FA2';
    // Wings
    ctx.fillStyle = this.defeated ? '#333' : '#9C27B0';
    ctx.save();
    ctx.rotate(-wingFlap);
    ctx.beginPath();
    ctx.moveTo(-8, 0);
    ctx.bezierCurveTo(-32, -22, -40, -8, -36, 8);
    ctx.bezierCurveTo(-24, 12, -10, 6, -8, 0);
    ctx.fill();
    ctx.restore();
    ctx.save();
    ctx.rotate(wingFlap);
    ctx.beginPath();
    ctx.moveTo(8, 0);
    ctx.bezierCurveTo(32, -22, 40, -8, 36, 8);
    ctx.bezierCurveTo(24, 12, 10, 6, 8, 0);
    ctx.fill();
    ctx.restore();
    // Body
    ctx.fillStyle = c;
    ctx.beginPath(); ctx.ellipse(0, 2, 14, 10, 0, 0, Math.PI * 2); ctx.fill();
    // Head
    ctx.beginPath(); ctx.ellipse(16, -4, 10, 8, 0.3, 0, Math.PI * 2); ctx.fill();
    // Beak
    ctx.fillStyle = '#FF8F00';
    ctx.beginPath();
    ctx.moveTo(22, -4); ctx.lineTo(34, -2); ctx.lineTo(22, 2);
    ctx.closePath(); ctx.fill();
    // Eye
    if (!this.defeated) {
      ctx.fillStyle = '#fff';
      ctx.beginPath(); ctx.arc(19, -5, 3.5, 0, Math.PI * 2); ctx.fill();
      ctx.fillStyle = '#212121';
      ctx.beginPath(); ctx.arc(20, -5, 2, 0, Math.PI * 2); ctx.fill();
    }
    // Crest on head
    ctx.fillStyle = this.defeated ? '#333' : '#CE93D8';
    ctx.beginPath(); ctx.moveTo(12, -10); ctx.lineTo(20, -16); ctx.lineTo(22, -10); ctx.fill();

    ctx.restore();
  }
}

// ─────────────────────────────────────────────────────────────
// SPRING PAD — launches player into the air on contact
// ─────────────────────────────────────────────────────────────
class SpringPad {
  constructor(worldX, groundY, sprite = null, w = 42) {
    this.worldX  = worldX;
    this.groundY = groundY;
    this.w       = w;
    this.h       = 30;
    this.sx      = 0;
    this._age    = 0;
    this._bounce = 0; // animation frames
    this._sprite = sprite;
  }

  updateScreen(camOffsetX) { this.sx = this.worldX - camOffsetX; }
  isVisible(canvasW) { return this.sx + this.w > -20 && this.sx < canvasW + 20; }

  update(dt = 1 / 60) {
    this._age++;
    if (this._bounce > 0) this._bounce--;
  }

  // Returns true if player lands on the spring pad from above
  checkLand(player) {
    if (this._bounce > 0) return false; // cooldown after activation
    const pb       = player.bounds();
    const springTop = this.groundY - this.h;
    return player.vy >= 0 &&
      pb.y + pb.h >= springTop - 4 && pb.y + pb.h <= springTop + 16 &&
      pb.x + pb.w > this.sx + 4 && pb.x < this.sx + this.w - 4;
  }

  activate() { this._bounce = 16; }

  draw(ctx) {
    const x        = this.sx;
    const compress = this._bounce > 0 ? Math.sin(this._bounce / 16 * Math.PI) * 0.45 : 0;
    const h        = Math.round(this.h * (1 - compress * 0.5));
    const baseY    = this.groundY;

    if (this._sprite && this._sprite.complete && this._sprite.naturalWidth > 0) {
      // Aspect-fit at pad width, anchored to the ground, squashing on bounce
      const drawW = this.w + 6;
      const drawH = Math.round(drawW * this._sprite.naturalHeight / this._sprite.naturalWidth * (1 - compress * 0.35));
      ctx.drawImage(this._sprite, x - 3, baseY - drawH, drawW, drawH);
      return;
    }

    ctx.save();
    // Coil (zigzag spring)
    ctx.strokeStyle = '#FF6F00';
    ctx.lineWidth   = 3.5;
    ctx.lineCap     = 'round';
    const coils = 4;
    const coilH = h / (coils * 2);
    ctx.beginPath();
    ctx.moveTo(x + 4, baseY);
    for (let i = 0; i < coils * 2; i++) {
      const cy = baseY - (i + 1) * coilH;
      const cx = (i % 2 === 0) ? x + this.w - 4 : x + 4;
      ctx.lineTo(cx, cy);
    }
    ctx.stroke();
    // Base
    ctx.fillStyle = '#E65100';
    ctx.beginPath(); ctx.roundRect(x, baseY - 5, this.w, 5, 2); ctx.fill();
    // Top pad (bounces with spring)
    ctx.fillStyle = '#FFB300';
    ctx.shadowColor = '#FF6F00'; ctx.shadowBlur = this._bounce > 0 ? 12 : 0;
    ctx.beginPath(); ctx.roundRect(x + 3, baseY - h, this.w - 6, 8, 3); ctx.fill();
    ctx.shadowBlur = 0;
    ctx.restore();
  }
}

// ─────────────────────────────────────────────────────────────
// CHECKPOINT FLAG — mid-level save point
// ─────────────────────────────────────────────────────────────
class CheckpointFlag {
  constructor(worldX, groundY) {
    this.worldX    = worldX;
    this.groundY   = groundY;
    this.sx        = 0;
    this.activated = false;
    this._age      = 0;
  }

  updateScreen(camOffsetX) { this.sx = this.worldX - camOffsetX; }
  isVisible(canvasW, k = 1) { return this.sx + 58 * k > 0 && this.sx - 10 * k < canvasW; }

  check(player) {
    if (this.activated) return false;
    const dist = Math.abs(this.sx - (player.screenX + player.w / 2));
    if (dist < 55) { this.activated = true; return true; }
    return false;
  }

  draw(ctx, groundY, sprites, k = 1) {
    this._age++;
    const x = this.sx, h = 102 * k;
    const banner = sprites?.['goal-banner'];
    const saved = this.activated;
    const motion = typeof window === 'undefined' || !window.REDUCED_MOTION;
    ctx.save();
    ctx.translate(x, groundY);

    if (saved) {
      const pulse = motion ? 0.23 + 0.08 * Math.sin(this._age * 0.2) : 0.23;
      const glow = ctx.createRadialGradient(14 * k, -h * 0.54, 0, 14 * k, -h * 0.54, 40 * k);
      glow.addColorStop(0, `rgba(39,221,104,${pulse})`);
      glow.addColorStop(1, 'rgba(39,221,104,0)');
      ctx.fillStyle = glow;
      ctx.fillRect(-26 * k, -h * 0.54 - 40 * k, 80 * k, 80 * k);
    }

    if (artReady(banner)) {
      // Use the same bamboo-and-rice banner as the finish, at checkpoint scale.
      const w = h * banner.naturalWidth / banner.naturalHeight;
      ctx.save();
      if (motion) ctx.scale(1 + Math.sin(this._age * 0.08) * 0.04, 1);
      ctx.drawImage(banner, -w * 0.12, -h, w, h);
      ctx.restore();
    } else {
      // Keep the banner silhouette and colours while the artwork loads.
      ctx.fillStyle = '#73451d';
      ctx.fillRect(-2 * k, -h, 4 * k, h);
      ctx.fillStyle = '#a93922';
      ctx.fillRect(2 * k, -h * 0.94, 31 * k, h * 0.7);
      ctx.fillStyle = '#fff0c5';
      ctx.fillRect(2 * k, -h * 0.76, 31 * k, h * 0.33);
    }

    // A green tick confirms a saved checkpoint without relying on colour alone.
    if (saved) {
      const cx = 33 * k, cy = -h * 0.28;
      ctx.fillStyle = '#235f36';
      ctx.strokeStyle = '#fff5ca'; ctx.lineWidth = 2 * k;
      ctx.beginPath(); ctx.arc(cx, cy, 9 * k, 0, Math.PI * 2); ctx.fill(); ctx.stroke();
      ctx.strokeStyle = '#fff5ca';
      ctx.lineCap = 'round'; ctx.lineJoin = 'round';
      ctx.beginPath();
      ctx.moveTo(cx - 4 * k, cy);
      ctx.lineTo(cx - k, cy + 3 * k);
      ctx.lineTo(cx + 4 * k, cy - 3 * k);
      ctx.stroke();
    }
    ctx.restore();
  }
}

// ─────────────────────────────────────────────────────────────
// PARTICLE SYSTEM (coins, stomps, boost)
// ─────────────────────────────────────────────────────────────
class RunnerParticle {
  constructor(x, y, text, color = '#FFD700', vy = -3, vx = 0, size = 18) {
    this.x     = x;
    this.y     = y;
    this.text  = text;
    this.color = color;
    this.size  = size;
    this.vy    = vy + (Math.random() - 0.5) * 2;
    this.vx    = vx + (Math.random() - 0.5) * 3;
    this.age   = 0;
    this.maxAge = 44;
    this.scale = 0.5;
  }
  update(dt = 1 / 60) {
    this.x    += this.vx;
    this.y    += this.vy;
    this.vy   += 0.12;
    this.age++;
    this.scale = Math.min(1.3, this.scale + 0.08);
  }
  draw(ctx) {
    // Hold, then fade. Fading from frame zero — what this did before — meant
    // the text was already half transparent by the time the eye found it.
    const t = this.age / this.maxAge;
    const alpha = t < 0.6 ? 1 : 1 - (t - 0.6) / 0.4;
    ctx.save();
    ctx.globalAlpha = Math.max(0, alpha);
    ctx.translate(this.x, this.y);
    ctx.scale(this.scale, this.scale);
    const face = /^[a-z-]+$/.test(this.text) ? 'Andika' : 'Nunito';
    ctx.font        = `700 ${this.size}px "${face}", system-ui`;
    ctx.textAlign   = 'center';
    ctx.textBaseline = 'middle';
    ctx.lineJoin    = 'round';
    ctx.strokeStyle = 'rgba(0,0,0,0.8)';
    ctx.lineWidth   = this.size * 0.22;
    ctx.strokeText(this.text, 0, 0);
    ctx.fillStyle   = this.color;
    ctx.fillText(this.text, 0, 0);
    ctx.restore();
  }
  isDead() { return this.age >= this.maxAge; }
}

// ─────────────────────────────────────────────────────────────
// SHOCKWAVE RING  (Phase 7)
// Expanding ground ring spawned on hard landing (landSquash===10)
// and ground-pound impact.  Radiates outward and fades.
// ─────────────────────────────────────────────────────────────
class ShockwaveRing {
  /**
   * @param {number} x      centre X (player feet mid-point)
   * @param {number} y      centre Y (ground level / feet)
   * @param {string} color  ring tint ('rgba(255,160,0,…)' for normal land,
   *                                   '#FF4500' for ground-pound)
   */
  constructor(x, y, color = 'rgba(255,180,80,1)') {
    this.x      = x;
    this.y      = y;
    this.color  = color;
    this.radius = 4;   // starts small, grows outward
    this.life   = 1.0;
    this.scaleY = 0.25; // flattened so it hugs the ground plane
  }
  update() {
    this.radius += 6;
    this.life   -= 0.05; // ~20-frame life
  }
  draw(ctx) {
    if (this.life <= 0) return;
    ctx.save();
    ctx.globalAlpha = Math.max(0, this.life) * 0.65;
    ctx.strokeStyle = this.color;
    ctx.lineWidth   = 2 + this.life * 3;
    ctx.shadowColor = this.color;
    ctx.shadowBlur  = 12 * this.life;
    // Scale vertically so the ring looks like an ellipse lying on the ground
    ctx.translate(this.x, this.y);
    ctx.scale(1, this.scaleY);
    ctx.beginPath();
    ctx.arc(0, 0, this.radius, 0, Math.PI * 2);
    ctx.stroke();
    ctx.restore();
  }
  isDead() { return this.life <= 0; }
}

// ─────────────────────────────────────────────────────────────
// DUST PARTICLE — running puffs and landing cloud
// ─────────────────────────────────────────────────────────────
class DustParticle {
  constructor(x, y) {
    this.x    = x + (Math.random() - 0.5) * 16;
    this.y    = y;
    this.vx   = (Math.random() - 0.5) * 2.2;
    this.vy   = -Math.random() * 1.4 - 0.4;
    this.r    = Math.random() * 4 + 2;
    this.life = 0.65 + Math.random() * 0.35;
  }
  update(dt = 1 / 60) {
    this.x    += this.vx;
    this.y    += this.vy;
    this.vy   += 0.1;
    this.life -= 0.055;
    this.r    *= 0.93;
  }
  draw(ctx) {
    ctx.save();
    ctx.globalAlpha = Math.max(0, this.life) * 0.5;
    ctx.fillStyle   = '#d4b483';
    ctx.beginPath();
    ctx.arc(this.x, this.y, Math.max(0.5, this.r), 0, Math.PI * 2);
    ctx.fill();
    ctx.restore();
  }
  isDead() { return this.life <= 0; }
}

// ─────────────────────────────────────────────────────────────
// Shared predicates for in-place list pruning.
// These live at module scope on purpose: an inline arrow would allocate a
// fresh closure on every frame, which is most of what compacting in place
// was meant to avoid.
// ─────────────────────────────────────────────────────────────
const NOT_GONE  = e => !e.isGone();
const NOT_DEAD  = e => !e.isDead();
const COLLECTED = c => c.collected;

// ─────────────────────────────────────────────────────────────
// LEVEL GENERATOR
// Produces platform, coin, minion, flag, moving platforms,
// question blocks, power-ups, and flying enemies for a stage.
// ─────────────────────────────────────────────────────────────
function generateRunnerLevel(stageData, canvasH, sprites) {
  const layouts = (typeof window !== 'undefined' && window.STAGE_LAYOUTS) || {};
  if (layouts[stageData.id]) return buildAuthoredLevel(layouts[stageData.id], stageData, canvasH, sprites);
  const groundY    = canvasH - groundHeight(canvasH);
  const journey = stageData.journey;
  const words = stageData.words.slice(0, journey?.words || R_WORDS_PER_STAGE);
  // Difficulty 0-5 by WORLD (stage ids now run 1-30; using them raw
  // flooded early worlds with late-game enemies, speeds and bombs)
  const difficulty = journey?.terrain ?? Math.min(5, (stageData.world || stageData.id) - 1);
  // Per-world mini-dino art when available; generic minion otherwise
  const minionSp   = sprites && (sprites[`mini-w${stageData.world}`] ||
                                 sprites['dino-minion'] || sprites['minion-dino']);
  const flyingSp   = sprites && sprites['flying-enemy'];
  const springSp   = sprites && sprites['spring-pad'];
  const shellSp      = sprites && sprites['shell-dino'];
  const shellShellSp = sprites && sprites['shell-dino-shell'];
  const spinySp      = sprites && sprites['spiny-dino'];
  const bombSp       = sprites && sprites['bomb-minion'];
  const minionSize = Math.max(110, Math.round(canvasH * 0.28));
  const items      = {
    platforms: [], coins: [], minions: [], flag: null,
    movingPlatforms: [], questionBlocks: [], powerUps: [], flyingEnemies: [],
    springs: [], checkpoint: null,
    shellDinos: [], spinyDinos: [], bombMinions: [],
  };

  let wx = 800; // start X (safe spawn zone)

  words.forEach((word, wIdx) => {
    const elevated    = wIdx % 2 === 1;
    const movingPlat  = difficulty >= 2 && wIdx % 3 === 2; // use moving platform
    const platformH   = elevated ? groundY - (journey?.elevation || 100) - (difficulty * 8) : groundY;
    const coinY       = platformH - Math.round(canvasH * 0.22);
    const platW       = word.phonemes.length * 82 + 60;
    const style       = (wIdx + difficulty) % 3 === 2 ? 'dojo' : 'rice';

    if (elevated) {
      if (movingPlat) {
        // Moving platform: horizontal on even, vertical on odd within moving
        const moveType = wIdx % 2 === 0 ? 'h' : 'v';
        items.movingPlatforms.push(new MovingPlatform(wx - 30, platformH - 20, platW, style, moveType, 55));
      } else {
        const plat = new RunnerPlatform(wx - 30, platformH - 20, platW, style);
        // World mechanics: W2 bamboo cracks underfoot (every other one,
        // so young players are never forced onto a crumbling path);
        // W5 mountain terraces are icy and slippery.
        const world = stageData.world || 1;
        if (world === 2 && (stageData.local || 1) >= 2 && wIdx % 4 === 1) plat.fragile = true;
        if (world === 5 && (stageData.local || 1) >= 2) plat.icy = true;
        items.platforms.push(plat);
      }
    }

    // Question blocks — placed above some ground sections
    if (wIdx % 3 === 1) {
      const blockX = wx + Math.floor(word.phonemes.length / 2) * 82;
      const blockY = elevated ? platformH - 100 : groundY - Math.round(canvasH * 0.42);
      const rewardType = wIdx % 6 === 1 ? 'powerup' : 'coin';
      items.questionBlocks.push(new QuestionBlock(blockX, blockY, rewardType));
    }

    // Phoneme coins. Sight words (the, was, said…) are irregular, so
    // they become ONE whole-word coin — recognised on sight rather than
    // sounded out letter-by-letter (matches how the boss battle treats them).
    runnerCoinTiles(word).forEach(tile => {
      const coin = new PhonemeCoin(
        wx + tile.phIdx * 82, coinY, tile.phoneme, wIdx, tile.phIdx, word.hint, word.word,
      );
      Object.assign(coin, tile);
      items.coins.push(coin);
    });

    // Enemies — type mix scales with stage difficulty
    if (wIdx > 0) {
      const mx = wx + word.phonemes.length * 40;
      if (wIdx % (journey?.enemyEvery || 2) === 0) {
        // Stage 3+: mix in shell dinos on some sections
        if (difficulty >= 2 && wIdx % 4 === 2) {
          items.shellDinos.push(new ShellDino(mx, groundY, shellSp, Math.round(minionSize * 0.65), shellShellSp));
        } else {
          const minion = new MinionDino(
            mx, groundY,
            elevated ? (items.platforms[items.platforms.length - 1] ||
                        items.movingPlatforms[items.movingPlatforms.length - 1]) : null,
            minionSp, minionSize,
          );
          if (difficulty >= 3 && wIdx % 4 === 2) minion.armor = 1;
          items.minions.push(minion);
        }
      }
      // Stage 4+: spiny dino on odd sections
      if (difficulty >= 3 && wIdx % 3 === 1 && wIdx > 1) {
        items.spinyDinos.push(new SpinyDino(mx + 120, groundY, spinySp));
      }
    }

    // Stage 5+: bomb minions fly in from ahead
    if (difficulty >= 4 && wIdx % 3 === 0 && wIdx > 0) {
      const bombX = wx + platW + 350;
      const bombY = groundY - Math.round(canvasH * 0.40);
      items.bombMinions.push(new BombMinion(bombX, bombY, 4.5 + difficulty * 0.3, bombSp));
    }

    // Flying enemies in stage 2+, every 3 word sections
    if (difficulty >= 1 && wIdx % 3 === 2) {
      const flyX = wx + platW / 2;
      const flyY = elevated ? platformH - 80 : groundY - Math.round(canvasH * 0.38);
      items.flyingEnemies.push(new FlyingEnemy(flyX, flyY, flyingSp));
    }

    // Spring pads in stage 3+ (before elevated word clusters)
    if (difficulty >= 2 && wIdx % 3 === 1 && wIdx > 0) {
      items.springs.push(new SpringPad(wx - 70, groundY, springSp));
    }

    // Checkpoint at mid-level (after the 3rd word)
    if (wIdx === Math.floor(words.length / 2)) {
      items.checkpoint = new CheckpointFlag(wx - 80, groundY);
    }

    // Extra bridge platform in higher stages
    if (difficulty >= 2 && elevated) {
      const bridgeX = wx + platW + 60;
      items.platforms.push(new RunnerPlatform(bridgeX, platformH, 70, 'dojo'));
    }

    wx += platW + (journey?.restGap || 200) + difficulty * 20;
  });

  // End flag
  items.flag = new EndFlag(wx + 200, groundY);
  items.totalWidth = wx + 600;

  return items;
}

// ─────────────────────────────────────────────────────────────
// AUTHORED LEVEL BUILDER
// Turns a handcrafted layout (js/levels/stageLayouts.js) into the
// same item lists the generator returns, then places the stage's
// words into the layout's word slots.
// ─────────────────────────────────────────────────────────────
// The same stage skill is practised once more without awarding mastery.
function makeSoundGateQuestion(stage, data) {
  const skill = stage.activities?.[0];
  const words = skill === 'syllable-split' ? stage.words.filter(w => w.chunkWord && !w.compound)
    : skill === 'compound-split' ? stage.words.filter(w => w.compound)
      : skill === 'sight-word' ? stage.words.filter(w => w.sight) : stage.words;
  if (!words?.length) return null;
  const ordered = words.slice(stage.id % words.length).concat(words.slice(0, stage.id % words.length));
  const display = text => String(text).replaceAll('_', '-');
  const choices = (target, answer, wrong, prompt, voice, hint, sounds = []) => {
    if (!answer || !wrong || answer === wrong) return null;
    const correct = stage.id % 2;
    return { target: target.word, labels: correct ? [wrong, answer] : [answer, wrong],
      correct, prompt, voice, hint, sounds, skill };
  };
  const index = (len, s) => s === 'first' ? 0 : s === 'last' ? len - 1 : Math.floor(len / 2);
  const rime = word => word.slice(Math.max(0, word.search(/[aeiou]/)));
  for (const word of ordered) {
    const another = ordered.find(w => w.word !== word.word);
    if (!another) continue;
    if (['first', 'middle', 'last'].includes(skill)) {
      const place = w => {
        const tiles = data.getRunnerCoinTiles(w);
        return tiles[index(tiles.length, skill)];
      };
      const tile = place(word);
      const other = ordered.find(w => place(w)?.label !== tile?.label && place(w)?.sound !== tile?.sound);
      if (tile && other) return choices(word, display(tile.label), display(place(other).label),
        `Find the ${skill} sound.`, `What is the ${skill} sound in ${word.word}?`,
        `Say it slowly. Listen to the ${skill} sound.`);
    } else if (skill === 'rhyme') {
      const yes = ordered.find(w => w !== word && rime(w.word) === rime(word.word));
      const no = ordered.find(w => rime(w.word) !== rime(word.word));
      if (yes && no) return choices(yes, yes.word, no.word, 'Which word rhymes?',
        `Which word rhymes with ${word.word}?`, 'Say both words. Listen to the ends.');
    } else if (skill === 'vowel-pattern') {
      const spelling = word.vowelPattern?.text;
      if (!spelling) continue;
      const no = ordered.find(w => w.vowelPattern?.text && w.vowelPattern.text !== spelling);
      const alternative = no?.vowelPattern.text || (spelling === 'a_e' ? 'i_e' : 'a_e');
      return choices(word, display(spelling), display(alternative),
        `Find the vowel spelling in ${word.word}.`, `Which letters make the vowel sound in ${word.word}?`,
        'Look for the letters that work together in the word.');
    } else if (skill === 'syllable-split') {
      const beats = word.phonemes.length;
      return choices(word, `${beats} syllables`, `${beats === 2 ? 3 : 2} syllables`,
        'Count the syllables.', `How many syllables in ${word.word}?`, 'Clap once for each beat you hear.');
    } else if (skill === 'compound-split') {
      return choices(word, word.phonemes.join(' + '), another.phonemes.join(' + '),
        'Find the two smaller words.', `Which two smaller words make ${word.word}?`,
        'Listen for a whole word at the start and another at the end.');
    } else if (skill === 'segment-it') {
      const tiles = w => data.getRunnerCoinTiles(w).map(t => display(t.label)).join(' · ');
      return choices(word, tiles(word), tiles(another), 'Find the separate sounds.',
        `Which sign shows the sounds in ${word.word}?`, 'Say the word slowly, one sound at a time.');
    } else if (skill === 'sight-word') {
      return choices(word, word.word, another.word, 'Find the word Giri says.',
        `Which gate says ${word.word}?`, 'Look closely at the whole word.');
    } else {
      return choices(word, word.word, another.word, 'Blend the sounds.',
        '', 'Say the sounds together, without stopping.', data.soundsOf(word));
    }
  }
  return null;
}

function buildAuthoredLevel(layout, stageData, canvasH, sprites) {
  const groundY = canvasH - groundHeight(canvasH);
  // Layouts are written at a 520px-tall screen. Riku, the dinos and the
  // physics all scale with height, so scaling the layout too makes a stage
  // play the same on every screen.
  const k = canvasH / 520;
  const SCALED = new Set(['x', 'w', 'up', 'from', 'to', 'on', 'flag', 'checkpoint', 'length', 'x0', 'x1', 'revealUp']);
  const scale = v => (Array.isArray(v) ? v.map(scale)
    : v && typeof v === 'object'
      ? Object.fromEntries(Object.entries(v).map(([key, val]) =>
        [key, typeof val === 'number' && SCALED.has(key) ? Math.round(val * k) : scale(val)]))
      : v);
  layout = scale(layout);
  // Middle of Riku's visible body when he stands (body is the lower half
  // of a 0.32H-tall box, so its middle is 0.08H above his feet).
  const standMid = Math.round(canvasH * 0.08);
  const sp = key => (sprites && sprites[key]) || null;
  const minionSp = sp(`mini-w${stageData.world}`) || sp('dino-minion') || sp('minion-dino');
  const minionSize = Math.round(canvasH * 0.28);
  const items = {
    platforms: [], coins: [], minions: [], flag: null,
    movingPlatforms: [], questionBlocks: [], powerUps: [], flyingEnemies: [],
    springs: [], checkpoint: null,
    shellDinos: [], spinyDinos: [], bombMinions: [],
    pits: (layout.pits || []).map(p => ({ ...p })),
    terrain: (layout.terrain || []).map((t, layoutId) => ({ ...t, layoutId })),
    // Thorny branches hanging from above: pass under them by NOT jumping.
    thorns: (layout.thorns || []).map(t => ({ up: 0, ...t })),
  };
  // Enemies stand on the ground line, or on top of raised terrain (`on`).
  const base = e => groundY - (e.on || 0);
  const patrol = (enemy, e, size) => {
    if (e.from != null) enemy._patrolMin = e.from;
    if (e.to != null) enemy._patrolMax = e.to - size;
    return enemy;
  };

  for (const p of layout.platforms || []) {
    const style = p.fragile && stageData.world === 6 ? 'basalt' : (p.style || 'rice');
    const plat = new RunnerPlatform(p.x, groundY - p.up, p.w, style);
    plat.h = Math.round(plat.h * k);
    // A bridge that is not there yet: the giant bamboo it is made of
    // still stands. Cutting the stalk fells it into place (see _fell).
    if (p.felled) { plat.felled = true; plat.hidden = true; plat.broken = true; }
    plat.fragile = !!p.fragile;
    // Ruins stone keeps its stone texture as cracks appear; the alternate
    // cracked sprite depicts bamboo, not masonry.
    plat.stoneFragile = plat.fragile && stageData.world === 4;
    plat.icy = !!p.icy;
    if (p.trailStep != null) plat.trailStep = p.trailStep;
    items.platforms.push(plat);
  }
  for (const r of layout.rafts || []) {
    const amp = (r.to - r.from) / 2;
    // phase -π/2 puts the raft at `from`, the near bank, when the level starts
    items.movingPlatforms.push(new MovingPlatform(
      r.from + amp, groundY - r.up, r.w, stageData.world === 6 ? 'basalt' : 'dojo', 'h', amp, r.speed || 0.018, -Math.PI / 2));
  }
  for (const l of layout.lifts || []) {
    const amp = (l.to - l.from) / 2;
    // phase +π/2 starts a lift at the bottom of its run
    items.movingPlatforms.push(new MovingPlatform(
      l.x, groundY - (l.from + amp), l.w, 'dojo', 'v', amp, l.speed || 0.016, Math.PI / 2));
  }
  for (const s of layout.springs || []) {
    const spring = new SpringPad(s.x, base(s), sp('spring-pad'), s.w || Math.round(84 * k));
    spring.h = Math.round(spring.h * k);
    items.springs.push(spring);
  }

  // Spread n coins evenly along a slot's polyline.
  const along = (pts, t) => {
    if (pts.length === 1) return pts[0];
    const seg = Math.min(pts.length - 2, Math.floor(t * (pts.length - 1)));
    const u = t * (pts.length - 1) - seg;
    const a = pts[seg], b = pts[seg + 1];
    return { x: a.x + (b.x - a.x) * u, up: a.up + (b.up - a.up) * u };
  };
  const words = stageData.words.slice(0, layout.words.length);
  words.forEach((word, wIdx) => {
    const pts = layout.words[wIdx];
    const tiles = runnerCoinTiles(word);
    tiles.forEach(tile => {
      const pos = along(pts, tiles.length === 1 ? 0.5 : tile.phIdx / (tiles.length - 1));
      const coin = new PhonemeCoin(
        Math.round(pos.x), Math.round(groundY - standMid - pos.up), tile.phoneme, wIdx, tile.phIdx, word.hint, word.word);
      Object.assign(coin, tile);
      coin.r = Math.round(R_COIN_R * k); // the same size against Riku on any screen
      items.coins.push(coin);
    });
  });

  for (const m of layout.minions || []) {
    items.minions.push(patrol(new MinionDino(m.x, base(m), null, minionSp, minionSize), m, minionSize));
  }
  for (const m of layout.shells || []) {
    const size = Math.round(minionSize * 0.65);
    items.shellDinos.push(patrol(new ShellDino(m.x, base(m), sp('shell-dino'), size, sp('shell-dino-shell')), m, size));
  }
  for (const m of layout.spinies || []) {
    const size = Math.round(68 * k);
    items.spinyDinos.push(patrol(new SpinyDino(m.x, base(m), sp('spiny-dino'), size), m, size));
  }
  for (const m of layout.flyers || []) {
    const e = new FlyingEnemy(m.x, groundY - m.up, sp('flying-enemy'));
    e.w = Math.round(e.w * k); e.h = Math.round(e.h * k);
    e._bobAmplitude *= k;
    items.flyingEnemies.push(patrol(e, m, e.w));
  }
  for (const b of layout.blocks || []) {
    const y = b.up != null ? groundY - b.up : groundY - Math.round(canvasH * 0.42);
    const block = new QuestionBlock(b.x, y, b.reward || 'coin');
    block.w = block.h = Math.round(block.w * k);
    items.questionBlocks.push(block);
  }
  if (layout.checkpoint) items.checkpoint = new CheckpointFlag(layout.checkpoint, groundY);
  items.flag = new EndFlag(layout.flag, groundY);
  items.soundGate = !stageData.isBoss ? layout.soundGate : null;
  items.soundFork = layout.soundFork ?? null;
  items.totalWidth = layout.length;
  items.secret = layout.secret ? { ...layout.secret } : null;
  items.chambers = (layout.chambers || []).map(c => ({ ...c }));
  items.bossGate = !!layout.bossGate;
  items.giri = !!layout.giri;
  // Walkers and flyers cover ground at the same pace against Riku's run
  // (which is k-scaled) on any screen, so a timing that works works everywhere.
  for (const list of [items.minions, items.shellDinos, items.spinyDinos, items.flyingEnemies]) {
    for (const e of list) e.vx *= k;
  }
  for (const e of items.shellDinos) e._walk = 1.0 * k; // speed after leaving the shell
  for (const mp of items.movingPlatforms) mp.h = Math.round(mp.h * k);
  return items;
}

// ─────────────────────────────────────────────────────────────
// RUNNER ENGINE — main class
// ─────────────────────────────────────────────────────────────
// Stable per-kind slots survive the live arrays' removal of defeated enemies.
const RUNNER_ENEMY_GROUPS = ['minions', 'shellDinos', 'spinyDinos', 'bombMinions', 'flyingEnemies'];

class RunnerEngine {
  get _tip() { return this._currentTip; }
  set _tip(tip) {
    this._currentTip = tip;
    if (tip?.text && !tip.quiet) this.audio?.speakCue?.(tip.text.replace('+1', 'one extra').replace('+500', 'five hundred points'));
  }

  // Expand the visible world on a tall phone. Physics and controls stay at
  // their original scale. The camera and rendering share the same bounds.
  get _worldScale() { return Math.max(0.65, Math.min(1, 1.45 * this.W / this.H)); }
  get _viewWidth() { return this.W / this._worldScale; }

  constructor(canvas, stageData, sprites, audio, logicalW, logicalH, spriteSheets, progress = null) {
    this.canvas     = canvas;
    this.ctx        = canvas.getContext('2d');
    this.stage      = stageData;
    this.sprites    = sprites || {};
    this.spriteSheets = spriteSheets || {};
    const sp = this.sprites;
    // Platform art by style. rice → bamboo poles, dojo → temple stone; the
    // old portrait tiles stay as a fallback while the new strips load.
    sp.tiles = sp.tiles || {
      rice: sp['platform-bamboo'] || null,
      dojo: sp['platform-stone'] || null,
      riceOld: sp['tile-rice'] || null,
      dojoOld: sp['tile-dojo'] || null,
      cracked: sp['platform-cracked'] || null,
      raftArt: sp['raft'] || null,
      raft: sp['platform-bamboo'] || null,
      bamboo: sp['bamboo-fallen'] || null,
      giri: sp['riceball-step'] || null,
    };
    this.audio      = audio;
    this.progress   = progress;

    const W = logicalW || canvas.clientWidth  || 480;
    const H = logicalH || canvas.clientHeight || 700;
    this.W  = W;
    this.H  = H;
    this._builtH = H;   // the height the level was laid out for

    this.groundH   = groundHeight(H);
    this.groundY   = H - this.groundH;
    this.camOffset = 0;

    const level           = generateRunnerLevel(stageData, H, sprites);
    this.platforms        = level.platforms;
    // A second route on replays only. All ledges are one-way, with
    // ordinary ground below. The original coins and lesson stay intact.
    if (stageData.id % 5 === 1 && progress?.getStage?.(stageData.id)?.completedAt) {
      const k = H / 520, world = stageData.world;
      this._sky = { lit: 0, won: false, last: -1, jumps: 0 };
      const heights = [[138,196,164], [103,164,143], [110,185,137],
        [117,164,199], [110,128,140], [107,176,134]][world - 1];
      heights.forEach((up, i) => {
        const ledge = new RunnerPlatform((300 + i * 211) * k, this.groundY - up * k,
          (world === 5 ? 190 : 160) * k, world === 1 ? 'rice' : 'dojo');
        ledge.h *= k;
        ledge.skyStep = i;
        ledge.icy = world === 5 && i !== 2;
        ledge.fragile = world === 4 && i !== 2;
        ledge.stoneFragile = ledge.fragile;
        this.platforms.push(ledge);
      });
    }
    this.movingPlatforms  = level.movingPlatforms;
    this.questionBlocks   = level.questionBlocks;
    this.powerUps         = level.powerUps;     // items spawned at runtime
    this.flyingEnemies    = level.flyingEnemies;
    this.springs          = level.springs;
    this.checkpoint       = level.checkpoint;
    this.secret           = level.secret || null;     // a hidden room's floor span
    this.secretFound      = false;
    this.chambers         = level.chambers || [];
    this._bossGate        = !!level.bossGate;          // boss arrives in-world
    this._giriOn          = !!level.giri && (typeof Settings === 'undefined' || Settings.giri());
    this._bambooPush      = 0;
    this._cutBambooIds = new Set();
    const challenge = level.soundGate && typeof PHONICS_DATA !== 'undefined'
      && makeSoundGateQuestion(stageData, PHONICS_DATA);
    this.soundGate = challenge ? { ...challenge, x: level.soundGate.x, state: 'approach', misses: 0 } : null;
    this._gateAudioSeq = 0;
    this.soundFork = level.soundFork ? {
      ...level.soundFork, modelHeard: false, clueHeard: false, choice: null,
      revealed: false, revealAt: 0,
    } : null;
    this._checkpointWorldX = null;  // set when checkpoint is activated
    this._startWorldX = null;       // set once the player exists
    this.coins            = level.coins;
    this.minions          = level.minions;
    this.shellDinos       = level.shellDinos  || [];
    this.spinyDinos       = level.spinyDinos  || [];
    this.bombMinions      = level.bombMinions || [];
    for (const key of RUNNER_ENEMY_GROUPS) {
      this[key].forEach((enemy, slot) => { enemy._runSlot = slot; });
    }
    this.flag             = level.flag;
    this.levelW           = level.totalWidth;
    this.pits             = level.pits || [];
    this.thorns           = level.thorns || [];
    this.pitFalls         = 0;

    this.player    = new RunnerPlayer(this.groundY, W, H, sprites, this.spriteSheets);
    // The opening has authored coordinates. A width-based spawn could
    // overlap the first coins on a wide phone before the child even moves.
    if (stageData.id === 1) this.player.worldX = Math.round(72 * this.player.k);
    this.player.pits = this.pits;
    this.player.trailControls = !!stageData.world && stageData.id >= 1 && stageData.id <= 30;
    this.terrain = level.terrain || [];
    this.player.terrain = this.terrain;
    this._equippedEffects = this.progress?.getEquippedEffects?.() || {};
    if (this._equippedEffects.runnerDoubleJump) this.player.canDoubleJump = true;

    this.keys = { right: false, left: false, jump: false };
    this._bindInput();

    this.collectedPhonemes = [];
    this.collectedCoinIds  = new Set();
    this.completedWords    = [];
    this.particles         = [];
    this.timeLeft          = 120;
    // Relaxed Mode promises "no time pressure" — that must include the
    // runner, not just the battle. Timer neither ticks nor displays.
    // (Unset means ON, as the menu button and the battles have always shown.)
    this._relaxedMode      = Settings.relaxed();

    // Equipped shop items render in-game so purchases feel real:
    // hat on Riku's head, companion trailing behind, sword icon in HUD.
    const _eq = this.progress?.getEquipped?.() || {};
    this._gear = _eq;
    this._hatSprite   = (_eq.hat   && _eq.hat   !== 'hat-none')     ? this.sprites[`item-${_eq.hat}`]   : null;
    this._compSprite  = (_eq.comp  && _eq.comp  !== 'comp-none')    ? this.sprites[`item-${_eq.comp}`]  : null;
    this._swordSprite = (_eq.sword && _eq.sword !== 'sword-basic')  ? this.sprites[`item-${_eq.sword}`] : null;
    this._timeTick         = 0;

    // Score, lives, combo stomp
    this.score      = 0;
    this.lives      = 3;
    this._startWorldX = this.player?.worldX ?? Math.round(this.W * 0.12);
    this._stompCombo = 0;
    this._stompComboTimer = 0;
    this._screenShake = 0;   // frames of screen shake remaining
    this._hitStop = 0;       // frames frozen after an impact
    this._hurtFlash = 0;     // red vignette pulse when the player is hit

    // Parallax layers
    this._bgOffset1 = 0;
    this._bgOffset2 = 0;
    this._bgOffset3 = 0;
    this._age       = 0;

    this.done    = false;
    this.outcome = null;
    this._paused = false;
    this.dustParticles   = [];
    this._shockwaveRings = [];   // Phase 7: ground rings on landing / ground-pound
    this.fx = new ParticleSystem();
    this._dpadAbort = null;
  }

  // ── Bind D-pad button elements (called by SlashGame after creating runner) ──
  bindDpad(leftBtn, rightBtn, jumpBtn, slashBtn = null) {
    // Abort any previous set of d-pad listeners before adding new ones
    if (this._dpadAbort) this._dpadAbort.abort();
    this._dpadAbort = new AbortController();
    const sig = { signal: this._dpadAbort.signal };

    const hold = (btn, key) => {
      const start = () => { if (this._paused) return; this.keys[key] = true;  btn.classList.add('held'); };
      const end   = () => { this.keys[key] = false; btn.classList.remove('held'); };
      btn.addEventListener('touchstart', (e) => { e.preventDefault(); start(); }, { passive: false, signal: this._dpadAbort.signal });
      btn.addEventListener('touchend',   (e) => { e.preventDefault(); end(); },   sig);
      btn.addEventListener('touchcancel', end, sig);
      btn.addEventListener('mousedown',  start, sig);
      btn.addEventListener('mouseup',    end,   sig);
      btn.addEventListener('mouseleave', end,   sig);
    };
    hold(leftBtn,  'left');
    hold(rightBtn, 'right');
    // Jump: variable height — press to jump, release to cut
    const doJump  = (e) => { e.preventDefault(); if (this._paused) return; this.player.jump(this.audio); jumpBtn.classList.add('held'); };
    const endJump = (e) => { e.preventDefault(); this.player.releaseJump(); jumpBtn.classList.remove('held'); };
    jumpBtn.addEventListener('touchstart', doJump,  { passive: false, signal: this._dpadAbort.signal });
    jumpBtn.addEventListener('touchend',   endJump, { passive: false, signal: this._dpadAbort.signal });
    jumpBtn.addEventListener('touchcancel', endJump, sig);
    jumpBtn.addEventListener('mousedown',  doJump,  sig);
    jumpBtn.addEventListener('mouseup',    endJump, sig);
    if (slashBtn) {
      const doSlash = (e) => { e.preventDefault(); if (this._paused) return; this.player.slash(this.audio); slashBtn.classList.add('held'); };
      const endSlash = () => slashBtn.classList.remove('held');
      slashBtn.addEventListener('touchstart', doSlash, { passive: false, signal: this._dpadAbort.signal });
      slashBtn.addEventListener('touchend',   endSlash, sig);
      slashBtn.addEventListener('touchcancel', endSlash, sig);
      slashBtn.addEventListener('mousedown',  doSlash, sig);
      slashBtn.addEventListener('mouseup',    endSlash, sig);
    }
  }

  // ── Keyboard input ────────────────────────────────────────────
  _bindInput() {
    // Keys come from the shared map (js/core/input.js).
    const act = (e) => Input.actionOf(e.code);
    this._kd = (e) => {
      if (e.defaultPrevented || e.target?.closest?.('button, input, select, textarea, a')) return;
      const a = act(e);
      if (!a) return;
      e.preventDefault();
      if (a === 'pause') { if (!e.repeat) this._togglePause(); return; }
      if (this._paused) return; // swallow all other input while paused
      if (a === 'jump' && !e.repeat) this.player.jump(this.audio);
      if (a === 'down' && !e.repeat) this.player.groundPound();
      if (a === 'slash' && !e.repeat) this.player.slash(this.audio);
      if (a === 'right') this.keys.right = true;
      if (a === 'left')  this.keys.left  = true;
    };
    this._ku = (e) => {
      const a = act(e);
      if (a === 'jump')  this.player.releaseJump();  // variable jump
      if (a === 'right') this.keys.right = false;
      if (a === 'left')  this.keys.left  = false;
    };
    document.addEventListener('keydown', this._kd);
    document.addEventListener('keyup',   this._ku);

    // Mobile swipe-jump: follow the finger that started on the playfield,
    // not touches[0], which may be another finger holding the D-pad.
    this._resetSwipe();
    this._swipeAbort = new AbortController();
    const sig = { signal: this._swipeAbort.signal };
    this.canvas.addEventListener('touchstart', (e) => {
      if (this._paused || this._swipeTouchId != null) return;
      const touch = e.changedTouches?.[0];
      if (!touch) return;
      this._swipeTouchId = touch.identifier;
      this._touchStartY = touch.clientY;
    }, { passive: true, signal: this._swipeAbort.signal });
    this.canvas.addEventListener('touchmove', (e) => {
      if (this._paused || this._touchStartY == null) return;
      const touch = Array.from(e.changedTouches || []).find(t => t.identifier === this._swipeTouchId);
      if (!touch) return;
      if (touch.clientY - this._touchStartY < -45) {
        this.player.jump(this.audio);
        this.audio?.sfxSwipeJump?.();
        this._swipeJumped = true;
        this._touchStartY = null;
      }
    }, { passive: true, signal: this._swipeAbort.signal });
    const finish = (e) => {
      if (this._swipeTouchId == null || !Array.from(e.changedTouches || []).some(t => t.identifier === this._swipeTouchId)) return;
      if (this._swipeJumped) this.player.releaseJump();
      this._resetSwipe();
    };
    this.canvas.addEventListener('touchend', finish, sig);
    this.canvas.addEventListener('touchcancel', finish, sig);
  }

  _resetSwipe() {
    this._swipeTouchId = null;
    this._touchStartY = null;
    this._swipeJumped = false;
  }

  destroy() {
    document.removeEventListener('keydown', this._kd);
    document.removeEventListener('keyup',   this._ku);
    if (this._dpadAbort) { this._dpadAbort.abort(); this._dpadAbort = null; }
    if (this._swipeAbort) { this._swipeAbort.abort(); this._swipeAbort = null; }
    this._gateAudioSeq++;
    this._destroyed = true;
    this.audio?.stopLearningAudio?.();
  }

  // ── Update ───────────────────────────────────────────────────
  update(dt = 1 / 60) {
    if (this.done) return;
    if (this._paused) return;
    // Hit-stop: a few frozen frames after an impact, the same technique the
    // boss fight uses. It is what makes a hit register as a hit.
    if (this._hitStop > 0) { this._hitStop--; return; }
    this._age++;
    if (this._gateIntro) { this._updateGateIntro(); return; }
    this._updateShowcase();

    // Screen shake decay
    if (this._screenShake > 0) this._screenShake--;
    if (this._hurtFlash > 0) this._hurtFlash = Math.max(0, this._hurtFlash - 0.045);
    // Stomp combo timer — reset fires exactly once when timer expires (set to -1 after)
    if (this._stompComboTimer > 0) this._stompComboTimer--;
    else if (this._stompComboTimer === 0) { this._stompCombo = 0; this._stompComboTimer = -1; }

    this.player.applyInput(this.keys, this.levelW);
    this._updateSoundGate();

    // On an upright phone, keep more of the opening choice ahead of Riku.
    const pin = this.soundFork && this.W < this.H ? .16 : R_PLAYER_SCR;
    const pinX = Math.round(this.W * pin);
    const centred = this.soundGate && ['hold', 'pick', 'bounce'].includes(this.soundGate.state);
    const desired = centred ? this.soundGate.x - this._viewWidth / 2 : this.player.worldX - pinX;
    this.camOffset = Math.max(0, Math.min(desired, this.levelW - this._viewWidth));
    this.player.screenX = this.player.worldX - this.camOffset;

    const spd = Math.abs(this.player.vx);
    this._bgOffset1 = (this._bgOffset1 + spd * 0.08) % this.W;
    this._bgOffset2 = (this._bgOffset2 + spd * 0.22) % this.W;
    this._bgOffset3 = (this._bgOffset3 + spd * 0.50) % this.W;

    // Timer
    this._timeTick++;
    if (!this._relaxedMode && !centred) {
      if (this._timeTick >= 60) { this._timeTick = 0; this.timeLeft--; }
      if (this.timeLeft <= 0) { this._end('timeout'); return; }
    }

    // Update static + moving platforms
    this.platforms.forEach(p => { p.updateFragile(); p.updateScreen(this.camOffset); });
    this.movingPlatforms.forEach(mp => {
      const beforeX = mp.worldX, beforeY = mp.worldY;
      mp.update();
      // A raft or lift carries whoever is standing on it.
      if (this.player._standingOn === mp) {
        this.player.worldX += mp.worldX - beforeX;
        this.player.y      += mp.worldY - beforeY;
      }
      mp.updateScreen(this.camOffset);
    });
    this.player.screenX = this.player.worldX - this.camOffset;

    // All platforms for physics
    const allPlat = [...this.platforms, ...this.movingPlatforms];
    const visPlat = allPlat.filter(p => p.isVisible(this._viewWidth));
    this.player.update(this.groundY, visPlat, this.audio);
    this._updateSoundFork();
    if (this._sky) this._updateSkyTrail();

    // ── Dust particles ────────────────────────────────────────
    const pFeet = this.player.y + this.player.h;
    // Landing cloud puff (landSquash set to 10 exactly this frame)
    if (this.player._landSquash === 10) {
      for (let i = 0; i < 6; i++) {
        this.dustParticles.push(new DustParticle(
          this.player.screenX + this.player.w / 2, pFeet));
      }
      // Phase 7: shockwave ring on any hard landing
      this._shockwaveRings.push(new ShockwaveRing(
        this.player.screenX + this.player.w / 2, pFeet,
        'rgba(220,170,80,1)',
      ));
    }
    // Running trail every 5 frames when moving fast enough
    if (this.player.onGround && Math.abs(this.player.vx) > 1.8 && this._age % 5 === 0) {
      this.dustParticles.push(new DustParticle(
        this.player.screenX + this.player.w / 2, pFeet));
    }

    // Hanging thorns: their tips sit just above Riku's head when he stands
    // on the surface below, so the way past is to stay still.
    for (const t of this.thorns) {
      const p = this.player;
      const tip = this._thornTipY(t);
      if (p.worldX + p.w * 0.2 < t.x + t.w && p.worldX + p.w * 0.8 > t.x && this._headY() < tip) {
        if (p._starTimer > 0 || !p.takeDamage(this.audio)) break;
        // Pushed straight down, not back: back could mean into the river.
        p.vy = Math.max(p.vy, 4 * p.k);
        p.vx = 0;
        this._hitStop = 6;
        this._screenShake = 12;
        this._hurtFlash = 1;
        this._tip = { text: t.hint || 'Ouch! Stay still under the thorns', age: 0 };
        this.particles.push(new RunnerParticle(p.screenX + p.w / 2, p.body().y - 10, '-1 \u2764', '#FF5252', -3.4, 0, 30));
        break;
      }
    }

    if (!this.player.alive) {
      this._screenShake = 20;
      // A spare life always means another try: from the checkpoint if he
      // reached it, else from the start. (The HUD shows "3 lives"; before,
      // dying ahead of the checkpoint ended the stage with lives left.)
      const practiceCheckpoint = this._relaxedMode && this.checkpoint?.activated && this._checkpointWorldX != null;
      if (this.lives > 1 || practiceCheckpoint) {
        if (this.lives > 1) this.lives--;
        this.player.hp          = 2;
        // Fully on the ground at the checkpoint, whatever he died doing:
        // mid-jump, riding a raft, sliding on ice, over a gap.
        this._setDown(this._checkpointWorldX ?? this._startWorldX);
        this.player.invincible  = 120;
        this.player._groundPoundLanded = false;
        // Clear all power-up state so bonuses don't carry over after death
        this.player.powerUp      = null;
        this.player._starTimer   = 0;
        this.player.shieldActive = false;
        this.player.canDoubleJump = !!this._equippedEffects.runnerDoubleJump;
        this.player.boostFrames  = 0;
        this._tip = { text: this._checkpointWorldX != null ? 'Back at the checkpoint' : 'Try that stretch again', age: 0 };
        return;
      }
      this._end('death');
      return;
    }

    // (After the death check: out of hearts beats out of luck.)
    // Fell into a gap: lift Riku back to the near bank. No heart is lost;
    // the retry is the cost, and the tip says what to try differently.
    if (this.player._inPit && this.player.y + this.player.h > this.groundY + this.groundH) {
      this._rescueFromPit(this.player._inPit);
      return;
    }

    // Ground pound landing: screen shake + defeat nearby enemies
    if (this.player._groundPoundLanded) {
      this.player._groundPoundLanded = false;
      this._screenShake = 18;
      if (this.audio) this.audio.sfxGroundPound();
      // Defeat ground minions within radius
      const poundX = this.player.screenX + this.player.w / 2;
      const POUND_RADIUS = 90;
      this.minions.forEach(m => {
        if (!m.defeated && Math.abs(m.sx - poundX) < POUND_RADIUS) {
          m.takeStompHit();
          m.defeat(); // ensure defeated even if armored (ground pound breaks armor)
          this._doStomp(m.sx, m.groundY);
        }
      });
      this.particles.push(new RunnerParticle(
        this.player.screenX + this.player.w / 2,
        this.player.y + this.player.h, '💥 POUND!', '#FF6F00', -3));
      // Phase 7: large shockwave ring on ground-pound impact (2 staggered rings)
      const gpFeet = this.player.y + this.player.h;
      for (let r = 0; r < 2; r++) {
        const ring = new ShockwaveRing(poundX, gpFeet, '#FF4500');
        ring.radius = 8 + r * 22;   // stagger so rings don't perfectly stack
        this._shockwaveRings.push(ring);
      }
    }

    // Question blocks — head-butt detection
    this.questionBlocks.forEach(qb => {
      qb.update();
      qb.updateScreen(this.camOffset);
      if (qb.checkHit(this.player)) {
        const reward = qb.activate();
        this.player.vy = Math.abs(this.player.vy) * 0.5; // small push down
        this.score += R_SCORE_BLOCK;
        if (reward === 'coin') {
          this.particles.push(new RunnerParticle(qb.sx + qb.w / 2, qb.sy - 16, '🪙', '#FFD700', -5));
          this.particles.push(new RunnerParticle(qb.sx + qb.w / 2, qb.sy - 10, `+${R_SCORE_BLOCK}`, '#FFF176', -3));
        } else if (reward === 'powerup') {
          const quest = this.stage.quest || {};
          const t = quest.runnerType || 'shield-item';
          const pu = new PowerUpItem(qb.worldX + qb.w / 2, qb.worldY - 36, t, quest.iconKey || null, quest.powerUp || 'Power-up');
          pu.sprites = this.sprites;
          pu._groundY = this.groundY;
          const k = this.player.k || 1; // pops and bounces in proportion
          pu.w = pu.h = Math.round(pu.w * k);
          pu.vx *= k; pu.vy *= k; pu._gravity *= k;
          this.powerUps.push(pu);
        }
      }
    });

    // Coins
    this.coins.forEach(c => {
      c.updateScreen(this.camOffset);
      c.update();
      if (!c.collected && c.checkCollect(this.player)) {
        c.collected = true;
        this._onCoinCollect(c);
        this.score += R_SCORE_COIN;
      }
    });

    // Power-up items
    this.powerUps.forEach(pu => {
      pu.updateScreen(this.camOffset);
      pu.update(this.groundY, visPlat);
      if (!pu.collected && pu.checkCollect(this.player)) {
        pu.collected = true;
        this._onPowerUpCollect(pu);
      }
    });
    ArrayOps.compact(this.powerUps, pu => !pu.collected || pu._age < 5);

    this._resolveSlash();

    // Ground minions
    this.minions.forEach(m => {
      m.updateScreen(this.camOffset);
      m.update();
      if (!m.defeated) {
        const res = m.checkCollision(this.player);
        if (res === 'stomp') {
          const stompResult = m.takeStompHit();
          if (stompResult === 'armor-break') {
            this.player.vy = -8 * this.player.k;  // small bounce, not full stomp height
            this._screenShake = 6;
            this._stompCombo  = 0; // armor-break resets combo
            if (this.audio) this.audio.sfxBossHit();
            this.particles.push(new RunnerParticle(m.sx, m.groundY - 10, '🛡️ ARMOR BREAK!', '#FF6D00', -5));
          } else {
            this._doStomp(m.sx, m.groundY);
          }
        } else if (res === 'hit') {
          if (this.player._starTimer > 0) {
            // Star power: contact defeats enemies
            m.defeat();
            this._doStomp(m.sx, m.groundY);
          } else {
            this._doPlayerHit();
          }
        }
      }
    });
    ArrayOps.compact(this.minions, NOT_GONE);

    // Shell dinos (Koopa-style)
    this.shellDinos.forEach(sd => {
      sd.updateScreen(this.camOffset);
      sd.update();
      if (!sd.defeated) {
        const res = sd.checkCollision(this.player);
        if (res === 'stomp' || res === 'shell-kick') {
          const result = sd.takeStompHit();
          if (result === 'shell') {
            this.player.vy = -8 * this.player.k;
            this._screenShake = 4;
            if (this.audio) this.audio.sfxStomp();
            this.particles.push(new RunnerParticle(sd.sx, sd.groundY, '🐢 SHELL!', '#00BCD4', -5));
          } else if (result === 'shell-kick') {
            this.player.vy = -6 * this.player.k;
            if (this.audio) this.audio.sfxStomp?.();
            this.particles.push(new RunnerParticle(sd.sx, sd.groundY, '💨 KICK!', '#FFD700', -5));
            // Shell defeats other minions it slides into
            this.minions.forEach(m => { if (sd.checkShellHitsMinion(m)) { m.defeat(); this._doStomp(m.sx, m.groundY); } });
          } else {
            this._doStomp(sd.sx, sd.groundY);
          }
        } else if (res === 'hit') {
          if (this.player._starTimer > 0) { sd.defeat(); this._doStomp(sd.sx, sd.groundY); }
          else this._doPlayerHit();
        }
      }
    });
    ArrayOps.compact(this.shellDinos, NOT_GONE);

    // Spiny dinos (stomp-immune)
    this.spinyDinos.forEach(sp => {
      sp.updateScreen(this.camOffset);
      sp.update();
      if (!sp.defeated) {
        const res = sp.checkCollision(this.player);
        if (res === 'hit') {
          if (this.player._starTimer > 0) {
            sp.defeat(); this._doStomp(sp.sx, sp.groundY);
          } else if (this._screenShake >= 16) {
            // Screen shake from ground-pound indicates a just-landed pound
            sp.takeGroundPound();
            this._doStomp(sp.sx, sp.groundY);
            this.particles.push(new RunnerParticle(sp.sx, sp.groundY - 10, '💥 GROUND POUND!', '#FF6F00', -5));
          } else {
            // Attempting to stomp a spiny — warn player
            this._doPlayerHit();
            this.particles.push(new RunnerParticle(sp.sx, sp.groundY - 20, '⚠️ Spiny!', '#FF5252', -4));
          }
        }
      }
    });
    ArrayOps.compact(this.spinyDinos, NOT_GONE);

    // Bomb minions (Bullet Bill-style)
    this.bombMinions.forEach(bm => {
      bm.updateScreen(this.camOffset);
      bm.update();
      if (!bm.defeated) {
        const res = bm.checkCollision(this.player);
        if (res === 'stomp') {
          bm.defeat();
          this._doStomp(bm.sx + bm.w / 2, bm.worldY);
          this.particles.push(new RunnerParticle(bm.sx + bm.w / 2, bm.worldY, '💥 AERIAL STOMP!', '#FF8F00', -6));
        } else if (res === 'hit') {
          if (this.player._starTimer > 0) { bm.defeat(); this._doStomp(bm.sx, bm.worldY); }
          else this._doPlayerHit();
        }
      }
    });
    ArrayOps.compact(this.bombMinions, NOT_GONE);

    // Flying enemies
    this.flyingEnemies.forEach(fe => {
      fe.updateScreen(this.camOffset);
      fe.update();
      if (!fe.defeated) {
        const res = fe.checkCollision(this.player);
        if (res === 'stomp') {
          fe.defeat();
          this._doStomp(fe.sx + fe.w / 2, fe.worldY);
        } else if (res === 'hit') {
          if (this.player._starTimer > 0) {
            fe.defeat();
            this._doStomp(fe.sx + fe.w / 2, fe.worldY);
          } else {
            this._doPlayerHit();
          }
        }
      }
    });
    ArrayOps.compact(this.flyingEnemies, NOT_GONE);

    // Spring pads
    this.springs.forEach(sp => {
      sp.updateScreen(this.camOffset);
      sp.update();
      // Authored pads (wider than the old 42px) also fire when walked onto:
      // "run onto the spring" is a plan a five-year-old can make.
      const pl = this.player;
      const walkedOn = sp.w > 42 && pl.onGround && Math.abs(pl.y + pl.h - sp.groundY) < 4 &&
        pl.screenX + pl.w / 2 > sp.sx + 6 && pl.screenX + pl.w / 2 < sp.sx + sp.w - 6;
      if (sp.checkLand(this.player) || walkedOn) {
        sp.activate();
        this.player.vy        = R_SPRING_VEL * this.player.k;
        this.player.onGround  = false;
        this.player.groundPounding = false;
        if (this.audio) this.audio.sfxSpring();
        this.particles.push(new RunnerParticle(
          sp.sx + sp.w / 2, sp.groundY - sp.h, '🌀 BOING!', '#FF6F00', -6));
      }
    });

    // Checkpoint
    if (this.checkpoint) {
      this.checkpoint.updateScreen(this.camOffset);
      if (!this.checkpoint.activated && this.checkpoint.check(this.player)) {
        this._checkpointWorldX = this.player.worldX;
        if (this.audio) this.audio.sfxCheckpoint();
        this.particles.push(new RunnerParticle(
          this.checkpoint.sx, this.groundY - 70, '✓ CHECKPOINT!', '#00E676', -5));
      }
    }

    // Flag
    this.flag.updateScreen(this.camOffset);
    if ((!this.soundGate || this.soundGate.state === 'solved') && this.flag.check(this.player)) {
      if (this._bossGate) {
        // The arrival owns the screen: no stale tip or Giri line over it.
        this._gateIntro = { age: 0 }; this.player.vx *= 0.5; this._tip = null; this._giri = null;
        return;
      }
      this._end('flag'); return;
    }

    // Particles
    this.particles.forEach(p => p.update());
    ArrayOps.compact(this.particles, NOT_DEAD);
    this.fx.update();

    // Dust particles
    this.dustParticles.forEach(p => p.update());
    ArrayOps.compact(this.dustParticles, NOT_DEAD);

    // Phase 7: shockwave rings
    this._shockwaveRings.forEach(r => r.update());
    ArrayOps.compact(this._shockwaveRings, NOT_DEAD);
  }

  // A hazard from above is judged against Riku's visible head (body()).
  _headY() { return this.player.body().y; }
  _thornTipY(t) { return this.groundY - t.up - this.player.h * 0.58 - 26 * this.player.k; }

  _drawThorns(ctx) {
    for (const t of this.thorns) {
      const sx = t.x - this.camOffset;
      if (sx > this._viewWidth || sx + t.w < 0) continue;
      const tip = this._thornTipY(t);
      const stalks = Math.max(2, Math.round(t.w / 46));
      for (let i = 0; i < stalks; i++) {
        const x = sx + (i + 0.5) * (t.w / stalks);
        const bottom = tip - (i % 2) * 14 + Math.sin(this._age * 0.03 + i) * 3;
        ctx.fillStyle = '#3E6B2E';
        ctx.fillRect(x - 6, 0, 12, bottom);
        ctx.fillStyle = 'rgba(0,0,0,0.25)';
        for (let y = 40; y < bottom - 10; y += 46) ctx.fillRect(x - 7, y, 14, 3); // bamboo nodes
        // thorn cluster at the tip
        ctx.fillStyle = '#B23A48';
        ctx.beginPath();
        ctx.moveTo(x - 14, bottom - 16); ctx.lineTo(x - 4, bottom + 14); ctx.lineTo(x, bottom - 6);
        ctx.lineTo(x + 4, bottom + 14); ctx.lineTo(x + 14, bottom - 16); ctx.closePath();
        ctx.fill();
      }
    }
  }

  // Stand Riku still on solid ground at worldX, with nothing left over
  // from what he was doing: used by pit rescues and checkpoint respawns.
  /**
   * Take over a run in progress from a runner built for another screen
   * height. The level is laid out in proportion to the height, so when the
   * phone is turned (or the browser bars or full screen change the height)
   * the stage is rebuilt at the new size and everything the child has
   * achieved is carried across. Without this, a stage started with the
   * phone upright kept its ground line at ~83% of the old, taller height:
   * after turning the phone sideways, Riku and the ground were drawn below
   * the bottom of the screen.
   */
  adoptRun(old) {
    const s = this.H / old._builtH;
    for (const k of ['score', 'lives', 'timeLeft', 'pitFalls', 'secretFound',
                     '_age', '_timeTick', '_paused', '_bambooPush', 'bambooCut', 'timberFelled',
                     '_bambooTold', '_timberTold']) this[k] = old[k];
    this._cutBambooIds = new Set(old._cutBambooIds);
    for (const t of [...this.terrain]) {
      if (!t.bamboo) continue;
      if (this._cutBambooIds.has(t.layoutId)) {
        if (t.fells) this._fell(t, true);
        else this.terrain.splice(this.terrain.indexOf(t), 1);
      } else {
        const previous = old.terrain.find(o => o.layoutId === t.layoutId);
        if (previous?._felling != null) t._felling = previous._felling;
      }
    }
    if (this._sky && old._sky) this._sky = { ...old._sky };
    if (this.soundGate && old.soundGate) {
      this.soundGate.misses = old.soundGate.misses;
      this.soundGate.state = old.soundGate.state === 'solved' ? 'solved'
        : old.soundGate.state === 'approach' ? 'approach' : 'hold';
    }
    if (this.soundFork && old.soundFork) {
      for (const key of ['modelHeard', 'clueHeard', 'choice', 'revealed', 'revealAt', 'cueHighlight', 'cueHighlightUntil']) {
        this.soundFork[key] = old.soundFork[key];
      }
    }
    this.collectedPhonemes = old.collectedPhonemes.slice();
    this.collectedCoinIds  = new Set(old.collectedCoinIds);
    this.completedWords    = old.completedWords.slice();
    for (const c of this.coins) {
      if (this.collectedCoinIds.has(`${c.wordId}-${c.phIdx}`)) c.collected = true;
    }
    // Enemies are removed from the arrays after their defeat animations.
    // Match their original layout slots, not the compacted live indexes.
    // A missing slot is already gone; a surviving enemy keeps its phase.
    for (const key of RUNNER_ENEMY_GROUPS) {
      const survivors = new Map(old[key].map(e => [e._runSlot, e]));
      ArrayOps.compact(this[key], e => survivors.has(e._runSlot));
      for (const e of this[key]) {
        const previous = survivors.get(e._runSlot);
        for (const prop of ['defeated', 'deathFrames', '_age', 'armor', '_armorBroken',
                            'inShell', '_wakeTimer', '_shellKickTimer', '_bobPhase']) {
          if (prop in previous) e[prop] = previous[prop];
        }
        for (const prop of ['worldX', 'vx', 'shellVx']) {
          if (prop in previous) e[prop] = previous[prop] * s;
        }
        if ('worldY' in previous) {
          e.worldY = this.groundY + (previous.worldY - old.groundY) * s;
        }
      }
    }
    // A spent question block cannot be hit again, so carry its still-bouncing
    // reward across as well. Claimed rewards must not become collectible again.
    for (const previous of old.powerUps) {
      if (previous.collected) continue;
      const item = new PowerUpItem(previous.worldX * s,
        this.groundY + (previous.worldY - old.groundY) * s,
        previous.type, previous.spriteKey, previous.label);
      item.sprites = this.sprites;
      item._groundY = this.groundY;
      item.w = Math.max(1, Math.round(previous.w * s));
      item.h = Math.max(1, Math.round(previous.h * s));
      item._age = previous._age;
      item.vx = previous.vx * s;
      item.vy = previous.vy * s;
      item._gravity = previous._gravity * s;
      this.powerUps.push(item);
    }
    const qa = old.questionBlocks || [], qb = this.questionBlocks || [];
    if (qa.length === qb.length) qb.forEach((q, i) => { q.hit = qa[i].hit; });
    if (old.checkpoint?.activated && this.checkpoint) {
      this.checkpoint.activated = true;
      this._checkpointWorldX = Math.round(old._checkpointWorldX * s);
    }
    const op = old.player, p = this.player;
    for (const k of ['hp', 'shieldActive', 'powerUp', '_starTimer', 'invincible', 'canDoubleJump', 'boostFrames', '_facing', '_hurtPose', '_runCycle', 'damageTaken']) {
      if (k in op) p[k] = op[k];
    }
    // Stand Riku on solid ground at the same point of the journey; if that
    // point is over a gap, back up to the ground before it.
    let x = Math.round(op.worldX * s);
    const sameTrailStep = op._standingOn?.trailStep;
    const skyStep = op._standingOn?.skyStep;
    if (sameTrailStep != null || skyStep != null) {
      const step = this.platforms.find(q => skyStep != null ? q.skyStep === skyStep : q.trailStep === sameTrailStep);
      if (step) {
        this.camOffset = Math.max(0, Math.min(x - this.W * R_PLAYER_SCR, this.levelW - this._viewWidth));
        this._setDown(x);
        p.y = step.worldY - p.h;
        p._standingOn = step;
        p._onIcyPlatform = !!step.icy;
        return;
      }
    }
    this.camOffset = Math.max(0, Math.min(x - Math.round(this.W * R_PLAYER_SCR), this.levelW - this._viewWidth));
    for (let guard = 0; guard <= this.pits.length; guard++) {
      const hit = this.pits.find(q => x < q.x + q.w && x + p.w > q.x);
      if (!hit) break;
      x = hit.x - p.w - 30;
    }
    const g = this.soundGate;
    if (g?.state === 'hold') x = g.x - p.w / 2;
    this._setDown(Math.max(0, x));
    const f = this.soundFork, wasOn = old.player._standingOn, center = p.worldX + p.w / 2;
    if (f && wasOn?.worldX === old.soundFork?.from && center >= f.from && center < f.to) {
      const stable = this.platforms.find(q => q.worldX === f.from);
      if (stable) { p.y = stable.worldY - p.h; p._standingOn = stable; }
    }
  }

  _setDown(worldX) {
    const p = this.player;
    p.worldX = worldX;
    p.screenX = worldX - this.camOffset;
    p.y = (p.floorY(this.groundY) ?? this.groundY) - p.h;
    p.vx = 0; p.vy = 0;
    p.onGround = true;
    p._inPit = null;
    p._standingOn = null;
    p._onIcyPlatform = false;
    p.cancelBufferedJump();
    p._coyoteFrames = 0;
    p._holdingJump = false;
    p.groundPounding = false;
    // A bridge that crumbled must be there for the next try, or a gap
    // crossed only by a cracking bridge becomes impossible after one fall.
    for (const q of this.platforms) if (q.fragile && (q.broken || q.breakTimer >= 0)) q.restore();
  }

  _rescueFromPit(pit) {
    const p = this.player;
    // Stand on solid ground before the gap, with a run-up. If that spot is
    // itself over a gap (an island), back up past that one too.
    let x = pit.x - p.w - 30;
    for (let guard = 0; guard < this.pits.length; guard++) {
      const hit = this.pits.find(q => x < q.x + q.w && x + p.w > q.x);
      if (!hit) break;
      x = hit.x - p.w - 30;
    }
    // No invincibility here: a rescue helps with the gap, not with
    // enemies, or jumping in on purpose would be a way past them. (Layout
    // tests keep walking enemies 200px clear of every gap's edges.)
    this._setDown(Math.max(0, x));
    this.pitFalls++;
    if (this.audio) this.audio.sfxSpring?.();
    // A steady banner, and said aloud: most players of World 2 are not
    // reading fluently yet. Spoken on the first fall at a gap and then
    // every third, so a child stuck on one gap is not nagged each time.
    const text = pit.hint || [
      'Splash! Hold jump to leap farther', 'Splash! Hold jump to leap farther',
      'Oops! Hold jump to leap farther', 'Down the shaft! Jump right at the edge',
      'Brr! Jump from the very edge', 'Too hot! Hold jump to leap farther',
    ][(this.stage.world || 1) - 1];
    pit._falls = (pit._falls || 0) + 1;
    this._tip = { text, age: 0, quiet: pit._falls % 3 !== 1 };
    if (pit._falls >= 3) this._giriHelpAtGap(pit);
  }

  // ── Bamboo Slash ─────────────────────────────────────────────
  // What one sword swing does this frame: cuts bamboo groves (terrain
  // with `bamboo`) and defeats walking and shell dinos. Spiny dinos
  // only clang: spines mean hands off, sword or not.
  _resolveSlash() {
    const p = this.player;
    // Teach the ordinary cut and the bridge cut separately: one removes
    // an obstacle, the other changes the ground ahead.
    const grove = this.terrain.find(t => t.bamboo && t._felling == null
      && t.x > p.worldX && t.x - p.worldX < Math.max(this.W * 0.55, p.w * 1.25)
      && (t.fells ? !this._timberTold : !this._bambooTold));
    if (grove) {
      if (grove.fells) this._timberTold = true;
      else this._bambooTold = true;
      const text = grove.fells ? 'Slash the tall bamboo to make a bridge!'
        : 'Too tall to jump. Slash the bamboo!';
      this._tip = { text, age: 0, kind: grove.fells ? 'timber' : 'grove' };
    }
    const r = p.slashRect();
    if (!r) return;
    const meets = (a, b) => a.x < b.x + b.w && a.x + a.w > b.x && a.y < b.y + b.h && a.y + a.h > b.y;
    for (let i = this.terrain.length - 1; i >= 0; i--) {
      const t = this.terrain[i];
      if (!t.bamboo || !meets(r, { x: t.x, y: this.groundY - t.up, w: t.w, h: t.up })) continue;
      if (t.fells) { this._startFell(t); continue; }
      this.terrain.splice(i, 1);           // the same array the player walks on
      if (this._tip?.kind === 'grove') this._tip = null;
      if (t.layoutId != null) this._cutBambooIds.add(t.layoutId);
      (this._fallenBamboo ||= []).push({ ...t, age: 0 });
      this._screenShake = Math.max(this._screenShake, 8);
      this.bambooCut = (this.bambooCut || 0) + 1;
      this.particles.push(new RunnerParticle(t.x - this.camOffset + t.w / 2, this.groundY - t.up * 0.6, '🎋 SLICE!', '#C5E1A5', -4));
    }
    const rs = { ...r, x: r.x - this.camOffset };   // enemies live in screen space
    for (const m of this.minions) {
      if (!m.defeated && meets(rs, m.hitRect())) { m.defeat(); this._doStomp(m.sx, m.groundY); }
    }
    for (const sd of this.shellDinos) {
      if (!sd.defeated && meets(rs, { x: sd.sx, y: sd.groundY, w: sd.w, h: sd.h })) { sd.defeat(); this._doStomp(sd.sx, sd.groundY); }
    }
    if (p._slashFrames === R_SLASH_FRAMES - 3) {   // first cutting frame: once a swing
      const sp = this.spinyDinos.find(e => !e.defeated && meets(rs, { x: e.sx, y: e.groundY, w: e.w, h: e.h }));
      if (sp) this.particles.push(new RunnerParticle(sp.sx, sp.groundY - 20, '🛡️ CLANG! Jump over spines', '#FF5252', -4));
    }
  }

  // A grove that stands is a wall of stalks; a cut one topples away.
  _drawBamboo(ctx, t, fall = 0) {
    const sx = t.x - this.camOffset, base = this.groundY;
    if (sx > this.W + 40 || sx + t.w < -40) return;
    const art = this.sprites?.['bamboo-wall'];
    if (artReady(art)) { this._drawBambooArt(ctx, t, fall, art, sx, base); return; }
    const n = Math.max(3, Math.round(t.w / 18));
    const sw = t.w / n;
    ctx.save();
    for (let i = 0; i < n; i++) {
      const cx = sx + sw * (i + 0.5);
      const hgt = t.up * (0.88 + 0.12 * Math.sin(i * 2.7 + t.x));
      ctx.save();
      ctx.translate(cx, base);
      if (fall) {
        // cut near the base: the top half tips over and fades
        ctx.globalAlpha = Math.max(0, 1 - fall / 40);
        ctx.translate(0, -hgt * 0.15);
        ctx.rotate(Math.min(1.4, fall * 0.06) * (i % 2 ? 1 : 0.8));
        ctx.translate(0, hgt * 0.15);
      }
      const g = ctx.createLinearGradient(-sw / 2, 0, sw / 2, 0);
      g.addColorStop(0, '#3E7B32'); g.addColorStop(0.5, '#7CB342'); g.addColorStop(1, '#33691E');
      ctx.fillStyle = g;
      ctx.fillRect(-sw * 0.36, -hgt, sw * 0.72, fall ? hgt * 0.85 : hgt);
      ctx.fillStyle = 'rgba(30,60,20,0.75)';
      for (let y = 30; y < hgt - 10; y += 46) ctx.fillRect(-sw * 0.4, -y, sw * 0.8, 3); // nodes
      ctx.restore();
      if (fall) { // the stump stays
        ctx.fillStyle = '#558B2F';
        ctx.fillRect(cx - sw * 0.36, base - hgt * 0.15, sw * 0.72, hgt * 0.15);
      }
    }
    ctx.restore();
  }

  // The painted grove: as many clumps as fit the wall's width, a little
  // wider than the hit box for the leaves. Cut, each clump splits above
  // its base: the top tips over and fades, the stump stays.
  _drawBambooArt(ctx, t, fall, art, sx, base) {
    const iw = art.naturalWidth, ih = art.naturalHeight;
    const n = Math.max(1, Math.round(t.w / (t.up * iw / ih)));
    const cw = t.w * 1.15 / n, x0 = sx - t.w * 0.075, h = t.up, cut = 0.15;
    ctx.save();
    for (let i = 0; i < n; i++) {
      const x = x0 + i * cw;
      if (!fall) { ctx.drawImage(art, x, base - h, cw, h); continue; }
      ctx.drawImage(art, 0, ih * (1 - cut), iw, ih * cut, x, base - h * cut, cw, h * cut);
      ctx.save();
      ctx.globalAlpha = Math.max(0, 1 - fall / 40);
      ctx.translate(x + cw / 2, base - h * cut);
      ctx.rotate(Math.min(1.4, fall * 0.06) * (i % 2 ? 1 : 0.8));
      ctx.drawImage(art, 0, 0, iw, ih * (1 - cut), -cw / 2, -h * (1 - cut), cw, h * (1 - cut));
      ctx.restore();
    }
    ctx.restore();
  }

  // The swing itself: a bright crescent in front of Riku.
  _drawSlashArc(ctx) {
    const p = this.player;
    if (p._slashFrames <= 0) return;
    const f = (R_SLASH_FRAMES - p._slashFrames) / R_SLASH_FRAMES;
    const cx = p.screenX + p.w / 2, cy = p.y + p.h * 0.55;
    const rad = p.w * 0.72;
    const dir = p._facing;
    ctx.save();
    ctx.translate(cx, cy);
    ctx.scale(dir * rad, rad);
    ctx.rotate(-1.45 + f * 2.65);
    const blade = window.TrailGear?.blade(this._gear) || '#ffb924';
    ctx.globalAlpha = Math.sin(f * Math.PI);
    if (!window.LOW_FX && !window.REDUCED_MOTION) {
      ctx.shadowColor = blade; ctx.shadowBlur = 11;
      ctx.fillStyle = blade;
      ctx.beginPath(); ctx.moveTo(-.2, -1.08);
      ctx.quadraticCurveTo(1.25, -1.09, 1.04, .48);
      ctx.quadraticCurveTo(.77, -.87, -.2, -1.08); ctx.fill();
    }
    ctx.fillStyle = '#fffbe5';
    ctx.beginPath(); ctx.moveTo(-.15, -1.07);
    ctx.quadraticCurveTo(1.29, -.99, 1.04, .48);
    ctx.quadraticCurveTo(1.04, -.8, -.15, -1.07); ctx.fill();
    ctx.restore();
  }

  _drawTip(ctx) {
    const tip = this._tip;
    if (!tip) return;
    if (++tip.age > 200) { this._tip = null; return; }
    const alpha = Math.min(1, tip.age / 8, (200 - tip.age) / 30);
    const size = Math.max(15, Math.min(22, Math.round(this.W / 30)));
    ctx.save();
    ctx.globalAlpha = alpha;
    ctx.font = `900 ${size}px ${window.UI?.THEME?.font || 'system-ui'}`;
    const w = Math.min(this.W - 32, ctx.measureText(tip.text).width + 40);
    const h = size + 22;
    const x = (this.W - w) / 2;
    const y = tip.low ? this.groundY - 78 * this.player.k - h
      : Math.max(Math.round(this.H * 0.2), this._hudBottom() + (this._age < 285 ? 40 : 8));
    ctx.fillStyle = 'rgba(8,30,44,0.82)';
    ctx.strokeStyle = 'rgba(128,216,255,0.7)';
    ctx.lineWidth = 2;
    ctx.beginPath(); ctx.roundRect(x, y, w, h, h / 2); ctx.fill(); ctx.stroke();
    if (window.UI) UI.text(ctx, tip.text, this.W / 2, y + h / 2, w - 24, size, '#E1F5FE', 'center');
    ctx.restore();
  }

  // ── Stomp an enemy (shared for ground + flying) ──────────────
  _doStomp(ex, ey) {
    this._stompCombo++;
    this._stompComboTimer = 90; // frames to chain next stomp
    const bounceVy = this._stompCombo >= 3 ? -14 : -8;
    this.player.vy = bounceVy * this.player.k;
    const bonus = this._stompCombo * R_SCORE_STOMP;
    this.score += bonus;
    if (this.audio) this.audio.sfxStomp();
    this.particles.push(new RunnerParticle(ex, ey, '💥', '#FF8F00'));
    this.fx.spawn('hit', ex, ey, 10);
    if (this._stompCombo >= 2) {
      this.particles.push(new RunnerParticle(ex, ey - 30,
        `COMBO ×${this._stompCombo}!`, '#FFD700', -5));
    }
    this.particles.push(new RunnerParticle(ex, ey - 10,
      `+${bonus}`, '#FFF176', -3, 1));
  }

  // ── Player takes a hit ────────────────────────────────────────
  // Given the same weight as a hit in the boss fight: a taken hit is the most
  // important thing that can happen in a run, and it used to pass in a twelve
  // frame wobble and a small drifting emoji.
  _doPlayerHit() {
    if (this.player._starTimer > 0) return; // star power: immune
    const took = this.player.takeDamage(this.audio);
    if (took) {
      this._screenShake = 22;
      this._stompCombo  = 0;
      // Hit-stop, then a bump backwards — the Mario convention. Kept small so
      // it cannot fling the player into a pit they were nowhere near.
      this._hitStop = 8;
      this.player.vx = -4.5 * this.player.k;
      this.player.vy = Math.min(this.player.vy, -5 * this.player.k);
      this._hurtFlash = 1;
      this.particles.push(new RunnerParticle(
        this.player.screenX + this.player.w / 2, this.player.body().y - 10, '-1 \u2764', '#FF5252', -3.4, 0, 30));
    }
  }

  // ── Power-up collection ───────────────────────────────────────
  _onPowerUpCollect(pu) {
    this.score += R_SCORE_POWERUP;
    if (pu.type === 'star') {
      this.player.powerUp = 'star';
      this.player._starTimer = R_STAR_DUR;
      this.player.invincible = Math.max(this.player.invincible, R_STAR_DUR);
      this._tip = { text: 'Star! Run through enemies!', age: 0 };
      this.audio?.sfxStarPower?.();
    } else if (pu.type === 'glyph-boots') {
      this.player.canDoubleJump = true;
      this._tip = { text: 'Double jump! Tap jump twice!', age: 0 };
      this.audio?.sfxBoost?.();
    } else {
      this.player.shieldActive = true;
      this._tip = { text: 'Shield! One free hit!', age: 0 };
      this.audio?.sfxBoost?.();
    }
    this.fx.spawn('spark', pu.sx, pu.worldY, 12);
  }

  // ── Coin collection logic ────────────────────────────────────
  _onCoinCollect(coin) {
    if (this.audio) this.audio.sfxCoin();
    // Sight words are spoken once by completion. The coin chime marks
    // a syllable beat. Only genuine compound parts are independent words.
    const word = this.stage.words[coin.wordId];
    if (word.chunkWord && this.audio?.playPart) this.audio.playPart(word, coin.phIdx);
    else if (word.compound) this.audio?.playWord(coin.phoneme);
    else if (!word.sight && !word.chunkWord) {
      const sound = coin.sound || coin.phoneme;
      if (this.audio?.playPickupPhoneme) this.audio.playPickupPhoneme(sound);
      else this.audio?.playPhoneme(sound);
    }
    this.collectedPhonemes.push({ phoneme: coin.phoneme, wordId: coin.wordId, phIdx: coin.phIdx });
    this.collectedCoinIds.add(`${coin.wordId}-${coin.phIdx}`);

    // Particle pop
    this.particles.push(new RunnerParticle(coin.sx, coin.worldY, (coin.label || coin.phoneme).replaceAll('_', '-'), '#FFF176', -4));
    this.fx.spawn('rice', coin.sx, coin.worldY, 6);

    // Check if this completes a word in order
    this._checkWordCompletion(coin.wordId, coin.phIdx);
  }

  _checkWordCompletion(wordId, latestPhIdx) {
    const word    = this.stage.words[wordId];
    if (!word) return;
    const needed  = word.sight ? 1 : word.phonemes.length;
    let   seqLen  = 0;
    for (let i = 0; i < needed; i++) {
      if (this.collectedCoinIds.has(`${wordId}-${i}`)) seqLen++;
      else break;
    }
    if (seqLen === needed && !this.completedWords.includes(wordId)) {
      this.completedWords.push(wordId);
      // Words reward protection, never a surprise change in jump reach.
      this.player.shieldActive = true;
      this.audio?.sfxBoost?.();
      if (this.audio?.playAfterPickups && !word.chunkWord && !word.sight) {
        this.audio.playAfterPickups(word.word, () => !this.done && !this._paused && !this._destroyed);
      } else this.audio?.playWord?.(word.word);
      // Big particle burst
      for (let i = 0; i < 6; i++) {
        this.particles.push(new RunnerParticle(
          this.player.screenX + this.player.w / 2,
          this.player.body().y,
          ['✨','⭐','💫','🌟'][i % 4], '#FFD700', -5 - Math.random() * 3,
        ));
      }
      this.fx.spawn('spark', this.player.screenX + this.player.w / 2, this.player.body().y, 8);
    }
  }

  _end(outcome) {
    this.done    = true;
    this.outcome = outcome;
  }

  // ── Draw ─────────────────────────────────────────────────────
  draw() {
    const ctx = this.ctx;
    ctx.clearRect(0, 0, this.W, this.H);

    // Screen shake transform
    let shakeX = 0, shakeY = 0;
    // Phase 9: skip screen shake if user prefers reduced motion
    if (this._screenShake > 0 && !window.REDUCED_MOTION) {
      shakeX = (Math.random() - 0.5) * this._screenShake * 1.2;
      shakeY = (Math.random() - 0.5) * this._screenShake * 0.7;
    }
    ctx.save();
    ctx.translate(shakeX, shakeY);

    this._drawBackground(ctx);
    if (window.UI) UI.atmosphere(ctx, this.stage, this.W, this.H, this._age);
    const scale = this._worldScale;
    ctx.save();
    ctx.scale(scale, 1);
    this._drawGround(ctx);
    ctx.restore();
    ctx.translate(0, this.groundY * (1 - scale));
    ctx.scale(scale, scale);
    if (this.terrain.length) this._drawTerrain(ctx);

    // Spring pads (drawn behind platforms)
    for (let i = 0; i < this.springs.length; i++) {
      const sp = this.springs[i];
      if (sp.isVisible(this._viewWidth)) sp.draw(ctx);
    }

    // Checkpoint flag
    const checkpointScale = this.player.k || 1;
    if (this.checkpoint && this.checkpoint.isVisible(this._viewWidth, checkpointScale)) {
      this.checkpoint.draw(ctx, this.groundY, this.sprites, checkpointScale);
    }

    // Moving platforms
    for (let i = 0; i < this.movingPlatforms.length; i++) {
      const mp = this.movingPlatforms[i];
      if (mp.isVisible(this._viewWidth)) mp.draw(ctx, this.sprites.tiles);
    }

    // Static platforms
    const tileSprites = this.sprites.tiles;
    for (let i = 0; i < this.platforms.length; i++) {
      const p = this.platforms[i];
      if (p.isVisible(this._viewWidth)) p.draw(ctx, tileSprites);
    }

    // Question blocks
    for (let i = 0; i < this.questionBlocks.length; i++) {
      const qb = this.questionBlocks[i];
      if (qb.isVisible(this._viewWidth)) qb.draw(ctx, this.sprites);
    }
    if (this.thorns.length) this._drawThorns(ctx);

    // Coins
    for (let i = 0; i < this.coins.length; i++) {
      const c = this.coins[i];
      if (!c.collected && c.isVisible(this._viewWidth)) c.draw(ctx, this.sprites['phonics-coin']);
    }

    // Power-up items
    for (let i = 0; i < this.powerUps.length; i++) {
      const pu = this.powerUps[i];
      if (!pu.collected && pu.isVisible(this._viewWidth)) pu.draw(ctx);
    }

    // Ground minions + new enemy types
    for (let i = 0; i < this.minions.length; i++) this.minions[i].draw(ctx);
    for (let i = 0; i < this.shellDinos.length; i++) this.shellDinos[i].draw(ctx);
    for (let i = 0; i < this.spinyDinos.length; i++) this.spinyDinos[i].draw(ctx);
    for (let i = 0; i < this.bombMinions.length; i++) this.bombMinions[i].draw(ctx);

    // Flying enemies
    for (let i = 0; i < this.flyingEnemies.length; i++) this.flyingEnemies[i].draw(ctx);

    // Flag and one low-pressure phonics decision.
    this._drawSoundGate(ctx);
    this._drawSoundFork(ctx);
    if (this.flag.sx < this._viewWidth + 100 && this.flag.sx > -100) {
      if (this._bossGate) this._drawDojoGate(ctx); else this.flag.draw(ctx, this.groundY, this.sprites, this.player.k || 1);
    }

    // Phase 7: shockwave rings drawn behind dust (ground-level ellipses)
    for (let i = 0; i < this._shockwaveRings.length; i++) this._shockwaveRings[i].draw(ctx);

    // Dust particles (at player feet, behind player)
    for (let i = 0; i < this.dustParticles.length; i++) this.dustParticles[i].draw(ctx);

    // Companion pal — bobs along behind Riku
    if (this._compSprite && this._compSprite.complete && this._compSprite.naturalWidth > 0) {
      const p2 = this.player;
      const compSz = Math.max(34, Math.round(p2.h * 0.34));
      const bobY = Math.sin(this._age * 0.09) * 7;
      ctx.drawImage(this._compSprite,
        p2.screenX - compSz - 14,
        p2.y + p2.h * 0.18 + bobY,
        compSz, compSz);
    }

    // Player (on top of everything)
    if (this.soundFork) this._drawForestFooting(ctx);
    if (this._sky) this._drawSkyTrail(ctx);
    const hero = this.player;
    window.TrailGear?.cape(ctx, this._gear, hero.screenX + hero.w / 2, hero.y + hero.h,
      hero.h * .63, hero._facing, this._age);
    this.player.draw(ctx, this.sprites);
    this._drawSlashArc(ctx);

    // Equipped hat — rides on Riku's head (tilts slightly while running)
    if (this._hatSprite && this._hatSprite.complete && this._hatSprite.naturalWidth > 0) {
      const p2 = this.player;
      const hatW = Math.round(p2.w * 0.52);
      const hatH = Math.round(hatW * this._hatSprite.naturalHeight / this._hatSprite.naturalWidth);
      ctx.save();
      ctx.translate(p2.screenX + p2.w / 2, p2.y + p2.h * 0.20);
      ctx.rotate(this.player.onGround ? Math.sin(this._age * 0.18) * 0.05 : -0.12);
      ctx.drawImage(this._hatSprite, -hatW / 2, -hatH + 10, hatW, hatH);
      ctx.restore();
    }

    // Particles
    for (let i = 0; i < this.particles.length; i++) this.particles[i].draw(ctx);
    this.fx.draw(ctx);

    ctx.restore(); // end screen-shake transform

    // Per-world ambient particles (petals, snow, embers…)
    this._updateAmbient();
    this._drawAmbient(ctx);

    // Damage vignette: a red pulse from the edges, so a hit is visible even
    // when the player's eyes are on the far side of the screen.
    if (this._hurtFlash > 0.01 && !window.REDUCED_MOTION) {
      const g = ctx.createRadialGradient(this.W / 2, this.H / 2, this.H * 0.28,
                                         this.W / 2, this.H / 2, this.H * 0.78);
      g.addColorStop(0, 'rgba(229,57,53,0)');
      g.addColorStop(1, `rgba(229,57,53,${0.62 * this._hurtFlash})`);
      ctx.fillStyle = g;
      ctx.fillRect(0, 0, this.W, this.H);
    }

    // Soft vignette focuses attention on the action (full-canvas alpha
    // fill — skipped on devices already struggling)
    if (window.LOW_FX) { this._drawHUD(ctx); return; }
    if (!this._vignette || this._vignetteW !== this.W || this._vignetteH !== this.H) {
      const v = ctx.createRadialGradient(
        this.W / 2, this.H / 2, Math.min(this.W, this.H) * 0.55,
        this.W / 2, this.H / 2, Math.max(this.W, this.H) * 0.75);
      v.addColorStop(0, 'rgba(0,0,0,0)');
      v.addColorStop(1, 'rgba(0,0,0,0.22)');
      this._vignette  = v;
      this._vignetteW = this.W;
      this._vignetteH = this.H;
    }
    ctx.fillStyle = this._vignette;
    ctx.fillRect(0, 0, this.W, this.H);

    // HUD always drawn without shake
    this._drawHUD(ctx);
  }

  // ── Per-world ambient particles ───────────────────────────────
  // Each world gets a signature drifting effect so every world FEELS
  // different: W1 fireflies, W2 bamboo leaves, W3 cherry petals,
  // W4 torch motes, W5 snowflakes, W6 rising embers.
  _updateAmbient() {
    if (window.REDUCED_MOTION || window.LOW_FX) { this._ambient = []; return; }
    if (!this._ambient) this._ambient = [];
    const world = this.stage?.world || 1;
    const CFG = {
      1: { every: 26, char: '✨', size: 9,  vy: -0.35, sway: 0.4, from: 'bottom', alpha: 0.5 },
      2: { every: 18, char: '🍃', size: 13, vy: 0.7,  sway: 1.1, from: 'top',    alpha: 0.65 },
      3: { every: 10, char: '🌸', size: 12, vy: 0.8,  sway: 1.4, from: 'top',    alpha: 0.8 },
      4: { every: 24, char: '✦',  size: 8,  vy: -0.25, sway: 0.5, from: 'bottom', alpha: 0.45, color: '#FFB74D' },
      5: { every: 8,  char: '❄',  size: 10, vy: 1.1,  sway: 0.9, from: 'top',    alpha: 0.75, color: '#E3F2FD' },
      6: { every: 12, char: '●',  size: 5,  vy: -1.2, sway: 0.7, from: 'bottom', alpha: 0.6,  color: '#FF7043' },
    };
    const cfg = CFG[world] || CFG[1];
    if (this._age % cfg.every === 0 && this._ambient.length < 42) {
      this._ambient.push({
        x: Math.random() * this.W,
        y: cfg.from === 'top' ? -14 : this.H + 14,
        vy: cfg.vy * (0.7 + Math.random() * 0.6),
        phase: Math.random() * Math.PI * 2,
        sway: cfg.sway,
        size: cfg.size * (0.7 + Math.random() * 0.6),
        char: cfg.char,
        alpha: cfg.alpha,
        color: cfg.color || null,
        rot: Math.random() * Math.PI * 2,
        rotV: (Math.random() - 0.5) * 0.06,
      });
    }
    this._ambient.forEach(p => {
      p.y += p.vy;
      p.x += Math.sin(this._age * 0.03 + p.phase) * p.sway - 0.4; // slight leftward drift with camera
      p.rot += p.rotV;
    });
    ArrayOps.compact(this._ambient, p => p.y > -30 && p.y < this.H + 30);
  }

  _drawAmbient(ctx) {
    if (!this._ambient || !this._ambient.length) return;
    ctx.save();
    for (const p of this._ambient) {
      ctx.globalAlpha = p.alpha;
      ctx.translate(p.x, p.y);
      ctx.rotate(p.rot);
      if (p.color) {
        ctx.fillStyle = p.color;
        ctx.font = `${p.size}px serif`;
        ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
        ctx.fillText(p.char, 0, 0);
      } else {
        ctx.font = `${p.size}px serif`;
        ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
        ctx.fillText(p.char, 0, 0);
      }
      ctx.rotate(-p.rot);
      ctx.translate(-p.x, -p.y);
    }
    ctx.restore();
  }

  // ── Background ── 3-layer parallax ───────────────────────────
  _drawBackground(ctx) {
    const bgKey = this.stage.bg;
    const bgSp  = bgKey && this.sprites[bgKey];
    if (bgSp && bgSp.complete && bgSp.naturalWidth > 0) {
      const drawH = this.H;
      const drawW = drawH * (bgSp.naturalWidth / bgSp.naturalHeight);
      // Pre-scale the painted background (source images are large) into
      // two screen-sized tiles — normal + mirrored — so each frame is
      // plain 1:1 blits with no image resampling or transform churn.
      if (!this._bgTiles || this._bgTilesH !== drawH || this._bgTilesKey !== bgKey) {
        const tw = Math.max(1, Math.round(drawW)), th = Math.max(1, Math.round(drawH));
        const mk = (flip) => {
          const c = document.createElement('canvas');
          c.width = tw; c.height = th;
          const g = c.getContext('2d');
          if (flip) { g.translate(tw, 0); g.scale(-1, 1); }
          g.drawImage(bgSp, 0, 0, tw, th);
          if (this.stage.journey) {
            g.globalAlpha = 0.09;
            g.fillStyle = this.stage.journey.light;
            g.fillRect(0, 0, tw, th);
          }
          // Stage 1 scenery is intentionally quieter than the ground,
          // ledges and cue boards. The wash only affects the backdrop.
          if (this.soundFork) {
            g.globalAlpha = .09;
            g.fillStyle = '#eaf3e5';
            g.fillRect(0, 0, tw, th);
          }
          // Bake the light into each mirrored tile, behind every obstacle.
          const sky = ['#fff4b8', '#d4ff9d', '#ffe3e4', '#93f9ef', '#e1faff', '#ff7a36'][this.stage.world - 1] || '#ffdda2';
          g.globalAlpha = .65;
          const light = g.createRadialGradient(tw * .69, th * .15, 0, tw * .69, th * .15, tw * .3);
          light.addColorStop(0, sky); light.addColorStop(1, sky + '00');
          g.fillStyle = light; g.fillRect(0, 0, tw, th);
          const ray = g.createLinearGradient(0, 0, 0, th * .8);
          ray.addColorStop(0, sky); ray.addColorStop(1, sky + '00');
          g.fillStyle = ray; g.globalAlpha = .26;
          for (const [x, w] of [[.56,.012],[.585,.08],[.68,.022],[.74,.04]]) {
            g.beginPath(); g.moveTo(tw * x, 0); g.lineTo(tw * (x + w), 0);
            g.lineTo(tw * (x + w * 1.8 - .3), th); g.lineTo(tw * (x - .3), th); g.fill();
          }
          return c;
        };
        this._bgTiles    = [mk(false), mk(true)];
        this._bgTilesH   = drawH;
        this._bgTilesKey = bgKey;
      }
      // Layer 1: far background scrolls very slowly.
      // Alternate tiles are mirrored so the left/right edges always
      // meet their own reflection — no visible repeat seam.
      const scroll1 = this._bgOffset1 * 0.2;
      const firstIdx = Math.floor(scroll1 / drawW);
      for (let i = firstIdx; (i * drawW - scroll1) < this.W; i++) {
        const x = i * drawW - scroll1;
        ctx.drawImage(this._bgTiles[((i % 2) + 2) % 2], x, 0);
      }

      // Small silhouettes cross the distant sky at a fraction of camera speed.
      if (!window.LOW_FX && !window.REDUCED_MOTION && [1, 3, 5].includes(this.stage.world)) {
        ctx.save();
        ctx.fillStyle = '#2a233c99';
        const phase = (this._age * .31 + this.camOffset * .07) % (this.W + 220);
        for (let i = 0; i < 5; i++) {
          const x = this.W * .74 - phase + i * 24;
          const y = this.H * .29 + (i % 2 ? -1 : 1) * i * 5;
          const h = 3.5 * Math.sin(this._age * .08 + i);
          ctx.beginPath(); ctx.moveTo(x - 9, y - h);
          ctx.quadraticCurveTo(x - 3, y - 3, x, y);
          ctx.quadraticCurveTo(x + 3, y - 3, x + 9, y - h);
          ctx.lineTo(x, y + 2); ctx.fill();
        }
        ctx.restore();
      }

      // Procedural depth layers hug the ground line so they read as
      // hazy shrubs/hills, not floating blobs over the painted sky
      this._drawParallaxLayer(ctx, this._bgOffset2, 0.45, 5, 60, 'rgba(0,30,0,0.05)', 0.80);
      this._drawParallaxLayer(ctx, this._bgOffset3, 0.80, 7, 38, 'rgba(0,25,0,0.09)', 0.90);
      return;
    }

    // ── Procedural fallback ───────────────────────────────────
    // Sky gradient + sun are static — render them once per canvas size
    // instead of building two gradients every frame.
    if (!this._skyCache || this._skyCacheW !== this.W || this._skyCacheH !== this.H) {
      const c = document.createElement('canvas');
      c.width = Math.max(1, this.W); c.height = Math.max(1, this.H);
      const g = c.getContext('2d');
      const colors = this.stage.skyColor || ['#87CEEB', '#c5e8f8'];
      const sky = g.createLinearGradient(0, 0, 0, this.H);
      sky.addColorStop(0,   colors[0]);
      sky.addColorStop(0.7, colors[1]);
      sky.addColorStop(1,   this.stage.groundColor || '#5a8a3c');
      g.fillStyle = sky;
      g.fillRect(0, 0, this.W, this.H);

      // Sun with a warm glow — anchors the sky and adds depth
      const sunX = this.W * 0.82, sunY = this.H * 0.16;
      const sunR = Math.min(this.W, this.H) * 0.07;
      const glow = g.createRadialGradient(sunX, sunY, sunR * 0.3, sunX, sunY, sunR * 3.2);
      glow.addColorStop(0,   'rgba(255,245,190,0.85)');
      glow.addColorStop(0.35,'rgba(255,225,130,0.30)');
      glow.addColorStop(1,   'rgba(255,225,130,0)');
      g.fillStyle = glow;
      g.beginPath(); g.arc(sunX, sunY, sunR * 3.2, 0, Math.PI * 2); g.fill();
      g.fillStyle = 'rgba(255,250,210,0.95)';
      g.beginPath(); g.arc(sunX, sunY, sunR, 0, Math.PI * 2); g.fill();
      this._skyCache  = c;
      this._skyCacheW = this.W;
      this._skyCacheH = this.H;
    }
    ctx.drawImage(this._skyCache, 0, 0);

    // Layer 1: far clouds / snow peaks
    this._drawMountainLayer(ctx, this._bgOffset1, 0.28, 7, 110, 'rgba(255,255,255,0.10)');
    // Layer 2: mid hills
    this._drawMountainLayer(ctx, this._bgOffset2, 0.45, 5,  80, 'rgba(0,100,0,0.18)');
    // Layer 3: near trees
    this._drawTreeLayer(ctx, this._bgOffset3);
    // Layer 4: close haze streaks for extra speed feeling
    this._drawParallaxLayer(ctx, this._bgOffset3 * 1.35, 1.05, 9, 26, 'rgba(255,255,255,0.07)', 0.78);
  }

  _drawParallaxLayer(ctx, offset, scroll, count, radius, color, yFrac) {
    ctx.fillStyle = color;
    for (let i = 0; i < count; i++) {
      const hx = ((i * (this.W / count * 1.6) - offset * scroll) % (this.W + radius * 2)) - radius;
      const hy = this.groundY * yFrac + (i * 37 % 30);
      ctx.beginPath();
      ctx.arc(hx, hy, radius + (i * 23 % 35), 0, Math.PI * 2);
      ctx.fill();
    }
  }

  _drawMountainLayer(ctx, offset, scroll, count, radius, color) {
    ctx.fillStyle = color;
    for (let i = 0; i < count; i++) {
      const gap = (this.W + radius * 2) / count;
      const hx  = ((i * gap - offset * scroll) % (this.W + radius * 2)) - radius;
      ctx.beginPath();
      ctx.arc(hx, this.groundY - 5, radius + (i * 37 % 50), 0, Math.PI * 2);
      ctx.fill();
    }
  }

  _drawTreeLayer(ctx, offset) {
    ctx.fillStyle = 'rgba(0,80,0,0.20)';
    for (let i = 0; i < 9; i++) {
      const tx = ((i * 138 - offset * 0.8) % (this.W + 60)) - 30;
      const th = 52 + (i * 23 % 42);
      ctx.fillRect(tx, this.groundY - th, 14, th);
      ctx.beginPath();
      ctx.arc(tx + 7, this.groundY - th, 24, 0, Math.PI * 2);
      ctx.fill();
    }
  }

  _drawGround(ctx) {
    const gy = this.groundY;
    const W  = this._viewWidth;
    const gc = this.stage.groundColor || '#5a8a3c';

    // Dirt — vertical gradient reads as depth instead of a flat slab
    if (!this._dirtGrad || this._dirtGradY !== gy) {
      const dirt = ctx.createLinearGradient(0, gy, 0, gy + this.groundH);
      const soil = [['#96754E','#443A29'], ['#547565','#243B36'], ['#926375','#49384B'], ['#96806A','#423C3A'], ['#778F9B','#374A5B'], ['#794C48','#30242F']][(this.stage.world || 1) - 1];
      dirt.addColorStop(0, soil[0]);
      dirt.addColorStop(1, soil[1]);
      this._dirtGrad  = dirt;
      this._dirtGradY = gy;
    }
    ctx.fillStyle = this._dirtGrad;
    ctx.fillRect(0, gy, W, this.groundH);

    const art = this._groundArt();
    if (art) {
      // The world's painted ground, its grass top on the ground line,
      // reaching the bottom of the screen. Gaps are left out, so no
      // grass or rice hangs over a pit.
      const h = (this.H - gy) / (1 - this._groundSurface()), top = gy - h * this._groundSurface();
      let x0 = 0;
      const gaps = this.pits.map(p => [p.x - this.camOffset, p.x + p.w - this.camOffset])
        .filter(([a, b]) => b > 0 && a < W).sort((a, b) => a[0] - b[0]);
      for (const [a, b] of [...gaps, [W, W]]) {
        if (a > x0) drawStripX(ctx, art, x0, top, a - x0, h, -this.camOffset);
        x0 = Math.max(x0, b);
      }
      for (const pit of this.pits) {
        const sx = pit.x - this.camOffset;
        if (sx > W || sx + pit.w < 0) continue;
        this._drawPit(ctx, sx, pit.w, gy, gc);
      }
      return;
    }

    // Scrolling soil speckles (pebbles) for texture
    ctx.fillStyle = 'rgba(0,0,0,0.14)';
    const spkW = 64;
    const spkOff = this.camOffset % spkW;
    for (let x = -spkW + spkOff; x < W + spkW; x += spkW) {
      ctx.fillRect(x + 9,  gy + 30, 5, 3);
      ctx.fillRect(x + 34, gy + 46, 4, 3);
      ctx.fillRect(x + 50, gy + 26, 3, 2);
    }

    // Grass strip
    ctx.fillStyle = gc;
    ctx.fillRect(0, gy, W, 16);

    // Sunlit highlight along the grass edge
    ctx.fillStyle = 'rgba(255,255,255,0.22)';
    ctx.fillRect(0, gy, W, 2.5);

    // World-specific accent strip below grass
    const stageDecorColors = ['#5a9e3c','#2d6b20','#C2185B','#6D4C41','#388E3C','#880E4F'];
    ctx.fillStyle = stageDecorColors[(this.stage?.world || 1) - 1] || '#5a9e3c';
    ctx.fillRect(0, gy + 16, W, 5);

    // Scrolling grass tufts
    const tileW  = 38;
    const offset = this.camOffset % tileW;
    ctx.fillStyle = this.stage.groundColor || '#3d7a2c';
    for (let x = -tileW + offset; x < W + tileW; x += tileW) {
      ctx.beginPath();
      ctx.moveTo(x, gy + 16);
      ctx.lineTo(x + 6, gy + 4);
      ctx.lineTo(x + 12, gy + 16);
      ctx.fill();
    }

    for (const pit of this.pits) {
      const sx = pit.x - this.camOffset;
      if (sx > W || sx + pit.w < 0) continue;
      this._drawPit(ctx, sx, pit.w, gy, gc);
    }
  }

  // This world's painted ground strip (ground-w1 … ground-w6), if loaded.
  _groundSurface() { return ART_SURFACE.ground[(this.stage.world || 1) - 1] ?? 0.3; }

  _groundArt() {
    const img = this.sprites?.[`ground-w${this.stage.world || 1}`];
    return artReady(img) ? img : null;
  }

  // Raised ground: the world's soil with a grass (or stone, or snow) cap,
  // drawn to the bottom of the screen so it reads as solid, not floating.
  _drawTerrain(ctx) {
    const world = this.stage.world || 1;
    const soil = [['#96754E','#443A29'], ['#547565','#243B36'], ['#926375','#49384B'], ['#8A8478','#3F3A36'], ['#778F9B','#374A5B'], ['#5A3A36','#24161A']][world - 1];
    const cap = ['#7CB342', '#4E8F3A', '#F48FB1', '#A1887F', '#F5FBFF', '#3E2723'][world - 1];
    const gc = this.stage.groundColor || '#5a8a3c';
    if (this._fallenBamboo) {
      for (const t of this._fallenBamboo) this._drawBamboo(ctx, t, ++t.age);
      ArrayOps.compact(this._fallenBamboo, t => t.age < 40);
    }
    this._drawChambers(ctx);
    for (const t of this.terrain) {
      if (t.bamboo && t._felling != null) { this._drawFelling(ctx, t); continue; }
      if (t.bamboo) { this._drawBamboo(ctx, t); continue; }
      const sx = t.x - this.camOffset;
      if (sx > this._viewWidth || sx + t.w < 0) continue;
      const top = this.groundY - t.up;
      if (t.icy && t.up === 0) {
        drawIceCap(ctx, sx, top, t.w, this.player.k);
        continue;
      }
      const g = ctx.createLinearGradient(0, top, 0, this.H);
      g.addColorStop(0, soil[0]);
      g.addColorStop(1, soil[1]);
      ctx.fillStyle = g;
      ctx.beginPath(); ctx.roundRect(sx, top, t.w, this.H - top, [10, 10, 0, 0]); ctx.fill();
      const art = this._groundArt();
      if (art) {
        // the same painted ground as the floor, raised: same scale, its
        // grass on the top edge, the plain soil below where the strip ends
        const h = (this.H - this.groundY) / (1 - this._groundSurface()), lift = h * this._groundSurface();
        ctx.save();
        ctx.beginPath(); ctx.rect(sx, top - lift, t.w, this.H - top + lift); ctx.clip();
        drawStripX(ctx, art, sx, top - lift, t.w, h, -this.camOffset);
        // a raised block is taller than the strip: repeat its earth below
        const band = this._groundSurface() + (1 - this._groundSurface()) * 0.4, bh = h * (1 - band);
        for (let y = top - lift + h - 2; y < this.H; y += bh - 2) {
          drawStripX(ctx, art, sx, y, t.w, bh, -this.camOffset, band, 1);
        }
        ctx.restore();
        ctx.fillStyle = 'rgba(0,0,0,0.18)';
        ctx.fillRect(sx + t.w - 7, top + 10, 7, this.H - top - 10);
        if (t.icy) drawIceCap(ctx, sx, top, t.w, this.player.k);
        continue;
      }
      if (world === 4) {
        // ruin masonry
        ctx.strokeStyle = 'rgba(0,0,0,0.22)'; ctx.lineWidth = 2;
        for (let y = top + 34, row = 0; y < this.H; y += 30, row++) {
          ctx.beginPath(); ctx.moveTo(sx, y); ctx.lineTo(sx + t.w, y); ctx.stroke();
          for (let x = sx + (row % 2 ? 22 : 48); x < sx + t.w - 8; x += 52) {
            ctx.beginPath(); ctx.moveTo(x, y); ctx.lineTo(x, y + 30); ctx.stroke();
          }
        }
      }
      ctx.fillStyle = world === 2 || world === 1 ? gc : cap;
      ctx.beginPath(); ctx.roundRect(sx, top, t.w, 16, [10, 10, 4, 4]); ctx.fill();
      ctx.fillStyle = 'rgba(255,255,255,0.25)';
      ctx.fillRect(sx + 6, top + 1, t.w - 12, 2.5);
      ctx.fillStyle = 'rgba(0,0,0,0.18)';
      ctx.fillRect(sx + t.w - 7, top + 10, 7, this.H - top - 10);
      if (t.icy) drawIceCap(ctx, sx, top, t.w, this.player.k);
    }
  }

  // A gap reads as a gap: dark banks falling to moving water, with the
  // grass lip drawn over the edge so the rim is obvious.
  _drawPit(ctx, sx, w, gy, gc) {
    const bottom = this.H;
    if (!this._pitGrad || this._pitGradY !== gy) {
      // What fills a gap, by world: paddy water, river, blossom pond,
      // a dark ruin shaft, glacier melt, lava.
      const fills = [
        ['#7FAE6B', '#3E6B3A'], ['#4AA3C7', '#1B4A66'], ['#E59AB8', '#7A3D63'],
        ['#2A2433', '#0C0A10'], ['#BFE8F7', '#4C8DB0'], ['#FFB347', '#C2310E'],
      ][(this.stage.world || 1) - 1] || ['#4AA3C7', '#1B4A66'];
      const g = ctx.createLinearGradient(0, gy, 0, bottom);
      g.addColorStop(0, '#1b2a22');
      g.addColorStop(1, '#070d0a');
      const water = ctx.createLinearGradient(0, gy + this.groundH * 0.5, 0, bottom);
      water.addColorStop(0, fills[0]);
      water.addColorStop(1, fills[1]);
      this._pitGrad = g; this._waterGrad = water; this._pitGradY = gy;
    }
    ctx.fillStyle = this._pitGrad;
    ctx.fillRect(sx, gy, w, bottom - gy);
    const wy = gy + this.groundH * 0.5 + Math.sin(this._age * 0.05) * 2;
    ctx.fillStyle = this._waterGrad;
    ctx.fillRect(sx, wy, w, bottom - wy);
    // Painted water (lava in world 6) drifting downstream; world 4's ruin
    // shaft stays dark. Otherwise, white ripple dashes on the gradient.
    const world = this.stage.world || 1;
    const liquid = world === 4 ? null : this.sprites?.[world === 6 ? 'lava-strip' : 'water-strip'];
    if (artReady(liquid)) {
      const surf = world === 6 ? ART_SURFACE.lava : ART_SURFACE.water;
      const h = (bottom - wy) / (1 - surf);
      ctx.save();
      ctx.beginPath(); ctx.rect(sx, gy, w, bottom - gy); ctx.clip();
      drawStripX(ctx, liquid, sx, wy - h * surf, w, h, -this.camOffset + this._age * (world === 6 ? 0.15 : 0.4));
      ctx.restore();
    } else {
      // ripples drifting downstream
      ctx.fillStyle = 'rgba(255,255,255,0.35)';
      for (let i = 0; i < Math.ceil(w / 70); i++) {
        const rx = sx + ((i * 70 + this._age * 0.7) % w);
        ctx.fillRect(rx, wy + 6 + (i % 3) * 9, Math.min(22, sx + w - rx), 2);
      }
    }
    // bank walls
    ctx.fillStyle = 'rgba(0,0,0,0.35)';
    ctx.fillRect(sx, gy, 8, bottom - gy);
    ctx.fillRect(sx + w - 8, gy, 8, bottom - gy);
    // grass lips curling over each rim
    ctx.fillStyle = gc;
    ctx.beginPath();
    ctx.roundRect(sx - 6, gy, 14, 16, [0, 0, 8, 0]);
    ctx.roundRect(sx + w - 8, gy, 14, 16, [0, 0, 0, 8]);
    ctx.fill();
  }

  // ── HUD ──────────────────────────────────────────────────────
  /** Phones held sideways: under 440 CSS px tall. */
  _shortScreen() { return this.H < 440; }
  /** Lowest pixel row the HUD covers. */
  _hudBottom() { return this._shortScreen() ? 46 : 53; }
  _drawHUD(ctx) {
    this._drawTip(ctx);
    const p = this.player;
    ctx.save();
    const W = this.W, compact = W < 600;
    const pct = Math.max(0, Math.min(1, p.worldX / this.flag.worldX));
    const h = this._shortScreen() ? 40 : 46;
    const left = 62, right = W - 113, span = right - left;
    const middle = (left + right) / 2;
    const rail = ctx.createLinearGradient(0, 6, 0, h + 6);
    rail.addColorStop(0, '#403353f5'); rail.addColorStop(1, '#15142bf5');
    UI.panel(ctx, { x: 8, y: 6, w: W - 16, h }, rail, '#ffda8b');
    const heart = Math.min(10, span * .33 / Math.max(1, p.hp) / 2.4);
    for (let i = 0; i < p.hp; i++) {
      ctx.save(); ctx.translate(left + (i * 2.4 + 1) * heart, 6 + h * .4);
      ctx.scale(heart, heart);
      ctx.fillStyle = '#ff5361'; ctx.strokeStyle = '#ffcb9b'; ctx.lineWidth = .12;
      ctx.beginPath(); ctx.moveTo(0, .92);
      ctx.bezierCurveTo(-2, -.41, -.5, -1.4, 0, -.54);
      ctx.bezierCurveTo(.5, -1.4, 2, -.41, 0, .92); ctx.fill(); ctx.stroke();
      ctx.fillStyle = '#fff3cf'; ctx.beginPath(); ctx.arc(-.5, -.39, .18, 0, Math.PI * 2); ctx.fill();
      ctx.restore();
    }
    const count = `${this.collectedCoinIds.size}/${this.coins.length} sounds`;
    UI.text(ctx, count, right, h * .52, span * .48, compact ? 12 : 16, '#ffe58d', 'right');
    if (!this._relaxedMode) UI.text(ctx, `${this.timeLeft}s`, middle - span * .06, h * .52, span * .18, 11, UI.THEME.muted, 'center');
    const meterW = span, meterY = h - 4;
    ctx.fillStyle = '#77607a'; ctx.fillRect(left, meterY, meterW, 4);
    ctx.fillStyle = '#ffa92a'; ctx.fillRect(left, meterY, meterW * pct, 4);
    ctx.fillStyle = '#fff1a0'; ctx.beginPath(); ctx.arc(left + meterW * pct, meterY + 2, 4, 0, Math.PI * 2); ctx.fill();
    if (this.checkpoint && this.checkpoint.worldX < this.flag.worldX) {
      ctx.fillStyle = this.checkpoint.activated ? '#80f6b0' : '#ffedb5';
      ctx.fillRect(left + this.checkpoint.worldX / this.flag.worldX * meterW - 1, meterY - 2, 3, 8);
    }
    const active = p.powerUp ? 'Star' : p.shieldActive ? 'Shield ready' : p.canDoubleJump ? 'Double jump' : '';
    if (active && this._age > 285) UI.chip(ctx, active, 12, this._hudBottom() + 8, { size: 11 });
    ctx.restore();

    // ── Pause overlay (drawn after HUD so it covers everything)
    this._drawGateIntro(ctx);
    this._drawGiri(ctx);
    if (this._paused) { this._drawPauseOverlay(ctx); }

    // ── Boost bar (center-bottom when active)
    if (p.boostFrames > 0) {
      const pct = p.boostFrames / R_BOOST_DUR;
      const bw  = Math.min(220, this.W * 0.45);
      const bx  = (this.W - bw) / 2;
      const by  = this.groundY - 40;

      ctx.fillStyle = 'rgba(0,0,0,0.5)';
      ctx.beginPath(); ctx.roundRect(bx - 2, by - 2, bw + 4, 18, 6); ctx.fill();

      const grad = ctx.createLinearGradient(bx, 0, bx + bw, 0);
      grad.addColorStop(0, '#FFD700');
      grad.addColorStop(0.5, '#FF6F00');
      grad.addColorStop(1, '#FFD700');
      ctx.fillStyle = grad;
      ctx.beginPath(); ctx.roundRect(bx, by, bw * pct, 14, 4); ctx.fill();

      ctx.fillStyle   = '#fff';
      ctx.font        = 'bold 15px "Nunito", "Comic Sans MS", system-ui';
      ctx.textAlign   = 'center';
      const boostLabel = '⚡ SPEED UP!';
      ctx.fillText(boostLabel, this.W / 2, by - 7);
    }

    // ── Stomp combo badge (right side)
    if (this._stompCombo >= 2 && this._stompComboTimer > 0) {
      const pulse = 0.8 + 0.2 * Math.sin(this._age * 0.25);
      ctx.save();
      ctx.globalAlpha = pulse;
      ctx.font        = `bold ${14 + this._stompCombo * 3}px "Nunito", "Comic Sans MS", system-ui`;
      ctx.fillStyle   = '#FFD700';
      ctx.textAlign   = 'right';
      ctx.shadowColor = '#FF6F00'; ctx.shadowBlur = 8;
      ctx.fillText(`👟 STOMP ×${this._stompCombo}`, this.W - 12, this.groundY - 48);
      ctx.restore();
    }

    // ── Stage label (under the HUD) ─────────────────────────────
    // This is an orientation cue, not a permanent fixture. It used to sit in
    // the play area for the whole level as unbacked white text over painted
    // artwork — hard to read, and regularly overlapping the enemies and coins
    // the player is trying to look at. It now gets a chip for contrast and
    // retires once it has been read.
    const LABEL_HOLD = 240;   // ~4 s of actual play
    const LABEL_FADE = 45;
    const labelAlpha = this._age < LABEL_HOLD
      ? 1
      : Math.max(0, 1 - (this._age - LABEL_HOLD) / LABEL_FADE);
    if (labelAlpha > 0.01 && !(this.soundFork?.lowReward && this.soundFork.revealed)) {
      const stageLabel = (this.stage.world
        ? `${this.stage.world}-${this.stage.local}   ${this.stage.name}`
        : `Stage ${this.stage.id}: ${this.stage.name}`).trim();
      ctx.save();
      ctx.globalAlpha = labelAlpha;
      ctx.font      = 'bold 16px "Nunito", "Comic Sans MS", system-ui';
      ctx.textAlign = 'left';
      ctx.textBaseline = 'alphabetic';
      // Under the HUD, centred: at Riku's feet it hid him at the start of
      // every stage, and on phones it sat under the arrow buttons too.
      const ty = this._hudBottom() + 26;
      const tw = Math.min(ctx.measureText(stageLabel).width, this.W - 40);
      const tx = (this.W - tw) / 2;
      ctx.fillStyle = '#632133'; ctx.strokeStyle = '#ffe098'; ctx.lineWidth = 1.5;
      ctx.beginPath(); ctx.moveTo(tx - 19, ty - 19); ctx.lineTo(tx + tw + 19, ty - 19);
      ctx.lineTo(tx + tw + 12, ty - 6); ctx.lineTo(tx + tw + 19, ty + 7);
      ctx.lineTo(tx - 19, ty + 7); ctx.lineTo(tx - 12, ty - 6);
      ctx.closePath(); ctx.fill(); ctx.stroke();
      ctx.fillStyle = '#fff5d5';
      ctx.fillText(stageLabel, tx, ty, tw);
      ctx.restore();
    }

    ctx.textBaseline = 'alphabetic';
    ctx.textAlign    = 'left';
  }

  // ── Pause ─────────────────────────────────────────────────────
  _togglePause() {
    this._paused = !this._paused;
    if (this._paused) {
      this._gateAudioSeq++;
      this.audio?.stopLearningAudio?.();
      this.audio?.speakCue?.('Paused. Resume, or quit to map.');
    } else this.audio?.stopSpeech?.();
    if (this._paused) {
      // Clear held keys so player doesn't resume moving when unpaused
      this.keys.left  = false;
      this.keys.right = false;
      this.player.releaseJump();
      this.player.cancelBufferedJump();
      this._resetSwipe();
      this.canvas?.parentElement?.querySelectorAll('.dpad-btn.held').forEach(b => b.classList.remove('held'));
    }
  }

  _drawPauseOverlay(ctx) {
    // Same panel language as the menus: ink card, gold rule, one primary
    // action in lacquer. The old version was a gold-outlined box with a green
    // and a red button and read as a different game.
    const cx = this.W / 2;
    const cy = this.H / 2;
    ctx.save();
    ctx.fillStyle = 'rgba(6,4,10,0.74)';
    ctx.fillRect(0, 0, this.W, this.H);

    const pw = Math.min(320, this.W * 0.76);
    const ph = 196;
    const px = cx - pw / 2, py = cy - ph / 2;
    ctx.fillStyle = 'rgba(18,12,20,0.94)';
    ctx.strokeStyle = UI.THEME.goldDim;
    ctx.lineWidth = 1.5;
    ctx.beginPath(); ctx.roundRect(px, py, pw, ph, 18); ctx.fill(); ctx.stroke();

    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.font = `900 ${Math.round(Math.min(30, pw * 0.11))}px ${UI.THEME.font}`;
    ctx.fillStyle = UI.THEME.rice;
    ctx.fillText('Paused', cx, py + 36);

    const rw = Math.min(160, pw * 0.55);
    const grad = ctx.createLinearGradient(cx - rw / 2, 0, cx + rw / 2, 0);
    grad.addColorStop(0, 'rgba(242,193,78,0)');
    grad.addColorStop(0.5, UI.THEME.gold);
    grad.addColorStop(1, 'rgba(242,193,78,0)');
    ctx.fillStyle = grad;
    ctx.fillRect(cx - rw / 2, py + 58, rw, 2);

    const btnW = pw - 44, btnH = 46;
    const resumeY = py + 74;
    const g2 = ctx.createLinearGradient(0, resumeY, 0, resumeY + btnH);
    g2.addColorStop(0, '#D8433A'); g2.addColorStop(1, UI.THEME.lacquerDk);
    ctx.fillStyle = g2;
    ctx.strokeStyle = 'rgba(255,226,168,0.55)'; ctx.lineWidth = 2;
    ctx.beginPath(); ctx.roundRect(px + 22, resumeY, btnW, btnH, 13); ctx.fill(); ctx.stroke();
    ctx.font = `900 ${Math.round(Math.min(19, pw * 0.068))}px ${UI.THEME.font}`;
    ctx.fillStyle = '#FFF8E9';
    ctx.fillText('Resume', cx, resumeY + btnH / 2);
    this._pauseResumeBtnRect = { x: px + 22, y: resumeY, w: btnW, h: btnH };

    const quitY = resumeY + btnH + 12;
    ctx.fillStyle = 'rgba(28,18,26,0.85)';
    ctx.strokeStyle = UI.THEME.stroke; ctx.lineWidth = 1;
    ctx.beginPath(); ctx.roundRect(px + 22, quitY, btnW, btnH - 6, 13); ctx.fill(); ctx.stroke();
    ctx.font = `800 ${Math.round(Math.min(15, pw * 0.055))}px ${UI.THEME.font}`;
    ctx.fillStyle = UI.THEME.muted;
    ctx.fillText('Quit to map', cx, quitY + (btnH - 6) / 2);
    this._pauseQuitBtnRect = { x: px + 22, y: quitY, w: btnW, h: btnH - 6 };
    ctx.restore();
  }

  // ── Public getters for battle phase ─────────────────────────
  getCollectedPhonemes() { return this.collectedPhonemes.slice(); }
  getCollectedCount()    { return ArrayOps.countWhere(this.coins, COLLECTED); }
}

// ============================================================
// ENDLESS RUNNER ENGINE — appended to runnerEngine.js
// Auto-scrolling infinite runner with procedural world,
// power-ups, combo system, background zones, and DinoGates.
// ============================================================

// ── Endless constants ─────────────────────────────────────────
const E_GRAVITY     = 0.65;
const E_JUMP_VEL    = -16.5;
const E_JUMP_CUT    = 0.45;
const E_JUMP_HOLD   = 13;
const E_COYOTE      = 7;
const E_JUMP_BUFFER = 10;
const E_GROUND_H    = 80;
const E_BASE_SPEED  = 5.2;
const E_MAX_SPEED   = 14.0;
const E_SPEED_ACCEL = 0.00018; // per frame speed increase
const E_CHUNK_W     = 700;     // world units per chunk

// ── Background zones ─────────────────────────────────────────
const E_ZONES = [
  { minDist:0,    name:"Rice Paddy",      skyTop:"#87CEEB", skyBot:"#c5e8f8", groundCol:"#5a8a3c", groundTop:"#7ab84e", accentCol:"#ff6b35", cloudCol:"rgba(255,255,255,0.8)" },
  { minDist:500,  name:"Bamboo Forest",   skyTop:"#2d5a1b", skyBot:"#4a8a2e", groundCol:"#1a3a10", groundTop:"#2E7D32", accentCol:"#8BC34A", cloudCol:"rgba(255,255,255,0.4)" },
  { minDist:1000, name:"Cherry Temple",   skyTop:"#FFB7C5", skyBot:"#FF8FAB", groundCol:"#C2185B", groundTop:"#E91E63", accentCol:"#FF80AB", cloudCol:"rgba(255,240,245,0.7)" },
  { minDist:1500, name:"Ancient Ruins",   skyTop:"#795548", skyBot:"#a1887f", groundCol:"#4E342E", groundTop:"#6D4C41", accentCol:"#FF9800", cloudCol:"rgba(200,180,160,0.5)" },
  { minDist:2500, name:"Mountain Peaks",  skyTop:"#0D47A1", skyBot:"#42A5F5", groundCol:"#1B5E20", groundTop:"#388E3C", accentCol:"#4CAF50", cloudCol:"rgba(220,240,255,0.8)" },
  { minDist:4000, name:"Volcanic Peak",   skyTop:"#1a0000", skyBot:"#B71C1C", groundCol:"#4a0000", groundTop:"#880E4F", accentCol:"#FF6F00", cloudCol:"rgba(255,100,0,0.3)"   },
];

// ── Chunk pattern types ───────────────────────────────────────
const E_CHUNK_TYPES = ['safe','platform','gap','spike','ptero','zigzag','stair','gate'];

// Step 6: formal ES6 DinoGate entity used by endless runner chunks.
class DinoGate {
  constructor(screenX, y, w = 60, h = 120) {
    this.screenX = screenX;
    this.y = y;
    this.w = w;
    this.h = h;
    this.triggered = false;
    this.word = null;
  }

  scroll(dx) { this.screenX -= dx; }
}

// ─────────────────────────────────────────────────────────────
// ENDLESS PLAYER — thin wrapper around identical physics logic
// ─────────────────────────────────────────────────────────────
class EndlessPlayer {
  constructor(groundY, H) {
    this.h  = Math.round(H * 0.14);
    this.w  = Math.round(this.h * 0.8);
    this.x  = 0; // screen X (fixed)
    this.y  = groundY - this.h;
    this.vy = 0;
    this.onGround = true;
    this.hp = 3;
    this.invincible = 0;
    // Jump mechanics
    this._holding   = false;
    this._holdFrames = 0;
    this._coyote    = 0;
    this._buffer    = 0;
    // Power-up state
    this.shield   = false;
    this.dblJump  = false;
    this._dblUsed = false;
    this._magnet  = 0;    // frames remaining
    this._slow    = 0;    // frames remaining
    this._dblJumpT= 0;    // frames remaining
    // Animation
    this._anim    = 0;    // frame counter
    this._landSquash = 0;
    this._wasOnGround = false;
    this._jumpFlash = 0;
  }

  get alive() { return this.hp > 0; }

  jump(audio) {
    const canJump = this.onGround || this._coyote > 0 ||
                    (this.dblJump && !this._dblUsed);
    if (!canJump) { this._buffer = E_JUMP_BUFFER; return; }
    if (!this.onGround && this._coyote <= 0) this._dblUsed = true; // double jump used
    this.vy          = E_JUMP_VEL;
    this.onGround    = false;
    this._coyote     = 0;
    this._holding    = true;
    this._holdFrames = 0;
    this._jumpFlash  = 6;
    if (audio) audio.sfxJump();
  }

  releaseJump() {
    if (this._holding && this.vy < 0) this.vy *= E_JUMP_CUT;
    this._holding = false;
  }

  update(groundY, platforms, dtScale = 1) {
    this._wasOnGround = this.onGround;
    this._anim++;
    if (this.invincible > 0)  this.invincible -= dtScale;
    if (this._magnet > 0)     this._magnet -= dtScale;
    if (this._slow > 0)       this._slow -= dtScale;
    if (this._dblJumpT > 0)   { this._dblJumpT -= dtScale; this.dblJump = this._dblJumpT > 0; if (!this.dblJump) this._dblUsed = false; }
    if (this._landSquash > 0) this._landSquash -= dtScale;
    if (this._jumpFlash  > 0) this._jumpFlash -= dtScale;
    if (this._buffer > 0)     this._buffer -= dtScale;
    if (this._holding) {
      this._holdFrames += dtScale;
      if (this._holdFrames > E_JUMP_HOLD) this._holding = false;
    }

    // Gravity
    this.vy = Math.min(this.vy + E_GRAVITY * dtScale, 20);
    this.y += this.vy * dtScale;

    // Ground collision
    this.onGround = false;
    const gnd = groundY - this.h;
    if (this.y >= gnd) { this.y = gnd; this.vy = 0; this.onGround = true; }

    // Platform collision (only when falling)
    if (this.vy >= 0) {
      for (const p of platforms) {
        const px = p.screenX, pw = p.w, py = p.y;
        if (this.x + this.w > px && this.x < px + pw) {
          const playerBot = this.y + this.h;
          const prevBot   = playerBot - this.vy;
          if (prevBot <= py && playerBot >= py) {
            this.y = py - this.h; this.vy = 0; this.onGround = true; break;
          }
        }
      }
    }

    // Coyote time
    if (this._wasOnGround && !this.onGround && this.vy > 0) {
      this._coyote = E_COYOTE;
    } else if (this.onGround) {
      this._coyote = 0; this._dblUsed = false;
    } else if (this._coyote > 0) {
      this._coyote -= dtScale;
    }

    // Landing
    if (this.onGround && !this._wasOnGround) {
      this._landSquash = 8;
      if (this._buffer > 0) {
        this._buffer = 0;
        this.vy = E_JUMP_VEL;
        this.onGround = false;
        this._holding = true;
        this._holdFrames = 0;
      }
    }
  }

  draw(ctx, screenX, sprites, equipped, age) {
    const x = screenX;
    const squash = this._landSquash > 0 ? (1 + 0.25 * (this._landSquash / 8)) : 1;
    const stretch = this._landSquash > 0 ? (1 - 0.18 * (this._landSquash / 8)) : 1;
    const blink = this.invincible > 0 && Math.floor(this.invincible / 4) % 2 === 0;

    ctx.save();
    ctx.translate(x + this.w / 2, this.y + this.h);
    ctx.scale(squash, stretch);
    ctx.translate(-(this.w / 2), -this.h);

    if (blink) { ctx.globalAlpha = 0.45; }

    const key = !this.onGround ? (this.vy < -.75 ? 'riku-jump-1' : 'riku-fall')
      : this._landSquash > 5 ? 'riku-land' : `riku-walk-${Math.floor(age / 8) % 4 + 1}`;
    window.TrailGear?.cape(ctx, equipped, this.w / 2, this.h, this.h * .9, 1, age);
    const usedSprite = drawRikuFrame(ctx, sprites, key, 1, this.w / 2, this.h, this.h * .9, this.w * 1.18);

    if (!usedSprite) {
      // Procedural Riku drawing — cute samurai rice ball
      const W = this.w, H = this.h;
      const bobY = this.onGround ? Math.sin(age * 0.18) * 2 : 0;

      // Body (white rice ball, rounded)
      ctx.fillStyle = '#F5F5DC';
      ctx.beginPath();
      ctx.ellipse(W/2, H*0.55 + bobY, W*0.42, H*0.38, 0, 0, Math.PI*2);
      ctx.fill();
      ctx.strokeStyle = '#ccc'; ctx.lineWidth = 1.5; ctx.stroke();

      // Samurai helmet / hat
      const hatEmoji = equipped?.hat;
      if (hatEmoji === 'hat-ninja') {
        ctx.fillStyle = '#222'; ctx.beginPath();
        ctx.ellipse(W/2, H*0.22 + bobY, W*0.38, H*0.18, 0, 0, Math.PI*2); ctx.fill();
      } else if (hatEmoji === 'hat-crown') {
        ctx.fillStyle = '#FFD700';
        ctx.fillRect(W*0.2, H*0.12 + bobY, W*0.6, H*0.12);
        [0.25,0.5,0.75].forEach(p => {
          ctx.beginPath(); ctx.moveTo(W*p, H*0.12 + bobY);
          ctx.lineTo(W*p - W*0.06, H*0.02 + bobY);
          ctx.lineTo(W*p + W*0.06, H*0.02 + bobY); ctx.closePath(); ctx.fill();
        });
      } else if (hatEmoji === 'hat-mushroom') {
        ctx.fillStyle = '#cc2200';
        ctx.beginPath(); ctx.ellipse(W/2, H*0.18 + bobY, W*0.38, H*0.16, 0, 0, Math.PI*2); ctx.fill();
        ctx.fillStyle = '#fff';
        [[0.35,0.15],[0.6,0.2],[0.5,0.08]].forEach(([px,py]) => {
          ctx.beginPath(); ctx.ellipse(W*px, H*py + bobY, W*0.07, H*0.06, 0, 0, Math.PI*2); ctx.fill();
        });
      } else if (hatEmoji === 'hat-star') {
        ctx.fillStyle = '#FFD700'; ctx.font = `${H*0.22}px serif`;
        ctx.textAlign = 'center'; ctx.fillText('⭐', W/2, H*0.22 + bobY);
      } else {
        // Default samurai helmet
        ctx.fillStyle = '#CC0000';
        ctx.beginPath(); ctx.ellipse(W/2, H*0.2 + bobY, W*0.36, H*0.17, 0, 0, Math.PI*2); ctx.fill();
        ctx.fillStyle = '#AA0000';
        ctx.fillRect(W*0.15, H*0.26 + bobY, W*0.7, H*0.06);
      }

      // Eyes
      const eyeY = H*0.48 + bobY;
      ctx.fillStyle = '#222';
      ctx.beginPath(); ctx.ellipse(W*0.38, eyeY, W*0.05, H*0.05, 0, 0, Math.PI*2); ctx.fill();
      ctx.beginPath(); ctx.ellipse(W*0.62, eyeY, W*0.05, H*0.05, 0, 0, Math.PI*2); ctx.fill();

      // Blush marks
      ctx.fillStyle = 'rgba(255,100,100,0.5)';
      ctx.beginPath(); ctx.ellipse(W*0.28, H*0.52 + bobY, W*0.07, H*0.04, 0, 0, Math.PI*2); ctx.fill();
      ctx.beginPath(); ctx.ellipse(W*0.72, H*0.52 + bobY, W*0.07, H*0.04, 0, 0, Math.PI*2); ctx.fill();

      // Sword
      const swordEmojis = { 'sword-golden':'⚔️','sword-fire':'🔥','sword-ice':'❄️','sword-thunder':'⚡','sword-rainbow':'🌈' };
      const swordCol = window.TrailGear?.blade(equipped) || (equipped?.sword === 'sword-fire' ? '#FF4400' :
                       equipped?.sword === 'sword-ice'  ? '#00BFFF' :
                       equipped?.sword === 'sword-thunder' ? '#FFD700' :
                       equipped?.sword === 'sword-rainbow' ? `hsl(${age*3%360},90%,60%)` :
                       equipped?.sword === 'sword-golden'  ? '#FFD700' : '#aaa');
      const swingAng = this.onGround ? Math.sin(age * 0.2) * 0.15 : -0.5;
      ctx.save();
      ctx.translate(W*0.85, H*0.55 + bobY);
      ctx.rotate(swingAng);
      ctx.strokeStyle = swordCol; ctx.lineWidth = 3; ctx.lineCap = 'round';
      ctx.beginPath(); ctx.moveTo(0, 0); ctx.lineTo(0, -H*0.5); ctx.stroke();
      ctx.fillStyle = '#888'; ctx.fillRect(-W*0.1, -H*0.04, W*0.2, H*0.04);
      ctx.restore();

      // Shield glow
      if (this.shield) {
        ctx.strokeStyle = 'rgba(100,200,255,0.7)'; ctx.lineWidth = 3;
        ctx.beginPath(); ctx.ellipse(W/2, H*0.55 + bobY, W*0.5, H*0.42, 0, 0, Math.PI*2); ctx.stroke();
      }

      // Double-jump glow
      if (this.dblJump && !this.onGround) {
        ctx.strokeStyle = `rgba(255,215,0,${0.5 + 0.3*Math.sin(age*0.3)})`; ctx.lineWidth = 2;
        ctx.beginPath(); ctx.ellipse(W/2, H*0.55 + bobY, W*0.55, H*0.45, 0, 0, Math.PI*2); ctx.stroke();
      }

      // Magnet effect glow
      if (this._magnet > 0) {
        ctx.fillStyle = `rgba(255,0,200,${0.3 + 0.2*Math.sin(age*0.25)})`;
        ctx.beginPath(); ctx.arc(W/2, H/2 + bobY, W*0.7, 0, Math.PI*2); ctx.fill();
      }

      // Companion
      if (equipped?.comp && equipped.comp !== 'comp-none') {
        const compEmoji = { 'comp-baby-rex':'🦖','comp-duck':'🦆','comp-koi':'🐠','comp-panda':'🐼' };
        const ce = compEmoji[equipped.comp] || '🐾';
        const compBob = Math.sin(age * 0.15 + 1) * 4;
        ctx.font = `${H*0.28}px serif`; ctx.textAlign = 'center';
        ctx.fillText(ce, -W*0.5, H*0.55 + compBob);
      }
    }

    ctx.restore();
  }
}

// ─────────────────────────────────────────────────────────────
// ENDLESS PARTICLE SYSTEM
// ─────────────────────────────────────────────────────────────
class EndlessParticle {
  constructor(x, y, opts = {}) {
    this.x  = x; this.y = y;
    this.vx = (opts.vx !== undefined) ? opts.vx : (Math.random()-0.5)*6;
    this.vy = (opts.vy !== undefined) ? opts.vy : (Math.random()-0.5)*6 - 2;
    this.r  = opts.r  || (4 + Math.random() * 6);
    this.color = opts.color || '#FFD700';
    this.life  = 1;
    this.decay = opts.decay || 0.025;
    this.gravity = opts.gravity !== undefined ? opts.gravity : 0.25;
    this.type  = opts.type || 'circle'; // circle | star | slice | text
    this.text  = opts.text || '';
    this.scale = opts.scale || 1;
    this._ang  = Math.random() * Math.PI * 2;
    this._spin = (Math.random()-0.5) * 0.2;
  }
  update(dt = 1 / 60) {
    this.x  += this.vx;
    this.y  += this.vy;
    this.vy += this.gravity;
    this.vx *= 0.96;
    this.life -= this.decay;
    this._ang += this._spin;
  }
  draw(ctx) {
    if (this.life <= 0) return;
    ctx.save();
    ctx.globalAlpha = Math.max(0, this.life);
    ctx.translate(this.x, this.y);
    ctx.rotate(this._ang);
    ctx.scale(this.scale, this.scale);
    if (this.type === 'text') {
      ctx.font = `bold ${Math.round(this.r * 3)}px Arial Black, sans-serif`;
      ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
      ctx.fillStyle = this.color;
      ctx.strokeStyle = 'rgba(0,0,0,0.5)'; ctx.lineWidth = 3;
      ctx.strokeText(this.text, 0, 0);
      ctx.fillText(this.text, 0, 0);
    } else if (this.type === 'star') {
      ctx.fillStyle = this.color;
      const spikes = 5; const ro = this.r; const ri = this.r * 0.4;
      ctx.beginPath();
      for (let i = 0; i < spikes * 2; i++) {
        const ra = (i % 2 === 0) ? ro : ri;
        const a  = (i / (spikes * 2)) * Math.PI * 2 - Math.PI / 2;
        i === 0 ? ctx.moveTo(Math.cos(a)*ra, Math.sin(a)*ra)
                : ctx.lineTo(Math.cos(a)*ra, Math.sin(a)*ra);
      }
      ctx.closePath(); ctx.fill();
    } else {
      ctx.fillStyle = this.color;
      ctx.beginPath(); ctx.arc(0, 0, this.r, 0, Math.PI*2); ctx.fill();
    }
    ctx.restore();
  }
  isDead() { return this.life <= 0; }
}

// ─────────────────────────────────────────────────────────────
// ENDLESS RUNNER ENGINE
// ─────────────────────────────────────────────────────────────
class EndlessRunnerEngine {
  constructor(canvas, sprites, audio, progress, logicalW, logicalH) {
    this.canvas   = canvas;
    this.ctx      = canvas.getContext('2d');
    this.sprites  = sprites || {};
    this.audio    = audio;
    this.progress = progress;

    this.W = logicalW || canvas.clientWidth  || 480;
    this.H = logicalH || canvas.clientHeight || 700;
    this.groundY = this.H - E_GROUND_H;

    // World state
    this._worldX   = 0;  // how far we've scrolled (world units)
    this._distM    = 0;  // distance in meters (worldX / 60)
    this._lastMilestoneM = 0;  // last milestone distance awarded
    this._milestoneBanner = null; // { text, life, color, tier }
    this._flashOverlay = null;    // { color, alpha } — full-screen color flash for big moments
    this._speed    = E_BASE_SPEED;
    this._age      = 0;

    // Equipped items
    this._equipped = progress ? progress.getEquipped() : {};
    this._equippedEffects = progress?.getEquippedEffects?.() || {};
    this._swordId  = this._equipped.sword || 'sword-basic';

    // Player
    this.player = new EndlessPlayer(this.groundY, this.H);
    this.player.x = Math.round(this.W * 0.28);
    if (this._equippedEffects.runnerDoubleJump) {
      this.player.dblJump = true;
      this.player._dblJumpT = 999999;
    }
    if (this._equippedEffects.starterShield) {
      this._shieldActive = true;
      this.player.shield = true;
    }

    // World objects (all in screen-relative coords, managed as scrolling)
    this._platforms = [];  // { screenX, y, w, h }
    this._spikes    = [];  // { screenX, y, w, h, type }
    this._grains    = [];  // { screenX, y, r, collected, wobble }
    this._powerItems= [];  // { screenX, y, type, collected }
    this._pterodactyls = []; // { screenX, y, amplitude, phase, speed }
    this._gates     = [];  // { screenX, y, w, h, triggered }

    // Object pools (reduce allocations on long endless sessions).
    this._grainPool = [];
    this._spikePool = [];

    // Chunk generation
    this._nextChunkX = this.W;   // screen X where next chunk starts
    this._chunkNumber = 0;
    this._chunksSinceGate = 0;
    this._chunksSinceHazard = 0;
    this._lastGateAt  = -999;
    this._inBattle    = false;

    // Scoring
    this.score    = 0;
    this.grains   = 0;  // rice grains collected this run
    this._riceScoreMult = 1; // rises as grains are chained together
    this.combo    = 0;
    this.maxCombo = 0;
    this._perfectBlends = 0;

    // Screen shake
    this._shake    = 0;
    this._shakeAmt = 0;

    // Slow-mo
    this._slowFactor = 1;

    // Particles
    this._particles = [];

    // HUD combo display
    this._comboAlpha   = 0;
    this._comboScale   = 1;
    this._comboTimeout = 0;
    this._zoneFlash    = 0;
    this._zoneLabel    = '';

    // Background layers
    this._clouds = this._initClouds();
    this._bgDecor= this._initBgDecor();
    this._currentZone = E_ZONES[0];
    this._zoneTransition = 0;
    this._prevZone = null;

    // Power-up active state
    this._magnetTimer   = 0;   // frames
    this._slowTimer     = 0;
    this._dblJumpTimer  = 0;
    this._autoBlend     = false;
    // Keep starter-shield state from equipped effects (set above) intact.
    this._shieldActive  = !!this._equippedEffects.starterShield;
    this._activePowerup = null;
    this._powerupTimer  = 0;

    // Input
    this.keys = { jump: false, jumpHeld: false };
    this._touchStartY = null;
    this._dpadAbort   = null;
    this._bindInput();

    // Flags
    this.done    = false;
    this._paused = false;
    this.outcome = null; // 'gate' | 'dead'
    this._pendingGateData = null; // word data for battle

    // Generate initial world
    this._generateInitialChunks();
  }

  // ── Input ─────────────────────────────────────────────────────
  _acceptRunInput() { return !this.done && !this._inBattle; }

  _bindInput() {
    this._dpadAbort = new AbortController();
    const sig = { signal: this._dpadAbort.signal };
    const onKey = (e) => {
      if (!this._acceptRunInput() || e.defaultPrevented || e.target?.closest?.('button, input, select, textarea, a')) return;
      const a = Input.actionOf(e.code);
      if (a === 'pause') { e.preventDefault(); if (e.type === 'keydown' && !e.repeat) this._togglePause(); return; }
      if (a !== 'jump' || this._paused) return;
      e.preventDefault();
      if (e.type === 'keydown' && !e.repeat) this.player.jump(this.audio);
      if (e.type === 'keyup') this.player.releaseJump();
    };
    window.addEventListener('keydown', onKey, sig);
    window.addEventListener('keyup',   onKey, sig);

    const onTouch = (e) => {
      if (e.type === 'touchstart') {
        e.preventDefault();
        if (!this._acceptRunInput() || this._paused || !e.touches?.length) return;
        this._touchStartY = e.touches[0].clientY;
        this.player.jump(this.audio);
      }
      if (e.type === 'touchend' || e.type === 'touchcancel') { this.player.releaseJump(); this._touchStartY = null; }
    };
    this.canvas.addEventListener('touchstart', onTouch, { passive:false, signal:this._dpadAbort.signal });
    this.canvas.addEventListener('touchend',   onTouch, sig);
    this.canvas.addEventListener('touchcancel', onTouch, sig);

    // Mouse click for desktop
    this.canvas.addEventListener('mousedown', (e) => {
      if (this._acceptRunInput() && !this._paused) this.player.jump(this.audio);
    }, sig);
    this.canvas.addEventListener('mouseup', () => this.player.releaseJump(), sig);
  }

  bindDpad(leftBtn, rightBtn, jumpBtn) {
    // The buttons get their own controller. Sharing _dpadAbort with
    // _bindInput meant binding the buttons aborted the keyboard, canvas-tap
    // and mouse listeners: Space, P and tapping the track did nothing.
    if (this._buttonAbort) this._buttonAbort.abort();
    this._buttonAbort = new AbortController();
    const sig = { signal: this._buttonAbort.signal };
    // Only jump button matters for endless
    const doJump  = (e) => { e.preventDefault(); if (!this._acceptRunInput() || this._paused) return; this.player.jump(this.audio); jumpBtn.classList.add('held'); };
    const endJump = (e) => { e.preventDefault(); this.player.releaseJump(); jumpBtn.classList.remove('held'); };
    jumpBtn.addEventListener('touchstart', doJump,  { passive:false, signal:this._buttonAbort.signal });
    jumpBtn.addEventListener('touchend',   endJump, sig);
    jumpBtn.addEventListener('touchcancel',endJump, sig);
    jumpBtn.addEventListener('mousedown',  doJump,  sig);
    jumpBtn.addEventListener('mouseup',    endJump, sig);
    jumpBtn.addEventListener('mouseleave', endJump, sig);
  }

  // ── Background init ───────────────────────────────────────────
  _initClouds() {
    const clouds = [];
    for (let i = 0; i < 6; i++) {
      clouds.push({
        x: Math.random() * this.W, y: 40 + Math.random() * (this.H * 0.3),
        w: 60 + Math.random() * 80, speed: 0.3 + Math.random() * 0.4, alpha: 0.5 + Math.random() * 0.4,
      });
    }
    return clouds;
  }

  _initBgDecor() {
    // Parallax decoration elements (trees, columns, etc.)
    const decor = [];
    for (let i = 0; i < 8; i++) {
      decor.push({ x: i * (this.W / 4), layer: 1 + Math.floor(Math.random() * 3), type: Math.random() > 0.5 ? 'tree' : 'bamboo' });
    }
    return decor;
  }

  // ── Zone management ──────────────────────────────────────────
  _updateZone() {
    const dist = this._distM;
    let zone = E_ZONES[0];
    for (const z of E_ZONES) { if (dist >= z.minDist) zone = z; }
    if (zone !== this._currentZone) {
      this._prevZone    = this._currentZone;
      this._currentZone = zone;
      this._zoneFlash   = 180; // frames of transition effect
      this._zoneLabel   = zone.name;
      if (this.audio) this.audio.sfxZoneChange();
    }
  }

  // ── World generation ─────────────────────────────────────────
  _generateInitialChunks() {
    // First few chunks are safe (grace period)
    this._spawnSafeChunk(this.W);
    this._spawnSafeChunk(this.W + E_CHUNK_W);
    this._nextChunkX = this.W + E_CHUNK_W * 2;
    // Fill with grain patterns on ground
    this._spawnGrainLine(this.W * 0.5, this.groundY - 30, 6, 35);
  }

  _generateNextChunk() {
    const dist = this._distM;
    // _nextChunkX is a world position; everything below places things in
    // screen space (they scroll left by dx each frame). Using the world
    // position directly put each chunk ever further off the right edge as
    // a run went on — ~60,000px off-screen by 1,000m.
    const x    = this._nextChunkX - this._worldX;
    this._nextChunkX += E_CHUNK_W;
    this._chunksSinceGate++;
    this._chunksSinceHazard++;

    // A predictable line in a safe chunk, not a chance of a higher payout.
    if (++this._chunkNumber % 6 === 0) {
      this._spawnGrainLine(x + 145, this.groundY - 35, 8, 50);
      return;
    }

    // Always safe at start
    if (dist < 80) { this._spawnSafeChunk(x); return; }

    // DinoGate frequency: starts rare (grace period), ramps as distance grows.
    // Minimum 7 chunks so at max speed (~14px/f) gates are at least ~6s apart.
    const gateInterval = Math.max(7, 18 - Math.floor(dist / 350));
    if (this._chunksSinceGate >= gateInterval) {
      this._spawnGateChunk(x);
      this._chunksSinceGate = 0;
      return;
    }

    // Difficulty scaling (0-1)
    const d = Math.min(1, dist / 2000);
    const rand = Math.random();

    if (this._chunksSinceHazard >= 2 && rand < 0.12 + d * 0.18) {
      this._spawnGapChunk(x);
      this._chunksSinceHazard = 0;
    } else if (rand < 0.2 + d * 0.12) {
      this._spawnPlatformChunk(x);
    } else if (this._chunksSinceHazard >= 1 && rand < 0.34 + d * 0.12) {
      this._spawnSpikeChunk(x);
      this._chunksSinceHazard = 0;
    } else if (dist > 300 && rand < 0.46 + d * 0.16) {
      this._spawnPteroChunk(x);
    } else if (dist > 450 && rand < 0.63) {
      this._spawnZigzagChunk(x);
    } else if (dist > 650 && rand < 0.78) {
      this._spawnStairChunk(x);
    } else {
      this._spawnSafeChunk(x);
    }

    // Maybe drop a power-up
    if (Math.random() < 0.14) this._spawnPowerItem(x + E_CHUNK_W * 0.5, this.groundY - 80);

    // Keep the amount fixed; only the path through the grains varies.
    for (let i = 0; i < 5; i++) {
      const gx = x + 50 + Math.random() * (E_CHUNK_W - 100);
      const gy = this.groundY - 30 - Math.random() * 60;
      this._grains.push(this._acquireGrain(gx, gy, 8, Math.random() * Math.PI * 2));
    }
  }

  _spawnSafeChunk(x) {
    // Flat ground, maybe a small jump opportunity, coins
    this._spawnGrainLine(x + 80, this.groundY - 35, 5, 35);
  }

  _spawnPlatformChunk(x) {
    // Floating platform with grains on top
    const pw = 100 + Math.random() * 80;
    const py = this.groundY - 100 - Math.random() * 80;
    this._platforms.push({ screenX: x + 150, y: py, w: pw, h: 18 });
    this._spawnGrainLine(x + 165, py - 25, 4, 25);
  }

  _spawnGapChunk(x) {
    // A gap in the ground — represented by pooled obstacle object.
    const gapW = 80 + Math.random() * 60;
    this._spikes.push(this._acquireSpike(x + E_CHUNK_W * 0.4, this.groundY - 20, gapW, 20 + this.H, 'gap'));
  }

  _spawnSpikeChunk(x) {
    // Ground spikes — density scales with distance for escalating danger
    const dist = this._distM;
    const maxExtra = dist > 1500 ? 4 : dist > 800 ? 3 : dist > 400 ? 2 : 1;
    const numSpikes = 1 + Math.floor(Math.random() * (maxExtra + 1));
    const spacing = dist > 1200 ? 40 : 45; // tighter at high distance
    const startX = x + 100 + Math.random() * 100;
    for (let i = 0; i < numSpikes; i++) {
      this._spikes.push(this._acquireSpike(startX + i * spacing, this.groundY - 26, 28, 26, 'spike'));
    }
  }

  _spawnPteroChunk(x) {
    // Flying pterodactyl at variable height
    const baseY = this.groundY * 0.25 + Math.random() * (this.groundY * 0.45);
    this._pterodactyls.push({
      screenX: x + 200, y: baseY,
      amplitude: 25 + Math.random() * 30,
      phase: Math.random() * Math.PI * 2,
      speed: this._speed * 0.6,
      h: 28, w: 55, defeated: false,
    });
  }

  _spawnZigzagChunk(x) {
    for (let i = 0; i < 6; i++) {
      const gy = this.groundY - 90 - (i % 2) * 70;
      this._grains.push(this._acquireGrain(x + 120 + i * 80, gy, 8, i * 0.5));
    }
  }

  _spawnStairChunk(x) {
    for (let i = 0; i < 4; i++) {
      const py = this.groundY - 48 - i * 35;
      this._platforms.push({ screenX: x + 70 + i * 110, y: py, w: 92, h: 18 });
      this._spawnGrainLine(x + 92 + i * 110, py - 18, 2, 26);
    }
  }

  _spawnGateChunk(x) {
    // DinoGate — triggers phonics battle
    this._gates.push(new DinoGate(
      x + 250,
      this.groundY - 120,
      60,
      120,
    ));
    // Clear hazards nearby
    this._spawnGrainLine(x + 80, this.groundY - 35, 6, 35);
  }

  _spawnGrainLine(startX, y, count, spacing) {
    for (let i = 0; i < count; i++) {
      const arcY = y - Math.sin((i / (count-1)) * Math.PI) * 30;
      this._grains.push(this._acquireGrain(startX + i * spacing, arcY, 8, i * 0.4));
    }
  }


  _acquireGrain(screenX, y, r = 8, wobble = 0) {
    const g = this._grainPool.pop() || { screenX:0, y:0, r:8, collected:false, wobble:0 };
    g.screenX = screenX;
    g.y = y;
    g.r = r;
    g.collected = false;
    g.wobble   = wobble;
    return g;
  }

  _releaseGrain(g) {
    if (!g) return;
    g.collected = false;
    this._grainPool.push(g);
  }

  _acquireSpike(screenX, y, w, h, type = 'spike') {
    const s = this._spikePool.pop() || { screenX:0, y:0, w:0, h:0, type:'spike' };
    s.screenX = screenX;
    s.y = y;
    s.w = w;
    s.h = h;
    s.type  = type;
    s.deadly = true;          // FIX: was never set → all obstacle collision was silently skipped
    s._nearMissGiven = false; // reset per-object near-miss flag on pool reuse
    return s;
  }

  _releaseSpike(spike) {
    if (!spike) return;
    this._spikePool.push(spike);
  }

  _spawnPowerItem(screenX, y) {
    const types = ['pu-magnet','pu-timeslow','pu-dbljump','pu-shield'];
    const type = types[Math.floor(Math.random() * types.length)];
    this._powerItems.push({ screenX, y, type, collected: false, wobble: Math.random() * Math.PI * 2 });
  }

  // ── Scroll world ──────────────────────────────────────────────
  _scrollAll(dx) {
    for (const p of this._platforms)     p.screenX -= dx;
    for (const s of this._spikes)        s.screenX -= dx;
    for (const g of this._grains)        g.screenX -= dx;
    for (const p of this._powerItems)    p.screenX -= dx;
    for (const p of this._pterodactyls)  p.screenX -= dx;
    for (const g of this._gates)         g.scroll(dx);
    for (const c of this._clouds)        { c.x -= dx * c.speed * 0.2; if (c.x + c.w < 0) c.x = this.W + c.w; }
    for (const d of this._bgDecor)       { d.x -= dx * (0.3 + d.layer * 0.1); if (d.x < -100) d.x = this.W + 100; }
  }

  _cullOffscreen() {
    const margin = -150;
    this._platforms = this._platforms.filter(p => p.screenX + p.w > margin);

    const nextSpikes = [];
    for (const s of this._spikes) {
      // Only cull obstacles that have fully scrolled off the LEFT side.
      // The previous right-side guard (s.screenX < W+50) was culling pre-generated
      // spikes immediately after spawning them (they start at screenX 700–1800+),
      // making the endless run feel hazard-free for long stretches.
      if (s.screenX + s.w > margin) nextSpikes.push(s);
      else this._releaseSpike(s);
    }
    this._spikes = nextSpikes;

    const nextGrains = [];
    for (const g of this._grains) {
      if (!g.collected && g.screenX > margin) nextGrains.push(g);
      else this._releaseGrain(g);
    }
    this._grains = nextGrains;

    this._powerItems   = this._powerItems.filter(p => !p.collected && p.screenX > margin);
    this._pterodactyls = this._pterodactyls.filter(p => !p.defeated && p.screenX + p.w > margin);
    this._gates        = this._gates.filter(g => !g.triggered && g.screenX + g.w > margin);
    this._particles    = this._particles.filter(p => !p.isDead());
  }

  // ── Collision helpers ─────────────────────────────────────────
  _rectOverlap(ax, ay, aw, ah, bx, by, bw, bh) {
    return ax < bx + bw && ax + aw > bx && ay < by + bh && ay + ah > by;
  }

  // ── Power-up activation ───────────────────────────────────────
  _activatePowerup(type) {
    const px = this.player.x + this.player.w/2;
    const py = this.player.y + this.player.h/2;
    if (this.audio) this.audio.sfxPowerupCollect();
    this._activePowerup = type;
    this._powerupTimer  = 60; // HUD display frames
    if (type === 'pu-magnet')    { this._magnetTimer  = 600; this.player._magnet  = 600; }
    if (type === 'pu-timeslow')  { this._slowTimer    = 480; this._slowFactor = 0.45; if (this.audio) this.audio.sfxSlowMo(); }
    if (type === 'pu-dbljump')   { this._dblJumpTimer = 900; this.player.dblJump  = true; this.player._dblJumpT = 900; }
    if (type === 'pu-shield')    { this._shieldActive = true; this.player.shield   = true; }
    if (type === 'pu-autoblend') { this._autoBlend    = true; }

    const emojis = { 'pu-magnet':'🧲','pu-timeslow':'🍣','pu-dbljump':'📜','pu-shield':'🛡️','pu-autoblend':'🍙' };
    const names  = { 'pu-magnet':'MAGNET!','pu-timeslow':'SLOW-MO!','pu-dbljump':'DBL JUMP!','pu-shield':'SHIELD!','pu-autoblend':'AUTO BLEND!' };
    // Burst particles
    for (let i = 0; i < 12; i++) {
      this._particles.push(new EndlessParticle(px, py, { color:'#FFD700', type:'star', r:6+Math.random()*6, decay:0.03 }));
    }
    this._particles.push(new EndlessParticle(px, py - 40, {
      type:'text', text: names[type] || 'POWER UP!', color:'#FFD700',
      r: 6, vx:0, vy:-1.5, decay:0.012, gravity:0, scale:1.2,
    }));
  }

  // ── Combo system ──────────────────────────────────────────────
  addCombo(isPerfect, word) {
    this.combo++;
    if (this.combo > this.maxCombo) this.maxCombo = this.combo;
    this._comboAlpha   = 1;
    this._comboScale   = 1.6;
    this._comboTimeout = 180; // 3 seconds to lose combo if no more blends

    const px = this.player.x + this.player.w/2;
    const py = this.player.y - 20;

    if (isPerfect) {
      this._perfectBlends++;
      const comboColors = ['#FFD700','#FF8C00','#FF4500','#FF0080','#8800FF'];
      const col = comboColors[Math.min(this.combo-1, comboColors.length-1)];
      // Big particle burst
      for (let i = 0; i < 20; i++) {
        const a = (i/20)*Math.PI*2;
        this._particles.push(new EndlessParticle(px, py, {
          vx: Math.cos(a)*5, vy: Math.sin(a)*5 - 3,
          color: col, type: Math.random() > 0.5 ? 'star' : 'circle',
          r: 4 + Math.random()*6, decay: 0.02,
        }));
      }
      // Score pop
      const bonus = Math.round(500 * this._comboMult());
      this.score += bonus;
      this._particles.push(new EndlessParticle(px, py - 30, {
        type:'text', text:`+${bonus}`, color:col,
        r:8, vx:0, vy:-2.5, decay:0.018, gravity:0,
      }));
      // Screen shake
      this._shake = 12; this._shakeAmt = 6;
      if (this.audio) this.audio.sfxPerfectBlend();
    } else {
      this.score += Math.round(200 * this._comboMult());
      if (this.audio) this.audio.sfxSlash();
    }
    if (this.audio) this.audio.sfxCombo(this.combo);
  }

  breakCombo() { this.combo = 0; this._comboTimeout = 0; }

  _comboMult() { return Math.min(this.combo < 5 ? 1 : this.combo < 10 ? 2 : this.combo < 20 ? 3 : 5, 10); }

  // ── Get pending gate (for battle system) ─────────────────────
  hasPendingGate()   { return !!this._pendingGateData; }
  getPendingGate()   { const d = this._pendingGateData; this._pendingGateData = null; return d; }
  resumeAfterBattle(success) {
    this._inBattle = false;
    if (success) {
      // Continue running with brief invincibility
      this.player.invincible = 60;
    } else {
      // Failed battle: minor penalty
      this._takeHit();
    }
  }

  // ── Take a hit ────────────────────────────────────────────────
  _takeHit() {
    if (this.player.invincible > 0) return;
    if (this._shieldActive) {
      this._shieldActive  = false;
      this.player.shield  = false;
      this.player.invincible = 90;
      this._shake = 8; this._shakeAmt = 4;
      for (let i = 0; i < 8; i++) {
        this._particles.push(new EndlessParticle(this.player.x + this.player.w/2, this.player.y + this.player.h/2,
          { color:'#00BFFF', type:'star', r:5+Math.random()*5, decay:0.03 }));
      }
      return;
    }
    this.player.hp--;
    this.player.invincible = 90;
    this.breakCombo();
    this._shake = 15; this._shakeAmt = 8;
    if (this.audio) this.audio.sfxHurt();
    if (this.player.hp <= 0) {
      this.done = true; this.outcome = 'dead';
    }
  }

  // ── Main update ──────────────────────────────────────────────
  // Pause, as in the campaign. The pause button and auto-pause on a
  // hidden tab both called this, and it did not exist (a TypeError).
  _togglePause() {
    this._paused = !this._paused;
    if (this._paused) this.audio?.speakCue?.('Paused. Resume, or quit to map.');
    else this.audio?.stopSpeech?.();
    if (this._paused) {
      this.player.releaseJump?.();
      this._touchStartY = null;
      this.canvas?.parentElement?.querySelectorAll('.dpad-btn.held').forEach(b => b.classList.remove('held'));
    }
  }

  update(dt = 1 / 60) {
    if (this.done || this._paused) return;
    const dtScale = Math.max(0.5, Math.min(2.0, dt * 60));
    this._age += dtScale;

    // Slow-mo management
    if (this._slowTimer > 0) { this._slowTimer -= dtScale; if (this._slowTimer <= 0) this._slowFactor = 1; }
    if (this._magnetTimer > 0) this._magnetTimer -= dtScale;
    else this.player._magnet = 0;
    if (this._powerupTimer > 0) this._powerupTimer -= dtScale;

    // Escalate speed (affected by slow-mo)
    const speedUp = E_SPEED_ACCEL * this._slowFactor * dtScale;
    this._speed   = Math.min(this._speed + speedUp, E_MAX_SPEED);
    const dx = this._speed * this._slowFactor * dtScale;

    // Scroll world
    this._scrollAll(dx);
    this._worldX += dx;
    this._distM   = Math.round(this._worldX / 60);
    this.score   += Math.round(dx * (0.5 + Math.max(0, this._riceScoreMult - 1) * 0.2));

    // ── Distance milestones — fixed rewards at known distances ────────
    const _milestoneData = [
      { m:  250, grains:  8,  label:'250m!',           tier: 0, color: '#CD9B46' },
      { m:  500, grains: 20,  label:'500m BONUS!',      tier: 1, color: '#C8D0E0' },
      { m:  750, grains: 35,  label:'750m!!',            tier: 1, color: '#FFD700' },
      { m: 1000, grains: 60,  label:'1000m MILESTONE!',   tier: 2, color: '#FF9800' },
      { m: 1500, grains: 100, label:'1500m LEGEND!!',   tier: 3, color: '#FF4444' },
      { m: 2000, grains: 160, label:'2000m MASTER!!!',  tier: 4, color: '#FF44FF' },
      { m: 3000, grains: 250, label:'3000m GOD RUN!!!!',tier: 5, color: '#44FFFF' },
    ];
    for (const { m, grains, label, tier, color } of _milestoneData) {
      if (this._distM >= m && this._lastMilestoneM < m) {
        this._lastMilestoneM = m;
        this.progress?.addRiceGrains?.(grains);
        this.score += grains * 120;
        if (this.audio) this.audio.sfxVictory?.();
        // Milestone banner with tier color + longer life for bigger milestones
        this._milestoneBanner = { text: `${label}  +${grains} 🌾`, life: 1.6 + tier * 0.12, color, tier };
        // Screen flash — intensity scales with tier
        this._flashOverlay = { color, alpha: 0.25 + tier * 0.08 };
        // Screen shake — scales with tier
        this._shake = 6 + tier * 5;
        this._shakeAmt = 3 + tier * 2;
        // Particle burst — count and drama scale with tier
        const cx = this.W / 2, cy = this.groundY - 60;
        const ptCount = 6 + tier * 7;
        for (let i = 0; i < ptCount; i++) {
          const angle = (i / ptCount) * Math.PI * 2;
          this._particles.push(new EndlessParticle(cx + (Math.random()-0.5)*100, cy - Math.random()*60, {
            color: i % 2 === 0 ? color : '#FFD700',
            type: i % 3 === 0 ? 'star' : 'circle',
            r: 5 + Math.random() * (3 + tier * 2),
            vx: Math.cos(angle) * (2 + tier),
            vy: -3 - Math.random() * (2 + tier * 0.8),
            decay: 0.018 + Math.random() * 0.01,
            gravity: 0.08,
          }));
        }
        // Extra ring-burst at epic milestones (1500m+)
        if (tier >= 3) {
          for (let i = 0; i < 18; i++) {
            const a = (i / 18) * Math.PI * 2;
            this._particles.push(new EndlessParticle(cx, cy, {
              color, type: 'star', r: 4 + Math.random() * 4,
              vx: Math.cos(a) * (4 + tier * 1.5),
              vy: Math.sin(a) * (4 + tier * 1.5),
              decay: 0.025, gravity: 0,
            }));
          }
        }
        break;
      }
    } // distance milestones

    // Generate new chunks
    if (this._nextChunkX - this._worldX < this.W + E_CHUNK_W) {
      this._generateNextChunk();
    }

    // Update zone
    this._updateZone();

    // Update player physics (pass visible platforms)
    this.player.update(this.groundY, this._platforms, dtScale);

    // Combo timeout
    if (this._comboTimeout > 0) this._comboTimeout -= dtScale;
    if (this._comboScale > 1) this._comboScale = Math.max(1, this._comboScale - 0.05 * dtScale);
    if (this._comboAlpha > 0) this._comboAlpha = Math.max(0, this._comboAlpha - 0.003 * dtScale);

    // Screen shake
    if (this._shake > 0) this._shake -= dtScale;

    // Flash overlay decay
    if (this._flashOverlay) {
      this._flashOverlay.alpha -= 0.04 * dtScale;
      if (this._flashOverlay.alpha <= 0) this._flashOverlay = null;
    }

    // Zone flash
    if (this._zoneFlash > 0) this._zoneFlash -= dtScale;

    // Particles
    for (const p of this._particles) p.update();

    // Pterodactyls
    this._updatePtero();

    // Collisions
    this._checkCollisions();

    // Cull
    this._cullOffscreen();

    // Magnet pull for grains
    if (this.player._magnet > 0 || this._magnetTimer > 0) {
      this._pullGrains();
    }
  }

  _updatePtero() {
    const a = this._age;
    for (const p of this._pterodactyls) {
      // Must capture _baseY BEFORE computing new y — otherwise first frame
      // uses undefined and the ptero's position becomes NaN permanently.
      if (p._baseY === undefined) p._baseY = p.y;
      p.y = p._baseY + Math.sin(a * 0.04 + p.phase) * p.amplitude;
    }
  }

  _pullGrains() {
    const px = this.player.x + this.player.w / 2;
    const py = this.player.y + this.player.h / 2;
    const magnetR = 140;
    for (const g of this._grains) {
      if (g.collected) continue;
      const dx = px - g.screenX;
      const dy = py - g.y;
      const dist = Math.sqrt(dx*dx + dy*dy);
      if (dist < magnetR) {
        g.screenX += dx * 0.12;
        g.y       += dy * 0.12;
      }
    }
  }

  _checkCollisions() {
    const p  = this.player;
    const px = p.x, py = p.y, pw = p.w, ph = p.h;
    const pcx = px + pw/2, pcy = py + ph/2;

    // Rice grains
    for (const g of this._grains) {
      if (g.collected) continue;
      const dx = pcx - g.screenX, dy = pcy - g.y;
      if (Math.sqrt(dx*dx+dy*dy) < pw*0.55 + g.r) {
        g.collected = true;
        this.grains++;
        this._riceScoreMult = Math.min(3.5, 1 + this.grains * 0.025);
        this.score += Math.round(50 * this._riceScoreMult);
        this.progress?.addRiceGrains?.(1);
        if (this.audio) this.audio.sfxCoin();
        this._particles.push(new EndlessParticle(g.screenX, g.y, {
          color: '#FFD700', type: 'star', r: 5, vy: -3, decay: 0.045,
        }));
      }
    }

    // Power items
    for (const item of this._powerItems) {
      if (item.collected) continue;
      const dx = pcx - item.screenX, dy = pcy - item.y;
      if (Math.sqrt(dx*dx+dy*dy) < pw*0.6 + 20) {
        item.collected = true;
        this._activatePowerup(item.type);
      }
    }

    // Spikes and gaps
    for (const s of this._spikes) {
      if (!s.deadly) continue;
      if (s.type === 'gap') {
        // Gap: player falls through if standing in gap region
        const inGapX = px + pw*0.3 > s.screenX && px + pw*0.7 < s.screenX + s.w;
        if (inGapX && p.onGround) {
          // Player is walking into a gap
          this._takeHit();
        }
      } else {
        // Spike: box collision
        if (this._rectOverlap(px+6, py+6, pw-12, ph-6, s.screenX, s.y, s.w, s.h)) {
          this._takeHit();
        }
      }
    }

    // Pterodactyls
    for (const pt of this._pterodactyls) {
      if (pt.defeated) continue;
      if (this._rectOverlap(px+6, py+6, pw-12, ph-6, pt.screenX, pt.y, pt.w, pt.h)) {
        // Jump on top to defeat?
        if (p.vy > 0 && py + ph < pt.y + pt.h * 0.5) {
          pt.defeated = true;
          p.vy = E_JUMP_VEL * 0.6;
          this.score += 150;
          if (this.audio) this.audio.sfxStomp();
          for (let i = 0; i < 10; i++) {
            this._particles.push(new EndlessParticle(pt.screenX + pt.w/2, pt.y, { color:'#FF8C00', r:5+Math.random()*5, decay:0.04 }));
          }
        } else {
          this._takeHit();
        }
      }
    }

    // Near-miss detection — player skims past a spike without touching it
    // Creates the adrenaline spike that drives "one more run" desire
    if (this.player.invincible <= 0) {
      for (const s of this._spikes) {
        if (!s.deadly || s.type === 'gap' || s._nearMissGiven) continue;
        // Check: player bounding box passed the spike's right edge within 20px
        const rightEdge = s.screenX + s.w;
        const playerLeft = px + 6;
        const clearX = playerLeft - rightEdge;
        const vertOverlap = py + ph > s.y + 4 && py < s.y + s.h;
        if (clearX > 0 && clearX < 20 && vertOverlap) {
          s._nearMissGiven = true;
          this.score += 120;
          this._particles.push(new EndlessParticle(px + pw / 2, py - 10, {
            type: 'text', text: '⚡ NEAR MISS!', color: '#FFE033',
            r: 8, vx: 0, vy: -2.2, decay: 0.016, gravity: 0,
          }));
          if (this.audio) this.audio.sfxBoost?.();
        }
      }
    }

    // DinoGates — trigger battle when player touches
    for (const g of this._gates) {
      if (g.triggered) continue;
      if (this._rectOverlap(px, py, pw, ph, g.screenX, g.y, g.w, g.h)) {
        g.triggered  = true;
        this._inBattle = true;
        const wordPool = PHONICS_DATA.getEndlessWords(this._distM);
        const word = wordPool[Math.floor(Math.random() * wordPool.length)];
        this._pendingGateData = { word, autoBlend: this._autoBlend, slowMoBonus: this._slowTimer > 0 ? 1.5 : 0 };
        this._autoBlend = false;
        this.done    = true;
        this.outcome = 'gate';
        if (this.audio) this.audio.sfxGateWarning();
      }
    }

    // Death by falling below screen
    if (p.y > this.groundY + 200) {
      this._takeHit();
      if (p.hp > 0) { p.y = this.groundY - p.h; p.vy = 0; p.onGround = true; } // respawn on ground
    }
  }

  // ── Drawing ───────────────────────────────────────────────────
  draw() {
    this._drawScene();
    if (this._paused) this._drawPauseOverlay(this.ctx);
  }

  _drawScene() {
    const ctx  = this.ctx;
    const W    = this.W, H = this.H;
    const zone = this._currentZone;

    // Screen shake offset
    const shakeX = this._shake > 0 && !window.REDUCED_MOTION ? (Math.random()-0.5) * this._shakeAmt : 0;
    const shakeY = this._shake > 0 && !window.REDUCED_MOTION ? (Math.random()-0.5) * this._shakeAmt : 0;

    ctx.save();
    ctx.translate(shakeX, shakeY);

    // ── Sky gradient ── cached per zone/size (rebuilt only on change)
    if (!this._skyGrad || this._skyGradKey !== zone.skyTop + zone.skyBot + this.groundY) {
      const sky = ctx.createLinearGradient(0, 0, 0, this.groundY);
      sky.addColorStop(0, zone.skyTop);
      sky.addColorStop(1, zone.skyBot);
      this._skyGrad    = sky;
      this._skyGradKey = zone.skyTop + zone.skyBot + this.groundY;
    }
    ctx.fillStyle = this._skyGrad;
    ctx.fillRect(0, 0, W, H);

    // Keep the scene, terrain and distance-based zone label in agreement.
    // Assets can still be loading (or unavailable offline): the fallback
    // below is intentionally playable immediately.
    const world = E_ZONES.indexOf(zone) + 1;
    const bgKey = PHONICS_DATA.getStage(PHONICS_DATA.worldStartId(world))?.bg;
    const bgSp = this.sprites[bgKey];
    if (artReady(bgSp)) {
      const drawH = this.groundY;
      const tileW = Math.max(1, Math.round(drawH * bgSp.naturalWidth / bgSp.naturalHeight));
      // Mirror the painted map to join like edges; pre-scale it once per
      // zone/height, keeping the per-frame blits at screen resolution.
      if (!this._bgScaled || this._bgScaledKey !== bgKey + '@' + Math.round(drawH)) {
        const c = document.createElement('canvas');
        c.width = tileW * 2; c.height = Math.max(1, Math.round(drawH));
        const g = c.getContext('2d');
        g.drawImage(bgSp, 0, 0, tileW, c.height);
        g.save();
        g.translate(tileW * 2, 0);
        g.scale(-1, 1);
        g.drawImage(bgSp, 0, 0, tileW, c.height);
        g.restore();
        this._bgScaled = c;
        this._bgScaledKey = bgKey + '@' + Math.round(drawH);
      }
      const pairW = this._bgScaled.width;
      const scrollX = -((this._worldX * 0.22) % pairW);
      for (let x = scrollX; x < W; x += pairW) ctx.drawImage(this._bgScaled, x, 0);
      // Muted background contrast keeps the moving hazards readable.
      ctx.fillStyle = 'rgba(19,24,31,0.12)';
      ctx.fillRect(0, 0, W, this.groundY);
    } else {
      this._drawClouds(ctx, zone);
      this._drawBgDecor(ctx, zone);
    }

    // Unlike a white screen flash, the zone name alone works for all
    // motion preferences and never washes out the incoming obstacle.
    this._drawEndlessTerrain(ctx, world, zone);

    // ── Spikes ────────────────────────────────────────────────
    for (const s of this._spikes) {
      if (s.type === 'spike') this._drawSpike(ctx, s, zone);
    }

    // ── DinoGates ─────────────────────────────────────────────
    for (const g of this._gates) { this._drawGate(ctx, g); }

    // ── Rice grains ───────────────────────────────────────────
    const grainBob = Math.sin(this._age * 0.12) * 3;
    if (!this._grainSprites) this._grainSprites = new Map();
    for (const g of this._grains) {
      const gy = g.y + Math.sin(this._age * 0.1 + g.wobble) * 4;
      // Pre-render each grain size once (glow gradient + ellipse) —
      // grains are plentiful and this was a radial gradient per grain per frame.
      const rk = Math.round(g.r);
      let spr = this._grainSprites.get(rk);
      if (!spr) {
        const s = Math.ceil(rk * 4.4) + 2;
        spr = document.createElement('canvas');
        spr.width = spr.height = s;
        const gg = spr.getContext('2d');
        const cx = s / 2, cy = s / 2;
        const gl = gg.createRadialGradient(cx, cy, 0, cx, cy, rk * 2.2);
        gl.addColorStop(0, 'rgba(255,220,50,0.5)');
        gl.addColorStop(1, 'rgba(255,180,0,0)');
        gg.fillStyle = gl;
        gg.beginPath(); gg.arc(cx, cy, rk * 2.2, 0, Math.PI*2); gg.fill();
        gg.fillStyle = '#FFD700';
        gg.beginPath(); gg.ellipse(cx, cy, rk * 0.6, rk, -0.5, 0, Math.PI*2); gg.fill();
        gg.strokeStyle = '#FF8C00'; gg.lineWidth = 1.5; gg.stroke();
        this._grainSprites.set(rk, spr);
      }
      ctx.drawImage(spr, g.screenX - spr.width / 2, gy - spr.height / 2);
    }

    // ── Power items ───────────────────────────────────────────
    const puEmojis = { 'pu-magnet':'🧲','pu-timeslow':'🍣','pu-dbljump':'📜','pu-shield':'🛡️','pu-autoblend':'🍙' };
    const puColors = { 'pu-magnet':'#FF00CC','pu-timeslow':'#00CCFF','pu-dbljump':'#FFD700','pu-shield':'#00FF88','pu-autoblend':'#FF8800' };
    for (const item of this._powerItems) {
      const bobY = item.y + Math.sin(this._age * 0.08 + item.wobble) * 8;
      const col  = puColors[item.type] || '#FFD700';
      // Glow ring
      ctx.save();
      ctx.globalAlpha = 0.4 + 0.2*Math.sin(this._age * 0.1);
      ctx.strokeStyle = col; ctx.lineWidth = 3;
      ctx.beginPath(); ctx.arc(item.screenX, bobY, 22, 0, Math.PI*2); ctx.stroke();
      ctx.restore();
      // Icon
      ctx.font = '24px serif'; ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
      ctx.fillText(puEmojis[item.type] || '❓', item.screenX, bobY);
    }

    // ── Pterodactyls ──────────────────────────────────────────
    for (const pt of this._pterodactyls) { this._drawPtero(ctx, pt); }

    // ── Particles ─────────────────────────────────────────────
    for (const p of this._particles) p.draw(ctx);

    // ── Player ────────────────────────────────────────────────
    this.player.draw(ctx, this.player.x, this.sprites, this._equipped, this._age);

    // ── HUD ───────────────────────────────────────────────────
    this._drawHUD(ctx);

    ctx.restore(); // end shake

    // Zone label (outside shake so it reads clearly)
    if (this._zoneFlash > 60) {
      const alpha = Math.min(1, (this._zoneFlash - 60) / 60);
      ctx.save();
      ctx.globalAlpha = alpha;
      ctx.font = `bold ${Math.min(26, W*0.06)}px Arial Black, sans-serif`;
      ctx.textAlign = 'center';
      ctx.fillStyle = '#FFD700';
      ctx.strokeStyle = '#000'; ctx.lineWidth = 4;
      ctx.strokeText(this._zoneLabel, W/2, H*0.4);
      ctx.fillText(this._zoneLabel, W/2, H*0.4);
      ctx.restore();
    }

    // ── Flash overlay (full-screen tint for big moments) ──────
    if (this._flashOverlay && this._flashOverlay.alpha > 0) {
      ctx.save();
      ctx.globalAlpha = this._flashOverlay.alpha;
      ctx.fillStyle = this._flashOverlay.color;
      ctx.fillRect(0, 0, W, H);
      ctx.restore();
    }

    // ── Milestone banner ──────────────────────────────────────
    if (this._milestoneBanner) {
      const mb = this._milestoneBanner;
      mb.life -= 0.016;
      if (mb.life <= 0) {
        this._milestoneBanner = null;
      } else {
        const maxLife = 1.6 + (mb.tier || 0) * 0.12;
        const elapsed = maxLife - mb.life; // 0 → maxLife
        // Bounce-pop animation: overshoot then settle
        // Phase 1 (elapsed 0–0.15): scale 0 → 1.3 (pop in)
        // Phase 2 (elapsed 0.15–0.3): scale 1.3 → 0.95 (settle)
        // Phase 3 (elapsed 0.3–end): scale 1.0 hold
        let scale;
        if (elapsed < 0.15)      scale = (elapsed / 0.15) * 1.3;
        else if (elapsed < 0.30) scale = 1.3 - ((elapsed - 0.15) / 0.15) * 0.35;
        else                     scale = 0.95 + Math.sin(elapsed * 6) * 0.01; // subtle pulse
        const fadeOut = mb.life < 0.35 ? mb.life / 0.35 : 1;
        const alpha   = Math.min(1, elapsed * 10) * fadeOut;
        const fsize   = Math.min(40 + (mb.tier || 0) * 4, W * 0.10);
        const color   = mb.color || '#FFD700';
        // Backdrop pill
        const pillW = fsize * mb.text.length * 0.48 * scale;
        const pillH = fsize * 1.2 * scale;
        ctx.save();
        ctx.globalAlpha = alpha * 0.5;
        ctx.fillStyle = 'rgba(0,0,0,0.6)';
        ctx.beginPath();
        ctx.ellipse(W / 2, H * 0.26, pillW * 0.55, pillH * 0.58, 0, 0, Math.PI * 2);
        ctx.fill();
        ctx.restore();
        // Text
        ctx.save();
        ctx.globalAlpha = alpha;
        ctx.translate(W / 2, H * 0.26);
        ctx.scale(scale, scale);
        ctx.font = `900 ${fsize}px "Nunito", "Comic Sans MS", system-ui`;
        ctx.textAlign = 'center';
        ctx.textBaseline = 'middle';
        ctx.shadowColor = color;
        ctx.shadowBlur = 20 + (mb.tier || 0) * 10;
        ctx.strokeStyle = 'rgba(0,0,0,0.75)';
        ctx.lineWidth = fsize * 0.09;
        ctx.strokeText(mb.text, 0, 0);
        ctx.fillStyle = color;
        ctx.fillText(mb.text, 0, 0);
        ctx.restore();
      }
    }
  }

  _drawEndlessTerrain(ctx, world, zone) {
    const gy = this.groundY, W = this.W, bottom = this.H;
    const art = this.sprites[`ground-w${world}`];
    const platform = this.sprites[world <= 3 ? 'platform-bamboo' : 'platform-stone'];
    // Leave the entire collision gap unobstructed: never draw a grass
    // strip across it, even if two gaps overlap or one runs off-screen.
    const gaps = this._spikes.filter(s => s.type === 'gap')
      .map(s => [Math.max(0, s.screenX), Math.min(W, s.screenX + s.w)])
      .filter(([a, b]) => b > a).sort((a, b) => a[0] - b[0]);
    const drawSolid = (a, b) => {
      if (b <= a) return;
      ctx.fillStyle = zone.groundCol;
      ctx.fillRect(a, gy, b - a, bottom - gy);
      ctx.fillStyle = zone.groundTop;
      ctx.fillRect(a, gy, b - a, 8);
      if (artReady(art)) {
        const surface = ART_SURFACE.ground[world - 1];
        const h = (bottom - gy) / (1 - surface);
        drawStripX(ctx, art, a, gy - h * surface, b - a, h, -this._worldX);
      }
      // A narrow high-contrast lip communicates the actual standing line.
      ctx.fillStyle = 'rgba(255,255,255,0.22)';
      ctx.fillRect(a, gy, b - a, 2);
    };
    let edge = 0;
    ctx.fillStyle = '#13232b';
    ctx.fillRect(0, gy, W, bottom - gy);
    for (const [a, b] of [...gaps, [W, W]]) {
      drawSolid(edge, a);
      edge = Math.max(edge, b);
    }
    // The dark shaft descends below the run's collision plane. Visible
    // edges frame the pit rather than narrowing the jump opening.
    for (const [a, b] of gaps) {
      ctx.fillStyle = 'rgba(255,255,255,0.12)';
      ctx.fillRect(a, gy, Math.min(3, b - a), bottom - gy);
      ctx.fillRect(Math.max(a, b - 3), gy, Math.min(3, b - a), bottom - gy);
    }

    for (const p of this._platforms) {
      if (p.screenX + p.w < 0 || p.screenX > W) continue;
      // Same registration as the campaign: the top of the hit box is
      // the visible platform surface, regardless of the loaded art.
      if (artReady(platform)) {
        const h = p.h * 1.25;
        drawStripX(ctx, platform, p.screenX, p.y - h * ART_SURFACE.platform, p.w, h, p.screenX);
      } else {
        ctx.fillStyle = '#8B6914';
        ctx.fillRect(p.screenX, p.y, p.w, p.h);
        ctx.fillStyle = zone.groundTop;
        ctx.fillRect(p.screenX, p.y, p.w, 6);
      }
    }
  }

  _drawClouds(ctx, zone) {
    for (const c of this._clouds) {
      ctx.save();
      ctx.globalAlpha = c.alpha * 0.7;
      ctx.fillStyle = zone.cloudCol;
      ctx.beginPath();
      ctx.ellipse(c.x, c.y, c.w*0.5, c.w*0.25, 0, 0, Math.PI*2);
      ctx.ellipse(c.x - c.w*0.25, c.y + 5, c.w*0.3, c.w*0.2, 0, 0, Math.PI*2);
      ctx.ellipse(c.x + c.w*0.3,  c.y + 5, c.w*0.28, c.w*0.18, 0, 0, Math.PI*2);
      ctx.fill();
      ctx.restore();
    }
  }

  _drawBgDecor(ctx, zone) {
    for (const d of this._bgDecor) {
      const alpha = 0.3 / d.layer;
      ctx.save();
      ctx.globalAlpha = alpha;
      if (d.type === 'tree') {
        ctx.fillStyle = zone.groundCol;
        ctx.fillRect(d.x - 4, this.groundY - 60, 8, 60);
        ctx.fillStyle = zone.accentCol;
        ctx.beginPath(); ctx.arc(d.x, this.groundY - 70, 22, 0, Math.PI*2); ctx.fill();
      } else { // bamboo
        ctx.strokeStyle = zone.accentCol; ctx.lineWidth = 5;
        ctx.beginPath(); ctx.moveTo(d.x, this.groundY); ctx.lineTo(d.x, this.groundY - 80); ctx.stroke();
        ctx.lineWidth = 1; ctx.strokeStyle = zone.skyBot;
        for (let seg = 0; seg < 4; seg++) ctx.strokeRect(d.x - 2, this.groundY - 15 - seg*20, 4, 15);
      }
      ctx.restore();
    }
  }

  _drawSpike(ctx, s, zone) {
    const { screenX, y, w, h } = s;
    const art = this.sprites?.['endless-spikes'];
    if (artReady(art)) {
      // Repeat whole seam-matched tiles; use the same spike footprint.
      const tiles = Math.max(1, Math.round(w / (h * art.naturalWidth / art.naturalHeight)));
      for (let i = 0; i < tiles; i++) ctx.drawImage(art, screenX + i * w / tiles, y, w / tiles, h);
      return;
    }
    ctx.fillStyle = '#666';
    const numSpikes = Math.ceil(w / 14);
    const sw = w / numSpikes;
    for (let i = 0; i < numSpikes; i++) {
      ctx.beginPath();
      ctx.moveTo(screenX + i*sw, y + h);
      ctx.lineTo(screenX + i*sw + sw/2, y);
      ctx.lineTo(screenX + i*sw + sw, y + h);
      ctx.closePath();
      ctx.fill();
    }
    ctx.fillStyle = '#888';
    for (let i = 0; i < numSpikes; i++) {
      ctx.beginPath();
      ctx.moveTo(screenX + i*sw + 2, y + h);
      ctx.lineTo(screenX + i*sw + sw/2, y + 4);
      ctx.lineTo(screenX + i*sw + sw/2 + 2, y + h);
      ctx.closePath(); ctx.fill();
    }
  }

  _drawGate(ctx, g) {
    const { screenX, y, w, h } = g;
    const art = this.sprites?.['endless-gate'];
    if (artReady(art)) {
      ctx.drawImage(art, screenX, y, w, h);
      return;
    }
    const t = this._age;
    // Gate pillar left and right
    ctx.fillStyle = '#228822';
    ctx.fillRect(screenX, y, w * 0.2, h);
    ctx.fillRect(screenX + w * 0.8, y, w * 0.2, h);
    // Top bar
    ctx.fillRect(screenX, y, w, h * 0.15);
    // Energy portal inside
    const grad = ctx.createLinearGradient(screenX + w*0.2, y, screenX + w*0.8, y);
    grad.addColorStop(0, `rgba(50,255,50,${0.3 + 0.2*Math.sin(t*0.1)})`);
    grad.addColorStop(0.5, `rgba(100,255,100,${0.7 + 0.2*Math.sin(t*0.12)})`);
    grad.addColorStop(1, `rgba(50,255,50,${0.3 + 0.2*Math.sin(t*0.1)})`);
    ctx.fillStyle = grad;
    ctx.fillRect(screenX + w*0.2, y + h*0.15, w*0.6, h*0.85);
    // Glowing border
    ctx.strokeStyle = `rgba(0,255,100,${0.6 + 0.3*Math.sin(t*0.08)})`;
    ctx.lineWidth = 2;
    ctx.strokeRect(screenX + w*0.2, y + h*0.15, w*0.6, h*0.85);
    // Portal rings for transition telegraph
    const ringPulse = 0.5 + 0.5 * Math.sin(t * 0.2);
    ctx.strokeStyle = `rgba(180,255,180,${0.35 + ringPulse * 0.35})`;
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.ellipse(screenX + w / 2, y + h * 0.55, w * (0.2 + ringPulse * 0.14), h * (0.28 + ringPulse * 0.10), 0, 0, Math.PI * 2);
    ctx.stroke();
    // Sword icon
    ctx.font = `${h * 0.3}px serif`; ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
    ctx.fillText('⚔️', screenX + w/2, y + h * 0.55);
    // Pulsing word hint at top
    ctx.fillStyle = '#FFD700'; ctx.font = `bold ${Math.min(11,w*0.18)}px Arial, sans-serif`;
    ctx.textAlign = 'center';
    ctx.fillText('BLEND!', screenX + w/2, y - 10);
  }

  _drawPtero(ctx, pt) {
    const { screenX, y, w, h } = pt;
    const flapAng = Math.sin(this._age * 0.3 + pt.phase) * 0.5;

    // Sprite path — reuse the purple flying-enemy art, aspect-fit
    const sp = this.sprites && this.sprites['flying-enemy'];
    if (sp && sp.complete && sp.naturalWidth > 0) {
      ctx.save();
      ctx.translate(screenX + w / 2, y + h / 2);
      ctx.rotate(flapAng * 0.25);
      const s = Math.min(w / sp.naturalWidth, h / sp.naturalHeight) * 1.35;
      ctx.drawImage(sp, -sp.naturalWidth * s / 2, -sp.naturalHeight * s / 2,
                    sp.naturalWidth * s, sp.naturalHeight * s);
      ctx.restore();
      return;
    }

    ctx.save();
    ctx.translate(screenX + w/2, y + h/2);
    // Body
    ctx.fillStyle = '#8B4513';
    ctx.beginPath(); ctx.ellipse(0, 0, w*0.35, h*0.4, 0, 0, Math.PI*2); ctx.fill();
    // Wings
    ctx.fillStyle = '#A0522D';
    ctx.save(); ctx.rotate(-flapAng);
    ctx.beginPath(); ctx.ellipse(-w*0.4, -h*0.1, w*0.45, h*0.2, -0.3, 0, Math.PI*2); ctx.fill();
    ctx.restore();
    ctx.save(); ctx.rotate(flapAng);
    ctx.beginPath(); ctx.ellipse( w*0.4, -h*0.1, w*0.45, h*0.2, 0.3, 0, Math.PI*2); ctx.fill();
    ctx.restore();
    // Head & beak
    ctx.fillStyle = '#8B4513';
    ctx.beginPath(); ctx.ellipse(w*0.35, -h*0.15, h*0.25, h*0.22, 0.5, 0, Math.PI*2); ctx.fill();
    ctx.fillStyle = '#D2691E';
    ctx.beginPath(); ctx.moveTo(w*0.5, -h*0.15); ctx.lineTo(w*0.75, -h*0.22); ctx.lineTo(w*0.5, -h*0.08); ctx.closePath(); ctx.fill();
    // Eye
    ctx.fillStyle = '#FF0000'; ctx.beginPath(); ctx.arc(w*0.42, -h*0.18, 3, 0, Math.PI*2); ctx.fill();
    ctx.restore();
  }

  // ── HUD ───────────────────────────────────────────────────────
  _drawHUD(ctx) {
    const W = this.W;
    const fontSize = Math.min(18, W * 0.04);
    const THEME = window.UI ? window.UI.THEME : null;
    const font = THEME ? THEME.font : 'Arial, sans-serif';

    ctx.save();
    ctx.textBaseline = 'top';

    // The pause button (top-left) and the fullscreen + close buttons
    // (top-right) are DOM elements floating over the canvas. The hearts used
    // to sit directly under the close button and the rice counter under the
    // pause button — both invisible. Same safe area as the campaign runner.
    const SAFE_L = 62;
    const SAFE_R = W - 116;
    const span = SAFE_R - SAFE_L;
    const middle = SAFE_L + span / 2;
    const labelWidth = span * .29;
    const heartSize = Math.min(20, span * .29 / 3);
    const heartStep = Math.min(26, span * .32 / 3);

    ctx.fillStyle = 'rgba(10,6,12,0.5)';
    ctx.beginPath(); ctx.roundRect(6, 6, W - 12, 46, 13); ctx.fill();

    // ── Rice ──────────────────────────────────────────────────
    ctx.font = `800 ${fontSize - 2}px ${font}`;
    ctx.textAlign = 'left';
    ctx.fillStyle = THEME ? THEME.gold : '#F2C14E';
    ctx.fillText(`🌾 ${this.grains}`, SAFE_L, 12, labelWidth);
    if (this._riceScoreMult > 1) {
      ctx.font = `700 ${fontSize - 6}px ${font}`;
      ctx.fillStyle = THEME ? THEME.muted : 'rgba(255,255,255,0.7)';
      ctx.fillText(`x${this._riceScoreMult.toFixed(1)}`, SAFE_L, 31, labelWidth);
    }

    // ── Distance and score ────────────────────────────────────
    ctx.textAlign = 'center';
    ctx.fillStyle = THEME ? THEME.rice : '#fff';
    ctx.font = `900 ${fontSize + 2}px ${font}`;
    ctx.fillText(`${this._distM}m`, middle, 10, span * .36);
    ctx.font = `700 ${fontSize - 5}px ${font}`;
    ctx.fillStyle = THEME ? THEME.muted : 'rgba(255,255,255,0.7)';
    ctx.fillText(this.score.toLocaleString(), middle, 30, span * .36);

    // ── Hearts ────────────────────────────────────────────────
    ctx.textAlign = 'left';
    ctx.font = `${heartSize}px serif`;
    for (let i = 0; i < 3; i++) {
      ctx.globalAlpha = i < this.player.hp ? 1 : 0.18;
      ctx.fillText('❤️', SAFE_R - 3 * heartStep + i * heartStep, 14 + (20 - heartSize) / 2, heartStep);
    }
    ctx.globalAlpha = 1;

    // ── Combo display ─────────────────────────────────────────
    if (this.combo >= 2 && this._comboAlpha > 0) {
      const cx = W / 2;
      const cy = 80;
      const mult = this._comboMult();
      const comboColors = ['#FFD700','#FF8C00','#FF4500','#FF0080','#8800FF','#FF0080','#FF4500'];
      const col = comboColors[Math.min(this.combo-1, comboColors.length-1)];
      ctx.save();
      ctx.globalAlpha = this._comboAlpha;
      ctx.translate(cx, cy);
      ctx.scale(this._comboScale, this._comboScale);
      ctx.textAlign   = 'center';
      ctx.textBaseline = 'middle';
      ctx.font = `bold ${Math.min(32, W*0.08)}px Arial Black, sans-serif`;
      ctx.strokeStyle = '#000'; ctx.lineWidth = 5;
      ctx.strokeText(`${this.combo}x COMBO!`, 0, 0);
      ctx.fillStyle = col;
      ctx.fillText(`${this.combo}x COMBO!`, 0, 0);
      if (mult > 1) {
        ctx.font = `bold ${Math.min(16, W*0.04)}px Arial, sans-serif`;
        ctx.fillStyle = '#fff';
        ctx.strokeStyle = '#000'; ctx.lineWidth = 3;
        ctx.strokeText(`x${mult} MULTIPLIER`, 0, 22);
        ctx.fillText(`x${mult} MULTIPLIER`, 0, 22);
      }
      ctx.restore();
    }

    // ── Active powerup indicator ──────────────────────────────
    if (this._powerupTimer > 0 && this._activePowerup) {
      const puNames = { 'pu-magnet':'🧲 MAGNET','pu-timeslow':'🍣 SLOW-MO','pu-dbljump':'📜 DBL JUMP','pu-shield':'🛡️ SHIELD','pu-autoblend':'🍙 AUTO BLEND' };
      const label = puNames[this._activePowerup] || '';
      ctx.textAlign = 'center'; ctx.textBaseline = 'top';
      ctx.font = `bold ${Math.min(14,W*0.034)}px Arial Black, sans-serif`;
      ctx.fillStyle = '#00FFCC';
      ctx.strokeStyle = '#000'; ctx.lineWidth = 3;
      ctx.strokeText(label, W/2, 55);
      ctx.fillText(label, W/2, 55);
    }

    ctx.restore();
  }

  // ── Getters for game-over screen ─────────────────────────────
  getScore()    { return this.score; }
  getDist()     { return this._distM; }
  getGrains()   { return this.grains; }
  getMaxCombo() { return this.maxCombo; }
  getPerfects() { return this._perfectBlends; }

  destroy() {
    if (this._dpadAbort) this._dpadAbort.abort();
    if (this._buttonAbort) this._buttonAbort.abort();
  }
}

/**
 * New canvas size during an Endless run (the phone was turned, or full
 * screen or the browser bars changed the height). The ground line was fixed
 * at the old height, so after turning a phone sideways Riku and the track
 * were drawn below the bottom of the screen. Everything on the track moves
 * with the ground, and Riku is resized to the new height, feet kept down.
 */
EndlessRunnerEngine.prototype.relayout = function (W, H) {
  const dy = (H - E_GROUND_H) - this.groundY;
  const p = this.player;
  const oldCentre = p.x + p.w / 2;
  this.W = W; this.H = H;
  const feet = p.y + p.h + dy;
  this.groundY += dy;
  p.h = Math.round(H * 0.14);
  p.w = Math.round(p.h * 0.8);
  p.x = Math.round(W * 0.28);
  p.y = feet - p.h;
  // Keep Riku on the left in either orientation, with the same distance
  // to every existing obstacle and the next generated chunk.
  const dx = p.x + p.w / 2 - oldCentre;
  this._nextChunkX += dx;
  for (const list of [this._platforms, this._spikes, this._grains, this._powerItems, this._pterodactyls, this._gates]) {
    for (const o of list) {
      o.screenX += dx;
      o.y += dy;
      // Flying hazards derive y from _baseY on every simulation step.
      if (typeof o._baseY === 'number') o._baseY += dy;
    }
  }
  for (const particle of this._particles) { particle.x += dx; particle.y += dy; }
};
// Endless pauses with the same panel as the campaign.
EndlessRunnerEngine.prototype._drawPauseOverlay = RunnerEngine.prototype._drawPauseOverlay;

// ─────────────────────────────────────────────────────────────
// BAMBOO DOJO SHOWCASE — the giant bamboo that falls as a bridge, the
// secret room, the boss who arrives in the level, and Giri.
// Only stages whose layout asks for them use these (stage 10 for now).
// ─────────────────────────────────────────────────────────────
const R_FELL_FRAMES = 30;    // a cut giant stalk takes half a second to fall
const R_GATE_INTRO  = 170;   // frames of the boss's arrival before the fight
const R_GIRI_SHOW   = 260;   // frames a Giri line stays up

Object.assign(RunnerEngine.prototype, {
  _gateWidth() { return Math.min(this._viewWidth * 0.28, 112 * this.player.k); },
  _forkClue() {
    const f = this.soundFork, p = this.player;
    if (!f?.cueWord) return null;
    const x = p.worldX + p.w / 2;
    const modelStart = f.x0 - 50 * p.k;
    const choiceStart = f.x1 - 30 * p.k;
    // Some trails start straight with the challenge, with no example to replay.
    const replayStart = f.modelWord ? choiceStart : Math.min(modelStart, choiceStart);
    if (x >= replayStart && x <= f.to) return 'choice';
    if (f.modelWord && x >= modelStart && x < f.x1 - 70 * p.k) return 'model';
    return null;
  },
  _speakForkCue(kind = this._forkClue()) {
    const f = this.soundFork;
    if (this._paused || this.done || !f
        || !(kind === 'choice' ? f.cueWord : kind === 'model' && f.modelWord)) return;
    f.cueHighlight = kind;
    f.cueHighlightUntil = this._age + 72;
    if (!this.audio) return;
    this.audio.stopSpeech?.();
    const seq = ++this._gateAudioSeq;
    if (kind === 'choice') {
      if (f.cueMode !== 'blend') this.audio.playWord?.(f.cueWord);
      else {
        const word = this.stage.words.find(w => w.word === f.cueWord);
        const sounds = word ? PHONICS_DATA.soundsOf(word) : [];
        if (sounds.length) this.audio.playBlendSequence?.(sounds, null,
          () => this._gateAudioSeq === seq && !this.done && !this._paused);
      }
      return;
    }
    const version = this.audio.cueVersion;
    this.audio.playWord?.(f.modelWord);
    setTimeout(() => {
      if (version !== this.audio.cueVersion || this._gateAudioSeq !== seq || this.done || this._paused) return;
      if (f.modelPair) this.audio.playWord?.(f.modelPair);
      else this.audio.playPhoneme?.(f.modelSound);
    }, 460);
  },
  _updateSkyTrail() {
    const sky = this._sky, p = this.player, w = this.stage.world;
    if (sky.won || p.worldX > this.H * 2) return;
    if (!sky.told) {
      sky.told = true;
      this._tip = { text: ['Light all three sky lanterns!', 'Slash on the last sky ledge!',
        'Jump from the middle lantern to the last!', 'Cross the crumbling sky steps!',
        'Slide, then stop at the last lantern!', 'Jump twice on the last sky ledge!'][w - 1], age: 0 };
    }
    const step = p.onGround ? p._standingOn?.skyStep : null;
    if (step == null) {
      if (p.onGround) { sky.last = -1; sky.jumps = 0; sky.launched = false; }
      else if (p.vy < 0 && sky.last === 1) sky.launched = true;
      sky.airborne = !p.onGround && p.vy < 0 || (sky.airborne && !p.onGround);
      return;
    }
    if (w === 6 && step === 2 && sky.last === 2 && sky.airborne) sky.jumps++;
    sky.airborne = false;
    if (!(sky.lit & (1 << step))) {
      sky.lit |= 1 << step;
      this.audio?.sfxCoin?.();
    }
    const finish = step === 2 && [
      sky.lit === 7, p._slashFrames > 0, sky.launched && sky.last === 1,
      sky.lit === 7, Math.abs(p.vx) < .35 && (sky.lit & 2), sky.jumps >= 2,
    ][w - 1];
    sky.last = step;
    if (!finish) return;
    sky.won = true;
    this.score += 500;
    const fresh = this.progress?.recordSkyTrail?.(this.stage.id);
    const total = Object.keys(this.progress?.data?.skyTrails || {}).length;
    const prize = fresh && (total === 1 ? 'Petal Cape' : total === 3 ? 'Night Cape' : '');
    this._tip = { text: prize ? prize + ' unlocked! Check Gear.' : 'Sky trail cleared! +500', age: 0 };
    this.audio?.sfxCheckpoint?.();
    this.fx.spawn('spark', p.screenX + p.w / 2, p.y + p.h * .5, 10);
  },

  _drawSkyTrail(ctx) {
    const k = this.H / 520;
    ctx.save();
    for (const ledge of this.platforms) {
      if (ledge.skyStep == null || ledge.broken || !ledge.isVisible(this._viewWidth)) continue;
      const lit = this._sky.won || (this._sky.lit & (1 << ledge.skyStep));
      ctx.save();
      ctx.translate(ledge.sx + ledge.w / 2, ledge.sy - 32 * k);
      ctx.scale(k, k);
      ctx.fillStyle = '#452435';
      ctx.fillRect(-3, -6, 6, 38);
      ctx.fillRect(-14, -21, 28, 6);
      ctx.fillStyle = lit ? '#ffcf47' : '#b32c39';
      ctx.lineWidth = 3; ctx.strokeStyle = '#452435';
      ctx.beginPath(); ctx.ellipse(0, -2, 16, 17, 0, 0, Math.PI * 2); ctx.fill(); ctx.stroke();
      ctx.fillStyle = lit ? '#452435' : '#fff6ca';
      ctx.textAlign = 'center'; ctx.textBaseline = 'middle'; ctx.font = 'bold 17px sans-serif';
      ctx.fillText(lit ? '★' : String(ledge.skyStep + 1), 0, -1);
      ctx.restore();
    }
    ctx.restore();
  },

  _updateSoundFork() {
    const f = this.soundFork, p = this.player;
    if (!f) return;
    const x = p.worldX + p.w / 2;
    if (f.modelWord && !f.modelHeard && x >= f.x0) {
      f.modelHeard = true;
      this._speakForkCue('model');
    }
    if (f.cueWord && !f.clueHeard && x >= f.x1) {
      f.clueHeard = true;
      this._speakForkCue('choice');
    }
    const onLedge = p.onGround && (f.trail
      ? p._standingOn?.trailStep != null : p._standingOn?.worldX === f.from);
    if (x >= f.x && x <= f.to && onLedge && !f.revealed) {
      f.choice = 'upper';
      f.revealed = true;
      f.revealAt = this._age;
      this.secretFound = true;
      this.progress?.recordSecret?.(this.stage.id);
      this.audio?.sfxCheckpoint?.();
      this._tip = { text: 'Upper trail: +1 Rice Storm charge', age: 0, low: f.lowReward };
      // A player may jump out of curiosity. The route is not evidence
      // of phonics mastery; the arena still assesses the same skills.
    } else if (x >= f.to && !f.choice) {
      f.choice = 'ground';
      // No penalty or interruption. Make it clear there was another route.
      if (this.stage.id === 1) {
        this._tip = { text: 'Try the high path next time!', age: 0 };
      }
    }
  },
  _drawForestFooting(ctx) {
    const p = this.player, worldX = p.worldX + p.w/2, feet = p.y + p.h;
    let floor = this.groundY;
    for (const t of this.terrain) {
      const y = this.groundY - t.up;
      if (worldX >= t.x && worldX <= t.x + t.w && y >= feet - 2) floor = Math.min(y, floor);
    }
    for (const t of this.platforms) {
      if (!t.broken && worldX >= t.worldX && worldX <= t.worldX + t.w && t.sy >= feet - 2) {
        floor = Math.min(t.sy, floor);
      }
    }
    const nearness = Math.max(0, 1 - Math.max(0, floor-feet) / (p.h * .9));
    if (!nearness) return;
    ctx.save();
    ctx.fillStyle = `rgba(35,29,14,${.26 * nearness})`;
    ctx.beginPath();
    ctx.ellipse(p.screenX + p.w/2, floor + 1, p.w * (.22 + .08 * nearness), Math.max(2, p.k * 2), 0, 0, Math.PI * 2);
    ctx.fill();
    ctx.restore();
  },
  _drawSoundFork(ctx) {
    const f = this.soundFork, k = this.player.k;
    if (!f) return;
    const board = (worldX, baseY, label, word = null, elevated = false, active = false) => {
      const x = worldX - this.camOffset, size = Math.min(60, 44 * k);
      if (!label) return;
      const w = word ? size * 2 : Math.max(size, Math.min(135, label.length * 11 + 18)), h = size * .95;
      if (x + w < 0 || x - w > this._viewWidth) return;
      const y = baseY - ((elevated ? 19 * k : this.player.h * .54) + h * .5);
      ctx.save();
      if (!elevated) {
        ctx.fillStyle = '#725139'; ctx.fillRect(x - 2, y + h/2, 4, baseY - y - h/2);
      }
      if (active) {
        ctx.fillStyle = '#ffd85a';
        ctx.beginPath(); ctx.roundRect(x - w/2 - 5, y - h/2 - 5, w + 10, h + 10, 11); ctx.fill();
      }
      ctx.fillStyle = '#fff2c8'; ctx.strokeStyle = '#5b3c24'; ctx.lineWidth = 2;
      ctx.beginPath(); ctx.roundRect(x - w/2, y - h/2, w, h, 8); ctx.fill(); ctx.stroke();
      if (word && typeof WordPictures !== 'undefined') {
        WordPictures.draw(ctx, word, ({sun:'☀️',dog:'🐶',cat:'🐱',bus:'🚌',man:'👨',kit:'🧰',van:'🚐'})[word] || '🔊', x - size*.4, y, size*.75);
      }
      ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
      ctx.font = `700 ${Math.max(17, size*.56)}px Andika, system-ui`;
      ctx.fillStyle = '#2f2018';
      ctx.fillText(label, x + (word ? size*.43 : 0), y, w - (word ? size * .75 : 10));
      ctx.restore();
    };
    if (f.prompt && Math.abs(f.x1 - this.camOffset - this._viewWidth * .5) <= this._viewWidth * .52) {
      ctx.save();
      const px = Math.max(57, Math.min(this._viewWidth - 57, f.x1 - this.camOffset));
      const py = this.groundY - this.player.h * .54 - 45*k;
      ctx.fillStyle = '#292116';
      ctx.beginPath(); ctx.roundRect(px - 53, py - 15, 106, 20, 6); ctx.fill();
      ctx.font = '700 12px Andika, system-ui'; ctx.fillStyle = '#fff2c8';
      ctx.textAlign = 'center'; ctx.fillText(f.prompt, px, py);
      ctx.restore();
    }
    const lit = kind => f.cueHighlight === kind && this._age < f.cueHighlightUntil;
    if (f.modelWord) board(f.x0 + (this.stage.id === 1 ? -34 : 72) * k, this.groundY, f.modelPair || f.modelSound, f.modelWord, false, lit('model'));
    if (f.cueWord) {
      if (f.trail) {
        const word = this.stage.words.find(w => w.word === f.cueWord);
        const cue = f.cueMode === 'blend' && word
          ? PHONICS_DATA.getRunnerCoinTiles(word).map(t => t.label).join(' · ') : f.cueWord;
        board(f.x1, this.groundY, cue, null, false, lit('choice'));
      } else board(f.x1, this.groundY, '👂', f.cueWord, false, lit('choice'));
    }
    // Put the direction boards just before the ledge, not halfway over
    // it: at phone width the child sees both letters before jump time.
    board(f.from - 49*k, this.groundY - f.up, f.upper || '↑', null, true);
    board(f.from - 49*k, this.groundY, f.lower || '→');
    // A small nook at the end of the upper path. The sprout wakes even
    // when Reduced Motion skips the pop.
    const sx = (f.trail ? f.x + 22*k : f.to - 115*k) - this.camOffset;
    const base = this.groundY - (f.revealUp || f.up);
    if (sx < -60*k || sx > this._viewWidth + 60*k) return;
    ctx.save();
    ctx.translate(sx, base);
    if (f.trail) {
      ctx.strokeStyle = '#5b3c24'; ctx.lineWidth = Math.max(2, 3*k);
      ctx.beginPath(); ctx.moveTo(0, 0); ctx.lineTo(0, -48*k); ctx.stroke();
      ctx.fillStyle = f.revealed ? '#8ad66a' : '#f1c15e';
      ctx.beginPath(); ctx.moveTo(0, -47*k); ctx.lineTo(27*k, -38*k); ctx.lineTo(0, -27*k); ctx.closePath();
      ctx.fill(); ctx.stroke();
      if (f.revealed) {
        ctx.fillStyle = '#173820'; ctx.font = `700 ${Math.max(12, 15*k)}px Andika, system-ui`;
        ctx.fillText('✓', 3*k, -33*k);
      }
      ctx.restore(); return;
    }
    ctx.fillStyle = '#2f5236';
    ctx.beginPath(); ctx.roundRect(-43*k, -49*k, 86*k, 49*k, [24*k,24*k,5*k,5*k]); ctx.fill();
    if (f.revealed) {
      ctx.fillStyle = '#fff0ac';
      ctx.beginPath(); ctx.roundRect(-35*k, -42*k, 70*k, 42*k, [20*k,20*k,4*k,4*k]); ctx.fill();
      const reduced = typeof window !== 'undefined' && window.REDUCED_MOTION;
      const t = Math.min(1, (this._age - f.revealAt) / 26);
      const appear = reduced ? 1 : Math.max(.4, 1 - Math.pow(1 - t, 2) + Math.sin(t * Math.PI) * .2);
      ctx.scale(appear, appear);
      const art = this.sprites?.[f.decor || 'sound-sprout'];
      if (artReady(art)) {
        const h = 57*k, w = h * art.naturalWidth / art.naturalHeight;
        ctx.drawImage(art, -w/2, -h, w, h);
      } else {
        ctx.fillStyle = '#87bc52';
        ctx.beginPath(); ctx.ellipse(0,-19*k,18*k,15*k,0,0,Math.PI*2); ctx.fill();
        ctx.fillStyle = '#304822';
        ctx.beginPath(); ctx.ellipse(0,-40*k,14*k,5*k,-.5,0,Math.PI*2); ctx.fill();
        ctx.fillStyle = '#2c3520';
        for (const x of [-6,6]) { ctx.beginPath(); ctx.arc(x*k,-18*k,1.6*k,0,Math.PI*2); ctx.fill(); }
      }
    }
    ctx.restore();
  },
  _gateSpeak() {
    const gate = this.soundGate;
    if (!gate || !this.audio || this._paused) return;
    this.audio.stopSpeech?.();
    const seq = ++this._gateAudioSeq;
    if (gate.sounds.length) {
      this.audio.playBlendSequence?.(gate.sounds, null,
        () => this._gateAudioSeq === seq && !this.done && !this._paused);
    } else this.audio.speak?.(gate.voice);
  },
  _gatePlace(center) {
    const p = this.player;
    p.worldX = center - p.w / 2;
    p.y = this.groundY - p.h;
    p.vx = p.vy = 0;
    p.onGround = true;
    p._standingOn = p._inPit = null;
    p._holdingJump = false;
  },
  _updateSoundGate() {
    const gate = this.soundGate;
    if (!gate || gate.state === 'solved') return;
    const p = this.player, center = p.worldX + p.w / 2;
    if (gate.state === 'approach') {
      if (center < gate.x) return;
      gate.state = 'hold';
      this._gatePlace(gate.x);
      this._gateSpeak();
      return;
    }
    if (gate.state === 'bounce') {
      const step = Math.max(0, --gate.bounce / 11);
      this._gatePlace(gate.x + this._gateWidth() * gate.bounceSide * step * step);
      if (step === 0) gate.state = 'hold';
      return;
    }
    if (gate.state === 'hold') {
      this._gatePlace(gate.x);
      if (!this.keys.left && !this.keys.right) gate.state = 'pick';
      return;
    }
    const distance = center - gate.x;
    if (Math.abs(distance) < this._gateWidth()) return;
    const answer = distance < 0 ? 0 : 1;
    if (answer !== gate.correct) {
      gate.misses++;
      gate.bounce = 11;
      gate.bounceSide = distance < 0 ? -1 : 1;
      gate.state = 'bounce';
      this._gateAudioSeq++;
      this.audio?.speak?.(gate.hint);
      this._gatePlace(gate.x + this._gateWidth() * gate.bounceSide);
      return;
    }
    gate.state = 'solved';
    this._gateAudioSeq++;
    this.audio?.sfxCheckpoint?.();
    if (this.progress && typeof window !== 'undefined') {
      window.Review?.shared().grade(gate.target, gate.misses === 0, { stage: this.stage.id, maxBox: 2 });
    }
  },
  _drawSoundGate(ctx) {
    const gate = this.soundGate;
    if (!gate) return;
    const cx = gate.x - this.camOffset;
    if (cx < -this._viewWidth * .5 || cx > this._viewWidth * 1.5) return;
    const gap = this._gateWidth(), w = gap * 1.3, h = w * 1.04, y = this.groundY - h;
    const torii = this.sprites?.['torii-gate'], sign = this.sprites?.['gate-sign'];
    ctx.save();
    ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
    gate.labels.forEach((label, i) => {
      const x = cx + (i === 0 ? -gap : gap);
      ctx.save();
      if (gate.state === 'solved' && i === gate.correct) {
        ctx.shadowColor = '#f9e491'; ctx.shadowBlur = 18;
      }
      if (artReady(torii)) ctx.drawImage(torii, x - w / 2, y, w, h);
      else {
        ctx.fillStyle = '#ae3d31';
        ctx.fillRect(x - w * .36, y, w * .12, h);
        ctx.fillRect(x + w * .24, y, w * .12, h);
        ctx.fillRect(x - w * .5, y, w, h * .16);
        ctx.fillRect(x - w * .4, y + h * .22, w * .8, h * .1);
      }
      ctx.restore();
      const sy = y + h * .25, sh = Math.max(32, h * .38);
      if (artReady(sign)) ctx.drawImage(sign, x - w * .42, sy, w * .84, sh);
      else {
        ctx.fillStyle = '#f9dda3';
        ctx.beginPath(); ctx.roundRect(x - w * .42, sy, w * .84, sh, 5); ctx.fill();
      }
      ctx.fillStyle = '#301a12'; ctx.font = `700 ${Math.min(22, Math.max(13, w * .2))}px Andika, sans-serif`;
      ctx.fillText(label, x, sy + sh * .61, w * .73);
    });
    if (['hold', 'pick', 'bounce'].includes(gate.state)) {
      const gy = Math.max(this.H * .25, y - Math.min(76, this.H * .15));
      const giri = this.sprites?.giri;
      if (artReady(giri)) {
        const s = Math.min(70, w * .69);
        ctx.drawImage(giri, cx - s / 2, gy - s - 12, s, s);
      }
      const label = gate.misses ? gate.hint : gate.prompt;
      const width = Math.min(this._viewWidth - 24, 530);
      ctx.fillStyle = '#382817f4';
      ctx.beginPath(); ctx.roundRect(cx - width / 2, gy, width, 49, 10); ctx.fill();
      ctx.fillStyle = '#fff6da';
      ctx.font = '700 16px Andika, system-ui';
      ctx.fillText(label, cx, gy + 15, width - 18);
      ctx.font = '700 12px system-ui';
      ctx.fillText('Walk left or right through a gate', cx, gy + 35, width - 18);
    }
    ctx.restore();
  },

  // Cut: the stalk stays a wall while it topples, so Riku cannot walk into
  // the gap before the bridge is there.
  _startFell(t) {
    if (t._felling != null) return;
    t._felling = 0;
    this._screenShake = Math.max(this._screenShake, 8);
    this.bambooCut = (this.bambooCut || 0) + 1;
    this.particles.push(new RunnerParticle(t.x - this.camOffset + t.w / 2, this.groundY - this.H * 0.45, '🎋 TIMBER!', '#C5E1A5', -3));
    this.audio?.sfxGroundPound?.();
  },

  _fell(t, restoring = false) {
    const i = this.terrain.indexOf(t);
    if (i >= 0) this.terrain.splice(i, 1);
    // The bridge is the hidden platform that starts at the stalk's foot.
    const bridge = this.platforms
      .filter(q => q.felled && q.hidden && q.worldX >= t.x - t.w && q.worldX <= t.x + t.w * 2)
      .sort((a, b) => Math.abs(a.worldX - t.x) - Math.abs(b.worldX - t.x))[0];
    if (bridge) { bridge.hidden = false; bridge.broken = false; }
    if (t.layoutId != null) this._cutBambooIds.add(t.layoutId);
    if (restoring) return;
    if (this._tip?.kind === 'timber') this._tip = null;
    this.timberFelled = (this.timberFelled || 0) + 1;
    this._screenShake = Math.max(this._screenShake, 16);
    for (let n = 0; n < 8 && bridge; n++) {
      this.dustParticles.push(new DustParticle(bridge.sx + (bridge.w * n) / 8, this.groundY));
    }
  },

  _updateShowcase() {
    for (const t of this.terrain) {
      if (t._felling != null && ++t._felling >= R_FELL_FRAMES) { this._fell(t); break; }
    }
    // Secret room: found by standing on its floor.
    const p = this.player;
    if (this.secret && !this.secretFound && p.onGround && !p._standingOn) {
      const cx = p.worldX + p.w / 2;
      if (cx > this.secret.x0 && cx < this.secret.x1) {
        this.secretFound = true;
        this.score += 500;
        this.particles.push(new RunnerParticle(this.W / 2, this.H * 0.3, '🏯 SECRET DOJO! +500', '#FFD54F', -2.5, 0, 90));
        this._tip = { text: 'You found the secret dojo!', age: 0 };
        this.audio?.sfxCheckpoint?.();
        this.progress?.recordSecret?.(this.stage.id);
      }
    }
    if (!this._giriOn) return;
    if (this._giri && this._giri.age < R_GIRI_SHOW) this._giri.age++;
    // Pushing at bamboo without swinging: Giri has a word.
    const ahead = this.terrain.find(t => t.bamboo && t._felling == null
      && Math.abs(t.x - (p.worldX + p.w - p._footInset())) < 14 * p.k);
    if (ahead && this.keys.right && p.onGround && !(p._slashFrames > 0)) {
      if (++this._bambooPush === 150) {
        this._giriSay('Psst, Riku! Bamboo is scared of swords. Press SLASH!', 'bamboo');
      }
    } else if (!ahead) this._bambooPush = 0;
    // Hearts lost: after the second, a hint about whoever is nearest.
    if (this._lastHp != null && p.hp < this._lastHp) {
      this._hurts = (this._hurts || 0) + 1;
      if (this._hurts % 2 === 0) {
        const near = list => list.some(e => !e.defeated && Math.abs(e.sx - p.screenX) < this.W * 0.3);
        if (near(this.spinyDinos)) this._giriSay('Spiny dinos are pointy on top. Jump OVER, not on!', 'spiny');
        else this._giriSay('Ouch! Jump on dinos from above, or SLASH them.', 'hurt' + this._hurts);
      }
    }
    this._lastHp = p.hp;
  },

  // Giri's line: once per topic, shown for a few seconds, read aloud.
  _giriSay(text, topic) {
    if (!this._giriOn) return false;
    this._giriSaid ||= new Set();
    if (this._giriSaid.has(topic)) return false;
    this._giriSaid.add(topic);
    this._giri = { text, age: 0 };
    this.giriLines = (this.giriLines || 0) + 1;
    this.audio?.speak?.(text);
    return true;
  },

  // Third fall at the same gap: Giri lends a hand. A rice-ball step in the
  // middle of the gap halves the jump; over a river he just says to wait.
  _giriHelpAtGap(pit) {
    if (!this._giriOn || pit._giriStep) return;
    const raft = this.movingPlatforms.some(mp => mp.worldX < pit.x + pit.w && mp.worldX + mp.w > pit.x);
    if (raft) { this._giriSay('The raft is slow. Like me before breakfast. Wait for it!', 'raft'); return; }
    const k = this.player.k || 1;
    const w = Math.round(110 * k);
    const step = new RunnerPlatform(Math.round(pit.x + pit.w / 2 - w / 2), this.groundY - Math.round(40 * k), w, 'rice');
    step.h = Math.round(20 * k);
    step.giri = true;
    step.updateScreen(this.camOffset);
    this.platforms.push(step);
    pit._giriStep = step;
    this.giriSteps = (this.giriSteps || 0) + 1;
    this._giri = null; this._giriSaid?.delete('gap');
    this._giriSay('I made you a rice-ball step. Please do not eat it.', 'gap');
  },

  // The boss lands at the dojo gate; the fight follows without a cut to
  // black (SlashGame skips its title card for a boss-gate stage).
  _updateGateIntro() {
    const g = this._gateIntro, p = this.player;
    g.age++;
    p.vx *= 0.85;
    p.applyInput({}, this.levelW);
    p.update(this.groundY, this.platforms);
    p.screenX = p.worldX - this.camOffset;
    if (g.age === 60) { this._screenShake = 22; this.audio?.sfxGroundPound?.(); }
    if (this._screenShake > 0) this._screenShake--;
    if (g.age >= R_GATE_INTRO) this._end('flag');
  },

  _drawGateIntro(ctx) {
    const g = this._gateIntro;
    if (!g) return;
    const W = this.W, H = this.H, gy = this.groundY;
    const spr = this.sprites?.[this.stage.bossFile];
    const bh = H * 0.42, bw = spr && spr.naturalWidth ? bh * spr.naturalWidth / spr.naturalHeight : bh;
    const bx = Math.min(W - bw - 20, this.flag.sx - bw * 0.2);
    // Drops from the sky, lands at frame 60, then stands.
    const t = Math.min(1, g.age / 60);
    const by = (gy - bh) * (t * t) - bh * (1 - t * t);
    ctx.save();
    ctx.fillStyle = `rgba(20,0,10,${Math.min(0.35, g.age / 200)})`;
    ctx.fillRect(0, 0, W, H);
    if (spr && spr.complete && spr.naturalWidth) ctx.drawImage(spr, bx, by, bw, bh);
    if (g.age > 60) {
      const a = Math.min(1, (g.age - 60) / 20);
      ctx.globalAlpha = a;
      ctx.fillStyle = 'rgba(10,6,14,0.85)';
      ctx.fillRect(0, H * 0.08, W, H * 0.14);
      ctx.fillStyle = '#FFD54F';
      ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
      ctx.font = `bold ${Math.round(H * 0.06)}px sans-serif`;
      ctx.fillText(`${this.stage.bossName || 'The Guardian'} blocks the dojo!`, W / 2, H * 0.15);
    }
    // The last moments brighten to white; the battle fades in from it.
    if (g.age > R_GATE_INTRO - 30) {
      ctx.globalAlpha = (g.age - (R_GATE_INTRO - 30)) / 30;
      ctx.fillStyle = '#FFF8E1';
      ctx.fillRect(0, 0, W, H);
    }
    ctx.restore();
  },

  // A torii: two red posts, two beams. Drawn at the flag's place.
  _drawDojoGate(ctx) {
    const k = this.player.k || 1, gy = this.groundY;
    const x = this.flag.sx, w = 150 * k, h = 250 * k, post = 16 * k;
    const art = this.sprites?.['torii-gate'];
    if (artReady(art)) {
      // the painted gate, centred where the drawn one stood, about as tall
      const aw = 320 * k, ah = aw * art.naturalHeight / art.naturalWidth;
      ctx.drawImage(art, x + w / 2 - aw / 2, gy - ah, aw, ah);
      return;
    }
    ctx.save();
    ctx.fillStyle = '#C62828';
    ctx.fillRect(x, gy - h, post, h);
    ctx.fillRect(x + w - post, gy - h, post, h);
    ctx.fillRect(x - 20 * k, gy - h - 4 * k, w + 40 * k, 18 * k);
    ctx.fillRect(x - 4 * k, gy - h * 0.78, w + 8 * k, 12 * k);
    ctx.fillStyle = '#212121';
    ctx.fillRect(x - 24 * k, gy - h - 12 * k, w + 48 * k, 9 * k);
    ctx.restore();
  },

  _drawFelling(ctx, t) {
    const pivotX = t.x + t.w / 2 - this.camOffset;
    const u = Math.min(1, t._felling / R_FELL_FRAMES);
    ctx.save();
    ctx.translate(pivotX, this.groundY);
    ctx.rotate((Math.PI / 2) * u * u);             // slow start, fast finish
    ctx.translate(-pivotX, -this.groundY);
    this._drawBamboo(ctx, t);
    ctx.restore();
  },

  // The room under a walkway: a dark wooden interior with lanterns, so
  // a player walking above can see there is something down there.
  _drawChambers(ctx) {
    for (const c of this.chambers) {
      const x0 = c.x0 - this.camOffset, x1 = c.x1 - this.camOffset;
      if (x1 < 0 || x0 > this.W) continue;
      const top = this.groundY - c.up;
      const art = this.sprites?.['dojo-wall'];
      if (artReady(art)) {
        // The painted dojo wall, repeated with every other copy mirrored so
        // the edges always meet, and shaded: it is a room under the floor.
        const h = c.up, tw = h * art.naturalWidth / art.naturalHeight;
        ctx.save();
        ctx.beginPath(); ctx.rect(x0, top, x1 - x0, h); ctx.clip();
        for (let i = 0, x = x0; x < x1; i++, x += tw) {
          ctx.save();
          if (i % 2) { ctx.translate(x + tw, top); ctx.scale(-1, 1); } else ctx.translate(x, top);
          ctx.drawImage(art, 0, 0, Math.ceil(tw) + 1, h);
          ctx.restore();
        }
        ctx.fillStyle = 'rgba(30,16,8,0.28)';
        ctx.fillRect(x0, top, x1 - x0, h);
        ctx.restore();
        continue;
      }
      ctx.save();
      ctx.fillStyle = 'rgba(40,24,16,0.82)';
      ctx.fillRect(x0, top, x1 - x0, c.up);
      ctx.strokeStyle = 'rgba(120,80,50,0.5)'; ctx.lineWidth = 2;
      for (let x = x0 + 40; x < x1; x += 80) { ctx.beginPath(); ctx.moveTo(x, top); ctx.lineTo(x, this.groundY); ctx.stroke(); }
      const k = this.player.k || 1;
      for (let x = x0 + 90; x < x1 - 40; x += 240) {
        const glow = 0.6 + 0.2 * Math.sin(this._age * 0.05 + x);
        ctx.fillStyle = `rgba(255,152,0,${glow})`;
        ctx.beginPath(); ctx.ellipse(x, top + 50 * k, 12 * k, 16 * k, 0, 0, Math.PI * 2); ctx.fill();
      }
      ctx.restore();
    }
  },

  // Giri's line in a bubble at the bottom left. Giri's own art is drawn
  // only if it is in the sprite set (assets/sprites/giri.webp): this code
  // does not invent a look for an established character.
  _drawGiri(ctx) {
    const g = this._giri;
    if (!g || g.age >= R_GIRI_SHOW) return;
    const H = this.H, W = this.W;
    const a = Math.min(1, g.age / 12, (R_GIRI_SHOW - g.age) / 20);
    const spr = this.sprites?.giri;
    const art = spr && spr.complete && spr.naturalWidth ? H * 0.16 : 0;
    const fs = Math.max(13, Math.round(H * 0.034));
    ctx.save();
    ctx.globalAlpha = a;
    ctx.font = `bold ${fs}px sans-serif`;
    const maxW = Math.min(W * 0.62, 520);
    const words = g.text.split(' '), lines = [];
    let line = '';
    for (const w of words) {
      const t = line ? line + ' ' + w : w;
      if (ctx.measureText(t).width > maxW && line) { lines.push(line); line = w; } else line = t;
    }
    lines.push(line);
    const bw = maxW + 24, bh = (lines.length + 1) * fs * 1.25 + 16;
    // Top centre, under the tip banner: clear of Riku, the stage label
    // and the touch controls, which all live along the bottom.
    const x = (W - bw) / 2 + art / 2, y = H * 0.31;
    if (art) ctx.drawImage(spr, x - art - 6, y, art * spr.naturalWidth / spr.naturalHeight, art);
    ctx.fillStyle = 'rgba(255,253,245,0.96)';
    ctx.strokeStyle = '#5D4037'; ctx.lineWidth = 2;
    ctx.beginPath(); ctx.roundRect(x, y, bw, bh, 12); ctx.fill(); ctx.stroke();
    ctx.fillStyle = '#BF360C'; ctx.textAlign = 'left'; ctx.textBaseline = 'top';
    ctx.fillText('Giri', x + 12, y + 8);
    ctx.fillStyle = '#3E2723';
    lines.forEach((l, i) => ctx.fillText(l, x + 12, y + 8 + (i + 1) * fs * 1.25));
    ctx.restore();
  },
});
