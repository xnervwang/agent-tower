// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * The page is told when its Claude Code conversation runs a new program (src/host/claude-extras.js 'claudeProgram'):
 * once the page is up, the first event after the conversation's programRun() changed says so, once, so that the page
 * forgets what it kept for the program before (the Plugins dialog's "Restart Claude to apply plugin changes", which
 * Claude Code's panel clears as it starts a program anew). Before the page is up, and while the count stays, nothing is
 * said; a conversation without the count says nothing either.
 */
const test = require('node:test');
const assert = require('node:assert/strict');
const X = require('../../src/host/claude-extras');
const { createFakeVscode } = require('../ui/fake-vscode');
const { createFakeConversation } = require('../ui/fake-conversation');

function extras(conv = {}) {
  const vscode = createFakeVscode();
  const c = createFakeConversation();
  c.engine = 'claude';
  c.id = 'conv-run';
  c.cwd = '/w';
  c.readSessionChanges = async () => ({ files: [] });
  c.options = () => [{ id: 'mode', value: 'default' }];
  Object.assign(c, conv);
  const posted = [];
  const x = X.createClaudeExtras({ vscode, conversation: c, post: (m) => posted.push(m) });
  return { x, c, said: () => posted.filter((m) => m.type === 'claudeProgram').length };
}

test('a new program, counted by programRun(), is said to the page once, after the page is up', () => {
  let run = 1;
  const t = extras({ programRun: () => run });
  run = 2;
  t.x.onEvent({ type: 'options', options: [] });
  assert.equal(t.said(), 0, 'not before the page is up');
  t.x.onMessage({ type: 'claudeReady' });
  t.x.onEvent({ type: 'options', options: [] });
  t.x.onEvent({ type: 'turnEnd', reason: 'endTurn' });
  assert.equal(t.said(), 0, 'nor while the count stays as it was when the page came up');
  run = 3;
  t.x.onEvent({ type: 'pending', items: [] });
  t.x.onEvent({ type: 'options', options: [] });
  assert.equal(t.said(), 1, 'once for the new program');
  run = 4;
  t.x.onEvent({ type: 'turnStart', turnId: 't1' });
  assert.equal(t.said(), 2, 'and once more for the next');
});

test('a conversation without the count says nothing', () => {
  const t = extras();
  t.x.onMessage({ type: 'claudeReady' });
  t.x.onEvent({ type: 'options', options: [] });
  assert.equal(t.said(), 0);
});
