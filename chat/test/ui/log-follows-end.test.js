// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * A log at its end stays there as what is under it grows (media/chat.js, the scrolling part), on every agent's page:
 * scrollEnd puts the log at its end, the scroll event that move makes comes a frame later, and a page that grows a row
 * meanwhile (a reply drawn, the box of a running command's output shown) asks scheduleEnd to put it at its end again in
 * the next frame. The browser can move the log a few pixels up on its own in the meantime: a row that leaves sight is
 * skipped (content-visibility: auto, chat.css) at the height it was last drawn at, which can be a fraction of a pixel or
 * a few pixels off the height it had, and the log, at its end, is held to its new end. That scroll is not the user
 * leaving the end, though the rows that grew since then put the log far from it when the scroll event comes. The part
 * is run here with a stand-in log whose frames run the scroll events before the frame callbacks, as the browser's do.
 */
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const path = require('path');

const CHAT_JS = fs.readFileSync(path.join(__dirname, '..', '..', 'media', 'chat.js'), 'utf8');

/* The scrolling part of chat.js: atBottom, scrollEnd, scheduleEnd and the log's scroll listener that decides whether
   the log still follows its end, run on a stand-in log `height` high whose view is `view` high. */
function page(height = 1000, view = 600) {
  const at = CHAT_JS.indexOf('  const atBottom = () => log.scrollHeight');
  const seen = '  let seenSize = `${log.clientWidth}x${log.clientHeight}`;\n';
  const mid = CHAT_JS.indexOf(seen, at);
  assert.ok(at > 0 && mid > at, 'the scrolling part of chat.js');
  const head = CHAT_JS.slice(at, mid + seen.length);
  const start = "  log.addEventListener('scroll', () => {\n    if (stick && log.scrollTop === endTop) return;";
  const s = CHAT_JS.indexOf(start, mid);
  const e = CHAT_JS.indexOf('\n  });\n', s);
  assert.ok(s > 0 && e > s, 'the scroll listener that decides whether the log follows its end');
  const listener = CHAT_JS.slice(s, e + '\n  });\n'.length);
  let frames = [];
  const log = {
    height, clientHeight: view, clientWidth: 800, top: 0, moved: false, listeners: [],
    get scrollHeight() { return this.height; },
    get scrollTop() { return this.top; },
    set scrollTop(v) { this.place(v); },
    /* The browser holds the log's top within its rows, and a move is told by a scroll event in the next frame. */
    place(v) { const t = Math.max(0, Math.min(v, this.height - this.clientHeight)); if (t !== this.top) { this.top = t; this.moved = true; } },
    addEventListener(kind, fn) { if (kind === 'scroll') this.listeners.push(fn); },
    /* The rows laid out `h` high: a log past its new end is held to it. */
    grow(h) { this.height = h; this.place(this.top); },
  };
  // eslint-disable-next-line no-new-func
  const p = new Function('log', 'requestAnimationFrame', 'ResizeObserver', 'staged', 'held', 'showStaged',
    `let stick = true;\nlet endTop = -1;\n${head}${listener}return { get stick() { return stick; }, scrollEnd, scheduleEnd, atBottom };`)(
    log, (fn) => { frames.push(fn); return frames.length; }, function ResizeObserver() {}, { lastChild: null }, false, () => false);
  return Object.assign(p, {
    log,
    /* A frame: the scroll events of the moves since the last one, then the frame callbacks. */
    frame() {
      if (log.moved) { log.moved = false; for (const fn of log.listeners) fn(); }
      const f = frames; frames = [];
      for (const fn of f) fn();
    },
    /* The user scrolls the log `by` pixels (up when negative). */
    scroll(by) { log.place(log.top + by); },
  });
}

test('a log at its end that the browser moves a few pixels up stays at its end as a row under it grows before the scroll event comes', () => {
  for (const off of [0.5, 3, 12]) {
    const p = page();
    p.scrollEnd();
    p.frame();
    assert.equal(p.log.scrollTop, 400, 'at its end');
    /* A row out of sight is skipped a little shorter than it was drawn: the log, at its end, is held to the new end. */
    p.log.grow(1000 - off);
    /* Before the next frame, the box of a running command's output shows its lines: the row grows by 220px. */
    p.log.grow(1220 - off);
    p.scheduleEnd();
    p.frame();
    assert.equal(p.stick, true, `the log still follows its end (moved up ${off}px by the browser)`);
    assert.equal(p.log.scrollTop, 620 - off, 'and is at its end again');
    p.frame();
    assert.equal(p.stick, true, 'and still follows it once its own scroll event comes');
  }
});

test('a scroll up by the user leaves the end, whether or not a row grew meanwhile', () => {
  for (const grew of [0, 220]) {
    const p = page();
    p.scrollEnd();
    p.frame();
    p.scroll(-120);
    if (grew) p.log.grow(1000 + grew);
    p.scheduleEnd();
    p.frame();
    assert.equal(p.stick, false, `the log no longer follows its end (a row grew ${grew}px)`);
    assert.equal(p.log.scrollTop, 280, 'and stays where the user put it');
  }
});

test('a scroll up by less than the 40px of the end keeps the log at its end', () => {
  const p = page();
  p.scrollEnd();
  p.frame();
  p.scroll(-20);
  p.frame();
  assert.equal(p.stick, true);
  assert.equal(p.atBottom(), true);
});
