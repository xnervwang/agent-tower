// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * Tests for a Claude Code page's call rows as the Claude Code panel's new look draws them: no hover on a row's head
 * (media/chat.js); no hover on a NotebookEdit's, a Grep's or a Glob's file (media/claude-file-name-link.js tipOf); Open
 * diff on an edit the user declined (chat.js P.opensDiff) and while the pointer is anywhere on its row, and every call's
 * box edged as the panel edges a well (media/claude-call-parts.css). An OpenCode page and Codex's keep theirs.
 */
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const path = require('path');
const vm = require('../../src/ui/view-model.js');
const P = require('../../media/chat.js');
const FL = require('../../media/claude-file-name-link.js');
const { at } = require('./page-order');

const ROOT = path.join(__dirname, '..', '..');
const PAGE = fs.readFileSync(path.join(ROOT, 'media', 'chat.js'), 'utf8');
const SHEET = fs.readFileSync(path.join(ROOT, 'media', 'claude-call-parts.css'), 'utf8').replace(/\/\*[\s\S]*?\*\//g, '');
const T = 1700000000000;
const rule = (sel) => { const i = SHEET.indexOf(`${sel} {`); assert.ok(i >= 0, sel); return SHEET.slice(i, SHEET.indexOf('}', i)); };

test('a call row\'s head has no hover on a Claude Code page, set after every title the row gives it', () => {
  const titles = [...PAGE.matchAll(/entry\.head\.title = /g)].map((m) => m.index);
  const gone = PAGE.indexOf("if (AGENT === 'Claude Code') entry.head.removeAttribute('title');");
  assert.ok(gone > 0, 'the head\'s title removed on a Claude Code page');
  const inRow = titles.filter((i) => i > PAGE.indexOf("if (prompt != null) entry.head.title = entry.open ? 'Fold the prompt'") - 1 && i < gone + 2000);
  assert.ok(inRow.length >= 5 && inRow.every((i) => i < gone), 'after the titles the call\'s row sets');
});

test('a NotebookEdit\'s, a Grep\'s and a Glob\'s file has no hover on a Claude Code page', () => {
  for (const name of ['NotebookEdit', 'Grep', 'Glob']) {
    assert.equal(FL.tipOf('Claude Code', name, { path: '/work/demo/calc.ipynb' }), '', name);
    assert.equal(FL.tipOf('Codex', name, { path: '/work/demo/calc.ipynb' }), 'Open /work/demo/calc.ipynb', `Codex ${name}`);
  }
  assert.equal(FL.tipOf('OpenCode', 'grep', { path: '/work/demo/a.js' }), 'Open /work/demo/a.js');
});

/* A turn of one Edit whose request is answered `decision`, ending with `result`: the call's item at the end. */
function editEnded(engine, decision, result, isError, name = 'Edit', input = { file_path: '/w/rates.py', old_string: 'RATE = 1', new_string: 'RATE = 10' }) {
  const events = [
    { type: 'ui.agent', engine },
    { type: 'turnStart', turnId: 't1', at: T },
    { type: 'toolCall', id: 'c1', name, input, at: T + 1 },
    { type: 'permission', requestId: 'r1', toolId: 'c1', request: { kind: 'edit', tool: name, title: `Allow ${name}?`, path: '/w/rates.py' }, at: T + 2 },
    { type: 'permissionSettled', requestId: 'r1', decision, at: T + 3 },
    { type: 'toolResult', id: 'c1', content: result, isError, at: T + 4 },
  ];
  return vm.reduceAll(events, vm.initialState(), T + 10).items.find((i) => i.kind === 'tool');
}
const NO = "The user doesn't want to proceed with this tool use. The tool use was rejected (eg. if it was a file edit, the new_string was NOT written to the file). STOP what you are doing and wait for the user to tell you how to proceed.";

test('an edit the user declined has Open diff on a Claude Code page, as the panel\'s row has', () => {
  const declined = editEnded('claude', 'deny', NO, true);
  assert.ok(declined && declined.state === 'error' && declined.change && declined.change.kind === 'edit', 'a declined edit with its change');
  assert.equal((P.outcomeOf('Claude Code', declined) || {}).label, 'Declined');
  assert.equal(P.opensDiff(declined, 'Claude Code'), true, 'Open diff');
  assert.equal(P.opensDiff(declined, 'OpenCode'), false, 'an OpenCode page keeps none');
  assert.equal(P.opensDiff(declined, 'Codex'), false, "Codex's page has none");
  const failed = editEnded('claude', 'allow', 'String to replace not found in file.', true);
  assert.equal(P.opensDiff(failed, 'Claude Code'), false, 'not an edit that failed');
  const write = editEnded('claude', 'deny', NO, true, 'Write', { file_path: '/w/new.py', content: 'x = 1\n' });
  assert.equal(P.opensDiff(write, 'Claude Code'), false, 'not a declined write');
});

test('Open diff shows while the pointer is anywhere on a Claude Code row, and every call\'s box has the well\'s edge', () => {
  const hover = rule('body[data-agent="Claude Code"] .tool:hover > .tool-head:not(:hover):not(:focus-within) > .tool-act.tool-open-diff:not([hidden])');
  assert.match(hover, /opacity: 1;/);
  assert.match(hover, /pointer-events: auto;/);
  assert.ok(at('claude-call-parts.css') > at('claude-open-diff.css') && at('claude-open-diff.css') >= 0, 'after the sheet that places it');
  const edge = rule('body[data-agent="Claude Code"]:not(.vscode-high-contrast) .tool > .tool-body');
  assert.match(edge, /border-color: var\(--cc-well-border\);/);
  const look = fs.readFileSync(path.join(ROOT, 'media', 'claude-row-look.css'), 'utf8');
  assert.match(look, /body:not\(\[data-agent="Codex"\]\)\.vscode-light \{\n\s*--cc-well-border: var\(--at-hairline\);/, 'a light theme\'s well edge is the hairline');
  const chat = fs.readFileSync(path.join(ROOT, 'media', 'chat.css'), 'utf8');
  assert.match(chat, /--at-hairline: color-mix\(in srgb, var\(--at-fg\) 11%, transparent\);/, 'the text colour at 11%');
});
