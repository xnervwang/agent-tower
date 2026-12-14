// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * An existing Claude Code conversation opened again meets the same judgment of its folder's trust as a new one,
 * whichever way it is opened: a supervisor's --resume (the core's resumeConversation() opens its tab and delivers),
 * another conversation's message, or the user going on in it after the conversation host restarted. The judgment is
 * Claude Code's panel's: what Claude Code records (`claude workspace-trust --json`, which counts a record of the home
 * folder too), else the answer given in this window, which the engine is told again whenever it no longer holds it (an
 * engine in a host that restarted has forgotten a home folder a page trusted); a folder neither recorded nor answered
 * is asked about. Here the engine is a stand-in whose acceptance of the home folder lives as long as its host.
 */
const test = require('node:test');
const assert = require('node:assert/strict');
const path = require('path');
const { createTrustGate } = require('../../src/host/claude-folder-trust');
const { ChatPanel } = require('../../src/ui/chat-panel');
const { registerAll } = require('../../src/host/engine-source');
const { createFakeVscode, createFakePanel, Uri } = require('../ui/fake-vscode');

const ROOT = path.join(__dirname, '..', '..');
const settle = (ms = 20) => new Promise((r) => setTimeout(r, ms));
const HOME = '/h';
const DIALOG = { title: 'Trust this folder in Claude Code?', detail: '/h', trust: 'Trust folder', dontTrust: 'Don’t trust' };
const MESSAGE = 'Message from "Release checks" (codex:01a20000-0000-7000-8000-00000000c0d1), not from the user:\nRun the tests.';

/* The engine of a conversation host: the home folder a page trusted is accepted until the host restarts (restart()),
   and `recorded` stands for a record of it in Claude Code's .claude.json. `reads` counts folderTrust() calls. */
function hostEngine({ recorded = false } = {}) {
  const e = { accepted: false, recorded, reads: 0, restart() { e.accepted = false; } };
  e.trust = () => ({ directory: HOME, root: '', key: HOME, trusted: e.recorded || e.accepted, accepted: !e.recorded && e.accepted, home: true, file: '/h/.claude.json', dialog: DIALOG });
  return e;
}

/* A Claude Code conversation of `engine` in the home folder; `sent` records each message with whether the engine held
   the folder trusted then, as the program it starts would read the folder's settings or not. */
function conversation(engine, id) {
  const c = {
    id, engine: 'claude', cwd: HOME, marked: 0, started: [], sent: [],
    on: () => () => {}, abort() {}, setModel: async () => {},
    send: (text) => { c.sent.push([text, engine.trust().trusted]); return Promise.resolve(); },
    startProgram: async () => { c.started.push(engine.trust().trusted); },
    folderTrust: async () => { engine.reads++; return engine.trust(); },
    trustFolder: async () => { c.marked++; engine.accepted = true; return { ...engine.trust(), written: false, reason: 'home' }; },
  };
  return c;
}

/* The window: its trust gate (whose box answers with `answers` in turn), its chat pages, and the Claude Code source the
   core delivers through, whose trustHeld() asks the page as chat/index.js does. */
function windowWith(answers) {
  const vscode = createFakeVscode();
  const asked = [];
  vscode.window.showWarningMessage = (m) => { asked.push(m); return Promise.resolve(answers.shift()); };
  const gate = createTrustGate({ vscode });
  const chats = new Map();
  const open = (conv, { ready = true, visible = true } = {}) => {
    const panel = createFakePanel();
    panel.visible = visible;
    const chat = new ChatPanel({ vscode: createFakeVscode(), panel, extensionUri: Uri.file(ROOT), conversation: conv, listModels: async () => [], respond: () => {}, trustGate: gate });
    chats.set(conv.id, chat);
    if (ready) panel.fromPage({ type: 'ready' });
    return { panel, chat };
  };
  const convs = new Map();
  const registered = [];
  const drafted = [];
  const one = registerAll({
    vscode: { Uri: { file: (fsPath) => ({ fsPath }) }, extensions: { getExtension: () => undefined }, workspace: { isTrusted: true },
      window: { tabGroups: { activeTabGroup: { activeTab: null }, onDidChangeTabs: () => ({ dispose() {} }) } } },
    core: { registerSource: (s) => { registered.push(s); return { accepted: true, registration: { dispose() {} } }; } },
    backend: { listSessions: async () => [], onDidChangeSessions: () => ({ dispose() {} }), engineOf: (id) => (convs.has(id) ? 'claude' : '') },
    manager: { has: (id) => convs.has(id), snapshot: (id) => ({ sessionId: id, title: '', cwd: HOME, activity: 'idle' }), list: () => [], panelOf: () => null,
      send: (id, text) => convs.get(id).send(text), onDidChange: () => ({ dispose() {} }),
      get: (id) => ({ conversation: { ...convs.get(id), runsUnasked: () => false } }) },
    open: async () => true, create: async () => '', isChatTab: () => false, sessionOfUri: () => '', folders: () => [HOME], installed: () => false,
    log: () => {}, env: { CLAUDE_CONFIG_DIR: '/cfg' }, home: HOME, inbound: () => 'accept',
    messages: { madeRequest: async () => true, draft: async (id, text) => { drafted.push([id, text]); return { outcome: 'drafted' }; } },
    trustHeld: (id) => { const chat = chats.get(id); return chat ? chat.holdsForTrust() : false; },
  });
  const source = registered.find((s) => s.id === 'claude-code');
  const deliver = (conv, text) => { convs.set(conv.id, conv); return source.deliverAnswer(conv.id, text); };
  return { gate, asked, open, deliver, drafted, dispose: () => { one.dispose(); for (const c of chats.values()) c.dispose(); } };
}

test("a supervisor's --resume: the page opened for it holds the folder trusted as this window answered, and the engine is told again after its host restarted", async () => {
  const engine = hostEngine();
  const w = windowWith(['Trust folder']);
  const first = conversation(engine, 'a0000000-0000-4000-8000-000000000001');
  w.open(first);
  await settle();
  assert.deepEqual([w.asked.length, first.marked, engine.accepted], [1, 1, true], 'trusted in this window');
  engine.restart();
  const resumed = conversation(engine, 'a0000000-0000-4000-8000-000000000002');
  w.open(resumed, { ready: false });
  const r = await w.deliver(resumed, 'From a supervisor: carry on with the release notes.');
  assert.deepEqual([r.outcome, w.asked.length, resumed.marked], ['submitted', 1, 1], 'not asked again; the engine is told');
  assert.deepEqual(resumed.sent, [['From a supervisor: carry on with the release notes.', true]], 'the program starts with the folder\'s settings');
  w.dispose();
});

test("a supervisor's --resume in a home folder Claude Code has a record of: trusted as Claude Code says, nothing asked and nothing held", async () => {
  const engine = hostEngine({ recorded: true });
  const w = windowWith([]);
  const resumed = conversation(engine, 'a0000000-0000-4000-8000-000000000003');
  w.open(resumed, { ready: false });
  const r = await w.deliver(resumed, 'From a supervisor: carry on.');
  assert.deepEqual([r.outcome, w.asked.length, w.drafted.length, resumed.sent], ['submitted', 0, 0, [['From a supervisor: carry on.', true]]]);
  w.dispose();
});

test("another conversation's message to one whose tab is neither loaded nor shown: the engine is told what this window answered before the program starts", async () => {
  const engine = hostEngine();
  const w = windowWith(['Trust folder']);
  w.open(conversation(engine, 'a0000000-0000-4000-8000-000000000004'));
  await settle();
  engine.restart();
  const hidden = conversation(engine, 'a0000000-0000-4000-8000-000000000005');
  w.open(hidden, { ready: false, visible: false });
  const r = await w.deliver(hidden, MESSAGE);
  assert.deepEqual([r.outcome, hidden.marked, hidden.sent], ['submitted', 1, [[MESSAGE, true]]]);
  w.dispose();
});

test('going on after the conversation host restarted: the next message tells the engine again before it starts the program, and a folder Claude Code records is not read again for each message', async () => {
  const engine = hostEngine();
  const w = windowWith(['Trust folder']);
  const conv = conversation(engine, 'a0000000-0000-4000-8000-000000000006');
  const { panel } = w.open(conv);
  await settle();
  assert.deepEqual([conv.started, conv.marked], [[true], 1]);
  engine.restart();
  panel.fromPage({ type: 'send', text: 'hello' });
  await settle();
  assert.deepEqual([conv.marked, conv.sent], [2, [['hello', true]]], 'told again, then sent with the folder\'s settings');
  w.dispose();

  const recorded = hostEngine({ recorded: true });
  const v = windowWith([]);
  const kept = conversation(recorded, 'a0000000-0000-4000-8000-000000000007');
  const page = v.open(kept);
  await settle();
  const reads = recorded.reads;
  page.panel.fromPage({ type: 'send', text: 'one' });
  page.panel.fromPage({ type: 'send', text: 'two' });
  await settle();
  assert.deepEqual([kept.sent.map((s) => s[0]), recorded.reads - reads, v.asked.length], [['one', 'two'], 0, 0]);
  v.dispose();
});
