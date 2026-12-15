// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * A Claude Code conversation whose program goes on with another model than the one picked: the model pill names the
 * one it runs on as soon as its options say so, between turns; and the conversation's modelName is that model too.
 * A subagent's transcript opened from the agent map: a word when the file is not written yet, and once open it is not
 * the editor's file a message takes.
 */
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const os = require('os');
const path = require('path');
const { ChatPanel } = require('../../src/ui/chat-panel');
const { withModelChoice } = require('../../src/host/model-choice');
const { createSelectionTracker } = require('../../src/host/selection');
const { createFakeVscode, createFakePanel, Uri } = require('./fake-vscode');
const { createFakeConversation } = require('./fake-conversation');

const ROOT = path.join(__dirname, '..', '..');
const OPUS = { id: 'claude/opus-5-5', name: 'Opus 5.5', contextWindow: 200000 };
const SONNET = { id: 'claude/sonnet-5-5', name: 'Sonnet 5.5', contextWindow: 200000 };
const settle = (ms = 30) => new Promise((r) => setTimeout(r, ms));

function claudeConversation() {
  const c = createFakeConversation({ turns: [] });
  c.engine = 'claude';
  c.running = 'claude/opus-5-5';
  c.getModel = () => c.running;
  c.setModel = (m) => { c.models.push(m); return c.refuse ? Promise.reject(new Error('restricted')) : Promise.resolve().then(() => { c.running = m.id; }); };
  return c;
}

function open(conversation, opts = {}) {
  const vscode = createFakeVscode();
  const panel = createFakePanel();
  const chat = new ChatPanel({ vscode, panel, extensionUri: Uri.file(ROOT), conversation, listModels: async () => [OPUS, SONNET], model: OPUS, selection: opts.selection });
  panel.fromPage({ type: 'ready' });
  return { vscode, panel, chat };
}

test('the model pill follows the model the program says it runs on between turns, not while a pick is being set', async () => {
  const c = claudeConversation();
  const { chat } = open(c);
  await settle();
  assert.equal(chat.state.model.id, 'claude/opus-5-5');
  c.running = 'claude/sonnet-5-5';
  c.emit({ type: 'options', options: [] });
  assert.equal(chat.state.model.id, 'claude/sonnet-5-5', 'the options say the model changed: the pill names it');
  assert.equal(chat.state.model.name, 'Sonnet 5.5', 'by its name in the model list');
  c.emit({ type: 'turnStart', turnId: 't1', at: Date.now() });
  c.running = 'claude/opus-5-5';
  c.emit({ type: 'options', options: [] });
  assert.equal(chat.state.model.id, 'claude/sonnet-5-5', 'while a turn runs the turn names its model');
  c.emit({ type: 'turnEnd', turnId: 't1', reason: 'endTurn', at: Date.now() });
  chat.dispose();
});

test('a pick the program refuses leaves the pill on the model it goes on with', async () => {
  const c = claudeConversation();
  const { chat, panel } = open(c);
  await settle();
  c.refuse = true;
  panel.fromPage({ type: 'setModel', id: 'claude/sonnet-5-5' });
  c.emit({ type: 'options', options: [] });
  assert.equal(chat.state.model.id, 'claude/opus-5-5', 'the pick is still being set');
  await settle();
  assert.equal(chat.state.model.id, 'claude/opus-5-5');
  c.refuse = false;
  panel.fromPage({ type: 'setModel', id: 'claude/sonnet-5-5' });
  await settle();
  assert.equal(chat.state.model.id, 'claude/sonnet-5-5');
  chat.dispose();
});

test("a Claude Code conversation's modelName is the model its program runs on; another agent's the one picked", async () => {
  const c = { engine: 'claude', getModel: () => 'claude/opus-5-5', setModel: () => Promise.resolve(), on: () => () => {} };
  const f = withModelChoice(c, { needsChoice: false, choose: async () => null, tell: () => {} });
  await f.setModel(SONNET);
  assert.equal(f.modelName, 'claude/opus-5-5');
  const o = { engine: 'opencode', getModel: () => 'opencode/default', setModel: () => Promise.resolve(), on: () => () => {} };
  const g = withModelChoice(o, { needsChoice: false, choose: async () => null, tell: () => {} });
  await g.setModel({ id: 'amazon-bedrock/grok' });
  assert.equal(g.modelName, 'amazon-bedrock/grok');
});

test("a subagent's transcript not written yet gets a word; one that is opens beside the chat and is set aside", async () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'transcript-'));
  const file = path.join(dir, 'agent-a1.jsonl');
  const asides = [];
  const c = claudeConversation();
  const { chat, panel, vscode } = open(c, { selection: { aside: (p) => asides.push(p), context: () => null, onDidChange: () => ({ dispose() {} }) } });
  await settle();
  panel.posted.length = 0;
  panel.fromPage({ type: 'openFile', path: file, line: 0, col: 0, transcript: true });
  await settle();
  assert.deepEqual(panel.posted.filter((m) => m.type === 'note').map((m) => m.text), ["This subagent's transcript is not written yet. Try again in a moment."]);
  assert.equal(vscode.rec.commands.filter((a) => a[0] === 'vscode.open').length, 0);
  fs.writeFileSync(file, '{}\n');
  panel.fromPage({ type: 'openFile', path: file, line: 0, col: 0, transcript: true });
  await settle();
  const opened = vscode.rec.commands.filter((a) => a[0] === 'vscode.open');
  assert.equal(opened.length, 1);
  assert.equal(opened[0][1].fsPath, file);
  assert.deepEqual(asides, [file]);
  chat.dispose();
  fs.rmSync(dir, { recursive: true, force: true });
});

test('an editor of a file set aside is not the file or the selection a message takes', () => {
  const listeners = { active: [], selection: [], visible: [] };
  const doc = (p) => ({ uri: { scheme: 'file', fsPath: p }, getText: () => 'x' });
  const sel = { isEmpty: false, start: { line: 0, character: 0 }, end: { line: 0, character: 1 } };
  const mine = { document: doc('/w/a.js'), selection: sel };
  const transcript = { document: doc('/s/agent-a1.jsonl'), selection: sel };
  const vscode = { window: {
    activeTextEditor: mine, visibleTextEditors: [mine, transcript],
    onDidChangeActiveTextEditor: (fn) => { listeners.active.push(fn); return { dispose() {} }; },
    onDidChangeTextEditorSelection: (fn) => { listeners.selection.push(fn); return { dispose() {} }; },
    onDidChangeVisibleTextEditors: (fn) => { listeners.visible.push(fn); return { dispose() {} }; },
  } };
  const t = createSelectionTracker({ vscode, settleMs: 0 });
  t.aside('/s/agent-a1.jsonl');
  vscode.window.activeTextEditor = transcript;
  for (const fn of listeners.active) fn(transcript);
  assert.equal(t.context().file.path, '/w/a.js', 'the file the user was in stays the one a message takes');
  assert.equal(t.current().path, '/w/a.js');
  t.dispose();
});
