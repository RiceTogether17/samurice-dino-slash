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
};
if (typeof window !== 'undefined') window.Settings = Settings;
