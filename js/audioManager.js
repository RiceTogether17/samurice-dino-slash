'use strict';
// === CHANGE LOG ===
// Step 5 (Audio, UX & Mobile): added blend chimes, swipe jump SFX,
// and dynamic music intensity controls for runner/battle pacing.
// Step 6 (Technical): added full-game audio preloading hooks for startup readiness.
// Phase 9: haptic() global + window.REDUCED_MOTION flag for accessibility.
// ============================================================
// AUDIO MANAGER — js/audioManager.js

// ─────────────────────────────────────────────────────────────
// HAPTIC FEEDBACK  (Phase 9)
// Fire-and-forget vibration patterns for key game events.
// navigator.vibrate is gated behind feature-detect + try/catch so
// browsers that don't support it (desktop, iOS) fail silently.
// ─────────────────────────────────────────────────────────────
const _HAPTIC_PATTERNS = {
  tap:        [18],
  jump:       [22],
  slash:      [30],
  stomp:      [40],
  bossHit:    [25],
  wrong:      [20, 50, 20],
  hurt:       [40, 40, 60],
  groundPound:[70],
  victory:    [40, 30, 40, 30, 80],
};
function haptic(name) {
  try {
    const pat = _HAPTIC_PATTERNS[name];
    if (pat && navigator.vibrate) navigator.vibrate(pat);
  } catch (_) { /* silently ignore on unsupported platforms */ }
}

// ─────────────────────────────────────────────────────────────
// REDUCED MOTION  (Phase 9)
// Global flag read by renderer code to skip shake/particles
// when the OS accessibility setting "reduce motion" is on.
// ─────────────────────────────────────────────────────────────
window.REDUCED_MOTION = window.matchMedia?.('(prefers-reduced-motion: reduce)').matches ?? false;
// Re-evaluate if the user changes their OS preference at runtime
window.matchMedia?.('(prefers-reduced-motion: reduce)')
  .addEventListener?.('change', e => { window.REDUCED_MOTION = e.matches; });
// Keep spelling and sound separate: doubled consonants and digraphs
// reuse a recording; clusters play only their genuine component sounds.
const PHONEME_CLIP_ALIASES = {
  ck: ['k'], wh: ['w'], ph: ['f'], tch: ['ch'], dge: ['j'],
  ff: ['f'], ll: ['l'], ss: ['s'], zz: ['z'], tt: ['t'],
  q: ['k', 'w'], qu: ['k', 'w'], all: ['aw', 'l'], ing: ['i', 'ng'],
};
function phonemeAudioKey(phoneme) {
  if (phoneme === 'ə') return 'schwa';
  const key = String(phoneme ?? '').toLowerCase();
  if (!/^[a-z_]+$/.test(key)) return '';
  return key === 'oo' ? 'long_oo' : key;
}
function phonemeClipKeys(phoneme) {
  const key = phonemeAudioKey(phoneme);
  if (!key) return [];
  const parts = typeof PHONICS_DATA !== 'undefined' ? PHONICS_DATA.blendSoundKeys?.(key) : null;
  return Object.hasOwn(PHONEME_CLIP_ALIASES, key) ? PHONEME_CLIP_ALIASES[key] : parts || [key];
}
// Priority order:
//   1. Loaded audio file (assets/audio/phonemes/<ph>.mp3 etc.)
//   2. Web Speech API (TTS) — whole spoken words and instructions only
//   3. Web Audio API tones — for SFX fallbacks
//
// HOW TO ADD YOUR AUDIO FILES (see full guide at bottom):
//   assets/audio/phonemes/<phoneme>.mp3   e.g. "sh.mp3", "ai.mp3"
//   assets/audio/words/<word>.mp3         e.g. "ship.mp3"
//   assets/audio/sfx/<name>   — see _sfxFileMap below for the exact
//                                filenames and extensions actually loaded
//
// After adding or removing any file here, re-run:
//   node tools/build-audio-manifest.js
// The manager only requests what the manifest lists, so a file that is not
// in it is not fetched. Only whole words and instructions fall back to speech.
// ============================================================

class AudioManager {
  constructor() {
    this.muted   = localStorage.getItem('samurice_muted') === 'true';
    this.buffers = {};      // key → AudioBuffer (decoded audio files)
    this.loading = {};      // key → Promise (prevents duplicate fetches)
    this.ctx     = null;

    try {
      this.ctx = new (window.AudioContext || window.webkitAudioContext)();
    } catch { /* audio not supported */ }

    // ── Master bus: master gain → compressor → destination ──────
    // The compressor acts as a limiter so stacked SFX + music never clip.
    // Sub-buses let the settings panel control music and SFX separately.
    this.masterBus = null; this.musicBus = null; this.sfxBus = null;
    if (this.ctx) {
      this.masterBus = this.ctx.createGain();
      let out = this.masterBus;
      try {
        const comp = this.ctx.createDynamicsCompressor();
        comp.threshold.value = -14;
        comp.knee.value = 24;
        comp.ratio.value = 8;
        comp.attack.value = 0.003;
        comp.release.value = 0.24;
        this.masterBus.connect(comp);
        comp.connect(this.ctx.destination);
      } catch {
        this.masterBus.connect(this.ctx.destination);
      }
      this.musicBus = this.ctx.createGain();
      this.sfxBus   = this.ctx.createGain();
      this.musicBus.connect(this.masterBus);
      this.sfxBus.connect(this.masterBus);
      // Persisted volumes (0..1)
      this.masterBus.gain.value = this._loadVol('samurice_vol_master', 1);
      this.musicBus.gain.value  = this._loadVol('samurice_vol_music', 0.8);
      this.sfxBus.gain.value    = this._loadVol('samurice_vol_sfx', 1);
    }

    // iOS / Android require a user gesture before AudioContext can play.
    // Register a one-time capture-phase listener so it fires before any other
    // handler, resuming the context the moment the player first touches the screen.
    if (this.ctx && this.ctx.state === 'suspended') {
      const unlock = () => {
        this.ctx.resume().catch(() => {});
        document.removeEventListener('pointerdown', unlock, true);
        document.removeEventListener('touchstart',  unlock, true);
        document.removeEventListener('keydown',      unlock, true);
      };
      document.addEventListener('pointerdown', unlock, true);
      document.addEventListener('touchstart',  unlock, true);
      document.addEventListener('keydown',      unlock, true);
    }

    // Preload SFX immediately (correct extensions per actual files)
    const sfxFiles = {
      'coin':      'assets/audio/sfx/coin.mp3',
      'boost':     'assets/audio/sfx/boost.mp3',
      'slash':     'assets/audio/sfx/slash.mp3',
      'boss-hit':  'assets/audio/sfx/boss-hit.mp3',
      'victory':   'assets/audio/sfx/victory.mp3',
      'riku-hurt': 'assets/audio/sfx/riku-hurt.mp3',
      'jump':      'assets/audio/sfx/jump.mp3',
      'stomp':     'assets/audio/sfx/stomp.mp3',
    };
    this._sfxKeys = Object.keys(sfxFiles);
    this._sfxFileMap = { ...sfxFiles };
    this._sfxKeys.forEach(k => this._preload(`sfx/${k}`, sfxFiles[k]));

    // Music player (created after ctx, routed through the music bus)
    this._music = this.ctx ? new MusicPlayer(this.ctx, this.musicBus) : null;

    // Cache a preferred TTS voice (female UK) when voices become available.
    this._preferredVoice = null;
    this._refreshPreferredVoice();
    if (window.speechSynthesis) {
      window.speechSynthesis.addEventListener('voiceschanged', () => this._refreshPreferredVoice());
    }
  }

  // ── Mute toggle ─────────────────────────────────────────────
  get isMuted() { return this.muted; }
  get cueVersion() { return this._voiceSession || 0; }

  // ── Volume settings (persisted) ─────────────────────────────
  _loadVol(key, dflt) {
    const v = parseFloat(localStorage.getItem(key));
    return Number.isFinite(v) ? Math.max(0, Math.min(1, v)) : dflt;
  }
  _setBusVol(bus, key, v) {
    v = Math.max(0, Math.min(1, v));
    localStorage.setItem(key, String(v));
    if (bus && this.ctx) bus.gain.linearRampToValueAtTime(v, this.ctx.currentTime + 0.05);
    return v;
  }
  setMasterVolume(v) { return this._setBusVol(this.masterBus, 'samurice_vol_master', v); }
  setMusicVolume(v)  { return this._setBusVol(this.musicBus, 'samurice_vol_music', v); }
  setSfxVolume(v)    { return this._setBusVol(this.sfxBus, 'samurice_vol_sfx', v); }
  getVolumes() {
    return {
      master: this._loadVol('samurice_vol_master', 1),
      music:  this._loadVol('samurice_vol_music', 0.8),
      sfx:    this._loadVol('samurice_vol_sfx', 1),
    };
  }

  // ── Resume AudioContext (required after user gesture) ────────
  _resume() {
    if (this.ctx && this.ctx.state === 'suspended') this.ctx.resume();
  }

  // ── Preload a single audio file into buffer cache ────────────
  // ── Shipped-audio manifest ───────────────────────────────────
  // Phonemes, effects and optional individual overrides use this list.
  // The UK voice banks have a separate index. Guessing URLs meant
  // ~250 failed requests on every cold boot, all of them competing with
  // sprite loading for the browser's connection pool. The manifest (built by
  // tools/build-audio-manifest.js) says what actually exists, so anything
  // missing is not fetched; only whole words use the speech-synthesis fallback.
  _loadManifest() {
    if (this._manifestPromise) return this._manifestPromise;
    this._manifestPromise = fetch('assets/audio/manifest.json')
      .then(r => (r.ok ? r.json() : null))
      .then(m => { this._manifest = m && Array.isArray(m.files) ? new Set(m.files) : null; })
      // No manifest (e.g. someone dropped the file) — fall back to the old
      // optimistic behaviour rather than muting the game entirely.
      .catch(() => { this._manifest = null; });
    return this._manifestPromise;
  }

  _isShipped(url) {
    if (!this._manifest) return true;
    const rel = String(url).replace(/^.*assets\/audio\//, '');
    return this._manifest.has(rel);
  }

  _preload(key, url) {
    if (this.buffers[key]) return Promise.resolve(this.buffers[key]);
    if (this.loading[key]) return this.loading[key];
    this.loading[key] = this._loadManifest()
      .then(() => {
        if (!this._isShipped(url)) return null;
        return fetch(url)
          .then(r => { if (!r.ok) throw new Error(r.status); return r.arrayBuffer(); })
          .then(ab => (this.ctx ? this.ctx.decodeAudioData(ab) : null))
          .then(buf => { if (buf) this.buffers[key] = buf; return buf; });
      })
      .catch(() => null) // unreadable/undecodable: never guess a grapheme with TTS
      .finally(() => { delete this.loading[key]; });
    return this.loading[key];
  }

  // ── Preload all phonemes for a stage (call on stage start) ───
  preloadStage(stageId) {
    const stage = PHONICS_DATA.stageList[stageId - 1];
    if (!stage || !Array.isArray(stage.words)) return Promise.resolve();
    const allPh = new Set();
    const jobs = [];
    stage.words.forEach(w => {
      if (w.sight || w.chunkWord) return;
      (PHONICS_DATA.soundsOf ? PHONICS_DATA.soundsOf(w) : w.phonemes)
        .flatMap(phonemeClipKeys).forEach(key => allPh.add(key));
    });
    allPh.forEach(key => jobs.push(this._preloadPhoneme(key)));
    stage.words.forEach(w => {
      jobs.push(this.preloadWord(w));
    });
    return Promise.all(jobs);
  }

  // One shared request per bank, one decoded buffer per requested clip.
  // The existing file loader remains the fallback for custom recordings.
  async _loadTake(key, path) {
    if (!this.ctx || this.buffers?.[key]) return this._preload(key, path);
    this._voiceIndex ||= fetch('assets/audio/uk/index.json')
      .then(r => { if (!r.ok) throw new Error('No voice index'); return r.json(); })
      .catch(() => { this._voiceIndex = null; return {}; });
    const entry = (await this._voiceIndex)[key];
    if (!entry) return this._preload(key, path);
    if (this.buffers[key]) return this.buffers[key];
    if (this.loading[key]) return this.loading[key];
    const [bank, offset, length] = entry;
    const banks = this._banks ||= {};
    banks[bank] ||= fetch('assets/audio/uk/voice-' + bank + '.bin').then(r => {
      if (!r.ok) throw new Error('No voice bank');
      return r.arrayBuffer();
    }).catch(error => { delete banks[bank]; throw error; });
    this.loading[key] = banks[bank]
      .then(bytes => this.ctx.decodeAudioData(bytes.slice(offset, offset + length)))
      .then(buf => { this.buffers[key] = buf; return buf; })
      .catch(() => null)
      .finally(() => { delete this.loading[key]; });
    return this.loading[key];
  }

  preloadWord(w) {
    const jobs = [this._loadTake('word_' + w.word, 'assets/audio/words/' + w.word + '.mp3')];
    if (w.chunkWord) w.phonemes.forEach((part, i) => {
      const id = w.word + '-' + (i + 1);
      jobs.push(w.compound ? this._loadTake('word_' + part, 'assets/audio/words/' + part + '.mp3')
        : this._loadTake('beat_' + id, 'assets/audio/syllables/' + id + '.mp3'));
    });
    return Promise.all(jobs);
  }

  // Warm every stage's audio in the background. SFX come first because they
  // are the only clips needed the moment play starts; the per-stage phoneme
  // sets then trickle in a few stages at a time so the preload never saturates
  // the connection pool that sprite loading is also using.
  async preloadAllGameAudio() {
    await Promise.all(this._sfxKeys.map(k => this._preload(`sfx/${k}`, this._sfxFileMap[k])));
    const total = PHONICS_DATA?.stageList?.length || 0;
    const BATCH = 4;
    for (let i = 1; i <= total; i += BATCH) {
      const batch = [];
      for (let j = i; j < i + BATCH && j <= total; j++) batch.push(this.preloadStage(j));
      await Promise.all(batch);
      await new Promise(r => setTimeout(r, 0)); // yield to rendering
    }
  }

  // ── Play a loaded buffer ─────────────────────────────────────
  _playBuffer(key, volume = 0.8, at = 0, lane = 'prompt') {
    if (this.muted || !this.ctx || !this.buffers[key]) return false;
    this._resume();
    const src  = this.ctx.createBufferSource();
    const gain = this.ctx.createGain();
    gain.gain.value = volume;
    src.buffer = this.buffers[key];
    src.connect(gain);
    gain.connect(this.sfxBus || this.ctx.destination);
    if (key.startsWith('ph_')) {
      const sources = lane === 'pickup'
        ? (this._pickupSources ||= new Set()) : (this._phonemeSources ||= new Set());
      sources.add(src);
      src.onended = () => sources.delete(src);
    }
    if (key.startsWith('word_') || key.startsWith('beat_')) {
      this._voiceSources ||= new Set();
      this._voiceSources.add(src);
      src.onended = () => this._voiceSources.delete(src);
    }
    src.start(at);
    return true;
  }

  // ── Web Audio API tone (SFX fallback) ───────────────────────
  _tone(freq, type = 'sine', dur = 0.15, vol = 0.3, delay = 0) {
    if (this.muted || !this.ctx) return;
    this._resume();
    const osc  = this.ctx.createOscillator();
    const gain = this.ctx.createGain();
    osc.connect(gain);
    gain.connect(this.sfxBus || this.ctx.destination);
    osc.type = type;
    osc.frequency.value = freq;
    const t = this.ctx.currentTime + delay;
    gain.gain.setValueAtTime(vol, t);
    gain.gain.exponentialRampToValueAtTime(0.001, t + dur);
    osc.start(t);
    osc.stop(t + dur + 0.05);
  }

  // ── TTS speech fallback ──────────────────────────────────────
  _refreshPreferredVoice() {
    if (!window.speechSynthesis) return null;
    const voices = window.speechSynthesis.getVoices() || [];
    if (!voices.length) return null;

    // Prefer female UK English voices to match packaged word-audio tone.
    const ukFemaleName = /libby|sonia|hazel|susan|google uk english female/i;
    const femaleHints  = /female|woman|girl|libby|sonia|hazel|susan|samantha|karen|moira|tessa/i;
    const ukVoices = voices.filter(v => /^en[-_]gb$/i.test(v.lang || ''));

    this._preferredVoice =
      ukVoices.find(v => ukFemaleName.test(v.name || '')) ||
      ukVoices.find(v => femaleHints.test(v.name || '')) ||
      ukVoices[0] ||
      voices.find(v => /^en/i.test(v.lang || '') && femaleHints.test(v.name || '')) ||
      voices.find(v => /^en/i.test(v.lang || '')) ||
      voices[0] ||
      null;
    return this._preferredVoice;
  }

  _speak(text, rate = 0.85, pitch = 1.1, onEnd) {
    if (this.muted) return;
    if (!window.speechSynthesis) { onEnd?.(); return; }
    const u = new SpeechSynthesisUtterance(text);
    u.rate  = rate;
    u.pitch = pitch;
    const voice = this._preferredVoice || this._refreshPreferredVoice();
    if (voice) {
      u.voice = voice;
      if (!u.lang) u.lang = voice.lang || 'en-GB';
    } else {
      u.lang = 'en-GB';
    }
    if (onEnd) {
      u.onend = onEnd;
      u.onerror = event => {
        if (!['canceled', 'interrupted'].includes(event.error)) onEnd();
      };
    }
    window.speechSynthesis.speak(u);
  }

  // Public wrapper so other modules can use the same voice profile.
  speak(text, rate = 0.85, pitch = 1.1) {
    this._speak(text, rate, pitch);
  }

  // A teaching cue supersedes the previous cue instead of queuing behind it
  // when a child replays it, tries a choice, or moves to the next prompt.
  speakCue(text, onEnd) {
    if (this.muted) return;
    this.stopSpeech();
    this._speak(text, 0.88, 1.1, onEnd);
  }

  stopSpeech() {
    this._voiceEnd = 0;
    this._voiceSession = (this._voiceSession || 0) + 1;
    this._stopSources(this._voiceSources);
    this._stopSources(this._phonemeSources);
    window.speechSynthesis?.cancel();
  }

  _stopSources(sources) {
    for (const source of sources || []) {
      try { source.stop(); } catch { /* already finished */ }
    }
    sources?.clear();
  }

  // Pickup clips are an independent ordered lane. Cancel both scheduled and
  // still-decoding recordings when leaving or pausing a run.
  stopPickupAudio() {
    this._pickupSession = (this._pickupSession || 0) + 1;
    this._pickupPhonemeAt = 0;
    this._pickupPhonemes = Promise.resolve();
    this._stopSources(this._pickupSources);
  }

  stopLearningAudio() {
    this.stopSpeech();
    this.stopPickupAudio();
  }

  // Schedule short takes in pickup order. Two identical spellings can
  // sound different within one word, so syllables use position keys.
  _playTake(key, gap = .07) {
    if (!this.ctx || !this.buffers?.[key]) return false;
    const at = Math.max(this.ctx.currentTime, this._voiceEnd || 0);
    if (!this._playBuffer(key, .86, at)) return false;
    this._voiceEnd = at + this.buffers[key].duration + gap;
    return true;
  }

  playPart(word, index) {
    if (word.compound) { this.playWord(word.phonemes[index]); return true; }
    return this._playTake('beat_' + word.word + '-' + (index + 1));
  }

  _preloadPhoneme(key) {
    return this._preload(`ph_${key}`, `assets/audio/phonemes/${key}.mp3`);
  }

  _playPhonemePhrase(keys, at = 0, lane = 'prompt') {
    if (this.muted || !this.ctx) return at;
    let next = Math.max(this.ctx.currentTime, at);
    for (const key of keys) {
      const source = `ph_${key}`;
      if (this._playBuffer(source, 0.8, next, lane)) next += this.buffers[source].duration + 0.08;
    }
    return next;
  }

  // Never hand a grapheme to a speech synthesiser: it can confidently
  // read its letter names. On a cold cache, fetch/decode the recording
  // first. If it cannot play, silence (and the coin chime) is intentional.
  playPhoneme(phoneme, stillCurrent = () => true) {
    const session = this._voiceSession || 0;
    const current = () => !this.muted && session === (this._voiceSession || 0) && stillCurrent();
    if (!current()) return 0;
    const keys = phonemeClipKeys(phoneme);
    if (keys.length === 1 && this._playBuffer(`ph_${keys[0]}`)) {
      return this.buffers?.[`ph_${keys[0]}`]?.duration || 0;
    }
    if (!this.ctx || !keys.length) return 0;
    return Promise.all(keys.map(key => this._preloadPhoneme(key))).then(() => {
      if (!current()) return 0;
      const now = this.ctx.currentTime;
      return Math.max(0, this._playPhonemePhrase(keys, now) - now);
    });
  }

  // Fast runs can collect more than one coin before one clip has finished.
  // Keep the sounds in pickup order without overlapping them, even if a
  // later clip loads first. This queue is independent of prompts/SFX.
  playPickupPhoneme(phoneme) {
    if (this.muted || !this.ctx) return;
    const keys = phonemeClipKeys(phoneme);
    if (!keys.length) return;
    const session = this._pickupSession || 0;
    const ready = Promise.all(keys.map(key => this._preloadPhoneme(key)));
    this._pickupPhonemes = (this._pickupPhonemes || Promise.resolve()).then(() => ready).then(() => {
      if (this.muted || session !== (this._pickupSession || 0)) return;
      const now = this.ctx.currentTime;
      if (this._pickupPhonemeAt > now + 1.2) return;
      this._pickupPhonemeAt = this._playPhonemePhrase(keys, this._pickupPhonemeAt || now, 'pickup');
    });
    return this._pickupPhonemes;
  }

  // Wait for the last coin to decode and its scheduled recording to end.
  async playAfterPickups(word, current) {
    const session = this._pickupSession || 0;
    const active = () => !this.muted && session === (this._pickupSession || 0) && current();
    await this._pickupPhonemes;
    if (!active()) return;
    const remaining = (this._pickupPhonemeAt || 0) - (this.ctx?.currentTime || 0);
    if (remaining > 0) await new Promise(resolve => setTimeout(resolve, remaining * 1000));
    if (active()) this.playWord(word);
  }

  // Prefer recorded syllables. Until a voice pack is installed, model
  // natural stress with the whole word, then one tone per spoken beat.
  playChunkExample(word, current) {
    this.stopSpeech();
    const session = this._voiceSession;
    if (this._playTake('word_' + word.word, .18)) {
      const next = i => {
        if (!current() || this.muted || session !== this._voiceSession || i >= word.phonemes.length) return;
        const played = this.playPart(word, i);
        if (!played) this._tone(660, 'sine', .12, .3);
        setTimeout(() => next(i + 1), played ? 1000 * (this._voiceEnd - this.ctx.currentTime) : 530);
      };
      setTimeout(() => next(0), 1000 * (this._voiceEnd - this.ctx.currentTime));
      return;
    }
    this._speak(word.word, 0.75, 1, () => {
      word.phonemes.forEach((part, i) => setTimeout(() => {
        if (!current() || this.muted || session !== this._voiceSession) return;
        if (word.compound) this.playWord(part);
        else this._tone(660, 'sine', 0.12, 0.3);
      }, 180 + i * 530));
    });
  }

  // ── PUBLIC: Play a full word ─────────────────────────────────
  playWord(word) {
    if (this.muted) return;
    const key = `word_${word}`;
    if (this._playTake(key)) return;
    if (!this.ctx || !/^[a-z]+$/.test(word)) { this._speak(word, 0.8, 1.0); return; }
    const session = this._voiceSession;
    return this._loadTake(key, 'assets/audio/words/' + word + '.mp3').then(() => {
      if (session === this._voiceSession && !this.muted && !this._playTake(key)) this._speak(word, 0.8, 1.0);
    });
  }

  // ── PUBLIC: Segmented blend sequence then full word ──────────
  async playBlendSequence(phonemes, word, stillCurrent = () => true) {
    const session = this._voiceSession || 0;
    const current = () => !this.muted && session === (this._voiceSession || 0) && stillCurrent();
    if (!current()) return;
    for (let i = 0; i < phonemes.length; i++) {
      if (!current()) return;
      const duration = await this.playPhoneme(phonemes[i], current);
      if (!current()) return;
      if (i < phonemes.length - 1 || word) {
        await new Promise(r => setTimeout(r, Math.max(420, 1000 * duration + (word && i === phonemes.length - 1 ? 150 : 70))));
      }
    }
    if (word && current()) this.playWord(word);
  }

  // ── SFX shortcuts ────────────────────────────────────────────
  // Phase 9: haptic feedback added alongside each SFX call.
  // Vibration is fire-and-forget; feature-detect guards all calls.
  sfxCoin()     { if (!this._playBuffer('sfx/coin'))     { this._tone(880, 'sine', 0.08, 0.25); this._tone(1100, 'sine', 0.06, 0.2, 0.07); } haptic('tap'); }
  sfxBoost()    { if (!this._playBuffer('sfx/boost'))    { [660,880,1100,1320].forEach((f,i) => this._tone(f,'sine',0.09,0.28,i*0.06)); } haptic('tap'); }
  sfxSlash()    { if (!this._playBuffer('sfx/slash'))    { this._tone(220,'sawtooth',0.12,0.5); this._tone(440,'sine',0.08,0.3,0.06); } haptic('slash'); }
  sfxBossHit()  { if (!this._playBuffer('sfx/boss-hit')) { this._tone(160,'sawtooth',0.18,0.55); this._tone(120,'square',0.1,0.4,0.1); } haptic('bossHit'); }
  sfxVictory()  { if (!this._playBuffer('sfx/victory'))  { [523,659,784,880,1047].forEach((f,i) => this._tone(f,'sine',0.18,0.4,i*0.13)); } haptic('victory'); }
  sfxHurt()     { if (!this._playBuffer('sfx/riku-hurt')){ this._tone(200,'square',0.14,0.45); } haptic('hurt'); }
  sfxJump()     { if (!this._playBuffer('sfx/jump'))     { this._tone(520,'sine',0.1,0.3); this._tone(660,'sine',0.07,0.2,0.07); } haptic('jump'); }
  sfxStomp()    { if (!this._playBuffer('sfx/stomp'))    { this._tone(300,'square',0.1,0.4); this._tone(150,'sawtooth',0.08,0.3,0.06); } haptic('stomp'); }
  sfxWrongBlend()  { this._tone(180,'sawtooth',0.2,0.4); haptic('wrong'); }
  sfxGroundPound() { this._tone(70,'square',0.22,0.65); this._tone(170,'sawtooth',0.12,0.40,0.06); haptic('groundPound'); }
  sfxWallJump()    { this._tone(380,'triangle',0.10,0.30); this._tone(560,'sine',0.08,0.22,0.06); haptic('jump'); }
  sfxStarPower()   { [523,659,784,880,1047,1319].forEach((f,i) => this._tone(f,'sine',0.10,0.30,i*0.055)); haptic('victory'); }
  sfxSpring()      { this._tone(280,'sine',0.04,0.35); this._tone(540,'sine',0.07,0.30,0.05); this._tone(820,'sine',0.08,0.25,0.09); haptic('jump'); }
  sfxCheckpoint()  { if (!this._playBuffer('sfx/checkpoint')) { [523,659,784].forEach((f,i) => this._tone(f,'sine',0.14,0.32,i*0.09)); } haptic('tap'); }
  sfxOneUp()       { [523,659,784,1047,784,880,1047].forEach((f,i) => this._tone(f,'triangle',0.10,0.22,i*0.07)); haptic('victory'); }
  sfxShellKick()   { this._tone(340,'square',0.12,0.35); this._tone(500,'sine',0.08,0.22,0.06); haptic('stomp'); }
  sfxSpinyHit()    { this._tone(180,'sawtooth',0.15,0.40); this._tone(120,'square',0.10,0.30,0.08); haptic('hurt'); }
  sfxBombExplode() { [80,120,160,200].forEach((f,i) => this._tone(f,'sawtooth',0.18,0.5,i*0.04)); haptic('groundPound'); }

  // ── NEW: Combo / power-up / achievement SFX ──────────────────
  sfxCombo(streak) {
    // Escalating rising arpeggio — higher streak = higher pitch
    const base = 400 + Math.min(streak, 20) * 30;
    [base, base*1.26, base*1.5, base*2].forEach((f,i) => this._tone(f,'sine',0.10,0.30,i*0.055));
  }
  sfxPerfectBlend() {
    // Epic perfect-hit fanfare: chord + shimmer
    [523,659,784,1047].forEach((f,i) => this._tone(f,'sine',0.22,0.38,i*0.04));
    setTimeout(() => [880,1100,1320].forEach((f,i) => this._tone(f,'sine',0.14,0.28,i*0.05)), 200);
  }
  sfxPowerupCollect() {
    [440,550,660,880].forEach((f,i) => this._tone(f,'triangle',0.14,0.32,i*0.06));
  }
  sfxAchievement() {
    [523,659,784,880,1047,1319,1568].forEach((f,i) => this._tone(f,'sine',0.16,0.35,i*0.07));
  }
  sfxGateWarning() {
    this._tone(220,'square',0.12,0.4); this._tone(220,'square',0.12,0.4,0.18);
  }
  sfxSlowMo() {
    // Whoosh-down effect
    if (!this.ctx) return; this._resume();
    const osc = this.ctx.createOscillator();
    const gain = this.ctx.createGain();
    osc.connect(gain); gain.connect(this.sfxBus || this.ctx.destination);
    osc.type = 'sine';
    const t = this.ctx.currentTime;
    osc.frequency.setValueAtTime(800, t);
    osc.frequency.exponentialRampToValueAtTime(100, t + 0.6);
    gain.gain.setValueAtTime(0.35, t);
    gain.gain.exponentialRampToValueAtTime(0.001, t + 0.65);
    osc.start(t); osc.stop(t + 0.7);
  }
  sfxZoneChange() {
    [330,415,523,659].forEach((f,i) => this._tone(f,'triangle',0.18,0.30,i*0.09));
  }
  sfxGameOver() {
    // Descending defeated tones
    [400,320,250,180].forEach((f,i) => this._tone(f,'sawtooth',0.22,0.45,i*0.16));
  }
  sfxMagnet() {
    [440,480,520].forEach((f,i) => this._tone(f,'sine',0.08,0.18,i*0.04));
  }
  sfxBlendChime() {
    [660,880,990].forEach((f,i) => this._tone(f,'triangle',0.10,0.24,i*0.045));
  }
  sfxSwipeJump() {
    this._tone(620,'triangle',0.08,0.22); this._tone(860,'sine',0.06,0.18,0.04);
  }
  // Soft UI tap for menu buttons / tiles
  sfxClick() {
    this._tone(700,'sine',0.05,0.14); this._tone(920,'sine',0.04,0.08,0.03);
  }
  // Full stage-clear jingle (longer than sfxVictory) — Mario-style fanfare
  sfxStageClear() {
    const seq = [392,523,659,784, 415,554,698,831, 466,622,784,932, 1047];
    seq.forEach((f,i) => this._tone(f,'triangle',0.16,0.30,i*0.09));
    setTimeout(() => [1047,1319,1568].forEach((f,i) => this._tone(f,'sine',0.4,0.25,i*0.02)), seq.length*90);
    haptic('victory');
  }

  // ── Music control ─────────────────────────────────────────────
  startMusic(stageId) {
    if (this.muted || !this._music) return;
    this._resume();
    this._music.play(stageId);
  }
  startEndlessMusic() { this.startMusic(1); }
  // Gentle looping theme for the menus / title / world map
  startMenuMusic() {
    if (this.muted || !this._music) return;
    this._resume();
    this._music.play('menu');
  }
  get musicPlaying() { return !!(this._music && this._music._playing); }
  get musicKey()     { return this._music ? this._music._key : null; }
  stopMusic() { if (this._music) this._music.stop(); }

  speedUpMusic(factor) {
    // Increase BPM by adjusting the scheduler's internal tempo
    if (this._music) this._music.speedUp(factor);
  }

  // Dynamic intensity: 0..1 where higher = louder/faster music.
  setMusicIntensity(level = 0.5) {
    if (!this._music) return;
    const clamped = Math.max(0, Math.min(1, level));
    this._music.speedUp(1 + clamped * 0.8);
    this._music.setVolume(0.16 + clamped * 0.16);
  }

  toggleMute() {
    this.muted = !this.muted;
    localStorage.setItem('samurice_muted', this.muted);
    if (this.muted) {
      this.stopLearningAudio();
      this.stopMusic();
    }
    return this.muted;
  }
}

// ─────────────────────────────────────────────────────────────
// MUSIC PLAYER — procedural chiptune stage music
// Schedules Web Audio API oscillators ahead of time via AudioContext.currentTime
// so there are zero gaps or glitches even at high CPU load.
// ─────────────────────────────────────────────────────────────
class MusicPlayer {
  // 6 stage configs. melody/bass are indices into scale[]; drums is a hit pattern.
  // The 8th-note grid has 16 steps per loop (2 bars of 8 eighth notes each).
  static STAGES = [
    // Stage 1 — CVC words: bright & simple (C major, 128 BPM)
    { bpm: 128, rootHz: 261.63, scale: [0,2,4,5,7,9,11],
      melody: [0,4,7,4, 5,4,2,0, 0,4,7,9, 7,5,4,2],
      bass:   [0,0,7,7, 5,5,4,4],
      drums:  [1,0,1,0, 1,0,1,0, 1,0,1,0, 1,0,1,0] },
    // Stage 2 — digraphs sh/ch/th: swing feel (D pentatonic, 136 BPM)
    { bpm: 136, rootHz: 293.66, scale: [0,2,4,7,9],
      melody: [0,2,4,2, 4,3,2,0, 0,2,4,4, 3,2,0,2],
      bass:   [0,0,4,4, 2,2,3,3, 0,0,4,4, 2,2,3,3],
      drums:  [1,0,1,1, 1,0,1,0, 1,0,1,1, 1,0,1,0] },
    // Stage 3 — blends bl/cl/fl: energetic (E natural minor, 144 BPM)
    { bpm: 144, rootHz: 164.81, scale: [0,2,3,5,7,8,10],
      melody: [0,3,5,7, 5,3,2,0, 7,5,3,2, 0,3,7,5],
      bass:   [0,0,5,5, 3,3,7,7, 0,0,5,5, 3,3,7,7],
      drums:  [1,0,1,0, 1,1,1,0, 1,0,1,0, 1,1,1,0] },
    // Stage 4 — vowel teams ai/ee/oa: smooth (F major, 140 BPM)
    { bpm: 140, rootHz: 174.61, scale: [0,2,4,5,7,9,11],
      melody: [4,7,9,7, 5,4,2,0, 4,5,7,5, 2,4,5,4],
      bass:   [0,0,7,7, 5,5,2,2, 0,0,7,7, 5,5,2,2],
      drums:  [1,0,0,1, 1,0,0,1, 1,0,0,1, 1,0,0,1] },
    // Stage 5 — r-controlled: adventurous (G minor, 150 BPM)
    { bpm: 150, rootHz: 196.00, scale: [0,2,3,5,7,8,10],
      melody: [0,2,3,5, 7,8,7,5, 3,2,0,3, 5,7,5,3],
      bass:   [0,0,3,3, 7,7,5,5, 0,0,3,3, 7,7,5,5],
      drums:  [1,1,0,1, 1,0,1,1, 1,1,0,1, 1,0,1,1] },
    // Stage 6 — complex patterns: epic (A aeolian, 160 BPM)
    { bpm: 160, rootHz: 220.00, scale: [0,2,3,5,7,8,10],
      melody: [0,3,5,7, 8,7,5,3, 0,3,5,8, 7,5,3,0],
      bass:   [0,0,3,3, 7,7,5,5, 0,0,3,3, 7,7,5,5],
      drums:  [1,0,1,1, 1,1,1,0, 1,0,1,1, 1,1,1,0] },
  ];

  // Calm menu / world-map theme — slower, softer, lullaby-adjacent
  // (C major pentatonic, 92 BPM, sparse drums)
  static MENU = {
    bpm: 92, rootHz: 261.63, scale: [0,2,4,7,9],
    melody: [4,2,0,2, 4,4,4,2, 2,2,2,4, 7,4,2,0],
    bass:   [0,0,4,4, 2,2,0,0],
    drums:  [1,0,0,0, 0,0,1,0, 1,0,0,0, 0,0,0,0],
    soft:   true,
  };

  constructor(ctx, dest) {
    this._ctx     = ctx;
    this._gain    = null;
    this._playing = false;
    this._beatIdx = 0;
    this._nextBeat = 0;
    this._cfg     = null;
    this._key     = null;   // 'menu' | stage number — avoids restarting same track
    this._timer   = null;
    if (ctx) {
      this._gain = ctx.createGain();
      this._gain.gain.value = 0.20;
      this._gain.connect(dest || ctx.destination);
    }
  }

  // Accepts a stage number (1-6+) or the string 'menu'.
  play(stageId) {
    if (!this._ctx) return;
    if (this._playing && this._key === stageId) return; // already on this track
    this.stop();
    this._cfg      = stageId === 'menu'
      ? MusicPlayer.MENU
      : MusicPlayer.STAGES[Math.min(stageId - 1, 5)];
    this._key      = stageId;
    this._bpmMult  = 1;
    this._playing  = true;
    this._beatIdx  = 0;
    if (this._gain) this._gain.gain.value = this._cfg.soft ? 0.13 : 0.20;
    this._nextBeat = this._ctx.currentTime + 0.08;
    this._schedule();
  }

  speedUp(mult) { this._bpmMult = Math.min(mult, 2.0); }

  stop() {
    this._playing = false;
    this._key     = null;
    if (this._timer) { clearTimeout(this._timer); this._timer = null; }
  }

  setVolume(v) {
    if (this._gain && this._ctx) {
      this._gain.gain.linearRampToValueAtTime(
        Math.max(0, Math.min(1, v)), this._ctx.currentTime + 0.15);
    }
  }

  _schedule() {
    if (!this._playing) return;
    const LOOKAHEAD = 0.18; // seconds of audio to schedule ahead
    const INTERVAL  = 55;   // ms between scheduler wakeups
    while (this._nextBeat < this._ctx.currentTime + LOOKAHEAD) {
      this._scheduleBeat(this._nextBeat);
      // Advance by one 8th-note duration (speed up with bpmMult)
      this._nextBeat += (60 / (this._cfg.bpm * (this._bpmMult || 1))) / 2;
      this._beatIdx   = (this._beatIdx + 1) % 16;
    }
    this._timer = setTimeout(() => this._schedule(), INTERVAL);
  }

  _scheduleBeat(t) {
    const { scale, melody, bass, drums, rootHz, bpm } = this._cfg;
    const bi      = this._beatIdx;
    const beatSec = 60 / (bpm * (this._bpmMult || 1));

    // ── Melody lead (square wave, bright chiptune) ────────────
    const mNote = melody[bi] % scale.length;
    const mHz   = rootHz * 2 * Math.pow(2, scale[mNote] / 12);
    this._playNote(mHz, 'square', beatSec * 0.38, 0.08, t);

    // ── Harmony (3rd above melody, soft triangle) ─────────────
    if (bi % 2 === 0) {
      const harmNote = (mNote + 2) % scale.length;
      const harmHz   = rootHz * 2 * Math.pow(2, scale[harmNote] / 12);
      this._playNote(harmHz, 'triangle', beatSec * 0.36, 0.038, t);
    }

    // ── Bass line (triangle, quarter-note movement) ────────────
    if (bi % 2 === 0) {
      const bIdx = Math.floor(bi / 2) % bass.length;
      const bHz  = rootHz * 0.5 * Math.pow(2, scale[bass[bIdx] % scale.length] / 12);
      this._playNote(bHz, 'triangle', beatSec * 0.82, 0.13, t);
      // Sub-bass doubling for warmth
      this._playNote(bHz * 0.5, 'sine', beatSec * 0.65, 0.055, t);
    }

    // ── Arpeggio flourish on bars 1 and 3 (beats 0 and 8) ─────
    if (bi === 0 || bi === 8) {
      [0, 2, 4, 2].forEach((offset, i) => {
        const ni  = (mNote + offset) % scale.length;
        const ahz = rootHz * 4 * Math.pow(2, scale[ni] / 12);
        this._playNote(ahz, 'sine', beatSec * 0.20, 0.032, t + i * beatSec * 0.22);
      });
    }

    // ── Chord stab every 4 beats ──────────────────────────────
    if (bi % 4 === 0) {
      const rootIdxForBass = bass[Math.floor(bi / 2) % bass.length] % scale.length;
      const chordRoot  = rootHz * Math.pow(2, scale[rootIdxForBass] / 12);
      const chordFifth = chordRoot * Math.pow(2, 7 / 12);
      this._playNote(chordRoot,  'sine', beatSec * 1.55, 0.022, t);
      this._playNote(chordFifth, 'sine', beatSec * 1.55, 0.016, t);
    }

    // ── Drums ─────────────────────────────────────────────────
    if (drums[bi]) {
      const type = (bi === 0 || bi === 8)  ? 'kick'  :
                   (bi === 4 || bi === 12) ? 'snare' : 'hihat';
      this._playDrum(type, t);
    }
    // Off-beat hi-hat for groove
    if (bi % 2 === 1 && bi !== 4 && bi !== 12) {
      this._playDrum('hihat', t);
    }
  }

  _playNote(hz, type, dur, vol, t) {
    if (!this._gain) return;
    const osc  = this._ctx.createOscillator();
    const gain = this._ctx.createGain();
    osc.connect(gain);
    gain.connect(this._gain);
    osc.type = type;
    osc.frequency.setValueAtTime(hz, t);
    gain.gain.setValueAtTime(0, t);
    gain.gain.linearRampToValueAtTime(vol, t + 0.006);
    gain.gain.exponentialRampToValueAtTime(0.001, t + Math.max(dur, 0.04));
    osc.start(t);
    osc.stop(t + Math.max(dur, 0.04) + 0.01);
  }

  _playDrum(type, t) {
    if (!this._gain) return;
    const gain = this._ctx.createGain();
    gain.connect(this._gain);
    if (type === 'kick') {
      const osc = this._ctx.createOscillator();
      osc.connect(gain);
      osc.frequency.setValueAtTime(165, t);
      osc.frequency.exponentialRampToValueAtTime(38, t + 0.09);
      gain.gain.setValueAtTime(0.42, t);
      gain.gain.exponentialRampToValueAtTime(0.001, t + 0.14);
      osc.start(t); osc.stop(t + 0.15);
    } else {
      // White noise buffer for snare / hi-hat
      const bufSize = Math.ceil(this._ctx.sampleRate * 0.12);
      const buf  = this._ctx.createBuffer(1, bufSize, this._ctx.sampleRate);
      const data = buf.getChannelData(0);
      for (let i = 0; i < bufSize; i++) data[i] = Math.random() * 2 - 1;
      const src = this._ctx.createBufferSource();
      src.buffer = buf;
      src.connect(gain);
      if (type === 'snare') {
        gain.gain.setValueAtTime(0.22, t);
        gain.gain.exponentialRampToValueAtTime(0.001, t + 0.10);
        src.start(t); src.stop(t + 0.12);
      } else { // hihat
        gain.gain.setValueAtTime(0.07, t);
        gain.gain.exponentialRampToValueAtTime(0.001, t + 0.022);
        src.start(t); src.stop(t + 0.03);
      }
    }
  }
}

// ─────────────────────────────────────────────────────────────
// HOW TO ADD YOUR AUDIO FILES
// ─────────────────────────────────────────────────────────────
//
// 1. PHONEME FILES → assets/audio/phonemes/<phoneme>.mp3
//    Filename = the grapheme, lowercase, letters only.
//    Examples:
//      "c" phoneme  → assets/audio/phonemes/c.mp3
//      "sh" phoneme → assets/audio/phonemes/sh.mp3
//      "ai" team    → assets/audio/phonemes/ai.mp3
//      "igh" pattern→ assets/audio/phonemes/igh.mp3
//
// 2. WORD FILES → assets/audio/words/<word>.mp3
//    Full pronunciation of the complete word.
//    Examples:
//      assets/audio/words/cat.mp3
//      assets/audio/words/ship.mp3
//      assets/audio/words/light.mp3
//
// 3. SFX FILES → assets/audio/sfx/<name>.mp3
//    coin.mp3      — coin collect ding
//    boost.mp3     — blend boost power-up
//    slash.mp3     — sword slash attack
//    boss-hit.mp3  — boss takes damage
//    victory.mp3   — stage complete fanfare
//    riku-hurt.mp3 — riku takes a hit
//    jump.mp3      — jump sound
//    stomp.mp3     — stomping a minion
//
// The game automatically tries the file first,
// Whole words fall back to browser speech; SFX can fall back to tones.
// Individual speech sounds never fall back to letter names.
// ─────────────────────────────────────────────────────────────
