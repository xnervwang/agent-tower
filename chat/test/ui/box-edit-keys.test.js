// BSD 3-Clause License
// Copyright (c) 2026-2027, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * The message box's editing keys on every agent's page (media/composer.js, media/chat.js), as Claude Code's panel and
 * Codex's composer have them:
 *   Select All     selects the text in the box, on a Mac too, where the browser leaves Cmd+A to the window
 *   Undo, Redo     run in the page (C.historyKey), and the keys are kept from VS Code, which in a chat tab gives them
 *                  to the tab's own history: Cmd+Z and Cmd+Shift+Z on a Mac, Ctrl+Z, Ctrl+Shift+Z and Ctrl+Y
 *                  elsewhere, and Cmd+Y on a Codex page on a Mac as Codex's composer has it; a pick from the box's
 *                  menus goes in through the browser's editing (putBox), so that Undo takes it back and then what was
 *                  typed before it; Ctrl+Z or Cmd+Z right after a paste that went in as a Pasted text card takes the
 *                  card off (undoPaste); the browser deletes the selection such a paste replaces, so that Undo can
 *                  bring it back
 * The window step box-edit-keys presses them on Claude Code, Codex and OpenCode pages.
 */
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const path = require('path');

const C = require('../../media/composer.js');
const chatText = require('./page-text');
const PAGE = chatText.script();
const key = (o) => ({ key: 'z', keyCode: 90, ctrlKey: false, metaKey: false, altKey: false, shiftKey: false, isComposing: false, ...o });

/* The text of the function `name` declared in the page, from its line to the next one at its depth. */
function fn(name) {
  const at = PAGE.indexOf(`\n  function ${name}(`);
  assert.ok(at > 0, `the page's ${name}()`);
  const end = PAGE.indexOf('\n  }\n', at);
  return PAGE.slice(at, end + 4);
}
/* The box's own keydown handler, up to its first branch past the editing keys. */
function boxKeys() {
  const at = PAGE.indexOf("  input.addEventListener('keydown', (e) => {\n    const composing = e.isComposing || e.keyCode === 229;");
  assert.ok(at > 0, 'the box\'s own keys');
  return PAGE.slice(at, PAGE.indexOf('/* Only Esc counts toward the two', at));
}

test('the Undo that takes a Pasted text card off is the Z key with Ctrl or Cmd alone, on every system', () => {
  assert.equal(C.undoPasteKey(key({ ctrlKey: true })), true);
  assert.equal(C.undoPasteKey(key({ metaKey: true })), true);
  assert.equal(C.undoPasteKey(key({ ctrlKey: true, key: 'Z' })), true, 'with Caps Lock on');
  assert.equal(C.undoPasteKey(key({ ctrlKey: true, metaKey: true })), false);
  assert.equal(C.undoPasteKey(key({ metaKey: true, shiftKey: true })), false, 'Cmd+Shift+Z redoes');
  assert.equal(C.undoPasteKey(key({ ctrlKey: true, altKey: true })), false);
  assert.equal(C.undoPasteKey(key({ ctrlKey: true, isComposing: true })), false, 'not while an input method composes');
  assert.equal(C.undoPasteKey(key({ ctrlKey: true, keyCode: 89, key: 'y' })), false);
  assert.equal(C.undoPasteKey(key({})), false, 'a plain z is typed');
  assert.equal(C.undoPasteKey(null), false);
});

test('Undo and Redo are Cmd+Z and Cmd+Shift+Z on a Mac, with Cmd+Y too on a Codex page, and the Ctrl keys elsewhere', () => {
  const y = (o) => key({ key: 'y', keyCode: 89, ...o });
  assert.equal(C.historyKey(key({ metaKey: true }), true), 'undo');
  assert.equal(C.historyKey(key({ metaKey: true, shiftKey: true, key: 'Z' }), true), 'redo');
  assert.equal(C.historyKey(key({ ctrlKey: true }), false), 'undo');
  assert.equal(C.historyKey(key({ ctrlKey: true, shiftKey: true, key: 'Z' }), false), 'redo');
  assert.equal(C.historyKey(y({ ctrlKey: true }), false), 'redo', 'Ctrl+Y off a Mac');
  assert.equal(C.historyKey(y({ ctrlKey: true }), false, true), 'redo');
  assert.equal(C.historyKey(y({ metaKey: true }), true), '', 'Cmd+Y is no Redo on a Claude Code or OpenCode page on a Mac');
  assert.equal(C.historyKey(y({ metaKey: true }), true, true), 'redo', 'but is on a Codex page');
  assert.equal(C.historyKey(key({ ctrlKey: true }), true), '', 'Ctrl+Z on a Mac is VS Code\'s');
  assert.equal(C.historyKey(y({ ctrlKey: true }), true, true), '', 'Ctrl+Y on a Mac is VS Code\'s');
  assert.equal(C.historyKey(key({ metaKey: true }), false), '');
  assert.equal(C.historyKey(key({ ctrlKey: true, metaKey: true }), false), '');
  assert.equal(C.historyKey(key({ ctrlKey: true, altKey: true }), false), '');
  assert.equal(C.historyKey(y({ ctrlKey: true, shiftKey: true }), false), '');
  assert.equal(C.historyKey(key({ ctrlKey: true, isComposing: true }), false), '', 'not while an input method composes');
  assert.equal(C.historyKey(key({ ctrlKey: true, keyCode: 229 }), false), '');
  assert.equal(C.historyKey(key({ ctrlKey: true, key: 'Z' }), false), 'undo', 'with Caps Lock on');
  assert.equal(C.historyKey(key({ ctrlKey: true, keyCode: 0, key: 'z' }), false), 'undo', 'by its key where the code is missing');
  assert.equal(C.historyKey(key({ ctrlKey: true, keyCode: 65, key: 'a' }), false), '');
  assert.equal(C.historyKey(key({}), false), '', 'a plain z is typed');
  assert.equal(C.historyKey(null, false), '');
});

test('a Pasted text card can still be undone until the box\'s text changes or something else is attached', () => {
  const marks = new Map([[3, 'one'], [5, 'one']]);
  assert.deepEqual([...C.pasteMarks(marks, { text: 'one', last: 5, held: [3, 5] })], [[3, 'one'], [5, 'one']]);
  assert.deepEqual([...C.pasteMarks(marks, { text: 'one', last: 5, held: [5] })], [[5, 'one']], 'one taken off with its × is gone');
  assert.deepEqual([...C.pasteMarks(marks, { text: 'one more', last: 5, held: [3, 5] })], [], 'words typed since');
  assert.deepEqual([...C.pasteMarks(marks, { text: 'one', last: 6, held: [3, 5] })], [], 'an image or a file attached since');
  assert.deepEqual([...C.pasteMarks(new Map([[3, 'one'], [5, 'two']]), { text: 'two', last: 5, held: [3, 5] })], [[5, 'two']]);
  assert.deepEqual([...C.pasteMarks(null, { text: '', last: 1, held: [1] })], []);
  assert.notEqual(C.pasteMarks(marks, { text: 'one', last: 5, held: [3, 5] }), marks, 'a new map');
});

test('the edit from the box\'s old words to the new ones leaves out the start and the end they share', () => {
  assert.deepEqual(C.boxEdit('@REA', '@README.md '), { start: 4, end: 4, insert: 'DME.md ' });
  assert.deepEqual(C.boxEdit('see /co now', 'see /compact now'), { start: 7, end: 7, insert: 'mpact' });
  assert.deepEqual(C.boxEdit('do /fork it', 'do it'), { start: 3, end: 9, insert: '' });
  assert.deepEqual(C.boxEdit('', 'abc'), { start: 0, end: 0, insert: 'abc' });
  assert.deepEqual(C.boxEdit('abc', ''), { start: 0, end: 3, insert: '' });
  assert.deepEqual(C.boxEdit('aaa', 'aaaa'), { start: 3, end: 3, insert: 'a' });
  assert.equal(C.boxEdit('same', 'same'), null);
  assert.deepEqual(C.boxEdit(null, 'x'), { start: 0, end: 0, insert: 'x' });
  /* No surrogate pair is split: the whole emoji is replaced. */
  assert.deepEqual(C.boxEdit('a\u{1F600}b', 'a\u{1F603}b'), { start: 1, end: 3, insert: '\u{1F603}' });
  assert.deepEqual(C.boxEdit('\u{1F600}', '\u{1F600}\u{1F600}'), { start: 2, end: 2, insert: '\u{1F600}' });
  for (const [a, b] of [['@REA', '@README.md '], ['x /st y', 'x /status y'], ['a\u{1F600}b', 'a\u{1F603}b'], ['abc', '']]) {
    const e = C.boxEdit(a, b);
    assert.equal(a.slice(0, e.start) + e.insert + a.slice(e.end), b, `${a} -> ${b}`);
  }
});

test('Select All selects the box\'s words in the page and keeps the key from VS Code, on a Mac as elsewhere', () => {
  const keys = boxKeys();
  assert.match(keys, /if \(C\.selectAllKey\(e, MAC_KEYS\)\) \{ e\.preventDefault\(\); e\.stopPropagation\(\); input\.select\(\); return; \}/);
});

test('Ctrl+Z or Cmd+Z takes the last Pasted text card off before VS Code undoes in the box', () => {
  const keys = boxKeys();
  assert.match(keys, /if \(C\.undoPasteKey\(e\) && undoPaste\(\)\) \{ e\.preventDefault\(\); e\.stopPropagation\(\); return; \}/);
  const undo = fn('undoPaste');
  assert.match(undo, /prunePasteHeld\(\);/);
  assert.match(undo, /Math\.max\(\.\.\.pasteHeld\.keys\(\)\)/, 'the newest card');
  assert.match(undo, /documents\.splice\(i, 1\);\n {4}renderAttachments\(\);/);
  assert.match(undo, /sayToReader\(`Removed \$\{documents\[i\]\.name\}`\)/, 'as its × says it');
  const paste = fn('pasteText');
  assert.match(paste, /const keep = \(\) => \{ if \(documents\.some\(\(d\) => d\.id === id\)\) pasteHeld\.set\(id, input\.value\); \};\n {4}if \(to <= from\) keep\(\);/,
    'the card is kept with the words after the paste');
  assert.doesNotMatch(paste, /setRangeText/, 'the browser deletes the selection the paste replaces (no setRangeText)');
  assert.match(paste, /queueMicrotask\(\(\) => \{\n {8}if \(input\.value === was && !putBox\(was\.slice\(0, from\) \+ was\.slice\(to\), from, \{ quiet: false \}\)\) input\.dispatchEvent\(new Event\('input'\)\);\n {8}keep\(\);/,
    'after the paste: VS Code pastes through an editing command, and the browser runs no other command inside one');
  assert.ok(paste.indexOf('if (to <= from) keep();') < paste.indexOf('renderAttachments();'), 'kept before renderAttachments(), which prunes the cards no longer held');
  assert.match(fn('prunePasteHeld'), /C\.pasteMarks\(pasteHeld, \{ text: input\.value, last, held: /);
  assert.match(fn('renderAttachments'), /^\n {2}function renderAttachments\(\) \{\n {4}prunePasteHeld\(\);/);
});

test('Undo and Redo run in the page in the message box alone (EditKeys.history) and are kept from VS Code, after a Pasted text card is taken off', () => {
  const keys = boxKeys();
  assert.match(keys, /const history = C\.historyKey\(e, MAC_KEYS, LOOK === 'codex'\);\n {4}if \(history\) \{ e\.preventDefault\(\); e\.stopPropagation\(\); if \(EDIT\) EDIT\.history\(input, history, document\); else document\.execCommand\(history\); return; \}/);
  assert.ok(keys.indexOf('C.undoPasteKey(e) && undoPaste()') < keys.indexOf('C.historyKey('), 'the card check comes before the history keys');
});

test('putBox puts a pick from the menus into the box with document.execCommand', () => {
  const put = fn('putBox');
  assert.match(put, /const edit = C\.boxEdit\(input\.value, next\);/);
  assert.match(put, /input\.setSelectionRange\(edit\.start, edit\.end\);/);
  assert.match(put, /document\.execCommand\(edit\.insert \? 'insertText' : 'delete', false, edit\.insert\)/);
  assert.match(put, /if \(input\.value !== next\) \{ input\.value = next; edited = false; \}/, 'set where the browser did not');
  assert.match(put, /putFrom\.add\(input\.value\);/);
  const accept = fn('accept');
  assert.doesNotMatch(accept, /input\.value =/, 'accept() never sets the box\'s value');
  assert.ok((accept.match(/putBox\(/g) || []).length >= 7, 'every pick goes through putBox');
});

test('the box\'s input handler does not update the menu while a pick goes in, and puts the caret after the words Undo brings back', () => {
  const at = PAGE.indexOf("  input.addEventListener('input', (e) => {");
  assert.ok(at > 0);
  const handler = PAGE.slice(at, PAGE.indexOf('\n  });', at));
  assert.match(handler, /if \(e && e\.inputType === 'historyUndo' && putFrom\.has\(input\.value\)\) input\.setSelectionRange\(input\.selectionEnd, input\.selectionEnd\);/);
  assert.match(handler, /prunePasteHeld\(\);/);
  assert.match(handler, /if \(!boxPutting\) updateMenu\(\);/);
  const taken = /function sendTaken\(id\) \{([\s\S]*?)\n  \}\n/.exec(PAGE)[1];
  assert.ok(taken.includes('    if (left !== null) input.value = left;') && taken.includes('    if (CM) CM.sent();\n    putFrom.clear();\n    pasteHeld.clear();'),
    'sending forgets both, once the panel took the message');
});
