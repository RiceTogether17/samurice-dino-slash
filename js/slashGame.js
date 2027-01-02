'use strict';
// === CHANGE LOG ===
// Step 1 (Visuals & Polish):
// - Added sprite-sheet manifest support with safe placeholder fallbacks.
// - Added spriteSheet metadata registry so renderer classes can animate from sheets.
// Step 5 (Audio/UX/Mobile): first-play interactive tutorial + mobile touch improvements.
// Step 6 (Technical): 60 FPS pacing cap, full preload gate, and `~` debug overlay toggle.
// ============================================================
// SLASH GAME — js/slashGame.js
// Main orchestrator for Samurice Dino Slash.
// State machine: MENU → STAGE_SELECT → RUNNER → TRANSITION
// → BATTLE → STAGE_WIN/LOSE → STAGE_SELECT
//
// Keeps Dino Dash (game.js) 100% untouched.
// Overrides launchSlashGame() from game.js.
// ============================================================
// Canvas screens that hold more than one screenful. Each names the property
// its scroll offset lives on; `_bindMenuScroll` reads this to decide whether
// a drag or a wheel means anything on the current screen.
const SCROLLABLE = {
  achievements: '_achScroll',
  shop:         '_shopScroll',
};

// ── Sprite manifest ──────────────────────────────────────────
// All slash-game sprites live in assets/sprites/ and assets/dinosaurs/.
// Dino Dash originals remain at assets/*.png (game.js untouched).
const SLASH_SPRITES = {
  // ── Riku animation frames ─────────────────────────────────
  'riku-idle': 'assets/sprites/riku-idle.webp',
  'riku-walk-1': 'assets/sprites/riku-walk-1.webp',
  'riku-walk-2': 'assets/sprites/riku-walk-2.webp',
  'riku-walk-3': 'assets/sprites/riku-walk-3.webp',
  'riku-walk-4': 'assets/sprites/riku-walk-4.webp',
  'riku-run': 'assets/sprites/riku-run.webp', // fallback attack/run pose
  'riku-strike': 'assets/sprites/riku-strike.webp',
  'riku-jump': 'assets/sprites/riku-jump-1.webp', // alias
  'riku-jump-1': 'assets/sprites/riku-jump-1.webp',
  'riku-hurt': 'assets/sprites/riku-hurt.webp',
  'riku-victory': 'assets/sprites/riku-victory.webp',
  'riku-idle-left': 'assets/sprites/riku-idle-left.webp',
  'riku-walk-1-left': 'assets/sprites/riku-walk-1-left.webp',
  'riku-walk-2-left': 'assets/sprites/riku-walk-2-left.webp',
  'riku-walk-3-left': 'assets/sprites/riku-walk-3-left.webp',
  'riku-walk-4-left': 'assets/sprites/riku-walk-4-left.webp',
  'riku-run-left': 'assets/sprites/riku-run-left.webp',
  'riku-jump-1-left': 'assets/sprites/riku-jump-1-left.webp',
  'riku-fall-left': 'assets/sprites/riku-fall-left.webp',
  'riku-land-left': 'assets/sprites/riku-land-left.webp',
  'riku-hurt-left': 'assets/sprites/riku-hurt-left.webp',
  'riku-windup-left': 'assets/sprites/riku-windup-left.webp',
  'riku-strike-left': 'assets/sprites/riku-strike-left.webp',
  'riku-recover-left': 'assets/sprites/riku-recover-left.webp',
  'riku-fall': 'assets/sprites/riku-fall.webp',
  'riku-land': 'assets/sprites/riku-land.webp',
  'riku-windup': 'assets/sprites/riku-windup.webp',
  'riku-studio-storm': 'assets/sprites/riku-studio-storm.webp',
  'riku-recover': 'assets/sprites/riku-recover.webp',
  'riku-title': 'assets/sprites/riku-title.webp',
  // ── Runner entities & tiles ──────────────────────────────
  'phonics-coin': 'assets/sprites/phonics-coin.webp',
  'flying-enemy': 'assets/sprites/flying-enemy.webp',
  'spring-pad': 'assets/sprites/spring-pad.webp',
  'tile-dojo': 'assets/sprites/tile-dojo.webp',
  'tile-rice': 'assets/sprites/tile-rice.webp',
  // ── Painted scenery (docs/art-requests.md) ────────────────
  'platform-bamboo': 'assets/scenery/platform-bamboo.webp',
  'platform-stone': 'assets/scenery/platform-stone.webp',
  'platform-cracked': 'assets/scenery/platform-cracked.webp',
  'ground-w1': 'assets/scenery/ground-w1.webp',
  'ground-w2': 'assets/scenery/ground-w2.webp',
  'ground-w3': 'assets/scenery/ground-w3.webp',
  'ground-w4': 'assets/scenery/ground-w4.webp',
  'ground-w5': 'assets/scenery/ground-w5.webp',
  'ground-w6': 'assets/scenery/ground-w6.webp',
  'raft': 'assets/scenery/raft.webp',
  'water-strip': 'assets/scenery/water-strip.webp',
  'lava-strip': 'assets/scenery/lava-strip.webp',
  'question-block': 'assets/scenery/question-block.webp',
  'question-block-used': 'assets/scenery/question-block-used.webp',
  'goal-banner': 'assets/scenery/goal-banner.webp',
  'torii-gate': 'assets/scenery/torii-gate.webp',
  'gate-sign': 'assets/scenery/gate-sign.webp',
  'secret-scroll': 'assets/items/secret-scroll.webp',
  'endless-spikes': 'assets/scenery/endless-spikes.webp',
  'endless-gate': 'assets/scenery/endless-gate.webp',
  'bamboo-wall': 'assets/scenery/bamboo-wall.webp',
  'bamboo-fallen': 'assets/scenery/bamboo-fallen.webp',
  'riceball-step': 'assets/scenery/riceball-step.webp',
  'dojo-wall': 'assets/scenery/dojo-wall.webp',
  'giri': 'assets/sprites/giri.webp',
  // ── Minion dino ───────────────────────────────────────────
  'minion-dino': 'assets/sprites/dino-minion.webp',
  'dino-minion': 'assets/sprites/dino-minion.webp',
  // ── Runner enemy variants ─────────────────────────────────
  'shell-dino': 'assets/sprites/shell-dino.webp',
  'shell-dino-shell': 'assets/sprites/shell-dino-shell.webp',
  'spiny-dino': 'assets/sprites/spiny-dino.webp',
  'bomb-minion': 'assets/sprites/bomb-minion.webp',
  // ── Mini-bosses: unique named characters (worlds 1–2) ─────
  'sound-sprout': 'assets/dinosaurs/sound-sprout.webp',
  'sound-sprout-guardian': 'assets/dinosaurs/sound-sprout-guardian.webp',
  'echo-imp': 'assets/dinosaurs/echo-imp.webp',
  'rhyme-sprite': 'assets/dinosaurs/rhyme-sprite.webp',
  'glyph-goblin': 'assets/dinosaurs/glyph-goblin.webp',
  'paddy-pup': 'assets/dinosaurs/paddy-pup.webp',
  'bamboo-bub': 'assets/dinosaurs/bamboo-bub.webp',
  'reed-raptor': 'assets/dinosaurs/reed-raptor.webp',
  'dojo-dino': 'assets/dinosaurs/dojo-dino.webp',
  // ── Mini-bosses: per-world dinos with attack/hurt variants ─
  'mini-w1': 'assets/dinosaurs/mini-w1.webp',
  'mini-w1-attack': 'assets/dinosaurs/mini-w1-attack.webp',
  'mini-w1-hurt': 'assets/dinosaurs/mini-w1-hurt.webp',
  'mini-w2': 'assets/dinosaurs/mini-w2.webp',
  'mini-w2-attack': 'assets/dinosaurs/mini-w2-attack.webp',
  'mini-w2-hurt': 'assets/dinosaurs/mini-w2-hurt.webp',
  'mini-w3': 'assets/dinosaurs/mini-w3.webp',
  'mini-w3-attack': 'assets/dinosaurs/mini-w3-attack.webp',
  'mini-w3-hurt': 'assets/dinosaurs/mini-w3-hurt.webp',
  'mini-w4': 'assets/dinosaurs/mini-w4.webp',
  'mini-w4-attack': 'assets/dinosaurs/mini-w4-attack.webp',
  'mini-w4-hurt': 'assets/dinosaurs/mini-w4-hurt.webp',
  'mini-w5': 'assets/dinosaurs/mini-w5.webp',
  'mini-w5-attack': 'assets/dinosaurs/mini-w5-attack.webp',
  'mini-w5-hurt': 'assets/dinosaurs/mini-w5-hurt.webp',
  'mini-w6': 'assets/dinosaurs/mini-w6.webp',
  'mini-w6-attack': 'assets/dinosaurs/mini-w6-attack.webp',
  'mini-w6-hurt': 'assets/dinosaurs/mini-w6-hurt.webp',
  // ── Shop equipment & reward icons ─────────────────────────
  'item-sword-basic': 'assets/items/sword-basic.webp',
  'item-sword-golden': 'assets/items/sword-golden.webp',
  'item-sword-fire': 'assets/items/sword-fire.webp',
  'item-sword-ice': 'assets/items/sword-ice.webp',
  'item-sword-thunder': 'assets/items/sword-thunder.webp',
  'item-sword-rainbow': 'assets/items/sword-rainbow.webp',
  'item-hat-ninja': 'assets/items/hat-ninja.webp',
  'item-hat-crown': 'assets/items/hat-crown.webp',
  'item-hat-mushroom': 'assets/items/hat-mushroom.webp',
  'item-hat-star': 'assets/items/hat-star.webp',
  'item-comp-baby-rex': 'assets/items/comp-baby-rex.webp',
  'item-comp-duck': 'assets/items/comp-duck.webp',
  'item-comp-koi': 'assets/items/comp-koi.webp',
  'item-comp-panda': 'assets/items/comp-panda.webp',
  'item-pu-magnet': 'assets/items/pu-magnet.webp',
  'item-pu-timeslow': 'assets/items/pu-timeslow.webp',
  'item-pu-autoblend': 'assets/items/pu-autoblend.webp',
  'item-pu-dbljump': 'assets/items/pu-dbljump.webp',
  'item-pu-shield': 'assets/items/pu-shield.webp',
  'power-echo-ears': 'assets/items/power-echo-ears.svg',
  'power-rice-rocket': 'assets/items/power-rice-rocket.svg',
  'power-rhyme-cape': 'assets/items/power-rhyme-cape.svg',
  'power-glyph-boots': 'assets/items/power-glyph-boots.svg',
  'power-boss-star': 'assets/items/power-boss-star.svg',
  'medal-unlocked': 'assets/items/medal-unlocked.webp',
  'medal-locked': 'assets/items/medal-locked.webp',
  // ── Battle arena backgrounds (per world) ──────────────────
  'arena-1': 'assets/backgrounds/arena-1.jpg',
  'arena-2': 'assets/backgrounds/arena-2.jpg',
  'arena-3': 'assets/backgrounds/arena-3.jpg',
  'arena-4': 'assets/backgrounds/arena-4.jpg',
  'arena-5': 'assets/backgrounds/arena-5.jpg',
  'arena-6': 'assets/backgrounds/arena-6.jpg',
  // ── Stage bosses ──────────────────────────────────────────
  'stage-1-rex': 'assets/dinosaurs/trex.webp',
  'stage-1-tri': 'assets/dinosaurs/triceratops.webp',
  'stage-2-rapi': 'assets/dinosaurs/velociraptor.webp',
  'stage-2-stego': 'assets/dinosaurs/stegosaurus.webp',
  'stage-3-brachio':'assets/dinosaurs/brachiosaurus.webp',
  'stage-3-ptera': 'assets/dinosaurs/pteranodon.webp',
  'stage-4-anky': 'assets/dinosaurs/ankylosaurus.webp',
  'stage-5-spino': 'assets/dinosaurs/spinosaurus.webp',
  'stage-5-pachy': 'assets/dinosaurs/pachycephalosaurus.webp',
  'stage-6-dilo': 'assets/dinosaurs/dilophosaurus.webp',
  // ── Boss variants ────────────────────────────────────────
  'trex-attack': 'assets/dinosaurs/trex-attack.webp',
  'trex-hurt': 'assets/dinosaurs/trex-hurt.webp',
  'triceratops-attack': 'assets/dinosaurs/triceratops-attack.webp',
  'triceratops-hurt': 'assets/dinosaurs/triceratops-hurt.webp',
  'velociraptor-attack': 'assets/dinosaurs/velociraptor-attack.webp',
  'velociraptor-hurt': 'assets/dinosaurs/velociraptor-hurt.webp',
  'stegosaurus-attack': 'assets/dinosaurs/stegosaurus-attack.webp',
  'stegosaurus-hurt': 'assets/dinosaurs/stegosaurus-hurt.webp',
  'brachiosaurus-attack': 'assets/dinosaurs/brachiosaurus-attack.webp',
  'brachiosaurus-hurt': 'assets/dinosaurs/brachiosaurus-hurt.webp',
  'pteranodon-attack': 'assets/dinosaurs/pteranodon-attack.webp',
  'pteranodon-hurt': 'assets/dinosaurs/pteranodon-hurt.webp',
  'ankylosaurus-attack': 'assets/dinosaurs/ankylosaurus-attack.webp',
  'ankylosaurus-hurt': 'assets/dinosaurs/ankylosaurus-hurt.webp',
  'spinosaurus-attack': 'assets/dinosaurs/spinosaurus-attack.webp',
  'spinosaurus-hurt': 'assets/dinosaurs/spinosaurus-hurt.webp',
  'pachycephalosaurus-attack': 'assets/dinosaurs/pachycephalosaurus-attack.webp',
  'pachycephalosaurus-hurt': 'assets/dinosaurs/pachycephalosaurus-hurt.webp',
  'dilophosaurus-attack': 'assets/dinosaurs/dilophosaurus-attack.webp',
  'dilophosaurus-hurt': 'assets/dinosaurs/dilophosaurus-hurt.webp',
  // ── Stage backgrounds (.jpg) ──────────────────────────────
  'stage-1-rice-paddy': 'assets/backgrounds/stage-1.jpg',
  'stage-2-bamboo': 'assets/backgrounds/stage-2.jpg',
  'stage-3-cherry-temple': 'assets/backgrounds/stage-3.jpg',
  'stage-4-ruins': 'assets/backgrounds/stage-4.jpg',
  'stage-5-mountain-terraces':'assets/backgrounds/stage-5.jpg',
  'stage-6-volcanic': 'assets/backgrounds/stage-6.jpg',
  'bonus-training': 'assets/backgrounds/bonus.jpg',
  'victory-golden-harvest': 'assets/backgrounds/victory.jpg',
};


// Preload only startup-critical sprites before leaving loading screen.
// Non-critical assets continue streaming in the background.
// Recoloured boss art. A stage's bossFile "stage-2-stego~stone" means the
// stegosaurus drawn through the "stone" filter. Worlds 3-6 have four
// practice-stage bosses each but not four unique pictures, and every one of
// those stages used to draw the same world picture. Matching art to each
// boss's name, with a recolour where a world needs a dinosaur twice, gives
// every stage its own boss.
const BOSS_TINTS = {
  stone:    'grayscale(1) brightness(1.05) contrast(1.05)',
  relic:    'sepia(0.9) saturate(1.3) brightness(0.95)',
  crag:     'grayscale(0.75) brightness(0.85)',
  gold:     'hue-rotate(60deg) saturate(1.3)',
  frost:    'hue-rotate(150deg) brightness(1.1)',
  ash:      'grayscale(0.9) brightness(0.95)',
  magma:    'sepia(1) saturate(10) hue-rotate(-20deg) brightness(0.75) contrast(1.3)',
  obsidian: 'grayscale(1) brightness(0.62) contrast(1.3)',
};

/** Sprite keys a tinted boss needs: its picture plus attack and hurt poses. */
function bossTintJobs() {
  const jobs = new Map();   // source key -> Set of tints
  for (const st of (typeof PHONICS_DATA !== 'undefined' ? PHONICS_DATA.stageList : [])) {
    if (!st.bossTint) continue;
    const base = st.bossFile.split('~')[0];
    const m = String(SLASH_SPRITES[base] || '').match(/([A-Za-z0-9_-]+)\.[a-z0-9]+$/i);
    const species = m ? m[1] : base;
    for (const k of [base, `${species}-attack`, `${species}-hurt`]) {
      if (!SLASH_SPRITES[k]) continue;
      if (!jobs.has(k)) jobs.set(k, new Set());
      jobs.get(k).add(st.bossTint);
    }
  }
  return jobs;
}

/**
 * A recoloured copy that draws like the original image: drawing code checks
 * complete/naturalWidth, and the battle reads src to find the poses. Where
 * the browser has no canvas filter the copy keeps the original colours.
 */
function tintedSprite(img, filter) {
  const c = document.createElement('canvas');
  c.width = img.naturalWidth; c.height = img.naturalHeight;
  const g = c.getContext('2d');
  g.filter = filter;
  g.drawImage(img, 0, 0);
  c.complete = true;
  c.naturalWidth = c.width; c.naturalHeight = c.height;
  c.src = img.src;
  return c;
}

const CRITICAL_SPRITE_KEYS = ['riku-idle', 'phonics-coin'];
const RUNNER_COMMON_SPRITES = [
  'riku-walk-1', 'riku-walk-2', 'riku-walk-3', 'riku-walk-4', 'riku-run',
  'riku-jump', 'riku-jump-1', 'riku-hurt', 'riku-strike', 'riku-victory',
  'riku-idle-left', 'riku-walk-1-left', 'riku-walk-2-left', 'riku-walk-3-left',
  'riku-walk-4-left', 'riku-run-left', 'riku-jump-1-left', 'riku-fall-left',
  'riku-land-left', 'riku-hurt-left', 'riku-windup-left', 'riku-strike-left',
  'riku-recover-left', 'riku-fall', 'riku-land', 'riku-windup',
  'riku-recover', 'riku-title',
  'spring-pad', 'goal-banner', 'dino-minion', 'flying-enemy',
  'shell-dino', 'shell-dino-shell', 'spiny-dino', 'bomb-minion', 'tile-dojo', 'tile-rice',
  'platform-bamboo', 'platform-stone', 'platform-cracked', 'raft', 'water-strip', 'lava-strip',
  'torii-gate', 'gate-sign', 'giri', 'bamboo-wall', 'bamboo-fallen', 'riceball-step',
  'dojo-wall', 'question-block', 'question-block-used',
];

// Sprite sheets for animated canvas entities. These are optional and gracefully
// fall back to existing per-frame sprites if files are missing.
const SLASH_SPRITE_SHEETS = {
  // Optional sheet assets were removed from the repo; keep this empty so we
  // don't issue 404s for non-existent files on startup.
};
// ─────────────────────────────────────────────────────────────
// PERFORMANCE
// ─────────────────────────────────────────────────────────────
// shadowBlur is the single most expensive canvas state on mobile GPUs.
// Patch the prototype once so the active quality tier caps glow radius for the
// whole app — shadowBlur is one of the most expensive things Canvas2D can do,
// and this avoids editing the ~120 call sites that set it.
(function () {
  if (window.__shadowPatched) return;
  window.__shadowPatched = true;
  try {
    const proto = CanvasRenderingContext2D.prototype;
    const desc  = Object.getOwnPropertyDescriptor(proto, 'shadowBlur');
    if (!desc || !desc.set) return;
    Object.defineProperty(proto, 'shadowBlur', {
      configurable: true,
      get: desc.get,
      set(v) {
        const cap = window.Quality ? window.Quality.flags.shadowBlurMax
                                   : (window.LOW_FX ? 0 : 16);
        desc.set.call(this, Math.min(v, cap));
      },
    });
  } catch (_) { /* leave shadows untouched if the platform disallows this */ }
})();

// ─────────────────────────────────────────────────────────────
// SLASH GAME
// ─────────────────────────────────────────────────────────────
class SlashGame {
  constructor(canvasId, overlayId) {
    this.canvas = document.getElementById(canvasId);
    this.ctx = this.canvas.getContext('2d');
    this.overlay = document.getElementById(overlayId);
    this._campaignCard = document.getElementById('campaignCard');
    this._cancelCampaign = e => {
      e.preventDefault();
      if (this._storyEl) this._closeStory();
      else this._leaveCampaignCard();
    };
    this._campaignCard.addEventListener('cancel', this._cancelCampaign);
    // DPR above 2 quadruples fill cost for no visible gain on phones, and
    // lower tiers render below native and let the browser upscale.
    this._dpr = Math.min(window.devicePixelRatio || 1,
                         window.Quality ? window.Quality.flags.maxDpr : 2);
    // Re-resolution when the tier changes, so a device that speeds up or slows
    // down mid-session gets the sharpness or the headroom straight away.
    if (window.Quality) {
      window.Quality.onChange(() => {
        this._dpr = Math.min(window.devicePixelRatio || 1, window.Quality.flags.maxDpr);
        if (this._resizeCanvas) this._resizeCanvas();
      });
    }
    this._setupCanvas();
    // Global modules
    // One AudioManager for the whole app (shared with Dino Dash):
    // a single AudioContext, mute state and volume settings everywhere.
    if (!window._sharedAudio) window._sharedAudio = new AudioManager();
    this.audio = window._sharedAudio;
    // Share one tracker with the home-screen engagement UI / dashboard
    if (!window._progressTracker) window._progressTracker = new ProgressTracker();
    this.progress = window._progressTracker;
    this.sprites = {};
    this.spriteSheets = {};
    this._spritesReady = false;
    this._sheetsReady = false;
    this._audioReady = false;
    // PHASE 6: preloader progress tracking
    this._loadProgress = { loaded: 0, total: 0 };
    this._loadMsgs = [
      "Sharpening Riku's sword…",
      'Waking up the dinos…',
      'Gathering rice grains…',
      'Polishing the DinoGates…',
      'Teaching Riku new phonics tricks…',
      'Preparing word battles…',
    ];
    this._loadMsgIdx = 0;
    this._loadMsgAge  = 0;
    this._targetFrameMs = 1000 / 60;
    this._fpsSamples = [];
    this._debugOverlay = false;
    // State
    // Opens straight on the mode picker: index.html's title screen is the
    // game's title screen, and a second canvas one behind it was a redundant
    // tap on the way in.
    this.state = 'mode-select'; // mode-select | menu | stage-select | world-map | runner | transition | battle | stage-win | stage-lose | endless-runner | endless-battle | endless-gameover | shop | daily | achievements | leaderboard
    this.stageId = 1;
    this._age = 0;
    this._transFrames = 0;
    this._transMsg = '';
    this._stateEntryFade = 1.0;  // start with fade-in from title
    this._stagePlaySteps = 0;
    this._runnerDamageTaken = 0;
    this._battleResults = null;
    this._tutorial = null; // first-play interactive runner tutorial
    // World map animation
    this._mapPlayerPos = null; // { x, y } animated player dot on map
    this._mapAnim = 0; // age for map animations
    // Sub-engines (created/destroyed per phase)
    this.runner = null;
    this.battle = null;
    // Input for menus
    // One cache slot per screen: UI.scene keys its cache but hangs it on the
    // holder, so screens sharing a holder would evict each other every frame.
    this._sceneHolders = { modeSelect: {}, stageSelect: {}, shop: {},
                           achievements: {}, leaderboard: {}, win: {},
                           reviewDone: {}, endlessOver: {}, daily: {} };
    this._menuSel = 0;   // selected stage within the open world (stage-select)
    this._worldSel = 0;  // selected world (world-map)
    this._bindMenuInput();
    // Load sprites then kick off background audio preload.
    // Audio readiness is NOT a gate — the game uses tone-synthesis + TTS fallbacks
    // immediately, so buffers streaming in the background is sufficient. This removes
    // a multi-second loading-screen stall on slower mobile connections.
    this._audioReady = true;
    // Canvas text does not necessarily initiate loading a CSS font face.
    // Start Andika before the first coin or guardian is drawn, without
    // making the title screen wait for a font.
    document.fonts?.load('700 16px Andika').catch(() => {});
    this._loadSprites();

    // RAF loop
    this._loop = this._loop.bind(this);
    this._rafId = requestAnimationFrame(this._loop);
  }
  // ── Canvas ───────────────────────────────────────────────────
  _setupCanvas() {
    const wrap = this.canvas.parentElement;
    const resize = () => {
      const dpr = this._dpr;
      const W = wrap.clientWidth, H = wrap.clientHeight;
      if (!W || !H || (W === this.W && H === this.H && dpr === this._canvasDpr)) return;
      this._canvasDpr = dpr;
      this._swallowClick = false;
      this._menuUp?.();
      if (this.runner) {
        this.runner.keys.left = this.runner.keys.right = false;
        this.runner.player.releaseJump();
        this.runner._resetSwipe();
      }
      this.endlessRunner?.player.releaseJump?.();
      wrap.querySelectorAll('.dpad-btn.held').forEach(button => button.classList.remove('held'));
      this.canvas.width = W * dpr;
      this.canvas.height = H * dpr;
      this.canvas.style.width = W + 'px';
      this.canvas.style.height = H + 'px';
      this.ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
      this.W = W;
      this.H = H;
      // Propagate new dimensions to all active sub-engines so draw calls
      // use the correct logical size after orientation change or resize.
      for (const fight of [this.battle, this.review]) {
        if (!fight) continue;
        fight.W = W; fight.H = H;
        fight.cancelPointer?.();
      }
      if (this.runner) {
        // The level is laid out for one height; a new height needs a new
        // layout, with the run carried across (see RunnerEngine.adoptRun).
        if (Math.abs(H - this.runner._builtH) >= 2 && this.state === 'runner') this._rebuildRunner();
        else this.runner.W = W;
      }
      if (this.endlessRunner) this.endlessRunner.relayout(W, H);
      if (this.endlessBattle) { this.endlessBattle.W = W; this.endlessBattle.H = H; }
    };
    resize();
    this._resizeCanvas = resize;
    this._stopViewportWatch = Input.watchViewport(wrap, resize);
  }
  // ── Sprite loading ───────────────────────────────────────────
  _loadSprites() {
    this._spriteJobs = new Map();
    this._spriteTints = bossTintJobs();
    const sheets = Object.entries(SLASH_SPRITE_SHEETS);
    this._loadProgress = { total: CRITICAL_SPRITE_KEYS.length + sheets.length, loaded: 0 };
    const tick = () => { this._loadProgress.loaded++; };
    this._spritesReady = false;
    Promise.all(CRITICAL_SPRITE_KEYS.map(key => this._requestSprite(key, 'high').then(tick)))
      .then(() => { this._spritesReady = true; });
    this._sheetsReady = sheets.length === 0;
    for (const [id, meta] of sheets) {
      const img = new Image();
      const settle = image => {
        this.spriteSheets[id] = { ...meta, image, placeholder: image !== img };
        tick();
        this._sheetsReady = Object.keys(this.spriteSheets).length === sheets.length;
      };
      img.onload = () => settle(img);
      img.onerror = () => settle(this._buildSheetPlaceholder(meta.frameW, meta.frameH, id));
      img.src = meta.url;
    }
  }

  _requestSprite(key, priority = 'low') {
    const url = SLASH_SPRITES[key];
    if (!url) return Promise.resolve();
    const existing = this._spriteJobs.get(key);
    if (existing) {
      if (priority === 'high' && this.sprites[key]) this.sprites[key].fetchPriority = 'high';
      return existing;
    }
    const img = new Image();
    this.sprites[key] = img; // share this reference before image load
    img.fetchPriority = priority;
    img.decoding = 'async';
    // The blade extends beyond Riku; anchor the body, not the whole frame.
    if (/^riku-(strike|recover)(-left)?$/.test(key)) {
      img.gameAnchorX = key.endsWith('-left') ? 0.67 : 0.33;
    }
    const job = new Promise(resolve => {
      let attempts = 0;
      const attempt = () => {
        attempts++;
        img.src = attempts === 1 ? url : `${url}?retry=${attempts}`;
      };
      img.onload = () => {
        const tints = this._spriteTints.get(key);
        if (tints) for (const tint of tints) this.sprites[`${key}~${tint}`] = tintedSprite(img, BOSS_TINTS[tint]);
        resolve(img);
      };
      img.onerror = () => {
        if (attempts < 2) attempt();
        else resolve(null); // presentation is optional; renderer retains its old fallback
      };
      attempt();
    });
    this._spriteJobs.set(key, job);
    return job;
  }

  _requestArt(keys, priority) {
    for (const key of keys) this._requestSprite(key, priority);
  }

  _prepareStageArt(stage) {
    if (!stage) return;
    const k = stage.world;
    this._requestArt([stage.bg, `ground-w${k}`, `mini-w${k}`], 'high');
    this._requestArt(RUNNER_COMMON_SPRITES);
    this._requestArt([stage.arenaBg, 'riku-studio-storm', ...PHONICS_DATA.stageList.filter(s => s.world === k)
      .map(s => s.bossFile.split('~')[0])]);
    // Pose keys follow the on-disk species name, not the stage alias.
    const bossKey = stage.bossFile.split('~')[0];
    const species = SLASH_SPRITES[bossKey]?.match(/\/([^/.]+)\.webp$/)?.[1];
    if (species) this._requestArt([`${species}-attack`, `${species}-hurt`]);
    const worn = this.progress.getEquipped?.() || {};
    this._requestArt([worn.sword && 'item-' + worn.sword, worn.hat && 'item-' + worn.hat, worn.comp && 'item-' + worn.comp].filter(Boolean));
  }

  _prepareMenuArt(mode) {
    const menu = {
      'mode-select': ['bonus-training', 'riku-title', 'trex-attack', 'giri', 'item-comp-baby-rex',
        'item-sword-fire', 'item-hat-crown', 'medal-unlocked', 'secret-scroll', 'sound-sprout'],
      'world-map': PHONICS_DATA.WORLDS.flatMap(w => [PHONICS_DATA.getStage(w.startId).bg, 'mini-w' + w.id]),
      'review-done': ['arena-1'],
      'endless-gameover': ['arena-1'],
      'daily': ['arena-2'],
      'stage-select': ['secret-scroll'],
      'achievements': ['victory-golden-harvest', 'medal-locked', 'medal-unlocked'],
      'leaderboard': ['arena-5'],
      'shop': ['bonus-training', ...Object.keys(SLASH_SPRITES).filter(k => k.startsWith('item-'))],
      'stage-win': ['victory-golden-harvest', 'riku-victory'],
    };
    this._requestArt(menu[mode] || []);
  }

  // Procedural fallback sheet to keep game playable when sprite sheets are absent.
  _buildSheetPlaceholder(frameW, frameH, label) {
    const c = document.createElement('canvas');
    c.width = frameW * 4;
    c.height = frameH * 3;
    const g = c.getContext('2d');
    g.fillStyle = '#1b1f29';
    g.fillRect(0, 0, c.width, c.height);
    for (let y = 0; y < c.height; y += frameH) {
      for (let x = 0; x < c.width; x += frameW) {
        g.strokeStyle = 'rgba(255,255,255,0.24)';
        g.strokeRect(x + 2, y + 2, frameW - 4, frameH - 4);
      }
    }
    g.fillStyle = '#ffd54f';
    g.font = `bold ${Math.max(14, Math.floor(frameH * 0.11))}px system-ui`;
    g.textAlign = 'center';
    g.fillText(`${label} missing`, c.width / 2, c.height / 2);
    return c;
  }
  // ── Loading screen — PHASE 6: rice-grain progress bar ────────
  _drawLoading() {
    const ctx = this.ctx;
    const W = this.W, H = this.H;
    const t = this._age;

    ctx.clearRect(0, 0, W, H);

    // ── Background: deep forest gradient ──────────────────────
    const bg = ctx.createLinearGradient(0, 0, 0, H);
    bg.addColorStop(0, '#040c18');
    bg.addColorStop(0.55, '#0a1e3a');
    bg.addColorStop(1, '#0a2010');
    ctx.fillStyle = bg;
    ctx.fillRect(0, 0, W, H);

    // ── Floating rice grain particles (atmospheric) ────────────
    const grainSeeds = [0.08,0.22,0.38,0.54,0.68,0.82,0.14,0.46,0.76,0.92];
    grainSeeds.forEach((s, i) => {
      const speed = 0.35 + s * 0.25;
      const gx    = W * s;
      const gy    = ((H + 80) - ((t * speed * 0.7 + i * (H / grainSeeds.length) * 1.1) % (H + 100)));
      ctx.save();
      ctx.globalAlpha = 0.12 + s * 0.18;
      ctx.fillStyle   = '#FFD700';
      ctx.translate(gx, gy);
      ctx.rotate(-0.35 + s * 0.5);
      ctx.beginPath();
      ctx.ellipse(0, 0, 3, 7, 0, 0, Math.PI * 2);
      ctx.fill();
      ctx.restore();
    });

    // ── Riku character (sprite or procedural fallback) ─────────
    const rikuSize = Math.min(W * 0.22, 108);
    const rikuX   = W / 2;
    const rikuY   = H * 0.30;
    const bob     = Math.sin(t * 0.09) * 9;
    const rikuSpr = this.sprites['riku-idle'] || this.sprites['riku-walk-1'] || this.sprites['riku-run'];
    if (rikuSpr && rikuSpr.complete && rikuSpr.naturalWidth > 0) {
      ctx.save();
      ctx.translate(rikuX, rikuY + bob);
      ctx.drawImage(rikuSpr, -rikuSize / 2, -rikuSize / 2, rikuSize, rikuSize);
      ctx.restore();
    } else {
      // Procedural fallback: simple chibi silhouette
      ctx.save();
      ctx.translate(rikuX, rikuY + bob);
      ctx.fillStyle = '#FFD700';
      ctx.beginPath(); ctx.arc(0, -rikuSize * 0.27, rikuSize * 0.17, 0, Math.PI * 2); ctx.fill();
      ctx.fillStyle = '#FF6F00';
      ctx.fillRect(-rikuSize * 0.11, -rikuSize * 0.1, rikuSize * 0.22, rikuSize * 0.34);
      ctx.restore();
    }

    // ── Title ─────────────────────────────────────────────────
    const titleSz = Math.min(W * 0.075, 34);
    ctx.font        = `900 ${titleSz}px "Nunito", sans-serif`;
    ctx.textAlign   = 'center';
    ctx.textBaseline = 'middle';
    ctx.shadowColor = 'rgba(255,180,0,0.6)';
    ctx.shadowBlur  = 18;
    ctx.fillStyle   = '#FFD700';
    ctx.fillText('🍚 Loading…', W / 2, H * 0.51);
    ctx.shadowBlur  = 0;

    // ── Progress bar ──────────────────────────────────────────
    const pct  = this._loadProgress.total > 0
      ? Math.min(1, this._loadProgress.loaded / this._loadProgress.total)
      : (t % 120) / 120; // animated pulse fallback
    const barW = Math.min(W * 0.74, 380);
    const barH = 26;
    const barX = W / 2 - barW / 2;
    const barY = H * 0.60;

    // Track (outer shell)
    ctx.fillStyle = 'rgba(0,0,0,0.55)';
    ctx.beginPath(); ctx.roundRect(barX - 3, barY - 3, barW + 6, barH + 6, 17); ctx.fill();
    ctx.fillStyle = 'rgba(255,255,255,0.06)';
    ctx.beginPath(); ctx.roundRect(barX, barY, barW, barH, 14); ctx.fill();

    // Fill
    if (pct > 0.01) {
      const fillW = Math.max(barH, barW * pct);
      const barGrad = ctx.createLinearGradient(barX, barY, barX + fillW, barY);
      barGrad.addColorStop(0,   '#E65100');
      barGrad.addColorStop(0.45,'#FFD700');
      barGrad.addColorStop(1,   '#FFEE58');
      ctx.fillStyle = barGrad;
      ctx.beginPath(); ctx.roundRect(barX, barY, fillW, barH, 14); ctx.fill();

      // Shine overlay on fill
      const shine = ctx.createLinearGradient(barX, barY, barX, barY + barH);
      shine.addColorStop(0,   'rgba(255,255,255,0.28)');
      shine.addColorStop(0.5, 'rgba(255,255,255,0)');
      ctx.fillStyle = shine;
      ctx.beginPath(); ctx.roundRect(barX, barY, fillW, barH / 2, [14,14,0,0]); ctx.fill();

      // Rice grain texture inside fill
      const grainCount = Math.floor(fillW / 16);
      for (let i = 0; i < grainCount; i++) {
        const gx = barX + 9 + i * 16;
        const gy = barY + barH / 2;
        ctx.save();
        ctx.globalAlpha = 0.25;
        ctx.fillStyle   = '#fff';
        ctx.translate(gx, gy); ctx.rotate(-0.35);
        ctx.beginPath(); ctx.ellipse(0, 0, 3, 6, 0, 0, Math.PI * 2); ctx.fill();
        ctx.restore();
      }
    }

    // Leading edge glow
    if (pct > 0.02 && pct < 0.99) {
      const ex = barX + barW * pct;
      const eglow = ctx.createRadialGradient(ex, barY + barH / 2, 0, ex, barY + barH / 2, 18);
      eglow.addColorStop(0,   'rgba(255,235,80,0.7)');
      eglow.addColorStop(1,   'rgba(255,200,0,0)');
      ctx.fillStyle = eglow;
      ctx.beginPath(); ctx.arc(ex, barY + barH / 2, 18, 0, Math.PI * 2); ctx.fill();
    }

    // ── Percentage label ──────────────────────────────────────
    const pctTxt = Math.round(pct * 100) + '%';
    ctx.font     = `bold ${Math.min(W * 0.042, 18)}px "Nunito", sans-serif`;
    ctx.fillStyle = 'rgba(255,255,255,0.85)';
    ctx.textAlign = 'center'; ctx.textBaseline = 'top';
    ctx.fillText(pctTxt, W / 2, barY + barH + 10);

    // ── Rotating fun messages ─────────────────────────────────
    this._loadMsgAge = (this._loadMsgAge || 0) + 1;
    if (this._loadMsgAge > 100) {
      this._loadMsgAge = 0;
      this._loadMsgIdx = (this._loadMsgIdx + 1) % this._loadMsgs.length;
    }
    const msgFade = this._loadMsgAge < 12
      ? this._loadMsgAge / 12
      : this._loadMsgAge > 88 ? (100 - this._loadMsgAge) / 12 : 1;
    ctx.save();
    ctx.globalAlpha = msgFade * 0.75;
    ctx.font = `italic ${Math.min(W * 0.036, 16)}px "Nunito", sans-serif`;
    ctx.fillStyle   = '#FFECB3';
    ctx.textAlign   = 'center';
    ctx.textBaseline = 'top';
    ctx.fillText(this._loadMsgs[this._loadMsgIdx], W / 2, barY + barH + 34);
    ctx.restore();
  }
  // ── Menu input (keyboard) ─────────────────────────────────────
  _bindMenuInput() {
    this._menuKd = (e) => {
      if (this._campaignCard.open) return;
      // PHASE 6: forward arrow / enter / escape keys to onboarding tutorial
      if (this.state === 'onboarding' && this._onboardingTutorial) {
        if (this._onboardingTutorial.handleKey(e.key)) { e.preventDefault(); return; }
      }
      // Step 6 debug overlay toggle (` or ~)
      if (e.key === '`' || e.key === '~') { this._debugOverlay = !this._debugOverlay; return; }
      if (this.state === 'world-map') {
        const wc = PHONICS_DATA.worldCount;
        if (e.key === 'ArrowRight' || e.key === 'ArrowDown') this._worldSel = Math.min(wc - 1, this._worldSel + 1);
        if (e.key === 'ArrowLeft'  || e.key === 'ArrowUp')   this._worldSel = Math.max(0, this._worldSel - 1);
        if (e.key === 'Enter' || e.key === ' ') this._openWorld(this._worldSel);
      } else if (this.state === 'stage-select') {
        const ids = PHONICS_DATA.stagesInWorld(this._worldSel + 1);
        if (e.key === 'ArrowRight' || e.key === 'ArrowDown') this._menuSel = Math.min(ids.length - 1, this._menuSel + 1);
        if (e.key === 'ArrowLeft'  || e.key === 'ArrowUp')   this._menuSel = Math.max(0, this._menuSel - 1);
        if (e.key === 'Enter' || e.key === ' ') {
          const gid = ids[this._menuSel];
          if (gid && this.progress.isUnlocked(gid)) this._launchStage(gid);
        }
        if (e.key === 'Escape' || e.key === 'm' || e.key === 'M') this.state = 'world-map';
      }
      if (this.state === 'menu' && (e.key === 'Enter' || e.key === ' ')) {
        this.state = 'world-map';
      }
    };
    document.addEventListener('keydown', this._menuKd);
    // Canvas click → menu interaction
    this._canvasClick = (e) => {
      if (this._campaignCard.open) return;
      // A touch fires touchstart and then, ~300ms later, a synthetic click
      // at the same point. Both used to be handled, so every tap on a menu
      // acted twice: once on the screen you tapped, once on whatever
      // replaced it.
      if (this._lastTouchAt && performance.now() - this._lastTouchAt < 700) return;
      if (this._swallowClick) { this._swallowClick = false; return; }
      const p = Input.canvasPoint(this.canvas, this.W, this.H, e);
      if (p) this._handleCanvasClick(p.x, p.y);
    };
    this._canvasTap = (e) => {
      if (this._campaignCard.open) return;
      if (!e.changedTouches?.length) return;
      this._lastTouchAt = performance.now();
      // Scrolling menus defer activation until a stationary finger lifts.
      // A touch beginning over a Buy button may turn into a scroll.
      if (SCROLLABLE[this.state]) { this._menuTouchStart(e); return; }
      const p = Input.canvasPoint(this.canvas, this.W, this.H, e.changedTouches[0]);
      // A gesture that begins on Resume belongs to the pause panel,
      // even if the finger moves after the runner has resumed.
      if ((this.state === 'runner' && this.runner?._paused)
        || (this.state === 'endless-runner' && this.endlessRunner?._paused)) e.stopImmediatePropagation();
      if (p) this._handleCanvasClick(p.x, p.y);
    };
    this.canvas.addEventListener('click', this._canvasClick);
    this.canvas.addEventListener('touchstart', this._canvasTap, { passive: true });

    this._bindMenuScroll();

    // ── Page Visibility auto-pause ──────────────────────────
    this._visibilityHandler = () => {
      if (document.hidden) {
        this._menuUp?.();
        this._autoPauseOnHidden();
      }
    };
    document.addEventListener('visibilitychange', this._visibilityHandler);
  }
  /**
   * Drag- and wheel-scrolling for the long canvas screens.
   *
   * Achievements, the shop and the dashboard all read a scroll offset when
   * drawing, and nothing ever wrote to one — so with eighteen achievements
   * in a list that shows nine, half of them were simply unreachable. Same
   * for the lower shop tabs and everything past the fifth stage card.
   *
   * The offset lives on the game (one per screen) and the drawing code
   * publishes how far it may travel as `_scrollMax` each frame, which keeps
   * the clamp honest when the list length or the window size changes.
   */
  _bindMenuScroll() {
    const prop = () => SCROLLABLE[this.state] || null;

    this._menuWheel = (e) => {
      const k = prop();
      if (!k) return;
      e.preventDefault();
      this._scrollBy(k, e.deltaY);
    };
    this.canvas.addEventListener('wheel', this._menuWheel, { passive: false });

    let dragging = false, lastY = 0, moved = 0, touch = null;
    const start = (y) => {
      this._swallowClick = false;
      if (!prop()) return;
      dragging = true; lastY = y; moved = 0;
    };
    const move = (y) => {
      const k = prop();
      if (!dragging || !k) return;
      const dy = lastY - y;
      lastY = y;
      moved += Math.abs(dy);
      this._scrollBy(k, dy);
      if (moved > 6) this._swallowClick = true;
    };
    const end = () => { dragging = false; touch = null; };
    this._menuDown = (e) => start(e.clientY);
    this._menuMove = (e) => move(e.clientY);
    this._menuUp = end;

    // _canvasTap calls this only when the touch began on a scrollable
    // screen, so a finger entering the shop from the mode picker cannot
    // also buy the item under that same finger.
    this._menuTouchStart = (e) => {
      if (touch) { touch.moved = true; return; }
      const t = e.changedTouches?.[0];
      if (!t || !prop()) return;
      this._swallowClick = false;
      touch = { id: t.identifier, state: this.state, x: t.clientX,
        y: t.clientY, lastY: t.clientY, moved: false };
    };
    this._menuTouchMove = (e) => {
      if (!touch || touch.state !== this.state || !prop()) return;
      const t = Array.from(e.changedTouches || []).find(t => t.identifier === touch.id);
      if (!t) return;
      e.preventDefault();
      if (!touch.moved && Math.hypot(t.clientX - touch.x, t.clientY - touch.y) <= 6) return;
      touch.moved = true;
      this._scrollBy(prop(), touch.lastY - t.clientY);
      touch.lastY = t.clientY;
    };
    this._menuTouchEnd = (e) => {
      // A resize or hidden-page event can cancel the gesture before release.
      // Still suppress the browser's synthetic click on that release.
      if (prop()) this._lastTouchAt = performance.now();
      if (!touch) return;
      const t = Array.from(e.changedTouches || []).find(t => t.identifier === touch.id);
      if (!t) return;
      const gesture = touch;
      touch = null;
      this._lastTouchAt = performance.now();
      if (e.type === 'touchcancel' || gesture.moved || gesture.state !== this.state
        || this._campaignCard.open
        || Math.hypot(t.clientX - gesture.x, t.clientY - gesture.y) > 6) return;
      const p = Input.canvasPoint(this.canvas, this.W, this.H, t);
      if (p) this._handleCanvasClick(p.x, p.y);
    };
    this.canvas.addEventListener('mousedown', this._menuDown);
    window.addEventListener('mousemove', this._menuMove);
    window.addEventListener('mouseup', this._menuUp);
    this.canvas.addEventListener('touchmove', this._menuTouchMove, { passive: false });
    this.canvas.addEventListener('touchend', this._menuTouchEnd, { passive: true });
    this.canvas.addEventListener('touchcancel', this._menuTouchEnd);
  }

  _scrollBy(key, dy) {
    const max = this._scrollMax || 0;
    this[key] = Math.max(0, Math.min(max, (this[key] || 0) + dy));
  }

  /**
   * Draw a list inside a window, clipped, with a hint at each end when
   * there is more to see. Returns the visible band so the caller can lay
   * rows out against it.
   */
  _scrollWindow(ctx, key, top, bottom, contentH, draw) {
    const viewH = Math.max(0, bottom - top);
    this._scrollMax = Math.max(0, contentH - viewH);
    this[key] = Math.max(0, Math.min(this._scrollMax, this[key] || 0));
    const scroll = this[key];

    ctx.save();
    ctx.beginPath(); ctx.rect(0, top, this.W, viewH); ctx.clip();
    draw(scroll, top, viewH);
    ctx.restore();

    // Fades, so a cut-off row reads as "there is more" rather than as a
    // rendering glitch.
    const fade = (y0, y1, from) => {
      const g = ctx.createLinearGradient(0, y0, 0, y1);
      g.addColorStop(0, from); g.addColorStop(1, 'rgba(10,6,12,0)');
      ctx.fillStyle = g;
      ctx.fillRect(0, Math.min(y0, y1), this.W, Math.abs(y1 - y0));
    };
    if (scroll > 2) fade(top, top + 22, 'rgba(10,6,12,0.85)');
    if (scroll < this._scrollMax - 2) fade(bottom, bottom - 26, 'rgba(10,6,12,0.9)');
    return { scroll, viewH };
  }

  _handleCanvasClick(mx, my) {
    // Soft UI tap sound on menu-style screens (gameplay has its own SFX)
    const MENU_STATES = new Set(['mode-select','menu','stage-select','world-map',
                                 'shop','daily','achievements','leaderboard',
                                 'review-done']);
    if (MENU_STATES.has(this.state)) this.audio?.sfxClick?.();
    // PHASE 6: onboarding tutorial click routing
    if (this.state === 'onboarding' && this._onboardingTutorial) {
      this._onboardingTutorial.handleClick(mx, my);
      return;
    }
    // ── Paused overlay touch targets ───────────────────────────
    // Check runner pause overlay buttons before any state dispatch.
    if (this.state === 'runner' && this.runner?._paused) {
      const rr = this.runner._pauseResumeBtnRect;
      const rq = this.runner._pauseQuitBtnRect;
      if (rr && mx >= rr.x && mx <= rr.x+rr.w && my >= rr.y && my <= rr.y+rr.h) {
        this.runner._togglePause(); return;
      }
      if (rq && mx >= rq.x && mx <= rq.x+rq.w && my >= rq.y && my <= rq.y+rq.h) {
        this.runner.destroy(); this.runner = null;
        this._hidePauseBtn(); this._hideDpad();
        this.audio.stopMusic(); this.state = 'world-map'; return;
      }
      return; // swallow all other taps while paused
    }
    if (this.state === 'endless-runner' && this.endlessRunner?._paused) {
      const rr = this.endlessRunner._pauseResumeBtnRect;
      const rq = this.endlessRunner._pauseQuitBtnRect;
      if (rr && mx >= rr.x && mx <= rr.x+rr.w && my >= rr.y && my <= rr.y+rr.h) {
        this.endlessRunner._togglePause(); return;
      }
      if (rq && mx >= rq.x && mx <= rq.x+rq.w && my >= rq.y && my <= rq.y+rq.h) {
        this.endlessRunner._paused = false; this._stopEndlessRunner();
        this._hidePauseBtn(); this.audio.stopMusic(); this.state = 'mode-select'; return;
      }
      return;
    }
    if (this.state === 'review' && this.review?._paused) {
      const rr = this.review._pauseResumeBtnRect;
      const rq = this.review._pauseQuitBtnRect;
      if (rr && mx >= rr.x && mx <= rr.x+rr.w && my >= rr.y && my <= rr.y+rr.h) {
        this.review._togglePause(); return;
      }
      if (rq && mx >= rq.x && mx <= rq.x+rq.w && my >= rq.y && my <= rq.y+rq.h) {
        this._quitReview(); return;
      }
      return;
    }
    if (this.state === 'battle' && this.battle?._paused) {
      const rr = this.battle._pauseResumeBtnRect;
      const rq = this.battle._pauseQuitBtnRect;
      if (rr && mx >= rr.x && mx <= rr.x+rr.w && my >= rr.y && my <= rr.y+rr.h) {
        this.battle._togglePause(); return;
      }
      if (rq && mx >= rq.x && mx <= rq.x+rq.w && my >= rq.y && my <= rq.y+rq.h) {
        this.battle.destroy(); this.battle = null;
        this._hidePauseBtn(); this.overlay.classList.add('hidden'); this.overlay.innerHTML = '';
        this.audio.stopMusic(); this.state = 'world-map'; return;
      }
      return;
    }
    // Mode select: handled by _clickModeSelect
    if (this.state === 'mode-select') {
      this._clickModeSelect(mx, my); return;
    }
    // Endless game over
    if (this.state === 'endless-gameover') {
      this._clickEndlessGameover(mx, my); return;
    }
    // Shop
    if (this.state === 'shop') {
      this._clickShop(mx, my); return;
    }
    // Daily
    if (this.state === 'daily') {
      this._clickDaily(mx, my); return;
    }
    // Achievements
    if (this.state === 'achievements') {
      this._clickAchievements(mx, my); return;
    }
    // Leaderboard
    if (this.state === 'leaderboard') {
      this.state = 'mode-select'; return;
    }
    if (this.state === 'review-done') { this._clickReviewDone(mx, my); return; }
    if (this.state === 'menu') {
      this.state = 'world-map';
      return;
    }
    if (this.state === 'stage-select') {
      // Back to world map
      const bb = this._stageBackRect;
      if (bb && mx >= bb.x && mx <= bb.x + bb.w && my >= bb.y && my <= bb.y + bb.h) {
        this.state = 'world-map';
        return;
      }
      // Relaxed mode toggle (top-right button)
      const rt = this._relaxedToggleRect;
      if (rt && mx >= rt.x && mx <= rt.x + rt.w && my >= rt.y && my <= rt.y + rt.h) {
        Settings.setRelaxed(!Settings.relaxed());
        return;
      }
      const gt = this._giriToggleRect;
      if (gt && mx >= gt.x && mx <= gt.x + gt.w && my >= gt.y && my <= gt.y + gt.h) {
        Settings.setGiri(!Settings.giri());
        return;
      }
      const ids = PHONICS_DATA.stagesInWorld(this._worldSel + 1);
      const cards = this._stageCardRects || [];
      cards.forEach((r, i) => {
        if (mx >= r.x && mx <= r.x + r.w && my >= r.y && my <= r.y + r.h) {
          const gid = ids[i];
          if (gid && this.progress.isUnlocked(gid)) {
            this._menuSel = i;
            this._launchStage(gid);
          }
        }
      });
      return;
    }
    if (this.state === 'world-map') {
      // ENTER WORLD button in info panel
      const pb = this._mapPlayBtnRect;
      if (pb && mx >= pb.x && mx <= pb.x + pb.w && my >= pb.y && my <= pb.y + pb.h) {
        this._openWorld(this._worldSel);
        return;
      }
      // World nodes on map
      const nodes = this._mapNodeRects || [];
      nodes.forEach((n, i) => {
        if (mx >= n.x && mx <= n.x + n.w && my >= n.y && my <= n.y + n.h) {
          this._worldSel = i;
          const world = PHONICS_DATA.WORLDS[i];
          if (world && this.progress.isUnlocked(world.startId)) {
            this._openWorld(i);
          } else {
            // Locked-node feedback: wobble + "locked" toot
            this._lockedShake = { i, frames: 22 };
            this.audio?.sfxWrongBlend?.();
          }
        }
      });
      return;
    }
  }
  // Index of the furthest world the player has unlocked (for default selection).
  _furthestUnlockedWorldIdx() {
    let idx = 0;
    PHONICS_DATA.WORLDS.forEach((w, i) => {
      if (this.progress.isUnlocked(w.startId)) idx = i;
    });
    return idx;
  }

  // ── Open a world → its stage-select screen ───────────────────
  _openWorld(worldIdx) {
    const world = PHONICS_DATA.WORLDS[worldIdx];
    if (!world) return;
    if (!this.progress.isUnlocked(world.startId)) return;   // world still locked
    this._worldSel = worldIdx;
    // Default-select the first not-yet-cleared (but unlocked) stage in the world.
    const ids = world.stageIds;
    let sel = 0;
    for (let i = 0; i < ids.length; i++) {
      if (this.progress.isUnlocked(ids[i]) && !this.progress.getStage(ids[i])?.completedAt) { sel = i; break; }
      if (this.progress.isUnlocked(ids[i])) sel = i;
    }
    this._menuSel = sel;
    const first = PHONICS_DATA.getStage(world.startId);
    if (first) this._requestArt([first.bg, first.bossFile.split('~')[0]]);
    this._stateEntryFade = 1.0;
    this.state = 'stage-select';
    this.audio?.sfxSlash?.();
  }

  // ── Stage launch ─────────────────────────────────────────────
  /**
   * @param {object} [opts]
   * @param {boolean} [opts.preview] Play a stage the player has not unlocked.
   *   Used only by shared links, so a link lands on the stage it names instead
   *   of dumping the recipient at the beginning. A preview awards nothing and
   *   unlocks nothing — see _onStageWin — so progression is untouched.
   */
  _launchStage(id, opts = {}) {
    this._previewStage = !!opts.preview;
    if (!this._previewStage && !this.progress.isUnlocked(id)) return;
    this.stageId = id;
    this._stateEntryFade = 1.0;
    this.overlay.classList.add('hidden');
    this.audio.preloadStage(id);
    const stage = PHONICS_DATA.getStage(id);
    this._worldSel = stage.world - 1;
    this._prepareStageArt(stage);
    this._bossCheckpoint = null;
    this._stageRetried = false;
    this._lastRunnerScore = 0;
    this._runnerDamageTaken = 0;
    this._battleResults = null;
    this._tutorial = null;
    if (id === 1 && opts.directPlay && !this._previewStage) {
      this._beginCampaignRun();
      return;
    }
    this.state = 'stage-brief';
    this._showCampaignCard('ready');
  }

  _startOrWarmUp() {
    if (this.stageId === 6 && !this._previewStage) {
      let done = this._heardLetterBridge;
      try { done ||= localStorage.getItem('samurice_letter_bridge') === 'done'; } catch (_) {}
      if (!done) { this._showLetterBridge(); return; }
    }
    this._beginCampaignRun();
  }

  _showLetterBridge() {
    const card = this._campaignCard;
    const el = id => card.querySelector('#' + id);
    const set = (id, value) => { el(id).textContent = value; };
    const bank = PHONICS_DATA.letterBridge;
    let i = 0;
    const finish = () => {
      if (!this._previewStage) {
        this._heardLetterBridge = true;
        try { localStorage.setItem('samurice_letter_bridge', 'done'); } catch (_) {}
      }
      this._beginCampaignRun();
    };
    const button = (label, onClick, parent, primary = false) => {
      const b = document.createElement('button');
      b.type = 'button'; b.textContent = label;
      if (primary) b.classList.add('campaign-primary');
      b.addEventListener('click', onClick);
      parent.append(b);
      return b;
    };
    function clear(node) { node.replaceChildren(); }
    const show = () => {
      const { sound, word, choices } = bank[i];
      set('campaignKicker', `Before World 2 · Sound ${i + 1} of ${bank.length}`);
      set('campaignTitle', 'Match sounds to letters');
      set('campaignCopy', 'Hear the sound, then tap the letter that makes it.');
      set('campaignMeta', 'A short warm-up, not a test. Play at your own pace.');
      set('campaignStatus', '');
      const model = el('campaignModel'), options = el('campaignWords'), actions = el('campaignActions');
      clear(model); clear(options); clear(actions);
      model.hidden = false;
      options.hidden = false;
      options.setAttribute('aria-label', 'Choose a letter');
      button('Hear the sound', () => this.audio.playPhoneme(sound), model).focus();
      let answered = false;
      const next = button(i + 1 < bank.length ? 'Next sound' : 'Start run', () => {
        if (++i === bank.length) finish(); else show();
      }, actions, true);
      next.hidden = true;
      for (const letter of choices) button(letter, () => {
        if (answered) return;
        if (letter !== sound) {
          set('campaignStatus', 'Listen once more and try again.');
          this.audio.playPhoneme(sound);
          return;
        }
        answered = true;
        const role = /^[aeiou]$/.test(sound) ? 'spells the vowel in' : 'makes the first sound in';
        set('campaignStatus', `${letter} ${role} ${word}.`);
        this.audio.playWord(word);
        next.hidden = false;
        next.focus();
      }, options);
      button('Skip warm-up', finish, actions);
      button('Back to stage', () => this._showCampaignCard('ready'), actions);
    };
    show();
  }

  _beginCampaignRun({ guided = false } = {}) {
    this.audio?.stopSpeech?.();
    this._campaignCard.close();
    this.canvas.focus({ preventScroll: true });
    this._stagePlaySteps = 0;
    // The full tutorial is still available when a child asks for help.
    if (this.stageId === 1 && guided) {
      this._startOnboarding(() => {
        this._stagePlaySteps = 0;
        this._startRunner();
        this._maybeStartTutorial();
      });
    } else {
      this._startRunner();
    }
  }

  _leaveCampaignCard() {
    this.audio?.stopSpeech?.();
    this._campaignCard.close();
    this._bossCheckpoint = null;
    this.state = 'world-map';
    this._worldSel = this._previewStage
      ? this._furthestUnlockedWorldIdx()
      : PHONICS_DATA.worldOf(this.stageId) - 1;
    this.canvas.focus({ preventScroll: true });
  }

  // Native dialog: scrolls on short screens, traps focus, and leaves touch,
  // keyboard and assistive tech using the same buttons.
  _showCampaignCard(kind) {
    const stage = PHONICS_DATA.getStage(this.stageId);
    const card = this._campaignCard;
    const set = (id, value) => { card.querySelector('#' + id).textContent = value; };
    const art = card.querySelector('#campaignArt');
    const words = card.querySelector('#campaignWords');
    const model = card.querySelector('#campaignModel');
    const actions = card.querySelector('#campaignActions');
    const retry = kind === 'retry';
    const won = kind === 'won';
    const story = won && stage.isBoss && stage.sentences?.length > 0;
    const stageTag = `World ${stage.world} · Stage ${stage.world}-${stage.local}`;
    words.replaceChildren();
    model.replaceChildren();
    model.hidden = true;
    actions.replaceChildren();
    set('campaignStatus', '');
    set('campaignKicker', `${stageTag} · ${this._previewStage ? 'Preview' : stage.journey.label}`);
    set('campaignTitle', won
      ? (stage.id === PHONICS_DATA.stageCount ? 'Journey complete!' : stage.isBoss ? 'World complete!' : 'Stage cleared!')
      : retry ? 'Ready for a rematch?' : stage.name);
    set('campaignCopy', won
      ? `You beat ${stage.bossName}!`
      : retry ? 'Go straight back to the guardian with the sounds you collected. No need to run the trail again.'
        : stage.patternDesc);
    const results = this._battleResults;
    const earned = results?.riceEarned || 0;
    const stars = this._previewStage ? 0 : this.progress.getStars(stage.id);
    const starTip = stars < 3 ? 'For 3 stars, reach the flag with a third of the sounds and get 90% right.'
      : stage.id % 5 === 1 ? 'Replay for the sky trail!' : '';
    if (won && !this._previewStage && starTip) this.audio?.speakCue?.(starTip);
    set('campaignMeta', won
      ? (this._previewStage ? 'Preview complete. No progress or rewards saved.'
        : [stars ? `${stars} of 3 stars` : '', earned ? `+${earned} rice` : '', starTip].filter(Boolean).join(' · '))
      : retry ? 'Your power-up and full hearts are ready.'
        : stage.lessonBlocks ? 'Guardian review: four short parts. Each one tells you what to do.'
          : `Collect sounds to power up against ${stage.bossName}.`);
    const bg = SLASH_SPRITES[won ? 'victory-golden-harvest' : stage.bg];
    const portrait = SLASH_SPRITES[won ? 'riku-victory' : stage.bossFile.split('~')[0]];
    art.style.backgroundImage = bg ? `url("${bg}")` : '';
    art.replaceChildren();
    if (portrait) {
      const img = document.createElement('img');
      img.src = portrait;
      img.alt = '';
      art.append(img);
    }

    const button = (label, action, primary = false, parent = actions) => {
      const b = document.createElement('button');
      b.type = 'button';
      b.textContent = label;
      b.classList.toggle('campaign-primary', primary);
      b.addEventListener('click', action);
      parent.append(b);
      return b;
    };
    const samples = retry ? [] : won
      ? (results?.learnedWords || []).slice(0, 4)
      : stage.words.slice(0, 3).map(w => w.word);
    words.hidden = samples.length === 0;
    if (!words.hidden) {
      words.setAttribute('role', 'group');
      words.setAttribute('aria-label', won ? 'Words you got right first time' : 'Listen to example words');
      const caption = document.createElement('span');
      caption.textContent = won ? 'First try' : 'Tap to hear';
      words.append(caption);
      for (const word of samples) {
        const hear = button(word, () => { this.audio.stopSpeech(); this.audio.playWord(word); }, false, words);
        hear.setAttribute('aria-label', `Hear “${word}”`);
        WordPictures.insert(hear, word, WordPictures.fallbackFor(word));
      }
    }

    if (!won && !retry && stage.focusedLesson) {
      const task = stage.activities[0];
      const demo = stage.words[0];
      const sounds = PHONICS_DATA.soundsOf(demo);
      const pos = task === 'first' ? 0 : task === 'last' ? sounds.length - 1 : 1;
      const labels = PHONICS_DATA.tileLabels(demo);
      const shown = labels.join(' · ');
      const rhyme = stage.words[1]?.word;
      const chunks = task === 'syllable-split' || task === 'compound-split';
      const spelling = demo.vowelPattern?.text.replace('_', '…');
      const line = task === 'blend' ? `${shown} → ${demo.word}`
        : task === 'segment-it' ? `${demo.word} → ${shown}`
          : task === 'rhyme' ? `${demo.word} rhymes with ${rhyme}.`
            : task === 'vowel-pattern' ? `${demo.word} → ${spelling}`
              : task === 'sight-word' ? `Read “${demo.word}” as one word.`
                : chunks ? `${demo.word} → ${demo.phonemes.join(' · ')}`
                  : `${demo.word} → ${labels[pos]}`;
      const caption = document.createElement('span');
      caption.textContent = `${Settings.giri() ? 'Giri’s example' : 'Example'}: ${line}`;
      model.append(caption);
      let playId = 0;
      button('Hear example', () => {
        this.audio.stopSpeech?.();
        const id = ++playId;
        const version = this.audio.cueVersion;
        const sameCard = () => card.open && this.state === 'stage-brief'
          && this.stageId === stage.id && id === playId && model.contains(caption);
        const current = () => sameCard() && version === this.audio.cueVersion;
        if (task === 'blend') this.audio.playBlendSequence(sounds, demo.word, current);
        else if (chunks) this.audio.playChunkExample(demo, sameCard);
        else if (task === 'rhyme') this.audio.speak(line);
        else if (task === 'sight-word') this.audio.playWord(demo.word);
        else {
          this.audio.playWord(demo.word);
          setTimeout(() => {
            if (!current()) return;
            if (task === 'segment-it') this.audio.playBlendSequence(sounds, null, current);
            else if (task === 'vowel-pattern') {
              this.audio.playPhoneme(demo.vowelPattern.sound, current);
            } else this.audio.playPhoneme(sounds[pos], current);
          }, 640);
        }
      }, false, model);
      model.hidden = false;
    }

    let primary;
    if (won) {
      const next = this._previewStage ? this.progress.nextStageId(PHONICS_DATA.stageCount) : stage.id + 1;
      const nextLabel = this._previewStage ? 'Start my adventure'
        : stage.isBoss ? `Enter World ${stage.world + 1}` : `Stage ${stage.world}-${stage.local + 1}`;
      if (story) primary = button(stage.storyMode === 'listen' ? 'Listen with Riku' : 'Read with Riku', () => this._openStoryScroll(stage), true);
      if (this._previewStage || next <= PHONICS_DATA.stageCount) {
        const forward = button(nextLabel, () => this._launchStage(next), !story);
        primary ||= forward;
      }
      button('World map', () => this._leaveCampaignCard());
      if (!this._previewStage) button('Share', () => this._shareStageWin(stage));
    } else if (retry) {
      primary = button('Retry guardian', () => this._retryGuardian(), true);
      button('Replay the run', () => this._launchStage(stage.id, { preview: this._previewStage }));
      button('World map', () => this._leaveCampaignCard());
    } else {
      primary = button('Start run', () => this._startOrWarmUp(), true);
      if (stage.id === 1) button('Watch tutorial', () => this._beginCampaignRun({ guided: true }));
      if (stage.id === 6) button('Letter sound warm-up', () => this._showLetterBridge());
      const mode = button('Relaxed mode', () => {
        Settings.setRelaxed(!Settings.relaxed());
        mode.setAttribute('aria-pressed', String(Settings.relaxed()));
      });
      mode.setAttribute('aria-pressed', String(Settings.relaxed()));
      mode.setAttribute('aria-label', 'Relaxed mode');
      mode.title = 'No timer pressure and unlimited tries after a checkpoint';
      button('World map', () => this._leaveCampaignCard());
    }
    if (!card.open) card.showModal();
    (primary || actions.firstElementChild)?.focus({ preventScroll: true });
  }

  _captureBossCheckpoint() {
    const runner = this.runner;
    this._lastRunnerScore = runner.score || 0;
    this._runnerDamageTaken = runner.player?.damageTaken || 0;
    const collected = runner.getCollectedCount();
    this._bossCheckpoint = {
      stageId: this.stageId,
      coins: runner.getCollectedPhonemes(),
      finished: runner.outcome === 'flag',
      coinShare: runner.coins.length ? collected / runner.coins.length : 0,
      trailCharge: runner.soundFork?.choice === 'upper',
    };
    if (!this._previewStage) this.progress.recordRunnerComplete(this.stageId, collected);
  }

  _retryGuardian() {
    if (this.state !== 'stage-lose' || this._bossCheckpoint?.stageId !== this.stageId) return;
    this._campaignCard.close();
    this.canvas.focus({ preventScroll: true });
    this._stageRetried = true;
    this._startBattle(this._bossCheckpoint.coins);
  }

  // PHASE 6: full-screen onboarding tutorial (canvas-drawn)
  _startOnboarding(onComplete) {
    this._onboardingTutorial = new Tutorial(this.W, this.H, () => {
      this.progress.markTutorialComplete();
      this._onboardingTutorial = null;
      if (onComplete) onComplete();
    }, this.audio);
    this.state = 'onboarding';
  }

  _updateOnboarding() {
    if (!this._onboardingTutorial) { this.state = 'world-map'; return; }
    if (this._onboardingTutorial.isDone) { this.state = 'world-map'; return; }
    const ctx = this.ctx;
    ctx.clearRect(0, 0, this.W, this.H);
    this._drawOnboardingBg(ctx);
    this._onboardingTutorial.draw(ctx, this.sprites);
  }

  _drawOnboardingBg(ctx) {
    const W = this.W, H = this.H;
    const t = this._age;
    // Deep space-to-forest gradient
    const sky = ctx.createLinearGradient(0, 0, 0, H);
    sky.addColorStop(0,    '#03080f');
    sky.addColorStop(0.45, '#0a1c38');
    sky.addColorStop(0.72, '#0d2a12');
    sky.addColorStop(1,    '#081a09');
    ctx.fillStyle = sky; ctx.fillRect(0, 0, W, H);

    // Twinkling stars
    const starSeeds = [0.10,0.28,0.52,0.71,0.86,0.18,0.63,0.80,0.39,0.95];
    starSeeds.forEach((s, i) => {
      const tw = 0.35 + 0.45 * Math.sin(t * 0.055 + i * 1.8);
      const sz = 1.2 + Math.sin(t * 0.04 + i * 2.3) * 0.6;
      ctx.save(); ctx.globalAlpha = tw * 0.55;
      ctx.fillStyle = '#fff';
      ctx.beginPath(); ctx.arc(s * W, (0.04 + i * 0.026) * H, sz, 0, Math.PI * 2); ctx.fill();
      ctx.restore();
    });

    // Silhouette bamboo stalks
    const bambooX = [0.04, 0.12, 0.82, 0.92];
    bambooX.forEach((bx, i) => {
      const sway = Math.sin(t * 0.025 + i * 0.8) * 4;
      ctx.strokeStyle = `rgba(20,60,20,${0.35 + i * 0.05})`;
      ctx.lineWidth   = 5 + i;
      ctx.beginPath(); ctx.moveTo(bx * W + sway, H); ctx.lineTo(bx * W - 8 + sway, H * 0.22); ctx.stroke();
      // Segments
      for (let seg = 0; seg < 5; seg++) {
        ctx.strokeStyle = `rgba(30,70,30,0.3)`;
        ctx.lineWidth   = 1;
        ctx.beginPath(); ctx.moveTo(bx * W - 6 + sway, H - seg * H * 0.15); ctx.lineTo(bx * W + 6 + sway, H - seg * H * 0.15); ctx.stroke();
      }
    });

    // Dark semi-transparent overlay so tutorial card pops
    ctx.fillStyle = 'rgba(0,5,15,0.55)';
    ctx.fillRect(0, 0, W, H);
  }

  _maybeStartTutorial() {
    if (this.stageId !== 1 || !this.progress?.shouldShowTutorial?.() || !this.runner) return;
    this._tutorial = {
      active: true,
      leftSec: 30,
      step: 0,
      startedWorldX: this.runner.player.worldX,
      jumped: false,
      moved: false,
      collected: false,
    };
  }

  _updateTutorial(dt) {
    if (!this._tutorial?.active || !this.runner) return;
    const t = this._tutorial;
    t.leftSec = Math.max(0, t.leftSec - dt);
    if (!t.jumped && this.runner.player.vy < -1) { t.jumped = true; t.step = Math.max(t.step, 1); }
    if (!t.moved && (this.runner.player.worldX - t.startedWorldX) > 120) { t.moved = true; t.step = Math.max(t.step, 2); }
    if (!t.collected && this.runner.getCollectedCount() > 0) { t.collected = true; t.step = 3; }

    if ((t.jumped && t.moved && t.collected) || t.leftSec <= 0) {
      t.active = false;
      this.progress?.markTutorialComplete?.();
    }
  }

  _drawTutorialOverlay(ctx) {
    if (!this._tutorial?.active) return;
    const W = this.W;
    const t = this._tutorial;
    const hints = [
      'Tap JUMP (or swipe up) to leap!',
      'Great! Move right with ▶ to run.',
      'Collect a glowing phoneme coin.',
      'Nice! You are ready to slash dinos!'
    ];
    if (t.spokenStep !== t.step && !this.runner?._paused) {
      t.spokenStep = t.step;
      this.audio?.speakCue?.(hints[t.step].replace('▶', ''));
    }
    const panelW = Math.min(420, W - 28);
    const panelH = 78;
    const px = (W - panelW) / 2;
    const py = 66;
    ctx.save();
    ctx.fillStyle = 'rgba(0,0,0,0.68)';
    ctx.beginPath(); ctx.roundRect(px, py, panelW, panelH, 14); ctx.fill();
    ctx.strokeStyle = '#FFD54F'; ctx.lineWidth = 2; ctx.stroke();
    ctx.textAlign = 'center'; ctx.textBaseline = 'top';
    ctx.font = 'bold 14px "Nunito", "Comic Sans MS", system-ui';
    ctx.fillStyle = '#FFD54F';
    ctx.fillText(`📘 Tutorial (${Math.ceil(t.leftSec)}s)`, W / 2, py + 8);
    ctx.font = '13px system-ui';
    ctx.fillStyle = '#fff';
    ctx.fillText(hints[Math.min(t.step, 3)], W / 2, py + 30);
    ctx.fillStyle = 'rgba(255,255,255,0.7)';
    ctx.fillText('Auto-skips when complete', W / 2, py + 50);
    ctx.restore();
  }

  // ── D-pad helpers ─────────────────────────────────────────────
  _showDpad() {
    const el = document.getElementById('runnerControls');
    if (el) el.classList.remove('hidden');
  }
  _hideDpad() {
    const hear = document.getElementById("hearRunnerGate");
    if (hear) hear.hidden = true;
    const el = document.getElementById('runnerControls');
    if (el) el.classList.add('hidden');
  }
  // ── Pause button helpers ───────────────────────────────────────
  _showPauseBtn() {
    document.getElementById('slashPauseBtn')?.classList.remove('hidden');
  }
  _hidePauseBtn() {
    document.getElementById('slashPauseBtn')?.classList.add('hidden');
  }
  // ── RUNNER PHASE ─────────────────────────────────────────────
  _startRunner() {
    this._prepareStageArt(PHONICS_DATA.getStage(this.stageId));
    if (this.runner) { this.runner.destroy(); this.runner = null; }
    if (this.battle) { this.battle.destroy(); this.battle = null; }
    this.overlay.classList.remove('active');
    this.overlay.classList.add('hidden');
    this.overlay.innerHTML = '';
    const stage = PHONICS_DATA.stageList[this.stageId - 1];
    this.runner = new RunnerEngine(this.canvas, stage, this.sprites, this.audio, this.W, this.H, this.spriteSheets, this._previewStage ? null : this.progress);
    // Wire D-pad buttons — also restore L/R visibility in case endless mode hid them
    const dL = document.getElementById('dpadLeft');
    const dR = document.getElementById('dpadRight');
    const dJ = document.getElementById('dpadJump');
    const controls = document.getElementById('runnerControls');
    controls?.querySelectorAll('.dpad-btn.held').forEach(button => button.classList.remove('held'));
    const dpadMove = controls?.querySelector('.dpad-move');
    if (dpadMove) dpadMove.style.visibility = '';
    const dS = document.getElementById('dpadSlash');
    if (dS) dS.style.display = '';
    if (dL && dR && dJ) this.runner.bindDpad(dL, dR, dJ, document.getElementById('dpadSlash'));
    this._showDpad();
    this._showPauseBtn();
    // Start stage music
    this.audio.startMusic(this.stageId);
    this.state = 'runner';
  }
  /** Rebuild the current stage at the canvas's new size, keeping the run. */
  _rebuildRunner() {
    const old = this.runner;
    const stage = PHONICS_DATA.stageList[this.stageId - 1];
    const fresh = new RunnerEngine(this.canvas, stage, this.sprites, this.audio, this.W, this.H, this.spriteSheets, this._previewStage ? null : this.progress);
    fresh.adoptRun(old);
    old.destroy();
    this.runner = fresh;
    const dL = document.getElementById('dpadLeft');
    const dR = document.getElementById('dpadRight');
    const dJ = document.getElementById('dpadJump');
    if (dL && dR && dJ) fresh.bindDpad(dL, dR, dJ, document.getElementById('dpadSlash'));
  }
  // ── TRANSITION ───────────────────────────────────────────────
  _startTransition(msg, callback, duration = 120, showBoss = false) {
    this.state = 'transition';
    this._transMsg = msg;
    this._transFrames = duration;
    this._transDuration = duration;               // for normalized progress calc
    this._transBossStageId = showBoss ? (this.stageId || 0) : 0;  // boss cinematic only when flagged
    this._transCallback = callback;
  }
  // ── BATTLE PHASE ─────────────────────────────────────────────
  _startBattle(collectedPhonemes) {
    this._prepareStageArt(PHONICS_DATA.getStage(this.stageId));
    if (this.runner) { this.runner.destroy(); this.runner = null; }
    this.audio.stopMusic();
    this._stateEntryFade = 0.8;
    this.overlay.classList.remove('hidden');
    this.overlay.classList.add('active');
    this.overlay.innerHTML = '';
    this._showPauseBtn();
    const stage = PHONICS_DATA.stageList[this.stageId - 1];
    this.battle = new CombatEngine(
      this.canvas, this.overlay, stage, collectedPhonemes,
      this.sprites, this.audio, this._previewStage ? null : this.progress, this.W, this.H,
      { preview: this._previewStage },
    );
    if (this._bossCheckpoint?.stageId === this.stageId) {
      this.battle.applyCoinBonus(this._bossCheckpoint.coinShare, this._bossCheckpoint.trailCharge);
    }
    this.state = 'battle';
  }

  // ── DAILY REVIEW ─────────────────────────────────────────────
  // The campaign teaches a word once and moves on. This is where words come
  // back: the review ladder decides which ones are due, and they are fought
  // exactly the way they were first learned, so review is a boss fight and
  // not a worksheet.
  //
  // The session is deliberately finite. When the queue is done the game says
  // so and stops — see `_drawReviewDone`.

  /** word string -> { word, stage } for every word the campaign can teach. */
  _wordIndex() {
    if (this._wordIdx) return this._wordIdx;
    const idx = new Map();
    for (const stage of PHONICS_DATA.stageList) {
      for (const w of stage.words || []) {
        const key = String(w.word || '').toLowerCase();
        if (key && !idx.has(key)) idx.set(key, { word: w, stage });
      }
    }
    this._wordIdx = idx;
    return idx;
  }

  /** Today's due words, resolved back to playable word objects. */
  _reviewQueue() {
    const ladder = window.Review?.shared?.();
    if (!ladder) return [];
    const idx = this._wordIndex();
    const out = [];
    for (const key of ladder.todaysQueue()) {
      const hit = idx.get(key);
      if (hit) out.push(hit);
    }
    return out;
  }

  _startReview() {
    const queue = this._reviewQueue();
    if (!queue.length) { this._reviewSummary = null; this.state = 'review-done'; return; }

    if (this.runner) { this.runner.destroy(); this.runner = null; }
    this.audio.stopMusic();
    this._stateEntryFade = 0.8;
    this.overlay.classList.remove('hidden');
    this.overlay.classList.add('active');
    this.overlay.innerHTML = '';
    this._showPauseBtn();

    // The arena and the boss come from the furthest stage in the queue, so a
    // review looks like the hardest place the child has actually been.
    const home = queue.reduce((a, b) => (b.stage.id > a.stage.id ? b : a)).stage;
    this._prepareStageArt(home);
    // Every mechanic the queue's own stages use, so a word is reviewed with
    // the verb it was taught with.
    const activities = [...new Set(queue.flatMap(q => q.stage.activities || []))];

    const stage = {
      ...home,
      id: 0,                       // not a campaign stage: clears no progress
      name: 'Daily Review',
      bossName: `${home.bossName} (Echo)`,
      lessonBlocks: null,           // daily practice is finite, never a guardian sequence
      focusedLesson: false,
      words: queue.map(({ word, stage }) => {
        const block = stage.lessonBlocks?.find(part => part.words.includes(word.word));
        const peers = block ? stage.words.filter(w => block.words.includes(w.word)) : stage.words;
        return { ...word, reviewGuidedSoundChoices: stage.guidedSoundChoices, reviewSkills: block ? [block.skill] : stage.activities, reviewPeers: peers };
      }),
      activities: activities.length ? activities : ['oral-blend'],
      oneShotWords: true,          // each due word once, then the fight ends
      roundsToWin: queue.length,   // the bar is paced to land on the last word
      bossHp: 100 + queue.length * 10,
    };

    this._reviewCount = queue.length;
    this.review = new CombatEngine(
      this.canvas, this.overlay, stage, [],
      this.sprites, this.audio, this.progress, this.W, this.H,
    );
    this.state = 'review';
  }

  _updateReview() {
    if (!this.review) { this.state = 'mode-select'; return; }
    this._simulate('review', step => this.review.update(step));
    this.review.draw();
    if (!this.review.done) return;

    // A review has no lose condition worth the name — running out of health
    // still means the words were practised, and the ladder already recorded
    // every answer. Both outcomes land on the same screen.
    this._reviewSummary = {
      words: this._reviewCount || 0,
      correct: this.review._correctBlends || 0,
      ranOut: this.review.outcome !== 'victory',
    };
    const rice = 10 + (this.review._correctBlends || 0) * 5;
    this.progress.addRiceGrains(rice);
    this._reviewSummary.rice = rice;
    this.review.destroy();
    this.review = null;
    this._hidePauseBtn();
    this.overlay.classList.add('hidden');
    this.overlay.innerHTML = '';
    this.audio.stopMusic();
    this.state = 'review-done';
    this._reviewDoneAge = 0;
  }

  _quitReview() {
    // Destroy the active engine before clearing the reference; otherwise
    // its live canvas/key handlers can answer a hidden review round.
    this.review?.destroy();
    this.review = null;
    this._hidePauseBtn();
    this.overlay.classList.remove('active', 'combat-paused');
    this.overlay.classList.add('hidden');
    this.overlay.innerHTML = '';
    this.audio.stopMusic();
    this.state = 'mode-select';
  }

  /**
   * The stopping cue.
   *
   * Every other end-of-session screen in the genre exists to start the next
   * one. This one exists to say the practice is finished, and it says so
   * plainly rather than hiding the buttons: a child who wants to keep
   * playing still can, they just are not being told they owe the game
   * anything more today.
   */
  _drawReviewDone() {
    const ctx = this.ctx, W = this.W, H = this.H;
    this._reviewDoneAge = (this._reviewDoneAge || 0) + 1;
    UI.scene(ctx, this.sprites['arena-1'], W, H, this._sceneHolders.reviewDone, 'reviewdone', 1.15);

    const s = this._reviewSummary;
    const ladder = window.Review?.shared?.();
    const stats = ladder ? ladder.stats() : null;

    const afterHeading = UI.heading(ctx, s ? 'PRACTICE DONE' : 'ALL CAUGHT UP', W, 26);
    ctx.textAlign = 'center';
    ctx.font = `800 ${Math.min(15, W * 0.036)}px ${UI.THEME.font}`;
    ctx.fillStyle = UI.THEME.muted;
    ctx.textBaseline = 'top';
    const line = s
      ? `${s.correct} of ${s.words} words first try`
      : 'Nothing is due today. Your words are resting.';
    ctx.fillText(line, W / 2, afterHeading + 10);

    let y = afterHeading + 42;
    if (stats) {
      // Say what the ladder is holding, in words a parent reads over a
      // shoulder and understands without a legend.
      const rows = [
        ['Learning', stats.learning, '#F2C14E'],
        ['Getting there', stats.reviewing, '#7CC7FF'],
        ['Known', stats.mastered, '#7CFF9B'],
      ];
      const colW = Math.min(140, (W - 48) / 3);
      const x0 = (W - colW * 3) / 2;
      rows.forEach(([label, n, tone], i) => {
        const r = { x: x0 + i * colW, y, w: colW - 8, h: 56 };
        ctx.fillStyle = UI.THEME.panel;
        ctx.strokeStyle = UI.THEME.stroke;
        ctx.lineWidth = 1;
        ctx.beginPath(); ctx.roundRect(r.x, r.y, r.w, r.h, 12); ctx.fill(); ctx.stroke();
        ctx.fillStyle = tone;
        ctx.font = `900 ${Math.min(24, W * 0.055)}px ${UI.THEME.font}`;
        ctx.textBaseline = 'alphabetic';
        ctx.fillText(String(n), r.x + r.w / 2, r.y + 32);
        ctx.fillStyle = UI.THEME.muted;
        ctx.font = `700 10.5px ${UI.THEME.font}`;
        ctx.fillText(label, r.x + r.w / 2, r.y + 47);
      });
      y += 70;
    }

    if (s && s.rice) {
      UI.chip(ctx, `+${s.rice} rice`, W / 2 - 46, y, { size: 13 });
      y += 38;
    }

    ctx.textBaseline = 'top';
    ctx.fillStyle = UI.THEME.rice;
    ctx.font = `800 ${Math.min(14, W * 0.033)}px ${UI.THEME.font}`;
    const next = stats && stats.due > 0
      ? 'More words are due — come back tomorrow for them.'
      : 'Come back tomorrow and the next words will be ready.';
    ctx.fillText(next, W / 2, y);
    y += 26;
    ctx.fillStyle = UI.THEME.muted;
    ctx.font = `700 ${Math.min(12, W * 0.029)}px ${UI.THEME.font}`;
    ctx.fillText('Practice is finished for today. Play on if you feel like it.', W / 2, y);

    this._reviewDoneRects = [];
    const bw = Math.min(220, W - 64);
    const play = { x: (W - bw) / 2, y: Math.min(H - 84, y + 34), w: bw, h: 44 };
    UI.card(ctx, play, { label: 'Keep playing', sub: 'Back to the adventure',
                         primary: true, labelSize: 15, subSize: 10.5 });
    this._reviewDoneRects.push({ ...play, action: 'modes' });
    const stop = UI.ghost(ctx, 'That\'s enough for today', W / 2, play.y + play.h + 10);
    this._reviewDoneRects.push({ ...stop, action: 'stop' });
  }

  _clickReviewDone(mx, my) {
    for (const r of this._reviewDoneRects || []) {
      if (mx >= r.x && mx <= r.x + r.w && my >= r.y && my <= r.y + r.h) {
        if (r.action === 'stop') { exitSlash(); return; }
        this.state = 'mode-select';
        this._stateEntryFade = 1.0;
        return;
      }
    }
  }
  // ── STAGE WIN ────────────────────────────────────────────────
  _onStageWin() {
    this._hidePauseBtn();
    const battleScore = this.battle ? this.battle.score : 0;
    const runnerScore = this._lastRunnerScore || 0;
    const score = battleScore + runnerScore;
    // A previewed stage is someone else's link, not this player's progress.
    const before = this.progress.getRiceGrains();
    const firstClear = !this._previewStage && !this.progress.getStage(this.stageId).completedAt;
    if (!this._previewStage) this.progress.completeStage(this.stageId, score, {
      finished: !!this._bossCheckpoint?.finished,
      coinShare: this._bossCheckpoint?.coinShare || 0,
      accuracy: (this.battle?.getAccuracyPercent?.() || 0) / 100,
    });
    if (firstClear) {
      const blade = SHOP_ITEMS.swords.find(item => item.clear === this.stageId);
      if (blade) this._queueAchievementPopup({ emoji:blade.emoji, name:blade.name, desc:'Equip in the shop' });
    }

    // Record only active simulation time. Neither a phone interruption nor
    // an unscored Giri practice may cost a speed-clear badge.
    const clearSec = this._campaignClearSeconds();
    const runnerTookHit = this._runnerDamageTaken > 0;
    const battleTookHit = this.battle ? this.battle.rikuHp < this.battle.rikuMaxHp : false;
    const masteryResult = {
      noHit: !this._stageRetried && !(runnerTookHit || battleTookHit),
      speedClear: typeof clearSec === 'number' && clearSec <= 95,
      clearSec,
    };
    if (!this._previewStage && !this._stageRetried) this.progress.recordStageMastery(this.stageId, masteryResult);

    // Capture the words from this attempt, not from historical plays.
    const riceEarned = this.progress.getRiceGrains() - before;
    this._battleResults = {
      riceEarned,
      stageId: this.stageId,
      learnedWords: this.battle?.learnedWords    ?? [],   // words child successfully blended
    };

    this.overlay.classList.remove('active');
    this.overlay.classList.add('hidden');
    this.overlay.innerHTML = '';
    if (this.battle) { this.battle.destroy(); this.battle = null; }
    // One landing screen, rather than two results cards in succession.
    this.audio.stopMusic();
    this.audio.sfxStageClear();
    this._jingleUntil = performance.now() + 2600;
    this.state = 'stage-win';
    this._bossCheckpoint = null;
    this._showCampaignCard('won');
  }
  // ── STAGE LOSE ───────────────────────────────────────────────
  _onStageLose() {
    this._hidePauseBtn();
    this.overlay.classList.remove('active');
    this.overlay.classList.add('hidden');
    this.overlay.innerHTML = '';
    if (this.battle) { this.battle.destroy(); this.battle = null; }
    this.state = 'stage-lose';
    this._showCampaignCard('retry');
  }
  // ── EXIT ─────────────────────────────────────────────────────
  exit() {
    this._stopViewportWatch?.();
    if (this._storyEl) this._closeStory();
    this._campaignCard.close();
    this._campaignCard.removeEventListener('cancel', this._cancelCampaign);
    this._hidePauseBtn();
    if (this.runner) { this.runner.destroy(); this.runner = null; }
    if (this.battle) { this.battle.destroy(); this.battle = null; }
    if (this.review) { this.review.destroy(); this.review = null; }
    // Endless and the daily practice were left running: their key handlers
    // outlived the game, so Space on the home screen still made Riku jump.
    this.endlessBattle?.destroy(); this.endlessBattle = null;
    this._dailyBattle?.destroy(); this._dailyBattle = null;
    this._stopEndlessRunner();
    this.audio.stopMusic();
    this._hideDpad();
    this.overlay.classList.remove('active');
    this.overlay.classList.add('hidden');
    this.overlay.innerHTML = '';
    document.removeEventListener('keydown', this._menuKd);
    this.canvas.removeEventListener('click', this._canvasClick);
    this.canvas.removeEventListener('touchstart', this._canvasTap);
    this.canvas.removeEventListener('wheel', this._menuWheel);
    this.canvas.removeEventListener('mousedown', this._menuDown);
    window.removeEventListener('mousemove', this._menuMove);
    window.removeEventListener('mouseup', this._menuUp);
    this.canvas.removeEventListener('touchmove', this._menuTouchMove);
    this.canvas.removeEventListener('touchend', this._menuTouchEnd);
    this.canvas.removeEventListener('touchcancel', this._menuTouchEnd);
    if (this._visibilityHandler) {
      document.removeEventListener('visibilitychange', this._visibilityHandler);
      this._visibilityHandler = null;
    }
    cancelAnimationFrame(this._rafId);
  }
  // ── Auto-pause when page becomes hidden ──────────────────────
  _autoPauseOnHidden() {
    const s = this.state;
    const isGameplay = s === 'runner' || s === 'battle' || s === 'review' || s === 'endless-runner' || s === 'endless-battle';
    if (!isGameplay) return;
    if (s === 'runner' && this.runner && !this.runner._paused) {
      this.runner._togglePause();
    }
    if (s === 'battle' && this.battle && !this.battle._paused) {
      this.battle._togglePause();
    }
    if (s === 'endless-runner' && this.endlessRunner && !this.endlessRunner._paused) {
      this.endlessRunner._togglePause();
    }
    if (s === 'review' && this.review && !this.review._paused) {
      this.review._togglePause();
    }
    if (s === 'endless-battle' && this.endlessBattle && !this.endlessBattle._paused) {
      this.endlessBattle._togglePause();
    }
  }

  // ── Shell music — the menus should never be silent ───────────
  // Plays the calm menu theme on every non-gameplay screen; gameplay
  // screens manage their own stage music (startMusic in _startRunner).
  _syncShellMusic() {
    if (!this.audio || this.audio.isMuted) return;
    const SHELL = new Set(['mode-select','menu','stage-select','world-map',
                           'shop','daily','achievements','leaderboard',
                           'stage-brief','stage-win','stage-lose','endless-gameover','review-done']);
    if (this._jingleUntil && performance.now() < this._jingleUntil) return;
    if (SHELL.has(this.state)) {
      if (this.audio.musicKey !== 'menu') this.audio.startMenuMusic();
    } else if (this.audio.musicKey === 'menu' &&
               (this.state === 'runner' || this.state === 'battle' ||
                this.state === 'review' ||
                this.state === 'endless-runner' || this.state === 'endless-battle')) {
      this.audio.stopMusic();
    }
  }

  // One fixed-step clock per mode, shared logic for all of them.
  _simulate(mode, fn) {
    const clocks = this._clocks || (this._clocks = {});
    const clock = clocks[mode] || (clocks[mode] = new FixedStep());
    return clock.advance(this._frameDtSec || 1 / 60, fn);
  }

  // The replay clock counts exactly the same steps as playable physics.
  // It is independent of wall-clock pauses, refresh rate and practice time.
  _simulateCampaign(mode, engine) {
    this._simulate(mode, step => {
      if (engine.done || engine._paused) return;
      if (mode !== 'battle' || (!engine._demo && engine.state !== 'first-sound-demo')) {
        this._stagePlaySteps++;
      }
      engine.update(step);
    });
  }
  _campaignClearSeconds() {
    return !this._stageRetried && this._stagePlaySteps > 0 ? this._stagePlaySteps / 60 : null;
  }

  // ── MAIN LOOP ─────────────────────────────────────────────────
  _loop() {
    this._rafId = requestAnimationFrame(this._loop);
    const now = performance.now();
    if (!this._lastFrameTs) this._lastFrameTs = now;
    const elapsedMs = now - this._lastFrameTs;
    // Menus and result screens animate gently — 30 FPS there halves GPU
    // load and battery drain; gameplay states keep the full 60 FPS.
    const isGameplay = this.state === 'runner' || this.state === 'battle' ||
                       this.state === 'review' ||
                       this.state === 'boss-defeated' || this.state === 'transition' ||
                       this.state === 'endless-runner' || this.state === 'endless-battle';
    this._targetFrameMs = isGameplay ? 1000 / 60 : 1000 / 30;
    // Step 6: FPS pacing lock. Skip overly-fast RAF callbacks.
    if (elapsedMs + 0.2 < this._targetFrameMs) return;
    this._lastFrameTs = now;
    const frameDtSec = Math.min(0.05, Math.max(1 / 120, elapsedMs / 1000));
    this._frameDtSec = frameDtSec;
    this._fpsSamples.push(1 / frameDtSec);
    if (this._fpsSamples.length > 30) this._fpsSamples.shift();
    this._age++;
    // Adaptive quality is driven by how long this frame's own work takes,
    // measured around the state switch below. Wall-clock frame *interval* is
    // the wrong signal: it also moves with vsync, throttling and page
    // visibility, none of which the renderer can do anything about.
    // Block all states until sprites + sheets + audio preload are ready.
    if (!this._spritesReady || !this._sheetsReady || !this._audioReady) { this._drawLoading(); return; }
    if (this._lastArtState !== this.state) {
      this._lastArtState = this.state;
      this._prepareMenuArt(this.state);
    }
    // Tick achievement popup
    this._tickAchievementPopup();
    this._syncShellMusic();
    const workStart = isGameplay ? performance.now() : 0;
    switch (this.state) {
      case 'onboarding': this._updateOnboarding(); break; // PHASE 6
      case 'mode-select': this._updateModeSelect(); break;
      case 'menu': this._updateMenu(); break;
      case 'stage-select': this._updateStageSelect(); break;
      case 'world-map': this._updateWorldMap(); break;
      case 'runner': this._updateRunner(); break;
      case 'transition': this._updateTransition(); break;
      case 'battle': this._updateBattle(); break;
      case 'review': this._updateReview(); break;
      case 'review-done': this._drawReviewDone(); break;
      case 'stage-brief':
      case 'stage-win':
      case 'stage-lose': this._drawCampaignBackdrop(); break;
      case 'endless-runner': this._updateEndlessRunner(); break;
      case 'endless-battle': this._updateEndlessBattle(); break;
      case 'endless-gameover': this._drawEndlessGameover(); break;
      case 'shop': this._updateShop(); break;
      case 'daily': this._updateDaily(); break;
      case 'achievements': this._updateAchievements(); break;
      case 'leaderboard': this._updateLeaderboard(); break;
    }
    if (workStart && window.Quality) window.Quality.sample(performance.now() - workStart);
    // Achievement popup on top of everything
    this._drawAchievementPopup();
    if (this._debugOverlay) this._drawDebugOverlay();
    // Global state-entry fade-in (Nintendo screen polish)
    if (this._stateEntryFade > 0) {
      this._stateEntryFade = Math.max(0, this._stateEntryFade - 0.055);
      this.ctx.fillStyle = `rgba(0,0,0,${this._stateEntryFade})`;
      this.ctx.fillRect(0, 0, this.W, this.H);
    }
  }
  _drawDebugOverlay() {
    const ctx = this.ctx;
    const fps = this._fpsSamples.length
      ? (this._fpsSamples.reduce((a, b) => a + b, 0) / this._fpsSamples.length)
      : 0;
    const lines = [
      `DEBUG ~ ON`,
      `state: ${this.state}`,
      `fps: ${fps.toFixed(1)} | dt: ${(this._frameDtSec * 1000).toFixed(2)}ms`,
      `assets: sprites=${this._spritesReady ? 'ok' : '...'} sheets=${this._sheetsReady ? 'ok' : '...'} audio=${this._audioReady ? 'ok' : '...'}`,
    ];
    if (this.runner && this.state.includes('runner')) {
      lines.push(`runner hp=${this.runner.player?.hp ?? '-'} score=${this.runner.score ?? 0}`);
    }
    if (this.battle && this.state.includes('battle')) {
      lines.push(`battle hp=${this.battle.rikuHp}/${this.battle.rikuMaxHp} boss=${this.battle.bossHp}/${this.battle.bossMaxHp}`);
    }
    ctx.save();
    ctx.textBaseline = 'top';
    ctx.textAlign = 'left';
    const pad = 8;
    const boxW = Math.min(this.W * 0.86, 390);
    const boxH = 20 + lines.length * 18;
    ctx.fillStyle = 'rgba(0,0,0,0.6)';
    ctx.fillRect(12, 12, boxW, boxH);
    ctx.strokeStyle = 'rgba(120,255,180,0.8)';
    ctx.strokeRect(12, 12, boxW, boxH);
    ctx.font = '12px ui-monospace, SFMono-Regular, Menlo, Consolas, monospace';
    lines.forEach((line, i) => {
      ctx.fillStyle = i === 0 ? '#7CFFB2' : '#E9FFF2';
      ctx.fillText(line, 12 + pad, 12 + pad + i * 18);
    });
    ctx.restore();
  }

  // ── MENU STATE ───────────────────────────────────────────────
  _updateMenu() {
    this._drawMenu();
  }
  _drawMenu() {
    const ctx = this.ctx;
    const W = this.W; const H = this.H;
    const t = this._age;
    ctx.clearRect(0, 0, W, H);
    ctx.textBaseline = 'top';
    // ── Sky-to-ground gradient background ──────────────────────
    const sky = ctx.createLinearGradient(0, 0, 0, H);
    sky.addColorStop(0, '#0a1e6e'); // deep midnight blue at top
    sky.addColorStop(0.38, '#1a6bb5'); // bright sky blue
    sky.addColorStop(0.62, '#4eb34e'); // bright grass green
    sky.addColorStop(1, '#27622a'); // rich dark green at bottom
    ctx.fillStyle = sky;
    ctx.fillRect(0, 0, W, H);
    // ── Twinkling stars in sky half ─────────────────────────────
    const stars = [
      { x: 0.12, y: 0.06 }, { x: 0.28, y: 0.03 }, { x: 0.45, y: 0.09 },
      { x: 0.6, y: 0.04 }, { x: 0.75, y: 0.08 }, { x: 0.88, y: 0.02 },
      { x: 0.18, y: 0.15 }, { x: 0.52, y: 0.18 }, { x: 0.82, y: 0.13 },
      { x: 0.35, y: 0.22 }, { x: 0.7, y: 0.20 }, { x: 0.05, y: 0.24 },
    ];
    stars.forEach((s, i) => {
      const tw = 0.6 + 0.4 * Math.sin(t * 0.07 + i * 1.4);
      const size = 2 + Math.sin(t * 0.05 + i) * 1;
      ctx.globalAlpha = tw * 0.85;
      ctx.fillStyle = '#fff';
      ctx.beginPath();
      ctx.arc(s.x * W, s.y * H, size, 0, Math.PI * 2);
      ctx.fill();
    });
    ctx.globalAlpha = 1;
    // ── Distant mountains / clouds ───────────────────────────────
    const cloudOffX = (t * 0.18) % W;
    const clouds = [
      { cx: 0.18, cy: 0.28, rx: 0.08, ry: 0.04 },
      { cx: 0.52, cy: 0.24, rx: 0.10, ry: 0.05 },
      { cx: 0.80, cy: 0.30, rx: 0.07, ry: 0.04 },
    ];
    clouds.forEach(c => {
      const cx = ((c.cx * W + cloudOffX) % (W + c.rx * W * 2)) - c.rx * W;
      ctx.fillStyle = 'rgba(255,255,255,0.22)';
      ctx.beginPath();
      ctx.ellipse(cx, c.cy * H, c.rx * W, c.ry * H, 0, 0, Math.PI * 2);
      ctx.fill();
      ctx.beginPath();
      ctx.ellipse(cx - c.rx * W * 0.5, c.cy * H + c.ry * H * 0.3, c.rx * W * 0.7, c.ry * H * 0.8, 0, 0, Math.PI * 2);
      ctx.fill();
      ctx.beginPath();
      ctx.ellipse(cx + c.rx * W * 0.55, c.cy * H + c.ry * H * 0.2, c.rx * W * 0.65, c.ry * H * 0.75, 0, 0, Math.PI * 2);
      ctx.fill();
    });
    // ── Rolling green hills at horizon ──────────────────────────
    const hillY = H * 0.60;
    ctx.fillStyle = '#2e8b35';
    ctx.beginPath();
    ctx.moveTo(0, hillY);
    for (let x = 0; x <= W; x += 4) {
      const y = hillY - Math.sin((x / W) * Math.PI * 3 + t * 0.01) * H * 0.07
                       - Math.sin((x / W) * Math.PI * 5 - t * 0.008) * H * 0.04;
      ctx.lineTo(x, y);
    }
    ctx.lineTo(W, H); ctx.lineTo(0, H); ctx.closePath(); ctx.fill();
    // ── Ground strip with rice paddy lines ──────────────────────
    const groundY = H * 0.72;
    const groundG = ctx.createLinearGradient(0, groundY, 0, H);
    groundG.addColorStop(0, '#388e3c');
    groundG.addColorStop(1, '#1b5e20');
    ctx.fillStyle = groundG;
    ctx.fillRect(0, groundY, W, H - groundY);
    ctx.strokeStyle = 'rgba(0,100,0,0.3)';
    ctx.lineWidth = 2;
    for (let x = -(t * 0.6 % 40); x < W; x += 40) {
      ctx.beginPath(); ctx.moveTo(x, groundY); ctx.lineTo(x, H); ctx.stroke();
    }
    // ── Floating rice emojis (background depth layer) ───────────
    for (let i = 0; i < 10; i++) {
      const xf = ((i * 173 + t * 0.4) % (W + 40)) - 20;
      const yf = ((t * 0.25 + i * 80) % H);
      ctx.globalAlpha = 0.12 + 0.07 * Math.sin(t * 0.04 + i);
      ctx.font = `${14 + i % 8}px serif`;
      ctx.textAlign = 'center';
      ctx.fillText('🍚', xf, yf);
    }
    ctx.globalAlpha = 1;
    // ── Central hero card (semi-transparent, frosted glass look) ─
    const cardW = Math.min(360, W - 32);
    const cardX = (W - cardW) / 2;
    const cardY = H * 0.08;
    const cardH = H * 0.78;
    // Dark gradient card
    const cardG = ctx.createLinearGradient(cardX, cardY, cardX, cardY + cardH);
    cardG.addColorStop(0, 'rgba(5,15,5,0.82)');
    cardG.addColorStop(1, 'rgba(10,40,10,0.88)');
    ctx.fillStyle = cardG;
    ctx.beginPath(); ctx.roundRect(cardX, cardY, cardW, cardH, 28); ctx.fill();
    // Gold border with glow
    const borderPulse = 0.7 + 0.3 * Math.sin(t * 0.04);
    ctx.shadowColor = '#FFD700';
    ctx.shadowBlur = 18 * borderPulse;
    ctx.strokeStyle = `rgba(255,215,0,${borderPulse})`;
    ctx.lineWidth = 3;
    ctx.beginPath(); ctx.roundRect(cardX, cardY, cardW, cardH, 28); ctx.stroke();
    ctx.shadowBlur = 0;
    // ── Riku sprite — centered, natural aspect ratio ─────────────
    const riku = this.sprites['riku-idle'] || this.sprites['riku-run'];
    const rikuH = Math.round(cardH * 0.28);
    const rikuY = cardY + 16;
    const bounce = Math.sin(t * 0.06) * 5;
    ctx.textAlign = 'center';
    if (riku && riku.complete && riku.naturalWidth > 0) {
      const ratio = riku.naturalWidth / riku.naturalHeight;
      const rikuW = Math.round(rikuH * ratio);
      ctx.drawImage(riku, W / 2 - rikuW / 2, rikuY + bounce, rikuW, rikuH);
    } else {
      ctx.font = `${rikuH}px serif`;
      ctx.fillText('🍙', W / 2, rikuY + rikuH * 0.8 + bounce);
    }
    // ── Game title — big, bold, gold with outline ────────────────
    const titleY = rikuY + rikuH + 18 + bounce * 0.3;
    const titleSz = Math.round(Math.min(36, W * 0.08));
    ctx.font = `900 ${titleSz}px "Nunito", "Comic Sans MS", system-ui`;
    ctx.textAlign = 'center';
    // Title shadow/outline for readability
    ctx.shadowColor = 'rgba(0,0,0,0.8)';
    ctx.shadowBlur = 12;
    ctx.strokeStyle = '#5d2d00';
    ctx.lineWidth = 7;
    ctx.strokeText('⚔️ Samurice', W / 2, titleY);
    ctx.strokeText('Dino Slash! 🦕', W / 2, titleY + titleSz + 6);
    const titleGrad = ctx.createLinearGradient(0, titleY, 0, titleY + titleSz * 2);
    titleGrad.addColorStop(0, '#FFF176');
    titleGrad.addColorStop(0.5, '#FFD700');
    titleGrad.addColorStop(1, '#FF8F00');
    ctx.fillStyle = titleGrad;
    ctx.fillText('⚔️ Samurice', W / 2, titleY);
    ctx.fillText('Dino Slash! 🦕', W / 2, titleY + titleSz + 6);
    ctx.shadowBlur = 0;
    // ── Subtitle ─────────────────────────────────────────────────
    const subY = titleY + titleSz * 2 + 22;
    ctx.font = `bold ${Math.round(Math.min(13, W * 0.031))}px "Nunito", "Comic Sans MS", system-ui`;
    ctx.fillStyle = 'rgba(200,240,200,0.82)';
    ctx.fillText('Phonics Adventure · 6 Stages · Short Vowels → Blends', W / 2, subY);
    // ── Animated dino emojis left/right of card ──────────────────
    const dinoY = subY + 22;
    const dinoA = Math.sin(t * 0.05) * 0.15;
    ctx.save();
    ctx.translate(cardX + 22, dinoY + 14);
    ctx.rotate(-dinoA);
    ctx.font = '28px serif'; ctx.textAlign = 'center';
    ctx.fillText('🦖', 0, 0);
    ctx.restore();
    ctx.save();
    ctx.translate(cardX + cardW - 22, dinoY + 14);
    ctx.rotate(dinoA);
    ctx.font = '28px serif'; ctx.textAlign = 'center';
    ctx.fillText('🦕', 0, 0);
    ctx.restore();
    // ── Rice power tagline ───────────────────────────────────────
    const tagY = dinoY + 36;
    const tagPul = 0.75 + 0.25 * Math.sin(t * 0.06);
    ctx.globalAlpha = tagPul;
    ctx.font = `bold ${Math.round(Math.min(15, W * 0.036))}px "Nunito", "Comic Sans MS", system-ui`;
    ctx.fillStyle = '#FFD700';
    ctx.textAlign = 'center';
    ctx.shadowColor = '#FF8F00'; ctx.shadowBlur = 8;
    ctx.fillText('🍚 Rice Power · Phonics Mastery! 🍚', W / 2, tagY);
    ctx.shadowBlur = 0;
    ctx.globalAlpha = 1;
    // ── Progress row ─────────────────────────────────────────────
    const completed = PHONICS_DATA.stageList.filter((_, i) => this.progress.getStars(i + 1) > 0).length;
    ctx.font = `${Math.round(Math.min(12, W * 0.028))}px system-ui`;
    ctx.fillStyle = 'rgba(180,255,180,0.7)';
    ctx.fillText(`${completed}/${PHONICS_DATA.stageCount} stages cleared · ${this.progress.getRicePoints()} 🍚 rice points`, W / 2, tagY + 28);
    // ── TAP TO PLAY button ───────────────────────────────────────
    const btnW = Math.min(cardW - 40, 260);
    const btnH = Math.round(H * 0.075);
    const btnX = W / 2 - btnW / 2;
    const btnY = cardY + cardH - btnH - 20;
    const tapPul = 0.72 + 0.28 * Math.sin(t * 0.08);
    // Button glow
    ctx.shadowColor = '#00FF88';
    ctx.shadowBlur = 16 * tapPul;
    const btnG = ctx.createLinearGradient(btnX, btnY, btnX, btnY + btnH);
    btnG.addColorStop(0, `rgba(0,220,100,${0.8 + 0.2 * tapPul})`);
    btnG.addColorStop(1, `rgba(0,150,60,${0.85 + 0.15 * tapPul})`);
    ctx.fillStyle = btnG;
    ctx.beginPath(); ctx.roundRect(btnX, btnY, btnW, btnH, btnH / 2); ctx.fill();
    ctx.strokeStyle = 'rgba(255,255,255,0.5)';
    ctx.lineWidth = 2;
    ctx.stroke();
    ctx.shadowBlur = 0;
    // Button text
    const tapSz = Math.round(Math.min(20, W * 0.046));
    ctx.font = `900 ${tapSz}px "Nunito", "Comic Sans MS", system-ui`;
    ctx.fillStyle = '#fff';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText('▶ TAP TO PLAY!', W / 2, btnY + btnH / 2);
    ctx.textBaseline = 'top';
    // ── Corner sparkles around the card ─────────────────────────
    const sparkles = [
      { x: cardX - 2, y: cardY - 2 },
      { x: cardX + cardW + 2, y: cardY - 2 },
      { x: cardX - 2, y: cardY + cardH + 2 },
      { x: cardX + cardW + 2, y: cardY + cardH + 2 },
    ];
    sparkles.forEach((sp, i) => {
      const sa = 0.5 + 0.5 * Math.sin(t * 0.1 + i * 1.57);
      ctx.globalAlpha = sa;
      ctx.font = '16px serif'; ctx.textAlign = 'center';
      ctx.fillText('✨', sp.x, sp.y);
    });
    ctx.globalAlpha = 1;
  }
  // ── STAGE SELECT ─────────────────────────────────────────────
  _updateStageSelect() {
    this._drawStageSelect();
  }
  _drawStageSelect() {
    const ctx = this.ctx, W = this.W, H = this.H;
    const world = PHONICS_DATA.WORLDS[this._worldSel] || PHONICS_DATA.WORLDS[0];
    const first = PHONICS_DATA.getStage(world.startId);
    UI.scene(ctx, this.sprites[first.bg], W, H, this._sceneHolders.stageSelect, `stages-${world.id}`, 0.8);
    const wide = W >= 720;
    this._stageBackRect = UI.ghost(ctx, '‹ Worlds', 56, 10);
    const relaxed = Settings.relaxed();
    this._relaxedToggleRect = UI.ghost(ctx, relaxed ? 'Relaxed: ON' : 'Relaxed: OFF', W - 180, 10);
    // Giri's help after repeated mistakes: on unless a family turns it off.
    const [gx, gy] = W < 600 ? [W - 180, H - 52] : [W - 320, 10]; // narrow: clear of the back button
    this._giriToggleRect = UI.ghost(ctx, Settings.giri() ? 'Giri: ON' : 'Giri: OFF', gx, gy);
    UI.heading(ctx, world.name, W, W < 600 ? 61 : 43, { size: Math.min(27, W * 0.056) });
    UI.text(ctx, world.skill, W / 2, W < 600 ? 111 : 94, W - 32, 12, UI.THEME.gold, 'center');
    const listX = wide ? Math.round(W * 0.42) : 16;
    const listW = W - listX - 16;
    const top = W < 600 ? 136 : H < 400 ? 108 : 118, gap = H < 400 ? 5 : 9;
    const rowH = Math.max(40, (H - top - 24 - gap * 4) / 5);
    this._stageCardRects = [];
    if (wide) {
      const art = this.sprites[first.bossFile];
      UI.portrait(ctx, art, 26, 124, listX - 48, Math.max(90, H - 265));
      UI.text(ctx, `CHAPTER ${String(world.id).padStart(2, '0')}`, listX / 2, H - 111, listX - 40, 12, UI.THEME.gold, 'center');
      UI.text(ctx, 'Collect sounds. Find your rhythm.', listX / 2, H - 85, listX - 40, 14, UI.THEME.rice, 'center');
      UI.text(ctx, 'Then face the world guardian.', listX / 2, H - 64, listX - 40, 12, UI.THEME.muted, 'center');
      const stars = world.stageIds.reduce((n, id) => n + this.progress.getStars(id), 0);
      UI.text(ctx, `${stars} / 15 stars earned`, listX / 2, H - 35, listX - 40, 12, UI.THEME.gold, 'center');
    }
    world.stageIds.forEach((id, i) => {
      const stage = PHONICS_DATA.getStage(id), summary = this.progress.getStageSummary(id);
      const r = { x: listX, y: top + i * (rowH + gap), w: listW, h: rowH };
      this._stageCardRects.push(r);
      const selected = this._menuSel === i && summary.unlocked;
      UI.panel(ctx, r, selected ? UI.THEME.panelHot : UI.THEME.panel, selected ? UI.THEME.gold : UI.THEME.stroke);
      const cy = r.y + rowH / 2;
      ctx.save();
      ctx.fillStyle = summary.unlocked ? stage.accentColor : '#56606C';
      ctx.beginPath(); ctx.roundRect(r.x + 12, cy - 17, 34, 34, 10); ctx.fill();
      UI.text(ctx, stage.isBoss ? '★' : String(i + 1).padStart(2, '0'), r.x + 29, cy, 30, 15, '#101921', 'center');
      const secret = this.progress.hasSecret?.(id);
      if (secret) {
        const art = this.sprites['secret-scroll'], x = r.x + 48, y = cy - 11;
        if (art?.complete && art.naturalWidth) ctx.drawImage(art, x, y, 22, 22);
        else UI.text(ctx, '📜', x + 11, cy, 22, 15, UI.THEME.gold, 'center');
      }
      const tx = r.x + (secret ? 75 : 58), tw = r.w - (secret ? 165 : 148);
      UI.text(ctx, stage.name, tx, cy - (rowH >= 52 ? 10 : 6), tw, 15, UI.THEME.rice);
      const previous = PHONICS_DATA.getStage(id - 1);
      const subtitle = summary.unlocked
        ? `${stage.journey.label} · ${stage.pattern}`
        : `Clear ${previous?.world || world.id}-${previous?.local || 1} to unlock · ${stage.pattern}`;
      UI.text(ctx, subtitle, tx, cy + (rowH >= 52 ? 12 : 10), tw, 11, UI.THEME.muted);
      UI.text(ctx, summary.unlocked ? (summary.stars ? '★'.repeat(summary.stars) + '☆'.repeat(3 - summary.stars) : 'PLAY ›') : 'LOCKED',
        r.x + r.w - 14, cy, 74, 11, summary.unlocked ? UI.THEME.gold : UI.THEME.muted, 'right');
      if (rowH > 95) UI.text(ctx, summary.unlocked ? stage.words.slice(0, 3).map(w => w.word).join('  ·  ') : stage.journey.label, tx, cy + 37, r.w - 80, 12, UI.THEME.gold);
      ctx.restore();
    });
  }
  // ── WORLD MAP ────────────────────────────────────────────────
  _updateWorldMap() {
    this._mapAnim++;
    this._drawWorldMap();
  }
  _drawWorldMap() {
    const ctx = this.ctx, W = this.W, H = this.H;
    const selected = PHONICS_DATA.WORLDS[this._worldSel] || PHONICS_DATA.WORLDS[0];
    const stage = PHONICS_DATA.getStage(selected.startId);
    UI.scene(ctx, this.sprites[stage.bg], W, H, this._sceneHolders.worldMap || (this._sceneHolders.worldMap = {}), `world-${selected.id}`, 1.05);
    const short = H < 470, narrow = W < 600 && !short;
    UI.heading(ctx, 'THE READING JOURNEY', W, short ? 14 : narrow ? 60 : 20, { size: short ? 19 : Math.min(26, W * .052) });
    const cleared = PHONICS_DATA.stageList.filter(s => !!this.progress.getStage(s.id).completedAt).length;
    if (!short) UI.text(ctx, 'Six worlds. Thirty adventures. One brave reader.', W / 2, narrow ? 104 : 67, W - 40, 12, UI.THEME.muted, 'center');
    const cols = W >= 540 ? 3 : 2, rows = Math.ceil(6 / cols);
    const gap = short ? 8 : 12, left = short ? 12 : 20, top = short ? 60 : narrow ? 128 : 94;
    const cw = (W - left * 2 - gap * (cols - 1)) / cols;
    const ch = Math.max(65, (H - top - (short ? 74 : 100) - gap * (rows - 1)) / rows);
    this._mapNodeRects = [];
    PHONICS_DATA.WORLDS.forEach((world, i) => {
      const r = { x: left + (i % cols) * (cw + gap), y: top + Math.floor(i / cols) * (ch + gap), w: cw, h: ch };
      this._mapNodeRects.push(r);
      const unlocked = this.progress.isUnlocked(world.startId), sel = i === this._worldSel;
      const first = PHONICS_DATA.getStage(world.startId), img = this.sprites[first.bg];
      ctx.save();
      ctx.beginPath(); ctx.roundRect(r.x, r.y, r.w, r.h, 16); ctx.clip();
      if (img && img.complete && img.naturalWidth) {
        const scale = Math.max(r.w / img.naturalWidth, r.h / img.naturalHeight);
        ctx.drawImage(img, r.x + (r.w - img.naturalWidth * scale) / 2, r.y + (r.h - img.naturalHeight * scale) / 2, img.naturalWidth * scale, img.naturalHeight * scale);
      }
      const shade = ctx.createLinearGradient(0, r.y, 0, r.y + r.h);
      shade.addColorStop(0, unlocked ? 'rgba(9,20,27,0.08)' : 'rgba(9,20,27,0.35)');
      shade.addColorStop(1, 'rgba(9,20,27,0.97)');
      ctx.fillStyle = shade; ctx.fillRect(r.x, r.y, r.w, r.h);
      const done = world.stageIds.filter(id => !!this.progress.getStage(id).completedAt).length;
      const compact = ch < 125;
      const icon = Math.min(cw * .55, ch - (compact ? 36 : 86));
      UI.portrait(ctx, this.sprites['mini-w' + world.id], r.x + cw - icon - 6, r.y + (compact ? 2 : 36), icon, icon);
      UI.panel(ctx, { x: r.x + 7, y: r.y + 7, w: Math.min(106, cw - 14), h: 24 });
      UI.text(ctx, `${String(world.id).padStart(2, '0')}  /  ${done === 5 ? 'COMPLETE' : unlocked ? 'EXPLORE' : 'LOCKED'}`, r.x + 14, r.y + 19, cw - 28, 10, UI.THEME.gold);
      if (compact) {
        ctx.font = '800 14px ' + UI.THEME.font;
        ctx.textAlign = 'left'; ctx.fillStyle = '#fff9e8';
        ctx.fillText(world.name, r.x + 12, r.y + ch - 20, cw - 24);
      } else {
        UI.wrapText(ctx, world.name, r.x + 14, r.y + ch - 46, cw - 28, cw < 230 ? 14 : 16, UI.THEME.rice);
      }
      for (let j = 0; j < 5; j++) {
        ctx.fillStyle = j < done ? UI.THEME.gold : 'rgba(255,255,255,0.25)';
        ctx.beginPath(); ctx.roundRect(r.x + 14 + j * ((cw - 28) / 5), r.y + ch - 12, (cw - 38) / 5, 4, 2); ctx.fill();
      }
      ctx.restore();
      ctx.save(); ctx.strokeStyle = sel ? UI.THEME.gold : UI.THEME.stroke; ctx.lineWidth = sel ? 2.5 : 1;
      ctx.beginPath(); ctx.roundRect(r.x, r.y, r.w, r.h, 16); ctx.stroke(); ctx.restore();
    });
    const unlocked = this.progress.isUnlocked(selected.startId);
    const footerY = H - (short ? 61 : 81);
    UI.text(ctx, `${cleared} / 30 stages cleared`, 22, footerY + 8, W * 0.43, 13, UI.THEME.rice);
    UI.text(ctx, unlocked ? selected.skill : `Clear World ${selected.id - 1} to continue`, 22, footerY + 32, W * 0.48, 11, UI.THEME.muted);
    const r = { x: W * 0.55, y: footerY, w: W * 0.45 - 20, h: 48 };
    UI.card(ctx, r, { label: unlocked ? 'Enter world' : 'Coming next', primary: unlocked, locked: !unlocked, labelSize: 15 });
    this._mapPlayBtnRect = unlocked ? r : null;
  }
  // ── RUNNER UPDATE ────────────────────────────────────────────
  _updateRunner() {
    if (!this.runner) return;
    const _dt = this._frameDtSec || (1 / 60);

    if (this.runner._paused) { this._hideDpad(); this.runner.draw(); return; }
    this._showDpad();

    // Fixed-step physics (see js/core/fixedStep.js): motion is tuned in
    // per-frame units, so it must advance in whole 1/60s steps.
    this._simulateCampaign('runner', this.runner);
    this.runner.draw();
    this._updateTutorial(_dt);
    this._drawTutorialOverlay(this.ctx);
    if (this.audio) {
      const hpPct = (this.runner.player?.hp || 1) / 3;
      const urgency = Math.max(0, 1 - hpPct);
      const speedFeel = Math.min(1, Math.abs(this.runner.player?.vx || 0) / 7);
      this.audio.setMusicIntensity?.(Math.max(urgency, speedFeel * 0.8));
    }
    const gate = this.runner.soundGate, hear = document.getElementById('hearRunnerGate');
    if (hear) {
      const forkCue = this.runner._forkClue();
      const gateCue = gate && ['hold', 'pick', 'bounce'].includes(gate.state);
      hear.hidden = this.runner.done || this.runner._paused || !(forkCue || gateCue);
      const label = forkCue ? 'Hear clue' : 'Hear Giri';
      if (hear.textContent !== label) hear.textContent = label;
      hear.onclick ||= () => {
        if (this.runner?.soundFork) this.runner._speakForkCue();
        else this.runner?._gateSpeak();
      };
    }
    if (!this.runner.done) return;
    const stage = PHONICS_DATA.getStage(this.stageId);
    const challenge = stage?.world === 1 ? '👂 Listen for the sounds!' : '⚔️ Get ready!';
    if (this.runner.outcome === 'flag') {
      this._captureBossCheckpoint();
      const { coins } = this._bossCheckpoint;
      const scoreMsg = this._lastRunnerScore > 0 ? `\n⭐ Runner Score: ${this._lastRunnerScore.toLocaleString()}` : '';
      if (this.runner._bossGate) {
        // The boss already arrived in the level (RunnerEngine._drawGateIntro)
        // and the screen is white: no title card, straight into the fight,
        // which fades in from there.
        this.runner.destroy(); this.runner = null; this._hideDpad();
        this._startBattle(coins);
        return;
      }
      this._startTransition(
        `🦖 ${PHONICS_DATA.stageList[this.stageId - 1].bossName} appears!\n${challenge}${scoreMsg}`,
        () => this._startBattle(coins),
        130,
        true,  // show boss cinematic
      );
    } else if (this.runner.outcome === 'death') {
      this._stageRetried = true;
      // The existing checkpoint rules have already run in RunnerEngine.
      // A full restart keeps the retry flag and opens directly on the runway.
      this._startRunner();
      return;
    } else {
      // Timeout: still go to battle with what was collected
      this._captureBossCheckpoint();
      const { coins } = this._bossCheckpoint;
      const count = `You found ${coins.length} ${coins.length === 1 ? 'sound' : 'sounds'}.`;
      this.runner.destroy(); this.runner = null;
      this.audio?.speakCue?.(`Time’s up! ${count}`);
      this._startTransition(
        `⏱ Time’s up!\n${count}`,
        () => this._startBattle(coins),
        180,
        true,  // allow time for the spoken sound count
      );
    }
    if (this.runner) { this.runner.destroy(); this.runner = null; }
    this._hideDpad();
  }

  // ── TRANSITION UPDATE ────────────────────────────────────────
  _updateTransition() {
    this._transFrames--;
    this._drawTransition();
    if (this._transFrames <= 0 && this._transCallback) {
      const cb = this._transCallback;
      this._transCallback = null;
      cb();
    }
  }
  _drawTransition() {
    const ctx = this.ctx;
    const W = this.W; const H = this.H;
    const dur  = this._transDuration || 130;
    const prog = 1 - this._transFrames / dur;   // 0→1 over the full duration
    ctx.clearRect(0, 0, W, H);

    // ── Background: deep cinematic black ──────────────────────
    ctx.fillStyle = 'rgba(0,0,0,0.92)';
    ctx.fillRect(0, 0, W, H);

    // ── Boss cinematic: slide boss sprite in from right ────────
    const bossStageId = this._transBossStageId;
    const isBossTrans = bossStageId > 0 && bossStageId <= PHONICS_DATA.stageCount;
    if (isBossTrans) {
      const stage     = PHONICS_DATA.stageList[bossStageId - 1];
      const bossKey   = stage?.bossFile;
      const bossSpr   = bossKey && this.sprites[bossKey];
      // Red atmospheric glow that builds as boss approaches
      const glowAlpha = Math.max(0, (prog - 0.1) / 0.5);
      const accent     = stage?.accentColor || '#FF3300';
      const glow = ctx.createRadialGradient(W * 0.72, H * 0.42, 0, W * 0.72, H * 0.42, W * 0.55);
      glow.addColorStop(0,   `${accent}${Math.round(glowAlpha * 0.45 * 255).toString(16).padStart(2,'0')}`);
      glow.addColorStop(1,   'rgba(0,0,0,0)');
      ctx.fillStyle = glow;
      ctx.fillRect(0, 0, W, H);

      if (bossSpr && bossSpr.complete && bossSpr.naturalWidth > 0) {
        // Slide from off-screen right → right-third of screen
        const slideStart  = 0.15;
        const slideEnd    = 0.55;
        const slideProg   = Math.max(0, Math.min(1, (prog - slideStart) / (slideEnd - slideStart)));
        const easeOut     = 1 - Math.pow(1 - slideProg, 3);
        const bossH       = Math.min(H * 0.52, 280);
        const ar          = bossSpr.naturalWidth / bossSpr.naturalHeight;
        const bossW       = bossH * ar;
        const targetX     = W * 0.58;
        const bossX       = targetX + (W - targetX + bossW) * (1 - easeOut);
        const bossY       = H * 0.18;
        ctx.save();
        ctx.globalAlpha = Math.min(1, slideProg * 2);
        // Red shadow aura
        ctx.shadowColor = accent; ctx.shadowBlur = 28 * easeOut;
        ctx.drawImage(bossSpr, bossX - bossW / 2, bossY, bossW, bossH);
        ctx.restore();
      }

      // Menacing eye glow before boss arrives (prog 0.05–0.2)
      if (prog > 0.05 && prog < 0.30) {
        const eyeAlpha = Math.min(1, (prog - 0.05) / 0.1) * (1 - Math.max(0, (prog - 0.20) / 0.10));
        ctx.save();
        ctx.globalAlpha = eyeAlpha * 0.9;
        ctx.font = `${Math.min(W * 0.12, 55)}px serif`;
        ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
        ctx.fillText('👁️', W * 0.75, H * 0.38);
        ctx.fillText('👁️', W * 0.72 - Math.min(W * 0.055, 28), H * 0.38);
        ctx.restore();
      }
    }

    // ── Dramatic slash line sweeps across ─────────────────────
    if (prog > 0.18 && prog < 0.82) {
      const sx = -W * 0.1 + W * 1.2 * (prog - 0.18) / 0.64;
      ctx.strokeStyle = 'rgba(255,215,0,0.55)';
      ctx.lineWidth = 5 + Math.sin(prog * Math.PI * 4) * 3;
      ctx.beginPath();
      ctx.moveTo(sx - 55, 0); ctx.lineTo(sx + 55, H);
      ctx.stroke();
    }

    // ── Message text ──────────────────────────────────────────
    const alpha = Math.min(1, Math.min(prog * 4, (1 - prog) * 4));
    ctx.save();
    ctx.globalAlpha = alpha;
    const lines = this._transMsg.split('\n');
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    // Shift text left when boss is on the right
    const textX = isBossTrans ? W * 0.38 : W / 2;
    ctx.shadowColor = '#FFD700'; ctx.shadowBlur = 18;
    lines.forEach((line, i) => {
      const size = i === 0 ? Math.min(28, W * 0.062) : Math.min(20, W * 0.044);
      ctx.font = `bold ${size}px "Nunito", "Comic Sans MS", system-ui`;
      ctx.fillStyle = i === 0 ? '#FFD700' : '#fff';
      ctx.fillText(line, textX, H / 2 + (i - (lines.length - 1) / 2) * (size + 10), textX * 1.85);
    });
    ctx.restore();
  }
  // ── BATTLE UPDATE ────────────────────────────────────────────
  _updateBattle() {
    if (!this.battle) return;
    // Combat is real-time: sounds close on the player at a rate that must
    // not depend on how many frames the device managed to draw.
    this._simulateCampaign('battle', this.battle);
    this.battle.draw();
    if (this.audio && this.battle?.bossMaxHp) {
      const intensity = 1 - (this.battle.bossHp / this.battle.bossMaxHp);
      this.audio.setMusicIntensity?.(Math.min(1, intensity + 0.2));
    }
    if (!this.battle.done) return;
    if (this.battle.outcome === 'victory') this._onStageWin();
    else this._onStageLose();
  }
  _drawCampaignBackdrop() {
    const stage = PHONICS_DATA.getStage(this.stageId);
    const won = this.state === 'stage-win';
    UI.scene(this.ctx, this.sprites[won ? 'victory-golden-harvest' : stage.bg],
      this.W, this.H, this._sceneHolders.win, `campaign-${stage.id}-${won}`, 0.52);
  }

  /**
   * Share what the child just did.
   *
   * The share unit for a phonics game is not a high score — a five-year-old
   * is not going to post one. What travels is a grown-up telling another
   * grown-up that their kid read some words, which is how this kind of game
   * actually spreads: parent to parent, teacher to teacher. So the message
   * names the words, and the link lands on the stage rather than a menu.
   *
   * Uses the native share sheet where there is one (which is where WhatsApp
   * and Messages live), and falls back to the clipboard everywhere else.
   */
  _shareStageWin(stage) {
    const words = (this._battleResults?.learnedWords || []).slice(0, 5);
    const stars = this.progress.getStars(this.stageId);
    const label = stage.world ? `${stage.world}-${stage.local}` : `${this.stageId}`;

    const read = words.length
      ? `They read ${words.slice(0, -1).join(', ')}${words.length > 1 ? ' and ' : ''}${words[words.length - 1]}.`
      : 'They kept going and cleared the stage.';
    const text = `My reader just beat ${stage.bossName || 'the boss'} on stage ${label} `
               + `${'⭐'.repeat(Math.max(1, stars))}\n${read}\n\nSamurice Dino Slash — free, no app needed:`;

    let url = location.href;
    try {
      const u = new URL(location.href);
      u.search = `?s=${this.stageId}`;
      u.hash = '';
      url = u.toString();
    } catch (_) { /* keep the plain href */ }

    const done = msg => {
      if (this.state === 'stage-win' && this.stageId === stage.id) {
        this._campaignCard.querySelector('#campaignStatus').textContent = msg;
      }
    };
    const payload = `${text}\n${url}`;

    const shareText = () => {
      if (navigator.share) {
        navigator.share({ title: 'Samurice Dino Slash', text, url })
          .then(() => done('Shared!'))
          .catch(() => { /* the user dismissed the sheet — not an error */ });
        return;
      }
      if (navigator.clipboard?.writeText) {
        navigator.clipboard.writeText(payload)
          .then(() => done('Copied — paste it anywhere'))
          .catch(() => done('Could not copy'));
      } else {
        done('Sharing is not available here');
      }
    };

    // Try the picture first. Text travels in a message; an image travels
    // everywhere else, and the words the child read are the whole point of
    // sending it. Every failure path falls through to the text share rather
    // than leaving the button doing nothing.
    done('Making your card…');
    this._composeEndCard(stage).then(blob => {
      if (!blob) { shareText(); return; }
      const file = new File([blob], 'samurice-win.jpg', { type: blob.type || 'image/jpeg' });
      if (navigator.canShare?.({ files: [file] }) && navigator.share) {
        navigator.share({ title: 'Samurice Dino Slash', text, url, files: [file] })
          .then(() => done('Shared!'))
          .catch(() => done(''));
        return;
      }
      // No file sharing here: hand over the image itself so it can be saved,
      // and put the text on the clipboard alongside it.
      const href = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = href;
      a.download = 'samurice-win.jpg';
      document.body.appendChild(a);
      a.click();
      a.remove();
      setTimeout(() => URL.revokeObjectURL(href), 10000);
      if (navigator.clipboard?.writeText) {
        navigator.clipboard.writeText(payload)
          .then(() => done('Card saved and link copied.'))
          .catch(() => done('Card saved.'));
      } else {
        done('Card saved.');
      }
    }).catch(() => shareText());
  }

  /**
   * Compose the shareable end card.
   *
   * The share used to be text only, which is fine in a message and invisible
   * everywhere images travel. This paints an actual picture of the win —
   * the boss that was beaten, the words that were read — at 1200x630, the
   * proportion every link preview and social surface expects.
   *
   * Returns a Promise of a Blob, or null when the browser cannot produce
   * one; callers must fall back to the text share rather than failing.
   */
  _composeEndCard(stage) {
    const W = 1200, H = 630;
    const c = document.createElement('canvas');
    c.width = W; c.height = H;
    const g = c.getContext('2d');
    if (!g) return Promise.resolve(null);

    const T = UI.THEME;
    const words = (this._battleResults?.learnedWords || []).slice(0, 5);
    const stars = Math.max(1, this.progress.getStars(this.stageId));
    const label = stage.world ? `${stage.world}-${stage.local}` : `${this.stageId}`;
    const who = this.progress.getPlayerName() || 'My reader';

    // Ground: the arena the fight happened in, or the ink field if it has
    // not loaded — a card that renders half-drawn is worse than a plain one.
    const bg = this.sprites[stage.arenaBg] || this.sprites[stage.bg];
    if (bg && bg.complete && bg.naturalWidth > 0) {
      const s = Math.max(W / bg.naturalWidth, H / bg.naturalHeight);
      g.drawImage(bg, (W - bg.naturalWidth * s) / 2, (H - bg.naturalHeight * s) / 2,
                  bg.naturalWidth * s, bg.naturalHeight * s);
    } else {
      g.fillStyle = T.ink; g.fillRect(0, 0, W, H);
    }
    const scrim = g.createLinearGradient(0, 0, 0, H);
    scrim.addColorStop(0, 'rgba(12,7,16,0.76)');
    scrim.addColorStop(0.55, 'rgba(12,7,16,0.62)');
    scrim.addColorStop(1, 'rgba(8,5,12,0.88)');
    g.fillStyle = scrim; g.fillRect(0, 0, W, H);

    // Gold rule top and bottom, so the card reads as a made thing.
    g.fillStyle = T.gold;
    g.fillRect(0, 0, W, 6);
    g.fillRect(0, H - 6, W, 6);

    const drawSprite = (sprite, cx, baseY, maxH, flip) => {
      if (!sprite || !sprite.complete || !sprite.naturalWidth) return;
      const ar = sprite.naturalWidth / sprite.naturalHeight;
      const h = maxH, w = h * ar;
      g.save();
      g.translate(cx, baseY - h);
      if (flip) { g.translate(w, 0); g.scale(-1, 1); }
      g.globalAlpha = 0.96;
      g.drawImage(sprite, -w / 2 + (flip ? w / 2 : 0), 0, w, h);
      g.restore();
    };
    // Riku on the left, boss on the right. Boss art all faces left after
    // tools/normalise-facing, so on the right it already faces Riku.
    drawSprite(this.sprites['riku-title']?.naturalWidth ? this.sprites['riku-title']
      : this.sprites['riku-idle'] || this.sprites['riku-run'], 140, H - 58, 260, false);
    drawSprite(this.sprites[stage.bossFile], W - 235, H - 46, 300, false);

    g.textAlign = 'center';
    g.textBaseline = 'top';

    g.font = `800 26px ${T.font}`;
    g.fillStyle = T.gold;
    g.fillText(`STAGE ${label} CLEARED`, W / 2, 52);

    g.font = `900 ${words.length ? 54 : 62}px ${T.font}`;
    g.fillStyle = T.rice;
    g.shadowColor = 'rgba(0,0,0,0.75)'; g.shadowBlur = 18;
    g.fillText(`${who} beat ${stage.bossName || 'the boss'}`, W / 2, 92);
    g.shadowBlur = 0;

    g.font = '34px serif';
    g.fillText('⭐'.repeat(stars), W / 2, 162);

    if (words.length) {
      g.font = `700 22px ${T.font}`;
      g.fillStyle = T.muted;
      g.fillText('READ WITHOUT HELP', W / 2, 232);

      // The words are the point of the card, so they get the largest type
      // and enough room to be legible in a thumbnail.
      const size = words.length > 4 ? 52 : 62;
      g.font = `700 ${size}px "Andika", system-ui`;
      const widths = words.map(w => g.measureText(w).width + 40);
      const total = widths.reduce((a, b) => a + b, 0) + 16 * (words.length - 1);
      let x = (W - total) / 2;
      words.forEach((word, i) => {
        const w = widths[i], h = size + 30, y = 272;
        g.fillStyle = 'rgba(20,13,18,0.72)';
        g.strokeStyle = T.goldDim;
        g.lineWidth = 2;
        g.beginPath(); g.roundRect(x, y, w, h, 16); g.fill(); g.stroke();
        g.fillStyle = T.rice;
        g.textBaseline = 'middle';
        g.fillText(word, x + w / 2, y + h / 2 + 2);
        g.textBaseline = 'top';
        x += w + 16;
      });
    }

    g.font = `800 26px ${T.font}`;
    g.fillStyle = T.rice;
    g.fillText('SAMURICE DINO SLASH', W / 2, H - 92);
    g.font = `700 20px ${T.font}`;
    g.fillStyle = T.muted;
    g.fillText('Free phonics adventure — no app needed', W / 2, H - 58);

    // JPEG, not PNG: the card is full-bleed painted art with no
    // transparency, and the PNG of it was over a megabyte — big enough that
    // some share targets would refuse or recompress it anyway.
    return new Promise(resolve => {
      try { c.toBlob(b => resolve(b), 'image/jpeg', 0.9); }
      catch (_) { resolve(null); }
    });
  }

  // ── READ WITH RIKU — decodable-sentence capstone ──────────────
  // After each world boss, the child reads real sentences built only
  // from patterns they've been taught (PhonicsQuest journey step 5:
  // reading independently). Every word is tappable for TTS support.
  _openStoryScroll(stage) {
    if (this._storyEl) this._storyEl.remove();
    const sentences = stage.sentences || [];
    if (!sentences.length) return;
    const listen = stage.storyMode === 'listen';
    let idx = 0;

    const el = document.createElement('div');
    el.className = 'story-scroll';
    el.innerHTML = `
      <div class="story-card">
        <button class="story-close" aria-label="Close">✕</button>
        <h3 class="story-title">${listen ? 'Listen with Riku' : 'Read with Riku'}</h3>
        <p class="story-sub">${listen ? 'Listen to Riku read. Say what you heard.' : 'Read aloud, or tap a word to hear it.'}</p>
        <div class="story-heart" hidden></div>
        <div class="story-sentence"></div>
        <div class="story-progress"></div>
        <div class="story-btns">
          <button class="story-hear">🔊 Read to me</button>
          <button class="story-done">${listen ? 'Next sentence' : '✅ I read it!'}</button>
        </div>
      </div>`;
    const returnFocus = document.activeElement;
    this._campaignCard.appendChild(el);
    this._storyEl = el;
    this._campaignCard.querySelector('.campaign-card-grid').inert = true;
    el.querySelector('.story-close').focus();
    const close = () => {
      el.remove();
      this._storyEl = null;
      this._campaignCard.querySelector('.campaign-card-grid').inert = false;
      returnFocus?.focus();
    };
    this._closeStory = close;
    const sentEl = el.querySelector('.story-sentence');
    const progEl = el.querySelector('.story-progress');
    const heartEl = el.querySelector('.story-heart');
    const render = () => {
      const words = sentences[idx].split(' ');
      const heart = new Set(stage.heartWords || []);
      const keyOf = text => text.toLowerCase().replace(/[^a-z']/g, '');
      const onPage = [...new Set(words.map(keyOf))].filter(word => heart.has(word));
      heartEl.replaceChildren();
      heartEl.hidden = listen || !onPage.length;
      if (!heartEl.hidden) {
        const label = document.createElement('span');
        label.textContent = 'Hear these tricky words first: ';
        heartEl.append(label);
        for (const word of onPage) {
          const b = document.createElement('button');
          b.type = 'button';
          b.textContent = word;
          b.addEventListener('click', () => this.audio.playWord(word));
          heartEl.append(b);
        }
      }
      sentEl.innerHTML = '';
      sentEl.hidden = listen;
      el.querySelector('.story-done').hidden = listen;
      words.forEach(w => {
        const b = document.createElement('button');
        b.className = 'story-word';
        b.textContent = w;
        b.addEventListener('click', () => {
          const clean = w.replace(/[^a-zA-Z']/g, '').toLowerCase();
          if (clean) this.audio?.playWord(clean);
          b.classList.add('story-word-heard');
        });
        sentEl.appendChild(b);
      });
      progEl.textContent = `Sentence ${idx + 1} of ${sentences.length}`;
    };
    render();

    el.querySelector('.story-hear').addEventListener('click', () => {
      this.audio?.speak?.(sentences[idx], 0.72, 1.05);
      if (listen) el.querySelector('.story-done').hidden = false;
    });
    el.querySelector('.story-done').addEventListener('click', () => {
      this.audio?.sfxPerfectBlend?.();
      idx++;
      if (idx >= sentences.length) {
        const earned = !this._previewStage && this.progress.completeStoryScroll(stage.id);
        this._campaignCard.querySelector('#campaignStatus').textContent =
          earned ? 'Story scroll complete! +50 rice.' : 'Story scroll complete!';
        this.audio?.speak?.(listen ? 'You listened to the whole scroll!' : 'You reached the end of the scroll!', 0.9, 1.15);
        close();
      } else {
        render();
      }
    });
    el.querySelector('.story-close').addEventListener('click', close);
  }

  _drawRikuIdle(ctx, cx, cy, size, t) {
    const W = size * 0.7, H = size;
    ctx.save();
    ctx.translate(cx - W/2, cy - H/2);
    // Body
    ctx.fillStyle = '#F5F5DC';
    ctx.beginPath(); ctx.ellipse(W/2, H*0.55, W*0.42, H*0.38, 0, 0, Math.PI*2); ctx.fill();
    ctx.strokeStyle = '#ccc'; ctx.lineWidth = 2; ctx.stroke();
    // Helmet
    ctx.fillStyle = '#CC0000';
    ctx.beginPath(); ctx.ellipse(W/2, H*0.22, W*0.36, H*0.18, 0, 0, Math.PI*2); ctx.fill();
    ctx.fillStyle = '#AA0000'; ctx.fillRect(W*0.14, H*0.27, W*0.72, H*0.07);
    // Eyes
    ctx.fillStyle = '#222';
    ctx.beginPath(); ctx.ellipse(W*0.38, H*0.48, W*0.055, H*0.055, 0, 0, Math.PI*2); ctx.fill();
    ctx.beginPath(); ctx.ellipse(W*0.62, H*0.48, W*0.055, H*0.055, 0, 0, Math.PI*2); ctx.fill();
    // Smile
    ctx.strokeStyle = '#555'; ctx.lineWidth = 1.5;
    ctx.beginPath(); ctx.arc(W/2, H*0.54, W*0.12, 0.1, Math.PI - 0.1); ctx.stroke();
    // Sword (swinging)
    const swingA = Math.sin(t * 0.08) * 0.4;
    ctx.save(); ctx.translate(W*0.85, H*0.55); ctx.rotate(swingA);
    ctx.strokeStyle = '#FFD700'; ctx.lineWidth = 4; ctx.lineCap = 'round';
    ctx.beginPath(); ctx.moveTo(0, 0); ctx.lineTo(0, -H*0.55); ctx.stroke();
    ctx.fillStyle = '#888'; ctx.fillRect(-W*0.12, -H*0.06, W*0.24, H*0.06);
    ctx.restore();
    // Sparkle effects
    const sparkA = (t * 0.1) % (Math.PI * 2);
    for (let i = 0; i < 3; i++) {
      const sa = sparkA + i * Math.PI * 2 / 3;
      const sr = W * 0.55;
      const salpha = 0.4 + 0.3 * Math.sin(t * 0.15 + i);
      ctx.globalAlpha = salpha;
      ctx.fillStyle = '#FFD700';
      ctx.beginPath(); ctx.arc(W/2 + Math.cos(sa) * sr, H*0.55 + Math.sin(sa) * sr * 0.6, 3, 0, Math.PI*2); ctx.fill();
    }
    ctx.globalAlpha = 1;
    ctx.restore();
  }
  // ── MODE SELECT SCREEN ───────────────────────────────────────
  _updateModeSelect() { this._drawModeSelect(); }
  _drawModeSelect() {
    const ctx = this.ctx, W = this.W, H = this.H, t = this._age;
    ctx.clearRect(0, 0, W, H);
    // Same painted-and-scrimmed treatment as the title screen, so pressing
    // PLAY does not drop the player from a painted scene into a flat gradient.
    UI.scene(ctx, this.sprites['bonus-training'], W, H, this._sceneHolders.modeSelect, 'modeselect');

    const afterHeading = UI.heading(ctx, 'CHOOSE YOUR ADVENTURE', W, W < 580 && H >= 460 ? 60 : 12,
      { size: Math.min(24, W * .045, H * .058) });
    // Left, not right: the fullscreen and close buttons are DOM elements
    // floating over the top-right of the canvas and would cover it.
    UI.chip(ctx, `${this.progress.getRiceGrains()} rice`, 12, 14);

    // Campaign is what the game is; everything else is a side door. It gets
    // the one primary card, and the rest share a neutral treatment rather
    // than eight competing colours.
    const daily = this.progress.getDailyCompleted();
    const primary = {
      label: 'Campaign', sub: `${PHONICS_DATA.WORLDS.length} worlds · ${PHONICS_DATA.stageList.length} stages`,
      action: 'campaign', primary: true,
    };
    // Review sits second, right under Campaign: it is the reason to open the
    // game on a day when there is no new stage to play, and burying it in a
    // rewards drawer would have made it a chore nobody found.
    const ladder = window.Review?.shared?.();
    const due = ladder ? ladder.todaysQueue().length : 0;
    const rest = [
      { label: 'Daily Review',
        sub: due ? `${due} word${due === 1 ? '' : 's'} ready` : 'All caught up today',
        action: 'review', locked: due === 0 && !!ladder,
        pulse: due ? 0.5 + 0.5 * Math.sin(t * 0.09) : 0 },
      { label: 'Endless Run', sub: 'How far can you go?', action: 'endless' },
      { label: 'Daily Challenge', sub: daily ? 'Done today' : 'Fresh challenge',
        action: 'daily', pulse: daily ? 0 : 0.5 + 0.5 * Math.sin(t * 0.09) },
      { label: 'Shop', sub: 'Spend your rice', action: 'shop' },
      { label: 'Record Book', sub: 'Your best Dino Dash runs', action: 'leaderboard' },
      { label: 'Achievements', sub: `${this.progress.data.achievements.length} of ${ACHIEVEMENTS.length}`,
        action: 'achievements' },
      { label: 'Progress', sub: 'Parent / teacher view', action: 'dashboard' },
      { label: 'How to Play', sub: 'Watch the tutorial', action: 'tutorial' },
    ];

    this._modeSelectRects = [];
    const colW = Math.min((W - 36) / 2, 305);
    const gridW = colW * 2 + 12;
    const x0 = (W - gridW) / 2;

    const heroH = Math.min(138, H * 0.17);
    const heroRect = { x: x0, y: afterHeading + 6, w: gridW, h: heroH };
    UI.card(ctx, heroRect, { ...primary, labelSize: Math.min(27, heroH * .36), subSize: 12 });
    const group = Math.min(heroH - 6, gridW * .24);
    const right = x0 + gridW - 30;
    UI.portrait(ctx, this.sprites['trex-attack'], right - group, heroRect.y + heroH - group - 3, group, group);
    UI.portrait(ctx, this.sprites['riku-title'], right - group * 1.52, heroRect.y + heroH - group * .79 - 3, group * .75, group * .75);
    this._modeSelectRects.push({ ...heroRect, action: primary.action });

    const rows = Math.ceil(rest.length / 2);
    const gridTop = heroRect.y + heroH + 10;
    const avail = H - gridTop - 44;
    const cellH = Math.max(32, Math.min(122, (avail - (rows - 1) * 8) / rows));
    const icons = { review: 'giri', endless: 'item-comp-baby-rex', daily: 'phonics-coin',
      shop: 'item-sword-fire', leaderboard: 'item-hat-crown', achievements: 'medal-unlocked',
      dashboard: 'secret-scroll', tutorial: 'sound-sprout' };

    rest.forEach((m, i) => {
      const r = {
        x: x0 + (i % 2) * (colW + 12),
        y: gridTop + Math.floor(i / 2) * (cellH + 8),
        w: colW, h: cellH,
      };
      const stacked = colW < 220 && cellH >= 78;
      const icon = Math.min(54, stacked ? cellH - 44 : colW >= 220 ? cellH - 7 : 0);
      UI.card(ctx, r, { ...m, label: '', sub: '', chevron: colW >= 220 });
      if (icon) UI.portrait(ctx, this.sprites[icons[m.action]], stacked ? r.x + colW / 2 - icon / 2 : r.x + 9,
        stacked ? r.y + 5 : r.y + (cellH - icon) / 2, icon, icon);
      const centre = stacked || !icon;
      const x = centre ? r.x + colW / 2 : r.x + icon + 17;
      const y = r.y + cellH / 2 + (stacked ? icon / 2 : 0);
      const width = centre ? colW - 10 : colW - icon - 42;
      const align = centre ? 'center' : 'left';
      UI.text(ctx, m.label, x, y - 8, width, colW >= 250 ? 16 : 13, m.locked ? UI.THEME.muted : '#fff2ca', align);
      UI.text(ctx, m.sub, x, y + 9, width, colW >= 250 ? 12 : 10, UI.THEME.muted, align);
      this._modeSelectRects.push({ ...r, action: m.action });
    });

    const back = UI.ghost(ctx, 'Back', W / 2, H - 34);
    this._modeSelectRects.push({ ...back, action: 'back' });
  }
  _clickModeSelect(mx, my) {
    const rects = this._modeSelectRects || [];
    for (const r of rects) {
      if (mx >= r.x && mx <= r.x+r.w && my >= r.y && my <= r.y+r.h) {
        if (r.action === 'review') { this._startReview(); this._stateEntryFade = 1.0; }
        if (r.action === 'endless') { this._startEndlessRunner(); this._stateEntryFade = 1.0; }
        if (r.action === 'campaign') { this._worldSel = this._furthestUnlockedWorldIdx(); this.state = 'world-map'; this._stateEntryFade = 1.0; }
        if (r.action === 'daily') { this._startDaily(); this._stateEntryFade = 1.0; }
        if (r.action === 'shop') { this._startShop(); this._stateEntryFade = 1.0; }
        if (r.action === 'leaderboard') { this.state = 'leaderboard'; this._stateEntryFade = 1.0; }
        if (r.action === 'achievements') { this.state = 'achievements'; this._stateEntryFade = 1.0; }
        // There used to be two parent dashboards — this canvas one and the
        // DOM screen behind "Progress" on the title screen — showing
        // overlapping subsets of the same data. Only the DOM one is kept;
        // it is the richer of the two and the one a parent can read on a
        // phone without the game running underneath it.
        if (r.action === 'dashboard') { exitSlash(); window._parentDashboard?.show?.(); return; }
        if (r.action === 'tutorial')     { this._startOnboarding(() => { this.state = 'mode-select'; this._stateEntryFade = 1.0; }); }
        if (r.action === 'back') { exitSlash(); }
        return;
      }
    }
  }
  // ── ENDLESS RUNNER ────────────────────────────────────────────
  _startEndlessRunner() {
    // World summaries have no bg field: resolve the art from their first stage.
    // Give the opening scenery priority; the rest loads only on Endless entry.
    const scenery = PHONICS_DATA.WORLDS.map(w => [
      PHONICS_DATA.getStage(w.startId).bg, `ground-w${w.id}`,
    ]);
    this._requestArt(scenery[0], 'high');
    this._requestArt([...RUNNER_COMMON_SPRITES, 'endless-spikes', 'endless-gate',
      ...scenery.slice(1).flat()]);
    // Show controls; hide left/right for endless mode (auto-run)
    const rc = document.getElementById('runnerControls');
    if (rc) rc.classList.remove('hidden');
    const dpadMove = rc?.querySelector('.dpad-move');
    if (dpadMove) dpadMove.style.visibility = 'hidden'; // hide L/R, keep layout
    const dS = document.getElementById('dpadSlash');
    if (dS) dS.style.display = 'none'; // the endless runner has no sword
    this.endlessRunner = new EndlessRunnerEngine(
      this.canvas, this.sprites, this.audio, this.progress,
      this.W, this.H
    );
    // Bind jump-only d-pad
    const l = document.getElementById('dpadLeft');
    const r = document.getElementById('dpadRight');
    const j = document.getElementById('dpadJump');
    if (l && r && j) this.endlessRunner.bindDpad(l, r, j);
    this.state = 'endless-runner';
    this._showPauseBtn();
    if (this.audio) this.audio.startEndlessMusic();
  }
  _stopEndlessRunner() {
    // Restore left/right visibility for campaign mode
    const rc = document.getElementById('runnerControls');
    if (rc) rc.classList.add('hidden');
    const dpadMove = rc?.querySelector('.dpad-move');
    if (dpadMove) dpadMove.style.visibility = '';
    this.endlessRunner?.destroy();
    this.endlessRunner = null;
  }
  _updateEndlessRunner() {
    const runner = this.endlessRunner;
    if (!runner) { this.state = 'mode-select'; return; }
    if (runner._paused) { this._hideDpad(); runner.draw(); return; }
    this._showDpad();
    // Same clock as the campaign: the endless run's jumps are per-frame
    // physics, and its scroll used a dt scale; one fixed step keeps the two
    // in agreement at any refresh rate.
    this._simulate('endless', step => { if (!runner.done) runner.update(step); });
    if (runner.done) {
      if (runner.outcome === 'gate' && runner.hasPendingGate()) {
        this._startEndlessBattle();
      } else if (runner.outcome === 'dead') {
        this._endEndlessRun();
      }
    } else {
      runner.draw();
    }
    // Speed up music proportional to distance
    if (this.audio && runner._distM > 0) {
      const intensity = Math.min(1, runner._distM / 2200);
      this.audio.setMusicIntensity?.(intensity);
    }
  }
  _startEndlessBattle() {
    // Guard: if a battle is already live (e.g. callback fired mid-frame), bail out.
    if (this.endlessBattle) return;
    const runner = this.endlessRunner;
    const gateData = runner.getPendingGate();
    if (!gateData || !gateData.word) {
      runner.done = false; runner.outcome = null; runner._inBattle = false;
      this.state = 'endless-runner'; return;
    }
    document.getElementById('runnerControls')?.classList.add('hidden');
    this._showPauseBtn();
    this.endlessBattle = new EndlessBattleEngine(
      this.canvas, document.getElementById('battleOverlay'),
      gateData.word, this.sprites, this.audio, this.W, this.H,
      (result, timeUsed) => this._onEndlessBattleDone(result, timeUsed),
      gateData.autoBlend,
      gateData.slowMoBonus || 0, false, () => this._quitEndlessBattle()
    );
    this.state = 'endless-battle';
    // Draw a static frame of the runner in background
    if (runner) runner.draw();
  }
  _quitEndlessBattle() {
    this.endlessBattle?.destroy();
    this.endlessBattle = null;
    this.overlay.classList.remove('active', 'endless-battle-overlay', 'ebe-paused', 'ebe-shake', 'ebe-gate-result');
    this.overlay.classList.add('hidden');
    this.overlay.innerHTML = '';
    this._stopEndlessRunner();
    this._hidePauseBtn();
    this.audio?.stopSpeech?.();
    this.audio?.stopMusic();
    this.state = 'mode-select';
  }
  _updateEndlessBattle() {
    const battle = this.endlessBattle;
    if (!battle) { this.state = 'mode-select'; return; }
    const dt = 1/60;
    battle.update(dt);
    // Draw runner background + battle FX on canvas
    if (this.endlessRunner) this.endlessRunner.draw();
    battle.drawFX();
    // isDone() returns true only after the onDone callback has already fired from
    // within update(). The state should now be 'endless-runner'. If for any reason
    // the callback wasn't invoked (defensive), force cleanup here.
    if (battle.isDone() && this.state === 'endless-battle') {
      this._onEndlessBattleDone('miss', 0);
    }
  }
  _onEndlessBattleDone(result, timeUsed) {
    const runner = this.endlessRunner;
    const word = this.endlessBattle?.word;
    const isPerfect = result === 'perfect';
    // An auto-blend power-up built the word: the run goes on through the
    // gate, but nothing is recorded as the child's own blending — no blend
    // count, no achievement progress, no combo either way.
    const assisted = result === 'assisted';
    const success = assisted || result === 'perfect' || result === 'good';
    if (word && !assisted) this.progress.recordBlend(null, word.word, success, isPerfect);
    if (runner && !assisted) {
      if (success) runner.addCombo(isPerfect, word?.word);
      else runner.breakCombo();
    }
    // Check perfect run count for achievements
    if (runner) this.progress.recordPerfectBlends(runner._perfectBlends);
    // Resume runner
    this.endlessBattle = null;
    if (runner) {
      runner.done = false;
      runner.outcome = null;
      runner._inBattle = false;
      runner.resumeAfterBattle(success);
    }
    document.getElementById('runnerControls')?.classList.remove('hidden');
    this._showPauseBtn();
    this.state = 'endless-runner';
  }
  _endEndlessRun() {
    const runner = this.endlessRunner;
    if (!runner) { this.state = 'mode-select'; return; }
    this._hidePauseBtn();
    this.audio?.stopMusic();
    if (this.audio) this.audio.sfxGameOver();
    const score = runner.getScore();
    const dist = runner.getDist();
    const grains= runner.getGrains();
    const combo = runner.getMaxCombo();
    const perfects = runner.getPerfects();
    // Rice grains are now banked live during collection in endless runner.
    this.progress.recordEndlessRun(score, dist, combo);
    this.progress.recordPerfectBlends(perfects);
    // Store for display
    this._lastEndlessResult = { score, dist, grains, combo, perfects };
    this._endlessGameoverAge = 0;
    this.state = 'endless-gameover';
  }
  _drawEndlessGameover() {
    const ctx = this.ctx, W = this.W, H = this.H;
    const t = this._endlessGameoverAge = (this._endlessGameoverAge || 0) + 1;
    const r = this._lastEndlessResult || {};
    const hs = this.progress.getEndlessHighScore();
    const newBest = (r.score || 0) >= hs && (r.score || 0) > 0;

    ctx.clearRect(0, 0, W, H);
    UI.scene(ctx, this.sprites['arena-1'], W, H, this._sceneHolders.endlessOver,
             'endlessover', 1.5);

    // "GAME OVER" in red was the old headline. A five-year-old who just fell
    // in a hole does not need to be told they lost in the largest type on
    // screen; they need to be told how far they got and offered another go.
    const title = newBest ? 'NEW BEST!' : 'NICE RUN';
    const afterHeading = UI.heading(ctx, title, W, Math.max(10, H * 0.045));

    ctx.textAlign = 'center';

    // The distance is the hero stat — it is what the run was about.
    ctx.textBaseline = 'alphabetic';
    const distSize = Math.min(52, W * 0.115, H * 0.14);
    const pop = Math.min(1, t / 12);
    ctx.save();
    ctx.translate(W / 2, afterHeading + 14 + distSize);
    ctx.scale(0.8 + 0.2 * pop, 0.8 + 0.2 * pop);
    ctx.font = `900 ${distSize}px ${UI.THEME.font}`;
    ctx.fillStyle = newBest ? UI.THEME.gold : UI.THEME.rice;
    ctx.shadowColor = 'rgba(0,0,0,0.7)'; ctx.shadowBlur = 12;
    ctx.fillText(`${r.dist || 0}m`, 0, 0);
    ctx.restore();

    let y = afterHeading + 26 + distSize;

    // Three quiet stat cards rather than four full-width bars with the
    // numbers stranded at the far edge.
    const stats = [
      ['Score', (r.score || 0).toLocaleString(), UI.THEME.rice],
      ['Rice', `+${r.grains || 0}`, UI.THEME.gold],
      ['Best combo', `${r.combo || 0}x`, '#FF9E7A'],
    ];
    const colW = Math.min(132, (W - 56) / 3);
    const x0 = (W - colW * 3 - 16) / 2;
    const cardH = Math.min(52, H * 0.11);
    stats.forEach(([label, value, tone], i) => {
      const rc = { x: x0 + i * (colW + 8), y, w: colW, h: cardH };
      ctx.fillStyle = UI.THEME.panel;
      ctx.strokeStyle = UI.THEME.stroke;
      ctx.lineWidth = 1;
      ctx.beginPath(); ctx.roundRect(rc.x, rc.y, rc.w, rc.h, 12); ctx.fill(); ctx.stroke();
      ctx.fillStyle = tone;
      ctx.font = `900 ${Math.min(19, W * 0.043)}px ${UI.THEME.font}`;
      ctx.textBaseline = 'alphabetic';
      ctx.fillText(value, rc.x + rc.w / 2, rc.y + cardH * 0.52);
      ctx.fillStyle = UI.THEME.muted;
      ctx.font = `700 10px ${UI.THEME.font}`;
      ctx.fillText(label, rc.x + rc.w / 2, rc.y + cardH - 9);
    });
    y += cardH + 10;

    // Where this run landed in the book — a real placing among this
    // device's own runs, not a rank against invented strangers.
    const book = this.progress.getRecordBook();
    const place = book.findIndex(b => b.score === (r.score || 0));
    ctx.textBaseline = 'top';
    ctx.font = `700 ${Math.min(12.5, W * 0.03)}px ${UI.THEME.font}`;
    ctx.fillStyle = UI.THEME.muted;
    const ord = ['1st', '2nd', '3rd'][place] || `${place + 1}th`;
    ctx.fillText(
      newBest ? 'Your best run yet on this device'
      : place >= 0 ? `${ord} best on this device · best is ${hs.toLocaleString()}`
      : `Best so far: ${hs.toLocaleString()}`,
      W / 2, y);
    y += 22;

    // ── Buttons ───────────────────────────────────────────────
    this._endlessGameoverRects = [];
    const bw = Math.min(240, W - 72);
    const again = { x: (W - bw) / 2, y: Math.min(y + 4, H - 92), w: bw, h: Math.min(46, H * 0.1) };
    UI.card(ctx, again, { label: 'Run again', sub: 'Straight back in',
                          primary: true, labelSize: 16, subSize: 10.5 });
    this._endlessGameoverRects.push({ ...again, label: 'AGAIN' });

    const ghosts = [['Shop', 'SHOP'], ['Record book', 'BOOK'], ['Menu', 'MENU']];
    const gy = again.y + again.h + 10;
    let gx = 0;
    const widths = ghosts.map(([label]) => {
      ctx.font = `800 12px ${UI.THEME.font}`;
      return ctx.measureText(label).width + 30;
    });
    const totalW = widths.reduce((a, b) => a + b, 0) + 8 * (ghosts.length - 1);
    gx = (W - totalW) / 2;
    ghosts.forEach(([label, action], i) => {
      const rect = UI.ghost(ctx, label, gx + widths[i] / 2, gy, { size: 12 });
      this._endlessGameoverRects.push({ ...rect, label: action });
      gx += widths[i] + 8;
    });
  }
  _clickEndlessGameover(mx, my) {
    const rects = this._endlessGameoverRects || [];
    for (const r of rects) {
      if (mx >= r.x && mx <= r.x+r.w && my >= r.y && my <= r.y+r.h) {
        if (r.label === 'AGAIN') {
          this._stopEndlessRunner();
          this._startEndlessRunner();
        } else if (r.label === 'SHOP') {
          this._preShopState = 'endless-gameover';
          this._startShop();
        } else if (r.label === 'BOOK') {
          this._stopEndlessRunner();
          this.state = 'leaderboard';
        } else {
          this._stopEndlessRunner();
          this.state = 'mode-select';
        }
        return;
      }
    }
    // Default: menu
    this._stopEndlessRunner();
    this.state = 'mode-select';
  }
  // ── SHOP ──────────────────────────────────────────────────────
  _startShop() {
    this._shopTab = 'swords';
    this._shopScroll = 0;
    this.state = 'shop';
  }
  _updateShop() { this._drawShop(); }
  _drawShop() {
    const ctx = this.ctx, W = this.W, H = this.H;
    ctx.clearRect(0, 0, W, H);
    UI.scene(ctx, this.sprites['bonus-training'], W, H, this._sceneHolders.shop, 'shop', 1.5);
    UI.heading(ctx, 'RICE GRAIN SHOP', W, 12);
    UI.chip(ctx, `${this.progress.getRiceGrains()} rice`, 12, 12);
    // Tabs
    const tabs = ['swords','hats','companions','powerups'];
    const tabLabels = { swords:'⚔️ Swords', hats:'🎩 Gear', companions:'🐾 Pals', powerups:'💊 Power' };
    const tabW = W / tabs.length;
    this._shopTabRects = [];
    tabs.forEach((tab, i) => {
      const tx = i * tabW, ty = 50, tw = tabW - 2, th = 36;
      const isActive = this._shopTab === tab;
      ctx.fillStyle = isActive ? 'rgba(74,48,20,0.95)' : UI.THEME.panel;
      ctx.beginPath(); ctx.roundRect(tx+1, ty, tw, th, 10); ctx.fill();
      ctx.strokeStyle = isActive ? UI.THEME.gold : UI.THEME.stroke;
      ctx.lineWidth = isActive ? 2 : 1;
      ctx.stroke();
      ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
      ctx.font = `800 ${Math.min(13,W*0.032)}px ${UI.THEME.font}`;
      ctx.fillStyle = isActive ? UI.THEME.gold : UI.THEME.muted;
      ctx.fillText(tabLabels[tab], tx + tw/2, ty + th/2);
      this._shopTabRects.push({ x:tx, y:ty, w:tw, h:th, tab });
    });
    // Items grid
    const items = SHOP_ITEMS[this._shopTab] || SHOP_ITEMS.swords || [];
    const cols = 2;
    const itemW = (W - 24) / cols;
    const itemH = Math.min(110, (H - 120) / 3);
    const startY = 96;
    this._shopItemRects = [];
    const shopBottom = H - 58;
    const shopRows = Math.ceil(items.length / cols);
    this._scrollWindow(ctx, '_shopScroll', startY, shopBottom,
                       shopRows * (itemH + 8), (shopScroll) => {
    items.forEach((item, i) => {
      const col = i % cols, row = Math.floor(i / cols);
      const ix = 8 + col * (itemW + 8);
      const iy = startY + row * (itemH + 8) - shopScroll;
      if (iy + itemH < startY || iy > shopBottom) return;
      const owned = this.progress.ownsItem(item.id);
      const equipped = this.progress.getEquipped();
      const isEquip = Object.values(equipped).includes(item.id);
      const pcount = this.progress.getPowerupCount(item.id);
      // Background
      ctx.fillStyle = isEquip ? 'rgba(74,48,20,0.92)'
                    : owned ? UI.THEME.panelHot : UI.THEME.panel;
      ctx.strokeStyle = isEquip ? UI.THEME.gold : UI.THEME.stroke;
      ctx.lineWidth = isEquip ? 2 : 1;
      ctx.beginPath(); ctx.roundRect(ix, iy, itemW, itemH, 12); ctx.fill(); ctx.stroke();
      // Icon image (painted item art), emoji fallback
      const iconSp = this.sprites[`item-${item.id}`];
      const iconSz = Math.min(44, itemH * 0.52);
      if (iconSp && iconSp.complete && iconSp.naturalWidth > 0) {
        ctx.drawImage(iconSp, ix + 8, iy + itemH*0.35 - iconSz/2, iconSz, iconSz);
      } else {
        ctx.font = `${Math.min(32, itemH*0.35)}px serif`;
        ctx.textAlign = 'left'; ctx.textBaseline = 'middle';
        ctx.fillText(item.emoji, ix + 10, iy + itemH*0.35);
      }
      ctx.textAlign = 'left'; ctx.textBaseline = 'middle';
      if (pcount > 0) {
        ctx.font = `bold 12px Arial, sans-serif`; ctx.fillStyle = '#FFD700';
        ctx.fillText(`×${pcount}`, ix + 44, iy + 10);
      }
      // Name
      ctx.font = `bold ${Math.min(13,W*0.032)}px Arial, sans-serif`;
      ctx.fillStyle = isEquip ? '#FFD700' : '#fff';
      ctx.fillText(item.name, ix + 52, iy + itemH*0.28);
      // Desc
      ctx.font = `${Math.min(11,W*0.027)}px Arial, sans-serif`;
      ctx.fillStyle = '#aaa';
      ctx.fillText(item.desc, ix + 52, iy + itemH*0.52);
      // Button
      const bx = ix + itemW - 70, by = iy + itemH - 30, bw = 62, bh = 24;
      let btnLabel = '', btnCol = '#aaa';
      if (isEquip) { btnLabel = '✓ ON'; btnCol = '#FFD700'; }
      else if (item.consumable && owned && pcount > 0) { btnLabel = 'BUY MORE'; btnCol = '#FF80FF'; }
      else if (owned) { btnLabel = 'EQUIP'; btnCol = '#00CCFF'; }
      else if (item.clear || item.trails) { btnLabel = 'LOCKED'; btnCol = '#bea788'; }
      else if (item.price === 0) { btnLabel = 'FREE'; btnCol = '#00FF88'; }
      else { btnLabel = `🌾 ${item.price}`; btnCol = this.progress.canAfford(item.price) ? '#FF6B35' : '#555'; }
      ctx.fillStyle = btnCol + '33'; ctx.strokeStyle = btnCol; ctx.lineWidth = 1.5;
      ctx.beginPath(); ctx.roundRect(bx, by, bw, bh, 6); ctx.fill(); ctx.stroke();
      ctx.font = `bold ${Math.min(12,W*0.029)}px Arial, sans-serif`;
      ctx.fillStyle = '#fff'; ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
      ctx.fillText(btnLabel, bx + bw/2, by + bh/2);
      this._shopItemRects.push({ x:ix, y:iy, w:itemW, h:itemH, item, bx, by, bw, bh });
    });
    });
    this._drawBigBack(ctx, W, H);
    this._shopBackRect = { x: W / 2 - 80, y: H - 52, w: 160, h: 44 };
    this._shopListBand = { top: startY, bottom: shopBottom };
  }
  _clickShop(mx, my) {
    // Tab clicks
    for (const r of (this._shopTabRects || [])) {
      if (mx >= r.x && mx <= r.x+r.w && my >= r.y && my <= r.y+r.h) {
        this._shopTab = r.tab; this._shopScroll = 0; return;
      }
    }
    // Item button clicks
    const band = this._shopListBand;
    for (const r of (this._shopItemRects || [])) {
      if (band && my >= band.top && my <= band.bottom && mx >= r.bx && mx <= r.bx+r.bw && my >= r.by && my <= r.by+r.bh) {
        const item = r.item;
        const owned = this.progress.ownsItem(item.id);
        const equipped = this.progress.getEquipped();
        const isEquip = Object.values(equipped).includes(item.id);
        if (isEquip) return; // already on
        if (!owned && (item.clear || item.trails)) {
          this._queueAchievementPopup({ emoji:item.emoji, name:item.name, desc:item.desc });
          return;
        }
        if (owned && !item.consumable) {
          // Equip
          const cat = SHOP_ITEMS.swords.find(i=>i.id===item.id) ? 'sword' :
                      SHOP_ITEMS.hats.find(i=>i.id===item.id) ? 'hat' : 'comp';
          this.progress.equip(cat, item.id);
          this._queueAchievementPopup({ emoji:item.emoji, name:'Equipped!', desc:item.name });
        } else {
          // Buy
          if (this.progress.buyItem(item.id)) {
            this._queueAchievementPopup({ emoji:'🌾', name:'Purchased!', desc:`${item.name} for 🌾${item.price}` });
            if (!item.consumable) {
              const cat = SHOP_ITEMS.swords.find(i=>i.id===item.id) ? 'sword' :
                          SHOP_ITEMS.hats.find(i=>i.id===item.id) ? 'hat' : 'comp';
              this.progress.equip(cat, item.id);
            }
          } else {
            this._queueAchievementPopup({ emoji:'😅', name:'Not enough!', desc:`Need 🌾${item.price} grains` });
          }
        }
        return;
      }
    }
    // Only the visible Back button leaves the shop. Empty space and
    // clipped item controls are deliberately inert.
    const back = this._shopBackRect;
    if (back && mx >= back.x && mx <= back.x + back.w && my >= back.y && my <= back.y + back.h) {
      this.state = this._preShopState || 'mode-select';
      this._preShopState = null;
    }
  }
  // ── DAILY CHALLENGE ───────────────────────────────────────────
  _startDaily() {
    const set = PHONICS_DATA.getDailySet();
    this._dailySet = set;
    this._dailyWords = set.wordObjs || [];
    this._dailyIdx = 0;
    this._dailyRetry = false;
    this._dailyBlended= 0;
    this._dailyBattle = null;
    // Daily modifier: every other day is a Golden Day with double rice.
    // (Honest label — the doubling really happens on completion.)
    const dayOfYear = Math.floor((Date.now() - new Date(new Date().getFullYear(), 0, 0)) / 86400000);
    this._dailyGolden = dayOfYear % 2 === 1;
    this.state = 'daily';
  }
  _updateDaily() {
    const battle = this._dailyBattle;
    if (battle) {
      // Its play-time result callback can clear _dailyBattle inside update().
      battle.update(this._frameDtSec || 1 / 60);
      this._drawDailyBg();
      battle.drawFX();
    } else {
      this._drawDaily();
    }
  }
  _drawDailyBg() {
    const ctx = this.ctx, W = this.W, H = this.H;
    ctx.clearRect(0, 0, W, H);
    const bg = ctx.createLinearGradient(0, 0, 0, H);
    bg.addColorStop(0, '#0d2040'); bg.addColorStop(1, '#401010');
    ctx.fillStyle = bg; ctx.fillRect(0, 0, W, H);
  }
  _drawDaily() {
    const ctx = this.ctx, W = this.W, H = this.H, t = this._age;
    const set = this._dailySet;
    ctx.clearRect(0, 0, W, H);
    UI.scene(ctx, this.sprites['arena-2'], W, H, this._sceneHolders.daily, 'daily', 1.5);
    if (!set) { this.state = 'mode-select'; return; }

    const afterHeading = UI.heading(ctx, 'DAILY CHALLENGE', W, 12);
    ctx.textAlign = 'center'; ctx.textBaseline = 'top';
    ctx.font = `800 ${Math.min(14, W * 0.034)}px ${UI.THEME.font}`;
    ctx.fillStyle = UI.THEME.muted;
    ctx.fillText(`${set.emoji || '📖'} Today: ${set.theme}`, W / 2, afterHeading + 4);

    let y = afterHeading + 26;
    if (this._dailyGolden) {
      const gp = 0.65 + 0.35 * Math.sin(t * 0.09);
      ctx.font = `800 ${Math.min(12.5, W * 0.03)}px ${UI.THEME.font}`;
      ctx.fillStyle = `rgba(242,193,78,${gp})`;
      ctx.fillText('✨ Golden day — double rice ✨', W / 2, y);
      y += 20;
    }

    // Progress
    const prog = this.progress.getDailyCompleted() ? this._dailyWords.length : this._dailyBlended;
    const pct = this._dailyWords.length ? prog / this._dailyWords.length : 0;
    const barW = Math.min(W * 0.7, 320), barH = 12, barX = (W - barW) / 2;
    ctx.fillStyle = 'rgba(10,6,12,0.62)';
    ctx.strokeStyle = UI.THEME.stroke; ctx.lineWidth = 1;
    ctx.beginPath(); ctx.roundRect(barX, y, barW, barH, barH / 2); ctx.fill(); ctx.stroke();
    if (pct > 0) {
      const fill = ctx.createLinearGradient(barX, 0, barX + barW * pct, 0);
      fill.addColorStop(0, '#7CFF9B'); fill.addColorStop(1, UI.THEME.gold);
      ctx.fillStyle = fill;
      ctx.beginPath(); ctx.roundRect(barX, y, Math.max(barH, barW * pct), barH, barH / 2); ctx.fill();
    }
    ctx.font = `800 10px ${UI.THEME.font}`;
    ctx.fillStyle = UI.THEME.muted;
    ctx.textBaseline = 'middle';
    ctx.fillText(`${prog} / ${this._dailyWords.length}`, W / 2, y + barH / 2 + 0.5);
    y += barH + 12;

    // Word list. Two columns when the set is long, so a six-word day does
    // not push the action button off the bottom on a short screen.
    const cols = this._dailyWords.length > 4 ? 2 : 1;
    const rows = Math.ceil(this._dailyWords.length / cols);
    const listW = Math.min(W - 40, 440);
    const colW = (listW - (cols - 1) * 8) / cols;
    const x0 = (W - listW) / 2;
    const wordH = Math.max(28, Math.min(38, (H * 0.34) / rows));
    this._dailyWords.forEach((w, i) => {
      const col = i % cols, row = Math.floor(i / cols);
      const wx = x0 + col * (colW + 8);
      const wy = y + row * (wordH + 5);
      const done = i < this._dailyBlended || this.progress.getDailyCompleted();
      const current = i === this._dailyIdx && !done;
      ctx.fillStyle = done ? 'rgba(124,255,155,0.13)'
                    : current ? UI.THEME.panelHot : UI.THEME.panel;
      ctx.strokeStyle = done ? 'rgba(124,255,155,0.5)'
                      : current ? UI.THEME.gold : UI.THEME.stroke;
      ctx.lineWidth = current ? 2 : 1;
      ctx.beginPath(); ctx.roundRect(wx, wy, colW, wordH, 10); ctx.fill(); ctx.stroke();
      ctx.textAlign = 'left'; ctx.textBaseline = 'middle';
      ctx.font = `700 ${Math.min(15, W * 0.035)}px "Andika", system-ui`;
      ctx.fillStyle = done ? '#A9F5BE' : current ? UI.THEME.gold : UI.THEME.locked;
      ctx.fillText(`${done ? '✓' : current ? '▶' : '·'}  ${(w.word || '?')}`,
                   wx + 12, wy + wordH / 2);
      ctx.globalAlpha = done ? 1 : 0.85;
      WordPictures.draw(ctx, w.word, w.hint, wx + colW - 19, wy + wordH / 2, wordH - 4);
      ctx.globalAlpha = 1;
    });
    y += rows * (wordH + 5) + 8;

    // Reward line, then the action — in that order, so the button is not
    // sitting on top of its own caption the way it used to.
    ctx.textAlign = 'center'; ctx.textBaseline = 'top';
    ctx.font = `700 ${Math.min(12, W * 0.029)}px ${UI.THEME.font}`;
    ctx.fillStyle = UI.THEME.muted;
    ctx.fillText(
      `${this.progress.getDailyStreak()} day streak · reward ${150 + this.progress.getDailyStreak() * 25} rice`,
      W / 2, y);
    y += 20;

    const completed = this.progress.getDailyCompleted()
                   || this._dailyBlended >= this._dailyWords.length;
    const btnW = Math.min(W * 0.62, 250), btnH = Math.min(46, H * 0.1);
    const btnRect = { x: (W - btnW) / 2, y: Math.min(y, H - 64 - btnH - 8), w: btnW, h: btnH };
    UI.card(ctx, btnRect, {
      label: completed ? 'Claim your reward'
           : this._dailyIdx < this._dailyWords.length ? (this._dailyRetry ? 'Try again' : 'Blend the next word') : 'All done',
      primary: true, labelSize: 15, chevron: !completed,
    });
    this._dailyActionRect = { ...btnRect, completed };

    this._drawBigBack(ctx, W, H);
    this._dailyBackRect = { x: W / 2 - 80, y: H - 52, w: 160, h: 46 };
  }
  _clickDaily(mx, my) {
    if (this._dailyBattle) return;
    if (this._dailyBackRect) {
      const r = this._dailyBackRect;
      if (mx >= r.x && mx <= r.x+r.w && my >= r.y && my <= r.y+r.h) {
        this.state = 'mode-select'; return;
      }
    }
    if (!this._dailyActionRect) return;
    const r = this._dailyActionRect;
    if (mx < r.x || mx > r.x+r.w || my < r.y || my > r.y+r.h) return;
    if (r.completed) {
      let earned = this.progress.completeDaily();
      if (earned > 0 && this._dailyGolden) { this.progress.addRiceGrains(earned); earned *= 2; }
      if (earned > 0) this._queueAchievementPopup({ emoji: this._dailyGolden ? '✨' : '🏆', name: this._dailyGolden ? 'GOLDEN Daily!' : 'Daily Complete!', desc:`+${earned} Rice Grains!` });
      this.state = 'mode-select';
    } else if (this._dailyIdx < (this._dailyWords || []).length) {
      const word = this._dailyWords[this._dailyIdx];
      if (!word) return;
      this._dailyBattle = new EndlessBattleEngine(
        this.canvas, document.getElementById('battleOverlay'),
        word, this.sprites, this.audio, this.W, this.H,
        (result) => {
          this._dailyBattle = null;
          if (result === 'cancel') return;
          const success = result === 'perfect' || result === 'good';
          this.progress.recordBlend(null, word.word, success, result === 'perfect');
          if (success) {
            this._dailyBlended++;
            this.progress.recordDailyWord();
            this._dailyIdx++;
          }
          this._dailyRetry = !success;
          if (this._dailyBlended >= this._dailyWords.length) {
            let earned = this.progress.completeDaily();
            if (earned > 0 && this._dailyGolden) { this.progress.addRiceGrains(earned); earned *= 2; }
            if (earned > 0) this._queueAchievementPopup({ emoji: this._dailyGolden ? '✨' : '🏆', name: this._dailyGolden ? 'GOLDEN Daily!' : 'Daily Complete!', desc:`+${earned} Rice Grains!` });
          }
        }, false, 0, true
      );
    }
  }
  // ── ACHIEVEMENTS ──────────────────────────────────────────────
  _updateAchievements() { this._drawAchievements(); }
  _drawAchievements() {
    const ctx = this.ctx, W = this.W, H = this.H;
    ctx.clearRect(0, 0, W, H);
    UI.scene(ctx, this.sprites['victory-golden-harvest'], W, H,
             this._sceneHolders.achievements, 'achievements', 1.55);
    UI.heading(ctx, 'ACHIEVEMENTS', W, 12);
    const unlocked = this.progress.data.achievements || [];
    ctx.textAlign = 'center'; ctx.textBaseline = 'top';
    ctx.font = `800 13px ${UI.THEME.font}`;
    ctx.fillStyle = UI.THEME.gold;
    ctx.fillText(`${unlocked.length} of ${ACHIEVEMENTS.length} unlocked`, W/2, 46);
    const cols = 2, rows = Math.ceil(ACHIEVEMENTS.length / cols);
    const cellW = (W - 24) / cols, cellH = Math.min(64, (H - 90) / 4.5);
    // The list stops above the Back button instead of running underneath it,
    // and it can now actually be scrolled — see _bindMenuScroll.
    const listTop = 62, listBottom = H - 64;
    const contentH = rows * (cellH + 6);
    this._scrollWindow(ctx, '_achScroll', listTop, listBottom, contentH, (scroll) => {
    ACHIEVEMENTS.forEach((ach, i) => {
      const col = i % cols, row = Math.floor(i / cols);
      const ax = 8 + col * (cellW + 8), ay = listTop + row * (cellH + 6) - scroll;
      if (ay + cellH < listTop || ay > listBottom) return;
      const isUnlocked = unlocked.includes(ach.id);
      const isNew = this.progress.data.newAchievements?.includes(ach.id);
      ctx.fillStyle = isNew ? 'rgba(74,48,20,0.92)'
                    : isUnlocked ? UI.THEME.panel : 'rgba(14,9,13,0.80)';
      ctx.strokeStyle = isNew ? UI.THEME.gold
                      : isUnlocked ? UI.THEME.stroke : 'rgba(255,255,255,0.10)';
      ctx.lineWidth = isNew ? 2 : 1;
      ctx.beginPath(); ctx.roundRect(ax, ay, cellW - 4, cellH, 10); ctx.fill(); ctx.stroke();
      // Locked rows still have to be readable; 0.45 alpha over art was not.
      ctx.globalAlpha = isUnlocked ? 1 : 0.72;
      // Medal frame (gold w/ ribbon when unlocked, grey padlock when locked)
      const medalSp = this.sprites[isUnlocked ? 'medal-unlocked' : 'medal-locked'];
      const medalSz = Math.min(40, cellH * 0.78);
      if (medalSp && medalSp.complete && medalSp.naturalWidth > 0) {
        ctx.drawImage(medalSp, ax + 6, ay + cellH/2 - medalSz/2, medalSz, medalSz);
        if (isUnlocked) {
          // achievement emoji sits on the medal disc
          ctx.font = `${Math.round(medalSz * 0.36)}px serif`;
          ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
          ctx.fillText(ach.emoji, ax + 6 + medalSz/2, ay + cellH/2 + medalSz * 0.13);
          ctx.textAlign = 'left';
        }
      } else {
        ctx.font = `${Math.min(22, cellH*0.38)}px serif`;
        ctx.textAlign = 'left'; ctx.textBaseline = 'middle';
        ctx.fillText(ach.emoji, ax + 8, ay + cellH/2);
      }
      ctx.textAlign = 'left'; ctx.textBaseline = 'middle';
      ctx.font = `bold ${Math.min(12,W*0.030)}px Arial, sans-serif`;
      ctx.fillStyle = isNew ? '#FFD700' : isUnlocked ? '#fff' : '#666';
      ctx.fillText(ach.name, ax + 52, ay + cellH*0.35);
      ctx.font = `${Math.min(10,W*0.025)}px Arial, sans-serif`;
      ctx.fillStyle = '#aaa';
      ctx.fillText(ach.desc, ax + 52, ay + cellH*0.65);
      ctx.globalAlpha = 1;
    });
    });
    this._drawBigBack(ctx, W, H);
    this._achBackRect = { x:W/2-80, y:H-52, w:160, h:46 };
  }
  // Big, thumb-friendly BACK button used by daily/achievements/scores
  _drawBigBack(ctx, W, H) {
    const bw = 160, bh = 44, bx = W / 2 - bw / 2, by = H - bh - 8;
    ctx.save();
    ctx.fillStyle = 'rgba(10,6,12,0.72)';
    ctx.strokeStyle = UI.THEME.stroke;
    ctx.lineWidth = 1;
    ctx.beginPath(); ctx.roundRect(bx, by, bw, bh, bh / 2); ctx.fill(); ctx.stroke();
    ctx.font = `800 16px ${UI.THEME.font}`;
    ctx.fillStyle = UI.THEME.rice;
    ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
    ctx.fillText('Back', W / 2, by + bh / 2 + 0.5);
    ctx.restore();
  }

  _clickAchievements(mx, my) {
    if (this._achBackRect) {
      const r = this._achBackRect;
      if (mx >= r.x && mx <= r.x+r.w && my >= r.y && my <= r.y+r.h) {
        this.progress.clearNewAchievements();
        this.state = 'mode-select';
      }
    }
  }
  // ── LEADERBOARD ──────────────────────────────────────────────
  _updateLeaderboard() { this._drawLeaderboard(); }
  _drawLeaderboard() {
    const ctx = this.ctx, W = this.W, H = this.H;
    ctx.clearRect(0, 0, W, H);
    UI.scene(ctx, this.sprites['arena-5'], W, H,
                 this._sceneHolders.leaderboard, 'leaderboard', 1.6);
    const afterHeading = UI.heading(ctx, 'RECORD BOOK', W, 12);
    ctx.textAlign = 'center'; ctx.textBaseline = 'top';
    ctx.font = `700 12px ${UI.THEME.font}`;
    ctx.fillStyle = UI.THEME.muted;
    ctx.fillText('Dino Dash runs on this device', W / 2, afterHeading + 4);

    const rows = this.progress.getRecordBook();

    // An empty book says so. It used to be padded with ten invented
    // strangers who all scored higher than the child — see getRecordBook.
    if (!rows.length) {
      const bw = Math.min(320, W - 64);
      const r = { x: (W - bw) / 2, y: afterHeading + 44, w: bw, h: 92 };
      ctx.fillStyle = UI.THEME.panel;
      ctx.strokeStyle = UI.THEME.stroke;
      ctx.lineWidth = 1;
      ctx.beginPath(); ctx.roundRect(r.x, r.y, r.w, r.h, 14); ctx.fill(); ctx.stroke();
      ctx.fillStyle = UI.THEME.rice;
      ctx.font = `900 ${Math.min(17, W * 0.04)}px ${UI.THEME.font}`;
      ctx.fillText('No runs yet', W / 2, r.y + 22);
      ctx.fillStyle = UI.THEME.muted;
      ctx.font = `700 ${Math.min(12.5, W * 0.03)}px ${UI.THEME.font}`;
      ctx.fillText('Play Dino Dash and the first page', W / 2, r.y + 48);
      ctx.fillText('of the book is yours.', W / 2, r.y + 66);
      this._drawBigBack(ctx, W, H);
      return;
    }

    const top = afterHeading + 30;
    const rowH = Math.min(38, (H - top - 62) / rows.length - 4);
    const medals = ['🥇', '🥈', '🥉'];
    rows.forEach((l, i) => {
      const ry = top + i * (rowH + 4);
      ctx.fillStyle = l.isBest ? 'rgba(74,48,20,0.92)'
                    : i < 3 ? UI.THEME.panelHot : UI.THEME.panel;
      ctx.strokeStyle = l.isBest ? UI.THEME.gold : UI.THEME.stroke;
      ctx.lineWidth = l.isBest ? 2 : 1;
      ctx.beginPath(); ctx.roundRect(10, ry, W - 20, rowH, 10); ctx.fill(); ctx.stroke();

      ctx.textAlign = 'left'; ctx.textBaseline = 'middle';
      ctx.font = `${Math.min(16, W * 0.038)}px serif`;
      ctx.fillText(i < 3 ? medals[i] : `${i + 1}.`, 16, ry + rowH / 2);
      ctx.font = `800 ${Math.min(14, W * 0.034)}px ${UI.THEME.font}`;
      ctx.fillStyle = l.isBest ? UI.THEME.gold : UI.THEME.rice;
      ctx.fillText(l.name, 46, ry + rowH / 2 - (l.at ? 6 : 0));
      if (l.at) {
        ctx.font = `700 10px ${UI.THEME.font}`;
        ctx.fillStyle = UI.THEME.muted;
        ctx.fillText(l.at, 46, ry + rowH / 2 + 8);
      }

      ctx.textAlign = 'right';
      ctx.font = `900 ${Math.min(14, W * 0.034)}px ${UI.THEME.font}`;
      ctx.fillStyle = l.isBest ? UI.THEME.gold : UI.THEME.rice;
      ctx.fillText(l.score.toLocaleString(), W - 14, ry + rowH / 2 - 7);
      ctx.font = `700 11px ${UI.THEME.font}`;
      ctx.fillStyle = UI.THEME.muted;
      ctx.fillText(`${l.dist}m`, W - 14, ry + rowH / 2 + 7);
    });
    this._drawBigBack(ctx, W, H);
  }
  // ── ACHIEVEMENT POPUP SYSTEM ──────────────────────────────────
  _tickAchievementPopup() {
    if (this.state === 'battle' || this.state === 'review' || this._dailyBattle) return;
    if (!this._achPopupQueue) this._achPopupQueue = [];

    // Poll progress tracker every frame so unlocks are never missed,
    // regardless of whether the queue already has items.
    const newIds = this.progress.getNewAchievements();
    if (newIds.length > 0) {
      this.progress.clearNewAchievements();
      for (const id of newIds) {
        const ach = ACHIEVEMENTS.find(a => a.id === id);
        if (ach) this._queueAchievementPopup(ach);
      }
    }

    if (this._achPopup) {
      this._achPopup.life -= 0.018;
      if (this._achPopup.life <= 0) {
        this._achPopup = null;
        if (this._achPopupQueue.length > 0) this._showNextPopup();
      }
    }
  }

  _queueAchievementPopup(ach) {
    if (!this._achPopupQueue) this._achPopupQueue = [];
    this._achPopupQueue.push({ ...ach, life: 1 });
    if (!this._achPopup) this._showNextPopup();
  }
  _showNextPopup() {
    if (!this._achPopupQueue || this._achPopupQueue.length === 0) return;
    this._achPopup = this._achPopupQueue.shift();
    this._achPopup.life = 1;
    if (this.audio) this.audio.sfxAchievement();
  }
  _drawAchievementPopup() {
    if (this.state === 'battle' || this.state === 'review' || this._dailyBattle) return;
    if (!this._achPopup) return;
    const p = this._achPopup;
    const ctx = this.ctx, W = this.W;
    const H = this.H;
    const alpha = Math.min(1, p.life > 0.8 ? (1-p.life)*5 : p.life < 0.3 ? p.life/0.3 : 1);
    // Slides up from the foot of the screen, not down from the top. It used
    // to land at y=10 in the middle — exactly where every screen puts its
    // heading — so an unlock hid the title of whatever the player was
    // looking at. Nothing important lives along the bottom edge.
    const popW = Math.min(W * 0.85, 320), popH = 58;
    const rise = p.life > 0.8 ? (1 - (1-p.life)*5) * 70 : 0;
    // Clear of the big Back button that several screens park at H-52.
    const popX = (W - popW) / 2, popY = H - popH - 72 + rise;
    ctx.save();
    ctx.globalAlpha = alpha;
    ctx.fillStyle = UI.THEME.panelHot;
    ctx.shadowColor = 'rgba(0,0,0,0.55)'; ctx.shadowBlur = 14;
    ctx.strokeStyle = UI.THEME.gold; ctx.lineWidth = 2;
    ctx.beginPath(); ctx.roundRect(popX, popY, popW, popH, 12); ctx.fill(); ctx.stroke();
    ctx.shadowBlur = 0;
    ctx.font = '25px serif'; ctx.textAlign = 'left'; ctx.textBaseline = 'middle';
    ctx.fillText(p.emoji || '🏆', popX + 12, popY + popH/2);
    ctx.font = `900 ${Math.min(13.5, W*0.032)}px ${UI.THEME.font}`;
    ctx.fillStyle = UI.THEME.gold;
    ctx.fillText(p.name || 'Achievement!', popX + 48, popY + popH*0.34);
    ctx.font = `700 ${Math.min(11,W*0.027)}px ${UI.THEME.font}`;
    ctx.fillStyle = UI.THEME.muted;
    ctx.fillText(p.desc || '', popX + 48, popY + popH*0.68);
    ctx.textAlign = 'right';
    ctx.font = `800 10px ${UI.THEME.font}`;
    ctx.fillStyle = UI.THEME.goldDim;
    ctx.fillText('★ UNLOCKED', popX + popW - 10, popY + 12);
    ctx.restore();
  }
}
// ─────────────────────────────────────────────────────────────
// GLOBAL INIT & NAVIGATION
// ─────────────────────────────────────────────────────────────
let _slashGameInstance = null;
// Override the function defined in game.js
/**
 * Enter the game.
 *
 * `opts.straightToPlay` drops the player into the stage they are up to
 * instead of the mode picker. That is what PLAY does, and it is the single
 * biggest lever on whether a shared link turns into a session: measured
 * before this, opening the game took 18.5 seconds and four taps across four
 * menus before anything was playable. The mode picker is still one tap away
 * for everything else.
 */
function launchSlashGame(opts = {}) {
  document.querySelectorAll('.screen').forEach(s => s.classList.remove('active'));
  document.getElementById('slashScreen').classList.add('active');
  if (!_slashGameInstance) {
    _slashGameInstance = new SlashGame('slashCanvas', 'battleOverlay');
  } else {
    _slashGameInstance.state = 'mode-select';
    _slashGameInstance.overlay.classList.add('hidden');
    _slashGameInstance.overlay.innerHTML = '';
  }
  const g = _slashGameInstance;
  if (!opts.straightToPlay && !opts.stage) return;

  // Assets stream in behind the loading screen; wait for the gate rather than
  // launching into a stage whose sprites have not arrived.
  const go = () => {
    if (!g._spritesReady || !g._sheetsReady) { setTimeout(go, 60); return; }
    const total = PHONICS_DATA.stageList.length;
    const wanted = Number(opts.stage) || g.progress.nextStageId(total);
    const valid = Number.isInteger(wanted) && wanted >= 1 && wanted <= total;
    if (opts.stage && valid && !g.progress.isUnlocked(wanted)) {
      // Someone shared this stage. Let them play it without granting it.
      g._launchStage(wanted, { preview: true });
      return;
    }
    g._launchStage(valid ? wanted : g.progress.nextStageId(total), { directPlay: !!opts.straightToPlay });
  };
  go();
}

/**
 * Deep links: ?s=12 opens that stage directly. A share is only worth sending
 * if the person receiving it lands on the thing being shared.
 */
function _slashDeepLink() {
  try {
    const p = new URLSearchParams(location.search);
    const s = p.get('s') || p.get('stage');
    if (!s) return null;
    const id = Number(s);
    return Number.isInteger(id) && id >= 1 ? id : null;
  } catch (_) { return null; }
}
function exitSlash() {
  Input.leaveFullscreen();
  if (_slashGameInstance) {
    _slashGameInstance.exit();
    _slashGameInstance = null;
  }
  document.querySelectorAll('.screen').forEach(s => s.classList.remove('active'));
  document.getElementById('modeChooser').classList.add('active');
}
// Escape / P → pause/resume during gameplay; Q → quit-to-map while paused
document.addEventListener('keydown', (e) => {
  const slashActive = document.getElementById('slashScreen')?.classList.contains('active');
  if (!slashActive || !_slashGameInstance || _slashGameInstance._campaignCard.open) return;
  const s = _slashGameInstance.state;
  if (e.key.toLowerCase() === 'p' && s === 'battle' && !e.repeat) {
    _slashGameInstance.battle?._togglePause();
    return;
  }
  if (e.key === 'Escape' && !e.repeat) {
    if (s === 'stage-select') {
      _slashGameInstance.state = 'world-map';
    } else if (s === 'menu' || s === 'world-map') {
      exitSlash();
    } else if (s === 'runner' && _slashGameInstance.runner) {
      _slashGameInstance.runner._togglePause();
    } else if (s === 'battle' && _slashGameInstance.battle) {
      _slashGameInstance.battle._togglePause();
    } else if (s === 'review' && _slashGameInstance.review) {
      _slashGameInstance.review._togglePause();
    } else if (s === 'endless-runner' && _slashGameInstance.endlessRunner) {
      // Same key, same pause, in every mode (Endless had only its button).
      _slashGameInstance.endlessRunner._togglePause();
    } else if (s === 'endless-battle' && _slashGameInstance.endlessBattle && !e.repeat) {
      _slashGameInstance.endlessBattle._togglePause();
    }
  }
  // Q while paused → quit to world map
  if (e.key === 'q' || e.key === 'Q') {
    if (s === 'runner' && _slashGameInstance.runner?._paused) {
      _slashGameInstance.runner.destroy();
      _slashGameInstance._hideDpad();
      _slashGameInstance._hidePauseBtn();
      _slashGameInstance.audio.stopMusic();
      _slashGameInstance.runner = null;
      _slashGameInstance.state = 'world-map';
    } else if (s === 'battle' && _slashGameInstance.battle?._paused) {
      _slashGameInstance.battle.destroy();
      _slashGameInstance.overlay.classList.remove('active');
      _slashGameInstance.overlay.classList.add('hidden');
      _slashGameInstance._hidePauseBtn();
      _slashGameInstance.audio.stopMusic();
      _slashGameInstance.battle = null;
      _slashGameInstance.state = 'world-map';
    } else if (s === 'review' && _slashGameInstance.review?._paused) {
      _slashGameInstance._quitReview();
    }
  }
});
