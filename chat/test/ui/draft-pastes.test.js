// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * A draft keeps its Pasted text cards, as Claude Code's panel keeps a draft's long pastes (media/chat.js saveDraft
 * `pastes`): saved when a paste becomes a card and when a card is removed with its ×, and restored as cards when the
 * page loads again with that draft. Its images and files are not kept, as on that panel.
 */
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const path = require('path');

const PAGE = fs.readFileSync(path.join(__dirname, '..', '..', 'media', 'chat.js'), 'utf8');

test('the draft saves the text of its Pasted text cards, and no image or file', () => {
  assert.match(PAGE, /draftOf: document\.body\.dataset\.conversation \|\| '',\n\s*pastes: documents\.filter\(\(d\) => d\.pasted && typeof d\.text === 'string'\)\.map\(\(d\) => d\.text\)\.slice\(0, 20\) \}\);/);
  const save = PAGE.slice(PAGE.indexOf('function saveDraft() {'), PAGE.indexOf('function saveDraftSoon() {'));
  assert.doesNotMatch(save, /images|selections/, 'images and selected lines are not saved');
});

test('the draft is saved when a paste becomes a card and when a card is removed', () => {
  assert.match(PAGE, /sayToReader\(`Attached \$\{C\.PASTE_NAME\}`\);\n\s*saveDraftSoon\(\);\n\s*return true;/);
  assert.match(PAGE, /attachEl\.addEventListener\('click', \(e\) => \{ if \(e\.target && e\.target\.closest && e\.target\.closest\('button\[data-remove\^="doc:"\]'\)\) saveDraftSoon\(\); \}\);/);
});

test('a page reloaded with its draft restores its Pasted text cards, up to 20 of them', () => {
  assert.match(PAGE, /input\.value = saved\.draft;\n\s*if \(typeof saved\.heldLine === 'string'\) heldLine = saved\.heldLine;\n\s*restorePastes\(saved\.pastes\);/);
  const restore = PAGE.slice(PAGE.indexOf('function restorePastes(list) {'), PAGE.indexOf('/* The base64 of `bytes`'));
  assert.match(restore, /filter\(\(t\) => typeof t === 'string' && t\)\.slice\(0, 20\)/);
  assert.match(restore, /documents\.push\(\{ id: \+\+attSeq, kind: 'text', name: C\.PASTE_NAME, mediaType: 'text\/plain', data: base64Of\(utf8\), size: utf8\.length, pasted: true, text \}\);/,
    'each one as the paste made it, so it is sent with the message in the same way');
});
