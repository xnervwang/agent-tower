// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * Through extension.js, with an Agent Tower that keeps temporary conversations: a temporary Codex conversation started
 * in a tab is an ordinary Codex thread, which Codex writes down with its first message. Before that message its tab's
 * menu offers no Rename and the command refuses, saying why, and Codex is asked for no name; once the message is sent
 * its tab's menu offers Rename, and a rename asks Codex for the name as for any conversation (thread/name/set), without
 * the hourglass, which its tab still draws before the new title. A reply that comes while the window has no focus is
 * unread, and a rename then keeps the bell on its tab's icon with nothing after the new title, which the window step cx-cxtemprename accepts
 * (test/vscode/chat/lib/cx-cxtemprename.js titledOk). Codex here is the stand-in app-server
 * (test/fake-codex-app-server.js), whose requests are logged.
 */
const test = require('node:test');
const assert = require('node:assert');
const fs = require('fs');
const os = require('os');
const path = require('path');
const fake = require('../host/fake-vscode');

const ROOT = path.join(__dirname, '..', '..');
const REPO = path.join(ROOT, '..');
const { vscode, control } = fake.create();
fake.install(vscode);
const HOME = fs.mkdtempSync(path.join(os.tmpdir(), 'na-cx-temprename-'));
const CODEX_HOME = path.join(HOME, 'codex');
fs.mkdirSync(CODEX_HOME);
const LOG = path.join(HOME, 'requests.jsonl');
process.env.AGENT_TOWER_CHAT_HOME = HOME;
process.env.AGENT_TOWER_CHAT_TEST_BACKEND = path.join(ROOT, 'test', 'vscode', 'fake-backend.js');
process.env.AGENT_TOWER_CHAT_TEST_CONTROL = '1';
control.state.config['agentTower.chat.codex.channels'] = [{ name: 'Test', program: process.execPath, args: [path.join(REPO, 'test', 'fake-codex-app-server.js')],
  env: { FAKE_CODEX_LOG: LOG, CODEX_HOME } }];
const extension = require('../../index');
test.after(() => extension.deactivate());

const SOURCE = 'codex';
const HOURGLASS = '⏳';
const ENVELOPE = require('../../../src/envelope').COLOUR;
/* The name of the file of a tab's icon in a dark theme. */
const iconName = (p) => path.basename(String((p.iconPath && p.iconPath.dark && p.iconPath.dark.path) || ''));
const STEP = require(path.join(REPO, 'test', 'vscode', 'chat', 'lib', 'cx-cxtemprename.js'));
const REFUSAL = 'A temporary Codex conversation cannot be renamed: Codex keeps no record of it to hold the name. Keep it first.';
const RENAME_TABS = 'agentTower.chat.renamableTabs';
const memento = (m) => ({ get: (k, d) => (m.has(k) ? m.get(k) : d), update: async (k, v) => { if (v === undefined) m.delete(k); else m.set(k, v); }, keys: () => [...m.keys()] });

/* Agent Tower with the members of its feature 'temporary'; `ids` are the Codex conversations it has registered as
   temporary. */
const listeners = new Set();
const core = {
  version: '1.13.0',
  features: ['temporary'],
  ids: new Set(),
  sources: [],
  registerSource(s) { core.sources.push(s); return { accepted: true, code: '', reason: '', registration: { dispose() {} } }; },
  isTemporary: (sourceId, id) => sourceId === SOURCE && core.ids.has(id),
  temporaryIds: (sourceId) => Object.freeze(sourceId === SOURCE ? [...core.ids].sort() : []),
  onDidChangeTemporary(fn) { listeners.add(fn); return { dispose: () => listeners.delete(fn) }; },
  async addTemporary(sourceId, id) { if (sourceId === SOURCE) { core.ids.add(id); core.tell(); } return { ok: true, reason: '' }; },
  tell() { for (const fn of [...listeners]) fn({ sourceId: SOURCE }); },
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
const requests = () => (fs.existsSync(LOG) ? fs.readFileSync(LOG, 'utf8').split('\n').filter(Boolean).map((l) => JSON.parse(l)) : []);
const names = (id) => requests().filter((r) => r.method === 'thread/name/set' && r.params && r.params.threadId === id).map((r) => r.params.name);

test('a temporary Codex conversation is renamed once its first message is sent, never before, and its name keeps no hourglass', async () => {
  vscode.workspace.workspaceFolders = [{ uri: vscode.Uri.file(HOME), name: 'home', index: 0 }];
  const api = extension.activate(context, { core });
  await api.test.registered;
  const source = await until(() => core.sources.find((s) => s && s.id === SOURCE));
  assert.ok(source, "Codex's conversations are a source of their own");
  assert.ok(await until(() => source.features.includes('temporary')), "Codex's source lists the feature 'temporary'");

  const opened = [];
  control.state.handlers['vscode.openWith'] = (uri) => { opened.push(uri); return true; };
  const made = await source.runSessionAction('create', [], { where: 'tab', temporary: true });
  const id = made.results[0] && made.results[0].sessionId;
  assert.strictEqual(made.results[0] && made.results[0].outcome, 'done', 'a temporary Codex conversation is started in a tab');
  core.ids.add(id);
  core.tell();
  const provider = control.state.editors['agentTower.chat.chat'].provider;
  const panel = control.panel();
  await provider.resolveCustomEditor(provider.openCustomDocument(opened[0]), panel);
  assert.ok(await until(() => api.test.snapshot(id)), 'its page is open');
  const tab = control.chatTab(id);
  control.setTabs([tab]);
  const renamable = () => (control.state.context[RENAME_TABS] || []).includes(tab.input.uri.path);
  const rename = control.state.handlers['agentTower.chat.renameConversation'];

  /* Before its first message. */
  await until(() => Array.isArray(control.state.context[RENAME_TABS]));
  assert.strictEqual(renamable(), false, "with no message yet its tab's menu offers no Rename");
  const asked = control.state.inputs.length;
  control.state.inputAnswer = 'Too early';
  assert.strictEqual(await rename(id), false, 'and the command refuses');
  assert.ok(api.test.told().includes(REFUSAL), 'saying why', api.test.told());
  assert.strictEqual(control.state.inputs.length, asked, 'without asking for a title');
  assert.deepStrictEqual(names(id), [], 'Codex is asked for no name');

  /* Its first message. */
  await api.test.send(id, 'a question for a moment');
  assert.ok(await until(() => { const s = api.test.snapshot(id); return s && s.activity === 'stopped' && s.lastReplyAt > 0; }), 'it answers like any other');
  assert.ok(await until(() => renamable()), "once it has a message its tab's menu offers Rename", control.state.context[RENAME_TABS]);
  assert.strictEqual(api.test.temporary(id).marked, true, 'it is still temporary');

  control.state.inputAnswer = `${HOURGLASS} Temp notes`;
  assert.strictEqual(await rename(id), true, 'the command renames it');
  assert.ok(!String(control.state.inputs[control.state.inputs.length - 1].value).includes(HOURGLASS), 'the rename box has no hourglass');
  assert.ok(await until(() => names(id).includes('Temp notes')), 'Codex is asked to keep the name without the hourglass', requests().map((r) => r.method));
  assert.ok(!names(id).some((n) => n.includes(HOURGLASS)), 'and never with it', names(id));
  assert.ok(await until(() => panel.title === `${HOURGLASS} Temp notes`), 'its tab draws the hourglass before the new title', panel.title);

  /* What the page's /rename does: a title given. */
  assert.strictEqual(await rename(id, 'From the page'), true);
  assert.ok(await until(() => names(id).includes('From the page')), 'a rename with a title given is also asked of Codex');
  assert.ok(await until(() => panel.title === `${HOURGLASS} From the page`), panel.title);
  assert.strictEqual(api.test.told().filter((t) => t === REFUSAL).length, 1, 'the refusal was said only before the first message');

  /* A reply that comes while the window has no focus, as when it sits beside another window, is unread: its tab's icon
     has the bell, nothing follows the title, and both stay so after a rename. */
  vscode.window.state.focused = false;
  try {
    const at = api.test.snapshot(id).lastReplyAt;
    await api.test.send(id, 'another question while away');
    assert.ok(await until(() => { const s = api.test.snapshot(id); return s && s.activity === 'stopped' && s.lastReplyAt > at; }), 'it answers');
    assert.strictEqual(api.test.snapshot(id).unseen, true, 'the reply is unread');
    assert.strictEqual(await rename(id, 'While away'), true);
    assert.ok(await until(() => panel.title === `${HOURGLASS} While away` && /^codex-tab-stopped-unread-dark-/.test(iconName(panel))),
      'its tab draws the hourglass and the new title, and its icon the bell', { title: panel.title, icon: iconName(panel) });
    const read = { label: panel.title, unseen: api.test.snapshot(id).unseen, icon: iconName(panel) };
    const plain = read.icon.replace('-unread-', '-');
    assert.strictEqual(STEP.titledOk(read, `${HOURGLASS} While away`), true, 'the window step takes it for the new title');
    assert.strictEqual(STEP.titledOk({ ...read, unseen: false }, `${HOURGLASS} While away`), false, 'the bell with no unread reply is refused');
    assert.strictEqual(STEP.titledOk({ ...read, icon: plain }, `${HOURGLASS} While away`), false, 'an unread reply with no bell is refused');
    assert.strictEqual(STEP.titledOk({ ...read, unseen: false, icon: plain }, `${HOURGLASS} While away`), true, 'and a read one with the plain icon taken');
    assert.strictEqual(STEP.titledOk({ ...read, label: `${HOURGLASS} While away ${ENVELOPE}` }, `${HOURGLASS} While away`), false, 'a bell after the title is refused');
    assert.strictEqual(STEP.titledOk({ ...read, label: `${HOURGLASS} Something else` }, `${HOURGLASS} While away`), false, 'another title is refused');
    assert.strictEqual(STEP.titledOk({ ...read, unseen: null }, `${HOURGLASS} While away`), false, 'a reading with no record of the reply is refused');
    assert.strictEqual(STEP.titledOk({ ...read, icon: '' }, `${HOURGLASS} While away`), false, 'and one with no icon read');
  } finally {
    vscode.window.state.focused = true;
  }
});

test('the window step cx-cxtemprename reads both new titles with the conversation\'s own record of an unread reply', () => {
  const src = fs.readFileSync(path.join(REPO, 'test', 'vscode', 'chat', 'lib', 'cx-cxtemprename.js'), 'utf8');
  assert.match(src, /ext\('const s = api\.test\.snapshot\(arg\); return s \? s\.unseen === true : null;', id\)/, 'the record is the snapshot\'s unseen');
  assert.equal((src.match(/check\(!!await titled\(id, `\$\{HOURGLASS\} \$\{FROM_(?:TAB|PAGE)\}`\), /g) || []).length, 2, 'both titles are judged by titledOk');
  assert.doesNotMatch(src, /\(await labelOf\(id\)\) === `\$\{HOURGLASS\}/, 'neither is judged by its label alone');
});
