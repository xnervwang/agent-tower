// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * Small things of the Claude Code page done as the Claude Code panel and Claude Code Plus do them: the editor whose
 * file and selection go with a message, a folded message from another conversation, and a supervisor's own sentences
 * in a high contrast theme.
 */
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const path = require('path');

const ROOT = path.join(__dirname, '..', '..');
const CSS = fs.readFileSync(path.join(ROOT, 'media', 'chat.css'), 'utf8');
const PAGE = fs.readFileSync(path.join(ROOT, 'media', 'chat.js'), 'utf8');
const { createSelectionTracker } = require('../../src/host/selection');

/* The declarations of the first rule whose selector list is `selector`, as one string. */
function rule(selector) {
  const at = CSS.indexOf(`${selector} {`);
  return at < 0 ? '' : CSS.slice(at + selector.length + 2, CSS.indexOf('}', at));
}

test("what goes with a message by itself is the file and selection of the editor active last, as the Claude Code panel takes them; one opened beside without the focus is not it", () => {
  const listeners = { sel: new Set(), vis: new Set(), act: new Set() };
  const ev = (set) => (fn) => { set.add(fn); return { dispose: () => set.delete(fn) }; };
  const fire = (set, arg) => { for (const fn of [...set]) fn(arg); };
  const editor = (p, sel) => ({ document: { uri: { scheme: 'file', fsPath: p }, getText: () => 'text' }, selection: sel });
  const empty = { isEmpty: true, start: { line: 0, character: 0 }, end: { line: 0, character: 0 } };
  const lines = (a, b) => ({ isEmpty: false, start: { line: a, character: 0 }, end: { line: b, character: 3 } });
  const a = editor('/ws/a.js', empty), b = editor('/ws/b.js', empty), c = editor('/ws/c.js', empty);
  const window = { activeTextEditor: undefined, visibleTextEditors: [a], onDidChangeTextEditorSelection: ev(listeners.sel),
    onDidChangeVisibleTextEditors: ev(listeners.vis), onDidChangeActiveTextEditor: ev(listeners.act) };
  const tracker = createSelectionTracker({ vscode: { window }, settleMs: 1 });
  /* Before any chat tab listens, the user goes into b.js and back out of it. */
  window.visibleTextEditors = [a, b];
  window.activeTextEditor = b;
  fire(listeners.act, b);
  window.activeTextEditor = undefined;
  fire(listeners.act, undefined);
  const off = tracker.onDidChange(() => {});
  const file = (x) => (x ? x.file && x.file.path : null);
  assert.equal(file(tracker.context()), '/ws/b.js', 'the editor active before the first chat tab opened counts');
  /* c.js opens beside the chat tab without taking the focus, and lines are selected in it. */
  window.visibleTextEditors = [a, b, c];
  fire(listeners.vis);
  c.selection = lines(1, 2);
  fire(listeners.sel, { textEditor: c });
  assert.deepEqual([file(tracker.context()), tracker.context().selection, tracker.describe(), tracker.current()], ['/ws/b.js', null, null, null],
    'an editor that only appeared beside the chat tab, never active, gives neither its file nor its selection');
  window.activeTextEditor = c;
  fire(listeners.act, c);
  assert.deepEqual([file(tracker.context()), tracker.context().selection && tracker.context().selection.label, tracker.describe()],
    ['/ws/c.js', 'c.js:2-3', { label: 'c.js:2-3' }], 'once the user is in it, it is the one');
  window.activeTextEditor = undefined;
  fire(listeners.act, undefined);
  assert.equal(file(tracker.context()), '/ws/c.js', 'and it stays the one while the user is in the chat tab');
  window.visibleTextEditors = [a, b];
  fire(listeners.vis);
  assert.deepEqual(tracker.context(), { selection: null, file: null }, 'once it is hidden nothing goes, rather than another visible editor');
  assert.equal(tracker.lastEditor(), a, 'the file editor the user was in before the chat tab, for Codex and the way back, falls back as before');
  off.dispose();
  tracker.dispose();
  assert.equal(listeners.act.size, 0, 'nothing listens once the tracker is disposed');
});

test("another conversation's message, folded, shows its first line alone, as Claude Code Plus does, not the next ones run on after it", () => {
  assert.match(PAGE, /const whole = String\(item\.text \|\| ''\);\n\s*const cut = whole\.indexOf\('\\n'\);/, 'the first line ends at the first line break');
  assert.match(PAGE, /first\.append\(\.\.\.inline\(cut < 0 \? whole : whole\.slice\(0, cut\)\)\);/);
  assert.match(PAGE, /if \(cut >= 0\) \{\n\s*const rest = el\('span', 'peer-rest'\);\n\s*rest\.append\(\.\.\.inline\(whole\.slice\(cut\)\)\);/, 'the rest, from that break on, in a part of its own');
  assert.match(CSS, /\.msg\.user\.peer\.peer-shut \.peer-rest \{\n\s*display: none;/, 'which the fold hides');
});

test("in a high contrast theme a supervisor's own sentences have a purple fill, as Claude Code Plus highlights them, and no dashed line", () => {
  const SUP = (theme) => `body.${theme} .msg.user.supervisor, body.${theme} .chip.chip-sup, body.${theme} #pinned.supervisor`;
  const dark = rule(SUP('vscode-high-contrast'));
  assert.match(dark, /--sup-own-bg: rgba\(192, 132, 252, \.24\);/, 'the fill Claude Code Plus gives them in a dark theme');
  assert.match(dark, /--sup-own-fg: #e9d5ff;/);
  const light = rule(SUP('vscode-high-contrast-light'));
  assert.match(light, /--sup-own-bg: rgba\(124, 58, 237, \.13\);/, 'and in a light one');
  assert.match(light, /--sup-own-fg: #4c1d95;/);
  assert.doesNotMatch(CSS, /\.sup-own \{[^}]*text-decoration: underline dashed/, 'no dashed line under them');
  assert.doesNotMatch(CSS, /body\.vscode-high-contrast \.msg\.user\.supervisor \.sup-own \{/, 'their padding is the one the other themes give them');
});
