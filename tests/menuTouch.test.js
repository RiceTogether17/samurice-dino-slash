'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const { loadScript } = require('./helpers/loadScript');
const noop = () => {};
const { Input } = loadScript('js/core/input.js', { capture: ['Input'] });
const { SlashGame } = loadScript('js/slashGame.js', {
  capture: ['SlashGame'], Input, document: { addEventListener: noop },
});
function probe(state = 'shop') {
  const listeners = new Map();
  const g = Object.create(SlashGame.prototype);
  Object.assign(g, {
    state, W: 844, H: 390, _campaignCard: { open: false },
    _shopScroll: 0, _achScroll: 0, _scrollMax: 200,
    canvas: { addEventListener: (event, handle) => listeners.set(event, handle),
      getBoundingClientRect: () => ({ left: 0, top: 0, width: 844, height: 390 }) },
  });
  const clicks = [];
  g._handleCanvasClick = (x, y) => clicks.push([x, y]);
  g._bindMenuInput();
  const t = (identifier, clientX, clientY) => ({ identifier, clientX, clientY });
  const fire = (type, ...changedTouches) => listeners.get(type)?.({
    type, changedTouches, touches: changedTouches, preventDefault: noop,
  });
  return { g, t, fire, clicks };
}

test('a shop swipe starting on Buy scrolls without activating the button', () => {
  const { g, t, fire, clicks } = probe();
  const a = t(1, 380, 258);
  fire('touchstart', a);
  assert.equal(clicks.length, 0, 'no purchase on finger-down');
  fire('touchmove', t(1, 380, 180));
  fire('touchend', t(1, 380, 180));
  assert.equal(g._shopScroll, 78);
  assert.equal(clicks.length, 0);
  fire('touchstart', a);
  fire('touchend', a);
  assert.deepEqual(clicks, [[380, 258]], 'next deliberate tap works once');
});
test('touchcancel, rotation or moving sideways never activate a menu control', () => {
  const { g, t, fire, clicks } = probe();
  const a = t(1, 420, 360);
  fire('touchstart', a);
  fire('touchcancel', a);
  fire('touchstart', a);
  g._menuUp();
  fire('touchend', a);
  fire('touchstart', a);
  fire('touchmove', t(1, 460, 360));
  fire('touchend', t(1, 460, 360));
  assert.equal(clicks.length, 0);
});
test('the achievements list tracks the original finger only and cancels multi-finger taps', () => {
  const { g, t, fire, clicks } = probe('achievements');
  const a = t(1, 200, 250), b = t(2, 220, 300);
  fire('touchstart', a);
  fire('touchstart', b);
  fire('touchmove', t(2, 220, 180));
  fire('touchend', b);
  assert.equal(g._achScroll, 0);
  fire('touchmove', t(1, 200, 170));
  fire('touchend', t(1, 200, 170));
  assert.equal(g._achScroll, 80);
  assert.equal(clicks.length, 0);
});
test('tapping into the shop from mode select cannot also buy on release', () => {
  const { g, t, fire, clicks } = probe('mode-select');
  g._handleCanvasClick = (x,y) => { clicks.push([x,y]); g.state = 'shop'; };
  const a = t(1, 400, 250);
  fire('touchstart', a);
  fire('touchend', a);
  assert.equal(clicks.length, 1);
});
test('clipped shop buttons and blank space are inert; explicit Back leaves to the previous mode', () => {
  const g = Object.create(SlashGame.prototype);
  Object.assign(g, {
    state: 'shop', _preShopState: 'endless-gameover',
    _shopListBand: { top: 96, bottom: 332 },
    _shopItemRects: [{ bx: 100, by: 324, bw: 62, bh: 24, item: { id: 'clipped' } }],
    _shopBackRect: { x: 342, y: 338, w: 160, h: 44 },
  });
  g.progress = { ownsItem: () => { throw new Error('Invisible purchase cannot be handled'); } };
  g._clickShop(130, 340);
  g._clickShop(50, 150);
  assert.equal(g.state, 'shop');
  g._clickShop(400, 360);
  assert.equal(g.state, 'endless-gameover');
  assert.equal(g._preShopState, null);
});
