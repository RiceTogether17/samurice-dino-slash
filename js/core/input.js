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

  // A fullscreen rotation can update the visual viewport and wrapper on
  // different frames. Coalesce the notifications and check once after layout.
  watchViewport(wrapper, resize) {
    const view = window, doc = view.document;
    const signals = [[view, 'resize'], [view, 'orientationchange'],
      [view.visualViewport, 'resize'], [view.screen?.orientation, 'change'],
      [doc, 'fullscreenchange'], [doc, 'webkitfullscreenchange']];
    let frame = 0, settle = 0;
    const schedule = () => {
      if (frame) return;
      frame = view.requestAnimationFrame(() => {
        frame = 0;
        resize();
        if (settle) view.cancelAnimationFrame(settle);
        settle = view.requestAnimationFrame(() => { settle = 0; resize(); });
      });
    };
    for (const [target, event] of signals) target?.addEventListener?.(event, schedule);
    const observer = view.ResizeObserver ? new view.ResizeObserver(schedule) : null;
    observer?.observe(wrapper);
    return () => {
      for (const [target, event] of signals) target?.removeEventListener?.(event, schedule);
      observer?.disconnect();
      if (frame) view.cancelAnimationFrame(frame);
      if (settle) view.cancelAnimationFrame(settle);
    };
  },

  canvasPoint(canvas, width, height, point) {
    const r = canvas.getBoundingClientRect();
    if (!r.width || !r.height) return null;
    return { x: (point.clientX - r.left) * width / r.width,
             y: (point.clientY - r.top) * height / r.height };
  },

  // A game screen can hide during navigation. Never fullscreen that hidden
  // child; the document remains in the browser’s interactive top layer.
  toggleFullscreen(onUnavailable = () => {}) {
    const doc = window.document;
    if (doc.fullscreenElement || doc.webkitFullscreenElement) {
      Input.leaveFullscreen();
      return;
    }
    const target = doc.documentElement;
    const request = target.requestFullscreen || target.webkitRequestFullscreen;
    if (!request) { onUnavailable(); return; }
    try { Promise.resolve(request.call(target)).catch(() => onUnavailable()); }
    catch { onUnavailable(); }
  },

  leaveFullscreen() {
    const doc = window.document;
    if (!(doc.fullscreenElement || doc.webkitFullscreenElement)) return;
    const exit = doc.exitFullscreen || doc.webkitExitFullscreen;
    try { if (exit) Promise.resolve(exit.call(doc)).catch(() => {}); } catch { /* already exiting */ }
  },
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
