// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * A long queued message folds as your sent messages do (media/chat.js queuedFold, showQueue): each row of the queue,
 * yours, one a supervisor passed on and one from another conversation, holds the fold of a sent message with Show
 * more and Show less, which the page measures and folds as it does a sent one, and whether one is open is kept by its
 * id while the queue is drawn anew with every head. No style sheet clips a queued message's words at a height of its
 * own. The window test (test/vscode/chat/lib/queued-fold.js) measures the folds.
 */
const test = require('node:test');
const assert = require('node:assert/strict');
const chatText = require('./page-text');

const JS = chatText.script();
const CSS = chatText.style();
/* The text of the function that `sig` starts, to its closing brace. */
const body = (sig) => { const at = JS.indexOf(sig); assert.ok(at >= 0, `no ${sig}`); return JS.slice(at, JS.indexOf('\n  }\n', at)); };

test('a queued message of yours and one from another conversation or a supervisor hold the fold of a sent message', () => {
  const box = body('function queuedBox(q) {');
  assert.equal((box.match(/queuedFold\(row, box, clip, /g) || []).length, 2, 'the row from another conversation and the row of your own each fold');
  assert.doesNotMatch(box, /box\.append\(clip\b/, 'no row puts its words in its box without the fold');
  const fold = body('function queuedFold(');
  assert.match(fold, /foldButton\(entry, 'fold-more', 'Show more'\)/);
  assert.match(fold, /foldButton\(entry, 'fold-less', 'Show less'\)/);
  assert.match(fold, /foldOf\.set\(entry\.body, entry\)/);
  assert.match(fold, /queuedOpen\.has\(/, 'one opened before is drawn open');
  const agent = body('function paintAgentQueue(q) {');
  assert.match(agent, /queuedFold\(row, box, clip, it\.id\)/);
  assert.doesNotMatch(agent, /queuedEl\.replaceChildren/, 'the queue is shown through showQueue');
});

test('the queue is shown, watched and folded in one place, and opening or folding a message keeps it by its id', () => {
  const show = body('function showQueue(rows) {');
  assert.match(show, /queuedEl\.insertBefore\(r\.el, at\)/, 'the rows drawn go in among those that stay');
  assert.match(show, /foldWatch\.unobserve\(/, 'the rows that go are no longer watched');
  assert.match(show, /foldWatch\.observe\(/);
  assert.match(show, /paintFolds\(folds\)/, 'the rows drawn are folded before the page is next drawn');
  assert.doesNotMatch(body('function paintQueued(h) {'), /queuedEl\.replaceChildren/, 'the queue is shown through showQueue');
  assert.match(body('function foldButton(entry, cls, text) {'), /if \(entry\.keep\) entry\.keep\(entry\.unfolded\);/);
  assert.match(body('function openScrolledFold(clip) {'), /if \(entry\.keep\) entry\.keep\(true\);/);
  assert.match(body('function setFold(lines) {'), /queuedFolds\.shown/, 'a new length folds the queue again too');
});

test('no style sheet clips a queued message at a height of its own', () => {
  const clipped = [...CSS.matchAll(/([^{}]*\.queued-msg[^{}]*\.fold-clip[^{}]*)\{([^}]*)\}/g)]
    .filter((m) => /max-height|line-clamp/.test(m[2])).map((m) => m[1].replace(/\/\*[\s\S]*?\*\//g, '').trim());
  assert.deepEqual(clipped, []);
});
