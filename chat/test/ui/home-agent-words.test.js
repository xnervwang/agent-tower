// BSD 3-Clause License
// Copyright (c) 2027, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * The sidebar home page's message box says whom its message asks (media/codex-home.js paint): another agent's home
 * page shows the words the host gives with homeCodex { on: false, ask }, as placeholder and name, and keeps them after
 * a message is sent; Codex's home page has Codex's "Do anything" for both, and going back to another agent's shows
 * that agent's words again.
 */
const test = require('node:test');
const assert = require('node:assert/strict');
const { homePage } = require('./home-dom.js');

const words = (p) => [p.box.placeholder, p.box.getAttribute('aria-label')];

test('another agent\'s home page names it in the box, Codex\'s says Do anything, each in turn', () => {
  const p = homePage();
  p.home.onMessage({ type: 'homeCodex', on: false, agent: 'OpenCode', ask: 'Ask OpenCode' });
  assert.deepEqual(words(p), ['Ask OpenCode', 'Ask OpenCode']);
  p.home.picks('hello');
  assert.deepEqual(words(p), ['Ask OpenCode', 'Ask OpenCode'], 'kept once a message is sent');
  p.codex();
  assert.deepEqual(words(p), ['Do anything', 'Do anything']);
  p.home.onMessage({ type: 'homeCodex', on: false, agent: 'Claude Code', ask: 'Ask Claude' });
  assert.deepEqual(words(p), ['Ask Claude', 'Ask Claude']);
  p.home.onMessage({ type: 'homeCodex', on: false });
  assert.deepEqual(words(p), ['Do anything', 'Do anything'], 'no agent known: the home page\'s own words');
});
