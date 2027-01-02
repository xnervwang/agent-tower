// BSD 3-Clause License
// Copyright (c) 2026-2027, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * The editor title bar's hourglass button beside Open (Agent Tower: Open Temporary Conversation), through
 * extension.js with the window tests' fake backend and an Agent Tower that keeps temporary conversations. The button
 * shows wherever Open's or Open the Chat Sidebar's button does and the command is in the Command Palette. It starts a
 * temporary conversation where Open starts a new one: in the group Open's new tab goes to, or in the chat sidebar while
 * agentTower.chat.tabBarButton or agentTower.chat.preferredLocation says sidebar, with the agent New Conversation
 * starts; when that agent has no temporary conversations, with one that has. It leaves the New bar's hourglass as it
 * is.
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
const HOME = fs.mkdtempSync(path.join(os.tmpdir(), 'at-open-temp-'));
process.env.AGENT_TOWER_CHAT_HOME = HOME;
process.env.AGENT_TOWER_CHAT_TEST_BACKEND = path.join(ROOT, 'test', 'vscode', 'fake-backend.js');
process.env.AGENT_TOWER_CHAT_TEST_CONTROL = '1';
/* No agent program is found, so no real Claude Code or Codex runs. */
process.env.PATH = fs.mkdtempSync(path.join(os.tmpdir(), 'at-open-temp-path-'));
const extension = require('../../index');
const newEngine = require('../../src/host/new-engine');
test.after(() => extension.deactivate());

const PKG = JSON.parse(fs.readFileSync(path.join(ROOT, '..', 'package.json'), 'utf8'));
const COMMAND = 'agentTower.chat.openTemporaryConversation';
const OPEN = 'agentTower.chat.openLastConversation';
const PLACE = 'agentTower.chat.preferredLocation';
const BUTTON = 'agentTower.chat.tabBarButton';

test('package.json: the button sits right after Open, shows where Open or Open the Chat Sidebar does, and its command is in the Command Palette', () => {
  const c = PKG.contributes;
  const cmd = c.commands.find((x) => x.command === COMMAND);
  assert.ok(cmd, 'the command is declared');
  assert.strictEqual(cmd.title, 'Agent Tower: Open Temporary Conversation');
  for (const theme of ['light', 'dark']) {
    assert.ok(cmd.icon && typeof cmd.icon[theme] === 'string', `it has a ${theme} icon`);
    assert.ok(fs.existsSync(path.join(ROOT, '..', cmd.icon[theme])), `${cmd.icon[theme]} is in the package`);
  }
  const title = c.menus['editor/title'];
  const entry = title.find((m) => m.command === COMMAND);
  assert.deepStrictEqual(entry, { command: COMMAND, when: `isWorkspaceTrusted && config.${BUTTON} != 'off'`, group: 'navigation@0.55' },
    'trusted workspaces only, and no button while agentTower.chat.tabBarButton is off');
  const order = (id) => Number(title.find((m) => m.command === id).group.split('@')[1]);
  assert.ok(order(OPEN) < order(COMMAND) && order('agentTower.chat.openSidebar') < order(COMMAND), 'after either Open button');
  for (const id of ['agentTower.chat.newCodexConversation', 'agentTower.chat.tabBarOpenCodexSidebar']) {
    assert.ok(order(COMMAND) < order(id), `before ${id}`);
  }
  /* Every editor's title bar has these buttons, so only Open, the hourglass and Codex's are buttons there, as the
     Claude Code and Codex extensions put one button each; the dependency graph and Global Conversations are in the bar's
     "..." menu, under the same setting. */
  const more = title.filter((m) => m.command === 'agentTower.openDependencyGraph' || m.command === 'agentTower.openGlobalConversations');
  assert.deepStrictEqual(more.map((m) => [m.command, m.group, m.when]), [
    ['agentTower.openDependencyGraph', '7_agentTower@0', `isWorkspaceTrusted && config.${BUTTON} != 'off'`],
    ['agentTower.openGlobalConversations', '7_agentTower@1', `isWorkspaceTrusted && config.${BUTTON} != 'off'`]], 'in the "..." menu, not buttons');
  const buttons = title.filter((m) => /^navigation@/.test(m.group || '') && /^agentTower\.(chat\.(openLastConversation|openSidebar|openTemporaryConversation|newCodexConversation|tabBarOpenCodexSidebar)|open)/.test(m.command)).map((m) => m.command);
  assert.deepStrictEqual(buttons, ['agentTower.chat.openLastConversation', 'agentTower.chat.openSidebar', 'agentTower.chat.openTemporaryConversation',
    'agentTower.chat.newCodexConversation', 'agentTower.chat.tabBarOpenCodexSidebar'], 'Agent Tower\'s buttons in every editor\'s title bar');
  const names = title.filter((m) => /^navigation@/.test(m.group || '')).map((m) => c.commands.find((x) => x.command === m.command).title);
  assert.strictEqual(names.filter((n) => n === cmd.title).length, 1, 'no other button of the bar has its name');
  assert.deepStrictEqual(c.menus.commandPalette.filter((m) => m.command === COMMAND), [{ command: COMMAND, when: 'isWorkspaceTrusted' }],
    'the Command Palette lists it in trusted workspaces');
});

const SOURCE = 'opencode';
const listeners = new Set();
/* Agent Tower with its feature 'temporary' and the New bar's side of newAgent: `listed` is the agent the bar shows,
   `armed` its hourglass. */
const core = {
  version: '1.20.0',
  features: ['temporary'],
  ids: new Set(),
  added: [],
  asked: [],
  armed: false,
  listed: SOURCE,
  sources: [],
  registerSource(s) { core.sources.push(s); return { accepted: true, code: '', reason: '', registration: { dispose() {} } }; },
  isTemporary: (sourceId, id) => sourceId === SOURCE && core.ids.has(id),
  temporaryIds: (sourceId) => Object.freeze(sourceId === SOURCE ? [...core.ids].sort() : []),
  onDidChangeTemporary(fn) { listeners.add(fn); return { dispose: () => listeners.delete(fn) }; },
  async addTemporary(sourceId, id, opts) { core.added.push([sourceId, id, opts]); core.ids.add(id); for (const fn of [...listeners]) fn({ sourceId }); return { ok: true, reason: '' }; },
  newAgent: {
    now: () => core.listed,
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
const run = (id, ...args) => control.state.handlers[id](...args);

test('it starts a temporary conversation where and with the agent Open starts a new one, and leaves the hourglass as it is', async () => {
  const api = extension.activate(context, { core });
  await api.test.registered;
  await until(() => core.sources[0] && core.sources[0].features.includes('temporary'));
  /* Each tab opened, with the group VS Code was asked to put it in. */
  const opened = [];
  control.state.handlers['vscode.openWith'] = (uri, viewType, opts) => { opened.push({ id: String(uri.path || '').split('/')[1], viewColumn: opts && opts.viewColumn }); return true; };
  /* The id of the conversation `go` started, looked up in the fake backend's record. */
  const startedBy = async (go) => {
    const had = new Set(Object.keys(fakeDb().sessions || {}));
    const r = await go();
    const id = await until(() => Object.keys(fakeDb().sessions || {}).find((x) => !had.has(x)) || null);
    return { id, r };
  };
  const tabOf = (id) => opened.filter((o) => o.id === id);
  const sidebarNow = () => (api.test.sidebar() || {}).current || '';
  /* VS Code builds the chat sidebar's view when it is first shown. */
  const viewId = api.test.sidebar().viewId;
  const side = control.view();
  let built = false;
  control.state.handlers[`${viewId}.focus`] = () => { if (!built) { built = true; control.state.views[viewId].provider.resolveWebviewView(side); } side.show(); };

  /* A file in front, as from its title bar: Open, with no chat tab, starts a conversation in a new tab. */
  control.setConfig(PLACE, 'panel');
  control.setConfig(BUTTON, 'tab');
  control.setTabs([control.fileTab('/w/notes.txt')], 0);
  const plain = await startedBy(() => run(OPEN, vscode.Uri.file('/w/notes.txt')));
  assert.ok(plain.id, 'Open starts a conversation');
  const ordinary = fakeDb().sessions[plain.id];
  assert.notStrictEqual(ordinary.temporary, true, "Open's is an ordinary conversation");
  assert.strictEqual(tabOf(plain.id).length, 1, "Open's opens in a tab");

  /* The button, from the same title bar, with the New bar's hourglass on. */
  core.armed = true;
  core.asked.length = 0;
  const temp = await startedBy(() => run(COMMAND, vscode.Uri.file('/w/notes.txt')));
  assert.ok(temp.id, 'the button starts a conversation');
  assert.strictEqual(temp.r, true, 'and says it did');
  assert.strictEqual(fakeDb().sessions[temp.id].temporary, true, 'the engine is told it is temporary');
  assert.deepStrictEqual(tabOf(temp.id).map((o) => o.viewColumn), tabOf(plain.id).map((o) => o.viewColumn), "in a tab of the group Open's went to");
  /* The fake backend holds OpenCode's conversations alone, and Agent Tower keeps a temporary one under its agent's
     source: OpenCode's, the agent the New bar shows, which Open's conversation is in as well. */
  await until(() => core.added.some((a) => a[1] === temp.id));
  assert.deepStrictEqual(core.added.find((a) => a[1] === temp.id), [core.listed, temp.id, { by: 'source' }],
    'its source, that of the agent Open starts, registers it with Agent Tower at once');
  assert.deepStrictEqual(api.test.temporary(temp.id), { supported: true, marked: true, registered: true }, 'its tab gets the hourglass');
  assert.deepStrictEqual([core.armed, core.asked], [true, []], "the New bar's hourglass is left on, not asked for");
  core.armed = false;

  /* While Open shows the chat sidebar, the button starts its conversation there. */
  for (const [place, button] of [['sidebar', 'tab'], ['panel', 'sidebar']]) {
    control.setConfig(PLACE, place);
    control.setConfig(BUTTON, button);
    const there = await startedBy(() => run(COMMAND));
    assert.ok(there.id, `${PLACE} ${place}, ${BUTTON} ${button}: a conversation starts`);
    assert.strictEqual(fakeDb().sessions[there.id].temporary, true, `${place}/${button}: temporary`);
    assert.ok(await until(() => sidebarNow() === there.id), `${place}/${button}: in the chat sidebar`);
    assert.deepStrictEqual(tabOf(there.id), [], `${place}/${button}: and in no tab`);
    await until(() => core.added.some((a) => a[1] === there.id));
    assert.deepStrictEqual(api.test.temporary(there.id), { supported: true, marked: true, registered: true }, `${place}/${button}: registered and marked`);
  }
  control.setConfig(PLACE, 'panel');
  control.setConfig(BUTTON, 'tab');

  /* The New bar shows an agent that has no temporary conversations: the button starts one with an agent that has them
     and whose program is here, OpenCode, Claude Code's and Codex's programs not being found. */
  core.listed = newEngine.sourceOf('antigravity');
  const other = await startedBy(() => run(COMMAND));
  assert.ok(other.id, 'with Antigravity in the New bar, a conversation still starts');
  assert.strictEqual(fakeDb().sessions[other.id].temporary, true, 'a temporary one');
  await until(() => core.added.some((a) => a[1] === other.id));
  assert.deepStrictEqual(core.added.find((a) => a[1] === other.id), [SOURCE, other.id, { by: 'source' }], "OpenCode's, the agent here that has them");
  core.listed = SOURCE;
});
