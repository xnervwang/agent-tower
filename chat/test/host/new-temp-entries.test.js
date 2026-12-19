// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * Through extension.js with the window tests' fake backend and an Agent Tower whose session list keeps the New bar's
 * hourglass (src/host.js newAgent.takeTemporary): while it is on, a conversation the user starts from one of the
 * chat pages' own New Conversation entries (New Conversation, the agent's own command, New Conversation in the
 * Sidebar and the sidebar's New Session, Ctrl+N on a chat page, a page's /new) is temporary as one from the bar is:
 * the engine is told so, its tab is marked at once and it is registered with Agent Tower by its source, and the
 * hourglass is taken. While it is off, none is, and a conversation the window starts for itself (the session list's
 * own create) does not take it.
 */
const test = require('node:test');
const assert = require('node:assert');
const fs = require('fs');
const os = require('os');
const path = require('path');
const fake = require('./fake-vscode');

const ROOT = path.join(__dirname, '..', '..');
const { vscode, control } = fake.create();
fake.install(vscode);
const HOME = fs.mkdtempSync(path.join(os.tmpdir(), 'at-new-temp-'));
process.env.AGENT_TOWER_CHAT_HOME = HOME;
process.env.AGENT_TOWER_CHAT_TEST_BACKEND = path.join(ROOT, 'test', 'vscode', 'fake-backend.js');
process.env.AGENT_TOWER_CHAT_TEST_CONTROL = '1';
process.env.PATH = fs.mkdtempSync(path.join(os.tmpdir(), 'at-new-temp-path-'));
const extension = require('../../index');
test.after(() => extension.deactivate());

const SOURCE = 'opencode';
const listeners = new Set();
/* Agent Tower with its feature 'temporary' and the New bar's side of newAgent; `armed` is the hourglass, which
   takeTemporary takes for OpenCode alone, as only that agent runs here. */
const core = {
  version: '1.20.0',
  features: ['temporary'],
  ids: new Set(),
  added: [],
  asked: [],
  armed: false,
  sources: [],
  registerSource(s) { core.sources.push(s); return { accepted: true, code: '', reason: '', registration: { dispose() {} } }; },
  isTemporary: (sourceId, id) => sourceId === SOURCE && core.ids.has(id),
  temporaryIds: (sourceId) => Object.freeze(sourceId === SOURCE ? [...core.ids].sort() : []),
  onDidChangeTemporary(fn) { listeners.add(fn); return { dispose: () => listeners.delete(fn) }; },
  async addTemporary(sourceId, id, opts) { core.added.push([sourceId, id, opts]); core.ids.add(id); for (const fn of [...listeners]) fn({ sourceId }); return { ok: true, reason: '' }; },
  newAgent: {
    now: () => SOURCE,
    onDidChange: () => ({ dispose() {} }),
    choose: () => {},
    setDefault: () => {},
    takeTemporary: (id) => { core.asked.push(id); if (!core.armed || id !== SOURCE) return false; core.armed = false; return true; },
  },
};
const memento = (m) => ({ get: (k, d) => (m.has(k) ? m.get(k) : d), update: async (k, v) => { m.set(k, v); }, keys: () => [...m.keys()] });
const context = {
  subscriptions: [],
  secrets: control.secrets,
  extensionPath: ROOT,
  extensionUri: vscode.Uri.file(ROOT),
  globalStorageUri: vscode.Uri.file(path.join(HOME, 'storage')),
  globalState: memento(new Map()),
  workspaceState: memento(new Map()),
  extension: { packageJSON: { version: '0.0.1' } },
};
const until = async (fn, ms = 10000) => {
  const end = Date.now() + ms;
  for (;;) {
    const v = await fn();
    if (v || Date.now() > end) return v;
    await new Promise((r) => setTimeout(r, 30));
  }
};
/* The fake backend's record, empty until it has written one. */
const fakeDb = () => { try { return JSON.parse(fs.readFileSync(path.join(HOME, 'fake-backend.json'), 'utf8')); } catch (_) { return { sessions: {} }; } };

test("with the hourglass on, each New Conversation entry of the chat pages starts a temporary conversation and takes it", async () => {
  const api = extension.activate(context, { core });
  await api.test.registered;
  await until(() => core.sources[0] && core.sources[0].features.includes('temporary'));
  const opened = [];
  control.state.handlers['vscode.openWith'] = (uri) => { opened.push(String(uri)); return true; };
  const before = new Set(Object.keys(fakeDb().sessions || {}));
  /* The conversation `go` started, by the fake backend's record. */
  const startedBy = async (go) => {
    const had = new Set(Object.keys((fakeDb().sessions) || {}));
    await go();
    return until(() => Object.keys(fakeDb().sessions || {}).find((id) => !had.has(id) && !before.has(id)) || null);
  };
  const ENTRIES = [
    ['agentTower.chat.newConversation'],
    ['agentTower.chat.newOpenCodeConversation'],
    ['agentTower.chat.newConversationInSidebar'],
    ['agentTower.chat.sidebarNewSession'],
    ['agentTower.chat.newConversationFromPage', { where: 'tab' }],
    ['agentTower.chat.newConversationInPrimaryEditor'],
  ];
  for (const [command, arg] of ENTRIES) {
    core.armed = true;
    const id = await startedBy(() => control.state.handlers[command](arg));
    assert.ok(id, `${command} starts a conversation`);
    assert.strictEqual(core.armed, false, `${command} takes the hourglass`);
    assert.strictEqual(fakeDb().sessions[id].temporary, true, `${command}: the engine is told it is temporary`);
    await until(() => core.added.some((a) => a[1] === id));
    assert.deepStrictEqual(core.added.find((a) => a[1] === id), [SOURCE, id, { by: 'source' }], `${command}: its source registers it with Agent Tower at once`);
    assert.deepStrictEqual(api.test.temporary(id), { supported: true, marked: true, registered: true }, `${command}: its tab is marked`);
  }
  core.armed = false;
  const added = core.added.length;
  for (const [command, arg] of ENTRIES.slice(0, 2)) {
    const id = await startedBy(() => control.state.handlers[command](arg));
    assert.ok(id && fakeDb().sessions[id].temporary !== true, `${command} with the hourglass off starts an ordinary conversation`);
  }
  assert.strictEqual(core.added.length, added, 'and registers none');

  core.armed = true;
  core.asked.length = 0;
  const made = await core.sources[0].runSessionAction('create', [], { where: 'tab' });
  assert.strictEqual(made.results[0].outcome, 'done');
  assert.deepStrictEqual([core.asked, core.armed, fakeDb().sessions[made.results[0].sessionId].temporary === true], [[], true, false],
    "the session list's own create does not take the hourglass: the list decides that one");
  core.armed = false;
});
