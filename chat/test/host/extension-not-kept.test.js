// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * The extension replacing a chat tab restored after a reload whose conversation its program never kept, with an Agent
 * Tower that keeps temporary conversations: the new conversation is temporary only while Agent Tower still has the old
 * one registered as temporary.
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
const HOME = fs.mkdtempSync(path.join(os.tmpdir(), 'na-ext-notkept-'));
process.env.AGENT_TOWER_CHAT_HOME = HOME;
process.env.AGENT_TOWER_CHAT_TEST_BACKEND = path.join(ROOT, 'test', 'vscode', 'fake-backend.js');
process.env.AGENT_TOWER_CHAT_TEST_CONTROL = '1';
const extension = require('../../index');
const temporary = require('../../src/host/temporary');
test.after(() => extension.deactivate());

const SOURCE = 'opencode-plus';
const STILL = 'ses_neverkeptstilltemp01';
const KEPT = 'ses_neverkeptkeptbefore1';
const PLAIN = 'ses_neverkeptplainone001';
const memento = (m) => ({ get: (k, d) => (m.has(k) ? m.get(k) : d), update: async (k, v) => { m.set(k, v); }, keys: () => [...m.keys()] });

const listeners = new Set();
const core = {
  version: '1.13.0',
  features: ['temporary'],
  ids: new Set([STILL]),
  added: [],
  sources: [],
  registerSource(s) { core.sources.push(s); return { accepted: true, code: '', reason: '', registration: { dispose() {} } }; },
  isTemporary: (sourceId, id) => sourceId === SOURCE && core.ids.has(id),
  temporaryIds: (sourceId) => Object.freeze(sourceId === SOURCE ? [...core.ids].sort() : []),
  onDidChangeTemporary(fn) { listeners.add(fn); return { dispose: () => listeners.delete(fn) }; },
  async addTemporary(sourceId, id, opts) { core.added.push([sourceId, id, opts]); core.ids.add(id); for (const fn of [...listeners]) fn({ sourceId }); return { ok: true, reason: '' }; },
};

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
const dbFile = path.join(HOME, 'fake-backend.json');
const fakeDb = () => JSON.parse(fs.readFileSync(dbFile, 'utf8'));

/* Three conversations the fake program never kept: two started as temporary, one of them kept by the user before its
   first message, and an ordinary one. */
const never = (id, temp) => ({ id, title: '', cwd: HOME, lastActiveAt: Date.now(), lastUserAt: 0, lastReplyAt: 0, model: 'fake/fake-small', events: [], notKept: { temporary: temp } });
fs.writeFileSync(dbFile, JSON.stringify({ sessions: { [STILL]: never(STILL, true), [KEPT]: never(KEPT, true), [PLAIN]: never(PLAIN, false) } }));

test('a conversation never kept is replaced by a temporary one only while Agent Tower has it registered as temporary', async () => {
  const api = extension.activate(context, { core });
  await api.test.registered;
  assert.strictEqual(api.test.agentTower.accepted, true);
  const opened = [];
  control.state.handlers['vscode.openWith'] = (uri) => { opened.push(uri); return true; };
  const provider = control.state.editors['agentTower.chat.chat'].provider;

  /* Restores the tab of `id` and resolves with the id of the conversation that took its place. */
  const replace = async (id) => {
    const before = new Set(Object.keys(fakeDb().sessions));
    const tab = control.chatTab(id);
    control.setTabs([tab]);
    const closed = control.state.closedTabs.length;
    try { await provider.resolveCustomEditor(provider.openCustomDocument(tab.input.uri), control.panel()); } catch (_) { /* the page says it could not be opened */ }
    await until(() => control.state.closedTabs.length > closed);
    assert.ok(control.state.closedTabs.length > closed, `the restored tab of ${id} is closed`);
    const made = Object.keys(fakeDb().sessions).filter((x) => !before.has(x));
    assert.strictEqual(made.length, 1, `one conversation takes the place of ${id}`);
    control.setTabs([], -1);
    return made[0];
  };

  const still = await replace(STILL);
  assert.strictEqual(fakeDb().sessions[still].temporary, true, 'started as temporary');
  assert.strictEqual(api.test.temporary(still).marked, true, 'its tab has the hourglass at once');
  await until(() => core.added.length > 0, temporary.CONFIRM_MS + 5000);
  assert.deepStrictEqual(core.added, [[SOURCE, still, { by: 'source' }]], 'this window registers it, as no create action answered its id');
  assert.deepStrictEqual(api.test.temporary(still), { supported: true, marked: true, registered: true });

  const kept = await replace(KEPT);
  assert.ok(!fakeDb().sessions[kept].temporary, 'Keep took the old one off Agent Tower\'s record, so the new one is ordinary');
  assert.strictEqual(api.test.temporary(kept).marked, false);

  const plain = await replace(PLAIN);
  assert.ok(!fakeDb().sessions[plain].temporary, 'an ordinary one is replaced by an ordinary one');
  assert.strictEqual(api.test.temporary(plain).marked, false);
  assert.deepStrictEqual(core.added.map((a) => a[1]), [still], 'nothing else is registered');
});
