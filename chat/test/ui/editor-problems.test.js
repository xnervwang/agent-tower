// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * The new problems the editor reported after Claude Code changed a file (the engine's 'other' event of kind
 * ideDiagnostics) are the Claude Code panel's Editor problems line: Diagnostics, Editor problems and "Found N new
 * problems", which opens the list in an editor tab named "Diagnostics: editor problems".
 */
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const path = require('path');
const vm = require('../../src/ui/view-model');
const O = require('../../media/agent-own.js');
const { ChatPanel } = require('../../src/ui/chat-panel');
const { createFakeVscode, createFakePanel, Uri } = require('./fake-vscode');
const { createFakeConversation } = require('./fake-conversation');

const ROOT = path.join(__dirname, '..', '..');
const PAGE = fs.readFileSync(path.join(ROOT, 'media', 'chat.js'), 'utf8');
const settle = () => new Promise((r) => setTimeout(r, 20));
const TEXT = '/w/a.py:\n  ⚠ [Line 1:8] Import "numpy" could not be resolved [reportMissingImports] (Warning)\n';
const EVENT = { type: 'other', kind: 'ideDiagnostics', id: 'ideDiagnostics:tu1', title: 'Found 1 new problem', text: TEXT,
  detail: { toolId: 'tu1', problems: [{ filePath: '/w/a.py', line: 1, column: 8, message: 'Import "numpy" could not be resolved', code: 'reportMissingImports', severity: 'Warning' }] } };

test('the view model keeps how many new problems there are, and the page draws the line of its own', () => {
  let s = vm.reduce(vm.initialState(), { type: 'ui.agent', engine: 'claude' });
  s = vm.reduceAll([{ type: 'turnStart', id: 't1' }, EVENT], s, 1000);
  const it = s.items.find((x) => x.kind === 'other');
  assert.deepEqual([it.otherKind, it.problemCount, it.text], ['ideDiagnostics', 1, TEXT]);
  assert.equal(O.otherStyle(it), 'problems');
  assert.match(PAGE, /if \(style === 'problems'\) \{ createProblems\(entry\); return; \}/);
  assert.match(PAGE, /head\.append\(el\('span', 'tool-name', 'Diagnostics'\), el\('span', 'tool-summary', 'Editor problems'\), entry\.found\);/);
  assert.match(PAGE, /put\(entry\.found, n \? `Found \$\{n\} new problem\$\{n === 1 \? '' : 's'\}` : String\(item\.title \|\| 'Found new problems'\)\);/);
  assert.match(PAGE, /api\.postMessage\(\{ type: 'openProblems', itemId: entry\.item\.id \}\)/);
});

test('Found N new problems opens the list in a tab named as the Claude Code panel names it', async () => {
  const conversation = createFakeConversation({ turns: [] });
  const vscode = createFakeVscode();
  const shown = [];
  vscode.window.showTextDocument = async (uri, opts) => { shown.push([uri.toString(), opts]); };
  const panel = createFakePanel();
  const chat = new ChatPanel({ vscode, panel, extensionUri: Uri.file(ROOT), conversation, listModels: async () => [], respond() {} });
  try {
    panel.fromPage({ type: 'ready' });
    conversation.emit({ type: 'turnStart', turnId: 't1' });
    conversation.emit(EVENT);
    await settle();
    const it = chat.state.items.find((x) => x.kind === 'other' && x.otherKind === 'ideDiagnostics');
    panel.fromPage({ type: 'openProblems', itemId: it.id });
    panel.fromPage({ type: 'openProblems', itemId: 'nothing' });
    await settle();
    assert.equal(shown.length, 1, 'only for a row of new problems');
    assert.match(shown[0][0], /^agenttowerchat-diff:\/.+\/Diagnostics(:|%3A) editor problems$/);
    const provider = vscode.rec.providers.get('agenttowerchat-diff');
    assert.equal(provider.provideTextDocumentContent({ toString: () => shown[0][0] }), TEXT, 'with the list as the engine wrote it');
  } finally { chat.dispose(); }
});
