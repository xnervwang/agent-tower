// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * /rename in the "/" menu of an open Codex conversation, as the Claude Code panel lists it: "/rename  Rename the current
 * conversation", under the section where that panel has its slash commands (Codex on a Codex page), found by "/re" next
 * to Resume session. Through extension.js, with Codex the stand-in app-server (test/fake-codex-app-server.js), the tab's
 * page lists it, with no /archive and with /extension-settings, as every agent's page has it, and picking it names the
 * thread in Codex by the title typed in the box the tab's Rename Conversation opens. The header's Chat actions decide their own Rename and Archive, apart from
 * this list (media/codex-chrome.js, chat/test/ui/codex-panel-menu.test.js).
 */
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const os = require('os');
const path = require('path');
const fake = require('../host/fake-vscode');

const ROOT = path.join(__dirname, '..', '..');
const REPO = path.join(ROOT, '..');
const { vscode, control } = fake.create();
fake.install(vscode);
const HOME = fs.mkdtempSync(path.join(os.tmpdir(), 'na-codex-panel-slash-'));
const CODEX_HOME = path.join(HOME, 'codex');
fs.mkdirSync(CODEX_HOME);
const LOG = path.join(HOME, 'requests.jsonl');
process.env.AGENT_TOWER_CHAT_HOME = HOME;
process.env.AGENT_TOWER_CHAT_TEST_BACKEND = path.join(ROOT, 'test', 'vscode', 'fake-backend.js');
process.env.AGENT_TOWER_CHAT_TEST_CONTROL = '1';
control.state.config['agentTower.chat.codex.channels'] = [{ name: 'Test', program: process.execPath, args: [path.join(REPO, 'test', 'fake-codex-app-server.js')],
  env: { FAKE_CODEX_LOG: LOG, CODEX_HOME } }];
const C = require('../../media/composer.js');
const CH = require('../../media/codex-chrome.js');
const extension = require('../../index');
test.after(() => extension.deactivate());

const RENAME = { name: 'rename', description: 'Rename the current conversation', icon: 'edit' };

/* ---- the page's "/" menu ---- */

const how = { agentName: 'Codex', titleOf: CH.slashTitle };
const AGENT = [{ name: 'compact', description: 'Summarize the conversation to free context' }];
/* The page's commands as the host lists them for an open Codex conversation, in its order. */
const PAGE = [{ name: 'new', description: 'Start a blank chat in the same workspace', icon: 'add' },
  { name: 'history', description: 'Open another conversation of this folder', icon: 'history' }, RENAME,
  { name: 'fork', description: 'Continue this session in a copy of it', icon: 'repo-forked', args: true },
  { name: 'goal', description: 'Set a goal to keep pursuing', icon: 'target', args: true },
  { name: 'docs', description: "Open Agent Tower's help", icon: 'question' }];
const shown = (q) => C.slashItems(AGENT, PAGE, q, how).map((c) => `${c.section}:${c.action ? c.label : c.name}`);

test("/rename is a row of the section where the panel has its slash commands, by its /command and the panel's words", () => {
  assert.equal(CH.slashTitle(RENAME), '', 'no title of Codex\'s own: the row reads /rename, as on the panel');
  assert.deepEqual(shown('').filter((s) => s.startsWith('Codex:')), ['Codex:fork', 'Codex:compact', 'Codex:goal', 'Codex:rename'],
    'by title, as Codex lists its commands (codex-panel-slashfuzzy.test.js): Branch chat, Compact, Goal, then /rename by its name');
  const typed = C.slashItems(AGENT, PAGE, 'ren', how);
  assert.deepEqual([typed[0].name, typed[0].section, typed[0].description, typed[0].page], ['rename', 'Codex', 'Rename the current conversation', true]);
  assert.ok(shown('re').includes('Codex:rename') && shown('re').includes('Session:Resume session'), '"/re" finds it next to Resume session');
});

/* ---- through extension.js ---- */

const memento = (m) => ({ get: (k, d) => (m.has(k) ? m.get(k) : d), update: async (k, v) => { if (v === undefined) m.delete(k); else m.set(k, v); }, keys: () => [...m.keys()] });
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
/*
 * Waits for fn() to hold, each look after the window and the stand-in have had a turn to go on. It sets no time limit:
 * each wait is for something a correct window does, so a machine too busy to run the window or the stand-in only makes
 * it take longer. A window that never gets there is ended by the test runner's limit for a test.
 */
const until = async (fn) => {
  for (;;) {
    const v = await fn();
    if (v) return v;
    await new Promise((r) => setTimeout(r, 30));
  }
};
/* The stand-in's log: each request on a line of its own; a last line with no line end yet is still being written. */
const requests = () => (fs.existsSync(LOG) ? fs.readFileSync(LOG, 'utf8').split('\n').slice(0, -1).filter(Boolean).map((l) => JSON.parse(l)) : []);
const TAB = '01a2dddd-0000-7000-8000-000000000b01';
const NAME = 'Totals check';

test('an open Codex conversation\'s page lists /rename in the panel\'s words and /extension-settings, no /archive, and /rename names the thread in Codex', async () => {
  const core = { version: '1.20.0', features: ['archive'], sources: [],
    registerSource(s) { core.sources.push(s); return { accepted: true, code: '', reason: '', registration: { dispose() {} } }; },
    archive: async (arg) => arg.sessionIds.map((sessionId) => ({ sessionId, outcome: 'archived', reason: '' })) };
  const api = extension.activate(context, { core });
  await api.test.registered;
  vscode.workspace.workspaceFolders = [{ uri: vscode.Uri.file(HOME), name: 'home', index: 0 }];
  const provider = control.state.editors['agentTower.chat.chat'].provider;
  const tab = control.chatTab(TAB);
  control.setTabs([tab]);
  const panel = control.panel();
  await provider.resolveCustomEditor(provider.openCustomDocument(tab.input.uri), panel);
  assert.ok(await until(() => api.test.conversations().some((c) => c.sessionId === TAB)), 'the tab\'s Codex conversation is open');
  panel.fromPage({ type: 'ready' });
  const lists = () => panel.webview.posted.filter((m) => m && m.type === 'commands' && Array.isArray(m.page)).map((m) => m.page);
  const listed = await until(() => lists().find((l) => l.some((c) => c.name === 'rename')));
  assert.ok(listed, `its / list has /rename (it listed: ${JSON.stringify((lists().at(-1) || []).map((c) => c.name))})`);
  const row = listed.find((c) => c.name === 'rename');
  assert.deepEqual([row.description, row.icon], [RENAME.description, RENAME.icon], 'worded as the Claude Code panel words its /rename');
  for (const l of lists()) {
    assert.ok(!l.some((c) => c.name === 'archive'), 'no /archive, as neither page has it');
    assert.ok(l.some((c) => c.name === 'extension-settings'), '/extension-settings, as the Claude Code panel\'s Settings section has it');
    assert.ok(l.filter((c) => c.name === 'rename').length <= 1, '/rename once');
  }
  control.state.inputAnswer = NAME;
  panel.fromPage({ type: 'pageCommand', name: 'rename' });
  const named = await until(() => requests().find((r) => r.method === 'thread/name/set'));
  assert.deepEqual(named.params, { threadId: TAB, name: NAME }, 'Codex is asked to name the thread');
  assert.equal(control.state.inputs.at(-1).prompt, 'A new title for this Codex conversation', 'from the box the tab\'s Rename Conversation opens');
});
