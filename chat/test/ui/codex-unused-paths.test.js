// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * What a Codex page no longer goes through: a server's request to open a link answers from its own card
 * (codex-timeline.js paintLink), whose Open in browser carries no answer, so nothing on the page opens the link before
 * answering; and codex-messages.js is given only what it reads.
 */
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const path = require('path');

const ROOT = path.join(__dirname, '..', '..');
const PAGE = fs.readFileSync(path.join(ROOT, 'media', 'chat.js'), 'utf8');
const MESSAGES = fs.readFileSync(path.join(ROOT, 'media', 'codex-messages.js'), 'utf8');
const CX = require('../../media/codex-composer.js');
const TIMELINE = fs.readFileSync(path.join(ROOT, 'media', 'codex-timeline.js'), 'utf8');

test('the link card\'s Open in browser carries no answer, and the page has no step that opens the link before an answer', () => {
  assert.match(TIMELINE, /const b = buttons\.find\(\(x\) => x\.dataset && x\.dataset\.decision === 'open'\);[\s\S]{0,80}delete b\.dataset\.decision;/);
  assert.doesNotMatch(PAGE, /openFirst/);
  assert.doesNotMatch(fs.readFileSync(path.join(ROOT, 'media', 'codex-composer.js'), 'utf8'), /openFirst|urlOpened/);
  assert.equal(typeof CX.httpsUrl, 'function', 'the check of an address the page may open stays');
});

test('codex-messages.js is created with what it reads', () => {
  const takes = /function create\(\{ ([^}]*) \} = \{\}\)/.exec(MESSAGES);
  assert.ok(takes, 'codex-messages.js create()');
  const given = /window\.CodexMessages\.create\(\{ ([\s\S]*?) \}\) : null;/.exec(PAGE);
  assert.ok(given, 'chat.js creates it');
  const names = (s) => s.split(',').map((x) => x.trim().split(':')[0].trim()).filter(Boolean).sort();
  assert.deepEqual(names(given[1]), names(takes[1]));
});
