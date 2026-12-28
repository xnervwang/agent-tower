// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * Tests for two keys of the message box, as in Claude Code's panel: Up and Down in an empty box bring back the
 * messages sent before, and Shift+Tab moves the permission mode on to the next one.
 */

const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const path = require('path');
const C = require('../../media/composer.js');
const chatText = require('./page-text');

const PAGE = chatText.script();
const H = ['first', 'second\nwith two lines', 'third'];

test('Up in an empty box brings back the last message, then the ones before; Down goes back to the newest and the empty box', () => {
  const up = (at, text, caret) => C.historyStep({ history: H, at, text, caret, dir: -1 });
  const down = (at, text, caret) => C.historyStep({ history: H, at, text, caret, dir: 1 });
  assert.deepEqual(up(3, '', 0), { at: 2, text: 'third' });
  assert.deepEqual(up(2, 'third', 0), { at: 1, text: 'second\nwith two lines' });
  assert.equal(up(1, 'second\nwith two lines', 15), null, 'Up below the first line moves the caret instead');
  assert.deepEqual(up(1, 'second\nwith two lines', 3), { at: 0, text: 'first' });
  assert.equal(up(0, 'first', 0), null, 'nothing before the first');
  assert.deepEqual(down(0, 'first', 5), { at: 1, text: 'second\nwith two lines' });
  assert.equal(down(1, 'second\nwith two lines', 2), null, 'Down above the last line moves the caret');
  assert.deepEqual(down(2, 'third', 5), { at: 3, text: '' }, 'past the newest, the box is empty again');
  assert.equal(down(3, '', 0), null, 'Down in an empty box does nothing');
});

test('Up and Down leave a box with words of its own alone', () => {
  assert.equal(C.historyStep({ history: H, at: 3, text: 'typing', caret: 6, dir: -1 }), null);
  assert.equal(C.historyStep({ history: H, at: 2, text: 'third, edited', caret: 0, dir: -1 }), null, 'a recalled message once edited');
  assert.equal(C.historyStep({ history: [], at: 0, text: '', caret: 0, dir: -1 }), null, 'nothing sent yet');
  assert.deepEqual(C.historyStep({ history: ['a', ' ', 'b'], at: 2, text: '', caret: 0, dir: -1 }), { at: 1, text: 'b' }, 'blank messages are skipped');
});

test('the page wires Up and Down to the messages you sent, and resets on typing and on sending', () => {
  assert.match(PAGE, /return userEntries\.filter\(\(u\) => u\.item && !u\.item\.sender && !u\.item\.supervisor && !u\.item\.wakeup && !u\.item\.synthetic\)/, 'only your own messages');
  assert.match(PAGE, /const step = C\.historyStep\(\{ history, at: recall\.at < 0 \? history\.length : recall\.at, text: input\.value, caret: input\.selectionStart, dir, draft: recall\.draft \}\);/);
  assert.match(PAGE, /if \(recallStep\(e\.key === 'ArrowUp' \? -1 : 1\)\) \{\n\s*e\.preventDefault\(\);/, 'Up goes back, Down forward');
  assert.match(PAGE, /&& input\.selectionStart === input\.selectionEnd\) \{/, 'not with text selected');
  assert.match(PAGE, /if \(recall\.at >= 0 && input\.value !== \(sentTexts\(\)\[recall\.at\] \|\| ''\)\) recall\.at = -1;/);
  assert.match(PAGE, /api\.postMessage\(msg\);\n\s*recall\.at = -1;/);
});

test('Shift+Tab moves the permission mode on to the next one, round to the first', () => {
  assert.equal(C.nextMode(['default', 'acceptEdits', 'plan'], 'default'), 'acceptEdits');
  assert.equal(C.nextMode(['default', 'acceptEdits', 'plan'], 'plan'), 'default');
  assert.equal(C.nextMode(['default', 'acceptEdits'], 'gone'), 'default');
  assert.equal(C.nextMode(['default'], 'default'), null, 'one mode, Shift+Tab moves the focus as usual');
  assert.match(PAGE, /const agreed = opt\.bypassAgreed === true \|\| \(!!sel && sel\.value === 'bypassPermissions'\);\n\s*const ring = sel \? \[\.\.\.sel\.options\]\.filter\(\(o\) => !o\.disabled && \(agreed \|\| o\.value !== 'bypassPermissions'\)\)\.map\(\(o\) => o\.value\) : \[\];\n\s*const next = sel && !sel\.hidden && !sel\.disabled \? C\.nextMode\(ring, sel\.value\) : null;/,
    'the modes the menu offers, Bypass permissions among them only once the conversation has been in it');
  assert.match(PAGE, /const step = \(value\) => \{\n\s*sel\.value = value;\n[^\n]*\n\s*try \{ sel\.dispatchEvent\(new Event\('change'\)\); \} finally/, 'as if picked in the pill');
  assert.match(PAGE, /if \(!next\) return '';\n\s*step\(next\);\n\s*return 'set';/, 'the next mode, set that way');
});

test('a mode the requirements or config.toml keep from being picked (its disabledBy) is a disabled option, which Shift+Tab passes over', () => {
  assert.match(PAGE, /const opt = option\(v\.value, v\.name \|\| v\.value\);\n\s*if \(v\.description\) opt\.title = v\.description;\n\s*\/\*[^*]*\*\/\n\s*if \(id === 'mode' && typeof v\.disabledBy === 'string' && v\.disabledBy\) opt\.disabled = true;/);
  const sel = { options: [{ value: 'read-only' }, { value: 'auto', disabled: true }, { value: 'full-access' }], value: 'read-only' };
  assert.equal(C.nextMode(sel.options.filter((o) => !o.disabled).map((o) => o.value), sel.value), 'full-access');
});

test("Backspace with the caret at the start of a Codex conversation's box turns plan mode off, as Codex's composer does", () => {
  assert.match(PAGE, /if \(LOOK === 'codex' && e\.key === 'Backspace' && !composing && !e\.shiftKey && !e\.ctrlKey && !e\.metaKey && !e\.altKey\n\s*&& input\.selectionStart === 0 && input\.selectionEnd === 0 && !planBtn\.hidden && T\.planOn\(lastOptions\)\) \{\n\s*e\.preventDefault\(\);\n\s*planBtn\.click\(\);\n\s*return;\n\s*\}/);
  const at = PAGE.indexOf("if (LOOK === 'codex' && e.key === 'Backspace'");
  assert.ok(at > PAGE.indexOf("input.addEventListener('keydown', (e) => {"), 'in the box\'s own keys');
});

test("Focus the Message Box puts the focus in the box once the page has it, when VS Code gives the page the focus after the message", () => {
  assert.match(PAGE, /\} else if \(m\.type === 'focus'\) \{\n\s*focusBox\(\);/);
  assert.match(PAGE, /function focusBox\(\) \{\n\s*input\.focus\(\);\n\s*boxFocusUntil = document\.hasFocus\(\) && document\.activeElement === input \? 0 : performance\.now\(\) \+ BOX_FOCUS_MS;\n\s*\}/);
  assert.match(PAGE, /window\.addEventListener\('focus', \(\) => \{\n\s*const due = boxFocusUntil && performance\.now\(\) <= boxFocusUntil;\n\s*boxFocusUntil = 0;\n\s*const at = document\.activeElement;\n\s*if \(due && \(!at \|\| at === document\.body \|\| at === document\.documentElement\)\) input\.focus\(\);\n\s*\}\);/,
    'only within the time, once, and not when something on the page has taken the focus');
  assert.match(PAGE, /const BOX_FOCUS_MS = 3000;/);
});
