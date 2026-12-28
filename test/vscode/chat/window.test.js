// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/* Checks how the chat window test finds a chat page's frame (lib/window.js frameWith), against stand-in frames, and the
   zoom level it gives a window of a given size (fitZoom). */
const test = require('node:test');
const assert = require('node:assert');
const { frameWith, fitZoom } = require('./lib/window');

/* A stand-in for a top-level frame holding the chat page of `conversation`, which has its message box from `readyAt`
   on. It answers '#input' and the body[data-conversation=...] selector, as a chat page's body carries it. */
function chatFrame(name, conversation, readyAt) {
  return {
    name,
    parentFrame: () => null,
    $: async (selector) => {
      if (Date.now() < readyAt) return null;
      if (selector === '#input') return {};
      const m = /^body\[data-conversation=("(?:[^"\\]|\\.)*")\]$/.exec(selector);
      return m && JSON.parse(m[1]) === conversation ? {} : null;
    },
  };
}
const pageOf = (frames) => ({ frames: () => frames, locator: () => ({ first: () => ({ boundingBox: async () => null }) }) });

/* Stand-ins for a webview as the workbench holds it: the workbench's frame, the webview's own page in a frame on
   screen, and in that page a frame of its own per page it is given, whose element's id `idNow()` gives, as VS Code's
   webview/browser/pre/index.html sets it: 'pending-frame' while hidden, 'active-frame' once shown. */
function webview() {
  const main = { name: 'main', parentFrame: () => null, $: async () => null };
  const host = { name: 'host', parentFrame: () => main, $: async () => null,
    frameElement: async () => ({ isVisible: async () => true, boundingBox: async () => null }) };
  const page = (name, conversation, idNow) => ({
    ...chatFrame(name, conversation, 0),
    parentFrame: () => host,
    frameElement: async () => ({ getAttribute: async (a) => (a === 'id' ? idNow() : null) }),
  });
  return { main, host, page };
}

test('of a webview\'s frame it shows and the one it holds a new page in, hidden, the one it shows is taken', async () => {
  const w = webview();
  const pending = w.page('pending', 'ses_a', () => 'pending-frame');
  const shown = w.page('shown', 'ses_a', () => 'active-frame');
  const got = await frameWith(pageOf([w.main, w.host, pending, shown]), '#input', 2000, 'ses_a');
  assert.strictEqual(got && got.name, 'shown');
});

test('a page a webview holds hidden is waited on until the webview shows it, not given before', async () => {
  const w = webview();
  const at = Date.now() + 700;
  const late = w.page('late', 'ses_a', () => (Date.now() < at ? 'pending-frame' : 'active-frame'));
  const got = await frameWith(pageOf([w.main, w.host, late]), '#input', 5000, 'ses_a');
  assert.strictEqual(got && got.name, 'late');
  assert.ok(Date.now() >= at, 'given while still hidden');
});

test('a page a webview never shows is not given once the time is up', async () => {
  const w = webview();
  const never = w.page('never', 'ses_a', () => 'pending-frame');
  const got = await frameWith(pageOf([w.main, w.host, never]), '#input', 800);
  assert.ok(!got, `found ${got && got.name}`);
});

test('given a conversation, the frame of its page is waited for, not another chat page that loaded first', async () => {
  const now = Date.now();
  const other = chatFrame('other', 'ses_other', now);
  const wanted = chatFrame('wanted', 'ses_wanted', now + 700);
  const got = await frameWith(pageOf([other, wanted]), '#input', 5000, 'ses_wanted');
  assert.strictEqual(got && got.name, 'wanted');
});

test('given a conversation whose page does not load, nothing is found once the time is up', async () => {
  const other = chatFrame('other', 'ses_other', Date.now());
  const got = await frameWith(pageOf([other]), '#input', 800, 'ses_gone');
  assert.ok(!got, `found ${got && got.name}`);
});

test('with no conversation given, the one chat page on screen is found', async () => {
  const only = chatFrame('only', 'ses_only', Date.now());
  const got = await frameWith(pageOf([only]), '#input', 2000);
  assert.strictEqual(got && got.name, 'only');
});

test('a window of 1440 by 900 CSS pixels, or larger, keeps its zoom', () => {
  assert.strictEqual(fitZoom(1440, 900), 0);
  assert.strictEqual(fitZoom(2073, 1296), 0);
  assert.strictEqual(fitZoom(1600, 900), 0);
});

test('a smaller window is zoomed out to the level nearest to 1440 by 900: two levels for a macOS runner\'s 1024 by 677', () => {
  assert.strictEqual(fitZoom(1024, 677), -2);
  assert.strictEqual(fitZoom(1280, 800), -1);
  assert.strictEqual(fitZoom(1400, 880), 0);
});

test('a size that is not a window size leaves the zoom as it is', () => {
  assert.strictEqual(fitZoom(0, 0), 0);
  assert.strictEqual(fitZoom(NaN, 900), 0);
});
