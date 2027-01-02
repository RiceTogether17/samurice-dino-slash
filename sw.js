// ─────────────────────────────────────────────────────────────
// SERVICE WORKER — sw.js  (Phase 9: PWA offline support)
//
// Strategy: cache-first for static assets (sprites, CSS, JS),
// network-first for the HTML shell so updates reach users quickly.
// The cache name is versioned — bump CACHE_VERSION when deploying
// new assets so old caches are evicted automatically.
// ─────────────────────────────────────────────────────────────
'use strict';

const CACHE_VERSION = 'samurice-v81';
const CACHE_NAME    = `${CACHE_VERSION}-static`;

// Assets that should be pre-cached at install time (critical path).
const PRECACHE_URLS = [
  './',
  './index.html',
  './css/style.css',
  './js/core/arrays.js',
  './js/core/fixedStep.js',
  './js/core/input.js',
  './js/core/settings.js',
  './js/core/ui.js',
  './js/core/quality.js',
  './js/core/spriteCache.js',
  './js/core/renderPatch.js',
  './js/phonicsData.js',
  './js/learn/wordPictures.js',
  './js/progressTracker.js',
  './js/audioManager.js',
  './js/levels/stageLayouts.js',
  './js/runnerEngine.js',
  './js/endlessBattle.js',
  './js/learn/review.js',
  './js/combat/coach.js',
  './js/combat/patterns.js',
  './js/combat/combatEngine.js',
  './js/tutorial.js',
  './js/slashGame.js',
  './js/game.js',
  './js/parentDashboard.js',
  './js/engagementEngine.js',
  './manifest.json',
  './assets/fonts/Andika-Regular.woff2',
  './assets/fonts/Andika-Bold.woff2',
  './assets/audio/manifest.json',
  './assets/audio/phonemes/long_oo.mp3',
  './assets/audio/phonemes/short_oo.mp3',
  './assets/audio/phonemes/aw.mp3',
  './assets/audio/phonemes/s.mp3',
  './assets/audio/phonemes/schwa.mp3',
  './assets/sprites/giri.webp',
  './assets/words/sun.webp',
  './assets/words/moon.webp',
  './assets/sprites/riku-strike.webp',
  './assets/sprites/riku-title.webp',
  './assets/sprites/riku-studio-storm.webp',
  './assets/icons/slash-logo.svg',
  './assets/dinosaurs/trex-attack.webp',
  './assets/backgrounds/arena-3.jpg',
  './assets/sprites/phonics-coin.webp',
  './assets/icons/riku-icon-192.png',
  './assets/icons/riku-icon-512.png',
  './assets/icons/riku-maskable-512.png',
  './assets/icons/riku-touch-180.png',
  './assets/icons/riku-favicon-32.png',
];

// ── Install: pre-cache critical files ────────────────────────
self.addEventListener('install', event => {
  event.waitUntil(
    caches.open(CACHE_NAME)
      .then(cache => cache.addAll(PRECACHE_URLS))
      .then(() => self.skipWaiting()),
  );
});

// ── Activate: clean up old caches from previous versions ─────
self.addEventListener('activate', event => {
  event.waitUntil(
    caches.keys().then(keys =>
      Promise.all(
        keys
          .filter(k => k !== CACHE_NAME)
          .map(k => caches.delete(k)),
      ),
    ).then(() => self.clients.claim()),
  );
});

// ── Fetch: cache-first for assets, network-first for HTML ────
self.addEventListener('fetch', event => {
  const { request } = event;
  const url = new URL(request.url);

  // Only handle same-origin requests
  if (url.origin !== location.origin) return;

  // Network-first for the HTML document so updates propagate quickly
  if (request.mode === 'navigate') {
    event.respondWith(
      fetch(request)
        .then(resp => {
          const clone = resp.clone();
          caches.open(CACHE_NAME).then(c => c.put(request, clone));
          return resp;
        })
        .catch(() => caches.match(request)),
    );
    return;
  }

  // Cache-first for everything else (sprites, audio, JS, CSS)
  event.respondWith(
    caches.match(request).then(cached => {
      if (cached) return cached;
      return fetch(request).then(resp => {
        if (!resp || resp.status !== 200 || resp.type === 'opaque') return resp;
        const clone = resp.clone();
        caches.open(CACHE_NAME).then(c => c.put(request, clone));
        return resp;
      });
    }),
  );
});
