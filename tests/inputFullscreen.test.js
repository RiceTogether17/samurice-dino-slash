'use strict';
const assert = require('node:assert/strict');
const { readFileSync } = require('node:fs');
const { join } = require('node:path');
const test = require('node:test');
const { setImmediate } = require('node:timers');
const { runInNewContext } = require('node:vm');

const source = readFileSync(join(__dirname, '../js/core/input.js'), 'utf8');
function input(document) {
  const window = { document };
  runInNewContext(source, { window });
  return window.Input;
}

test('fullscreen reports an unavailable API and catches rejected and thrown requests', async () => {
  for (const documentElement of [
    {},
    { requestFullscreen: () => Promise.reject(new Error('unsupported')) },
    { webkitRequestFullscreen: () => { throw new Error('unsupported'); } },
  ]) {
    let called = 0;
    input({ documentElement }).toggleFullscreen(() => called++);
    await new Promise(resolve => setImmediate(resolve));
    assert.equal(called, 1);
  }
});

test('fullscreen still requests the document element and exits native fullscreen', async () => {
  let entered = false, exited = false;
  const documentElement = { requestFullscreen() {
    assert.equal(this, documentElement);
    entered = true;
    return Promise.resolve();
  } };
  const document = { documentElement, exitFullscreen: () => { exited = true; } };
  const map = input(document);
  map.toggleFullscreen(assert.fail);
  await new Promise(resolve => setImmediate(resolve));
  assert.equal(entered, true);
  document.fullscreenElement = documentElement;
  map.toggleFullscreen(assert.fail);
  assert.equal(exited, true);
});
