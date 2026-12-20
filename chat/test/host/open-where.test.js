// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * Through extension.js with the window tests' fake backend: agentTower.chat.preferredLocation, as the Claude Code
 * panel's claudeCode.preferredLocation, and Open (the editor title bar's button and the status bar's item), as that
 * panel's Open. Open shows the chat sidebar while the setting says sidebar. Else, on a chat tab's own title bar it goes
 * to a conversation that has had no message, or starts one; anywhere else it brings back the chat tab used last.
 * The commands that start a conversation in a new tab, Ctrl+Shift+Esc among them, set the setting to panel in the
 * user's settings, and Open the Chat Sidebar sets it to sidebar; Ctrl+N and Open in Primary Editor leave it. The
 * Conversations list opens a row of these agents that names no place, and was not open before, where the setting says.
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
const HOME = fs.mkdtempSync(path.join(os.tmpdir(), 'na-open-where-'));
process.env.AGENT_TOWER_CHAT_HOME = HOME;
process.env.AGENT_TOWER_CHAT_TEST_BACKEND = path.join(ROOT, 'test', 'vscode', 'fake-backend.js');
process.env.AGENT_TOWER_CHAT_TEST_CONTROL = '1';
/* No agent program is found, so no real Claude Code or Codex runs. */
process.env.PATH = fs.mkdtempSync(path.join(os.tmpdir(), 'na-open-where-path-'));
const extension = require('../../index');
test.after(() => extension.deactivate());

const PKG = JSON.parse(fs.readFileSync(path.join(ROOT, '..', 'package.json'), 'utf8'));
const SETTINGS_DOC = fs.readFileSync(path.join(ROOT, '..', 'docs', 'settings.md'), 'utf8');
const CHAT_DOC = fs.readFileSync(path.join(ROOT, '..', 'docs', 'chat.md'), 'utf8');
const KEY = 'agentTower.chat.preferredLocation';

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
/* Polls fn until it gives a truthy value, or gives its last value after `ms`, which only ends a run that hangs. */
const until = async (fn, ms = 30000) => {
  const end = Date.now() + ms;
  for (;;) {
    const v = await fn();
    if (v || Date.now() > end) return v;
    await new Promise((r) => setTimeout(r, 30));
  }
};

test('the setting is Claude Code\'s: sidebar or panel, panel by default, labelled as there, and in the handbook', () => {
  const p = PKG.contributes.configuration.properties[KEY];
  assert.deepStrictEqual([p.type, p.enum, p.enumItemLabels, p.default], ['string', ['sidebar', 'panel'], ['Side bar', 'Editor tab'], 'panel']);
  assert.ok(SETTINGS_DOC.includes(`| \`${KEY}\` | \`panel\` |`));
  assert.ok(CHAT_DOC.includes(`| \`${KEY}\` | \`panel\` |`));
});

test('Ctrl+Shift+Esc, Claude Code\'s Open in New Tab key, sets the setting; Ctrl+N does not', () => {
  const all = PKG.contributes.keybindings.filter((k) => k.command === 'agentTower.chat.newConversationFromPage'
    || (k.command === 'runCommands' && k.args.commands.some((c) => c.command === 'agentTower.chat.newConversationFromPage')));
  const argsOf = (k) => (k.command === 'runCommands' ? k.args.commands[0].args : k.args);
  const esc = all.filter((k) => k.key === 'cmd+shift+escape');
  assert.strictEqual(esc.length, 2);
  for (const k of esc) assert.deepStrictEqual(argsOf(k), { where: 'tab', setsPreferredLocation: true }, k.when);
  for (const k of all.filter((x) => x.key === 'ctrl+n')) assert.strictEqual(argsOf(k).setsPreferredLocation, undefined, k.when);
});

/* The extension, activated once for the checks below, and what they read of it. */
let api = null;
const opened = [];
const activated = () => {
  if (api) return api;
  control.state.config['agentTower.chat.model'] = 'fake/fake-small';
  api = extension.activate(context);
  control.state.handlers['vscode.openWith'] = (uri) => { opened.push(uri); return true; };
  return api;
};
const run = (id, ...args) => control.state.handlers[id](...args);
const pageOf = async (uri) => {
  const provider = control.state.editors['agentTower.chat.chat'].provider;
  const panel = control.panel();
  await provider.resolveCustomEditor(provider.openCustomDocument(uri), panel);
  panel.fromPage({ type: 'ready' });
  return panel;
};
const starts = () => control.state.progress.filter((o) => /^Starting a new /.test(String(o.title || ''))).length;
const writes = () => control.state.configWrites.filter(([k]) => k === KEY);
const sidebarShown = () => control.state.commands.filter(([c]) => /^agentTower\.chat\.sidebar(Secondary)?\.focus$/.test(c)).length;
const idOf = (uri) => uri.path.split('/')[1];
/* A new OpenCode conversation in a tab with its page loaded, and that page. */
const newTab = async () => {
  assert.strictEqual(await run('agentTower.chat.newOpenCodeConversation'), true);
  const uri = opened[opened.length - 1];
  const panel = await pageOf(uri);
  assert.ok(await until(() => api.test.snapshot(idOf(uri))), 'its page opened the new conversation');
  return { uri, panel };
};

test('Open on a chat tab\'s own title bar starts a conversation, or goes back to one with no message yet', async () => {
  activated();
  /* A conversation that has had a message, in a tab of its own. */
  const a = await newTab();
  control.setTabs([control.chatTab(idOf(a.uri), a.uri)], 0);
  await api.test.send(idOf(a.uri), 'Say: alpha');
  assert.ok(await until(() => { const s = api.test.snapshot(idOf(a.uri)); return s && s.activity === 'stopped' && s.lastReplyAt; }), 'its reply ended');

  /* On its own title bar, Open starts a conversation: the one shown has been used. */
  const before = starts();
  assert.strictEqual(await run('agentTower.chat.openLastConversation', a.uri), true);
  assert.strictEqual(starts(), before + 1, 'a conversation started from the chat tab\'s own title bar');
  const uriB = opened[opened.length - 1];
  assert.notStrictEqual(idOf(uriB), idOf(a.uri));
  const b = await pageOf(uriB);
  assert.ok(await until(() => api.test.snapshot(idOf(uriB))), 'its page opened the new conversation');
  control.setTabs([control.chatTab(idOf(a.uri), a.uri), control.chatTab(idOf(uriB), uriB)], 0);

  /* Again on the first tab's title bar: the new conversation has had no message, so Open goes back to it. */
  const revealedB = b.revealed;
  assert.strictEqual(await run('agentTower.chat.openLastConversation', a.uri), true);
  assert.strictEqual(starts(), before + 1, 'no second new conversation while one is still unused');
  assert.strictEqual(b.revealed, revealedB + 1, 'the unused conversation\'s tab comes to the front');

  /* From a file's title bar and from the status bar (no argument): the chat tab used last, nothing started. */
  control.setTabs([control.fileTab('/w/notes.txt'), control.chatTab(idOf(a.uri), a.uri), control.chatTab(idOf(uriB), uriB)], 0);
  for (const arg of [vscode.Uri.file('/w/notes.txt'), undefined]) {
    const shown = a.panel.revealed + b.revealed;
    assert.strictEqual(await run('agentTower.chat.openLastConversation', arg), true);
    assert.strictEqual(a.panel.revealed + b.revealed, shown + 1, `a chat tab comes back: ${arg}`);
  }
  assert.strictEqual(starts(), before + 1);
  assert.strictEqual(sidebarShown(), 0);
});

test('Open and the commands that set where it opens', async () => {
  activated();
  control.setConfig(KEY, 'panel');
  const n0 = writes().length;
  const a = await newTab();
  control.setTabs([control.fileTab('/w/notes.txt'), control.chatTab(idOf(a.uri), a.uri)], 0);
  assert.strictEqual(writes().length, n0, 'a new tab while the setting is already panel writes nothing');
  const before = starts();
  const sidebarBefore = sidebarShown();

  /* Open the Chat Sidebar sets sidebar; Open then shows the sidebar rather than a tab, and writes nothing more. */
  await run('agentTower.chat.openSidebar');
  assert.ok(await until(() => writes().length === n0 + 1));
  assert.deepStrictEqual(writes().slice(n0), [[KEY, 'sidebar', vscode.ConfigurationTarget.Global]]);
  assert.strictEqual(sidebarShown(), sidebarBefore + 1);
  const shown = a.panel.revealed;
  await run('agentTower.chat.openLastConversation', vscode.Uri.file('/w/notes.txt'));
  await run('agentTower.chat.openLastConversation', a.uri);
  await run('agentTower.chat.openLastConversation');
  assert.strictEqual(sidebarShown(), sidebarBefore + 4, 'Open shows the sidebar, from any title bar and the status bar');
  assert.strictEqual(a.panel.revealed, shown, 'and brings no tab forward');
  assert.strictEqual(starts(), before, 'and starts nothing');
  assert.strictEqual(writes().length, n0 + 1, 'the setting already says sidebar');

  /* New Conversation sets panel, and Open goes back to the tabs. */
  assert.strictEqual(await run('agentTower.chat.newConversation'), true);
  assert.ok(await until(() => writes().length === n0 + 2));
  assert.deepStrictEqual(writes()[n0 + 1], [KEY, 'panel', vscode.ConfigurationTarget.Global]);
  await run('agentTower.chat.openLastConversation');
  assert.strictEqual(sidebarShown(), sidebarBefore + 4);

  /* Ctrl+N and Open in Primary Editor leave the setting; Ctrl+Shift+Esc and each agent's New command set panel. */
  const fromSidebar = async (id, ...args) => {
    control.setConfig(KEY, 'sidebar');
    const n = writes().length;
    assert.strictEqual(await run(id, ...args), true, id);
    await new Promise((r) => setTimeout(r, 50));
    return writes().slice(n).map(([, v]) => v);
  };
  control.setTabs([control.chatTab(idOf(a.uri), a.uri)], 0);
  assert.deepStrictEqual(await fromSidebar('agentTower.chat.newConversationFromPage', { where: 'tab' }), [], 'Ctrl+N');
  assert.deepStrictEqual(await fromSidebar('agentTower.chat.newConversationInPrimaryEditor'), [], 'Open in Primary Editor');
  assert.deepStrictEqual(await fromSidebar('agentTower.chat.newConversationFromPage', { where: 'tab', setsPreferredLocation: true }), ['panel'], 'Ctrl+Shift+Esc');
  assert.deepStrictEqual(await fromSidebar('agentTower.chat.newOpenCodeConversation'), ['panel'], 'New OpenCode Conversation');
  control.setConfig(KEY, 'panel');
});

/* The Conversations list opens a row that names no place and was not open before in the first place its source's
   `open` lists (src/session-list.js opening). */
test('the agents of the chat pages list the sidebar first for the Conversations list while the setting says sidebar', async (t) => {
  const { registerAll } = require('../../src/host/engine-source');
  const home = fs.mkdtempSync(path.join(os.tmpdir(), 'na-open-where-rows-'));
  t.after(() => fs.rmSync(home, { recursive: true, force: true }));
  let first = 'tab';
  const backend = { listSessions: async () => [], onDidChangeSessions: () => ({ dispose() {} }), engineOf: () => '', engine: () => null, engines: () => [], canFork: () => false };
  const manager = { has: () => false, snapshot: () => null, get: () => null, list: () => [], panelOf: () => null, send: () => {}, onDidChange: () => ({ dispose() {} }) };
  const plain = { Uri: { file: (fsPath) => ({ fsPath }) }, extensions: { getExtension: () => undefined }, workspace: { isTrusted: true },
    window: { tabGroups: { activeTabGroup: { activeTab: null }, onDidChangeTabs: () => ({ dispose() {} }) } } };
  const regs = [];
  const all = registerAll({ vscode: plain, core: { registerSource: (s) => { regs.push(s); return { accepted: true, registration: { dispose() {} } }; } }, backend, manager,
    open: async () => true, create: async () => '', isChatTab: () => false, sessionOfUri: () => '', folders: () => ['/w'], log: () => {},
    env: {}, home, firstPlace: () => first });
  t.after(() => all.dispose());
  assert.deepStrictEqual(regs.map((s) => [s.id, s.sessionActions.open]), [['claude-code', ['tab', 'sidebar']], ['codex', ['tab', 'sidebar']], ['antigravity', ['tab', 'sidebar']]]);
  first = 'sidebar';
  assert.deepStrictEqual(regs.map((s) => [s.id, s.sessionActions.open, s.sessionActions.create]),
    [['claude-code', ['sidebar', 'tab'], ['tab', 'sidebar']], ['codex', ['sidebar', 'tab'], ['tab', 'sidebar']], ['antigravity', ['sidebar', 'tab'], ['tab', 'sidebar']]]);

  /* OpenCode's conversations, through extension.js. */
  activated();
  control.setConfig(KEY, 'sidebar');
  assert.deepStrictEqual(api.test.source.sessionActions.open, ['sidebar', 'tab']);
  control.setConfig(KEY, 'panel');
  assert.deepStrictEqual(api.test.source.sessionActions.open, ['tab', 'sidebar']);
});

/* The Conversations list greys out New in sidebar while a Claude Code conversation's hourglass is on
   (src/session-list.js capsOf `temporary`). */
test('a temporary Claude Code conversation starts only in a tab, even when asked for the sidebar; a temporary Codex one starts in either', async (t) => {
  const { registerAll } = require('../../src/host/engine-source');
  const home = fs.mkdtempSync(path.join(os.tmpdir(), 'na-open-where-temp-'));
  t.after(() => fs.rmSync(home, { recursive: true, force: true }));
  const backend = { listSessions: async () => [], onDidChangeSessions: () => ({ dispose() {} }), engineOf: () => '', engine: () => null, engines: () => [], canFork: () => false };
  const manager = { has: () => false, snapshot: () => null, get: () => null, list: () => [], panelOf: () => null, send: () => {}, onDidChange: () => ({ dispose() {} }) };
  const plain = { Uri: { file: (fsPath) => ({ fsPath }) }, extensions: { getExtension: () => undefined }, workspace: { isTrusted: true },
    window: { tabGroups: { activeTabGroup: { activeTab: null }, onDidChangeTabs: () => ({ dispose() {} }) } } };
  const regs = [];
  const made = [];
  const temps = { supported: () => true, answered() {}, registered: () => false, starting() {} };
  const all = registerAll({ vscode: plain, core: { registerSource: (s) => { regs.push(s); return { accepted: true, registration: { dispose() {} } }; } }, backend, manager,
    open: async () => true, create: async (engine, where, opts) => { made.push([engine, where, !!(opts && opts.temporary)]); return ''; },
    isChatTab: () => false, sessionOfUri: () => '', folders: () => ['/w'], log: () => {}, env: {}, home, temporary: () => temps, firstPlace: () => 'sidebar' });
  t.after(() => all.dispose());
  const claude = regs.find((s) => s.id === 'claude-code');
  const codex = regs.find((s) => s.id === 'codex');
  assert.deepStrictEqual([claude.sessionActions.temporary, codex.sessionActions.temporary], [['tab'], ['tab', 'sidebar']]);
  await claude.runSessionAction('create', [], { where: 'sidebar', temporary: true });
  await claude.runSessionAction('create', [], { where: 'sidebar' });
  await codex.runSessionAction('create', [], { where: 'sidebar', temporary: true });
  assert.deepStrictEqual(made, [['claude', 'tab', true], ['claude', 'sidebar', false], ['codex', 'sidebar', true]]);
});
