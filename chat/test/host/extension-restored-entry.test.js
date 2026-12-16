// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * Through extension.js: this window's entry in each agent's plan folder (src/shared/window-entries.js), which the other
 * windows read to see what this one has open, lists a conversation whose chat tab VS Code restored after a reload and
 * has not shown since, under that tab's agent, as it lists one with a page here. Without it, a second window would
 * not see the conversation is open here and would open it a second time. The agent of such a tab comes from the record
 * of the window's chat tabs (src/host/tab-record.js) until this window learns it.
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
const HOME = fs.mkdtempSync(path.join(os.tmpdir(), 'at-restored-entry-'));
process.env.HOME = HOME;
process.env.USERPROFILE = HOME;
process.env.CLAUDE_CONFIG_DIR = path.join(HOME, '.claude');
process.env.CODEX_HOME = path.join(HOME, '.codex');
for (const d of [process.env.CLAUDE_CONFIG_DIR, process.env.CODEX_HOME]) fs.mkdirSync(d, { recursive: true });
process.env.AGENT_TOWER_CHAT_HOME = HOME;
process.env.AGENT_TOWER_CHAT_TEST_BACKEND = path.join(ROOT, 'test', 'vscode', 'fake-backend.js');
process.env.AGENT_TOWER_CHAT_TEST_CONTROL = '1';
const extension = require('../../index');
const { shownSessions } = require('../../src/host/window-sessions');

const STORE = path.join(HOME, 'workspace-storage');
const memo = new Map();
const context = {
  subscriptions: [],
  secrets: control.secrets,
  extensionPath: ROOT,
  extensionUri: vscode.Uri.file(ROOT),
  globalStorageUri: vscode.Uri.file(path.join(HOME, 'storage')),
  storageUri: vscode.Uri.file(STORE),
  globalState: { get: (k, d) => (memo.has(k) ? memo.get(k) : d), update: async (k, v) => { memo.set(k, v); } },
  workspaceState: { get: (k, d) => (memo.has(`w:${k}`) ? memo.get(`w:${k}`) : d), update: async (k, v) => { memo.set(`w:${k}`, v); } },
  extension: { packageJSON: { version: '0.0.1' } },
};
const close = () => {
  extension.deactivate();
  for (const d of context.subscriptions.splice(0)) { try { d.dispose(); } catch (_) { /* gone */ } }
};
test.after(() => close());
const until = async (f, ms = 8000) => { const end = Date.now() + ms; for (;;) { const v = await f(); if (v || Date.now() > end) return v; await new Promise((r) => setTimeout(r, 50)); } };

const OC = 'ses_restoredentry00000001';
const CL = 'fa4efa4e-0000-4000-8000-000000000009';
const CX = '019b2c4e-0000-7000-8000-00000000e229';
const own = () => require('../../src/shared/window-entries').fileName(process.pid, require('../../src/claude-workplan/pythons').ownDomain());
const entryFile = (agent) => (agent === 'opencode' ? path.join(HOME, 'plans', 'windows', own())
  : path.join(agent === 'claude' ? process.env.CLAUDE_CONFIG_DIR : process.env.CODEX_HOME, 'plugins', 'data', 'agent-work-plan-agent-tower', 'windows', own()));
const sessionsOf = (agent) => { try { return JSON.parse(fs.readFileSync(entryFile(agent), 'utf8')).sessions; } catch (_) { return null; } };
const chatUri = (id, title) => vscode.Uri.from({ scheme: 'agenttowerchat-session', path: `/${id}/${title}` });

test('a chat tab restored after a reload and not shown since is in this window\'s entry, under its agent', async () => {
  fs.mkdirSync(STORE, { recursive: true });
  fs.writeFileSync(path.join(STORE, 'chat-tabs.json'), JSON.stringify({ format: 1, at: Date.now(), tabs: [
    { sessionId: OC, title: 'Docs', viewColumn: 1, engine: 'opencode' },
    { sessionId: CL, title: 'Port the parser', viewColumn: 1, engine: 'claude' },
    { sessionId: CX, title: 'Fix the lexer', viewColumn: 1, engine: 'codex' },
  ] }));
  control.state.handlers['vscode.openWith'] = () => {};
  /* As after a reload: the three tabs are back behind a file, with no page, and none of their conversations is open. */
  control.setTabs([control.fileTab('/w/notes.txt'), control.chatTab(OC, chatUri(OC, 'Docs')), control.chatTab(CL, chatUri(CL, 'New conversation')),
    control.chatTab(CX, chatUri(CX, 'New conversation'))], 0);
  extension.activate(context);
  const all = await until(() => {
    const got = { opencode: sessionsOf('opencode'), claude: sessionsOf('claude'), codex: sessionsOf('codex') };
    return got.opencode && got.opencode.length && got.claude && got.claude.length && got.codex && got.codex.length ? got : null;
  });
  assert.deepStrictEqual(all, { opencode: [OC], claude: [CL], codex: [CX] }, 'each agent\'s entry lists the restored tab of that agent');

  /* Its tab closed, the conversation is no longer in the entry. */
  control.setTabs([control.fileTab('/w/notes.txt'), control.chatTab(OC, chatUri(OC, 'Docs')), control.chatTab(CX, chatUri(CX, 'New conversation'))], 0);
  assert.ok(await until(() => { const l = sessionsOf('claude'); return l && l.length === 0; }), 'a closed tab leaves the entry');
  assert.deepStrictEqual([sessionsOf('opencode'), sessionsOf('codex')], [[OC], [CX]], 'and the others stay');
  close();
});

test('shownSessions: pages of the agent, and tabs without a page of the agent or of no known agent', () => {
  const open = [{ id: 'a', engine: 'codex' }, { id: 'b', engine: 'opencode' }];
  const engineOf = (id) => ({ c: 'codex', d: 'claude', a: 'codex', b: 'opencode' })[id] || '';
  assert.deepStrictEqual(shownSessions('codex', { open, tabs: ['c', 'd', 'e', 'a', 'c'], engineOf }), ['a', 'c', 'e'],
    'its page, its restored tab, and a tab of an agent not known yet, each once');
  assert.deepStrictEqual(shownSessions('claude', { open, tabs: ['c', 'd', 'e'], engineOf }), ['d', 'e']);
  assert.deepStrictEqual(shownSessions('opencode', { open, tabs: ['b'], engineOf: () => 'codex' }), ['b'],
    'a conversation with a page here goes by the page\'s agent');
  assert.deepStrictEqual(shownSessions('opencode', { open, tabs: ['x'], engineOf: () => { throw new Error('no'); } }), ['b', 'x']);
  assert.deepStrictEqual(shownSessions('opencode'), []);
});
