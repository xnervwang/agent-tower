// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * Tests for the page in a narrow side bar: nothing pushes it sideways (a reply's long word, a turn's figures, the
 * box's one-line placeholder), and the button that goes back to the end sits in the log's right margin, where it covers
 * no text.
 */
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const path = require('path');

const CSS = fs.readFileSync(path.join(__dirname, '..', '..', 'media', 'chat.css'), 'utf8');
const rule = (sel) => { const i = CSS.indexOf(`\n${sel} {`); assert.ok(i >= 0, sel); return CSS.slice(i, CSS.indexOf('}', i)); };

test('a long word, a turn\'s figures and the placeholder do not make the narrow page scroll sideways', () => {
  assert.match(rule('.md'), /overflow-wrap: break-word;/);
  assert.match(CSS, /@container \(max-width: 480px\) \{\n\s*\.tl > \.meta\.with-figures \.figures,\n\s*\.figures-row \.figures \{\n\s*white-space: normal;\n\s*overflow-wrap: anywhere;/,
    'under the last reply, and on their own row after a turn that ended with a call or a stop');
  assert.match(CSS, /\n#input \{\n\s*overflow-x: hidden;\n\}/);
});

test('the button back to the end is in the log\'s right margin, above the bottom bar', () => {
  const b = rule('#toBottom');
  assert.match(b, /position: fixed;/);
  assert.match(b, /right: calc\(var\(--sb, 0px\) \+ 2px\);/);
  assert.match(b, /bottom: calc\(var\(--float-h, 0px\) \+ 8px\);/);
  assert.match(b, /width: 30px;/, 'narrower than the log\'s 35px right margin');
  assert.match(rule('#log'), /padding: 12px 35px /);
});
