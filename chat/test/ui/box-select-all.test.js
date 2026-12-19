// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * Select All in the message box, on every agent's page (media/composer.js selectAllKey, media/chat.js): the platform's
 * chord, Cmd+A on a Mac and Ctrl+A elsewhere, selects the box's words in the page and is kept from VS Code, whose
 * webview sends keys on to the window and gets Select All back as a select all of its own a few milliseconds later,
 * which took in an @ typed at once into the box just emptied; on a Mac the browser leaves Cmd+A to the window, so the
 * page selects the words itself. The window steps box-select-all and box-edit-keys read the same on a Claude Code, a
 * Codex and an OpenCode page.
 */
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const path = require('path');

const C = require('../../media/composer.js');
const PAGE = fs.readFileSync(path.join(__dirname, '..', '..', 'media', 'chat.js'), 'utf8');
const key = (o) => ({ key: 'a', keyCode: 65, ctrlKey: false, metaKey: false, altKey: false, shiftKey: false, isComposing: false, ...o });

test('Select All is Ctrl+A off a Mac and Cmd+A on one, with no other key held', () => {
  assert.equal(C.selectAllKey(key({ ctrlKey: true }), false), true);
  assert.equal(C.selectAllKey(key({ ctrlKey: true, key: 'A' }), false), true, 'with Caps Lock on');
  assert.equal(C.selectAllKey(key({ metaKey: true }), true), true);
  assert.equal(C.selectAllKey(key({ ctrlKey: true }), true), false, 'Ctrl+A on a Mac moves to the start of the line and is VS Code\'s to have');
  assert.equal(C.selectAllKey(key({ metaKey: true }), false), false);
  assert.equal(C.selectAllKey(key({ ctrlKey: true, metaKey: true }), false), false);
  assert.equal(C.selectAllKey(key({ ctrlKey: true, shiftKey: true }), false), false);
  assert.equal(C.selectAllKey(key({ ctrlKey: true, altKey: true }), false), false);
  assert.equal(C.selectAllKey(key({ ctrlKey: true, isComposing: true }), false), false, 'not while an input method composes');
  assert.equal(C.selectAllKey(key({ ctrlKey: true, key: 'b' }), false), false);
  assert.equal(C.selectAllKey(key({}), false), false, 'a plain a is typed');
  assert.equal(C.selectAllKey(null, false), false);
});

test('the box\'s keydown handler selects the words with input.select() and stops the key from going on to VS Code', () => {
  const at = PAGE.indexOf("  input.addEventListener('keydown', (e) => {\n    const composing = e.isComposing || e.keyCode === 229;");
  assert.ok(at > 0, 'the box\'s own keys');
  const head = PAGE.slice(at, at + 900);
  assert.match(head, /if \(C\.selectAllKey\(e, MAC_KEYS\)\) \{ e\.preventDefault\(\); e\.stopPropagation\(\); input\.select\(\); return; \}/);
  assert.doesNotMatch(head.slice(0, head.indexOf('C.selectAllKey')), /preventDefault|stopPropagation/, 'no key handled before it');
  assert.match(PAGE, /const MAC_KEYS = \/Mac\/\.test\(navigator\.platform \|\| ''\);\n {2}input\.addEventListener\('keydown', \(e\) => \{/);
});
