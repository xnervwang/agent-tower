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
