// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * Tests for the cards of what went with a message, as Codex's own page draws a sent message's attachments: a picture
 * the agent names by its file shows small and opens large, a file or a selection names its type and lines and opens in
 * the editor (media/chat.js attachmentCard and attachmentEl), and the view model keeps the path that needs.
 */
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const path = require('path');
const vm = require('../../src/ui/view-model.js');
const P = require('../../media/chat.js');

const ROOT = path.join(__dirname, '..', '..');
const PAGE = fs.readFileSync(path.join(ROOT, 'media', 'chat.js'), 'utf8');
const CSS = fs.readFileSync(path.join(ROOT, 'media', 'chat.css'), 'utf8');

test('a card names the file, its type and a selection\'s lines; a picture by its file shows small', () => {
  assert.deepEqual(P.attachmentCard({ kind: 'file', name: 'README.md', path: '/w/app/README.md' }),
    { kind: 'file', name: 'README.md', label: 'MD', icon: 'file', path: '/w/app/README.md', thumb: '', line: 0 });
  assert.deepEqual(P.attachmentCard({ kind: 'selection', name: 'README.md:3-6', path: '/w/app/README.md' }),
    { kind: 'selection', name: 'README.md', label: 'MD · 3-6', icon: 'list-selection', path: '/w/app/README.md', thumb: '', line: 3 });
  assert.deepEqual(P.attachmentCard({ kind: 'image', name: 'shot.png', path: '/w/app/shot.png' }),
    { kind: 'image', name: 'shot.png', label: 'PNG', icon: 'file-media', path: '', thumb: '/w/app/shot.png', line: 0 });
  assert.deepEqual(P.attachmentCard({ kind: 'image', name: 'image' }),
    { kind: 'image', name: 'Image', label: '', icon: 'file-media', path: '', thumb: '', line: 0 }, 'a pasted picture has no file to show');
  assert.equal(P.attachmentCard({ kind: 'image', name: 'x.png', path: 'x.png' }).thumb, '', 'a relative path is not read');
  assert.equal(P.attachmentCard({ kind: 'file', name: 'Makefile', path: '/w/Makefile' }).label, '', 'no extension, no type');
});

test('the view model keeps the path that a card opens', () => {
  const s = vm.reduceAll([{ type: 'turnStart', turnId: 't1', at: 1 },
    { type: 'userMessage', text: 'look', at: 1, attachments: [{ kind: 'selection', name: 'a.js:2', path: '/w/a.js' }, { kind: 'image', name: 'shot.png', path: '/w/shot.png' }, { kind: 'file', name: 'x', path: 'bad\npath' }] }]);
  assert.deepEqual(s.items.find((it) => it.kind === 'user').attachments,
    [{ kind: 'selection', name: 'a.js:2', path: '/w/a.js' }, { kind: 'image', name: 'shot.png', path: '/w/shot.png' }, { kind: 'file', name: 'x' }]);
});

test('the page draws a card each, asks for a picture once, and a click opens the file or shows the picture large', () => {
  assert.match(PAGE, /entry\.att\.replaceChildren\(\.\.\.\(item\.attachments \|\| \[\]\)\.map\(attachmentEl\)\);/);
  assert.match(PAGE, /if \(c\.thumb && caps\.replyImages\) \{[\s\S]{0,200}askImage\(c\.thumb\);\n\s*drawAttImage\(img\);/, 'only while reply images are on');
  assert.match(PAGE, /for \(const img of \[\.\.\.log\.querySelectorAll\('img\.att-img'\)\]\) if \(img\.dataset\.src === src\) drawAttImage\(img\);/, 'redrawn once the extension answers');
  assert.match(PAGE, /const att = target\.closest\('\.att-card'\);\n\s*if \(att\) \{\n\s*const pic = att\.querySelector\('img\.att-img'\);\n\s*if \(pic && pic\.getAttribute\('src'\)\) \{ e\.preventDefault\(\); openImage\(pic\); return; \}\n\s*if \(att\.dataset\.path\) \{ api\.postMessage\(\{ type: 'openFile', path: att\.dataset\.path, line: Number\(att\.dataset\.line\) \|\| 0, col: 0 \}\); return; \}/);
  const card = CSS.slice(CSS.indexOf('\n.att-card {'), CSS.indexOf('}', CSS.indexOf('\n.att-card {')));
  assert.match(card, /border-radius: 6px;/);
  assert.match(card, /padding: 4px 8px;/);
  assert.match(CSS, /\.att-img \{[^}]*width: 32px;[^}]*height: 32px;[^}]*object-fit: cover;/);
});
