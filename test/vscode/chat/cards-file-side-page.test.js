// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/* Checks how the window step cards-file finds the page of the conversation it opens in the secondary side bar
   (lib/t2-cards-file.js sidePage), on a stand-in of the window. The side bar shows a page for a new conversation of its
   own as it opens; a conversation opened there afterwards takes the view's webview from it: VS Code loads the next page
   into a hidden frame (pending-frame) while the one before stays on the screen, then shows the new frame and removes
   the old one, whose frame is detached from then on. Only the page of the conversation asked for counts, and only once
   it is the frame shown. */
const test = require('node:test');
const assert = require('node:assert/strict');
const path = require('path');

const { sidePage } = require(path.join(__dirname, 'lib', 't2-cards-file.js'));

const SIDE_BOX = { x: 1140, y: 35, width: 300, height: 830 };
const EDITOR_BOX = { x: 360, y: 35, width: 760, height: 830 };

/* A window whose pages are given by `pagesAt(read)`, the pages on the screen at the read-th read of the window's
   frames: each { conversation, agent, place: 'side' | 'editor', pending }. A page that was there and is no longer is
   detached, as VS Code removes a frame: reading it throws. */
function fakeWindow(pagesAt) {
  const main = { parentFrame: () => null };
  const outerOf = (place) => ({
    parentFrame: () => main,
    frameElement: async () => ({ isVisible: async () => true, boundingBox: async () => (place === 'side' ? SIDE_BOX : EDITOR_BOX) }),
  });
  const outers = { side: outerOf('side'), editor: outerOf('editor') };
  const frames = new Map();
  let reads = 0;
  let now = [];
  const frameOf = (p) => {
    const key = `${p.place}:${p.conversation}`;
    if (!frames.has(key)) {
      const fr = {
        key,
        spec: p,
        detached: false,
        parentFrame: () => outers[p.place],
        frameElement: async () => ({ getAttribute: (n) => (n === 'id' ? (fr.spec.pending ? 'pending-frame' : 'active-frame') : null) }),
        $: async (sel) => { if (fr.detached) throw new Error('frame.$: Frame was detached'); return sel === '#input' ? {} : null; },
        evaluate: async (fn) => {
          if (fr.detached) throw new Error('frame.evaluate: Frame was detached');
          const was = global.document;
          global.document = { body: { dataset: { conversation: fr.spec.conversation, agent: fr.spec.agent } } };
          try { return fn(); } finally { global.document = was; }
        },
      };
      frames.set(key, fr);
    }
    const fr = frames.get(key);
    fr.spec = p;
    return fr;
  };
  const page = {
    locator: () => ({ first: () => ({ boundingBox: async () => SIDE_BOX }) }),
    frames: () => {
      const listed = pagesAt(reads++).map(frameOf);
      for (const fr of frames.values()) fr.detached = !listed.includes(fr);
      now = listed;
      return [main, outers.side, outers.editor, ...listed];
    },
  };
  /* until() of the window steps without the clock: the test tried again at once, up to a number of times. */
  const until = async (fn) => { for (let i = 0; i < 40; i++) { let v; try { v = await fn(); } catch (_) { v = null; } if (v) return v; } return null; };
  return { t: { page, until }, frame: (place, conversation) => frames.get(`${place}:${conversation}`), now: () => now };
}

const STANDBY = { conversation: 'standby-0001', agent: 'Claude Code', place: 'side', pending: false };
const OPENED = { conversation: 'opened-0002', agent: 'Claude Code', place: 'side' };

test("the conversation opened in the side bar is found by its own page once that page is shown, not by the side bar's page for a new conversation it replaces", async () => {
  /* Reads 0 to 2: the side bar's own page only; 3 and 4: the opened conversation's page loading behind it; from 5 on
     the opened one shown and the side bar's own page gone. */
  const w = fakeWindow((read) => (read < 3 ? [STANDBY] : read < 5 ? [STANDBY, { ...OPENED, pending: true }] : [{ ...OPENED, pending: false }]));
  const got = await sidePage(w.t, OPENED.conversation, 1000);
  assert.ok(got, 'a page is found');
  assert.equal(got.spec.conversation, OPENED.conversation, "the page found is the opened conversation's");
  assert.equal(got.spec.pending, false, 'it is the frame shown, not the one VS Code is still loading the page into');
  assert.equal(got.detached, false, 'its frame is still in the window');
  assert.equal(await got.evaluate(() => document.body.dataset.conversation), OPENED.conversation);
});

test("with only the side bar's page for a new conversation there, the opened conversation's page is not found", async () => {
  const w = fakeWindow(() => [STANDBY]);
  assert.equal(await sidePage(w.t, OPENED.conversation, 1000), null);
});

test("the opened conversation's page in an editor tab is not taken for the side bar's", async () => {
  const w = fakeWindow(() => [STANDBY, { ...OPENED, place: 'editor', pending: false }]);
  assert.equal(await sidePage(w.t, OPENED.conversation, 1000), null);
});

test('without a conversation id no page is taken', async () => {
  const w = fakeWindow(() => [STANDBY]);
  assert.equal(await sidePage(w.t, '', 1000), null);
});
