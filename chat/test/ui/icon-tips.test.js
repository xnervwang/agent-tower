// BSD 3-Clause License
// Copyright (c) 2026-2027, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * Controls drawn as an icon alone show their hover text in a box the page draws, as the browser does not show a
 * webview's title in every VS Code: on a Codex page a button named only by its title lends it as its tip while the
 * pointer is on it (media/codex-timeline.js); the sidebar's home page does the same for its Settings, close, Add
 * files, info, sound and Start buttons (media/codex-home.js); Codex Settings draws them in Codex's tooltip
 * (media/codex-settings.js); the plan's tab loads the page tip the chat page has (src/host/plan-preview.js); and the
 * history list's Archive and Unarchive, and its search's clear, name themselves (media/history-list.js).
 */
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const path = require('path');

const ROOT = path.join(__dirname, '..', '..');
const read = (...p) => fs.readFileSync(path.join(ROOT, ...p), 'utf8');

/* Just enough of an element for the Codex page's lending: attributes, a dataset, closest(). */
function node(attrs, parent = null) {
  const n = { attrs: { ...attrs }, parentNode: parent, dataset: {},
    getAttribute: (k) => (k in n.attrs ? n.attrs[k] : null), setAttribute: (k, v) => { n.attrs[k] = String(v); }, removeAttribute: (k) => { delete n.attrs[k]; } };
  const matches = (sel) => sel.split(',').map((s) => s.trim()).some((s) => {
    if (s === '[data-tip]') return n.dataset.tip !== undefined;
    const m = /^(\w+)?(?:\[role="(\w+)"\])?\[title\]$/.exec(s);
    return !!m && n.getAttribute('title') !== null && (!m[1] || n.attrs.tag === m[1]) && (!m[2] || n.attrs.role === m[2]);
  });
  n.closest = (sel) => { for (let x = n; x; x = x.parentNode) if (sel === '.monaco-editor, .goal-bar' ? ['monaco-editor', 'goal-bar'].includes(x.attrs.class) : x.matches(sel)) return x; return null; };
  n.matches = matches;
  return n;
}

test('a Codex page draws the tip of a button named only by its title, and gives the title back as the pointer leaves', () => {
  const SRC = read('media', 'codex-timeline.js');
  const block = /\n {4}const LENDS = [\s\S]*?\n {6}\}\);\n/.exec(SRC);
  assert.ok(block, 'the page lends the titles of its buttons as their tips');
  const on = {};
  const shown = [];
  const document = { addEventListener: (k, fn) => { on[k] = fn; } };
  /* The block ends inside the page's check that it has a document, which is closed here. */
  new Function('document', 'showTip', 'hideTip', `${block[0]}}`)(document, (n) => shown.push(n.dataset.tip), () => shown.push('hide'));
  const send = node({ tag: 'button', title: 'Send message' });
  const icon = node({ tag: 'span' }, send);
  const copy = node({ tag: 'button', title: 'Copy' });
  const code = node({ class: 'monaco-editor' });
  const inEditor = node({ tag: 'button', title: 'Fold' }, code);
  const empty = node({ tag: 'button', title: '' });
  const bar = node({ class: 'goal-bar' });
  const clearGoal = node({ tag: 'button', title: 'Clear goal' }, bar);
  const own = node({ tag: 'div' });
  own.dataset.tip = 'Copy output';
  on.mouseover({ target: icon });
  assert.deepEqual([shown.pop(), send.getAttribute('title'), send.dataset.tip], ['Send message', null, 'Send message'],
    'the pointer on the icon in Send shows its title as the tip, and the browser has none to raise');
  on.mouseover({ target: copy });
  assert.deepEqual([shown.pop(), send.getAttribute('title'), send.dataset.tip, copy.getAttribute('title')], ['Copy', 'Send message', undefined, null],
    'on another button, that one\'s shows, and Send has its title back');
  send.setAttribute('title', 'Queue message');
  on.mouseover({ target: send });
  assert.equal(shown.pop(), 'Queue message', 'a title the page changed meanwhile is the one shown');
  on.mouseover({ target: own });
  assert.deepEqual([shown.pop(), send.getAttribute('title')], ['Copy output', 'Queue message'], 'a tip of the page\'s own shows as before');
  on.mouseover({ target: inEditor });
  assert.deepEqual([shown.pop(), inEditor.getAttribute('title')], ['hide', 'Fold'], 'a button in an editor keeps the browser\'s');
  on.mouseover({ target: empty });
  assert.equal(shown.pop(), 'hide', 'an empty title shows nothing');
  on.mouseover({ target: clearGoal });
  assert.deepEqual([shown.pop(), clearGoal.getAttribute('title')], ['hide', 'Clear goal'], 'the goal bar\'s buttons are left to the hover box the page gives them');
});

test("a Codex page's lent tip goes at a press or a key, and a button whose menu is open shows none, so none stays over the menu", () => {
  const SRC = read('media', 'codex-timeline.js');
  const block = /\n {4}const LENDS = [\s\S]*?\n {6}\}\);\n/.exec(SRC);
  assert.ok(block);
  const on = {};
  const shown = [];
  const document = { addEventListener: (k, fn) => { on[k] = fn; } };
  new Function('document', 'showTip', 'hideTip', `${block[0]}}`)(document, (n) => shown.push(n.dataset.tip), () => shown.push('hide'));
  const gear = node({ tag: 'button', title: 'Settings' });
  on.mouseover({ target: gear });
  assert.equal(shown.pop(), 'Settings', 'the pointer on the gear shows its tip');
  gear.setAttribute('aria-expanded', 'true');
  on.mouseover({ target: gear });
  assert.equal(shown.pop(), 'hide', 'with its menu open the gear shows no tip');
  gear.setAttribute('aria-expanded', 'false');
  on.mouseover({ target: gear });
  assert.equal(shown.pop(), 'Settings', 'and shows it again once the menu is closed');
  assert.match(SRC, /document\.addEventListener\('mousedown', hideTip, true\);\n\s*document\.addEventListener\('keydown', hideTip, true\);/,
    'a press, as on a button that opens its menu, or a key takes the tip away');
});

test('the sidebar\'s home page and Codex Settings draw the tips of their buttons named only by a title', () => {
  const HOME = read('media', 'codex-home.js');
  assert.match(HOME, /for \(const b of \[gear, infoBtn, soundBtn, \$\('homeAttach'\), \$\('start'\), form \? form\.querySelector\('\.home-note-x'\) : null\]\) lendTip\(b\);/,
    'Settings, the note\'s close, Add files, the info and sound buttons and Start');
  assert.match(HOME, /btn\.addEventListener\('mouseenter', \(\) => \{ words = btn\.getAttribute\('title'\) \|\| words; btn\.removeAttribute\('title'\); \}\);/,
    'each lends its title while the pointer is on it');
  const SET = read('media', 'codex-settings.js');
  assert.match(SET, /closest\('button\[title\], \[role="button"\]\[title\], label\[title\], \[data-tip\]'\)/, 'Codex Settings finds a control named by its title');
  assert.match(read('media', 'codex-settings.css'), /\.cs-tip \{\n  position: fixed;[\s\S]*border-radius: 6px;/, 'and draws it in the colours of Codex\'s tooltip');
});

test('the plan\'s tab draws its find bar\'s and comments\' tips as the chat page does; the history list\'s buttons name themselves', () => {
  const PLAN = read('src', 'host', 'plan-preview.js');
  assert.match(PLAN, /<link rel="stylesheet" href="\$\{media\('claude-page-tip\.css'\)\}">/);
  assert.match(PLAN, /<script src="\$\{media\('claude-page-tip\.js'\)\}"><\/script>\n<\/body>/);
  const HL = read('media', 'history-list.js');
  assert.match(HL, /clear\.title = 'Clear search';/, 'the search\'s clear');
  assert.match(HL, /for \(const b of \[r\._p\.archive, r\._p\.restore\]\) if \(b && b\.getAttribute\('title'\) === null && b\.getAttribute\('data-tip'\) === null\) b\.title = b\.getAttribute\('aria-label'\) \|\| '';/,
    'Archive and Unarchive, whose tip would otherwise be the row\'s');
});

test('the Conversations list\'s search clear and usage dialog close, and the Global Conversations fold arrow, show their tips', () => {
  const TOP = path.join(ROOT, '..');
  const SL = fs.readFileSync(path.join(TOP, 'src', 'page', 'session-list-page.js'), 'utf8');
  assert.match(SL, /clearBtn\.removeAttribute\('title'\);/, 'the clear names itself in the list\'s hover box, not the browser\'s');
  assert.match(SL, /e\.target\.closest\('\.sl-row \.sl-act, \.sl-new > button, \.sl-new-row > button, \.sl-tools > button, \.sl-search > button'\)/);
  assert.match(SL, /close\.addEventListener\('mouseenter', \(\) => showTip\(close\)\);/, 'the usage dialog\'s close, outside the list');
  assert.match(fs.readFileSync(path.join(TOP, 'src', 'page', 'session-list-page.css'), 'utf8'), /\.sl-hover \{\n  position: fixed; z-index: 60;/, 'the hover box over the dialog');
  const GP = fs.readFileSync(path.join(TOP, 'src', 'page', 'global-conversations-page.js'), 'utf8');
  assert.match(GP, /arrow\.title = folded\.has\(g\.id\) \? words\.expand : words\.collapse;\n {6}arrow\.setAttribute\('aria-label', arrow\.title\);/);
  const GV = require(path.join(TOP, 'src', 'global-conversations-view.js'));
  assert.deepEqual([GV.wordsFor('en').collapse, GV.wordsFor('en').expand, GV.wordsFor('zh-cn').collapse, GV.wordsFor('zh-cn').expand], ['Collapse', 'Expand', '\u6298\u53e0', '\u5c55\u5f00']);
  assert.match(fs.readFileSync(path.join(TOP, 'src', 'global-conversations-view.js'), 'utf8'), /<script nonce="\$\{nonce\}" src="\$\{media\('claude-page-tip\.js'\)\}"><\/script>/,
    'the tab draws the tips of its titles as the dependency graph\'s does');
});
