// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * The view the window test claude-command-end (test/vscode/chat/lib/claude-command-end.js) sizes its chain from: read
 * from the page as the Claude Code panel's new look works out the view of a card over its message box, the log's
 * height and the 35px over it, at most the page's, less the blocks the bar under the log shows in its flow and the
 * panel's 26px for its button to the latest message; not the bar's own height, which takes in its fade over the log
 * and the room under the message box. It is the view media/claude-command-cap.js gives the card.
 */
const test = require('node:test');
const assert = require('node:assert/strict');
const C = require('../../media/claude-command-cap.js');
const { readEnd, overGivenRoom, viewFrom } = require('../../../test/vscode/chat/lib/claude-command-end.js');

/* The page's button to the latest message as its style gives it while it is hidden: 28px, border-box, a 1px edge. */
const JUMP = Object.freeze({ height: '28px', boxSizing: 'border-box', borderTopWidth: '1px', borderBottomWidth: '1px', paddingTop: '3px', paddingBottom: '3px' });
/* The bar's own room around its blocks: the fade over the log and the space under the message box. */
const FADE = 24;
const UNDER = 16;

/*
 * A small page with an open command card, for the step's in-page readers: the log `log` high on a page `innerHeight`
 * high; under the log the bar, its blocks `blocks` ({ height, display, position }) inside its own fade and the room
 * under them, its offsetHeight that of the blocks in its flow and that room; the card's `--view` `view` and its takes
 * `takes`. Its command's box has no row under it; given room it is at most `room` high, else `held`, its command
 * `scroll` high and `client` of it shown.
 */
function page({ innerHeight = 799, log = 764, blocks, view = '', takes, room = 400, held = 300, scroll = 600, client = 300 }) {
  const styles = new Map();
  const shown = (b) => (b.display || 'block') !== 'none' && b.position !== 'absolute' && b.position !== 'fixed';
  const kids = blocks.map((b) => { const e = { clientHeight: b.height }; styles.set(e, { display: b.display || 'block', position: b.position || 'static' }); return e; });
  const bar = { children: kids, offsetHeight: FADE + blocks.filter(shown).reduce((a, b) => a + b.height, 0) + UNDER };
  const rect = () => ({ top: 0, bottom: 0, left: 0, right: 0, width: 334, height: 0 });
  const card = {
    dataset: takes === undefined ? {} : { commandTakes: takes },
    style: { getPropertyValue: (k) => (k === '--view' ? view : '') },
    getBoundingClientRect: rect, append() {},
    querySelector: (sel) => (sel === ':scope > .perm-what.mono' ? box : null),
  };
  const box = {
    getClientRects: () => [rect()], closest: () => card, nextElementSibling: null, getBoundingClientRect: rect,
    hasAttribute: () => false, scrollHeight: scroll, clientHeight: client, textContent: 'echo notes', querySelectorAll: () => [],
  };
  styles.set(box, { get maxHeight() { return `${/(^| )room( |$)/.test(card.dataset.commandTakes || '') ? room : held}px`; }, lineHeight: '19.305px' });
  const body = { offsetHeight: innerHeight };
  styles.set(body, { getPropertyValue: (k) => (k === '--vscode-chat-font-size' ? '13px' : '') });
  const ink = () => ({ clearRect() {}, fillRect() {}, fillStyle: '', getImageData: () => ({ data: [0, 0, 0, 255] }) });
  const doc = {
    body,
    querySelector: (sel) => (sel === '.permission:not(.settled) .perm-what.mono' ? box : sel === '.permission:not(.settled)' ? card : null),
    getElementById: (id) => ({ log: { clientHeight: log }, bottom: bar })[id] || null,
    createElement: (tag) => (tag === 'canvas' ? { width: 0, height: 0, getContext: ink } : { style: {}, remove() {} }),
  };
  const getComputedStyle = (e) => styles.get(e) || { backgroundColor: 'rgb(0, 0, 0)', lineHeight: '19.305px', whiteSpace: 'pre', getPropertyValue: () => '' };
  return { doc, card, bar, getComputedStyle, innerHeight };
}
/* Runs in-page reader `fn` on page `p`, as the step's frame would. */
function onPage(p, fn) {
  const keys = ['document', 'getComputedStyle', 'innerHeight'];
  const was = keys.map((k) => Object.getOwnPropertyDescriptor(globalThis, k));
  Object.assign(globalThis, { document: p.doc, getComputedStyle: p.getComputedStyle, innerHeight: p.innerHeight });
  try { return fn(); } finally {
    keys.forEach((k, i) => { if (was[i]) Object.defineProperty(globalThis, k, was[i]); else delete globalThis[k]; });
  }
}

test("the view is the log's height and 35px, at most the page's, less the bar's blocks and the panel's 26px for its button, as measured on the panel", () => {
  /* The Claude Code panel's new look, 2.1.347, a card with a command and one without: its message box one row (76px),
     the page 799 and 999 high, the log the page less its 35px head; the box two rows (106px), as this page's is when
     about 393 pixels wide. */
  assert.equal(viewFrom({ log: 764, page: 799, blocks: 76 }), 697);
  assert.equal(viewFrom({ log: 964, page: 999, blocks: 76 }), 897);
  assert.equal(viewFrom({ log: 764, page: 799, blocks: 106 }), 667);
  /* A log shorter than the page less its head: its height and the 35px. */
  assert.equal(viewFrom({ log: 500, page: 799, blocks: 76 }), 433);
  assert.equal(viewFrom({ log: 0, page: 60, blocks: 76 }), 0);
});

test("the step's view is the one the page gives a card, its button to the latest message as the page's style sizes it", () => {
  const jump = C.innerOf(JUMP);
  assert.equal(jump, 26);
  for (const page of [384, 467, 799, 999]) {
    for (const log of [page - 35, page - 200, page]) {
      for (const blocks of [0, 76, 96, 106, 132]) {
        assert.equal(viewFrom({ log, page, blocks }), C.viewOf(log, page, blocks + jump), `page ${page}, log ${log}, blocks ${blocks}`);
      }
    }
  }
});

test("readEnd reads the blocks the bar shows in its flow, not the bar's own height, and the view the card has", () => {
  /* A hidden status line, the message box, a menu and a note floating over the bar. */
  const blocks = [{ height: 20, display: 'none' }, { height: 76 }, { height: 200, position: 'absolute' }, { height: 30, position: 'fixed' }];
  const p = page({ blocks, view: '697px' });
  assert.equal(p.bar.offsetHeight, 116);
  const x = onPage(p, readEnd);
  assert.deepEqual(x.bar, { log: 764, page: 799, body: 799, blocks: 76, edge: 1 });
  assert.equal(viewFrom(x.bar), 697, 'not 799 less the bar\'s 116px');
  assert.equal(x.viewSet, 697);
  /* The status line shown takes its height too. */
  const y = onPage(page({ blocks: [{ height: 20, display: 'flex' }, { height: 76 }], view: '677px' }), readEnd);
  assert.equal(y.bar.blocks, 96);
  assert.equal(viewFrom(y.bar), 677);
  assert.equal(y.viewSet, 677);
});

test('the box given room is read with that take for a moment, and the card keeps its own', () => {
  for (const takes of ['room top rows', '', undefined]) {
    const p = page({ blocks: [{ height: 76 }], takes, room: 372.55, held: 302.85, scroll: 640, client: 302 });
    const got = onPage(p, overGivenRoom);
    assert.deepEqual(got, { max: 372.55, height: 640, client: 302 }, `takes ${JSON.stringify(takes)}`);
    assert.deepEqual(p.card.dataset, takes === undefined ? {} : { commandTakes: takes }, `takes ${JSON.stringify(takes)} put back`);
  }
});
