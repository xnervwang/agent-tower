// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * Tests for the keys after the idle placeholder of a Claude Code or OpenCode page: while the editor has lines selected
 * and the page does not have the keyboard, "Ctrl+Esc to mention selection" (Alt+Y on Windows, ⌘ Esc on a Mac) follows
 * "Ask Claude", as in the Claude Code panel's new look, naming the keys that do it here.
 */

const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const path = require('path');
const C = require('../../media/composer');

const ROOT = path.join(__dirname, '..', '..');
const PAGE = fs.readFileSync(path.join(ROOT, 'media', 'chat.js'), 'utf8');
const CSS = fs.readFileSync(path.join(ROOT, 'media', 'chat.css'), 'utf8');
const PKG = JSON.parse(fs.readFileSync(path.join(ROOT, '..', 'package.json'), 'utf8'));

test('the keys are named as Claude Code\'s panel names them on each system', () => {
  assert.equal(C.mentionKeys('Win32'), 'Alt+Y');
  assert.equal(C.mentionKeys('MacIntel'), '⌘ Esc');
  assert.equal(C.mentionKeys('Linux x86_64'), 'Ctrl+Esc');
  assert.equal(C.mentionKeys(''), 'Ctrl+Esc');
});

test('the words show while the editor has lines selected and the page does not have the keyboard', () => {
  assert.equal(C.focusHint({ selection: true, pageFocused: false, platform: 'Linux x86_64' }), 'Ctrl+Esc to mention selection');
  assert.equal(C.focusHint({ selection: true, pageFocused: false, platform: 'MacIntel' }), '⌘ Esc to mention selection');
  assert.equal(C.focusHint({ selection: true, pageFocused: true, platform: 'Linux x86_64' }), '', 'not while the page has the keyboard');
  assert.equal(C.focusHint({ selection: false, pageFocused: false, platform: 'Linux x86_64' }), '', 'not without a selection');
  assert.equal(C.focusHint(), '');
});

test('those are the keys that take the editor\'s selection into the message box', () => {
  const fromEditor = PKG.contributes.keybindings.find((k) => k.command === 'agentTower.chat.focusInput' && k.args === 'editor');
  assert.ok(fromEditor, 'a keybinding from the editor');
  assert.deepEqual([fromEditor.linux, fromEditor.mac, fromEditor.win], ['ctrl+escape', 'cmd+escape', 'alt+y']);
});

test('the page draws them after the idle placeholder, smaller, and repaints on focus and on the selection', () => {
  assert.match(PAGE, /const idle = `Ask \$\{AGENT === 'Claude Code' \? 'Claude' : AGENT\}`;/, 'after Ask Claude or Ask OpenCode only');
  assert.match(PAGE, /const keys = input\.placeholder === idle\n\s*\? C\.focusHint\(\{ selection: !!editorCtx\.selection, pageFocused: document\.hasFocus\(\), platform: navigator\.platform, sent: sentOnce\(\) \}\) : '';/);
  assert.match(PAGE, /if \(keys\) inputHint\.replaceChildren\(el\('span', 'input-hint-words', input\.placeholder\), el\('small', 'input-hint-keys', keys\)\);/);
  assert.match(PAGE, /window\.addEventListener\('focus', hintNow\);\n\s*window\.addEventListener\('blur', hintNow\);/);
  assert.match(PAGE, /renderAttachments\(\);\n\s*suggestionMoves\(\);\n\s*paintInputHint\(\);\n\s*\}/, 'a new selection from the editor repaints it');
  const rule = CSS.slice(CSS.indexOf('body:not([data-agent="Codex"]) #input:placeholder-shown + .input-hint.has-keys {'));
  assert.match(rule.slice(0, rule.indexOf('}')), /display: flex;\n\s*flex-wrap: wrap-reverse;\n\s*align-content: flex-end;\n\s*column-gap: 12px;\n\s*height: 1\.5em;\n\s*line-height: 1\.5em;/,
    'side by side 12px apart, one line high, the keys on the line shown where both do not fit');
  const keys = CSS.slice(CSS.indexOf('.input-hint.has-keys > .input-hint-keys {'));
  assert.match(keys.slice(0, keys.indexOf('}')), /text-overflow: ellipsis;\n\s*font-size: 0\.85em;/, '85% of the box\'s type, as the panel\'s meta size');
});
