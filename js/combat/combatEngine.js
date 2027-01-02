// ─────────────────────────────────────────────────────────────
// combat/combatEngine.js — the boss fight, rebuilt as real combat
//
// WHY THIS REPLACES battleEngine.js
//
// The old battle offered nine "mini-games", and every one of them ended up
// building the same object: `{ answer, options }`. Whatever the skill —
// segmenting, rhyming, counting sounds — the child's physical action was
// identical: read a prompt, tap one of four buttons, see a tick. An audit of
// the sibling project PhonicsQuest names this exact failure: *many different
// educational modes, but too few truly different play patterns.* Samurice had
// it worse, because it sells itself as an action game: the runner was a real
// platformer and the battle was a quiz wearing a dinosaur costume.
//
// So the phonics is now the fighting, not a quiz between rounds of fighting.
// Sounds arrive on the field as runes and the child acts on them directly —
// slashing them in blend order, cutting a word at its sound boundaries,
// striking the one in a named position, deflecting only the rhymes. Each
// skill gets its own verb (see combat/patterns/). The engine here owns the
// arena, the health, the combo economy and the input; a pattern owns what is
// on the field and what a hit means.
//
// It keeps battleEngine's public surface so slashGame.js drives it unchanged.
// ─────────────────────────────────────────────────────────────
(function (root) {
  'use strict';

  const TAP_SLOP = 14;          // px of movement still counted as a tap
  const ROUND_GAP_MS = 900;     // beat between rounds so a result can land
  const COMBO_STEP = 0.25;      // damage multiplier gained per linked hit
  const COMBO_MAX = 3;
  // Damage is a fraction of the boss's own health rather than a flat number,
  // so a fight lasts about the same number of rounds in world 1 and world 6.
  // Play-testing the flat version killed a world-2 boss in five correct
  // answers, which is not a boss fight.
  const ROUNDS_TO_WIN = 10;
  /** Flash colours. White reads on the bosses; Riku is white, so he needs red. */
  const WHITE_TINT = '#ffffff';
  const HURT_TINT = '#FF4E3A';
  /** Frames the hurt and swing poses are held — long enough to actually see. */
  const HURT_POSE_FRAMES = 34;
  const SWING_POSE_FRAMES = 16;
  const FINALE = 120;
  const accents = ['#ffca41', '#8deb70', '#ff91bd', '#68e5e0', '#91deff', '#ff733b'];
  const unit = x => Math.max(0, Math.min(1, x));
  const ease = x => unit(x) ** 2 * (3 - 2 * unit(x));
  const STORM_FRAMES = 40;      // presentation only; does not delay the next action
  const STORM_WINDUP = 9;
  const STORM_RECOVER = 24;
  const CHIP_DAMAGE = 8;        // what a second miss costs the player
  const BOSS_PHASE_2 = 0.55;
  const BOSS_PHASE_3 = 0.25;

  class CombatEngine {
    constructor(canvas, overlay, stage, collectedPhonemes, sprites, audio, progress, W, H, opts = {}) {
      this.canvas = canvas;
      this.ctx = canvas.getContext('2d');
      this.overlay = overlay;
      this.stage = stage || {};
      this.sprites = sprites || {};
      this.audio = audio;
      this.progress = progress;
      this._gear = progress?.getEquipped?.() || {};
      this.preview = !!opts.preview;
      this.W = W; this.H = H;

      // ── Fighters ───────────────────────────────────────────
      this.rikuMaxHp = 100;
      this.rikuHp = 100;
      this.bossMaxHp = stage.bossHp || 200;
      this.bossHp = this.bossMaxHp;

      // ── Run state ──────────────────────────────────────────
      this.state = 'intro';   // intro | duel | resolving | boss-defeated | done
      this.done = false;
      this.outcome = null;
      this.score = 0;
      this.learnedWords = [];
      this._learned = new Set();
      this._correctBlends = 0;
      this._streak = 0;
      this._bestStreak = 0;
      this._attempts = 0;
      this._hits = 0;
      this._roundNum = 0;
      this._paused = false;
      this._age = 0;
      this._bossPhase = 1;
      this._bossShake = 0;
      this._rikuShake = 0;
      this._flash = 0;
      this._slashFx = [];
      this._shards = [];
      this._banner = null;
      this._specialFx = 0;
      this._nextRoundAt = 0;
      // Brief hit-stop and knock-back keep the impact visible without numbers.
      this._freeze = 0;          // hit-stop frames
      this._bossFlash = 0;
      this._rikuFlash = 0;
      this._boxCache = new Map();  // sprite -> opaque bounds, see _contentBox
      this._rikuHurtHold = 0;    // frames left showing riku-hurt
      this._rikuSwingHold = 0;   // frames left showing the attack pose
      this._bossKnock = 0;
      this._rikuKnock = 0;
      this._tintCache = new Map();
      // Health bars drain toward the real value rather than snapping, so the
      // amount just lost is visible as a trailing ghost.
      this._bossHpShown = this.bossHp;
      this._rikuHpShown = this.rikuHp;

      // Sounds gathered in the runner charge the special attack, so the
      // platforming half of the stage feeds the fighting half.
      this._charge = 0;
      this._chargeMax = 6;
      this._collected = Array.isArray(collectedPhonemes) ? collectedPhonemes : [];

      // Relaxed mode is the default for new readers: runes hold position
      // instead of advancing, so nothing is lost by thinking for a while.
      this.relaxed = true;
      this.relaxed = typeof Settings !== 'undefined' ? Settings.relaxed() : true;

      // Each mechanic is taught once, the first time it ever appears. Without
      // this a child meets "cut the word between its sounds" with no idea
      // that swiping is even a thing the game accepts.
      this._seenPatterns = new Set();
      try {
        const raw = localStorage.getItem('samurice_seen_patterns');
        if (raw) this._seenPatterns = new Set(JSON.parse(raw));
      } catch (_) { /* private mode: teach it again, which is harmless */ }

      this._words = (stage.words || []).filter(w => w?.word && (stage.oneShotWords || !w.reviewOnly));
      this._lessonBlocks = !stage.oneShotWords && stage.lessonBlocks?.length ? stage.lessonBlocks : null;
      this._lessonTotal = this._lessonBlocks?.reduce((sum, b) => sum + b.rounds, 0) || 0;
      this._lessonSolved = 0;
      this._lessonIndex = -1;
      this._wordVisits = new Map();
      this._skillVisits = new Map();
      this._wordMisses = new Map();   // word -> misses, for adaptive weighting
      // A review session is a fixed list, not a pool: each word is asked
      // once and the fight ends when the list does. Campaign stages leave
      // this unset and draw with replacement until the boss falls.
      this._pool = stage.oneShotWords ? this._words.slice() : null;
      if (this._pool) {
        for (let i = this._pool.length - 1; i > 0; i--) {
          const j = Math.floor(Math.random() * (i + 1));
          [this._pool[i], this._pool[j]] = [this._pool[j], this._pool[i]];
        }
      }
      // How many clean rounds should take the boss down. A fixed list sizes
      // this to its own length; see the one-shot branch in `_completeRound`,
      // which then paces the bar to land on the last word exactly.
      this._roundsToWin = Math.max(1, stage.roundsToWin || ROUNDS_TO_WIN);
      this._round = null;
      this._pattern = null;
      this._attemptInRound = 0;
      this._feedback = { text: '', tone: 'neutral', until: 0 };

      this._firstSoundPilot = stage.id === 1 && !stage.oneShotWords && !this.preview;
      this._buildOverlay();
      this._bindInput();
      if (this._firstSoundPilot && this.overlay && !this._seenPatterns.has('first-sound-demo')
          && !this.progress?.getStars?.(1)) this._openFirstSoundDemo();
      else {
        if (this._firstSoundPilot && this.progress?.getStars?.(1)) this._seenPatterns.add('sound-strike');
        this._nextRound();
      }
    }

    // ── Arena geometry ───────────────────────────────────────
    // One source of truth: the HUD, the fighters and the duel field all read
    // from here, so nothing drifts when the canvas resizes.
    _layout() {
      const W = this.W, H = this.H;
      const floorY = Math.round(H * 0.78);
      // The duel field stops short of the boss so runes never fly through
      // it — the fighters frame the play area rather than sitting inside it.
      const narrow = W < H;
      const fieldX = Math.round(W * 0.16);
      const fieldRight = Math.round(W * 0.74);
      return {
        W, H, floorY,
        // `y` is the fighters' feet, so both stand on the same ground line
        // whatever size they are.
        // Far enough in that a knockback has somewhere to go: Riku is drawn
        // to his content bounds now, so his hurt pose is a good deal wider
        // than his idle one.
        riku: {
          x: Math.round(W * 0.13), y: floorY,
          size: Math.round(Math.min(H * 0.30, narrow ? W * 0.28 : Infinity)),
          maxWidth: narrow ? W * 0.52 : Infinity,
        },
        boss: {
          x: Math.round(W * 0.865), y: floorY,
          size: Math.round(Math.min(H * 0.42, narrow ? W * 0.34 : Infinity)),
          maxWidth: narrow ? W * 0.43 : Infinity,
        },
        field: {
          x: fieldX,
          // Clear of the HUD: the health bars end around 0.12H and patterns
          // draw their own status line just above the field.
          y: Math.round(H * 0.24),
          w: fieldRight - fieldX,
          h: Math.round(H * 0.34),
        },
      };
    }

    // ── DOM strip ────────────────────────────────────────────
    // Action lives on the canvas, but the two controls a struggling reader
    // reaches for — hear it again, give me a hint — stay real buttons, and
    // the coach's words go in a live region so a screen reader announces them.
    _buildOverlay() {
      if (!this.overlay) return;
      this.overlay.classList.remove('hidden', 'combat-paused');
      this.overlay.classList.add('active');
      this.overlay.innerHTML = `
        <div class="cb-strip">
          <button class="cb-btn cb-hear" type="button">Hear it</button>
          <button class="cb-btn cb-jump" type="button" hidden><span aria-hidden="true">↑</span> Jump</button>
          <button class="cb-btn cb-primer-hear" type="button" hidden><span aria-hidden="true">🔊</span> Hear Giri</button>
          <button class="cb-btn cb-hint" type="button">Hint</button>
          <button class="cb-btn cb-ready" type="button" hidden>Start this part</button>
          <details class="cb-listen" hidden>
            <summary class="cb-btn">Listen to a word</summary>
            <div class="cb-listen-menu" role="group" aria-label="Listen to a rhyme choice"></div>
          </details>
        </div>
        <p class="cb-coach" role="status" aria-live="polite"></p>`;
      this._hearBtn = this.overlay.querySelector('.cb-hear');
      this._hintBtn = this.overlay.querySelector('.cb-hint');
      this._coachEl = this.overlay.querySelector('.cb-coach');
      this._readyBtn = this.overlay.querySelector('.cb-ready');
      this._listen = this.overlay.querySelector('.cb-listen');
      this._listenMenu = this.overlay.querySelector('.cb-listen-menu');
      this._readyBtn.addEventListener('click', () => {
        if (this._dismissPrimer(true)) this.canvas.focus?.({ preventScroll: true });
      });
      this._hearBtn.addEventListener('click', () => {
        if (this._round) this._round.replayed = true;
        this._speakTarget();
      });
      this._hintBtn.addEventListener('click', () => this._useHint());
      this._jumpBtn = this.overlay.querySelector('.cb-jump');
      this._primerHear = this.overlay.querySelector('.cb-primer-hear');
      this._jumpBtn.addEventListener('click', () => this._jumpGuardianWave());
      this._primerHear.addEventListener('click', () => {
        if (!this._paused && this.state === 'primer') this.audio?.speakCue?.(this._primerLine);
      });
    }

    // Two unscored examples: Giri models sun, then the player tries moon.
    // No answer here reaches _apply(), the review ladder, or the boss.
    _openFirstSoundDemo() {
      this.state = 'first-sound-demo';
      this._demoPhase = 'model';
      this._demoStartedAt = Date.now();
      this.overlay.dataset.firstSoundDemo = '';
      const demo = document.createElement('section');
      demo.className = 'cb-demo';
      demo.setAttribute('aria-label', 'Practise first sounds with Giri');
      demo.innerHTML = `
        <div class="cb-demo-art">
          <img src="assets/sprites/giri.webp" alt="">
          <img class="cb-demo-picture" src="assets/words/sun.webp" alt="Sun">
        </div>
        <p class="cb-demo-title" role="status">Giri shows you: sun</p>
        <div class="cb-demo-choices cb-demo-model" aria-label="Giri points to s">
          <span class="cb-demo-tile" data-demo-cue>s</span>
          <span class="cb-demo-tile">m</span>
        </div>
        <div class="cb-demo-choices cb-demo-try" hidden>
          <button type="button" class="cb-demo-tile" data-letter="s" aria-label="s">s</button>
          <button type="button" class="cb-demo-tile" data-letter="m" aria-label="m">m</button>
        </div>
        <div class="cb-demo-actions">
          <button type="button" class="cb-btn cb-demo-hear"><span aria-hidden="true">🔊</span> Hear Giri</button>
          <button type="button" class="cb-btn cb-demo-next">Your turn <span aria-hidden="true">▶</span></button>
        </div>`;
      this.overlay.append(demo);
      this._demo = demo;
      const hear = demo.querySelector('.cb-demo-hear');
      const next = demo.querySelector('.cb-demo-next');
      const title = demo.querySelector('.cb-demo-title');
      const canAct = () => !this._destroyed && !this._paused && this.state === 'first-sound-demo';
      const speak = () => {
        if (!canAct()) return;
        const model = this._demoPhase === 'model';
        this.audio?.speakCue?.(model
          ? 'Sun. Listen to the start of sun. Watch which tile I tap.'
          : 'Moon. What sound comes first in moon?', model ? () => {
            if (canAct() && this._demoPhase === 'model') this.audio?.playPhoneme?.('s');
          } : undefined);
        if (model && !root.REDUCED_MOTION) {
          const tile = demo.querySelector('[data-demo-cue]');
          tile.getAnimations?.().forEach(animation => animation.cancel());
          tile.animate?.([
            { transform: 'scale(1)' }, { transform: 'scale(1)', offset: 0.7 },
            { transform: 'scale(0.92)' }, { transform: 'scale(1)' },
          ], { duration: 1800 });
        }
      };
      hear.addEventListener('click', speak);
      next.addEventListener('click', () => {
        if (!canAct() || this._demoPhase !== 'model') return;
        this._demoPhase = 'try';
        demo.querySelector('.cb-demo-model').hidden = true;
        demo.querySelector('.cb-demo-try').hidden = false;
        const picture = demo.querySelector('.cb-demo-picture');
        picture.src = 'assets/words/moon.webp';
        picture.alt = 'Moon';
        title.textContent = 'Your turn: moon';
        next.hidden = true;
        hear.focus({ preventScroll: true });
        speak();
      });
      demo.querySelector('.cb-demo-try').addEventListener('click', event => {
        const choice = event.target.closest('[data-letter]');
        if (!canAct() || this._demoPhase !== 'try' || !choice) return;
        if (choice.dataset.letter !== 'm') {
          title.textContent = 'Try the glowing tile: moon';
          demo.querySelector('[data-letter="m"]').dataset.demoCue = '';
          this.audio?.speakCue?.('Try the glowing tile. Listen to the start of moon.');
          return;
        }
        this._markPatternSeen('first-sound-demo');
        this._markPatternSeen('sound-strike');
        this.firstSoundDemoMs = Date.now() - this._demoStartedAt;
        this.audio?.stopSpeech?.();
        this.audio?.sfxCoin?.();
        delete this.overlay.dataset.firstSoundDemo;
        this._demo.remove();
        this._demo = null;
        this.canvas.focus?.({ preventScroll: true });
        this._nextRound();
      });
      hear.focus({ preventScroll: true });
      speak();
    }

    // Rehearse on a separate example. These controls never call _apply,
    // so a child can try as often as needed without spending a heart.
    _showPractice(intro) {
      if (!this.overlay) return;
      const examples = {
        first: ['Sun. Tap the first sound.', ['s','u','n'], [0]],
        last: ['Cat. Tap the last sound.', ['c','a','t'], [2]],
        middle: ['Pig. Tap the middle sound.', ['p','i','g'], [1]],
        'letter-sound': ['Tap the letter for the first sound in moon.', ['s','m'], [1]],
        rhyme: ['Which word rhymes with cat?', ['dog','hat'], [1]],
        'oral-blend': ['Sun. Tap the sounds in order.', ['n','s','u'], [1,2,0]],
        blend: ['Tap each sound in sun, then say the word.', ['s','u','n'], [0,1,2]],
        'segment-it': ['Ship. Tap both gaps between the sounds.', ['sh','│','i','│','p'], [1,3]],
        'compound-split': ['Sunset. Tap between the two little words.', ['sun','│','set'], [1]],
        'syllable-split': ['Rabbit. Tap between the two beats.', ['rab','│','bit'], [1]],
        'sight-word': ['Find the whole word said.', ['sand','said'], [1]],
        'vowel-pattern': ['Hope. Tap the letters for long O.', ['o','o_e'], [1]],
      };
      const example = examples[this._round.skill];
      if (!example) return;
      const [line, labels, steps] = example;
      const demo = document.createElement('section');
      demo.className = 'cb-demo cb-practice';
      demo.setAttribute('aria-label', 'Practise with Giri');
      demo.innerHTML = `<div class="cb-demo-art"><img src="assets/sprites/giri.webp" alt="Giri"><strong></strong></div>
        <p class="cb-demo-title" role="status"></p>
        <div class="cb-demo-choices"></div>
        <div class="cb-demo-actions"><button type="button" class="cb-btn">Hear Giri</button>
        <button type="button" class="cb-btn cb-demo-next">Start this part</button></div>`;
      demo.querySelector('strong').textContent = this._lessonIntro ? intro : 'Try with Giri';
      const title = demo.querySelector('p');
      const choices = demo.querySelector('.cb-demo-choices');
      const [hear, start] = demo.querySelectorAll('button');
      title.textContent = line;
      let next = 0;
      const live = () => !this._paused && !this._destroyed && this._demo === demo;
      const speak = () => { if (live()) this.audio?.speakCue?.(title.textContent); };
      const split = labels.includes('│');
      labels.forEach((label, index) => {
        const active = !split || label === '│';
        const tile = document.createElement(active ? 'button' : 'span');
        tile.className = 'cb-demo-tile';
        tile.textContent = label;
        choices.append(tile);
        if (!active) return;
        tile.type = 'button';
        if (split) tile.setAttribute('aria-label', 'Cut after ' + labels[index - 1]);
        tile.onclick = () => {
          if (!live()) return;
          if (index !== steps[next]) {
            title.textContent = 'Try the glowing tile.';
            speak();
            return;
          }
          this.audio?.stopSpeech?.();
          tile.disabled = true;
          delete tile.dataset.demoCue;
          const sound = this._round.skill === 'vowel-pattern' ? 'long_o' : label;
          const spokenTile = !split && (sound.length === 1 || sound === 'long_o');
          if (spokenTile) this.audio?.playPhoneme?.(sound);
          else this.audio?.sfxCoin?.();
          if (++next < steps.length) {
            title.textContent = line;
            choices.children[steps[next]].dataset.demoCue = '';
          } else {
            choices.querySelectorAll('button').forEach(b => { b.disabled = true; });
            title.textContent = 'Well done! Tap Start this part.';
            start.focus({ preventScroll: true });
            setTimeout(speak, spokenTile ? 600 : 0);
          }
        };
      });
      choices.children[steps[0]].dataset.demoCue = '';
      hear.onclick = speak;
      start.onclick = () => { if (live() && this._dismissPrimer(true)) this.canvas.focus?.({ preventScroll: true }); };
      this.overlay.dataset.firstSoundDemo = '';
      this.overlay.append(demo);
      this._demo = demo;
      this._practiceStart = Date.now();
      this._primerLine = this._lessonIntro ? intro + ' ' + line : line;
    }

    _bindInput() {
      const pos = e => {
        const r = this.canvas.getBoundingClientRect();
        const p = e.touches ? e.touches[0] : e;
        return { x: (p.clientX - r.left) * (this.W / r.width),
                 y: (p.clientY - r.top) * (this.H / r.height) };
      };
      this._down = e => {
        if (this._paused || this.done) return;
        this._drag = { ...pos(e), moved: 0 };
        this._trail = [{ ...this._drag }];
      };
      this._move = e => {
        if (!this._drag) return;
        const p = pos(e);
        this._drag.moved += Math.hypot(p.x - this._trail[this._trail.length - 1].x,
                                       p.y - this._trail[this._trail.length - 1].y);
        this._trail.push(p);
        if (this._trail.length > 24) this._trail.shift();
        if (e.cancelable) e.preventDefault();
      };
      this._up = e => {
        if (!this._drag) return;
        const start = this._drag;
        const end = this._trail[this._trail.length - 1] || start;
        this._drag = null;
        if (this._paused || this.done) return;
        // A short press is a strike at a point; a long one is a swipe, which
        // is the whole input for cutting a word apart.
        if (start.moved < TAP_SLOP) this._strike(end.x, end.y);
        else this._swipe(start, end);
      };
      this._key = e => {
        // Do not steal Enter/Space from the Hear, Hint or Pause buttons.
        if (this.done || this._paused || e.defaultPrevented ||
            e.target?.closest?.('button, input, select, textarea, a')) return;
        const k = e.key;
        if (this.state === 'guardian-wave') {
          if (!e.repeat && (k === ' ' || k === 'ArrowUp' || k === 'Enter')) {
            this._jumpGuardianWave(); e.preventDefault();
          }
          return;
        }
        if (this.state === 'primer') {
          if (k === ' ' || k === 'Enter') { this._dismissPrimer(); e.preventDefault(); }
          return;
        }
        if (k === 'ArrowLeft' || k === 'ArrowRight') {
          this._moveCursor(k === 'ArrowLeft' ? -1 : 1);
          e.preventDefault();
        } else if (k === ' ' || k === 'Enter') {
          this._strikeCursor();
          e.preventDefault();
        } else if (k === 'h' || k === 'H') {
          this._speakTarget();
        } else if (k === 's' || k === 'S') {
          this._unleashSpecial();
          e.preventDefault();
        }
      };
      this.canvas.addEventListener('pointerdown', this._down);
      this.canvas.addEventListener('pointermove', this._move, { passive: false });
      window.addEventListener('pointerup', this._up);
      this._cancel = () => this.cancelPointer();
      window.addEventListener('pointercancel', this._cancel);
      document.addEventListener('keydown', this._key);
    }

    // ── Round flow ───────────────────────────────────────────
    _ladder() { return !this.preview && root.Review ? root.Review.shared() : null; }

    // Use the target sound only. A miss on the start of ship says
    // nothing about the child's grasp of i or p.
    _practiceKey(word, skill, index) {
      if (!word || word.sight || word.chunkWord) return null;
      const sounds = root.PHONICS_DATA?.soundsOf(word) || word.phonemes || [];
      if (skill === 'vowel-pattern') return word.vowelPattern?.sound;
      const i = skill === 'first' ? 0 : skill === 'last' ? sounds.length - 1
        : skill === 'middle' ? Math.floor(sounds.length / 2) : skill === 'blend' ? index : null;
      return i == null ? null : sounds[i];
    }

    _pickWord(words = this._words) {
      if (this._pool) return this._pool.shift() || null;
      if (!words.length) return null;
      // Offer each eligible word before repeatedly drilling a favourite.
      // Within a lap, missed and due words still come up sooner.
      const seen = w => this._wordVisits.get(w.word) || 0;
      const least = Math.min(...words.map(seen));
      const fresh = words.filter(w => seen(w) === least);
      const alternatives = fresh.filter(w => w.word !== this._lastWord);
      const candidates = alternatives.length ? alternatives : fresh;
      const due = new Set(this._ladder()?.dueWords() || []);
      const weighted = [];
      const skill = this._activeLesson?.skill || this.stage?.activities?.[0];
      for (const w of candidates) {
        const misses = this._wordMisses.get(w.word) || 0;
        let weight = 1 + Math.min(4, misses * 2);
        if (!this.preview && this.progress?.soundPriority) {
          const keys = skill === 'blend' ? w.phonemes.map((_, i) => this._practiceKey(w, skill, i))
            : [this._practiceKey(w, skill)];
          weight += Math.max(0, ...keys.filter(Boolean).map(k => this.progress.soundPriority(k)));
        }
        if (due.has(String(w.word).toLowerCase())) weight += 2;
        for (let i = 0; i < weight; i++) weighted.push(w);
      }
      const chosen = weighted[Math.floor(Math.random() * weighted.length)];
      this._wordVisits.set(chosen.word, least + 1);
      return chosen;
    }

    _lessonForRound() {
      if (!this._lessonBlocks) return null;
      let remaining = this._lessonSolved;
      for (const [index, block] of this._lessonBlocks.entries()) {
        if (remaining < block.rounds) return { ...block, index, solved: remaining };
        remaining -= block.rounds;
      }
      return null;
    }

    _nextRound() {
      const lesson = this._lessonForRound();
      this._activeLesson = lesson;
      if (this._lessonBlocks && !lesson) { this._win(); return; }
      const words = lesson ? this._words.filter(w => lesson.words.includes(w.word)) : this._words;
      const word = this._pickWord(words);
      if (!word) { this._win(); return; }
      this._lastWord = word.word;
      this._roundNum++;

      const skills = lesson ? [lesson.skill] : (word.reviewSkills || this.stage.activities || []).slice();
      // A stage with no declared activities still gets the signature mechanic.
      if (!skills.length) skills.push('oral-blend');

      // Start with the stage's lead skill, then give the less-used skills
      // a turn when the word supports them. Daily Review routes each word
      // through its existing one-shot session instead.
      if (!this._pool) {
        const count = skill => this._skillVisits.get(skill) || 0;
        skills.sort((a, b) => count(a) - count(b));
      }
      const registry = root.CombatPatterns;
      const built = registry ? registry.build(skills, word, {
        words: word.reviewPeers || words,
        stage: word.reviewGuidedSoundChoices == null ? this.stage
          : { ...this.stage, guidedSoundChoices: word.reviewGuidedSoundChoices },
        phase: this._lessonBlocks || this.stage.focusedLesson ? 1 : this._bossPhase,
        orderedSkills: !this._pool,
        relaxed: this.relaxed,
      }) : null;

      if (!built) { this._win(); return; }
      if (built.activity) {
        this._skillVisits.set(built.activity, (this._skillVisits.get(built.activity) || 0) + 1);
      }
      this._pattern = built.pattern;
      this._round = built.round;
      this._attemptInRound = 0;

      const newLesson = lesson && lesson.index !== this._lessonIndex;
      const teach = !this._pool && !this._firstSoundPilot && !this._seenPatterns.has('try-' + this._round.skill);
      if (newLesson || teach || !this._seenPatterns.has(this._pattern.id)) {
        this.state = 'primer';
        this._primerAge = 0;
        this._lessonIntro = !!newLesson;
        if (newLesson) this._lessonIndex = lesson.index;
        if (this._readyBtn) this._readyBtn.hidden = !newLesson;
        this._updateWordAudio();
        if (this._hintBtn) this._hintBtn.hidden = true;
        if (this._hearBtn) this._hearBtn.hidden = true;
        if (this._primerHear) this._primerHear.hidden = false;
        const move = this._round.printBlend ? 'Read each sound from left to right. Then say the whole word.'
          : this._round.calmChoices ? 'Listen for words that end the same. Tap the words that rhyme.'
            : this._round.guidedChoices ? 'Listen to the word, then tap the sound.'
              : this._pattern.howTo;
        const intro = newLesson ? `Part ${lesson.index + 1} of ${this._lessonBlocks.length}. ${lesson.title}. Get ${lesson.rounds} right.` : move;
        this._primerLine = newLesson ? `${intro} ${move}` : move;
        if (teach) this._showPractice(intro);
        this._say(intro, 'neutral', 9000);
        this.audio?.speakCue?.(this._primerLine);
        return;
      }
      this.state = 'duel';
      this._updateWordAudio();
      this._cueTarget(320);
    }

    _cueTarget(delay) {
      const round = this._round;
      const pilot = this._firstSoundPilot && round.skill === 'first';
      const text = pilot ? `${round.word.word}. What sound comes first in ${round.word.word}?`
        : this._pattern.instruction(round);
      this._say(text, 'neutral', 4600);
      const attempts = this._attempts;
      const live = () => !this._destroyed && !this._paused && this._round === round && this.state === 'duel'
        && this._attempts === attempts && !round.hintUsed && !round.choicePreviewed && !round.replayed;
      setTimeout(() => {
        if (!live()) return;
        const target = () => { if (live() && !round.printBlend) this._speakTarget(); };
        if (pilot || !this.audio?.speakCue) target();
        else this.audio.speakCue(text, target);
      }, delay);
    }

    _updateWordAudio() {
      if (!this._listen || !this._listenMenu) return;
      this._listen.open = false;
      const round = this._round;
      this._listen.hidden = !(this.state === 'duel' && round?.calmChoices && round.skill === 'rhyme');
      this._listenMenu.replaceChildren();
      if (this._listen.hidden) return;
      for (const tile of round.stones) {
        if (!tile.alive || tile.judged) continue;
        const button = document.createElement('button');
        button.type = 'button';
        button.className = 'cb-btn';
        button.textContent = tile.word;
        button.setAttribute('aria-label', `Hear ${tile.word}`);
        button.addEventListener('click', () => {
          if (this._destroyed || this._paused || this.state !== 'duel' || this._round !== round
              || !tile.alive || tile.judged) return;
          round.choicePreviewed = true;
          this.audio?.stopSpeech?.();
          this.audio?.playWord?.(tile.word);
        });
        this._listenMenu.append(button);
      }
    }

    _speakTarget() {
      if (!this._round || !this.audio || this._destroyed || this._paused || this.done) return;
      const w = this._round.word;
      this.audio.stopSpeech?.();
      if (this._firstSoundPilot && this._round.skill === 'first' && this.audio.speakCue) {
        this.audio.speakCue(`${w.word}. What sound comes first in ${w.word}?`);
        return;
      }
      if (this._round.printBlend) this._round.hintUsed = true; // this button gives the next sound
      if (this._pattern && this._pattern.speak) this._pattern.speak(this._round, this.audio);
      else if (w) this.audio.playWord(w.word);
    }

    _useHint() {
      if (!this._round || !this._pattern || this._paused || this.done || this.state !== 'duel') return;
      this._round.hintUsed = true;
      if (this._pattern.hint) this._pattern.hint(this._round);
      this._say('Watch the glow.', 'hint', 1800);
      this.score = Math.max(0, this.score - 5);
    }

    // ── Input resolution ─────────────────────────────────────
    _markPatternSeen(id) {
      this._seenPatterns.add(id);
      if (!this.preview) try {
        localStorage.setItem('samurice_seen_patterns',
                             JSON.stringify([...this._seenPatterns]));
      } catch (_) { /* nothing to do */ }
    }

    _dismissPrimer(explicit = false) {
      if (this.state !== 'primer' || this._paused || (!explicit && this._primerAge < 20)) return false;
      if (this._demo) {
        this._markPatternSeen('try-' + this._round.skill);
        this.practiceMs = (this.practiceMs || 0) + Date.now() - this._practiceStart;
        this._demo.remove();
        this._demo = null;
        delete this.overlay.dataset.firstSoundDemo;
      }
      this._markPatternSeen(this._pattern.id);
      this.state = 'duel';
      this._lessonIntro = false;
      if (this._readyBtn) this._readyBtn.hidden = true;
      if (this._primerHear) this._primerHear.hidden = true;
      this.audio?.stopSpeech?.();
      if (this._hintBtn) this._hintBtn.hidden = false;
      if (this._hearBtn) this._hearBtn.hidden = false;
      this._updateWordAudio();
      this._cueTarget(200);
      return true;
    }

    _strike(x, y) {
      if (this.state === 'primer') { this._dismissPrimer(); return; }
      if (!this._round || !this._pattern || this.state !== 'duel') return;
      if (this._hitRiku(x, y) && this._unleashSpecial()) return;
      const id = this._pattern.hitTest(this._round, x, y, this._layout());
      if (id == null) return;
      this._slashFx.push({ x, y, age: 0, life: 18, angle: Math.random() * Math.PI });
      this.audio?.sfxSlash?.();
      const res = this._pattern.resolve(this._round, id);
      if (res) res.at = { x, y };
      this._apply(res);
    }

    _swipe(start, end) {
      if (!this._round || !this._pattern || this.state !== 'duel') return;
      if (!this._pattern.onSwipe) { this._strike(end.x, end.y); return; }
      const mid = { x: (start.x + end.x) / 2, y: (start.y + end.y) / 2 };
      this._slashFx.push({ ...mid, age: 0, life: 20,
                           angle: Math.atan2(end.y - start.y, end.x - start.x) });
      this.audio?.sfxSlash?.();
      const res = this._pattern.onSwipe(this._round, start, end, this._layout());
      if (res) res.at = mid;
      this._apply(res);
    }

    /**
     * Rice Storm — the charge meter's payoff.
     *
     * Deliberately damage only: it never answers a round for the child. The
     * reward for accuracy is a bigger hit, not a skipped question, so the
     * thing being rewarded stays the thing being learned.
     */
    _unleashSpecial() {
      if (this._charge < this._chargeMax || this.state !== 'duel') return false;
      this._charge = 0;
      const dmg = Math.round(this.bossMaxHp * 0.16) + this._streak * 6;
      this.score += dmg * 4;
      this._specialFx = STORM_FRAMES;
      const usableDamage = this._lessonBlocks ? Math.min(dmg, Math.max(0, this.bossHp - 1)) : dmg;
      if (usableDamage > 0) this._hit('boss', usableDamage, { crit: true, storm: true });
      // In a review block a charged special also restores a little health:
      // collecting sounds is still useful without skipping a required skill.
      if (this._lessonBlocks) this.rikuHp = Math.min(this.rikuMaxHp, this.rikuHp + 12);
      this._showBanner('RICE STORM!', '#FFE5A2', 'storm');
      this.audio?.sfxStarPower?.();
      if (root.REDUCED_MOTION) this.audio?.sfxBossHit?.();
      else { this._bossShake = this._bossKnock = this._freeze = 0; }
      if (this.bossHp <= 0) this._endRound(true);
      return true;
    }

    /** Did this strike land on Riku himself? That is how the special fires. */
    _hitRiku(x, y) {
      const L = this._layout();
      return Math.abs(x - L.riku.x) < L.riku.size * 0.5 &&
             y > L.riku.y - L.riku.size && y < L.riku.y + 10;
    }

    /**
     * Every hit in the fight goes through here.
     *
     * Centralised on purpose: damage was previously applied in five places,
     * three of which forgot to show a number at all, so the player could lose
     * health with no visible cause. Feedback scales with the size of the hit —
     * a chip is a nudge, a Rice Storm stops the screen.
     *
     * @param {'boss'|'riku'} who
     * @param {number} amount
     */
    _hit(who, amount, opts = {}) {
      const L = this._layout();
      const big = amount / (who === 'boss' ? this.bossMaxHp : this.rikuMaxHp);
      const weight = Math.min(1, big * 4 + (opts.crit ? 0.5 : 0));

      if (who === 'boss') {
        this.bossHp = Math.max(0, this.bossHp - amount);
        this._bossFlash = opts.storm ? 0 : 1;
        // Riku swings when the boss takes damage — landing a hit gets a
        // picture, not just a number leaving the other guy.
        if (this._rikuHurtHold <= 0) this._rikuSwingHold = SWING_POSE_FRAMES;
        this._bossKnock = opts.storm && root.REDUCED_MOTION ? 0 : 10 + weight * 22;
        this._bossShake = 12 + weight * 20;
      } else {
        this.rikuHp = Math.max(0, this.rikuHp - amount);
        this._rikuFlash = 1;
        this._rikuHurtHold = HURT_POSE_FRAMES;
        this._rikuSwingHold = 0;   // being hit interrupts a swing
        this._rikuKnock = -(8 + weight * 16);
        this._rikuShake = 12 + weight * 16;
      }

      // Hit-stop: the frames where nothing moves are what make an impact
      // feel like it landed. Kept short so play never feels sluggish.
      this._freeze = Math.max(this._freeze, Math.round(3 + weight * 7));
      // Rice Storm has a local blade and impact cue; no white arena flash.
      if (!opts.storm) this._flash = Math.max(this._flash, 0.18 + weight * 0.35);

      const spot = who === 'boss' ? L.boss : L.riku;
      if (!opts.storm && !root.REDUCED_MOTION) this._burst({ x: spot.x, y: spot.y - spot.size * 0.5 });
    }

    _showBanner(text, color, style = null) {
      this._banner = { text, color, style, age: 0, life: 70 };
    }

    /** Shatter shards where a sound was cut. Density follows the quality tier. */
    _burst(at) {
      if (!at || root.REDUCED_MOTION) return;
      const density = root.Quality ? root.Quality.flags.particles : 1;
      const n = Math.round(14 * density);
      for (let i = 0; i < n; i++) {
        const a = Math.random() * Math.PI * 2;
        const sp = 2 + Math.random() * 5;
        this._shards.push({
          x: at.x, y: at.y,
          vx: Math.cos(a) * sp, vy: Math.sin(a) * sp - 1.5,
          r: 2 + Math.random() * 3, age: 0, life: 26 + Math.random() * 16,
          hue: 40 + Math.random() * 40,
        });
      }
    }

    _moveCursor(dir) {
      if (!this._round || !this._pattern) return;
      const list = this._pattern.targets(this._round);
      if (!list.length) return;
      const cur = this._round.cursor || 0;
      this._round.cursor = (cur + dir + list.length) % list.length;
    }

    _strikeCursor() {
      if (!this._round || !this._pattern || this.state !== 'duel') return;
      const list = this._pattern.targets(this._round);
      if (!list.length) return;
      const t = list[this._round.cursor || 0];
      this._slashFx.push({ x: t.x, y: t.y, age: 0, life: 18, angle: 0.5 });
      this.audio?.sfxSlash?.();
      const res = this._pattern.resolve(this._round, t.id);
      if (res) res.at = { x: t.x, y: t.y };
      this._apply(res);
    }

    /** Turn a pattern's verdict into damage, combo, coaching and score. */
    _apply(result) {
      if (!result) return;
      const word = this._round.word;
      const skill = this._pattern.skill(this._round);
      if (!this.preview && !this._pool && this.progress?.recordSoundPractice) {
        const index = this._round.nextIdx - (result.correct ? 1 : 0);
        const key = this._practiceKey(word, skill, index);
        if (key && (!result.correct || !this._attemptInRound)) {
          this.progress.recordSoundPractice(key, result.correct);
        }
      }
      if (this._round.calmChoices && !result.complete) this._updateWordAudio();

      if (result.correct) {
        this._streak++;
        this._bestStreak = Math.max(this._bestStreak, this._streak);
        this._hits++; this._attempts++;
        if (this._round.printBlend) {
          const idx = this._round.nextIdx - 1;
          this.audio?.playPhoneme?.(root.PHONICS_DATA?.soundOf(word, idx) || result.expected);
        } else this.audio?.sfxCoin?.();
        this._burst(result.at);
        // Rewards escalate rather than firing at one volume for everything:
        // a sound landing is a spark, a run of them earns a banner, a clean
        // round earns charge, and only the boss falling gets the full show.
        if (this._streak === 3 || this._streak === 5 || this._streak % 8 === 0) {
          this._showBanner(`${this._streak} IN A ROW!`, '#FFD54F');
          this.audio?.sfxBoost?.();
        }
        if (result.complete) this._completeRound(result, word, skill);
        return;
      }

      // Missed.
      this._attempts++;
      this._streak = 0;
      this._attemptInRound++;
      this._wordMisses.set(word.word, (this._wordMisses.get(word.word) || 0) + 1);
      this.audio?.sfxWrongBlend?.();

      const reply = root.Coach.respond({
        attempt: this._attemptInRound,
        skill,
        given: result.given,
        correct: result.expected,
        phonemes: word.phonemes || [],
        word: word.word,
      });
      const nudge = {
        first: 'Listen to the start of the word.',
        last: 'Listen to the end of the word.',
        middle: 'Listen for the sound in the middle.',
        rhyme: 'Listen for words that end the same.',
        'oral-blend': 'Try the sounds in order, from left to right.',
        blend: 'Try the sounds in order, from left to right.',
        'segment-it': 'Say the word slowly. Listen to each sound.',
        'sight-word': 'Look carefully at the whole word.',
        'vowel-pattern': 'Look at the letters that work together.',
        'syllable-split': 'Say the word. Listen for its beats.',
        'compound-split': 'Listen for the two smaller words.',
      };
      const cue = reply.stage === 'reteach' ? 'Watch the answer.' : nudge[skill] || 'Try once more.';
      this._say(cue, reply.stage === 'coach' ? 'coach' : 'reteach', 4200);

      if (reply.stage === 'reteach') {
        // The second miss costs health and ends the round with the answer
        // shown, rather than letting a child grind a single word forever.
        this._hit('riku', CHIP_DAMAGE);
        this.progress?.recordBlend?.(this.stage.id, word.word, false, false, word.phonemes || []);
        this._ladder()?.grade(word.word, false, { stage: this.stage.id });
        if (this._pattern.reveal) this._pattern.reveal(this._round);
        this._endRound(false);
      }
    }

    _completeRound(result, word, skill) {
      const combo = Math.min(COMBO_MAX, 1 + this._streak * COMBO_STEP);
      const clean = this._attemptInRound === 0 && !this._round?.hintUsed;
      // A correct button choice is useful practice, not proof that the
      // child read the word aloud or generated its spelling independently.
      const guidedMode = ['blend', 'oral-blend', 'sight-word', 'vowel-pattern'].includes(skill);
      const independent = clean && !guidedMode;
      // Combo is compressed into the multiplier rather than applied raw: at
      // full stretch it should reward mastery with a shorter fight, not turn
      // three lucky answers into an instant win.
      const base = this.bossMaxHp / this._roundsToWin;
      let dmg = Math.max(1, Math.round(base * (0.75 + 0.25 * combo) * (clean ? 1.15 : 0.75)));
      // A fixed list has no spare rounds to speed through: spread whatever
      // health is left over the words that are left, so the bar reaches
      // empty on the last word rather than three words early.
      if (this._pool) dmg = Math.max(1, Math.ceil(this.bossHp / (this._pool.length + 1)));
      if (this._lessonBlocks) {
        const left = this._lessonTotal - this._lessonSolved++;
        dmg = left <= 1 ? this.bossHp : Math.min(this.bossHp - 1, Math.ceil(this.bossHp / left));
      }
      if (this._round?.printBlend) {
        const finished = this._round;
        setTimeout(() => {
          if (!this._destroyed && !this._paused && this._round === finished) this.audio?.playWord?.(word.word);
        }, 430);
      }
      this.score += dmg * 3 + (clean ? 40 : 10);
      this._correctBlends++;
      this.audio?.sfxBossHit?.();
      if (dmg > 0) this._hit('boss', dmg, { crit: clean && this._streak >= 3 });

      if (clean) {
        const was = this._charge;
        this._charge = Math.min(this._chargeMax, this._charge + 1);
        if (was < this._chargeMax && this._charge >= this._chargeMax) {
          this._showBanner('RICE STORM READY — tap Riku!', '#FF7043');
          this.audio?.sfxStarPower?.();
        }
        if (!this._learned.has(word.word)) {
          this._learned.add(word.word);
          this.learnedWords = [...this._learned];
        }
      }
      this.progress?.recordBlend?.(this.stage.id, word.word, true, clean, word.phonemes || [], { independent });
      // Only a first-attempt answer moves a word up the ladder. Getting it
      // right after being told the answer is worth praise, not promotion.
      this._ladder()?.grade(word.word, clean, { stage: this.stage.id, maxBox: guidedMode ? 2 : undefined });
      this._say(this._round?.printBlend ? word.word : 'Well done!', 'praise', 900);
      this._endRound(true);
    }

    _endRound(won) {
      this.state = 'resolving';
      this._updateWordAudio();
      this._nextRoundAt = this._age + Math.round(ROUND_GAP_MS / 16.7);
      if (!won) this._checkLose();
    }

    _startGuardianWave() {
      this.state = 'guardian-wave';
      this._wave = { start: this._age, jumpAt: null, finishAt: null };
      this._banner = null;
      this.cancelPointer();
      if (this._hearBtn) this._hearBtn.hidden = true;
      if (this._hintBtn) this._hintBtn.hidden = true;
      if (this._jumpBtn) { this._jumpBtn.hidden = false; this._jumpBtn.disabled = true; }
      this._say('Get ready to jump!', 'warn', 4500);
      this.audio?.speakCue?.('Get ready to jump!');
    }

    _jumpGuardianWave() {
      const w = this._wave;
      if (this._paused || this.state !== 'guardian-wave' || !w || w.finishAt !== null
          || this._age - w.start < 60) return false;
      w.jumpAt = this._age;
      w.finishAt = this._age + 42;
      if (this._jumpBtn) this._jumpBtn.disabled = true;
      this.audio?.sfxJump?.();
      this._say('Nice jump!', 'praise', 1200);
      return true;
    }

    _updateGuardianWave() {
      const w = this._wave;
      const age = this._age - w.start;
      if (w.finishAt === null) {
        if (age >= 60 && this._jumpBtn) this._jumpBtn.disabled = false;
        if (age >= (this.relaxed ? 168 : 105)) {
          if (!this.relaxed) this._hit('riku', 12);
          else if (!root.REDUCED_MOTION) this._rikuKnock = -18;
          w.finishAt = this._age + 30;
          if (this._jumpBtn) this._jumpBtn.disabled = true;
          this._say('Jump when the wave starts.', 'coach', 1600);
          this._checkLose();
        } else if (age === 60) {
          this._say('Jump!', 'warn', 2000);
          this.audio?.speakCue?.('Jump!');
        }
        return;
      }
      if (this._age < w.finishAt) return;
      this._wave = null;
      if (this._jumpBtn) this._jumpBtn.hidden = true;
      if (this._hearBtn) this._hearBtn.hidden = false;
      if (this._hintBtn) this._hintBtn.hidden = false;
      this.canvas.focus?.({ preventScroll: true });
      this._nextRound();
    }

    _checkLose() {
      if (this.rikuHp <= 0 && !this.done) {
        this.done = true;
        this.outcome = 'defeat';
        this.state = 'done';
        this.audio?.sfxHurt?.();
      }
    }

    _win() {
      if (this.done) return;
      this.state = 'boss-defeated';
      this._defeatFrames = FINALE;
      this._banner = null;
      if (this._coachEl) {
        this._coachEl.textContent = '';
        this._coachEl.hidden = true;
      }
      for (const control of [this._hearBtn, this._hintBtn, this._listen, this._jumpBtn, this._readyBtn, this._primerHear]) {
        if (control) control.hidden = true;
      }
      this.audio?.sfxVictory?.();
    }

    // ── Per-frame ────────────────────────────────────────────
    update(dt = 1 / 60) {
      if (this._paused || this.done) return;
      // Hit-stop. Nothing advances for a few frames after an impact — this is
      // what separates "the number changed" from "that landed".
      if (this._freeze > 0) { this._freeze--; return; }
      this._age++;
      if (this._bossShake > 0) this._bossShake--;
      if (this._rikuShake > 0) this._rikuShake--;
      if (this._flash > 0) this._flash = Math.max(0, this._flash - 0.03);
      this._bossFlash = Math.max(0, this._bossFlash - 0.07);
      this._rikuFlash = Math.max(0, this._rikuFlash - 0.07);
      if (this._rikuHurtHold > 0) this._rikuHurtHold--;
      if (this._rikuSwingHold > 0) this._rikuSwingHold--;
      this._bossKnock *= 0.86;
      this._rikuKnock *= 0.86;
      // Health bars chase the real value so the loss is legible as movement.
      this._bossHpShown += (this.bossHp - this._bossHpShown) * 0.10;
      this._rikuHpShown += (this.rikuHp - this._rikuHpShown) * 0.10;

      for (let i = this._slashFx.length - 1; i >= 0; i--) {
        if (++this._slashFx[i].age > this._slashFx[i].life) this._slashFx.splice(i, 1);
      }
      for (let i = this._shards.length - 1; i >= 0; i--) {
        const p = this._shards[i];
        p.age++; p.x += p.vx; p.y += p.vy; p.vy += 0.28; p.vx *= 0.98;
        if (p.age > p.life) this._shards.splice(i, 1);
      }
      if (this._banner && ++this._banner.age > this._banner.life) this._banner = null;
      if (this._specialFx > 0) {
        this._specialFx--;
        if (!root.REDUCED_MOTION && this._specialFx === STORM_FRAMES - 21) {
          this._bossKnock = 29;
          this._bossShake = 12;
          this._freeze = 5;
          this.audio?.sfxBossHit?.();
        }
      }

      const pct = this.bossHp / this.bossMaxHp;
      const phase = this._lessonBlocks || this.stage.focusedLesson ? 1 : pct <= BOSS_PHASE_3 ? 3 : pct <= BOSS_PHASE_2 ? 2 : 1;
      if (phase !== this._bossPhase) {
        this._bossPhase = phase;
        this._say(phase === 3 ? 'The boss is enraged!' : 'The boss speeds up!', 'warn', 2200);
      }

      if (this.state === 'primer') { this._primerAge++; return; }
      if (this.state === 'boss-defeated') {
        if (--this._defeatFrames <= 0) { this.done = true; this.outcome = 'victory'; this.state = 'done'; }
        return;
      }
      if (this.state === 'guardian-wave') { this._updateGuardianWave(); return; }
      if (this.state === 'resolving') {
        if (this._age >= this._nextRoundAt) {
          if (this.bossHp <= 0 && (!this._lessonBlocks || this._lessonSolved >= this._lessonTotal)) this._win();
          else if (this.rikuHp <= 0) this._checkLose();
          else if (this.stage.isBoss && this._lessonBlocks && this._lessonForRound()?.index !== this._lessonIndex
                   && this._lessonForRound()?.index % 2 === 1) this._startGuardianWave();
          else if (!this._pool && !this.stage.isBoss && this.stage.focusedLesson && this._correctBlends && !this._practiceWaveDone) {
            this._practiceWaveDone = true;
            this._startGuardianWave();
          } else this._nextRound();
        }
        return;
      }
      if (this.state !== 'duel' || !this._round || !this._pattern) return;

      const env = { ...this._layout(), relaxed: this.relaxed, phase: this._bossPhase, age: this._age };
      // Slow the moving targets during the sword sweep. Input stays live.
      if (!root.REDUCED_MOTION && this._specialFx > 15 && this._specialFx % 3) return;
      const events = this._pattern.update(this._round, dt, env) || {};
      // A rune that reaches the player is a hit taken — the only way the
      // clock can hurt you, and only when relaxed mode is off.
      if (events.breached) {
        this._hit('riku', CHIP_DAMAGE);
        this._streak = 0;
        this.audio?.sfxHurt?.();
        this._say(this._pattern.id === 'echo-duel' ? 'Listen for the matching ending.' : 'It got through. Watch the order.', 'coach', 2200);
        this._checkLose();
      }
      if (events.complete) this._apply({ correct: true, complete: true, expected: events.expected });
    }

    draw() {
      const ctx = this.ctx;
      const L = this._layout();
      // Only the scenery and fighters move. All touch targets stay in screen space.
      ctx.save();
      const arena = this._arenaCamera(ctx, L);
      this._drawArena(ctx, arena);
      ctx.restore();
      if (this.state === 'duel' && this._round && this._pattern) {
        this._pattern.draw(this._round, ctx,
          { ...L, relaxed: this.relaxed, phase: this._bossPhase, age: this._age });
      }
      if (this.state === 'primer' && !this._demo) this._drawPrimer(ctx, L);
      if (this.state === 'boss-defeated') {
        this._drawVictory(ctx, L);
        if (this._paused) this._drawPause(ctx, L);
        return;
      }
      this._drawShards(ctx);
      this._drawSlashes(ctx);
      this._drawHud(ctx, L);
      this._drawCharge(ctx, L);
      if (this._banner) this._drawBanner(ctx, L);
      if (this._paused) this._drawPause(ctx, L);
    }

    // ── Rendering ────────────────────────────────────────────
    // Painted once into the arena cache. The front rail meets the fighters'
    // feet, with perspective seams leading back towards the vanishing point.
    _paintPlatform(ctx, { W, H, floorY: y }) {
      const accent = ['#ffc653', '#6ff5ac', '#ff98b5', '#5de3ce', '#95e7ff', '#ff6632'][this.stage.world - 1] || '#ffd283';
      const rise = Math.min(28, H * .046);
      ctx.save();
      const wood = ctx.createLinearGradient(0, y - rise, 0, H);
      wood.addColorStop(0, '#40223a');
      wood.addColorStop(rise / (H - y + rise), '#a3573a');
      wood.addColorStop(.38, '#372036');
      wood.addColorStop(1, '#100f24');
      ctx.fillStyle = wood;
      ctx.fillRect(0, y - rise, W, H - y + rise);
      ctx.strokeStyle = '#2b1826'; ctx.lineWidth = 2;
      ctx.beginPath();
      for (let x = -W; x <= W; x += 62) {
        ctx.moveTo(W / 2 + x * .84, y - rise);
        ctx.lineTo(W / 2 + x, y + 5);
      }
      ctx.stroke();
      ctx.fillStyle = '#211328'; ctx.fillRect(0, y + 3, W, H - y);
      ctx.fillStyle = accent;
      ctx.fillRect(0, y - rise, W, 1);
      ctx.fillRect(0, y + 1, W, 3);
      ctx.globalAlpha = .35; ctx.fillRect(0, y + 7, W, 1);
      // Overlapping scales under the rail echo a traditional wave motif.
      ctx.strokeStyle = accent; ctx.lineWidth = 1; ctx.globalAlpha = .14;
      for (let row = 0; row < 3; row++) {
        ctx.beginPath();
        for (let x = -20 + row % 2 * 20; x < W + 20; x += 40) {
          for (let radius = 6; radius <= 18; radius += 6) {
            ctx.moveTo(x - radius, y + 26 + row * 13);
            ctx.arc(x, y + 26 + row * 13, radius, Math.PI, Math.PI * 2);
          }
        }
        ctx.stroke();
      }
      ctx.restore();
    }

    _arenaCamera(ctx, L) {
      if (root.REDUCED_MOTION || root.LOW_FX) return L;
      let zoom = 0, pivot = .5;
      if (this._wave) {
        const age = this._age - this._wave.start;
        zoom = .11 * ease(age / 60) * (1 - ease((age - 60) / 18));
        pivot = .91;
      } else if (this.state === 'boss-defeated') {
        const f = FINALE - this._defeatFrames;
        zoom = .14 * ease(f / 17) * (1 - ease((f - 17) / 12)) + .18 * ease((f - 36) / 40);
        pivot = .1 + .4 * ease((f - 17) / 16);
      }
      if (!zoom) return L;
      ctx.translate(-zoom * L.W * pivot, -zoom * L.H * .62);
      ctx.scale(1 + zoom, 1 + zoom);
      // Dolly the background farther than the foreground. Reserve room
      // for the full silhouette at both edges during the push-in.
      const inset = zoom * L.W / (1 + zoom);
      return {
        ...L,
        riku: { ...L.riku, x: L.riku.x + inset * pivot },
        boss: { ...L.boss, x: L.boss.x - inset * (1 - pivot) },
      };
    }

    _arenaLight(ctx, L, colour) {
      if (root.LOW_FX || root.REDUCED_MOTION) return;
      const t = this._age / 90;
      ctx.save();
      const beam = ctx.createLinearGradient(0, 0, 0, L.floorY);
      beam.addColorStop(0, colour + '38');
      beam.addColorStop(1, colour + '00');
      ctx.fillStyle = beam;
      for (let i = 0; i < 5; i++) {
        const x = L.W * (.13 + i * .24 + .045 * Math.sin(t + i));
        ctx.beginPath();
        ctx.moveTo(x, 0); ctx.lineTo(x + L.W * .035, 0);
        ctx.lineTo(x - L.W * .12, L.floorY); ctx.lineTo(x - L.W * .26, L.floorY);
        ctx.fill();
      }
      ctx.restore();
    }

    // Radiating blades of light, clipped by the canvas. Use simulation time
    // throughout so pausing or repainting never advances the effects.
    _rays(ctx, x, y, radius, colour, alpha) {
      if (alpha <= 0) return;
      ctx.save();
      ctx.translate(x, y);
      ctx.globalAlpha = alpha;
      const fan = ctx.createRadialGradient(0, 0, 0, 0, 0, radius);
      fan.addColorStop(0, '#fffce0'); fan.addColorStop(.42, colour); fan.addColorStop(1, colour + '00');
      ctx.fillStyle = fan;
      const count = root.LOW_FX ? 10 : 20;
      if (!root.REDUCED_MOTION) ctx.rotate(this._age * .009);
      ctx.beginPath();
      for (let i = 0; i < count; i++) {
        ctx.moveTo(0, 0); ctx.lineTo(radius, -radius * .045);
        ctx.lineTo(radius, radius * (i % 2 ? .025 : .10));
        ctx.rotate(2 * Math.PI / count);
      }
      ctx.fill();
      ctx.restore();
    }

    _drawArena(ctx, L) {
      const key = `${this.stage.arenaBg || this.stage.bg || 'none'}@${L.W}x${L.H}`;
      const sp = this.sprites[this.stage.arenaBg] || this.sprites[this.stage.bg];
      if (sp && sp.complete && sp.naturalWidth > 0) {
        if (!this._bgCache || this._bgKey !== key) {
          const c = document.createElement('canvas');
          c.width = Math.max(1, L.W); c.height = Math.max(1, L.H);
          const g = c.getContext('2d');
          const s = Math.max(L.W / sp.naturalWidth, L.H / sp.naturalHeight);
          g.drawImage(sp, (L.W - sp.naturalWidth * s) / 2, (L.H - sp.naturalHeight * s) / 2,
                      sp.naturalWidth * s, sp.naturalHeight * s);
          const veil = g.createLinearGradient(0, 0, 0, L.H);
          veil.addColorStop(0, 'rgba(8,20,32,0.74)');
          veil.addColorStop(0.45, 'rgba(8,20,32,0.16)');
          veil.addColorStop(1, 'rgba(8,20,32,0.65)');
          g.fillStyle = veil; g.fillRect(0, 0, L.W, L.H);
          this._paintPlatform(g, L);
          this._bgCache = c; this._bgKey = key;
        }
        ctx.drawImage(this._bgCache, 0, 0);
      } else {
        const g = ctx.createLinearGradient(0, 0, 0, L.H);
        g.addColorStop(0, '#1a2140'); g.addColorStop(1, '#0b0f1f');
        ctx.fillStyle = g; ctx.fillRect(0, 0, L.W, L.H);
      }

      const colour = accents[this.stage.world - 1] || accents[0];
      this._arenaLight(ctx, L, colour);
      if (root.UI) root.UI.atmosphere(ctx, this.stage, L.W, L.H, this._age);

      if (!sp?.naturalWidth) this._paintPlatform(ctx, L);

      const w = this._wave;
      if (w) {
        const age = this._age - w.start;
        const duration = this.relaxed ? 108 : 45;
        const charging = age < 60;
        // Continue from the actual launch position even on a last-frame jump.
        const start = w.jumpAt === null ? age : w.jumpAt - w.start;
        const progress = unit((start - 60) / duration);
        const travel = w.jumpAt === null ? progress :
          progress + (1.22 - progress) * ease((this._age - w.jumpAt) / 34);
        const x = L.boss.x + (L.riku.x - L.boss.x) * travel;
        if (charging && !root.REDUCED_MOTION) {
          this._rays(ctx, L.boss.x, L.floorY - L.boss.size * .4, L.boss.size * 1.6, colour, age / 100);
        }
        ctx.save();
        ctx.translate(x, L.floorY - 3);
        if (w.finishAt !== null) ctx.globalAlpha = unit((w.finishAt - this._age) / 18);
        const size = Math.min(1, L.H / 430, L.W / 480) * (charging ? .4 + .6 * age / 60 : 1);
        ctx.scale(size, size);
        if (!charging && !root.REDUCED_MOTION) {
          ctx.fillStyle = colour;
          for (let i = 0; i < (root.LOW_FX ? 3 : 9); i++) {
            const t = ((age + i * 7) % 19) / 19;
            const y = -8 - (i % 4 + 1) * 13 * Math.sin(t * Math.PI);
            ctx.fillRect(16 + t * 122, y, 28 * (1 - t), 3);
          }
          ctx.strokeStyle = colour; ctx.lineWidth = 4;
          ctx.beginPath(); ctx.arc(20, -5, 52, Math.PI, Math.PI * 1.55); ctx.stroke();
        }
        const flare = ctx.createRadialGradient(0, -10, 0, 0, -10, 55);
        flare.addColorStop(0, '#fff6a1'); flare.addColorStop(.42, colour + 'cc'); flare.addColorStop(1, '#ff3c0000');
        ctx.fillStyle = flare; ctx.fillRect(-56, -66, 112, 112);
        ctx.fillStyle = colour; ctx.strokeStyle = '#fff4b0'; ctx.lineWidth = 2;
        ctx.beginPath(); ctx.moveTo(-30, 0);
        ctx.quadraticCurveTo(-20, -26, 16, -40);
        ctx.quadraticCurveTo(-3, -19, 32, -24);
        ctx.lineTo(12, -9); ctx.lineTo(54, -8); ctx.lineTo(30, 0);
        ctx.closePath(); ctx.fill(); ctx.stroke();
        ctx.fillStyle = '#fff8c6';
        ctx.beginPath(); ctx.moveTo(-24, 0); ctx.quadraticCurveTo(-14, -15, 0, -20);
        ctx.lineTo(-6, -6); ctx.lineTo(30, -4); ctx.lineTo(0, 0); ctx.fill();
        ctx.restore();
      }
      const final = this.state === 'boss-defeated';
      const frame = final ? (root.REDUCED_MOTION ? FINALE : FINALE - this._defeatFrames) : 0;
      if (final) {
        ctx.fillStyle = 'rgba(15,8,39,' + (.48 * ease(frame / 16)) + ')';
        ctx.fillRect(0, 0, L.W, L.H);
        this._rays(ctx, L.W / 2, L.floorY - L.riku.size * .55, L.H * .86, colour, .62 * ease((frame - 36) / 28));
      }
      const jumping = w && w.jumpAt !== null;
      const jumpLift = jumping ? Math.max(0, Math.sin(Math.PI * (this._age - w.jumpAt) / 42)) * L.riku.size * .5 : 0;
      const riku = { ...L.riku, y: L.riku.y - jumpLift };
      if (final) {
        const dash = ease((frame - 15) / 14);
        riku.x += (L.W / 2 - riku.x) * dash;
        riku.y -= Math.sin(dash * Math.PI) * riku.size * .35;
      } else if (this._specialFx > 0 && !root.REDUCED_MOTION) {
        const age = STORM_FRAMES - this._specialFx;
        const t = Math.min(1, Math.max(0, (age - STORM_WINDUP) / 12));
        const dash = Math.sin(t * Math.PI / 2) * Math.min(1, this._specialFx / 16);
        const reach = Math.max(0, L.boss.x - L.riku.x - L.boss.size * .52 - riku.size * .36);
        const x = reach * dash;
        ctx.save();
        ctx.fillStyle = 'rgba(31,19,51,' + (.38 * Math.min(1, age / 7, this._specialFx / 10)) + ')';
        ctx.fillRect(0, 0, L.W, L.H);
        if (!root.LOW_FX && x > 0 && age <= 22) {
          for (let n = 1; n <= 3; n++) {
            ctx.globalAlpha = .32 / n;
            this._drawFighter(ctx, { ...riku, x:riku.x + x * (1 - n * .19) }, this.sprites['riku-strike'], 0);
          }
        }
        ctx.restore();
        riku.x += x;
        riku.y -= Math.sin(t * Math.PI) * riku.size * .26;
      }
      // The blade trail stays behind the fighters and answer tiles.
      if (this._specialFx > 0) this._drawSpecial(ctx, L);
      root.TrailGear?.cape(ctx, this._gear, riku.x, riku.y, riku.size, 1, this._age);
      this._drawFighter(ctx, riku, this.sprites[jumping ? 'riku-jump' : this._resolveRikuSpriteKey()],
                        this._rikuShake, this._rikuFlash, this._rikuKnock,
                        this._rikuHurtHold > 0 ? HURT_TINT : WHITE_TINT);
      // Wind up before the floor wave. Keep the shape cue readable even
      // with motion effects disabled, and don't require alternate boss art.
      const windup = w && this._age - w.start < 60;
      const boss = windup ? { ...L.boss, size: L.boss.size * (root.REDUCED_MOTION ? .95 : .92 - .06 * Math.sin((this._age - w.start) / 60 * Math.PI)) } : L.boss;
      if (frame >= 52) return;
      ctx.save();
      ctx.globalAlpha = 1 - ease((frame - 31) / 21);
      this._drawFighter(ctx, boss, this.sprites[this._resolveBossSpriteKey()],
                        this._bossShake, this._bossFlash, this._bossKnock, WHITE_TINT);
      ctx.restore();
      if (frame >= 20) this._finishingCut(ctx, L, frame, colour);

      if (this._flash > 0) {
        ctx.fillStyle = `rgba(255,255,255,${this._flash})`;
        ctx.fillRect(0, 0, L.W, L.H);
      }
    }

    /**
     * Boss art is never mirrored here. The sprites were generated facing
     * inconsistent directions, so a flip at draw time is wrong for one group
     * or the other whichever way it is set — that is how the boss ended up
     * facing away from the fight. tools/normalise-facing.js fixes the data so
     * every boss already faces the player, and this stays a plain blit.
     */
    _drawFighter(ctx, spot, sprite, shake, flash = 0, knock = 0, tintColour = WHITE_TINT) {
      const sx = shake > 0 && !root.REDUCED_MOTION ? (Math.random() - 0.5) * shake : 0;
      const bob = Math.sin(this._age * 0.045) * spot.size * 0.02;
      const drawable = sprite && sprite.complete && sprite.naturalWidth > 0;

      // Fit the *drawn character*, not the image file.
      //
      // Sprite frames carry wildly different amounts of empty space —
      // riku-idle's character fills 46% of its frame's height, riku-hurt's
      // fills 86%. Scaling by frame height therefore drew Riku at about half
      // the size he was meant to be, and made him almost double the moment
      // the hurt pose swapped in. Measuring the opaque box once per sprite
      // makes every pose and every boss render at the size the layout asks
      // for, and turns a pose swap into a pose swap rather than a size jump.
      const MARGIN = 6;
      let w = 0, h = 0, dx = 0, dy = 0;
      if (drawable) {
        const box = this._contentBox(sprite);
        const ar = sprite.naturalWidth / sprite.naturalHeight;
        // A squash on impact reads as force before the eye finds the number.
        const squash = 1 + flash * 0.12;
        // Even the wide follow-through must leave room for the guardian.
        const frameWidth = Math.min(spot.maxWidth ?? Infinity,
          sprite.gameAnchorX == null ? Infinity : this.W - 2 * MARGIN);
        const maxH = frameWidth / (ar * squash);
        const fullH = Math.min(spot.size / box.h, maxH);
        const fullW = fullH * ar;
        w = fullW * squash;
        h = fullH / squash;
        dx = -(sprite.gameAnchorX ?? box.cx) * w;  // keep Riku planted as the blade extends
        dy = -h + bob + (1 - box.bottom) * h;     // and its feet on spot.y
      }

      // Keep a knocked-back fighter on screen. Riku stands near the left edge
      // and a hard hit used to shove a third of him past it — clamping needs
      // the drawn width, which is why it happens after the geometry above and
      // not before it.
      let originX = spot.x + sx + knock;
      if (drawable) {
        originX = Math.max(MARGIN - dx, Math.min(this.W - MARGIN - dx - w, originX));
      }

      ctx.save();
      ctx.translate(originX, spot.y);
      ctx.fillStyle = 'rgba(0,0,0,0.28)';
      ctx.beginPath();
      ctx.ellipse(0, 2, spot.size * 0.30, 9, 0, 0, Math.PI * 2);
      ctx.fill();
      if (drawable) {
        ctx.drawImage(sprite, dx, dy, w, h);
        if (flash > 0.02) {
          const tint = this._tinted(sprite, tintColour);
          if (tint) {
            ctx.globalAlpha = flash * (tintColour === HURT_TINT ? 0.85 : 0.72);
            ctx.drawImage(tint, dx, dy, w, h);
            ctx.globalAlpha = 1;
          }
        }
      }
      ctx.restore();
    }

    /**
     * The opaque bounding box of a sprite, as fractions of its frame:
     * `{ h, bottom, cx }` — height, where the bottom edge sits, and the
     * horizontal centre.
     *
     * Scanned once per sprite off a small downscaled copy: 128px is enough
     * for bounds accurate to well under a percent, and turns a scan of a
     * 1024x1536 frame from 1.5M pixel reads into about 16K.
     */
    _contentBox(sprite) {
      const key = sprite.src || sprite;
      const hit = this._boxCache.get(key);
      if (hit) return hit;

      const FULL = { h: 1, bottom: 1, cx: 0.5 };
      let box = FULL;
      try {
        const N = 128;
        const c = document.createElement('canvas');
        const ar = sprite.naturalWidth / sprite.naturalHeight;
        c.width = Math.max(1, Math.round(ar >= 1 ? N : N * ar));
        c.height = Math.max(1, Math.round(ar >= 1 ? N / ar : N));
        const g = c.getContext('2d', { willReadFrequently: true });
        g.drawImage(sprite, 0, 0, c.width, c.height);
        const data = g.getImageData(0, 0, c.width, c.height).data;
        let minX = c.width, maxX = -1, minY = c.height, maxY = -1;
        for (let y = 0; y < c.height; y++) {
          for (let x = 0; x < c.width; x++) {
            if (data[(y * c.width + x) * 4 + 3] > 16) {
              if (x < minX) minX = x;
              if (x > maxX) maxX = x;
              if (y < minY) minY = y;
              if (y > maxY) maxY = y;
            }
          }
        }
        if (maxY >= 0) {
          box = {
            h: (maxY - minY + 1) / c.height,
            bottom: (maxY + 1) / c.height,
            cx: (minX + maxX + 1) / 2 / c.width,
          };
        }
      } catch (_) {
        // A tainted or unreadable canvas: fall back to the whole frame,
        // which is what the engine did before this existed.
        box = FULL;
      }
      this._boxCache.set(key, box);
      return box;
    }

    /**
     * Which Riku to draw.
     *
     * The boss has had pose swaps since the rebuild — it flinches into its
     * `-hurt` art when it takes a hit — but Riku was hard-coded to
     * `riku-idle` and never changed. All he got on a hit was a white tint,
     * and he is a *white rice ball*, so the one cue that a child was losing
     * health was invisible on the character it was happening to.
     * `riku-hurt` has been in the sprite manifest the whole time, unused.
     *
     * The hurt pose is held longer than the tint (`_rikuHurtHold`) because a
     * pose that lasts four frames may as well not exist — the same lesson
     * the damage numbers taught.
     */
    _resolveRikuSpriteKey() {
      if (this.state === 'boss-defeated' && !root.REDUCED_MOTION) {
        const f = FINALE - this._defeatFrames;
        const pose = f < 15 ? 'riku-windup' : f < 35 ? 'riku-strike' : f < 48 ? 'riku-recover' : null;
        if (pose && this.sprites[pose]?.naturalWidth) return pose;
      }
      if (this.state === 'boss-defeated' && this.sprites['riku-victory']?.naturalWidth) return 'riku-victory';
      if (this._rikuHurtHold > 0 && this.sprites['riku-hurt']) return 'riku-hurt';
      if (this._specialFx > 0) {
        const frame = STORM_FRAMES - this._specialFx;
        const pose = root.REDUCED_MOTION || (frame >= STORM_WINDUP && frame < STORM_RECOVER)
          ? 'riku-strike' : frame < STORM_WINDUP ? 'riku-windup' : 'riku-recover';
        if (this.sprites[pose]?.complete && this.sprites[pose].naturalWidth > 0) return pose;
      }
      if (this._rikuSwingHold > 0) {
        const strike = this.sprites['riku-strike'];
        if (strike?.complete && strike.naturalWidth > 0) {
          return this._rikuSwingHold <= 5 && this.sprites['riku-recover']?.naturalWidth
            ? 'riku-recover' : 'riku-strike';
        }
        if (this.sprites['riku-run']) return 'riku-run';
      }
      return 'riku-idle';
    }

    _resolveBossSpriteKey() {
      // "base~tint" is a recoloured boss: its poses carry the same tint.
      const [baseKey, tint] = String(this.stage.bossFile).split('~');
      const sfx = tint ? `~${tint}` : '';
      const sp = this.sprites[this.stage.bossFile] || this.sprites[baseKey];
      const src = sp && typeof sp.src === 'string' ? sp.src : '';
      // Any image extension: pinning this to .png once silently disabled every
      // phase pose the moment the art moved to WebP.
      const m = src.match(/\/([A-Za-z0-9_-]+)\.[A-Za-z0-9]+(?:$|[?#])/);
      const species = (m ? m[1] : '').replace(/-(attack|hurt)$/, '');
      if ((this._bossShake > 6 || (this.state === 'boss-defeated' && this._defeatFrames <= FINALE - 29)) && species && this.sprites[`${species}-hurt${sfx}`]) return `${species}-hurt${sfx}`;
      if (species && this.sprites[`${species}-attack${sfx}`]
          && ((this.state === 'duel' && this._age % 240 < 40)
            || (this._wave && this._age - this._wave.start >= 44))) return `${species}-attack${sfx}`;
      if (!tint && species && this.sprites[species]) return species;
      return this.stage.bossFile;
    }

    _drawSlashes(ctx) {
      for (const s of this._slashFx) {
        const t = s.age / s.life;
        ctx.save();
        ctx.translate(s.x, s.y);
        ctx.rotate(s.angle);
        ctx.globalAlpha = 1 - t;
        ctx.strokeStyle = '#fff';
        ctx.lineWidth = 6 * (1 - t) + 1;
        ctx.beginPath();
        ctx.moveTo(-60 - t * 40, 0);
        ctx.lineTo(60 + t * 40, 0);
        ctx.stroke();
        ctx.restore();
      }
    }

    _drawShards(ctx) {
      for (const p of this._shards) {
        ctx.save();
        ctx.globalAlpha = Math.max(0, 1 - p.age / p.life);
        ctx.fillStyle = `hsl(${p.hue},100%,62%)`;
        ctx.beginPath();
        ctx.arc(p.x, p.y, p.r, 0, Math.PI * 2);
        ctx.fill();
        ctx.restore();
      }
    }

    _drawSpecial(ctx, L) {
      const age = STORM_FRAMES - this._specialFx;
      const calm = !!root.REDUCED_MOTION;
      const low = !!root.LOW_FX;
      const scale = Math.max(0.55, Math.min(1.6, L.riku.size / 112));
      const near = L.riku.x + L.riku.size * 0.25;
      const far = L.boss.x - L.boss.size * 0.13;
      const y = L.floorY - L.riku.size * 0.44;
      const impactY = L.floorY - L.boss.size * 0.46;
      // Draw a handful of almond-shaped grains. Deterministic positions keep
      // the motion continuous without new particles, textures, or randomness.
      const grain = (x, yy, size, angle) => {
        ctx.beginPath();
        ctx.ellipse(x, yy, size * scale, size * scale * 0.38, angle, 0, Math.PI * 2);
        ctx.fill();
      };
      ctx.save();
      if (age < STORM_WINDUP && !calm) {
        const charge = age / STORM_WINDUP;
        const radius = (1.9 - 0.8 * charge) * 22 * scale;
        ctx.globalAlpha = 0.58 + 0.22 * charge;
        ctx.strokeStyle = '#302222';
        ctx.lineWidth = 5 * scale;
        ctx.beginPath();
        ctx.ellipse(near, y, radius, radius * 0.68, -0.42, -0.4, 4.8);
        ctx.stroke();
        ctx.fillStyle = '#FFF2C0';
        for (let i = 0; i < (low ? 5 : 10); i++) {
          const angle = i * 2.4 + charge * 1.35;
          grain(near + Math.cos(angle) * radius, y + Math.sin(angle) * radius * 0.7, 3.7, angle);
        }
      } else {
        const travel = calm ? 1 : Math.min(1, (age - STORM_WINDUP) / 13);
        const fade = 1 - Math.max(0, (age - STORM_RECOVER) / (STORM_FRAMES - STORM_RECOVER));
        const tipX = near + (far - near) * (1 - (1 - travel) ** 2);
        const tipY = y + (impactY - y) * travel;
        // A tapered ink edge with a gold brush stroke, from sword to boss.
        const sweep = (lift, width, colour, alpha) => {
          const reach = tipX - near;
          ctx.globalAlpha = alpha * fade;
          ctx.fillStyle = colour;
          ctx.beginPath();
          ctx.moveTo(near, y + width * 0.38);
          ctx.bezierCurveTo(near + reach * 0.22, y - lift * 0.77,
                           near + reach * 0.72, tipY - lift, tipX, tipY);
          ctx.bezierCurveTo(near + reach * 0.70, tipY - lift + width * 1.2,
                           near + reach * 0.21, y - lift * 0.77 + width, near, y + width * 0.38);
          ctx.fill();
        };
        sweep(53 * scale, 20 * scale, '#382522', 0.82);
        sweep(49 * scale, 12 * scale, root.TrailGear?.blade(this._gear) || '#F3AC47', 0.97);
        sweep(47 * scale, 4 * scale, '#FFF0B0', 0.9);
        if (!calm && !low) sweep(-24 * scale, 7 * scale, '#F6C477', 0.55);
        if (travel >= 0.80) {
          const outward = calm ? 0 : Math.max(0, (age - 19) / 21);
          ctx.globalAlpha = fade * (0.88 - outward * 0.35);
          ctx.fillStyle = '#FFF1C7';
          for (let i = 0; i < (calm || low ? 5 : 12); i++) {
            const angle = Math.PI + i * 2.4;
            const radius = (14 + (i % 4) * 6 + outward * (32 + i * 3)) * scale;
            grain(far + Math.cos(angle) * radius, impactY + Math.sin(angle) * radius * 0.67, 3.7, angle);
          }
        }
      }
      ctx.restore();
    }

    /**
     * Put the charge meter near Riku in portrait and above the combat lane
     * in landscape so it never obscures the first printed sound.
     */
    _drawCharge(ctx, L) {
      const full = this._charge >= this._chargeMax;
      const w = L.riku.size * 0.9, h = 9;
      const x = Math.max(8, L.riku.x - w / 2);
      const y = L.W >= L.H ? 70 : L.riku.y - L.riku.size - 18;
      ctx.save();
      ctx.fillStyle = 'rgba(0,0,0,0.55)';
      ctx.beginPath(); ctx.roundRect(x - 2, y - 2, w + 4, h + 4, 6); ctx.fill();
      const pct = this._charge / this._chargeMax;
      if (pct > 0) {
        const pulse = full ? 0.75 + Math.sin(this._age * 0.2) * 0.25 : 1;
        ctx.globalAlpha = pulse;
        const g = ctx.createLinearGradient(x, 0, x + w, 0);
        g.addColorStop(0, '#FFB300'); g.addColorStop(1, '#FF7043');
        ctx.fillStyle = g;
        ctx.beginPath(); ctx.roundRect(x, y, w * pct, h, 4); ctx.fill();
        ctx.globalAlpha = 1;
      }
      if (full) {
        ctx.fillStyle = '#FFD54F';
        ctx.font = '900 11px "Nunito", system-ui';
        ctx.textAlign = 'center';
        ctx.fillText('TAP RIKU', x + w / 2, L.W >= L.H ? y + 24 : y - 6);
      }
      ctx.restore();
    }

    _drawStormPortrait(ctx, L, b, opacity) {
      // Give the wind-up its own signature card, without moving the existing
      // dash/impact beats or drawing over the answer tiles or touch buttons.
      const wide = L.W >= L.H;
      const w = Math.min(wide ? L.W * 0.225 : L.W * 0.68, 244);
      const h = Math.min(60, Math.round(L.H * (wide ? 0.13 : 0.075)) - (wide ? 0 : 4));
      const x = wide ? Math.max(12, L.W * 0.022) : (L.W - w) * 0.5;
      const y = wide ? Math.round(L.H * 0.86) - h * 0.5 : L.floorY + 6;
      const pose = this.sprites['riku-windup'] || this.sprites['riku-idle'];
      const studio = this.sprites['riku-studio-storm'];
      const studioReady = studio?.complete && studio.naturalWidth === 1152 && studio.naturalHeight === 192;
      if (w < 140 || h < 30 || (!studioReady && (!pose?.complete || !pose.naturalWidth))) return false;
      const edge = h * 0.25;
      const shape = () => {
        ctx.beginPath();
        ctx.moveTo(x + edge, y);
        ctx.lineTo(x + w, y);
        ctx.lineTo(x + w - edge, y + h);
        ctx.lineTo(x, y + h);
        ctx.closePath();
      };
      ctx.save();
      ctx.globalAlpha = opacity;
      shape();
      ctx.save();
      ctx.clip();
      ctx.fillStyle = '#211C2F';
      ctx.fillRect(x, y, w, h);
      ctx.fillStyle = '#5F3841';
      ctx.beginPath();
      ctx.moveTo(x, y);
      ctx.lineTo(x + w * 0.40, y);
      ctx.lineTo(x + w * 0.33, y + h);
      ctx.lineTo(x, y + h);
      ctx.fill();
      // Zoom on the face using the approved pose and never mirror the art.
      // Clip the portrait to its own side so it cannot obscure the label.
      ctx.save();
      ctx.beginPath();
      ctx.rect(x, y, w * 0.39, h);
      ctx.clip();
      if (studioReady) {
        // Six authored Blender poses, held on the final frame. Presentation
        // follows the existing banner clock; the attack and answer timing
        // never wait on the artwork. No mirroring or full-screen flash.
        const frame = Math.min(5, Math.max(0, Math.floor((b.age || 0) / 5)));
        const side = Math.min(h * 1.18, w * 0.45);
        ctx.drawImage(studio, frame * 192, 0, 192, 192,
          x + w * 0.21 - side * 0.5, y + h * 0.52 - side * 0.5, side, side);
      } else {
        this._drawFighter(ctx, { x: x + w * 0.22, y: y + h * 1.55,
          size: h * 1.45, maxWidth: w * 0.57 }, pose, 0);
      }
      ctx.restore();
      ctx.font = `900 ${Math.min(23, h * 0.42)}px "Nunito", system-ui`;
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillStyle = b.color;
      ctx.fillText(b.text, x + w * 0.69, y + h * 0.52, w * 0.51);
      ctx.restore();
      shape();
      ctx.lineWidth = 2;
      ctx.strokeStyle = '#DCA869';
      ctx.stroke();
      ctx.restore();
      return true;
    }

    _drawBanner(ctx, L) {
      const b = this._banner;
      const t = b.age / b.life;
      const pop = t < 0.2 ? t / 0.2 : 1;
      ctx.save();
      if (b.style === 'storm') {
        const opacity = Math.min(1, t * 14 + 0.42, (1 - t) * 2.7);
        if (!root.REDUCED_MOTION && this._drawStormPortrait(ctx, L, b, opacity)) {
          ctx.restore();
          return;
        }
        ctx.globalAlpha = opacity;
        const y = L.W >= L.H ? L.H * .87 : L.field.y + L.field.h + 27;
        ctx.translate(L.W / 2, y);
        const w = Math.min(171, L.W * 0.46), h = 13;
        ctx.fillStyle = '#302623';
        ctx.strokeStyle = '#D79D55';
        ctx.lineWidth = 1.6;
        ctx.beginPath();
        ctx.moveTo(-w / 2 + 8, -h);
        ctx.lineTo(w / 2, -h);
        ctx.lineTo(w / 2 - 8, h);
        ctx.lineTo(-w / 2, h);
        ctx.closePath();
        ctx.fill();
        ctx.stroke();
        ctx.font = '900 17px "Nunito", system-ui';
        ctx.textAlign = 'center';
        ctx.textBaseline = 'middle';
        ctx.fillStyle = b.color;
        ctx.fillText(b.text, 0, 1);
        ctx.restore();
        return;
      }
      ctx.globalAlpha = Math.min(1, (1 - t) * 2.2);
      ctx.translate(L.W / 2, L.field.y + L.field.h + 40);
      ctx.scale(0.75 + pop * 0.35, 0.75 + pop * 0.35);
      ctx.font = '900 30px "Nunito", system-ui';
      ctx.textAlign = 'center';
      ctx.lineWidth = 6;
      ctx.strokeStyle = 'rgba(0,0,0,0.65)';
      ctx.strokeText(b.text, 0, 0);
      ctx.fillStyle = b.color;
      ctx.fillText(b.text, 0, 0);
      ctx.restore();
    }

    /**
     * Damage numbers.
     *
     * The shape of the animation is the whole point: punch in oversized,
     * settle, hold still while it is read, then leave. The previous version
     * faded linearly from frame zero, so the number was already half gone by
     * the time the eye found it.
     */
    /**
     * A flat-coloured copy of a sprite, cached per sprite *and per colour*.
     *
     * White works on the bosses, which are mostly saturated. It does not
     * work on Riku, who is a white rice ball — hence HURT_TINT.
     */
    _tinted(sprite, colour = WHITE_TINT) {
      const key = `${sprite.src || sprite}|${colour}`;
      let c = this._tintCache.get(key);
      if (c) return c;
      const w = sprite.naturalWidth, h = sprite.naturalHeight;
      if (!w || !h) return null;
      const cap = 320;                       // the flash never needs full res
      const s = Math.min(1, cap / Math.max(w, h));
      c = document.createElement('canvas');
      c.width = Math.max(1, Math.round(w * s));
      c.height = Math.max(1, Math.round(h * s));
      const g = c.getContext('2d');
      g.drawImage(sprite, 0, 0, c.width, c.height);
      g.globalCompositeOperation = 'source-atop';
      g.fillStyle = colour;
      g.fillRect(0, 0, c.width, c.height);
      this._tintCache.set(key, c);
      return c;
    }

    _drawHud(ctx, L) {
      const marginL = 64, marginR = 116;
      const barW = Math.min(L.W * 0.42, 200, (L.W - marginL - marginR - 24) / 2);
      /**
       * `ghost` is the value the bar is still draining from. The white band
       * between it and the real value is exactly the damage just taken, held
       * on screen for about a second — the clearest read there is on "how
       * much did that cost me".
       */
      const bar = (x, pct, ghost, c1, c2, label, right) => {
        ctx.fillStyle = 'rgba(0,0,0,0.65)';
        ctx.beginPath(); ctx.roundRect(x - 3, 39, barW + 6, 24, 13); ctx.fill();
        ctx.lineWidth = 1.5; ctx.strokeStyle = '#ffda89'; ctx.stroke();
        ctx.fillStyle = 'rgba(255,255,255,0.07)';
        ctx.beginPath(); ctx.roundRect(x, 42, barW, 18, 9); ctx.fill();

        if (ghost > pct + 0.001) {
          ctx.fillStyle = 'rgba(255,255,255,0.85)';
          ctx.beginPath(); ctx.roundRect(x, 42, barW * ghost, 18, 9); ctx.fill();
        }
        if (pct > 0) {
          const g = ctx.createLinearGradient(x, 42, x, 60);
          g.addColorStop(0, c1); g.addColorStop(1, c2);
          ctx.fillStyle = g;
          ctx.beginPath(); ctx.roundRect(x, 42, barW * pct, 18, 9); ctx.fill();
          ctx.fillStyle = 'rgba(255,255,255,0.28)';
          ctx.beginPath(); ctx.roundRect(x + 2, 44, Math.max(0, barW * pct - 4), 6, 3); ctx.fill();
        }
        ctx.font = '800 11px "Nunito", system-ui';
        ctx.fillStyle = '#fff';
        ctx.textAlign = right ? 'right' : 'left';
        if (root.UI) root.UI.text(ctx, label, right ? x + barW : x, 31, barW, 11, '#fff', right ? 'right' : 'left');
        else ctx.fillText(label, right ? x + barW : x, 33);
      };
      const rp = Math.max(0, this.rikuHp / this.rikuMaxHp);
      const bp = Math.max(0, this.bossHp / this.bossMaxHp);
      bar(marginL, rp, Math.max(0, this._rikuHpShown / this.rikuMaxHp),
          rp > 0.5 ? '#6DD56B' : rp > 0.25 ? '#FFCA28' : '#FF5252', '#2E7D32',
          'RIKU', false);
      bar(L.W - marginR - barW, bp, Math.max(0, this._bossHpShown / this.bossMaxHp),
          '#FF7043', '#B71C1C',
          this.stage.bossName || 'Boss', true);

      if (this._round && this._pattern && this.state === 'duel' && (L.W >= 620 || this._activeLesson)) {
        ctx.save();
        ctx.font = 'bold 15px "Nunito", system-ui';
        ctx.textAlign = 'center';
        ctx.fillStyle = 'rgba(0,0,0,0.5)';
        const label = this._activeLesson
          ? `Part ${this._activeLesson.index + 1}/${this._lessonBlocks.length} · ${this._activeLesson.solved}/${this._activeLesson.rounds}`
          : this._round.printBlend ? 'Blend the sounds' : this._pattern.title;
        const w = ctx.measureText(label).width;
        ctx.beginPath(); ctx.roundRect(L.W / 2 - w / 2 - 12, 4, w + 24, 22, 11); ctx.fill();
        ctx.fillStyle = '#EAF2FF';
        ctx.fillText(label, L.W / 2, 20);
        ctx.restore();
      }
    }

    /**
     * First-encounter primer: the one time a child is told what a new
     * mechanic's verb actually is. Blocks play until dismissed, because a
     * mechanic explained while sounds are already closing in is not explained.
     */
    _drawPrimer(ctx, L) {
      ctx.save();
      ctx.fillStyle = 'rgba(4,8,20,0.82)';
      ctx.fillRect(0, 0, L.W, L.H);

      const cw = Math.min(L.W * 0.78, 560);
      const ch = Math.min(L.H * 0.56, 250);
      const cx = L.W / 2, cy = L.H * 0.44;
      const pop = Math.min(1, this._primerAge / 12);

      ctx.translate(cx, cy);
      ctx.scale(0.9 + pop * 0.1, 0.9 + pop * 0.1);
      ctx.globalAlpha = pop;

      const g = ctx.createLinearGradient(0, -ch / 2, 0, ch / 2);
      g.addColorStop(0, '#243A6B');
      g.addColorStop(1, '#101A33');
      ctx.fillStyle = g;
      ctx.strokeStyle = '#FFD54F';
      ctx.lineWidth = 3;
      ctx.beginPath();
      ctx.roundRect(-cw / 2, -ch / 2, cw, ch, 20);
      ctx.fill(); ctx.stroke();

      ctx.textAlign = 'center';
      ctx.fillStyle = '#FFD54F';
      ctx.font = '900 15px "Nunito", system-ui';
      const lesson = this._lessonIntro && this._activeLesson;
      const prep = lesson ? `PART ${lesson.index + 1} / ${this._lessonBlocks.length}` : 'NEW MOVE';
      ctx.fillText(prep, 0, -ch / 2 + 23);
      ctx.fillStyle = '#fff';
      ctx.font = `900 ${Math.round(Math.min(30, cw * 0.07))}px "Nunito", system-ui`;
      ctx.fillText(lesson ? lesson.title : this._pattern.title, 0, -ch / 2 + 53, cw - 32);
      const move = this._pattern.id === 'sound-cleave' ? 'swipe'
        : this._pattern.id === 'blade-rush' ? 'sequence' : 'tap';
      this._drawMoveGuide(ctx, move, -ch / 2 + 88);
      ctx.fillStyle = '#D9E4FF';
      ctx.font = `600 ${Math.round(Math.min(16, cw * 0.038))}px "Nunito", system-ui`;
      const caption = move === 'swipe' ? 'Swipe between sounds.'
        : move === 'sequence' ? 'Tap the sounds in order.' : 'Tap the tile you hear.';
      const label = this._pattern.id === 'flash-guard' ? 'Tap the word you saw.'
        : this._pattern.id === 'echo-duel' ? 'Tap words that end the same.'
          : this._round.skill === 'vowel-pattern' ? 'Tap the vowel spelling.' : caption;
      ctx.fillText(label, 0, Math.min(ch / 2 - 32, -ch / 2 + 126), cw - 25);
      if (this._primerAge > 20 && !lesson) {
        ctx.fillStyle = '#7CFF9B';
        ctx.font = '900 13px "Nunito", system-ui';
        ctx.fillText('Tap to start', 0, ch / 2 - 12);
      }
      ctx.restore();
    }

    _drawMoveGuide(ctx, move, y) {
      const active = move === 'sequence' && !root.REDUCED_MOTION
        ? Math.floor(this._primerAge / 22) % 3 : 1;
      ctx.save();
      for (let i = 0; i < 3; i++) {
        const x = (i - 1) * (move === 'swipe' ? 25 : 36);
        ctx.fillStyle = move !== 'swipe' && i === active ? '#ffe391' : '#4164aa';
        ctx.beginPath();
        ctx.roundRect(x - 14, y - 13, 28, 26, move === 'swipe' ? 3 : 6);
        ctx.fill();
        if (move === 'sequence') {
          ctx.fillStyle = i === active ? '#30210d' : '#fff';
          ctx.font = '800 13px system-ui';
          ctx.fillText(String(i + 1), x, y + 5);
        }
      }
      if (move !== 'sequence') {
        const x = move === 'swipe' ? 12 : 0;
        const start = move === 'swipe' ? y - 19 : y + 26;
        const end = move === 'swipe' ? y + 17 : y + 5;
        const sign = Math.sign(end - start);
        ctx.strokeStyle = '#ffe391'; ctx.lineWidth = 3; ctx.lineJoin = 'round';
        ctx.beginPath(); ctx.moveTo(x, start); ctx.lineTo(x, end);
        ctx.moveTo(x - 5, end - sign * 6); ctx.lineTo(x, end); ctx.lineTo(x + 5, end - sign * 6);
        ctx.stroke();
      }
      ctx.restore();
    }

    /** Greedy word wrap, so a how-to line never runs off its card. */
    _wrap(ctx, text, maxWidth) {
      const words = String(text).split(' ');
      const lines = [];
      let line = '';
      for (const w of words) {
        const next = line ? `${line} ${w}` : w;
        if (ctx.measureText(next).width > maxWidth && line) { lines.push(line); line = w; }
        else line = next;
      }
      if (line) lines.push(line);
      return lines;
    }

    /** The boss falling is the one moment that earns the full celebration. */
    _finishingCut(ctx, L, frame, colour) {
      const t = unit((frame - 20) / 11);
      ctx.save();
      ctx.globalAlpha = 1 - ease((frame - 31) / 20);
      ctx.translate(.38 * L.W, L.floorY - L.riku.size * .15);
      ctx.scale(.66 * L.W * t, L.boss.size * t);
      for (const [width, ink] of [[.29, colour], [.13, '#fffde5']]) {
        ctx.fillStyle = ink;
        ctx.beginPath(); ctx.moveTo(0, 0);
        ctx.quadraticCurveTo(.6, -.05, 1, -1);
        ctx.quadraticCurveTo(.64, -.05 + width, 0, 0);
        ctx.fill();
      }
      ctx.restore();
      this._rays(ctx, L.boss.x, L.floorY - L.boss.size * .52,
        L.boss.size * 2 * ease((frame - 27) / 16), colour,
        ease((frame - 27) / 5) * (1 - ease((frame - 35) / 16)));
    }

    _drawVictory(ctx, L) {
      const f = root.REDUCED_MOTION ? FINALE : FINALE - this._defeatFrames;
      if (f < 40) return;
      const colour = accents[this.stage.world - 1] || accents[0];
      ctx.save();
      if (!root.REDUCED_MOTION) {
        for (let i = 0; i < (root.LOW_FX ? 14 : 54); i++) {
          const t = unit((f - 40 - i % 13) / 72);
          const x = L.W * (.5 + (i % 2 ? 1 : -1) * (.14 + .48 * ((i * 17 % 53) / 53)) * t);
          const y = L.H * (.62 - (2 + i % 7 * .21) * t + 2.6 * t * t);
          ctx.save(); ctx.translate(x, y); ctx.rotate(i + t * 8);
          ctx.fillStyle = [colour, '#ffdc65', '#fff8df'][i % 3];
          ctx.fillRect(-4, -2, 8, 4); ctx.restore();
        }
      }
      const pop = ease((f - 40) / 14);
      ctx.globalAlpha = pop;
      ctx.translate(L.W / 2, L.H * .28);
      const scale = Math.min(1.35, L.W / 410, L.H / 410) * (.78 + pop * .22);
      ctx.scale(scale, scale);
      ctx.fillStyle = '#27132e'; ctx.strokeStyle = colour; ctx.lineWidth = 3;
      ctx.beginPath(); ctx.moveTo(-193, -39); ctx.lineTo(192, -44);
      ctx.lineTo(170, 0); ctx.lineTo(189, 48); ctx.lineTo(-188, 52);
      ctx.lineTo(-171, 4); ctx.closePath(); ctx.fill(); ctx.stroke();
      ctx.textAlign = 'center';
      ctx.font = '900 42px "Nunito", system-ui';
      ctx.fillStyle = '#ffdf66'; ctx.fillText('BOSS DOWN!', 0, 7, 320);
      ctx.font = '800 18px "Nunito", system-ui';
      ctx.fillStyle = '#fff';
      ctx.fillText(`Best streak x${this._bestStreak}  ·  ${this.getAccuracyPercent()}% accurate`, 0, 36, 320);
      ctx.restore();
    }

    _drawPause(ctx, L) {
      const cx = L.W / 2, cy = L.H / 2;
      ctx.save();
      ctx.fillStyle = 'rgba(6,4,10,0.74)';
      ctx.fillRect(0, 0, L.W, L.H);

      const pw = Math.min(320, L.W * 0.76), ph = 196;
      const px = cx - pw / 2, py = cy - ph / 2;
      ctx.fillStyle = 'rgba(18,12,20,0.94)';
      ctx.strokeStyle = root.UI.THEME.goldDim;
      ctx.lineWidth = 1.5;
      ctx.beginPath(); ctx.roundRect(px, py, pw, ph, 18); ctx.fill(); ctx.stroke();

      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.font = `900 ${Math.round(Math.min(30, pw * 0.11))}px ${root.UI.THEME.font}`;
      ctx.fillStyle = root.UI.THEME.rice;
      ctx.fillText('Paused', cx, py + 36);

      const rw = Math.min(160, pw * 0.55);
      const grad = ctx.createLinearGradient(cx - rw / 2, 0, cx + rw / 2, 0);
      grad.addColorStop(0, 'rgba(242,193,78,0)');
      grad.addColorStop(0.5, root.UI.THEME.gold);
      grad.addColorStop(1, 'rgba(242,193,78,0)');
      ctx.fillStyle = grad;
      ctx.fillRect(cx - rw / 2, py + 58, rw, 2);

      const btnW = pw - 44, btnH = 46;
      const resumeY = py + 74;
      const g2 = ctx.createLinearGradient(0, resumeY, 0, resumeY + btnH);
      g2.addColorStop(0, '#D8433A'); g2.addColorStop(1, root.UI.THEME.lacquerDk);
      ctx.fillStyle = g2;
      ctx.strokeStyle = 'rgba(255,226,168,0.55)'; ctx.lineWidth = 2;
      ctx.beginPath(); ctx.roundRect(px + 22, resumeY, btnW, btnH, 13); ctx.fill(); ctx.stroke();
      ctx.font = `900 ${Math.round(Math.min(19, pw * 0.068))}px ${root.UI.THEME.font}`;
      ctx.fillStyle = '#FFF8E9';
      ctx.fillText('Resume', cx, resumeY + btnH / 2);
      this._pauseResumeBtnRect = { x: px + 22, y: resumeY, w: btnW, h: btnH };

      const quitY = resumeY + btnH + 12;
      ctx.fillStyle = 'rgba(28,18,26,0.85)';
      ctx.strokeStyle = root.UI.THEME.stroke; ctx.lineWidth = 1;
      ctx.beginPath(); ctx.roundRect(px + 22, quitY, btnW, btnH - 6, 13); ctx.fill(); ctx.stroke();
      ctx.font = `800 ${Math.round(Math.min(15, pw * 0.055))}px ${root.UI.THEME.font}`;
      ctx.fillStyle = root.UI.THEME.muted;
      ctx.fillText(this.stage.id === 0 ? 'Quit review' : 'Quit to map', cx, quitY + (btnH - 6) / 2);
      this._pauseQuitBtnRect = { x: px + 22, y: quitY, w: btnW, h: btnH - 6 };
      ctx.restore();
    }

    // ── Messaging ────────────────────────────────────────────
    _say(text, tone = 'neutral', ms = 2500) {
      if (['coach', 'reteach', 'hint'].includes(tone) || (tone === 'praise' && !this._round?.printBlend)) {
        this.audio?.speakCue?.(text);
      }
      this._feedback = { text, tone, until: this._age + Math.round(ms / 16.7) };
      if (this._coachEl) {
        this._coachEl.textContent = text;
        this._coachEl.dataset.tone = tone;
      }
    }

    // ── Public surface expected by slashGame ─────────────────
    applyCoinBonus(share, trailCharge = false) {
      // Partial collections matter too: one charge for collecting at least
      // a third, two at two-thirds, and the existing opening hit for all.
      const fraction = Math.max(0, Math.min(1, Number(share) || 0));
      const bonus = fraction >= 2 / 3 ? 2 : fraction >= 1 / 3 ? 1 : 0;
      this._charge = Math.min(this._chargeMax, this._charge + bonus + Number(trailCharge));
      if (fraction === 1) {
        this.bossHp = Math.max(0, this.bossHp - Math.round(this.bossMaxHp * 0.08));
        this._bossHpShown = this.bossHp;
      }
    }

    getAccuracyPercent() {
      return this._attempts ? Math.round((this._hits / this._attempts) * 100) : 100;
    }

    cancelPointer() { this._drag = null; this._trail = []; }
    _togglePause() {
      if (this.done || this._destroyed) return;
      this.cancelPointer();
      this._paused = !this._paused;
      // The canvas owns the pause menu. Hide the entire DOM input layer,
      // including an active Giri demo, Listen menu, or guardian Jump button.
      // Keep its nodes and the current round intact for Resume.
      this.overlay?.classList.toggle('combat-paused', this._paused);
      if (this._demo) this.overlay.dataset.firstSoundDemo = this._paused ? 'paused' : '';
      if (this._paused) {
        this.canvas.focus?.({ preventScroll: true });
        this.audio?.speakCue?.(this.stage.id === 0 ? 'Paused. Resume, or quit review.' : 'Paused. Resume, or quit to map.');
      } else this.audio?.stopSpeech?.();
    }
    _stopBlendTimer() { /* no timers to stop: pacing is frame-driven */ }

    destroy() {
      this._destroyed = true;
      this.canvas.removeEventListener('pointerdown', this._down);
      this.canvas.removeEventListener('pointermove', this._move);
      window.removeEventListener('pointerup', this._up);
      window.removeEventListener('pointercancel', this._cancel);
      document.removeEventListener('keydown', this._key);
      this.audio?.stopSpeech?.();
      if (this.overlay) {
        delete this.overlay.dataset.firstSoundDemo;
        this.overlay.classList.remove('combat-paused');
        this.overlay.innerHTML = '';
      }
    }
  }

  if (typeof module !== 'undefined' && module.exports) module.exports = { CombatEngine };
  root.CombatEngine = CombatEngine;
})(typeof window !== 'undefined' ? window : globalThis);
