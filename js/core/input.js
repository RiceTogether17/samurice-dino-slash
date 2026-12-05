'use strict';
// ============================================================
// INPUT MAP — js/core/input.js
//
// One table of which keys mean which action, shared by every mode, so a
// child who learns "X slashes" or "Space jumps" in one place finds it the
// same everywhere. Modes still decide what an action does.
// ============================================================
const INPUT_MAP = Object.freeze({
  left:  ['ArrowLeft', 'KeyA'],
  right: ['ArrowRight', 'KeyD'],
  jump:  ['Space', 'ArrowUp', 'KeyW'],
  down:  ['ArrowDown', 'KeyS'],
  slash: ['KeyX', 'KeyJ', 'KeyK'],
  pause: ['KeyP'],
});

const _ACTION_OF = new Map();
for (const [action, codes] of Object.entries(INPUT_MAP)) for (const c of codes) _ACTION_OF.set(c, action);

const Input = Object.freeze({
  MAP: INPUT_MAP,
  /** The action a KeyboardEvent.code means, or null. */
  actionOf(code) { return _ACTION_OF.get(code) || null; },
  /** True when `e` is a key for `action`. Held-key auto-repeat is not a
   *  new press for one-shot actions (jump, slash, pause). */
  is(e, action, { allowRepeat = false } = {}) {
    if (!e || _ACTION_OF.get(e.code) !== action) return false;
    return allowRepeat || !e.repeat;
  },
});

if (typeof window !== 'undefined') window.Input = Input;
