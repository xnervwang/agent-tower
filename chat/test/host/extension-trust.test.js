// BSD 3-Clause License
// Copyright (c) 2026-2027, Xnerv Wang
// All rights reserved.

'use strict';
const test = require('node:test');
const assert = require('node:assert');
const fs = require('fs');
const os = require('os');
const path = require('path');
const fake = require('./fake-vscode');

const ROOT = path.join(__dirname, '..', '..');
const BACKEND = path.join(ROOT, 'test', 'vscode', 'fake-backend.js');
const { vscode, control } = fake.create();
fake.install(vscode);
vscode.workspace.isTrusted = false;
control.state.strictCommands = true;
const HOME = fs.mkdtempSync(path.join(os.tmpdir(), 'na-trust-'));
process.env.AGENT_TOWER_CHAT_HOME = HOME;
process.env.AGENT_TOWER_CHAT_TEST_BACKEND = BACKEND;
process.env.AGENT_TOWER_CHAT_TEST_CONTROL = '1';
const extension = require('../../index');
const gate = require('../../src/host/trust-gate');

const PKG = JSON.parse(fs.readFileSync(path.join(ROOT, '..', 'package.json'), 'utf8'));
/* package.json also holds Agent Tower's own commands. */
const COMMANDS = PKG.contributes.commands.map((c) => c.command).filter((c) => c.startsWith('agentTower.chat.'));
const KEYS = ['agentTower.chat.opencode.path', 'agentTower.chat.opencode.askPermissions', 'agentTower.chat.bedrock.profile', 'agentTower.chat.bedrock.region',
  'agentTower.chat.opencode.environment', 'agentTower.chat.claude.channels', 'agentTower.chat.claude.initialPermissionMode',
  'agentTower.chat.claude.processWrapper', 'agentTower.chat.codex.channels', 'agentTower.chat.antigravity.channels'];
const SESSION = 'ses_00000000000000restricted';
const loaded = (part) => Object.keys(require.cache).some((k) => k.includes(part));
const settle = (ms = 40) => new Promise((r) => setTimeout(r, ms));
const memento = (m) => ({ get: (k, d) => (m.has(k) ? m.get(k) : d), update: async (k, v) => { m.set(k, v); }, keys: () => [...m.keys()] });

/* A stand-in for Agent Tower's agentTower interface that records the sources registered with it. */
const sources = [];
const core = { version: '1.4.0',
  registerSource: (s) => { sources.push(s); return { accepted: true, code: '', reason: '', registration: { dispose() { gone.push(s.id); } } }; } };
/* The ids of the registrations given up. */
const gone = [];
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
const chatUri = (id) => vscode.Uri.from({ scheme: 'agenttowerchat-session', path: `/${id}` });

let api;
let panel;
/* A check that fails before its own deactivate() would leave OpenCode's stand-in and the timers running. */
test.after(() => extension.deactivate());

test('in Restricted Mode nothing starts: no OpenCode, no conversation, no file, no Agent Tower source', async () => {
  api = extension.activate(context, { core });
  assert.strictEqual(api.test.restricted(), true);
  assert.strictEqual(api.test.registered, undefined, 'nothing of start() ran');
  await settle();
  for (const part of ['fake-backend.js', 'src/opencode/index.js', 'src/opencode/server.js', 'src/opencode/client.js', 'src/ui/chat-panel.js', '@aws-sdk']) {
    assert.strictEqual(loaded(part), false, `${part} is not loaded`);
  }
  assert.deepStrictEqual(fs.readdirSync(HOME), [], 'nothing is written: no plugin, no plans, no locks, no window state');
  assert.deepStrictEqual(sources, [], 'nothing is registered with Agent Tower');
  assert.strictEqual(control.state.context['agentTower.chat.agentTower'], undefined);
  assert.ok(control.state.log.some((l) => /Restricted Mode: nothing starts until this workspace is trusted/.test(l)));

  /* Every command is there, and says what to do instead of doing it. */
  for (const id of COMMANDS) assert.ok(control.state.handlers[id], `${id} answers`);
  control.state.answers.push(['do nothing in Restricted Mode', 'Manage Workspace Trust']);
  for (const id of ['agentTower.chat.newConversation', 'agentTower.chat.testConnection', 'agentTower.chat.chooseModel', 'agentTower.chat.showMcpServers']) {
    const before = control.state.said.length;
    assert.strictEqual(await control.state.handlers[id](), false, id);
    const said = control.state.said.slice(before);
    assert.strictEqual(said.length, 1, id);
    assert.strictEqual(said[0].message, gate.TEXT);
    assert.deepStrictEqual(said[0].buttons, ['Manage Workspace Trust']);
  }
  assert.strictEqual(await control.state.handlers['agentTower.chat.openConversation'](SESSION), false);
  await settle();
  assert.ok(control.state.commands.some((c) => c[0] === 'workbench.trust.manage'), 'the button opens Manage Workspace Trust');
  assert.ok(!control.state.commands.some((c) => c[0] === 'vscode.openWith'), 'no chat tab is opened');
  assert.deepStrictEqual(fs.readdirSync(HOME), [], 'still nothing written');
  for (const part of ['fake-backend.js', 'src/opencode/index.js']) assert.strictEqual(loaded(part), false, `${part} is still not loaded`);

  /* No view of its own: Agent Tower's session list says that some agents start only in a trusted workspace. */
  assert.deepStrictEqual(Object.keys(control.state.trees), []);
  assert.deepStrictEqual(Object.keys(control.state.treeProviders || {}), []);

  /* A chat tab VS Code restores shows the Restricted Mode page with the button, and nothing else. */
  const editor = control.state.editors['agentTower.chat.chat'];
  assert.ok(editor, 'the chat editor is registered');
  assert.strictEqual(editor.opts.supportsMultipleEditorsPerDocument, false);
  assert.deepStrictEqual(editor.opts.webviewOptions, { retainContextWhenHidden: true, enableFindWidget: true }, 'VS Code\'s find box stays on for the chat tabs, for a page with no find bar of its own; every agent\'s page opens its own Find in session bar in its place');
  panel = control.panel();
  await editor.provider.resolveCustomEditor(editor.provider.openCustomDocument(chatUri(SESSION)), panel);
  assert.match(panel.webview.html, /Agent Tower's chat pages and their commands do nothing in Restricted Mode\. They start when you trust this workspace\./);
  assert.match(panel.webview.html, /<button id="manage" type="button">Manage Workspace Trust<\/button>/);
  const nonce = /script-src 'nonce-([^']+)'/.exec(panel.webview.html);
  assert.ok(nonce, 'scripts only with the nonce');
  assert.match(panel.webview.html, /Content-Security-Policy" content="default-src 'none'; style-src 'unsafe-inline'; script-src 'nonce-/);
  assert.strictEqual((panel.webview.html.match(/<script/g) || []).length, 1);
  assert.ok(panel.webview.html.includes(`<script nonce="${nonce[1]}">`));
  assert.deepStrictEqual(panel.webview.options, { enableScripts: true });
  /* Its button opens Manage Workspace Trust. */
  const asked = control.state.commands.length;
  panel.fromPage({ type: 'manageTrust' });
  panel.fromPage({ type: 'somethingElse' });
  await settle();
  assert.deepStrictEqual(control.state.commands.slice(asked).map((c) => c[0]), ['workbench.trust.manage']);
  assert.strictEqual(api.test.waitingTabs(), 1);
  assert.deepStrictEqual(fs.readdirSync(HOME), []);
  assert.strictEqual(loaded('fake-backend.js'), false);
});

test('once trust is granted it starts without a reload, and the chat tab already open gets its conversation', async () => {
  /* The fake backend already keeps the conversation that the restored tab names. */
  fs.writeFileSync(path.join(HOME, 'fake-backend.json'), JSON.stringify({ sessions: { [SESSION]: {
    id: SESSION, title: 'Kept from before', cwd: HOME, lastActiveAt: Date.now(), lastUserAt: 0, lastReplyAt: 0, model: 'fake/fake-small', events: [] } } }));
  control.grantTrust();
  assert.strictEqual(api.test.restricted(), false);
  assert.ok(api.test.registered, "start() ran and gave the tests' handle its members");
  for (const id of COMMANDS) assert.ok(control.state.unregistered.includes(id), `the stand-in for ${id} is gone`);
  for (const id of COMMANDS) assert.strictEqual(control.state.live.get(id), 1, `${id} is registered once`);
  assert.deepStrictEqual(Object.keys(control.state.trees), [], 'and still no tree view');
  assert.ok(fs.existsSync(path.join(HOME, 'opencode-plugin', 'agent-work-plan', 'index.js')), 'the work plan plugin is copied now');
  await api.test.registered;
  assert.deepStrictEqual(sources.map((s) => s.id).slice(1), ['claude-code', 'codex', 'antigravity'],
    'Agent Tower now has the OpenCode source, then the Claude Code, Codex and Antigravity ones');
  assert.strictEqual(sources[0], api.test.source);
  /* The window tests give the Claude Code and Codex ids up for their stand-ins, and take them back. */
  const engines = api.test.engineSources;
  assert.equal(engines.dispose(), true);
  assert.deepStrictEqual(gone, ['claude-code', 'codex', 'antigravity'], 'disposing gives up their ids');
  assert.equal(engines.dispose(), true, 'twice does nothing more');
  assert.deepStrictEqual(gone, ['claude-code', 'codex', 'antigravity']);
  assert.equal(engines.start(), true);
  assert.deepStrictEqual(sources.map((s) => s.id).slice(4), ['claude-code', 'codex', 'antigravity'], 'and starting registers them again');
  assert.equal(engines.start(), true, 'once');
  assert.equal(sources.length, 7);
  /* And the OpenCode source, for the stand-in OpenCode source of Agent Tower's own tests. */
  const own = api.test.openCodeSource;
  assert.equal(own.dispose(), true);
  assert.deepStrictEqual(gone.slice(3), [sources[0].id], 'disposing gives up the OpenCode id');
  assert.equal(own.dispose(), true);
  assert.equal(gone.length, 4, 'twice does nothing more');
  assert.equal(own.start(), true);
  assert.deepStrictEqual([sources.length, sources[7]], [8, api.test.source], 'starting registers the same source again');
  assert.equal(own.start(), true);
  assert.equal(sources.length, 8, 'once');

  /* The tab that showed the Restricted Mode page now shows the chat page of its conversation. */
  /* The page is built once the conversation has opened, which takes longer while many tests run at once. */
  for (let i = 0; i < 50 && !/media\/chat\.js/.test(panel.webview.html); i++) await settle(100);
  assert.strictEqual(api.test.waitingTabs(), 0);
  assert.match(panel.webview.html, /media\/chat\.js/, 'the chat page is in the tab');
  assert.strictEqual(panel.webview.options.enableScripts, true);
  const asked = control.state.commands.length;
  panel.fromPage({ type: 'manageTrust' });
  await settle();
  assert.ok(!control.state.commands.slice(asked).some((c) => c[0] === 'workbench.trust.manage'), 'the Restricted Mode page no longer listens');
  assert.ok(api.test.conversations().some((c) => c.sessionId === SESSION || c.id === SESSION), 'the conversation is open in this window');

  /* The commands are the real ones: a new conversation is made and opened. */
  const opened = [];
  control.state.handlers['vscode.openWith'] = (uri) => opened.push(uri.toString());
  await control.state.handlers['agentTower.chat.newConversation']();
  assert.strictEqual(opened.length, 1);
  assert.match(opened[0], /^agenttowerchat-session:\/ses_[0-9a-f]+\/New(%20| )conversation$/, 'a new conversation\'s resource ends in New conversation until it has a title');
  assert.ok(loaded('fake-backend.js'), 'the backend starts on first use');

  /* A second grant (VS Code fires it once, but) changes nothing. */
  assert.doesNotThrow(() => control.grantTrust());
  extension.deactivate();
});

test('package.json: the settings that decide how an agent is started are read from user or remote machine settings only', () => {
  const props = PKG.contributes.configuration.properties;
  for (const k of KEYS) assert.strictEqual(props[k].scope, 'machine', k);
  for (const [k, v] of Object.entries(props)) if (!KEYS.includes(k)) assert.notStrictEqual(v.scope, 'machine', `${k} keeps its scope`);
  for (const a of ['claude', 'codex', 'antigravity', 'openCode']) {
    for (const part of ['Model', 'Effort']) assert.strictEqual(props[`agentTower.chat.${a}NewConversation${part}`].scope, undefined, `the ${part.toLowerCase()} of new ${a} conversations may still be set per workspace`);
  }
  const ut = PKG.capabilities.untrustedWorkspaces;
  assert.strictEqual(ut.supported, 'limited');
  assert.deepStrictEqual(ut.restrictedConfigurations, KEYS);
});

test('package.json: the commands are hidden in Restricted Mode', () => {
  const c = PKG.contributes;
  const titleButton = c.menus['editor/title'].find((m) => m.command === 'agentTower.chat.openLastConversation');
  assert.deepStrictEqual(titleButton, { command: 'agentTower.chat.openLastConversation',
    when: "isWorkspaceTrusted && config.agentTower.chat.tabBarButton != 'sidebar' && config.agentTower.chat.tabBarButton != 'off'", group: 'navigation@0.5' },
  'every editor has the Open button once the workspace is trusted, unless agentTower.chat.tabBarButton gives the button to the sidebar or turns it off');
  const sidebarButton = c.menus['editor/title'].find((m) => m.command === 'agentTower.chat.openSidebar');
  assert.deepStrictEqual(sidebarButton, { command: 'agentTower.chat.openSidebar', when: "isWorkspaceTrusted && config.agentTower.chat.tabBarButton == 'sidebar'", group: 'navigation@0.5' },
    'with the setting at sidebar the same place has the button that opens the chat sidebar');
  const graphButton = c.menus['editor/title'].find((m) => m.command === 'agentTower.openDependencyGraph');
  assert.deepStrictEqual(graphButton, { command: 'agentTower.openDependencyGraph', when: "isWorkspaceTrusted && config.agentTower.chat.tabBarButton != 'off'", group: '1_agentTower.views@1' },
    'every editor\'s title bar menu also has the dependency graph once the workspace is trusted, with either Open button, unless agentTower.chat.tabBarButton turns them off');
  const codexButtons = c.menus['editor/title'].filter((m) => ['agentTower.chat.newCodexConversation', 'agentTower.chat.tabBarOpenCodexSidebar'].includes(m.command));
  assert.ok(codexButtons.length === 2 && [titleButton, sidebarButton, ...codexButtons].every((m) => m.group.startsWith('navigation@')) && !graphButton.group.startsWith('navigation'),
    'the Open button and Codex\'s button are buttons of the bar, the dependency graph is in its "..." menu');
  const graphCommand = c.commands.find((x) => x.command === 'agentTower.openDependencyGraph');
  assert.deepStrictEqual([graphCommand.icon, graphCommand.title], ['$(type-hierarchy)', 'Agent Tower: Show Conversation Dependencies'],
    'its icon is the one of the Conversations list\'s button, and its tooltip the command\'s title');
  assert.deepStrictEqual(c.configuration.properties['agentTower.chat.tabBarButton'].enum, ['tab', 'sidebar', 'off']);
  for (const id of COMMANDS) {
    const entry = c.menus.commandPalette.find((e) => e.command === id);
    assert.ok(entry, `${id} has a Command Palette entry`);
    assert.ok(entry.when === 'false' || /\bisWorkspaceTrusted$/.test(entry.when), `${id}: ${entry.when}`);
  }
});

test('the Restricted Mode page loads nothing, and each page has its own nonce', () => {
  const html = gate.page();
  assert.doesNotMatch(html, /\bsrc=|https?:|command:/);
  assert.match(html, />Manage Workspace Trust</);
  assert.notStrictEqual(/nonce-([^']+)/.exec(gate.page())[1], /nonce-([^']+)/.exec(html)[1]);
});
