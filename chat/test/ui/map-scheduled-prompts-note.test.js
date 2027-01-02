// BSD 3-Clause License
// Copyright (c) 2027, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * The hover text of the Scheduled prompts section that a Claude Code conversation's agent map dialog shows over its
 * Scheduled tasks section (media/chat.js mapDialog): it says whose the prompts are, so that they are not taken for
 * Agent Tower's scheduled tasks and looked for in the Scheduled tasks view, which lists only those.
 */
const test = require('node:test');
const assert = require('node:assert/strict');
const chatText = require('./page-text');

const chatJs = chatText.script();
/* The words of a `const NAME = '...' + '...';` in chat.js, joined. */
function constWords(name) {
  const m = new RegExp(`const ${name} = ((?:'(?:[^'\\\\]|\\\\.)*'\\s*\\+?\\s*)+);`).exec(chatJs);
  assert.ok(m, `${name} is in chat.js`);
  return [...m[1].matchAll(/'((?:[^'\\]|\\.)*)'/g)].map((x) => x[1].replace(/\\'/g, "'")).join('');
}

test('the Scheduled prompts section is headed by the note that says they are Claude Code\'s own, which the Scheduled tasks view does not list', () => {
  assert.match(chatJs, /mapSection\('map-scheduled', 'Scheduled prompts', sched\.length, SCHEDULED_NOTE,/);
  const note = constWords('SCHEDULED_NOTE');
  assert.match(note, /Claude Code/, note);
  assert.match(note, /\/loop/, note);
  assert.match(note, /Scheduled tasks view/, note);
  /* Agent Tower's own section keeps saying the view lists its tasks. */
  assert.match(constWords('SCHED_NOTE'), /Scheduled tasks view lists every task/);
});
