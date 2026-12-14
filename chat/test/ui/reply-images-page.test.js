// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * How the chat page draws an image a reply gives (media/chat.js, media/chat.css), as Claude Code Plus draws one: the
 * image itself once the extension has read it; in its place while it loads and when it cannot be shown, a box saying so
 * above the image's path; a box saying it did not load when the extension does not answer; a web image as a link.
 */
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const path = require('path');

const ROOT = path.join(__dirname, '..', '..');
const PAGE = fs.readFileSync(path.join(ROOT, 'media', 'chat.js'), 'utf8');
const CSS = fs.readFileSync(path.join(ROOT, 'media', 'chat.css'), 'utf8');
const rule = (sel) => {
  const at = CSS.indexOf(`\n${sel} {`);
  assert.ok(at >= 0, `${sel} has a rule`);
  return CSS.slice(at, CSS.indexOf('}', at));
};

test('a loading image and one that cannot be shown get Claude Code Plus\'s box: what happens, then the path', () => {
  assert.match(PAGE, /const IMAGE_LOADING = 'Loading the image…';/);
  assert.match(PAGE, /const IMAGE_LATE = 'The image did not load\. Reopen the conversation to show it\.';/);
  assert.match(PAGE, /box\.append\(el\('span', 'image-note-text', text\), el\('span', 'image-note-path', src\)\);/);
  const draw = PAGE.slice(PAGE.indexOf('function drawImage('), PAGE.indexOf('function imageLate('));
  assert.match(draw, /img\.hidden = true;\n\s*if \(!loadingNote\(img\)\) img\.before\(imageNote\(src, IMAGE_LOADING, 'image-loading'\)\);/, 'the box stands in while it loads');
  assert.match(draw, /if \(got\.state === 'ok'\) \{ img\.hidden = false; img\.src = got\.url; img\.title = img\.alt \|\| src; \}/);
  assert.match(draw, /else img\.replaceWith\(imageNote\(src, got\.reason\)\);/, 'the reason the extension gave, then the path');
  assert.match(PAGE, /setTimeout\(\(\) => imageLate\(id\), IMAGE_WAIT_MS\);/, 'an unanswered image is given up on');
  assert.match(rule('.md img.reply-image[hidden]'), /display: none;/);
  assert.match(rule('.image-note-path'), /font-family: var\(--vscode-editor-font-family, monospace\);/);
  assert.match(rule('.image-note-path'), /color: var\(--muted\);/);
  assert.match(rule('.image-missing'), /border: 1px dashed var\(--vscode-input-border, var\(--rule\)\);/);
});

test('a reply image is drawn at most 640 by 480, and a web image stays a link named by its words with its address on hover', () => {
  const img = rule('.md img.reply-image');
  assert.match(img, /max-width: min\(100%, 640px\);\n\s*max-height: min\(480px, 70vh\);/);
  assert.match(PAGE, /const a = el\('a', 'image-link', img\.alt \|\| raw\);\n\s*a\.setAttribute\('href', raw\);\n\s*a\.title = raw;/);
});
