// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * Tests for a reply's image that a click opens larger, reached from the keyboard as the Claude Code panel's image, a
 * link, is: Tab stops on it with the focus ring, and Enter or Space opens it as a click does.
 */
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const path = require('path');

const ROOT = path.join(__dirname, '..', '..');
const PAGE = fs.readFileSync(path.join(ROOT, 'media', 'chat.js'), 'utf8');
const CSS = fs.readFileSync(path.join(ROOT, 'media', 'chat.css'), 'utf8');
const body = (name) => {
  const m = new RegExp(`function ${name}\\(([^)]*)\\) \\{([\\s\\S]*?)\\n  \\}\\n`).exec(PAGE);
  assert.ok(m, name);
  return m[2];
};

test('an image that opens larger takes the focus from Tab, and one that does not leaves the Tab order', () => {
  const keys = body('zoomKeys');
  assert.match(keys, /const on = !img\.hidden && opensLarger\(img\);/);
  assert.match(keys, /img\.classList\.toggle\('zoomable', on\);/);
  assert.match(keys, /if \(on\) \{ if \(img\.tabIndex !== 0\) img\.tabIndex = 0; \}\n\s*else if \(img\.hasAttribute\('tabindex'\)\) img\.removeAttribute\('tabindex'\);/);
});

test('it is judged each time the image is laid out at a new size: once loaded, once in the log, as the panel changes width', () => {
  assert.match(body('drawImage'), /if \(got\.state === 'ok'\) \{ img\.hidden = false; img\.src = got\.url; img\.title = img\.alt \|\| src; whenLaidOut\(img\); \}/);
  assert.match(PAGE, /const zoomSizes = typeof ResizeObserver === 'function' \? new ResizeObserver\(\(seen\) => \{ for \(const r of seen\) zoomKeys\(r\.target\); \}\) : null;/);
  assert.match(body('whenLaidOut'), /if \(zoomSizes\) zoomSizes\.observe\(img\);/);
  assert.match(body('placeImages'), /if \(kind === 'data'\) \{ whenLaidOut\(img\); continue; \}/, 'a data: image too');
});

test('Enter or Space on it opens it larger, as a click does', () => {
  assert.match(PAGE, /log\.addEventListener\('keydown', \(e\) => \{\n\s*if \(e\.target\.matches && e\.target\.matches\('\.md img\.zoomable'\) && \(e\.key === 'Enter' \|\| e\.key === ' '\)\) \{ e\.preventDefault\(\); e\.target\.click\(\); return; \}/);
  assert.match(PAGE, /const shown = target\.closest\('\.md img'\);\n\s*if \(shown && !shown\.hidden && opensLarger\(shown\)\) \{\n\s*e\.preventDefault\(\);\n\s*openImage\(shown\);/, 'the click opens it');
});

test('it draws the focus ring of the page\'s other controls', () => {
  assert.match(CSS, /\n\.md img\.zoomable:focus-visible \{\n\s*outline: var\(--at-focus-outline, 1px solid var\(--vscode-focusBorder\)\);\n\s*outline-offset: 1px;\n\}/);
});
