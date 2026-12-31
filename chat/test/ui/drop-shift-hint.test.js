// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * When a chat page says to hold Shift (media/composer.js shiftHint), as the Claude Code panel does in its side bar: a
 * drag of files that came in without Shift and left the window within SHIFT_HINT_MS, VS Code having taken it, at most
 * once in SHIFT_HINT_EVERY_MS; not for a drag held with Shift, one that stayed, one that only moved to another element,
 * or one of no files. And the words, and what a screen reader is told of files attached.
 */
const test = require('node:test');
const assert = require('node:assert/strict');
const C = require('../../media/composer.js');

/* A watcher on a clock the test moves. */
function watcher() {
  let t = 1000;
  const h = C.shiftHint({ now: () => t });
  return { h, at: (ms) => { t = ms; } };
}

test('a drag of files that comes in without Shift and leaves the window at once has the page say to hold Shift', () => {
  const { h, at } = watcher();
  at(1000);
  h.moved({ type: 'dragenter', shiftKey: false, relatedTarget: null, files: true });
  at(1010);
  h.moved({ type: 'dragover', shiftKey: false, files: true });
  at(1040);
  assert.equal(h.left({ relatedTarget: null }), true);
  assert.equal(C.SHIFT_HINT_MS, 500);
  assert.equal(C.SHIFT_HINT_EVERY_MS, 5000);
});

test('it says so at most once in five seconds', () => {
  const { h, at } = watcher();
  const quick = (t0) => { at(t0); h.moved({ type: 'dragenter', files: true }); at(t0 + 30); return h.left({ relatedTarget: null }); };
  assert.equal(quick(10000), true);
  assert.equal(quick(12000), false, 'two seconds after: not again');
  assert.equal(quick(15100), true, 'five seconds after: again');
});

test('not for a drag held with Shift, one that stayed, one that moved within the page, one of no files, or one that ended', () => {
  const { h, at } = watcher();
  at(1000);
  h.moved({ type: 'dragenter', shiftKey: true, files: true });
  at(1030);
  assert.equal(h.left({ relatedTarget: null }), false, 'held with Shift: VS Code lets the page have it');
  at(2000);
  h.moved({ type: 'dragenter', files: true });
  at(2600);
  assert.equal(h.left({ relatedTarget: null }), false, 'it stayed past SHIFT_HINT_MS: the user dragged it out');
  at(3000);
  h.moved({ type: 'dragenter', files: true });
  at(3020);
  assert.equal(h.left({ relatedTarget: {} }), false, 'it only moved to another element of the page');
  at(4000);
  h.moved({ type: 'dragenter', files: false });
  at(4020);
  assert.equal(h.left({ relatedTarget: null }), false, 'no files in it');
  at(5000);
  h.moved({ type: 'dragenter', files: true });
  h.ended();
  at(5020);
  assert.equal(h.left({ relatedTarget: null }), false, 'dropped or ended first');
  at(6000);
  h.moved({ type: 'dragenter', shiftKey: true, files: true });
  at(6100);
  h.moved({ type: 'dragover', shiftKey: false, files: true });
  at(6150);
  assert.equal(h.left({ relatedTarget: null }), true, 'Shift let go during the drag: VS Code takes it then');
});

test('the words name the page\'s agent, as the Claude Code panel names itself; a screen reader is told the files attached', () => {
  assert.equal(C.shiftHintWords('Claude Code'), 'Start dragging, then hold Shift to drop files into Claude Code');
  assert.equal(C.shiftHintWords('OpenCode'), 'Start dragging, then hold Shift to drop files into OpenCode');
  assert.equal(C.attachedWords(['report.txt', 'dot.png']), 'Attached report.txt, dot.png');
  assert.equal(C.attachedWords(['', 'dot.png', '']), 'Attached dot.png', 'those left out are not named');
  assert.equal(C.attachedWords([]), '');
});
