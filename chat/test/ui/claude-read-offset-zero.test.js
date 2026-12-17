// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * Tests for the line a Claude Code Read's file name puts the cursor on when the read has an offset and no limit, as
 * Claude Code's panel opens a read's file: the panel gives the editor a start line for any read with an offset or a
 * limit, the offset or line 1, so that an offset of 0 or a limit of 0 also moves the cursor of an editor already open
 * on the file to the start of line 1; a read with neither leaves it where it is (media/claude-read-lines.js linkLines,
 * the page's link in media/chat.js paintToolFile, src/ui/chat-panel.js openFile).
 */
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const os = require('os');
const path = require('path');
const RL = require('../../media/claude-read-lines.js');
const { ChatPanel } = require('../../src/ui/chat-panel');
const { createFakeVscode, createFakePanel, Uri } = require('./fake-vscode');
const { createFakeConversation } = require('./fake-conversation');

const ROOT = path.join(__dirname, '..', '..');
const PAGE = fs.readFileSync(path.join(ROOT, 'media', 'chat.js'), 'utf8');
const fnSrc = (name) => {
  const m = new RegExp(`\\n( *)function ${name}\\([^)]*\\) \\{\\n[\\s\\S]*?\\n\\1\\}\\n`).exec(PAGE);
  assert.ok(m, `function ${name} in chat.js`);
  return m[0];
};
const read = (input) => ({ kind: 'tool', name: 'Read', input: JSON.stringify({ file_path: '/w/ledger.txt', ...input }) });

test('an offset of 0 or a limit of 0 puts the cursor on line 1; an offset alone on its line; neither leaves no line', () => {
  assert.deepEqual(RL.linkLines(read({ offset: 0 })), { line: 1 });
  assert.deepEqual(RL.linkLines(read({ limit: 0 })), { line: 1 });
  assert.deepEqual(RL.linkLines(read({ offset: 0, limit: 0 })), { line: 1 });
  assert.deepEqual(RL.linkLines(read({ offset: '0' })), { line: 1 }, 'an offset written as digits');
  assert.deepEqual(RL.linkLines(read({ offset: 25 })), { line: 25 });
  assert.deepEqual(RL.linkLines(read({ offset: 0, limit: 3 })), { line: 1, end: 3 });
  assert.deepEqual(RL.linkLines(read({ limit: 1 })), { line: 1, end: 1 });
  assert.equal(RL.linkLines(read({})), null, 'a read of the whole file');
  assert.equal(RL.linkLines(read({ offset: 'start' })), null, 'an offset that is no number');
  assert.equal(RL.linkLines(read({ offset: 1.5 })), null, 'an offset that is no whole number');
});

/* Just enough of the summary span of a row for paintToolFile. */
function fakeSummary() {
  const attrs = new Map();
  const classes = new Set();
  return {
    dataset: {},
    classList: { toggle(c, on) { if (on) classes.add(c); else classes.delete(c); return on; }, contains: (c) => classes.has(c) },
    get title() { return attrs.has('title') ? attrs.get('title') : ''; },
    set title(v) { attrs.set('title', String(v)); },
    hasAttribute: (n) => attrs.has(n),
  };
}
/* The page's paintToolFile on a Claude Code page for a Read of `input`, its file known to be there. */
function paint(input, file) {
  const summary = fakeSummary();
  const entry = { item: { ...read(input), file }, summary };
  new Function('FL', 'PL', 'RL', 'AGENT', 'fileOk', 'fileState', 'fileAsked', 'fileFresh', `let filesSeen = null;\n${fnSrc('paintToolFile')}\nreturn paintToolFile;`)(
    null, null, RL, 'Claude Code', () => true, new Map(), new Set(), new Set())(entry, false);
  return summary.dataset;
}

test('the page links an offset of 0 to line 1 with no end, and a whole file to no line', () => {
  assert.deepEqual(paint({ offset: 0 }, { path: '/w/ledger.txt' }), { path: '/w/ledger.txt', line: '1' });
  assert.deepEqual(paint({ offset: 25 }, { path: '/w/ledger.txt', line: 25 }), { path: '/w/ledger.txt', line: '25' });
  assert.deepEqual(paint({ offset: 10, limit: 4 }, { path: '/w/ledger.txt', line: 10 }), { path: '/w/ledger.txt', line: '10', end: '13' });
  assert.deepEqual(paint({}, { path: '/w/ledger.txt' }), { path: '/w/ledger.txt' });
});

function setup() {
  const vscode = createFakeVscode();
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'claude-read-offset-zero-'));
  fs.writeFileSync(path.join(root, 'ledger.txt'), Array.from({ length: 30 }, (_, i) => `entry ${i + 1}\n`).join(''));
  vscode.workspace.workspaceFolders = [{ uri: Uri.file(root) }];
  vscode.ViewColumn = { Active: -1, Beside: -2 };
  vscode.Range = class { constructor(a, b, c, d) { this.start = { line: a, character: b }; this.end = { line: c, character: d }; } };
  const panel = createFakePanel();
  const conversation = createFakeConversation({ turns: [] });
  conversation.engine = 'claude';
  conversation.cwd = root;
  const view = new ChatPanel({ vscode, panel, extensionUri: Uri.file(ROOT), conversation, listModels: async () => [], respond: () => {} });
  return { vscode, panel, view, root };
}

test('the host opens line 1 of a Read with an offset of 0 with the cursor at its start, and a whole file with no selection', async () => {
  for (const [msg, want] of [[{ line: 1, col: 0 }, [0, 0, 0, 0]], [{ line: 0, col: 0 }, null]]) {
    const s = setup();
    try {
      const opened = new Promise((resolve) => {
        const run = s.vscode.commands.executeCommand;
        s.vscode.commands.executeCommand = (...a) => { const r = run.apply(s.vscode.commands, a); if (a[0] === 'vscode.open') resolve(a); return r; };
      });
      s.panel.fromPage({ type: 'ready' });
      s.panel.fromPage({ type: 'openFile', path: path.join(s.root, 'ledger.txt'), ...msg });
      const [, , options] = await opened;
      const sel = options.selection ? [options.selection.start.line, options.selection.start.character, options.selection.end.line, options.selection.end.character] : null;
      assert.deepEqual(sel, want, JSON.stringify(msg));
    } finally { s.panel.dispose(); fs.rmSync(s.root, { recursive: true, force: true }); }
  }
});
