'use strict';
// === CHANGE LOG ===
// Step 2 (Phonics & Battle System): added weak-phoneme tracking so
// battle word selection can adapt to learner needs over time.
// ============================================================
// PROGRESS TRACKER — js/progressTracker.js
// All player progress, shop, achievements, daily challenges.
// ============================================================

// ── SHOP CATALOG ─────────────────────────────────────────────
const SHOP_ITEMS = {
  swords: [
    { id:'sword-jade', name:'Jade Moon', emoji:'🌙', desc:'Clear World 2', clear:10, colour:'#48f4cf' },
    { id:'sword-solar', name:'Sunburst', emoji:'🌅', desc:'Clear World 6', clear:30, colour:'#ff8b38' },
    { id:'sword-basic',   name:'Rice Stalk',    price:0,    emoji:'🌾', desc:'For looks only' },
    { id:'sword-golden',  name:'Golden Grain',  price:300,  emoji:'⚔️', desc:'For looks only' },
    { id:'sword-fire',    name:'Flame Fang',    price:600,  emoji:'🔥', desc:'For looks only' },
    { id:'sword-ice',     name:'Frost Slash',   price:600,  emoji:'❄️', desc:'For looks only' },
    { id:'sword-thunder', name:'Thunder Claw',  price:1000, emoji:'⚡', desc:'For looks only' },
    { id:'sword-rainbow', name:'Rainbow Blade', price:1500, emoji:'🌈', desc:'For looks only' },
  ],
  hats: [
    { id:'hat-sakura', name:'Petal Cape', emoji:'🌸', desc:'Win 1 sky trail', trails:1, colour:'#ff89b4' },
    { id:'hat-night', name:'Night Cape', emoji:'🌌', desc:'Win 3 sky trails', trails:3, colour:'#837aff' },
    { id:'hat-none',      name:'No Hat',        price:0,    emoji:'😐', desc:'Classic samurai look' },
    { id:'hat-ninja',     name:'Ninja Wrap',    price:200,  emoji:'🥷', desc:'Stealthy rice ninja' },
    { id:'hat-crown',     name:'Rice Crown',    price:500,  emoji:'👑', desc:'Royally riced out' },
    { id:'hat-mushroom',  name:'Mush Hat',      price:400,  emoji:'🍄', desc:'Extra bounce power!' },
    { id:'hat-star',      name:'Star Hat',      price:800,  emoji:'⭐', desc:'Born to shine' },
  ],
  companions: [
    { id:'comp-none',     name:'Solo Run',      price:0,    emoji:'🏃', desc:'Just you and the blade' },
    { id:'comp-baby-rex', name:'Baby Rex',      price:400,  emoji:'🦖', desc:'Starts Endless Run with a shield' },
    { id:'comp-duck',     name:'Ducky',         price:300,  emoji:'🦆', desc:'For looks only' },
    { id:'comp-koi',      name:'Koi Fish',      price:500,  emoji:'🐠', desc:'For looks only' },
    { id:'comp-panda',    name:'Rice Panda',    price:700,  emoji:'🐼', desc:'For looks only' },
  ],
  powerups: [
    { id:'pu-magnet',     name:'Rice Magnet',   price:80,  emoji:'🧲', desc:'Attract grains for 10s', consumable:true },
    { id:'pu-timeslow',   name:'Sushi Slow',    price:100, emoji:'🍣', desc:'Slow-mo for easy blending', consumable:true },
    { id:'pu-dbljump',    name:'Ninja Scroll',  price:90,  emoji:'📜', desc:'Double-jump for 15s', consumable:true },
    { id:'pu-shield',     name:'Rice Shield',   price:70,  emoji:'🛡️', desc:'Block the next hit free', consumable:true },
  ],
};

// ── ACHIEVEMENTS ─────────────────────────────────────────────
const ACHIEVEMENTS = [
  { id:'first-blend',   name:'First Win!',        desc:'Get your first answer right',             emoji:'⚔️' },
  { id:'combo-5',       name:'Combo Starter',      desc:'Hit a 5-combo streak',                       emoji:'🔥' },
  { id:'combo-10',      name:'Combo Warrior',      desc:'Hit a 10-combo streak',                      emoji:'💥' },
  { id:'combo-20',      name:'Combo Legend',       desc:'Hit a 20-combo streak',                      emoji:'🌟' },
  { id:'dist-100',      name:'First Sprint',       desc:'Run 100m in endless mode',                   emoji:'🏃' },
  { id:'dist-500',      name:'Long Runner',        desc:'Run 500m in endless mode',                   emoji:'🗺️' },
  { id:'dist-1000',     name:'Marathon Riku',      desc:'Run 1000m in endless mode',                  emoji:'🏅' },
  { id:'dist-2000',     name:'Endless Legend',     desc:'Run 2000m in endless mode',                  emoji:'🏆' },
  { id:'daily-done',    name:'Daily Warrior',      desc:'Complete a daily challenge',                 emoji:'📅' },
  { id:'daily-streak3', name:'3-Day Streak',       desc:'Complete daily challenges 3 days in a row',  emoji:'🔗' },
  { id:'daily-streak7', name:'Week Warrior',       desc:'7-day daily challenge streak',               emoji:'🌠' },
  { id:'shop-buy1',     name:'First Purchase',     desc:'Buy something from the shop',                emoji:'🏪' },
  { id:'words-50',      name:'Word Apprentice',    desc:'Blend 50 words total',                       emoji:'📚' },
  { id:'words-200',     name:'Word Master',        desc:'Blend 200 words total',                      emoji:'🧙' },
  { id:'perfect-10',    name:'Perfect 10',         desc:'Get 10 perfect blends in one run',           emoji:'💯' },
  { id:'all-stages',    name:'Dino Slayer',        desc:'Complete all 30 campaign stages',            emoji:'🦕' },
  { id:'ricegrain-500', name:'Rice Baron',         desc:'Collect 500 rice grains total',              emoji:'🌾' },
  { id:'slip-recover',  name:'Oof Recovery',       desc:'Miss a blend but keep running anyway',       emoji:'😅' },
];

// ── FAKE LEADERBOARD ─────────────────────────────────────────
// The leaderboard used to be ten invented strangers, every one of them
// scoring above any child who had just started, on a screen captioned
// "scores on this device". Two problems, and the smaller one is that the
// caption was a lie: the larger is that it manufactured social comparison
// against people who do not exist, for an audience of five-year-olds. It
// is gone. What follows keeps the runs that actually happened, on this
// device, and says so honestly when there are none yet.
// (tests/engagement.test.js asserts the old names appear nowhere in this
// file, so do not name them here either.)

/** How many runs the record book keeps. Enough for a household, not a feed. */
const RECORD_BOOK_SIZE = 10;


// ─────────────────────────────────────────────────────────────
// PROGRESS TRACKER CLASS
// ─────────────────────────────────────────────────────────────
// Keep cosmetics behind the character so they never cover the face or note.
window.TrailGear = {
  blade(gear) {
    return SHOP_ITEMS.swords.find(i => i.id === gear?.sword)?.colour;
  },
  cape(ctx, gear, x, feet, size, facing, age) {
    const colour = SHOP_ITEMS.hats.find(i => i.id === gear?.hat)?.colour;
    if (!colour) return;
    const wave = window.REDUCED_MOTION ? 0 : .08 * Math.sin(age * .14);
    ctx.save();
    ctx.translate(x, feet);
    ctx.scale(size * facing, size);
    ctx.fillStyle = colour;
    ctx.strokeStyle = '#3f2739';
    ctx.lineWidth = .035;
    ctx.beginPath();
    ctx.moveTo(-.18, -.61);
    ctx.bezierCurveTo(-.52, -.6, -.62, -.25 + wave, -1.02, -.38 + wave);
    ctx.lineTo(-.89, -.21 + wave);
    ctx.lineTo(-.99, -.13 + wave);
    ctx.quadraticCurveTo(-.61, .02, -.2, -.2);
    ctx.closePath();
    ctx.fill(); ctx.stroke();
    ctx.fillStyle = '#fff4ba';
    ctx.beginPath();
    ctx.arc(-.68, -.26 + wave * .6, .05, 0, Math.PI * 2); ctx.fill();
    ctx.restore();
  },
};

class ProgressTracker {
  constructor() {
    this._key = 'samurice_progress_v3';
    this._load();
    this._checkDailyReset();
    this._checkLoginStreak();
  }

  _load() {
    try {
      const raw = localStorage.getItem(this._key);
      this.data = raw ? JSON.parse(raw) : this._fresh();
    } catch { this.data = this._fresh(); }
    this._migrate();
  }

  _save() {
    try { localStorage.setItem(this._key, JSON.stringify(this.data)); } catch {}
  }

  _fresh() {
    return {
      version: 3,
      riceGrains: 0,
      totalRiceGrainsEver: 0,
      endlessHighScore: 0,
      endlessBestDist: 0,
      endlessTotalRuns: 0,
      stages: {
        1: this._freshStage(true),
        2: this._freshStage(false),
        3: this._freshStage(false),
        4: this._freshStage(false),
        5: this._freshStage(false),
        6: this._freshStage(false),
      },
      totalWordsBlended: 0,
      totalPerfectBlends: 0,
      ownedItems: ['sword-basic','hat-none','comp-none'],
      equippedSword: 'sword-basic',
      equippedHat: 'hat-none',
      equippedComp: 'comp-none',
      inventoryPowerups: {},
      achievements: [],
      newAchievements: [],
      lastDailyDate: null,
      dailyCompleted: false,
      dailyProgress: 0,
      dailyStreak: 0,
      lastLoginDate: null,
      loginStreak: 0,
      loginRewardClaimed: false,
      bestCombo: 0,
      totalRunDistance: 0,
      weakPhonemesByStage: {},
    };
  }

  _freshStage(unlocked = true) {
    return {
      unlocked, stars: 0, bestScore: 0, attempts: 0,
      totalBlends: 0, correctBlends: 0,
      wordsMastered: [], wordsAttempted: {}, coinsCollected: 0, completedAt: null,
      mastery: { noHit: false, speedClear: false, bestClearSec: null },
    };
  }

  _migrate() {
    if (!this.data.version || this.data.version < 3) {
      const fresh = this._fresh();
      if (this.data.stages) fresh.stages = this.data.stages;
      if (this.data.ricePoints) fresh.riceGrains = this.data.ricePoints;
      if (this.data.totalWordsBlended) fresh.totalWordsBlended = this.data.totalWordsBlended;
      this.data = fresh;
      this._save();
    }
    const d = this.data;
    if (!d.ownedItems) d.ownedItems = ['sword-basic','hat-none','comp-none'];
    if (!d.achievements) d.achievements = [];
    if (!d.newAchievements) d.newAchievements = [];
    if (!d.inventoryPowerups) d.inventoryPowerups = {};
    const retired = d.inventoryPowerups['pu-autoblend'];
    if (Number.isInteger(retired) && retired > 0) {
      d.riceGrains = (d.riceGrains || 0) + 120 * retired;
      delete d.inventoryPowerups['pu-autoblend'];
      this._save();
    }
    if (typeof d.dailyStreak !== 'number') d.dailyStreak = 0;
    if (typeof d.loginStreak !== 'number') d.loginStreak = 0;
    if (typeof d.bestCombo !== 'number') d.bestCombo = 0;
    if (typeof d.totalRunDistance !== 'number') d.totalRunDistance = 0;
    if (typeof d.totalPerfectBlends !== 'number') d.totalPerfectBlends = 0;
    if (!d.weakPhonemesByStage || typeof d.weakPhonemesByStage !== 'object') d.weakPhonemesByStage = {};
    this._splitDinoDashRecords(d);
    Object.keys(d.stages || {}).forEach(id => {
      const st = d.stages[id] || (d.stages[id] = this._freshStage(false));
      if (!st.mastery || typeof st.mastery !== 'object') st.mastery = { noHit:false, speedClear:false, bestClearSec:null };
      if (typeof st.mastery.noHit !== 'boolean') st.mastery.noHit = false;
      if (typeof st.mastery.speedClear !== 'boolean') st.mastery.speedClear = false;
      if (typeof st.mastery.bestClearSec !== 'number') st.mastery.bestClearSec = null;
    });
  }

  _checkDailyReset() {
    const today = this._dateStr();
    if (this.data.lastDailyDate !== today) {
      if (this.data.dailyCompleted && this.data.lastDailyDate) {
        this.data.dailyStreak++;
        if (this.data.dailyStreak >= 3) this.unlock('daily-streak3');
        if (this.data.dailyStreak >= 7) this.unlock('daily-streak7');
      } else if (this.data.lastDailyDate) {
        this.data.dailyStreak = 0;
      }
      this.data.lastDailyDate = today;
      this.data.dailyCompleted = false;
      this.data.dailyProgress = 0;
      this._save();
    }
  }

  /**
   * A missed day never breaks a streak, and it costs nothing to be
   * forgiven.
   *
   * The game used to sell a "Streak Shield" for 75 rice — protection
   * against a loss, which is only worth buying if the child is afraid of
   * the loss. That is loss aversion pointed at a five-year-old, and the
   * item had no value beyond the anxiety it relieved. The grace is now
   * automatic: skip a day and the streak carries on, with no button to
   * find and no currency to spend.
   *
   * Two missed days in a row still resets it. The streak has to mean
   * something or it is just a counter, and one free day is enough to cover
   * the reason a small child misses a day — which is almost never a
   * decision they made.
   */
  _checkLoginStreak() {
    const today = this._dateStr();
    if (this.data.lastLoginDate === today) return;

    const previous = this.data.lastLoginDate;
    if (!previous) {
      this.data.loginStreak = 1;
    } else if (previous === this._dateStr(-1) || previous === this._dateStr(-2)) {
      this.data.loginStreak = this.data.loginStreak + 1;
    } else {
      this.data.loginStreak = 1;
    }
    this.data.lastLoginDate = today;
    this.data.loginRewardClaimed = false;
    this._save();
  }

  _dateStr(offsetDays = 0) {
    const d = new Date();
    d.setDate(d.getDate() + offsetDays);
    return d.toISOString().slice(0, 10);
  }


  shouldShowTutorial() { return !this.data.tutorialCompleted; }
  markTutorialComplete() { this.data.tutorialCompleted = true; this._save(); }

  // ── Currency ─────────────────────────────────────────────────
  getRiceGrains()      { return this.data.riceGrains || 0; }
  getRicePoints()      { return this.getRiceGrains(); }
  addRiceGrains(n)     {
    this.data.riceGrains = (this.data.riceGrains || 0) + n;
    this.data.totalRiceGrainsEver = (this.data.totalRiceGrainsEver || 0) + n;
    if (this.data.totalRiceGrainsEver >= 500) this.unlock('ricegrain-500');
    this._save();
  }
  addRicePoints(n)     { this.addRiceGrains(n); }
  spendRiceGrains(n)   {
    if ((this.data.riceGrains || 0) < n) return false;
    this.data.riceGrains -= n; this._save(); return true;
  }

  // ── Shop ─────────────────────────────────────────────────────
  canAfford(price)  { return this.getRiceGrains() >= price; }
  ownsItem(itemId) {
    const item = SHOP_ITEMS.swords.find(i => i.id === itemId) || SHOP_ITEMS.hats.find(i => i.id === itemId);
    if (item?.clear) return !!this.getStage(item.clear).completedAt;
    if (item?.trails) return Object.keys(this.data.skyTrails || {}).length >= item.trails;
    return this.data.ownedItems.includes(itemId);
  }

  recordSkyTrail(id) {
    if (!this.getStage(id).completedAt || id % 5 !== 1) return false;
    this.data.skyTrails ||= {};
    if (this.data.skyTrails[id]) return false;
    this.data.skyTrails[id] = true;
    this._save();
    return true;
  }

  // This practice signal is separate from the parent-facing attainment data.
  recordSoundPractice(key, correct) {
    if (!key) return;
    const scores = this.data.soundPractice ||= {};
    scores[key] = Math.min(5, Math.max(0, (scores[key] || 0) + (correct ? -1 : 2)));
    this._save();
  }

  soundPriority(key) { return this.data.soundPractice?.[key] || 0; }


  buyItem(itemId) {
    const allItems = [
      ...SHOP_ITEMS.swords, ...SHOP_ITEMS.hats,
      ...SHOP_ITEMS.companions, ...SHOP_ITEMS.powerups,
    ];
    const item = allItems.find(i => i.id === itemId);
    if (!item || item.clear || item.trails) return false;
    if (item.consumable) {
      if (!this.spendRiceGrains(item.price)) return false;
      this.data.inventoryPowerups[itemId] = (this.data.inventoryPowerups[itemId] || 0) + 1;
      this._save(); this.unlock('shop-buy1'); return true;
    }
    if (this.ownsItem(itemId)) return false;
    if (!this.spendRiceGrains(item.price)) return false;
    this.data.ownedItems.push(itemId);
    this._save(); this.unlock('shop-buy1'); return true;
  }

  getPowerupCount(id) { return this.data.inventoryPowerups[id] || 0; }
  usePowerup(id) {
    if (!this.data.inventoryPowerups[id]) return false;
    this.data.inventoryPowerups[id]--;
    if (this.data.inventoryPowerups[id] <= 0) delete this.data.inventoryPowerups[id];
    this._save(); return true;
  }

  equip(type, itemId) {
    if (!this.ownsItem(itemId)) return;
    if (type === 'sword') this.data.equippedSword = itemId;
    if (type === 'hat')   this.data.equippedHat   = itemId;
    if (type === 'comp')  this.data.equippedComp  = itemId;
    this._save();
  }

  getEquipped() {
    return {
      sword: this.data.equippedSword || 'sword-basic',
      hat:   this.data.equippedHat   || 'hat-none',
      comp:  this.data.equippedComp  || 'comp-none',
    };
  }


  // Resolve equipped item effects into concrete gameplay modifiers.
  getEquippedEffects() {
    const eq = this.getEquipped();

    const swordDamageMult = {
      'sword-basic': 1.0,
      'sword-golden': 1.08,
      'sword-fire': 1.14,
      'sword-ice': 1.14,
      'sword-thunder': 1.2,
      'sword-rainbow': 1.28,
    }[eq.sword] || 1.0;

    const companionEffects = {
      'comp-none':      { starterShield: false, battleMercy: 0, comboBonus: 0 },
      'comp-baby-rex':  { starterShield: true,  battleMercy: 0, comboBonus: 0 },
      'comp-duck':      { starterShield: false, battleMercy: 0, comboBonus: 0.05 },
      'comp-koi':       { starterShield: false, battleMercy: 1, comboBonus: 0 },
      'comp-panda':     { starterShield: false, battleMercy: 2, comboBonus: 0 },
    }[eq.comp] || { starterShield:false, battleMercy:0, comboBonus:0 };

    return {
      swordDamageMult,
      // Hat-mushroom grants permanent double-jump in runner modes.
      runnerDoubleJump: eq.hat === 'hat-mushroom',
      ...companionEffects,
    };
  }

  // ── Dino Dash ────────────────────────────────────────────────
  // Its own records. Dino Dash used to file each game as an Endless run
  // with dist = score × 10, so 50 pipes read as a 500m Endless best and
  // its scores were ranked against Endless points in one record book.
  _dinoDash() {
    const d = this.data;
    if (!d.dinoDash || typeof d.dinoDash !== 'object') d.dinoDash = { best: { classic: 0, daily: 0 }, runs: [] };
    if (!d.dinoDash.best) d.dinoDash.best = { classic: 0, daily: 0 };
    if (!Array.isArray(d.dinoDash.runs)) d.dinoDash.runs = [];
    return d.dinoDash;
  }

  recordDinoDashRun(score, mode = 'classic') {
    const dd = this._dinoDash();
    const m = ['daily', 'sound'].includes(mode) ? mode : 'classic';
    score = Math.max(0, Math.round(score || 0));
    const isBest = score > (dd.best[m] || 0);
    if (isBest) dd.best[m] = score;
    if (score > 0) {
      dd.runs.push({ score, mode: m, at: new Date().toISOString().slice(0, 10) });
      dd.runs.sort((a, b) => b.score - a.score);
      const counts = new Map();
      dd.runs = dd.runs.filter(r => {
        const count = (counts.get(r.mode) || 0) + 1;
        counts.set(r.mode, count);
        return count <= RECORD_BOOK_SIZE;
      });
    }
    this._save();
    return isBest;
  }

  getDinoDashBest(mode = 'classic') { return this._dinoDash().best[['daily', 'sound'].includes(mode) ? mode : 'classic'] || 0; }

  /**
   * One-time repair of saves from before the split: move Dino Dash games
   * out of the Endless record book (they are the entries with
   * dist === score × 10 and no combo, which an Endless run cannot produce:
   * its score is ~30 points per metre) and undo what they inflated.
   * Achievements already earned are kept.
   */
  _splitDinoDashRecords(d) {
    if (d.recordsSplitV1) return;
    d.recordsSplitV1 = true;
    if (!Array.isArray(d.runLog) || !d.runLog.length) return;
    const isDash = r => (r.combo || 0) === 0 && r.score > 0 && r.dist === r.score * 10;
    const dash = d.runLog.filter(isDash);
    if (!dash.length) return;
    const endless = d.runLog.filter(r => !isDash(r));
    const dd = this._dinoDash();
    for (const r of dash) {
      dd.runs.push({ score: r.score, mode: 'classic', at: r.at });
      dd.best.classic = Math.max(dd.best.classic || 0, r.score);
    }
    d.runLog = endless;
    const maxDist = Math.max(0, ...endless.map(r => r.dist || 0));
    const maxScore = Math.max(0, ...endless.map(r => r.score || 0));
    if (dash.some(r => r.dist === d.endlessBestDist) && d.endlessBestDist > maxDist) d.endlessBestDist = maxDist;
    if (dash.some(r => r.score === d.endlessHighScore) && d.endlessHighScore > maxScore) d.endlessHighScore = maxScore;
    d.totalRunDistance = Math.max(0, (d.totalRunDistance || 0) - dash.reduce((n, r) => n + r.dist, 0));
    d.endlessTotalRuns = Math.max(endless.length, (d.endlessTotalRuns || 0) - dash.length);
    this._save();
  }

  // ── Endless mode ─────────────────────────────────────────────
  getEndlessHighScore() { return this.data.endlessHighScore || 0; }
  getEndlessBestDist()  { return this.data.endlessBestDist  || 0; }

  recordEndlessRun(score, dist, combo) {
    this.data.endlessTotalRuns = (this.data.endlessTotalRuns || 0) + 1;
    // The record book is built from real runs. Only runs that got somewhere
    // are kept, so an accidental tap does not fill the page with zeroes.
    if (dist > 0 || score > 0) {
      if (!Array.isArray(this.data.runLog)) this.data.runLog = [];
      this.data.runLog.push({
        name: this.getPlayerName() || 'Player',
        score: Math.round(score), dist: Math.round(dist),
        combo: Math.round(combo || 0),
        at: new Date().toISOString().slice(0, 10),
      });
      // Keep a little more than is shown, so a personal best is not lost to
      // a run of bad games, but never let this grow without bound.
      this.data.runLog.sort((a, b) => b.score - a.score);
      this.data.runLog.length = Math.min(this.data.runLog.length, RECORD_BOOK_SIZE * 2);
    }
    if (score > (this.data.endlessHighScore || 0)) this.data.endlessHighScore = score;
    if (dist  > (this.data.endlessBestDist  || 0)) this.data.endlessBestDist  = dist;
    if (combo > (this.data.bestCombo        || 0)) this.data.bestCombo        = combo;
    this.data.totalRunDistance = (this.data.totalRunDistance || 0) + dist;
    if (dist >= 100)  this.unlock('dist-100');
    if (dist >= 500)  this.unlock('dist-500');
    if (dist >= 1000) this.unlock('dist-1000');
    if (dist >= 2000) this.unlock('dist-2000');
    if (combo >= 5)   this.unlock('combo-5');
    if (combo >= 10)  this.unlock('combo-10');
    if (combo >= 20)  this.unlock('combo-20');
    this._save();
  }

  // ── Blend stats ───────────────────────────────────────────────
  recordBlend(stageId, word, success, isPerfect = false, phonemes = [], evidence = {}) {
    if (stageId && this.data.stages[stageId]) {
      const s = this.data.stages[stageId];
      s.totalBlends++;
      if (!s.wordsAttempted[word]) s.wordsAttempted[word] = { correct:0, wrong:0 };
      if (success) {
        s.correctBlends++;
        s.wordsAttempted[word].correct++;
        if (evidence.independent ?? isPerfect) {
          s.wordsAttempted[word].independent = (s.wordsAttempted[word].independent || 0) + 1;
        }
        if (s.wordsAttempted[word].independent >= 2 && !s.wordsMastered.includes(word)) {
          s.wordsMastered.push(word);
        }
      } else {
        s.wordsAttempted[word].wrong++;
        this.unlock('slip-recover');
      }
      this.data.stages[stageId] = s;
    }

    // Attempts per phoneme, across every stage.
    //
    // The weak-phoneme score below only moves when something goes wrong, so
    // a sound that has never been practised and a sound that has been
    // mastered both score zero. The parent dashboard was reading that as
    // "mastered" and colouring letters green that the child had never once
    // been asked about. Counting attempts is what tells those two apart.
    if (!this.data.phonemeStats) this.data.phonemeStats = {};
    (success && evidence.independent === false ? [] : phonemes || []).forEach((ph) => {
      const k = String(ph || '').toLowerCase();
      if (!k) return;
      const e = this.data.phonemeStats[k] || (this.data.phonemeStats[k] = { n: 0, wrong: 0 });
      e.n++;
      if (!success) e.wrong++;
    });

    // Track weak phonemes for adaptive battle word selection.
    if (stageId) {
      const key = String(stageId);
      if (!this.data.weakPhonemesByStage[key]) this.data.weakPhonemesByStage[key] = {};
      const weak = this.data.weakPhonemesByStage[key];
      (phonemes || []).forEach((ph) => {
        const phKey = String(ph || '').toLowerCase();
        if (!phKey) return;
        const cur = weak[phKey] || 0;
        weak[phKey] = success ? Math.max(0, cur - 1) : Math.min(12, cur + 2);
      });
    }

    if (success) {
      this.data.totalWordsBlended = (this.data.totalWordsBlended || 0) + 1;
      if (isPerfect) this.data.totalPerfectBlends = (this.data.totalPerfectBlends || 0) + 1;
      if (this.data.totalWordsBlended >= 1)   this.unlock('first-blend');
      if (this.data.totalWordsBlended >= 50)  this.unlock('words-50');
      if (this.data.totalWordsBlended >= 200) this.unlock('words-200');
    }
    this._save();
  }

  recordPerfectBlends(count) { if (count >= 10) this.unlock('perfect-10'); }

  /**
   * How often each sound has actually come up, and how often it was missed.
   * `{ ph: { n, wrong } }`. A sound with no entry has never been asked.
   */
  getPhonemeStats() { return { ...(this.data.phonemeStats || {}) }; }

  getWeakPhonemes(stageId) {
    const key = String(stageId || '');
    return { ...(this.data.weakPhonemesByStage?.[key] || {}) };
  }


  // ── Daily ─────────────────────────────────────────────────────
  getDailyProgress()  { return this.data.dailyProgress || 0; }
  getDailyCompleted() { return !!this.data.dailyCompleted; }
  getDailyStreak()    { return this.data.dailyStreak    || 0; }

  recordDailyWord() {
    this.data.dailyProgress = (this.data.dailyProgress || 0) + 1;
    this._save();
  }

  completeDaily() {
    if (!this.data.dailyCompleted) {
      this.data.dailyCompleted = true;
      const grains = 150 + this.data.dailyStreak * 25;
      this.addRiceGrains(grains);
      this.unlock('daily-done');
      this._save();
      return grains;
    }
    return 0;
  }

  // ── Achievements ─────────────────────────────────────────────
  unlock(id) {
    if (this.data.achievements.includes(id)) return false;
    this.data.achievements.push(id);
    this.data.newAchievements.push(id);
    this._save(); return true;
  }

  hasAchievement(id)     { return this.data.achievements.includes(id); }
  getNewAchievements()   { return [...(this.data.newAchievements || [])]; }
  clearNewAchievements() { this.data.newAchievements = []; this._save(); }

  // ── Campaign stages ───────────────────────────────────────────
  getStage(id)     { return this.data.stages[id] || this._freshStage(false); }
  isUnlocked(id)   { return this.getStage(id).unlocked; }
  unlockStage(id)  {
    if (!this.data.stages[id]) this.data.stages[id] = this._freshStage(false);
    this.data.stages[id].unlocked = true;
    this._save();
  }

  completeStage(stageId, score, run = null) {
    const s = this.getStage(stageId);
    s.attempts++; s.bestScore = Math.max(s.bestScore, score); s.completedAt = Date.now();
    const acc = run ? run.accuracy : (s.totalBlends ? s.correctBlends / s.totalBlends : 0);
    const trail = !run || (run.finished && run.coinShare >= 1 / 3);
    const earned = acc >= 0.9 && trail ? 3 : acc >= 0.7 ? 2 : run || acc >= 0.5 ? 1 : 0;
    s.stars = Math.max(s.stars || 0, earned);
    this.data.stages[stageId] = s;
    const totalStages = (typeof PHONICS_DATA !== 'undefined' && PHONICS_DATA.stageCount) || 6;
    if (stageId < totalStages) this.unlockStage(stageId + 1);
    this.addRiceGrains(s.stars * 50 + Math.floor(score / 10));
    let allDone = true;
    for (let id = 1; id <= totalStages; id++) {
      if (!this.data.stages[id]?.completedAt) { allDone = false; break; }
    }
    if (allDone) this.unlock('all-stages');
    this._save();
  }

  // A stage's secret room, found at least once. Shown nowhere yet beyond
  // the moment itself; kept so a later map can mark it.
  recordSecret(stageId) {
    this.data.secrets ||= {};
    if (this.data.secrets[stageId]) return false;
    this.data.secrets[stageId] = Date.now();
    this._save();
    return true;
  }
  hasSecret(stageId) { return !!this.data.secrets?.[stageId]; }

  /** A chapter's story scroll is always replayable, but its bonus is earned once. */
  completeStoryScroll(stageId) {
    const stage = this.data.stages[stageId];
    if (!stage?.completedAt || stage.storyReadAt) return false;
    stage.storyReadAt = Date.now();
    this.addRiceGrains(50);
    return true;
  }

  recordRunnerComplete(stageId, coinsCollected) {
    const s = this.getStage(stageId);
    s.coinsCollected = Math.max(s.coinsCollected, coinsCollected);
    this.data.stages[stageId] = s; this._save();
  }

  recordStageMastery(stageId, result = {}) {
    const s = this.getStage(stageId);
    if (!s.mastery || typeof s.mastery !== 'object') {
      s.mastery = { noHit:false, speedClear:false, bestClearSec:null };
    }

    const newlyEarned = [];
    let bonus = 0;

    if (typeof result.clearSec === 'number' && result.clearSec > 0) {
      if (typeof s.mastery.bestClearSec !== 'number' || result.clearSec < s.mastery.bestClearSec) {
        s.mastery.bestClearSec = result.clearSec;
      }
    }

    if (result.noHit && !s.mastery.noHit) {
      s.mastery.noHit = true;
      newlyEarned.push('no-hit');
      bonus += 75;
    }

    if (result.speedClear && !s.mastery.speedClear) {
      s.mastery.speedClear = true;
      newlyEarned.push('speed-clear');
      bonus += 75;
    }

    this.data.stages[stageId] = s;
    if (bonus > 0) this.addRiceGrains(bonus);
    this._save();
    return { bonus, newlyEarned, mastery: this.getStageMastery(stageId) };
  }


  // ── Login reward ──────────────────────────────────────────────
  getLoginStreak()      { return this.data.loginStreak || 0; }
  canClaimLoginReward() { return !this.data.loginRewardClaimed; }
  claimLoginReward()    {
    if (this.data.loginRewardClaimed) return 0;
    const reward = 50 + Math.min(this.getLoginStreak() - 1, 6) * 25;
    this.addRiceGrains(reward); this.data.loginRewardClaimed = true; this._save();
    return reward;
  }

  // ── Leaderboard ───────────────────────────────────────────────
  /**
   * The runs that actually happened on this device, best first.
   *
   * Returns an empty array when nobody has run yet. Callers must render
   * that state honestly rather than padding it — an empty record book is
   * an invitation to make the first entry, and it is true.
   */
  getRecordBook() {
    const runs = Array.isArray(this.data.runLog) ? this.data.runLog : [];
    return runs
      .slice()
      .sort((a, b) => b.score - a.score)
      .slice(0, RECORD_BOOK_SIZE)
      .map((r, i) => ({ ...r, rank: i + 1, isBest: i === 0 }));
  }

  /** Kept for callers that predate the rename. */
  getLeaderboard() { return this.getRecordBook(); }

  /**
   * Who is playing. Households share a tablet, so the record book is worth
   * more if the rows carry a name — but nobody is made to enter one.
   */
  getPlayerName() { return this.data.playerName || ''; }
  setPlayerName(name) {
    this.data.playerName = String(name || '').slice(0, 14).trim();
    this._save();
  }

  // ── Misc ──────────────────────────────────────────────────────
  getDifficulty(stageId) {
    const s = this.getStage(stageId);
    if (s.totalBlends < 5) return 0;
    const acc = s.correctBlends / s.totalBlends;
    return acc >= 0.85 ? 2 : acc >= 0.60 ? 1 : 0;
  }
  getMasteredWords(stageId) {
    const stage = this.getStage(stageId);
    return Array.isArray(stage.wordsMastered) ? [...stage.wordsMastered] : [];
  }
  getStageMastery(stageId) {
    const stage = this.getStage(stageId);
    const m = stage.mastery || {};
    return {
      noHit: !!m.noHit,
      speedClear: !!m.speedClear,
      bestClearSec: typeof m.bestClearSec === 'number' ? m.bestClearSec : null,
    };
  }
  getStars(stageId)       { return this.getStage(stageId).stars; }
  getStageSummary(id)     {
    const s = this.getStage(id);
    return { unlocked:s.unlocked, stars:s.stars, bestScore:s.bestScore,
             mastered:s.wordsMastered.length, attempts:s.attempts };
  }
  /**
   * The stage a returning player should drop into: the first unlocked stage
   * they have not cleared, else the last one they unlocked.
   *
   * This exists so the title screen's PLAY button can be a single tap into
   * gameplay. Measured before it: opening a shared link took 18.5 seconds and
   * four taps across four menus before anything was playable.
   */
  nextStageId(totalStages) {
    let lastUnlocked = 1;
    for (let id = 1; id <= totalStages; id++) {
      if (!this.isUnlocked(id)) break;
      lastUnlocked = id;
      if (!this.getStage(id).completedAt && this.getStars(id) === 0) return id;
    }
    return lastUnlocked;
  }

  getTotalWordsBlended()  { return this.data.totalWordsBlended || 0; }
  getBestCombo()          { return this.data.bestCombo || 0; }
  reset()                 { this.data = this._fresh(); this._save(); }
}
