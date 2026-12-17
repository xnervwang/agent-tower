// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * Tests for the message box and its row of buttons on a Claude Code page, as the Claude Code panel's new look has them:
 * the focus keys after the placeholder once a message has been sent, the / button's and the model pill's tooltips, the
 * recent sessions' tooltips, the file pill's name kept to its extension, the queue row's buttons, the send button
 * alone with "Esc to stop" while a turn runs and the box holds words, the send button in Accept edits and Plan, and the
 * mode button's hover and focus ring.
 */

const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const path = require('path');
const C = require('../../media/composer');
const FILES = require('../../src/ui/page-files');

const ROOT = path.join(__dirname, '..', '..');
const read = (f) => fs.readFileSync(path.join(ROOT, ...f.split('/')), 'utf8');
const PAGE = read('media/chat.js');
const PANEL = read('src/ui/chat-panel.js');
const CSS = read('media/chat.css');
const FOOTER = read('media/claude-composer-footer.css');
const MODES = read('media/claude-send-modes.css');
const PLAN = read('media/claude-plan-states.css');
const STOP = read('media/claude-stop-hint.css');
const LINE = read('media/claude-permission-mode.css');

test('after a first message the idle box offers the keys that focus it while the page does not have the keyboard', () => {
  assert.equal(C.focusHint({ sent: true, pageFocused: false, platform: 'Linux x86_64' }), 'Ctrl+Esc to focus');
  assert.equal(C.focusHint({ sent: true, pageFocused: false, platform: 'MacIntel' }), '⌘ Esc to focus');
  assert.equal(C.focusHint({ sent: true, pageFocused: false, platform: 'Win32' }), 'Alt+Y to focus');
  assert.equal(C.focusHint({ sent: true, pageFocused: true, platform: 'Linux x86_64' }), '', 'not while the page has the keyboard');
  assert.equal(C.focusHint({ sent: false, pageFocused: false, platform: 'Linux x86_64' }), '', 'not before a message was sent');
  assert.equal(C.focusHint({ sent: true, selection: true, pageFocused: false, platform: 'Linux x86_64' }), 'Ctrl+Esc to mention selection',
    'a selection in the editor takes the place');
});

test('the page keeps whether a message was sent, notes it as one is sent, and asks for it with the hint', () => {
  assert.match(PAGE, /const SENT_KEY = 'agentTower\.sentOnce';/);
  assert.match(PAGE, /function submit\(how\) \{[\s\S]{0,600}?\n {4}noteSent\(\);/);
  assert.match(PAGE, /sent: sentOnce\(\) \}\)/);
});

test('the / button and the model pill say what the panel says', () => {
  assert.match(PANEL, /id="slashBtn" class="tool-btn slash" type="button" title="\$\{engine === 'claude' \? 'Show command menu \(\/\)' : 'Commands \(\/\)'\}"/);
  assert.equal(C.modelPillTip('Opus 5.5', true), 'Switch model or effort (Opus 5.5)');
  assert.equal(C.modelPillTip('Opus 5.5', false), 'Switch model or effort');
  assert.equal(C.modelPillTip('', true), 'Switch model or effort');
  assert.match(PAGE, /modelSel\.dataset\.tipBase = loading \? modelSel\.title : C\.modelPillTip\(name, pillOwnRow\(\)\);/);
  assert.match(PAGE, /modelSel\.addEventListener\('pointerenter', pillTipNow\);/);
});

test('a recent session has its tooltip on its title only', () => {
  const at = PAGE.indexOf('function paintRecent(items)');
  const body = PAGE.slice(at, PAGE.indexOf('\n  }\n', at));
  assert.doesNotMatch(body, /\bb\.title = /, 'not on the row');
  assert.doesNotMatch(body, /meta\.title = /, 'not on the time');
  assert.match(body, /if \(it\.title\) titleSpan\.title = String\(it\.title\);/);
});

test('a file name splits before its extension so that a narrow pill cuts the first part', () => {
  assert.deepEqual(C.nameParts('rules.py'), ['rules.', 'py']);
  assert.deepEqual(C.nameParts('archive.tar.gz'), ['archive.', 'tar.gz']);
  assert.deepEqual(C.nameParts('a.py'), ['a.py', ''], 'too short a first part keeps the name whole');
  assert.deepEqual(C.nameParts('Makefile'), ['Makefile', '']);
  assert.deepEqual(C.nameParts(''), ['', '']);
  assert.match(PAGE, /else if \(item\.kind === 'file' && AGENT !== 'Codex'\) \{\n\s*const \[start, end\] = C\.nameParts\(item\.label\);/);
  assert.match(CSS, /\.ctx-pill #addSelection > \.ctx-name-start \{\n {2}min-width: 0;\n {2}overflow: hidden;\n {2}text-overflow: ellipsis;/);
  assert.match(CSS, /\.ctx-pill #addSelection > \.ctx-name-end \{\n {2}flex: none;/);
});

test('a Claude Code page queue row has Remove from queue and Send now only', () => {
  assert.match(PAGE, /if \(it\.typed && AGENT !== 'Claude Code'\) acts\.append\(act\('edit', 'edit', 'Edit', 'Edit'\)\);/);
});

test('while a turn runs a typed Claude Code box has the send button alone and the line says Esc stops it', () => {
  assert.match(PAGE, /stopBtn\.hidden = !busy \|\| \(typed && AGENT === 'Claude Code'\);/);
  assert.match(PAGE, /words\.append\(el\('kbd', null, 'Esc'\), ' to stop'\);/);
  assert.match(PAGE, /document\.hasFocus\(\) && document\.activeElement === input;/);
  const styles = FILES.STYLES ? FILES.STYLES.map((e) => e[1]) : null;
  if (styles) assert.ok(styles.includes('claude-stop-hint.css') && styles.includes('claude-send-modes.css'), 'the sheets load');
  assert.match(STOP, /#status\.working \.stop-hint \{[\s\S]*?text-align: end;/);
});

test('the send button follows Accept edits and Plan', () => {
  assert.match(MODES, /\[data-cl-mode="acceptEdits"\] \{\n {2}--cl-send-mode: var\(--vscode-foreground\);\n {2}--cl-send-tint: color-mix\(in srgb, var\(--vscode-foreground\) 10%, transparent\);\n {2}--cl-send-arrow: 40%;/);
  assert.match(MODES, /\[data-cl-mode="plan"\] \{\n {2}--cl-send-mode: var\(--cc-theme-accent\);\n {2}--cl-send-tint: color-mix\(in srgb, var\(--cc-theme-accent\) 18%, transparent\);\n {2}--cl-send-arrow: 70%;/);
  assert.match(MODES, /#send\.send-btn\.empty \{\n {2}background: var\(--cl-send-tint\);\n {2}color: color-mix\(in srgb, var\(--cl-send-mode\) var\(--cl-send-arrow\), var\(--at-raised\)\);/);
  assert.match(PLAN, /\[data-cl-mode="plan"\] #stop\.send-btn:hover \{\n {2}background: var\(--vscode-textLink-foreground\);\n {2}border-color: transparent;/);
  assert.match(PLAN, /\[data-cl-mode="plan"\] #status\.working \{\n {2}--st-dots: var\(--cc-theme-accent\);/);
});

test('the mode button hovers as the others and is ringed whole; a recent row is ringed, not filled', () => {
  assert.match(FOOTER, /#tools \.mode-pick:hover \{\n {2}background: var\(--at-fill-hover\);/);
  assert.match(FOOTER, /#tools \.mode-pick:has\(select:focus-visible\) \{\n {2}outline: var\(--at-focus-outline/);
  assert.match(CSS, /#recent \.recent-row:focus-visible \{\n {2}outline: var\(--at-focus-outline, 1px solid var\(--vscode-focusBorder\)\);\n {2}outline-offset: -1px;\n\}/);
  assert.doesNotMatch(CSS, /#recent \.recent-row:hover, #recent \.recent-row:focus-visible/);
});

test('the mode line has Learn more ringed on its edge and a dashed outline on the hovered close in high contrast', () => {
  assert.match(LINE, /\.cl-mode-line-more:focus-visible \{\n {2}outline-offset: 0;\n\}/);
  assert.match(LINE, /body\.vscode-high-contrast \.cl-mode-line-close:hover:not\(:focus-visible\) \{\n {2}outline: 1px dashed var\(--at-accent\);/);
});
