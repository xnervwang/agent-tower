// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * Tests for what the page says about an image in a reply it does not draw: one at a web address is a link whose hover
 * says why, in OpenCode Agent Plus's words, on all three kinds of conversation; one that cannot be read is a box with
 * the reason and the path on two lines, as Claude Code Plus draws it, with the 4px corners of both.
 */
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const path = require('path');
const P = require('../../media/chat.js');

const ROOT = path.join(__dirname, '..', '..');
const PAGE = fs.readFileSync(path.join(ROOT, 'media', 'chat.js'), 'utf8');
const CSS = fs.readFileSync(path.join(ROOT, 'media', 'chat.css'), 'utf8');

test("a web address's image is a link whose hover says it is not loaded here and a click opens it", () => {
  assert.equal(P.WEB_IMAGE_TIP, 'Web images are not loaded here. Click to open in the browser.');
  assert.match(PAGE, /const webTip = md\.utils\.escapeHtml\(P\.WEB_IMAGE_TIP\);/);
  assert.match(PAGE, /return `<a class="image-link" href="\$\{esc\(src\)\}" title="\$\{webTip\}">\$\{esc\(alt \|\| src\)\}<\/a>`;/, 'the image markdown draws');
  assert.match(PAGE, /const shown = P\.imageLink\(raw, img\.alt, AGENT\);\n[\s\S]{0,300}?\n\s*const a = el\('a', shown\.file \? 'image-link image-file' : 'image-link', shown\.text\);\n\s*a\.setAttribute\('href', raw\);\n\s*if \(shown\.title\) a\.title = shown\.title;/, 'and one an <img> in the reply names');
  assert.equal(P.imageLink('https://example.com/a.png', 'a', 'Claude Code').title, P.WEB_IMAGE_TIP, 'its hover');
});

test('an image that cannot be read is a box of two lines, the reason and the path, with corners of 4px', () => {
  assert.match(PAGE, /box\.append\(el\('span', 'image-note-text', text\)\);\n\s*if \(src\) box\.append\(el\('span', 'image-note-path', src\)\);/);
  assert.match(CSS, /\.image-missing \{[^}]*border-radius: 4px;/);
});
