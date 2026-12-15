// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * Tests for the words a screen reader, or a picture that fails to load, gives for an image Codex looked at: Inspected
 * image, as on Codex's own page, not the image file's name.
 */
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const path = require('path');
const O = require('../../media/agent-own.js');

const PAGE = fs.readFileSync(path.join(__dirname, '../../media/chat.js'), 'utf8');

test('the small image of a look at an image is Inspected image', () => {
  assert.equal(O.viewedImage('Codex', 'read', { path: '/w/app/shot.png' }), '/w/app/shot.png', 'a Codex look at an image');
  assert.equal(O.viewedImage('Claude Code', 'read', { path: '/w/app/shot.png' }), '', 'only on a Codex page');
  assert.match(PAGE, /img\.alt = viewed \? 'Inspected image' : summarizedPrompt\(item\);/);
  assert.doesNotMatch(PAGE, /img\.alt = viewed \? P\.pathParts\(viewed\)\.name/, 'not its file name');
});
