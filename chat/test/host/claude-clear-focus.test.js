// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * Tests that Clear session on a Claude Code page (src/host/claude-clear.js) leaves the keyboard's focus in the new
 * conversation's message box, as the Claude Code panel's box keeps it after /clear: in a tab only once the old tab,
 * whose page had the focus, is closed, so that closing it does not take the focus to the workbench; in the sidebar
 * once the view has the new one. Nothing takes the focus when no new conversation opened or the question was declined.
 */
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const path = require('path');
const { createClaudeClear, ANSWER } = require('../../src/host/claude-clear');

const ROOT = path.join(__dirname, '..', '..');
const conversation = () => ({ id: 'conv-71', cwd: '/w/project', options: () => [] });

function setup({ made = 'conv-72', answer = ANSWER, state = null } = {}) {
  const order = [];
  const vscode = { window: { showWarningMessage: async () => answer } };
  const c = createClaudeClear({ vscode, snapshot: () => state, create: async () => { order.push('create'); return made; },
    focus: async (id) => { order.push(`focus ${id}`); return true; } });
  return { c, order };
}

test('in a tab the new page takes the focus after the old tab is closed', async () => {
  const s = setup();
  const p = { viewColumn: 1, dispose() { s.order.push('close'); } };
  assert.equal(await s.c.clear(conversation(), p), true);
  assert.deepEqual(s.order, ['create', 'close', 'focus conv-72']);
});

test('in the sidebar the view\'s new page takes the focus', async () => {
  const s = setup();
  const p = { inSidebar: true, dispose() { s.order.push('close'); } };
  assert.equal(await s.c.clear(conversation(), p), true);
  assert.deepEqual(s.order, ['create', 'focus conv-72']);
});

test('no new conversation, or the question declined: nothing takes the focus', async () => {
  let s = setup({ made: '' });
  assert.equal(await s.c.clear(conversation(), { viewColumn: 1, dispose() {} }), false);
  assert.deepEqual(s.order, ['create']);
  s = setup({ answer: null, state: { activity: 'working' } });
  assert.equal(await s.c.clear(conversation(), { viewColumn: 1, dispose() {} }), false);
  assert.deepEqual(s.order, []);
});

test('a focus that fails is only logged', async () => {
  const lines = [];
  const vscode = { window: { showWarningMessage: async () => ANSWER } };
  const c = createClaudeClear({ vscode, snapshot: () => null, create: async () => 'conv-73', log: (l) => lines.push(l), focus: async () => { throw new Error('gone'); } });
  assert.equal(await c.clear(conversation(), { viewColumn: 1, dispose() {} }), true);
  assert.equal(lines.length, 1);
  assert.match(lines[0], /gone/);
});

test('the extension brings the new page forward with the focus and puts it in its message box', () => {
  const index = fs.readFileSync(path.join(ROOT, 'index.js'), 'utf8');
  const at = index.indexOf('const claudeClear = createClaudeClear(');
  assert.ok(at > 0);
  const wiring = index.slice(at, index.indexOf('const CLEAR_NOTE_MS', at));
  assert.match(wiring, /focus: async \(id\) => \{\n\s*const chat = await clearedPage\(id\);\n\s*if \(!chat\) return false;\n\s*chat\.panel\.reveal\(chat\.panel\.viewColumn, false\);\n\s*chat\.focusInput\(\);\n\s*return true;\n\s*\}/);
});
