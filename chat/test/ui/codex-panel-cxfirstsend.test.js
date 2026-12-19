// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * The first message of a new Codex conversation in a tab, as a Claude Code conversation's first message leaves its page
 * where it is: the conversation started for it takes over the tab's page (src/host/chat-editor.js handOver), which is
 * not built again, and no tab is opened or closed; the tab keeps its resource, which names the new conversation from
 * then on (src/host/agenttower-source.js heirs), kept over a reload until the tab goes. Before 1.106, where a tab shows
 * the name its resource carries, the new conversation gets a tab of its own as before. A page that waits for its first
 * message offers no Branch chat, as Codex's new chat page has none. And the sidebar's home page names a hidden model
 * config.toml names as a conversation's page does (src/host/codex-cmds.js home(), media/codex-home.js).
 *
 * The whole extension runs here on the stand-in app-server (test/fake-codex-app-server.js), whose requests are logged;
 * VS Code's vscode.openWith and tab closing are played by the checks.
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
vscode.version = '1.147.0';
const HOME = fs.mkdtempSync(path.join(os.tmpdir(), 'na-cxfirstsend-'));
const CODEX_HOME = path.join(HOME, 'codex');
fs.mkdirSync(CODEX_HOME);
const LOG = path.join(HOME, 'requests.jsonl');
process.env.AGENT_TOWER_CHAT_HOME = HOME;
process.env.AGENT_TOWER_CHAT_TEST_BACKEND = path.join(ROOT, 'test', 'vscode', 'fake-backend.js');
process.env.AGENT_TOWER_CHAT_TEST_CONTROL = '1';
control.state.config['agentTower.chat.codex.channels'] = [{ name: 'Test', program: process.execPath, args: [path.join(REPO, 'test', 'fake-codex-app-server.js')], env: { FAKE_CODEX_LOG: LOG, CODEX_HOME } }];
const ap = require('../../src/host/agenttower-source');
const { ChatEditorProvider, relayPanel } = require('../../src/host/chat-editor');
const CH = require('../../media/codex-chrome.js');
const HOMEPAGE = require('../../media/codex-home.js');
const cmds = require('../../src/host/codex-cmds');

const HEIRS_KEY = 'agentTower.chat.tabHeirs';
const uriOf = (id) => vscode.Uri.from({ scheme: ap.SCHEME, path: `/${id}/New conversation` });
/* The session id a tab's resource names, as it is written. */
const rawId = (uri) => String((uri && uri.path) || '').replace(/^\/+/, '').split('/')[0];
const until = async (fn, ms = 10000) => {
  const end = Date.now() + ms;
  for (;;) {
    const v = await fn();
    if (v || Date.now() > end) return v;
    await new Promise((r) => setTimeout(r, 30));
  }
};
const requests = () => (fs.existsSync(LOG) ? fs.readFileSync(LOG, 'utf8').split('\n').filter(Boolean).map((l) => JSON.parse(l)) : []);
const sent = (method) => requests().filter((r) => r.method === method).map((r) => r.params);

test('a tab handed over names the conversation it was handed over to; its resource still names the one that waited', () => {
  assert.equal(ap.heirs.set('a1', 'b2'), true);
  assert.deepEqual([ap.sessionOfUri(uriOf('a1')), ap.rawSessionOfUri(uriOf('a1')), ap.sessionOfUri(uriOf('c3'))], ['b2', 'a1', 'c3']);
  assert.deepEqual(ap.heirs.list(), [['a1', 'b2']]);
  assert.equal(ap.heirs.set('a1', 'a1'), false, 'not to itself');
  assert.equal(ap.heirs.set('bad id!', 'b2'), false, 'nor from what no resource names');
  ap.heirs.drop('a1');
  assert.equal(ap.sessionOfUri(uriOf('a1')), 'a1', 'dropped, the resource names its own again');
  ap.heirs.load([['x1', 'y1'], ['bad id!', 'z'], 'junk', ['x2']]);
  assert.deepEqual(ap.heirs.list(), [['x1', 'y1']], 'loaded back, every pair checked');
  for (let i = 0; i < 150; i++) ap.heirs.set(`f${i}`, `t${i}`);
  assert.equal(ap.heirs.list().length, 100, 'at most 100 kept');
  assert.deepEqual([ap.heirs.get('f149'), ap.heirs.get('x1')], ['t149', ''], 'the latest ones');
  for (const [from] of ap.heirs.list()) ap.heirs.drop(from);
});

test('a relayed panel follows its tab until it is let go of, which leaves the tab open; its dispose() closes the tab', () => {
  const real = control.panel();
  let closed = 0;
  real.onDidDispose(() => { closed++; });
  const r = relayPanel(real, { text: 'go' });
  assert.deepEqual([r.adoptsPage, r.webview === real.webview, r.viewColumn], [{ text: 'go' }, true, 1]);
  let changes = 0, gone = 0;
  r.onDidChangeViewState(() => { changes++; });
  r.onDidDispose(() => { gone++; });
  real.setActive(false);
  r.title = 'Parser';
  assert.deepEqual([changes, r.active, real.title], [1, false, 'Parser']);
  r.release();
  real.setActive(true);
  r.title = 'Other';
  assert.deepEqual([gone, closed, changes, r.active, real.title], [1, 0, 1, false, 'Parser'], 'let go of: its own end fires, the tab stays and is no longer followed');
  const r2 = relayPanel(real);
  let gone2 = 0;
  r2.onDidDispose(() => { gone2++; });
  r2.dispose();
  assert.deepEqual([closed, gone2], [1, 1], 'dispose() closes the tab, which ends the relay too');
});

test('the chat editor relays only the tab of a Codex conversation that waits for its first message, and hands that tab over', async () => {
  const convs = { op1: { id: 'op1' }, cx1: { id: 'cx1', standsBy: () => true }, cx2: { id: 'cx2', standsBy: () => false } };
  const entries = new Map(), panels = new Map();
  const manager = {
    open: async (id) => { if (!entries.has(id)) entries.set(id, { conversation: convs[id] }); return { ok: true, entry: entries.get(id) }; },
    get: (id) => entries.get(id), has: (id) => entries.has(id), unshown: () => false,
    attach: (id, p) => { if (!panels.has(id)) panels.set(id, new Set()); panels.get(id).add(p); },
    detach: (id, p) => { if (panels.has(id)) panels.get(id).delete(p); },
    panelOf: (id) => (panels.has(id) && panels.get(id).size ? [...panels.get(id)].pop() : null),
    snapshot: () => ({ title: 'New conversation', named: false, activity: 'idle' }),
    onDidChange: () => ({ dispose() {} }), seen() {}, viewed() {}, close() {},
  };
  const shows = [], ended = [];
  const editor = new ChatEditorProvider({ manager, focus() {}, show: (panel, entry) => { shows.push({ panel, id: entry.conversation.id }); return { dispose: () => ended.push(entry.conversation.id) }; } });
  const tabOp = control.panel(), tabCx = control.panel();
  let cxClosed = 0;
  tabCx.onDidDispose(() => { cxClosed++; });
  await editor.resolveCustomEditor({ uri: uriOf('op1') }, tabOp);
  await editor.resolveCustomEditor({ uri: uriOf('cx1') }, tabCx);
  assert.equal(shows[0].panel, tabOp, 'another tab\'s page gets the tab\'s own panel');
  assert.ok(shows[1].panel !== tabCx && typeof shows[1].panel.release === 'function' && shows[1].panel.webview === tabCx.webview, 'a waiting Codex page gets one of its own');
  assert.equal(await editor.handOver('nope', 'cx2'), null, 'nothing to hand over where no tab shows it');
  assert.equal(await editor.handOver('op1', 'cx2'), null, 'nor a tab that was not relayed');
  assert.equal(await editor.handOver('cx1', 'cx2', { text: 'fix the parser' }), true);
  assert.deepEqual([shows.length, shows[2].id, shows[2].panel.adoptsPage, shows[2].panel.webview === tabCx.webview], [3, 'cx2', { text: 'fix the parser' }, true],
    'the one started takes over the page, with the message to show as it sends');
  assert.deepEqual([ended, manager.panelOf('cx1'), manager.panelOf('cx2') === shows[2].panel, cxClosed], [['cx1'], null, true, 0], 'the one that waited lets go of it, and the tab stays');
  tabCx.dispose();
  assert.deepEqual([ended, manager.panelOf('cx2')], [['cx1', 'cx2'], null], 'closing the tab lets go of the one that took it over');
});

/* The extension, activated once for the checks below, with VS Code's tabs played here. */
const memento = (m) => ({ get: (k, d) => (m.has(k) ? m.get(k) : d), update: async (k, v) => { if (v === undefined) m.delete(k); else m.set(k, v); }, keys: () => [...m.keys()] });
const context = {
  subscriptions: [], secrets: control.secrets, extensionPath: ROOT, extensionUri: vscode.Uri.file(ROOT),
  globalStorageUri: vscode.Uri.file(path.join(HOME, 'storage')), globalState: memento(new Map()), workspaceState: memento(new Map()),
  extension: { packageJSON: { version: '0.0.1' } },
};
let extension = null;
test.after(() => { if (extension) extension.deactivate(); });
const played = { opened: [], closed: [], pageOf: new Map() };
let api = null;
async function activate() {
  if (api) return api;
  extension = require('../../index');
  const core = { version: '1.20.0', features: [], sources: [], registerSource(s) { core.sources.push(s); return { accepted: true, code: '', reason: '', registration: { dispose() {} } }; } };
  vscode.workspace.workspaceFolders = [{ uri: vscode.Uri.file(HOME), name: 'home', index: 0 }];
  api = extension.activate(context, { core });
  await api.test.registered;
  const viewType = Object.keys(control.state.editors).find((k) => k.endsWith('agentTower.chat.chat'));
  const provider = control.state.editors[viewType].provider;
  const g = control.groups[0];
  /* vscode.openWith: a tab of `uri` in front, its page counting the times it is built; one already open comes forward. */
  control.state.handlers['vscode.openWith'] = async (uri) => {
    const had = g.tabs.find((t) => String(t.input.uri) === String(uri));
    for (const t of g.tabs) t.isActive = false;
    if (had) { had.isActive = true; g.activeTab = had; control.tabsChanged(); return undefined; }
    const p = control.panel();
    let html = '';
    p.builds = 0;
    Object.defineProperty(p.webview, 'html', { get: () => html, set: (v) => { p.builds++; html = v; }, configurable: true });
    const tab = { label: 'chat', input: new vscode.TabInputCustom(uri, viewType), isActive: true, group: g };
    g.tabs.push(tab);
    g.activeTab = tab;
    played.pageOf.set(tab, p);
    played.opened.push(rawId(uri));
    const resolving = provider.resolveCustomEditor({ uri }, p);
    control.tabsChanged();
    await resolving;
    return undefined;
  };
  /* Closing a tab: it goes from its group and its page closes. */
  vscode.window.tabGroups.close = async (tabs) => {
    const list = [].concat(tabs);
    for (const t of list) played.closed.push(rawId(t.input.uri));
    control.closeTabs(list);
    for (const t of list) { const p = played.pageOf.get(t); if (p) p.dispose(); }
    return true;
  };
  return api;
}
/* New Codex Conversation's tab, once its page is up: { tab, page, id }. */
async function newCodexTab() {
  const at = played.opened.length;
  await vscode.commands.executeCommand('agentTower.chat.newCodexConversation');
  const id = await until(() => played.opened[at]);
  const tab = control.groups[0].tabs.find((t) => rawId(t.input.uri) === id);
  const page = played.pageOf.get(tab);
  assert.ok(id && page && await until(() => api.test.chatPages().includes(id)), 'New Codex Conversation opens a tab whose page waits for its first message');
  page.fromPage({ type: 'ready' });
  return { tab, page, id };
}
const pageCommands = (page, from = 0) => page.webview.posted.slice(from).filter((m) => m && m.type === 'commands').map((m) => (m.page || []).map((c) => c.name)).pop();

test('a Codex page that waits for its first message in a tab offers no Branch chat, as Codex\'s new chat page has none', async () => {
  await activate();
  const { tab, page } = await newCodexTab();
  const listed = await until(() => pageCommands(page));
  assert.ok(listed && listed.includes('rename') && !listed.includes('fork'), `its / list: ${JSON.stringify(listed)}`);
  await vscode.window.tabGroups.close(tab);
});

test('in a tab, the first message of a new Codex conversation starts one of its own that takes over the tab\'s page, which is not built again, and no tab opens or closes', async () => {
  await activate();
  const { tab, page, id } = await newCodexTab();
  assert.ok(await until(() => pageCommands(page)), 'the page has its / list');
  const builds = page.builds, opened = played.opened.length, closed = played.closed.length, posted = page.webview.posted.length;
  page.fromPage({ type: 'send', text: 'fix the parser' });
  const next = await until(() => api.test.chatPages().find((x) => x !== id), 25000);
  assert.ok(next, 'a conversation of its own is started for the message');
  assert.ok(await until(() => page.webview.posted.find((m) => m && m.type === 'adopt' && m.conversation === next), 5000), 'the tab\'s page is told it shows that conversation');
  assert.deepEqual([played.opened.length - opened, played.closed.slice(closed), page.builds - builds], [0, [], 0], 'no tab opens or closes for it, and the page is not built again');
  assert.deepEqual([api.test.tabConversations(), rawId(tab.input.uri)], [[next], id], 'the window takes the tab for it, the tab keeping its resource');
  assert.deepEqual(context.workspaceState.get(HEIRS_KEY), [[id, next]], 'which is kept for after a reload');
  page.fromPage({ type: 'ready' });
  assert.ok(await until(() => page.webview.posted.slice(posted).filter((m) => m && m.type === 'reset').find((m) => (m.items || []).some((i) => i.kind === 'user' && i.text === 'fix the parser'))),
    'the page\'s whole view has the message');
  const turn = await until(() => sent('turn/start').find((p) => p.threadId === next));
  assert.equal(turn && (turn.input.find((c) => c.type === 'text') || {}).text, 'fix the parser', 'and the new conversation is sent it');
  assert.ok(await until(() => !api.test.snapshot(id), 5000), 'the one that waited is let go');
  const now = await until(() => { const l = pageCommands(page, posted); return l && l.includes('fork') ? l : null; });
  assert.ok(now, 'the conversation the tab shows now offers Branch chat');
  await vscode.window.tabGroups.close(tab);
  assert.ok(await until(() => !(context.workspaceState.get(HEIRS_KEY) || []).some(([from]) => from === id) && !api.test.tabConversations().includes(next)), 'closed, the tab is not kept for it any more');
});

test('before VS Code 1.106, where a tab shows the name its resource carries, the conversation a first message starts gets a tab of its own', async () => {
  await activate();
  vscode.version = '1.100.0';
  try {
    const { tab, page, id } = await newCodexTab();
    const opened = played.opened.length;
    page.fromPage({ type: 'send', text: 'read the logs' });
    const next = await until(() => played.opened.slice(opened).find((x) => x !== id), 25000);
    assert.ok(next, 'a tab of its own opens for it');
    assert.ok(await until(() => played.closed.includes(id)), 'and the tab of the one that waited closes');
    assert.deepEqual([(context.workspaceState.get(HEIRS_KEY) || []).some(([from]) => from === id), page.webview.posted.some((m) => m && m.type === 'adopt'), control.groups[0].tabs.includes(tab)], [false, false, false],
      'its page is not handed over, nor kept for a reload');
  } finally {
    vscode.version = '1.147.0';
  }
});

/* A VS Code with what the Codex commands use. */
function cmdsVscode() {
  const ev = () => ({ dispose() {} });
  return {
    EventEmitter: fake.EventEmitter, Uri: { file: (p) => ({ fsPath: p }) },
    CodeLens: class {}, Range: class {},
    commands: { registerCommand: () => ({ dispose() {} }), executeCommand: async () => undefined },
    languages: { registerCodeLensProvider: () => ({ dispose() {} }) },
    window: { tabGroups: { activeTabGroup: { activeTab: undefined }, onDidChangeTabs: ev }, activeTextEditor: undefined },
    workspace: { isTrusted: true, workspaceFolders: [{ uri: { fsPath: HOME } }], getConfiguration: () => ({ get: (k, d) => d }), onDidChangeConfiguration: ev, onDidGrantWorkspaceTrust: ev },
  };
}
const SOL = { id: 'codex/gpt-6.2-sol', name: 'GPT-6.2-Sol', efforts: ['low', 'medium', 'high'], defaultEffort: 'medium' };
const HIDDEN = { id: 'codex/gpt-5.6-sol', model: 'gpt-5.6-sol', name: 'GPT-5.6 Sol', efforts: ['low', 'medium', 'high', 'xhigh'], defaultEffort: 'high', hidden: true };
function homeOf(model, effort = '') {
  const engine = {
    newConversationMode: async () => ({ modes: [{ value: 'ask', name: 'Ask' }], mode: 'ask' }),
    newConversationModel: async () => ({ model, effort, models: [SOL], def: { model: 'gpt-6.2-sol', effort: 'medium' } }),
    catalogModel: async (o) => (o && o.model === HIDDEN.id ? { ...HIDDEN } : null),
    signInState: async () => ({ needed: false }),
  };
  const c = cmds.createCodexCmds({ vscode: cmdsVscode(), log() {}, sidebar: { current: () => '', onDidChangeLook: () => ({ dispose() {} }) }, newConversationId: async () => '',
    manager: { has: () => false, onDidChange: () => ({ dispose() {} }) }, deliver() {}, toFrontChat: async () => false, refsOfFiles: () => ({ refs: [], note: '' }),
    isChatTab: () => false, sessionOfUri: () => '', engineOf: () => 'codex', codexFound: () => true, newEngine: () => 'codex', codexEngine: () => engine, newModel: () => '' });
  return c.home();
}

test('the sidebar\'s home page names a hidden model config.toml names by Codex\'s catalog, with its own effort, as a conversation\'s page does', async () => {
  const info = await homeOf(HIDDEN.id);
  assert.deepEqual(info.model.hidden, { id: HIDDEN.id, name: 'GPT-5.6 Sol', efforts: HIDDEN.efforts, defaultEffort: 'high' }, 'the host gives the page the hidden model');
  const choice = HOMEPAGE.homeChoice(info.model);
  assert.deepEqual(choice, { model: HIDDEN.id, effort: 'high' }, 'its effort, config.toml giving none, the model\'s default');
  const pill = CH.modelWords(HIDDEN.id, CH.pillKnown(HIDDEN.id, null, CH.hiddenOf(info.model.hidden)), choice.effort);
  assert.equal(HOMEPAGE.modelLabel(info.model, choice.model, choice.effort), `${pill.model} ${pill.effort}`, 'the home page\'s button has the words a conversation\'s pill has');
  assert.equal(HOMEPAGE.modelLabel(info.model, choice.model, choice.effort), '5.6 Sol High');
  const listed = await homeOf(SOL.id, 'low');
  assert.deepEqual([listed.model.hidden, HOMEPAGE.modelLabel(listed.model, SOL.id, 'low')], [undefined, '6.2 Sol Light'], 'a model Codex lists is as before');
  const unknown = await homeOf('codex/my-own', 'medium');
  assert.deepEqual([unknown.model.hidden, HOMEPAGE.modelLabel(unknown.model, 'codex/my-own', 'medium')], [undefined, 'my-own Medium'], 'and one Codex does not list goes by its own name, as the pill names it');
});
