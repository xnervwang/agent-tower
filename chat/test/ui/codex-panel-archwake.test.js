// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * Archive of an idle Codex conversation that has a wake-up, the counterpart of a Codex chat's scheduled task, through
 * extension.js with the Codex engine and the stand-in app-server (test/fake-codex-app-server.js). Agent Tower's archive
 * changes only the conversation's place in its session list and when the list deletes it, and does not write Codex's
 * own archive: the conversation is archived at once, with nothing asked, and its wake-up stays, as for any agent's
 * conversation archived from the session list.
 * Here the wake-up is the file the work plan plugin's set_wakeup writes (src/engines/codex/wakeup.js), in the Codex home
 * of the channel.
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
const HOME = fs.mkdtempSync(path.join(os.tmpdir(), 'na-codex-panel-archwake-'));
const CODEX_HOME = path.join(HOME, 'codex');
fs.mkdirSync(CODEX_HOME);
const LOG = path.join(HOME, 'requests.jsonl');
process.env.AGENT_TOWER_CHAT_HOME = HOME;
process.env.AGENT_TOWER_CHAT_TEST_BACKEND = path.join(ROOT, 'test', 'vscode', 'fake-backend.js');
process.env.AGENT_TOWER_CHAT_TEST_CONTROL = '1';
control.state.config['agentTower.chat.codex.channels'] = [{ name: 'Test', program: process.execPath, args: [path.join(REPO, 'test', 'fake-codex-app-server.js')],
  env: { FAKE_CODEX_LOG: LOG, CODEX_HOME } }];
const { PLAN_FOLDER, SUFFIX } = require('../../../src/engines/codex/wakeup');
const extension = require('../../index');
test.after(() => extension.deactivate());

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
const TAB = '01a2dddd-0000-7000-8000-000000000b01';
const INDEX = fs.readFileSync(path.join(ROOT, 'index.js'), 'utf8');
const WAKEUP = path.join(CODEX_HOME, 'plugins', 'data', PLAN_FOLDER, `${TAB}${SUFFIX}`);
/* A wake-up as set_wakeup writes it: due an hour from now, so no send of it comes into the check. */
const setWakeup = () => {
  const at = Math.floor(Date.now() / 1000);
  fs.mkdirSync(path.dirname(WAKEUP), { recursive: true });
  fs.writeFileSync(WAKEUP, JSON.stringify({ thread: TAB, everyMinutes: 60, prompt: 'Go on with the plan.', setAt: at, expiresAt: at + 7 * 86400 }));
};
const warnings = () => control.state.said.filter((s) => s.kind === 'warning');

test('a Codex conversation with a wake-up is archived at once, nothing asked, and its wake-up stays', async () => {
  const archived = [];
  const core = { version: '1.20.0', features: ['archive'], sources: [],
    registerSource(s) { core.sources.push(s); return { accepted: true, code: '', reason: '', registration: { dispose() {} } }; },
    archive: async (arg) => { archived.push(arg); return arg.sessionIds.map((sessionId) => ({ sessionId, outcome: 'archived', reason: '' })); } };
  const api = extension.activate(context, { core });
  await api.test.registered;
  vscode.workspace.workspaceFolders = [{ uri: vscode.Uri.file(HOME), name: 'home', index: 0 }];
  const provider = control.state.editors['agentTower.chat.chat'].provider;
  const tab = control.chatTab(TAB);
  control.setTabs([tab]);
  const panel = control.panel();
  await provider.resolveCustomEditor(provider.openCustomDocument(tab.input.uri), panel);
  assert.ok(await until(() => api.test.conversations().some((c) => c.sessionId === TAB)), 'the tab\'s Codex conversation is open');
  const run = control.state.handlers['agentTower.chat.archiveConversation'];
  setWakeup();

  const asked = warnings().length;
  assert.equal(await run(TAB), true, 'it is archived at once');
  assert.equal(warnings().length, asked, 'nothing is asked');
  assert.deepEqual(archived, [{ sourceId: 'codex', sessionIds: [TAB] }], 'under Codex\'s source, this conversation alone');
  assert.ok(fs.existsSync(WAKEUP), 'its wake-up stays');
  assert.match(api.test.told().at(-1), /^Archived ".*"\. It stays open here, and the conversation list shows it under Archived\.$|^Archived the conversation\./);
});

test('the archive of a Codex conversation, as of any other, neither stops its turn nor removes its wake-up', () => {
  const at = INDEX.indexOf('registerCommand(`${brand.prefix}.archiveConversation`');
  assert.ok(at > 0, 'the command is registered in index.js');
  const end = INDEX.indexOf('\n    }),\n', at);
  assert.ok(end > at, 'and its body ends where the next command begins');
  const body = INDEX.slice(at, end);
  assert.match(body, /archiving\.archiveHere\(core, agent \? agent\.id : ap\.ID, id\)/, 'it archives through Agent Tower');
  assert.doesNotMatch(body, /archiveAsked|showModal|abort\(|removeWakeup/, 'with no question first, no turn stopped and no wake-up removed');
  assert.doesNotMatch(INDEX, /archiveQuestion|removeWakeup\(codex/, 'nothing else in the extension asks before an archive or removes a wake-up for one');
});
