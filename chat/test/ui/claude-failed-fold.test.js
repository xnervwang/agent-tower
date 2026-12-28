// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * Failed at the end of a failed edit's or write's row, and Command at the end of a shell command's row while its
 * permission request waits, on a Claude Code or OpenCode page, as the Claude Code panel's new look draws them
 * (media/claude-ended-fold.js folds and commands, wired in media/chat.js; media/claude-edit-failure.css): each with the
 * new look's caret after it, the two one button, "Failed, diff" folding the change's lines, "Command" showing the
 * command, expanded with the row; the row's own arrow, the icon font's, not drawn then. Failed keeps its pill and,
 * pointed at, its own ink, the caret in the text's colour; Command's words are underlined as a count's are.
 */
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const path = require('path');
const EF = require('../../media/claude-ended-fold.js');
const EFAIL = require('../../media/claude-edit-failure.js');
const { fakeEl } = require('./codex-fake-page');
const { rulesOf, of } = require('./css-rules');
const chatText = require('./page-text');

const ROOT = path.join(__dirname, '..', '..');
const read = (f) => fs.readFileSync(path.join(ROOT, 'media', f), 'utf8');
const PAGE = chatText.script();
const SHEET = rulesOf(read('claude-ended-fold.css'));
const FAIL_CSS = read('claude-edit-failure.css');

const PG = 'body[data-look="panel"]';
const EDIT = Object.freeze({ kind: 'edit', path: '/w/limit.js', added: 1, removed: 1, rows: Object.freeze([{ k: '-', t: 'const limit = 9;' }, { k: '+', t: 'const limit = 12;' }]) });
const NOT_FOUND = '<tool_use_error>String to replace not found in file.\nString: const limit = 7;</tool_use_error>';

const DOC = { createElementNS: (ns, tag) => Object.assign(fakeEl(tag), { ns }) };
function head(words) {
  const h = fakeEl('div');
  h.className = 'tool-head';
  h.setAttribute('role', 'button');
  const state = fakeEl('span');
  state.className = 'tool-state';
  state.textContent = words;
  const chev = fakeEl('span');
  chev.className = 'chev';
  h.append(fakeEl('span'), state, chev, fakeEl('span'));
  return { h, state, chev };
}
const carets = (state) => state.children.filter((c) => c.getAttribute && c.getAttribute('class') === EF.CARET);
const attrs = (s) => ({ role: s.getAttribute('role'), tab: s.getAttribute('tabindex'), label: s.getAttribute('aria-label'), expanded: s.getAttribute('aria-expanded') });

test('a failed edit whose row shows its lines ends in the pill that folds them', () => {
  const item = { kind: 'tool', name: 'Edit', state: 'error', result: NOT_FOUND, change: EDIT };
  const words = EFAIL.failedWord(item, 'Claude Code');
  assert.equal(words, 'Failed');
  assert.equal(EF.folds({ item, words, failed: true, change: EDIT }), true);
  assert.equal(EF.folds({ item, words, failed: true, change: { ...EDIT, rows: [] } }), false, 'not where it has no lines to show');
  assert.equal(EF.folds({ item, words, failed: true, change: { ...EDIT, added: 0, removed: 0, rows: [{ k: ' ', t: 'let k = 1;' }] } }), false,
    'nor where its change adds and removes no line, which the row does not show');
  assert.equal(EF.folds({ item, words, failed: false, change: EDIT }), false, 'nor where it did not fail of its own');
  assert.equal(EF.folds({ item: { ...item, state: 'done' }, words, failed: true, change: EDIT }), false, 'nor where it did not end in an error');
});

test('Failed and the caret are one button named "Failed, diff", expanded with the row, the row\'s arrow hidden', () => {
  const { state, chev } = head('Failed');
  state.classList.add('ef-word');
  EF.paint(state, true, true, DOC);
  assert.deepEqual(attrs(state), { role: 'button', tab: '0', label: 'Failed, diff', expanded: 'true' });
  assert.equal(carets(state).length, 1, 'the new look\'s caret after it');
  assert.equal(carets(state)[0].children[0].getAttribute('d'), EF.CARET_LINE);
  assert.equal(chev.hidden, true);
  assert.equal(state.classList.contains(EF.COUNT), false, 'a pill: not underlined, its ink its own');
  EF.expand(state, false);
  assert.equal(state.getAttribute('aria-expanded'), 'false');
  EF.paint(state, false, false, DOC);
  assert.deepEqual(attrs(state), { role: null, tab: null, label: null, expanded: null }, 'given back once it no longer folds');
  assert.equal(carets(state).length, 0);
});

test('Command while a command\'s request waits is a button named Command with the caret, its words a count\'s look', () => {
  assert.equal(EF.commands({ words: 'Command', shut: true }), 'Command');
  assert.equal(EF.commands({ words: 'Command', shut: false }), false, 'not once no request waits');
  assert.equal(EF.commands({ words: 'No output', shut: true }), false);
  const { state, chev } = head('Command');
  EF.paint(state, EF.commands({ words: 'Command', shut: true }), false, DOC);
  assert.deepEqual(attrs(state), { role: 'button', tab: '0', label: 'Command', expanded: 'false' });
  assert.equal(carets(state).length, 1);
  assert.equal(chev.hidden, true);
  assert.equal(state.classList.contains(EF.COUNT), true, 'underlined and in the text colour pointed at, as a count');
  EF.expand(state, true);
  assert.equal(state.getAttribute('aria-expanded'), 'true', 'expanded while the row shows the command');
});

test('the page tells the button a failed row and a waiting command, and keeps Command on an open row while it waits', () => {
  assert.ok(PAGE.includes('EFOLD.folds({ item, words: entry.state.textContent, declined, failed: !!failedWord, change })'));
  assert.ok(PAGE.includes('EFOLD.commands({ words: entry.state.textContent, shut: shut && waiting })'));
  assert.ok(PAGE.includes("else if (shut && (!entry.open || (EFOLD && heldShut)) && (waiting || item.state === 'running')) entry.state.textContent = 'Command';"));
  const failedAt = PAGE.indexOf('        const failedWord = ');
  assert.ok(failedAt > 0 && failedAt < PAGE.indexOf('EFOLD.folds({ item, words'), 'failedWord is known by then');
});

test('no rule draws the icon font\'s arrow after Failed; its caret is the button\'s, coloured as a pill\'s caret', () => {
  assert.ok(!/ef-word\) > \.chev/.test(FAIL_CSS));
  assert.equal(of(SHEET, `${PG} .tool-head > .tool-state.ended-fold:hover > .ended-caret`).stroke, 'var(--cc-primary, var(--vscode-foreground))');
  assert.equal(of(SHEET, `${PG} .tool-head > .tool-state.ended-fold > .ended-caret`).stroke, 'var(--cc-quiet, var(--at-ink-quiet))');
});
