'use strict';
// Player settings shared by every mode, so a toggle means the same thing
// everywhere. Relaxed Mode is ON unless the family has turned it off:
// the menu, the battles and the runner all read it from here.
const Settings = {
  relaxed() {
    try { return localStorage.getItem('samurice_relaxed') !== '0'; } catch (_) { return true; }
  },
  setRelaxed(on) {
    try { localStorage.setItem('samurice_relaxed', on ? '1' : '0'); } catch (_) { /* private mode */ }
  },
  // Giri, the companion who chips in after repeated mistakes. On unless
  // turned off: his help is offered, never required.
  giri() {
    try { return localStorage.getItem('samurice_giri') !== '0'; } catch (_) { return true; }
  },
  setGiri(on) {
    try { localStorage.setItem('samurice_giri', on ? '1' : '0'); } catch (_) { /* private mode */ }
  },
};
if (typeof window !== 'undefined') window.Settings = Settings;
