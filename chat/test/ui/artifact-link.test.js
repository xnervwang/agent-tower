// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * Open artifact ↗ on an Artifact call's row, as Claude Code's panel links the page the call published or opened.
 */
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const path = require('path');
const P = require('../../media/chat.js');

const PAGE = fs.readFileSync(path.join(__dirname, '..', '..', 'media', 'chat.js'), 'utf8');
const call = (result, extra = {}) => ({ kind: 'tool', name: 'Artifact', state: 'done', result, ...extra });

test('the link is the one address an Artifact call says it published or opened', () => {
  assert.equal(P.artifactLink(call('Published version 2 at https://claude.ai/artifact/abc')), 'https://claude.ai/artifact/abc');
  assert.equal(P.artifactLink(call('Created a new Artifact at https://claude.ai/artifact/x1')), 'https://claude.ai/artifact/x1');
  assert.equal(P.artifactLink(call('Created a new Artifact at https://claude.ai/a/x1 at https://claude.ai/a/x1')), '', 'two addresses: none');
  assert.equal(P.artifactLink(call('[Version 3 of this artifact as you last saw it]\n\nOpened the Artifact at https://claude.ai/a/z')), 'https://claude.ai/a/z');
  assert.equal(P.artifactLink(call('Something else at https://claude.ai/a/z')), '', 'a result that does not say so');
  assert.equal(P.artifactLink(call('Published at https://claude.ai/a/z', { state: 'error' })), '');
  assert.equal(P.artifactLink(call('Published at https://claude.ai/a/z', { name: 'Bash' })), '');
});

test('the row shows it while there is one, and a click opens it', () => {
  assert.match(PAGE, /entry\.artifactAct = el\('a', 'tool-artifact', 'Open artifact \\u2197'\);/);
  assert.match(PAGE, /entry\.artifactAct\.hidden = !href;/);
  assert.match(PAGE, /if \(href\) api\.postMessage\(\{ type: 'openLink', href \}\);/);
});
