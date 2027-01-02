// BSD 3-Clause License
// Copyright (c) 2026-2027, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * Codex's commands, keys and settings around its panel (src/host/codex-cmds.js), as Codex's own extension has them:
 * New Chat in ChatGPT Sidebar, Open Codex and Open Codex Sidebar by agentTower.chat.tabBarButton, Ctrl+N in a
 * Codex tab's message box, Add File to Codex Chat on a file tab, Implement with Codex (or Claude Code, or OpenCode) over
 * TODO comments, the three
 * Enter behaviors, openOnStartup, the chat tabs reopened after VS Code dropped them, Persistent mode's Sleeping and the
 * sidebar's home page; and the package.json entries that hold them.
 */
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const os = require('os');
const path = require('path');
const cmds = require('../../src/host/codex-cmds');
const page = require('../../media/codex-cmds');
const { followUpModeOf, codexSettings } = require('../../src/host/codex-settings');
const { createTabRecord } = require('../../src/host/tab-record');
const { createHistoryList } = require('../../src/host/history-list');
const sidebarMod = require('../../src/host/chat-sidebar');
/* Where a file is in the order the chat page loads its files (src/ui/page-files.js). */
const { at: pageAt } = require('../ui/page-order');
const chatText = require('../ui/page-text');

const ROOT = path.join(__dirname, '..', '..');
const PKG = JSON.parse(fs.readFileSync(path.join(ROOT, '..', 'package.json'), 'utf8'));
const settle = (ms = 10) => new Promise((r) => setTimeout(r, ms));

class Emitter {
  constructor() { this.fns = new Set(); this.event = (fn) => { this.fns.add(fn); return { dispose: () => this.fns.delete(fn) }; }; }
  fire(v) { for (const fn of [...this.fns]) fn(v); }
  dispose() { this.fns.clear(); }
}

/* A VS Code with what the module uses; `config` holds the agentTower.chat settings by key, `own` those the user set. */
function fakeVscode({ config = {}, own = null } = {}) {
  const st = { commands: {}, context: {}, lenses: [], config, tabs: new Emitter(), conf: new Emitter(), trust: new Emitter(), exts: new Emitter(), activeTab: undefined, executed: [] };
  const vscode = {
    EventEmitter: Emitter,
    Uri: { file: (p) => ({ fsPath: p }) },
    CodeLens: class { constructor(range, command) { this.range = range; this.command = command; } },
    Range: class { constructor(a, b) { this.start = a; this.end = b; } },
    commands: {
      registerCommand: (id, fn) => { st.commands[id] = fn; return { dispose: () => { delete st.commands[id]; } }; },
      executeCommand: async (id, ...a) => { st.executed.push([id, ...a]); if (id === 'setContext') st.context[a[0]] = a[1]; return st.commands[id] ? st.commands[id](...a) : undefined; },
    },
    languages: { registerCodeLensProvider: (sel, p) => { st.lenses.push({ sel, p }); return { dispose() {} }; } },
    extensions: { onDidChange: st.exts.event },
    window: { tabGroups: { get activeTabGroup() { return { activeTab: st.activeTab }; }, onDidChangeTabs: st.tabs.event }, activeTextEditor: undefined },
    workspace: {
      isTrusted: true,
      getConfiguration: () => ({
        get: (k, d) => (k in st.config ? st.config[k] : d),
        ...(own ? { inspect: (k) => ({ globalValue: own[k] }) } : {}),
      }),
      getWorkspaceFolder: (uri) => ({ uri: { fsPath: path.dirname(uri.fsPath) } }),
      onDidChangeConfiguration: st.conf.event,
      onDidGrantWorkspaceTrust: st.trust.event,
    },
  };
  return { vscode, st };
}

function make({ config, own, found = true, sidebarShows = '', engines = {}, newEngine = '', log = () => {}, lookProgram, lensReady } = {}) {
  const { vscode, st } = fakeVscode({ config, own });
  const made = [], delivered = [], composed = [], shown = [], inSidebar = [], closed = [];
  const open = new Set();
  const opened = new Emitter();
  const look = new Emitter();
  let current = sidebarShows;
  const sidebar = { current: () => current, show: async () => { shown.push(current); }, onDidChangeLook: look.event, set: (id) => { current = id; look.fire(); },
    open: async (id) => { inSidebar.push(id); current = id; look.fire(); return true; },
    close: () => { if (!current) return false; closed.push(current); current = ''; look.fire(); return true; } };
  let n = 0;
  const c = cmds.createCodexCmds({
    vscode, log, sidebar,
    ...(newEngine ? { newEngine: () => newEngine } : {}),
    newConversationId: async (o) => { made.push(o); const id = `new-${++n}`; engines[id] = o.engine || 'opencode'; return id; },
    manager: { has: (id) => open.has(id), onDidChange: opened.event },
    deliver: (id, text, extra) => delivered.push(extra === undefined ? [id, text] : [id, text, extra]),
    toFrontChat: async (fn) => { fn({ compose: (o) => composed.push(o) }); return true; },
    refsOfFiles: (paths) => ({ refs: paths.map((p) => ({ token: `@${path.basename(p)}`, path: p })), note: '' }),
    isChatTab: (t) => !!t && t.chat === true,
    sessionOfUri: (u) => u.id,
    engineOf: (id) => engines[id] || 'opencode',
    codexFound: () => found,
    ...(lookProgram ? { lookProgram } : {}),
    ...(lensReady ? { lensReady } : {}),
  });
  const openNow = (id) => { open.add(id); opened.fire(); };
  return { c, st, vscode, made, delivered, composed, shown, inSidebar, closed, sidebar, openNow, engines };
}

test('the TODO comments Codex\'s extension finds: line comments of four kinds and block comments, outside strings', () => {
  const text = [
    '// TODO: parse the header',
    'x = "// TODO not this one"',
    '# todo- handle tabs',
    '-- TODO read the rows',
    '/* TODO close the file */',
    '/**',
    ' * TODO: a JSDoc one',
    ' */',
    '// TODOS are not TODO comments',
    'const s = `# TODO inside a template`;',
    '// a TODO later in the line is not one',
  ].join('\n');
  const got = cmds.todoComments(text);
  assert.deepEqual(got.map((x) => x.body), ['parse the header', 'handle tabs', 'read the rows', 'close the file', 'a JSDoc one']);
  assert.equal(got[0].index, 0);
  assert.equal(text.slice(got[2].index, got[2].index + 2), '--');
});

test('Implement with Codex sends Codex\'s own request, word for word', () => {
  assert.equal(cmds.todoPrompt({ file: '/w/a.py', line: 3, comment: '  parse it  ' }), `Please implement the code as described by the comment on /w/a.py:3

The comment is:
parse it

Replace the comment with your implementation.
Optimize for speed. Don't over-explore or over-check your work other than what is absolutely necessary to implement the comment.
Once you are done, remove the comment.`);
});

test('the CodeLens is over each TODO comment while Codex is found, the setting on and the workspace trusted', async () => {
  const { c, st } = make({ found: true });
  assert.equal(st.lenses.length, 1);
  assert.deepEqual(st.lenses[0].sel, { scheme: 'file' });
  const p = st.lenses[0].p;
  const text = 'a = 1\n  // TODO: make it two\n';
  const doc = { uri: { scheme: 'file', fsPath: '/w/a.js' }, getText: () => text, positionAt: (i) => ({ line: text.slice(0, i).split('\n').length - 1, character: i - text.lastIndexOf('\n', i - 1) - 1 }) };
  const got = p.provideCodeLenses(doc, { isCancellationRequested: false });
  assert.equal(got.length, 1);
  assert.equal(got[0].command.title, 'Implement with Codex');
  assert.equal(got[0].command.command, 'agentTower.chat.implementTodo');
  assert.deepEqual(got[0].command.arguments, [{ fileName: '/w/a.js', cwd: '/w', line: 2, comment: 'make it two', engine: 'codex' }]);
  st.config.commentCodeLens = 'off';
  assert.deepEqual(p.provideCodeLenses(doc), [], 'the setting turns it off');
  st.config.commentCodeLens = 'codex';
  assert.equal(p.provideCodeLenses({ ...doc, uri: { scheme: 'untitled', fsPath: '/w/a.js' } }).length, 0, 'only files');
  c.dispose();
  const off = make({ found: null });
  assert.deepEqual(off.st.lenses[0].p.provideCodeLenses(doc), [], 'not before Codex is found');
  off.c.dispose();
});

test('the CodeLens is over a TODO comment of a file of any length, as Codex\'s extension scans the whole file', () => {
  const { c, st } = make({ found: true });
  const big = `${'x'.repeat(2000001)}\n// TODO: x`;
  const doc = { uri: { scheme: 'file', fsPath: '/w/big.js' }, getText: () => big, positionAt: (i) => ({ line: big.slice(0, i).split('\n').length - 1, character: 0 }) };
  const got = st.lenses[0].p.provideCodeLenses(doc, { isCancellationRequested: false });
  assert.deepEqual(got.map((l) => [l.command.command, l.command.arguments[0].line, l.command.arguments[0].comment]), [['agentTower.chat.implementTodo', 2, 'x']]);
  c.dispose();
});

/* A file with one TODO comment; `reads` counts how often the lens provider reads its text. */
function todoDoc(text = 'a = 1\n  // TODO: make it two\n') {
  const doc = { uri: { scheme: 'file', fsPath: '/w/a.js' }, reads: 0,
    getText() { doc.reads++; return text; },
    positionAt: (i) => ({ line: text.slice(0, i).split('\n').length - 1, character: 0 }) };
  return doc;
}

test('agentTower.chat.commentCodeLens picks the agent of the link over TODO comments, Codex unless it is set, and the link names it', async () => {
  const looked = [];
  const { c, st } = make({ config: {}, lookProgram: async (engine) => { looked.push(engine); return true; } });
  const p = st.lenses[0].p;
  const doc = todoDoc();
  const titles = () => p.provideCodeLenses(doc, { isCancellationRequested: false }).map((l) => l.command.title);
  assert.deepEqual(titles(), ['Implement with Codex'], 'unset, the link is Codex\'s, as before the setting picked an agent');
  for (const [value, title] of [['claude', 'Implement with Claude Code'], ['opencode', 'Implement with OpenCode'], ['codex', 'Implement with Codex']]) {
    st.config.commentCodeLens = value;
    st.conf.fire({ affectsConfiguration: (k) => k === 'agentTower.chat.commentCodeLens' });
    titles();
    await settle();
    const got = p.provideCodeLenses(doc, { isCancellationRequested: false });
    assert.deepEqual(got.map((l) => l.command.title), [title], value);
    assert.equal(got[0].command.arguments[0].engine, value, 'the click starts the agent the link names');
  }
  for (const value of ['off', 'Claude', true, '']) {
    st.config.commentCodeLens = value;
    assert.deepEqual(titles(), [], `${JSON.stringify(value)} shows none`);
  }
  assert.deepEqual(looked, ['claude', 'opencode'], 'the programs of Claude Code and OpenCode are looked for when their link is first needed; Codex\'s is already known to the window');
  assert.deepEqual(cmds.LENS_AGENTS, { claude: 'Claude Code', codex: 'Codex', opencode: 'OpenCode' });
  assert.equal(cmds.lensTitle('opencode'), 'Implement with OpenCode');
  assert.equal(st.lenses.length, 1, 'one provider whatever the setting picks');
  c.dispose();
});

test('the link over TODO comments shows only once the picked agent\'s program is found, and the file is not read until then', async () => {
  const answers = { claude: false, opencode: null };
  let asks = 0;
  const { c, st } = make({ config: { commentCodeLens: 'claude' }, lookProgram: async (engine) => { asks++; return answers[engine]; } });
  const p = st.lenses[0].p;
  const doc = todoDoc();
  let changes = 0;
  p.onDidChangeCodeLenses(() => { changes++; });
  assert.deepEqual(p.provideCodeLenses(doc), [], 'none while it is looked for');
  await settle();
  assert.deepEqual(p.provideCodeLenses(doc), [], 'none while Claude Code\'s program is not found');
  for (let i = 0; i < 5; i++) p.provideCodeLenses(doc);
  assert.equal(asks, 1, 'looked for once, not each time VS Code asks for the lenses');
  assert.equal(doc.reads, 0, 'the file is not read while no lens can show');
  assert.equal(changes, 0, 'a program not found changes nothing');
  /* Claude Code has been installed since: a change to its channels or to the window's extensions makes the provider
     look for it again. */
  answers.claude = true;
  st.exts.fire();
  assert.equal(changes, 1, 'the lenses are asked for again');
  assert.deepEqual(p.provideCodeLenses(doc), []);
  await settle();
  assert.equal(changes, 2, 'and once more when the program is found');
  assert.deepEqual(p.provideCodeLenses(doc).map((l) => l.command.title), ['Implement with Claude Code']);
  answers.claude = false;
  st.conf.fire({ affectsConfiguration: (k) => k === 'agentTower.chat.claude.channels' });
  p.provideCodeLenses(doc);
  await settle();
  assert.deepEqual(p.provideCodeLenses(doc), [], 'its channels were changed to name no program');
  st.config.commentCodeLens = 'opencode';
  st.conf.fire({ affectsConfiguration: (k) => k === 'agentTower.chat.commentCodeLens' });
  p.provideCodeLenses(doc);
  await settle();
  assert.deepEqual(p.provideCodeLenses(doc), [], 'none while it is unknown whether OpenCode is installed');
  answers.opencode = true;
  c.lookAgain();
  p.provideCodeLenses(doc);
  await settle();
  assert.deepEqual(p.provideCodeLenses(doc).map((l) => l.command.title), ['Implement with OpenCode'], 'found after a download (lookAgain)');
  st.config.commentCodeLens = 'codex';
  c.dispose();
  const none = make({ found: false, config: { commentCodeLens: 'codex' } });
  const d2 = todoDoc();
  assert.deepEqual(none.st.lenses[0].p.provideCodeLenses(d2), [], 'none while Codex is not found');
  assert.equal(d2.reads, 0);
  none.c.dispose();
  const off = make({ config: { commentCodeLens: 'off' } });
  const d3 = todoDoc();
  assert.deepEqual(off.st.lenses[0].p.provideCodeLenses(d3), []);
  assert.equal(d3.reads, 0, 'off, no file is read');
  off.c.dispose();
});

test('the link over TODO comments waits for the setting it replaces to be carried over', async () => {
  let carried;
  const ready = new Promise((r) => { carried = r; });
  const { c, st } = make({ config: {}, lensReady: ready });
  const p = st.lenses[0].p;
  let changes = 0;
  p.onDidChangeCodeLenses(() => { changes++; });
  const doc = todoDoc();
  assert.deepEqual(p.provideCodeLenses(doc), [], 'none before the old setting\'s value is in the new one');
  st.config.commentCodeLens = 'off';
  carried();
  await settle();
  assert.equal(changes, 1, 'the lenses are asked for again once it is carried over');
  assert.deepEqual(p.provideCodeLenses(doc), [], 'and follow the value carried over');
  st.config.commentCodeLens = 'codex';
  assert.equal(p.provideCodeLenses(doc).length, 1);
  c.dispose();
});

test('Implement with Claude Code and with OpenCode start that agent\'s conversation in the sidebar with Codex\'s request', async () => {
  for (const engine of ['claude', 'opencode']) {
    const logged = [];
    const { c, st, vscode, made, delivered, openNow } = make({ log: (l) => logged.push(l) });
    vscode.workspace.getWorkspaceFolder = (uri) => (uri.fsPath.startsWith('/w/') ? { uri: { fsPath: '/w' } } : undefined);
    const run = st.commands['agentTower.chat.implementTodo']({ fileName: '/w/a.js', line: 2, comment: 'make it two', engine });
    await settle();
    assert.deepEqual(made, [{ engine, where: 'sidebar', folder: '/w' }], `${engine}: in the folder of the comment's file, with no Codex threadSource`);
    openNow('new-1');
    assert.equal(await run, true);
    assert.deepEqual(delivered, [['new-1', cmds.todoPrompt({ file: '/w/a.js', line: 2, comment: 'make it two' })]], `${engine}: Codex's request, word for word, with nothing for Codex's turnTrigger`);
    assert.equal(await st.commands['agentTower.chat.implementTodo']({ fileName: '/elsewhere/b.py', line: 1, comment: 'x', engine }), false);
    assert.deepEqual(logged.filter((l) => /no project root/.test(l)), [`${cmds.lensTitle(engine)}: no project root found for /elsewhere/b.py`]);
    c.dispose();
  }
});

test('Open Codex Command Menu opens VS Code\'s command palette, as Codex\'s own command does', async () => {
  const { c, st } = make();
  assert.equal(typeof st.commands['agentTower.chat.openCodexCommandMenu'], 'function');
  await st.commands['agentTower.chat.openCodexCommandMenu']();
  assert.deepEqual(st.executed.filter((x) => x[0] === 'workbench.action.showCommands'), [['workbench.action.showCommands']]);
  c.dispose();
});

test('Implement with Codex starts a Codex conversation in the sidebar and sends the request once it is open', async () => {
  const { c, st, made, delivered, openNow } = make();
  const run = st.commands['agentTower.chat.implementTodo']({ fileName: '/w/a.js', line: 2, comment: 'make it two' });
  await settle();
  assert.deepEqual(made, [{ engine: 'codex', where: 'sidebar', folder: '/w', threadSource: 'implement_todo' }],
    'in the workspace folder of the comment\'s file, from implement_todo as Codex\'s own command starts it');
  assert.deepEqual(delivered, [], 'not before it is open');
  openNow('new-1');
  assert.equal(await run, true);
  assert.equal(delivered.length, 1);
  assert.equal(delivered[0][0], 'new-1');
  assert.match(delivered[0][1], /^Please implement the code as described by the comment on \/w\/a\.js:2\n/);
  assert.deepEqual(delivered[0][2], { turnTrigger: 'implement_todo' }, 'its first turn is started by implement_todo');
  assert.equal(await st.commands['agentTower.chat.implementTodo']({}), false, 'nothing to implement');
  c.dispose();
});

test('Implement with Codex in a workspace of several folders starts in the folder of the comment\'s file, as Codex\'s own command does', async () => {
  const logged = [];
  const { c, st, vscode, made } = make({ log: (l) => logged.push(l) });
  const folders = ['/repo/app', '/repo/lib'];
  vscode.workspace.getWorkspaceFolder = (uri) => { const f = folders.find((d) => uri.fsPath.startsWith(`${d}/`)); return f ? { uri: { fsPath: f } } : undefined; };
  st.commands['agentTower.chat.implementTodo']({ fileName: '/repo/lib/sum.js', line: 3, comment: 'add them', cwd: '/repo/app' });
  const none = st.commands['agentTower.chat.implementTodo']({ fileName: '/elsewhere/notes.py', line: 1, comment: 'tidy up', cwd: null });
  await settle();
  assert.deepEqual(made, [{ engine: 'codex', where: 'sidebar', folder: '/repo/lib', threadSource: 'implement_todo' }],
    'the folder the file is in when the lens is clicked; a file in none starts no conversation, as with Codex\'s own command');
  assert.equal(await none, false);
  assert.deepEqual(logged.filter((l) => /no project root found/.test(l)), ['Implement with Codex: no project root found for /elsewhere/notes.py'], 'the output channel says why');
  const index = fs.readFileSync(path.join(ROOT, 'index.js'), 'utf8');
  assert.match(index, /async function newConversationId\(\{ temporary: temp = false, engine: asked = '', where = 'tab', folder: inFolder = '', model: pickedModel = '', effort: pickedEffort = '',\s+threadSource = '', channel = '', standby = false, title: givenTitle = '', waits = false, viewColumn = 0, replaces = '', user = false, keepsOwn = false, background = false, unshown = false, goal = false,\s+asTemporary = false \} = \{\}\) \{/);
  assert.match(index, /if \(threadSource\) opts\.threadSource = String\(threadSource\);/, 'a threadSource asked for goes to the engine with the new conversation');
  assert.match(index, /backend\.createSession\(inFolder \|\| newFolder\(engine, vscode\.workspace\.workspaceFolders, os\.homedir\(\)\), opts\)/, 'index.js starts the conversation there');
  c.dispose();
});

test('New Chat in ChatGPT Sidebar, Open Codex by the tab bar setting, and Open Codex Sidebar', async () => {
  const { c, st, made, shown, inSidebar, sidebar, engines } = make();
  /* New Conversation starts another agent: a Codex conversation that waits for its first message, with no thread, is
     made for the sidebar and shown there. */
  const waiting = { engine: 'codex', where: 'none', waits: true };
  assert.equal(await st.commands['agentTower.chat.newCodexConversationInSidebar'](), true);
  assert.deepEqual([made.pop(), inSidebar.pop()], [waiting, 'new-1']);
  assert.equal(await st.commands['agentTower.chat.openCodex'](), true);
  assert.deepEqual(made.pop(), { engine: 'codex', where: 'tab', waits: true }, 'tab bar button tab: a tab, with one that waits for its first message');
  st.config.tabBarButton = 'sidebar';
  await st.commands['agentTower.chat.openCodex']();
  assert.deepEqual([made.pop(), inSidebar.pop()], [waiting, 'new-3'], 'sidebar: the sidebar');
  engines['ses-oc'] = 'opencode';
  sidebar.set('ses-oc');
  await st.commands['agentTower.chat.openCodexSidebar']();
  assert.deepEqual([made.pop(), inSidebar.pop()], [waiting, 'new-4'], 'the sidebar holds no Codex conversation: one that waits is shown there');
  engines['ses-cx'] = 'codex';
  sidebar.set('ses-cx');
  await st.commands['agentTower.chat.openCodexSidebar']();
  assert.equal(made.length, 0, 'it holds one: no new one');
  assert.deepEqual(shown, ['ses-cx'], 'the sidebar is shown with it');
  /* The title bar's Codex button does as Open Codex Sidebar. */
  sidebar.set('ses-oc');
  await st.commands['agentTower.chat.tabBarOpenCodexSidebar']();
  assert.deepEqual([made.pop(), inSidebar.pop()], [waiting, 'new-5'], 'the button, with no Codex conversation in the sidebar: one that waits is shown there');
  sidebar.set('ses-cx');
  await st.commands['agentTower.chat.tabBarOpenCodexSidebar']();
  assert.deepEqual([made.length, shown], [0, ['ses-cx', 'ses-cx']], 'and with one there, the sidebar with it');
  c.dispose();
});

test('with New Conversation starting Codex, New Chat in ChatGPT Sidebar and Open Codex Sidebar show the sidebar\'s empty view', async () => {
  const { c, st, made, shown, closed, sidebar, engines } = make({ newEngine: 'codex' });
  engines['ses-oc'] = 'opencode';
  sidebar.set('ses-oc');
  assert.equal(await st.commands['agentTower.chat.openCodexSidebar'](), true);
  assert.deepEqual([made, closed, shown], [[], ['ses-oc'], ['']], 'the conversation it held is let go and the view shown: its empty view is a Codex page with no thread');
  engines['ses-cx'] = 'codex';
  sidebar.set('ses-cx');
  assert.equal(await st.commands['agentTower.chat.newCodexConversationInSidebar'](), true);
  assert.deepEqual([made, closed, shown], [[], ['ses-oc', 'ses-cx'], ['', '']], 'New Chat lets go of a Codex conversation too');
  c.dispose();
});

test('the context keys of Ctrl+N: a Codex tab in front, its message box focused, a Codex conversation in the sidebar', async () => {
  const { c, st, sidebar, engines } = make();
  await settle();
  assert.equal(st.context['agentTower.chat.codexTabInFront'], false);
  assert.equal(st.context['agentTower.chat.codexComposerFocus'], false);
  assert.equal(st.context['agentTower.chat.sidebarCodex'], false);
  engines['ses-cx'] = 'codex';
  engines['ses-oc'] = 'opencode';
  st.activeTab = { chat: true, input: { uri: { id: 'ses-cx' } } };
  st.tabs.fire();
  await settle();
  assert.equal(st.context['agentTower.chat.codexTabInFront'], true);
  st.activeTab = { chat: true, input: { uri: { id: 'ses-oc' } } };
  st.tabs.fire();
  await settle();
  assert.equal(st.context['agentTower.chat.codexTabInFront'], false, 'an OpenCode tab');
  sidebar.set('ses-cx');
  await settle();
  assert.equal(st.context['agentTower.chat.sidebarCodex'], true);

  const posted = [];
  const composerMsgs = [];
  const composer = { onMessage: (m) => { composerMsgs.push(m.type); return true; }, pageCommands: () => ['x'], dispose() { composerMsgs.push('disposed'); } };
  const tab = c.page(composer, { panel: { inSidebar: false, active: true }, post: (m) => posted.push(m) });
  const side = c.page(null, { panel: { inSidebar: true, active: true }, post: () => {} });
  assert.deepEqual(tab.pageCommands(), ['x'], 'the composer part still answers');
  side.onMessage({ type: 'codexComposerFocus', on: true });
  await settle();
  assert.equal(st.context['agentTower.chat.codexComposerFocus'], false, 'the sidebar\'s box does not count');
  tab.onMessage({ type: 'codexComposerFocus', on: true });
  await settle();
  assert.equal(st.context['agentTower.chat.codexComposerFocus'], true);
  tab.onMessage({ type: 'codexSkills' });
  assert.deepEqual(composerMsgs, ['codexSkills'], 'other messages go to the composer part');
  tab.dispose();
  await settle();
  assert.equal(st.context['agentTower.chat.codexComposerFocus'], false, 'a page that goes lets the focus go');
  assert.deepEqual(composerMsgs, ['codexSkills', 'disposed']);
  c.dispose();
});

test('the page hears the Enter behavior when it loads and again when a setting changes', async () => {
  const { c, st } = make({ config: { useCtrlEnterToSend: true } });
  const posted = [];
  const p = c.page(null, { panel: { inSidebar: false, active: true }, post: (m) => posted.push(m) });
  p.onMessage({ type: 'codexCmdsReady' });
  assert.deepEqual(posted.find((m) => m.type === 'codexEnter'), { type: 'codexEnter', behavior: 'cmdAlways', followUp: 'queue' }, 'unset, the Ctrl+Enter setting of every page');
  st.config.useCtrlEnterToSend = false;
  st.conf.fire({ affectsConfiguration: (k) => k === 'agentTower.chat.useCtrlEnterToSend' });
  assert.deepEqual(posted.pop(), { type: 'codexEnter', behavior: 'enter', followUp: 'queue' });
  p.dispose();
  c.dispose();
});

test('enterBehavior: Codex\'s setting once the user set it, else agentTower.chat.useCtrlEnterToSend', () => {
  const conf = (values, own) => ({ get: (k) => values[k], inspect: (k) => ({ globalValue: own[k] }) });
  assert.equal(cmds.enterBehavior(conf({ 'codex.composerEnterBehavior': 'enter' }, {})), 'enter');
  assert.equal(cmds.enterBehavior(conf({ 'codex.composerEnterBehavior': 'enter', useCtrlEnterToSend: true }, {})), 'cmdAlways', 'the default does not count as set');
  assert.equal(cmds.enterBehavior(conf({ useCtrlEnterToSend: true }, { 'codex.composerEnterBehavior': 'cmdIfMultiline' })), 'cmdIfMultiline');
  assert.equal(cmds.enterBehavior(conf({}, { 'codex.composerEnterBehavior': 'bogus' })), 'enter');
});

test('Add File to Codex Chat puts the file of the tab right-clicked in the chat page in front', async () => {
  const { c, st, composed } = make();
  assert.equal(await st.commands['agentTower.chat.addFileToConversation']({ scheme: 'file', fsPath: '/w/b.py' }, { groupId: 1 }), true);
  assert.deepEqual(composed, [{ refs: [{ token: '@b.py', path: '/w/b.py' }] }]);
  assert.equal(await st.commands['agentTower.chat.addFileToConversation']({ scheme: 'untitled', fsPath: 'Untitled-1' }), false);
  c.dispose();
});

test('the session list says Codex is missing once Codex is the agent of new conversations, a Codex model is set, or Codex kept conversations here', () => {
  const home = fs.mkdtempSync(path.join(os.tmpdir(), 'na-codex-wanted-'));
  const before = process.env.CODEX_HOME;
  process.env.CODEX_HOME = path.join(home, 'codex');
  try {
    const { c, st } = make();
    assert.equal(c.codexWanted(), false);
    st.config.engine = 'codex';
    assert.equal(c.codexWanted(), true);
    st.config.engine = 'opencode';
    st.config.codexNewConversationModel = 'gpt-test';
    assert.equal(c.codexWanted(), true, 'a model is set for new Codex conversations');
    c.dispose();
    fs.mkdirSync(path.join(home, 'codex', 'sessions'), { recursive: true });
    const again = make();
    assert.equal(again.c.codexWanted(), true, 'Codex kept conversations on this machine');
    again.c.dispose();
  } finally {
    if (before === undefined) delete process.env.CODEX_HOME; else process.env.CODEX_HOME = before;
  }
});

test('agentTower.chat.openOnStartup shows the sidebar once, as the window starts', async () => {
  const on = make({ config: { openOnStartup: true } });
  await settle();
  assert.equal(on.shown.length, 1);
  on.c.dispose();
  const off = make();
  await settle();
  assert.equal(off.shown.length, 0);
  off.c.dispose();
});

test('agentTower.chat.codex.followUpQueueMode: interrupt is steer, as Codex\'s own page reads it', () => {
  assert.equal(followUpModeOf('interrupt'), 'steer');
  assert.equal(followUpModeOf('steer'), 'steer');
  assert.equal(followUpModeOf('queue'), 'queue');
  assert.equal(followUpModeOf(undefined), 'queue');
  const vscode = { workspace: { isTrusted: true, getConfiguration: () => ({ get: (k, d) => (k === 'codex.followUpQueueMode' ? 'interrupt' : d) }) } };
  assert.equal(codexSettings(vscode).followUpQueueMode, 'steer');
  const panel = fs.readFileSync(path.join(ROOT, 'src', 'ui', 'chat-panel.js'), 'utf8');
  assert.match(panel, /followUpModeOf\(this\.vscode\.workspace\.getConfiguration\('agentTower\.chat'\)\.get\('codex\.followUpQueueMode'\)\)/);
});

test('with agentTower.chat.reopenDroppedTabs off, the record of the chat tabs starts and no dropped tab opens; the status bar words', async () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'na-dropped-'));
  const file = path.join(dir, 'chat-tabs.json');
  fs.writeFileSync(file, JSON.stringify({ format: 1, at: Date.now(), tabs: [{ sessionId: 'ses_aaaaaaaaaaaaaaaaaaaaaaaaaa', title: 'A', viewColumn: 1 }] }));
  const reopened = [];
  const r = createTabRecord({ file, tabs: () => [], reopen: async (t) => { reopened.push(t.sessionId); }, onDidChangeTabs: () => ({ dispose() {} }) });
  assert.deepEqual(await r.restore({ reopen: false }), []);
  assert.deepEqual(reopened, []);
  r.dispose();
  const again = createTabRecord({ file: path.join(dir, 'none.json'), tabs: () => [], reopen: async () => {}, onDidChangeTabs: () => ({ dispose() {} }) });
  assert.deepEqual(await again.restore(), [], 'by default it reopens what was dropped');
  again.dispose();
  assert.equal(cmds.droppedNote(1), 'Reopened 1 conversation tab VS Code did not restore');
  assert.equal(cmds.droppedNote(3), 'Reopened 3 conversation tabs VS Code did not restore');
  assert.equal(cmds.droppedNote(3, ['codex', 'codex', 'codex']), 'Reopened 3 Codex tabs VS Code did not restore', 'all of them Codex\'s, as Codex\'s own words');
  assert.equal(cmds.droppedNote(1, ['codex']), 'Reopened 1 Codex tab VS Code did not restore');
  assert.equal(cmds.droppedNote(2, ['codex', 'claude']), 'Reopened 2 conversation tabs VS Code did not restore', 'with another agent\'s among them');
  assert.equal(cmds.droppedNote(2, ['claude', 'claude']), 'Reopened 2 Claude Code tabs VS Code did not restore', 'all of them Claude\'s');
  assert.equal(cmds.droppedNote(1, ['claude']), 'Reopened 1 Claude Code tab VS Code did not restore');
  assert.equal(cmds.droppedNote(2, ['opencode', 'opencode']), 'Reopened 2 conversation tabs VS Code did not restore', 'an agent with no words of its own');
  const index = fs.readFileSync(path.join(ROOT, 'index.js'), 'utf8');
  assert.match(index, /tabRecord\.restore\(\{ reopen: vscode\.workspace\.getConfiguration\(brand\.prefix\)\.get\('reopenDroppedTabs'\) !== false \}\)/);
  assert.match(index, /setStatusBarMessage\(droppedNote\(opened\.length, engines\), 10000\)/);
});

test('the sidebar\'s home page: the conversations active last, View all, and a message box that starts one with its text', async () => {
  const html = sidebarMod.emptyPage('n0nce', { csp: 'vscode-resource:', head: '', tail: '' });
  for (const words of ['Chats', 'View all', 'placeholder="Do anything"', 'id="start"', 'id="homeInput"', "type: 'start', text: box.value", "type: 'historyPick', key: r.key", '.slice(0, 3)']) assert.ok(html.includes(words), words);
  assert.ok(!html.includes(sidebarMod.HINT), 'with the list, no hint');
  assert.ok(sidebarMod.emptyPage('n0nce').includes(sidebarMod.HINT), 'without the list, the hint of how to open one in the view');

  const views = {};
  const vscode = {
    version: '1.110.0', EventEmitter: Emitter,
    commands: { executeCommand: async () => {} },
  };
  const started = [], attached = [];
  const s = sidebarMod.createChatSidebar({ vscode, editor: { resolveCustomEditor: async () => {} }, uriOf: (id) => ({ id }), tabOf: () => null,
    start: (o) => { started.push(o); }, history: { parts: () => ({ roots: [], csp: 'x', head: '', tail: '' }), attach: (w, o) => { attached.push(o); return { dispose() {} }; } } });
  const heard = new Set();
  const view = { visible: true, description: '', webview: { options: {}, html: '', onDidReceiveMessage: (fn) => { heard.add(fn); return { dispose: () => heard.delete(fn) }; } },
    onDidChangeVisibility: () => ({ dispose() {} }), onDidDispose: () => ({ dispose() {} }), show() {} };
  views.v = view;
  s.provider.resolveWebviewView(view);
  assert.deepEqual(attached, [{ always: true }], 'the list gives the home page its rows while closed');
  for (const fn of heard) fn({ type: 'start', text: 'Look at the tests' });
  await settle();
  assert.deepEqual(started, [{ text: 'Look at the tests' }]);
  s.dispose();
});

test('a page attached with always gets the history rows at once and as they change, the list open or not', async () => {
  const changed = new Emitter();
  let rows = [{ key: 'a', id: 'a', s: 'x', title: 'A' }];
  const core = { sessionHistory: { snapshot: () => ({ rows, total: rows.length }), onDidChange: changed.event } };
  const h = createHistoryList({ core });
  const mk = () => { const fns = new Set(); return { posted: [], fns, postMessage(m) { this.posted.push(m); return Promise.resolve(true); }, onDidReceiveMessage(fn) { fns.add(fn); return { dispose() {} }; } }; };
  const home = mk(), other = mk();
  h.attach(home, { always: true });
  h.attach(other);
  for (const w of [home, other]) for (const fn of w.fns) fn({ type: 'historyReady' });
  await settle();
  assert.deepEqual(home.posted.map((m) => m.type), ['historyRows']);
  assert.deepEqual(other.posted, [], 'a page whose list is closed gets nothing');
  rows = [...rows, { key: 'b', id: 'b', s: 'x', title: 'B' }];
  changed.fire();
  await settle();
  assert.equal(home.posted.length, 2);
  assert.equal(home.posted[1].list.total, 2);
  for (const fn of home.fns) fn({ type: 'historyClose' });
  rows = [rows[0]];
  changed.fire();
  await settle();
  assert.equal(home.posted.length, 3, 'still after its list was closed');
  h.dispose();
});

test('the page\'s part: Enter\'s three behaviors, the key that reverses the follow-up, and Sleeping in a Persistent turn', () => {
  assert.equal(page.sendsWithCtrl('enter', 'a\nb', true), false);
  assert.equal(page.sendsWithCtrl('cmdAlways', 'a', false), true);
  assert.equal(page.sendsWithCtrl('cmdIfMultiline', 'one line', true), false, 'one line: Enter sends');
  assert.equal(page.sendsWithCtrl('cmdIfMultiline', 'two\nlines', false), true, 'more: Ctrl+Enter sends');
  assert.equal(page.sendsWithCtrl('', 'x', true), true, 'before the host said: the page\'s own');
  assert.equal(page.reverseWithShift('enter', true), false);
  assert.equal(page.reverseWithShift('cmdIfMultiline', false), true);
  assert.equal(page.reverseWithShift('cmdAlways', false), true);
  assert.equal(page.reverseWithShift('', true), true);

  const sleep = { item: { kind: 'tool', name: 'sleep', state: 'running', at: 1000, input: '{\n  "durationMs": 300000\n}' } };
  const before = { item: { kind: 'text', id: 't' } };
  assert.deepEqual(page.sleepOf([before, sleep], { busy: true, effort: 'persistent' }), { at: 1000, durationMs: 300000 });
  assert.equal(page.sleepOf([before, sleep], { busy: true, effort: 'high' }), null, 'only in Persistent mode');
  assert.equal(page.sleepOf([before, sleep], { busy: false, effort: 'persistent' }), null, 'only while the turn runs');
  assert.equal(page.sleepOf([sleep, before], { busy: true, effort: 'persistent' }), null, 'only when the sleep is the last item');
  assert.equal(page.sleepOf([{ item: { ...sleep.item, state: 'done' } }], { busy: true, effort: 'persistent' }), null);
  assert.equal(page.sleepWords({ at: 1000, durationMs: 30000 }, 1000 + 12300), 'Sleeping 18s', 'the whole seconds left, rounded up');
  assert.equal(page.sleepWords({ at: 1000, durationMs: 0 }, 5000), 'Sleeping 4s', 'the time slept, for a sleep with no length');
  assert.equal(page.sleepWords({ at: 0, durationMs: 0 }, 5000), 'Sleeping');
  assert.equal(page.WAKE_PLACEHOLDER, 'Send a message to wake Codex up');
  assert.equal(page.sendWord({}), 'Send');
});

test('the page\'s part tells the host of its message box\'s focus, and takes the behavior it hears', () => {
  const posted = [];
  const listeners = {};
  const form = { addEventListener: (k, fn) => { listeners[k] = fn; }, contains: (n) => n === 'inside' };
  let repaints = 0;
  const entries = [];
  const cc = page.create({ api: { postMessage: (m) => posted.push(m) }, form, input: {}, busy: () => true, effort: () => 'persistent', entries: () => entries, now: () => 6000, repaint: () => { repaints++; } });
  assert.deepEqual(posted, [{ type: 'codexCmdsReady' }]);
  listeners.focusin();
  listeners.focusout({ relatedTarget: 'inside' });
  listeners.focusout({ relatedTarget: null });
  assert.deepEqual(posted.slice(1), [{ type: 'codexComposerFocus', on: true }, { type: 'codexComposerFocus', on: false }]);
  assert.equal(cc.handles('codexEnter'), true);
  cc.onMessage({ type: 'codexEnter', behavior: 'cmdIfMultiline' });
  assert.equal(repaints, 1);
  assert.equal(cc.sendCtrl(false, 'a\nb'), true);
  assert.equal(cc.reverseShift(false), true);
  assert.equal(cc.status(), '');
  entries.push({ item: { kind: 'tool', name: 'sleep', state: 'running', at: 1000, input: '{"durationMs":60000}' } });
  assert.equal(cc.status(), 'Sleeping 55s');
  assert.equal(repaints, 2, 'falling asleep redraws the placeholder');
  const input = { title: 'Enter to send, Shift+Enter for a new line; @ for workspace files', placeholder: 'Codex is working…' };
  const send = { title: 'Send (Enter)' };
  cc.placeholder(input, send, false);
  assert.equal(input.placeholder, 'Send a message to wake Codex up');
  assert.equal(input.title, '', 'no hover on the box, as on Codex\'s panel');
  assert.equal(send.title, '', 'nor on the send button');
});

test('chat.js uses the page\'s part only on a Codex page: Enter, the reverse key, the placeholder and the status line', () => {
  const src = chatText.script();
  assert.match(src, /const CC = AGENT === 'Codex' && window\.CodexCmds \? window\.CodexCmds\.create\(/);
  assert.match(src, /if \(CC && CC\.handles\(m\.type\)\) \{ CC\.onMessage\(m\); return; \}/);
  /* codex-composer.js takes every message whose type is codex and a capital, codexEnter among them, so this part asks first. */
  assert.ok(src.indexOf('if (CC && CC.handles(m.type))') < src.indexOf('if (CX && CX.handles(m.type))'), 'the part is asked before the composer part');
  assert.match(src, /ctrlEnter: CC \? CC\.reverseShift\(composerSet\.ctrlEnter\) : composerSet\.ctrlEnter/);
  assert.match(src, /ctrlEnter: CC \? CC\.sendCtrl\(composerSet\.ctrlEnter, input\.value\) : composerSet\.ctrlEnter/);
  assert.match(src, /if \(CC\) CC\.placeholder\(input, sendBtn, mac\);/);
  assert.match(src, /const asleep = CC \? CC\.status\(\) : '';/);
  assert.ok(pageAt('codex-cmds.js') > pageAt('codex-composer.js') && pageAt('codex-cmds.js') < pageAt('composer.js'), 'loaded before chat.js');
});

test('package.json: the commands, their menus, Ctrl+N and Ctrl+Shift+T, the settings and the .rules language', () => {
  const c = PKG.contributes;
  const command = (id) => c.commands.find((x) => x.command === id);
  for (const [id, title] of [['agentTower.chat.newCodexConversationInSidebar', 'New Chat in ChatGPT Sidebar'], ['agentTower.chat.openCodex', 'Open Codex'],
    ['agentTower.chat.openCodexSidebar', 'Open Codex Sidebar'], ['agentTower.chat.addFileToConversation', 'Add File to Codex Chat'], ['agentTower.chat.implementTodo', 'Implement TODO Comment']]) {
    assert.equal(command(id) && command(id).title, title, id);
  }
  const palette = (id) => c.menus.commandPalette.find((m) => m.command === id);
  assert.equal(palette('agentTower.chat.newCodexConversationInSidebar').when, 'false', 'left out of the Command Palette: Ctrl+N in a Codex chat tab\'s message box runs it');
  assert.equal(palette('agentTower.chat.openCodex').when, 'false', 'left out of the Command Palette: the Codex button in an editor\'s title bar runs it');
  assert.equal(palette('agentTower.chat.openCodexSidebar').when, 'false', 'left out of the Command Palette: the Codex button runs it as Agent Tower: Open Codex Sidebar');
  assert.equal(palette('agentTower.chat.addFileToConversation').when, 'false', 'left out of the Command Palette: a file tab\'s right-click menu runs it');
  assert.equal(palette('agentTower.chat.implementTodo').when, 'false');
  const tabMenu = c.menus['editor/title/context'].find((m) => m.command === 'agentTower.chat.addFileToConversation');
  assert.match(tabMenu.when, /resourceScheme == file/);
  const title = c.menus['editor/title'];
  const codexTab = title.find((m) => m.command === 'agentTower.chat.newCodexConversation');
  const codexSide = title.find((m) => m.command === 'agentTower.chat.tabBarOpenCodexSidebar');
  assert.match(codexTab.when, /config\.agentTower\.chat\.tabBarButton != 'sidebar'/, 'the tab button is not shown with sidebar');
  assert.match(codexSide.when, /agentTower\.chat\.codexFound && config\.agentTower\.chat\.tabBarButton == 'sidebar'/);
  /* With sidebar the Codex button runs a command of its own, named as Claude Code names its title bar buttons: Codex's
     extension always has a button named Open Codex Sidebar on that bar. Open Codex Sidebar is not in the Command Palette either. */
  assert.equal(command('agentTower.chat.tabBarOpenCodexSidebar').title, 'Agent Tower: Open Codex Sidebar');
  assert.equal(palette('agentTower.chat.tabBarOpenCodexSidebar').when, 'false', 'the button\'s command is not in the Command Palette');
  assert.deepEqual(title.map((m) => command(m.command)).filter((x) => x && x.title === 'Open Codex Sidebar'), [],
    'no button on the title bar has the name of the Codex extension\'s own');

  const keys = c.keybindings;
  const ctrlN = keys.filter((k) => k.key === 'ctrl+n');
  const codex = ctrlN.find((k) => k.command === 'agentTower.chat.newCodexConversationInSidebar');
  assert.equal(codex.mac, 'cmd+n');
  assert.match(codex.when, /^isWorkspaceTrusted && agentTower\.chat\.codexComposerFocus && activeCustomEditorId == 'agentTower\.chat\.chat' && !sideBarFocus && !panelFocus && !auxiliaryBarFocus$/);
  const sideCodex = ctrlN.filter((k) => k.command === 'agentTower.chat.newCodexConversationInSidebar' && k !== codex);
  assert.deepEqual(sideCodex.map((k) => [k.mac, k.when]), [['cmd+n', 'isWorkspaceTrusted && agentTower.chat.sideBarActive && agentTower.chat.sidebarAhead && agentTower.chat.sidebarCodex && !editorFocus && !panelFocus']],
    'in the chat view while it shows a Codex conversation, the key starts a new Codex conversation there, as Codex\'s New Chat key does in its own view');
  const fromPage = ctrlN.filter((k) => k.command === 'agentTower.chat.newConversationFromPage');
  assert.match(fromPage.find((k) => k.args.where === 'tab').when, / && !agentTower\.chat\.codexTabInFront$/);
  assert.match(fromPage.find((k) => k.args.where === 'sidebar').when, / && !agentTower\.chat\.sidebarCodex$/);
  const reopen = keys.find((k) => k.command === 'agentTower.reopenClosedConversation');
  assert.equal(reopen.when, 'agentTower.lastClosedWasConversation && config.agentTower.chat.reopenClosedSessionShortcut');

  const props = c.configuration.properties;
  assert.deepEqual(['agentTower.chat.reopenDroppedTabs', 'agentTower.chat.reopenClosedSessionShortcut', 'agentTower.chat.commentCodeLens', 'agentTower.chat.openOnStartup']
    .map((k) => [k, props[k] && props[k].type, props[k] && props[k].default]),
  [['agentTower.chat.reopenDroppedTabs', 'boolean', true], ['agentTower.chat.reopenClosedSessionShortcut', 'boolean', true], ['agentTower.chat.commentCodeLens', 'string', 'codex'], ['agentTower.chat.openOnStartup', 'boolean', false]]);
  assert.deepEqual(props['agentTower.chat.commentCodeLens'].enum, ['off', 'claude', 'codex', 'opencode'], 'the link over TODO comments is off or names one agent');
  assert.equal(props['agentTower.chat.commentCodeLens'].enumDescriptions.length, 4);
  assert.equal(props['agentTower.chat.codex.commentCodeLens'], undefined, 'the setting it replaces is gone');
  assert.deepEqual(props['agentTower.chat.codex.composerEnterBehavior'].enum, ['enter', 'cmdIfMultiline', 'cmdAlways']);
  assert.deepEqual(props['agentTower.chat.codex.followUpQueueMode'].enum, ['queue', 'steer', 'interrupt']);

  assert.deepEqual(c.languages.filter((l) => l.extensions), [{ id: 'agentTower.codexRules', aliases: ['Codex Rules'], extensions: ['.rules'], configuration: './chat/syntaxes/codex-rules.configuration.json' }],
    'the one language of files is Codex Rules; the others are those of a tool call\'s text opened in an editor');
  assert.deepEqual(c.grammars, [{ language: 'agentTower.codexRules', scopeName: 'source.agentTower.codexRules', path: './chat/syntaxes/codex-rules.tmLanguage.json' }]);
  const grammar = JSON.parse(fs.readFileSync(path.join(ROOT, '..', c.grammars[0].path), 'utf8'));
  assert.equal(grammar.scopeName, 'source.agentTower.codexRules');
  /* Starlark's own grammar, as Codex's extension colours .rules files: Python's keywords and operators that Starlark
     lacks are marked, and so is a semicolon at a line's end; load is a built-in. */
  const text = JSON.stringify(grammar);
  assert.ok(!/source\.python/.test(text), 'the grammar is not borrowed from Python');
  for (const scope of ['invalid.illegal.keyword.python.codex-rules', 'invalid.illegal.operator.python.codex-rules', 'invalid.deprecated.semicolon.python.codex-rules']) {
    assert.ok(text.includes(scope), scope);
  }
  assert.ok(!/\.starlark"/.test(text), 'every scope name ends as Codex\'s does');
  assert.match(grammar.repository['builtin-function'].patterns[0].match, /\bload\b/);
  assert.ok(fs.readFileSync(path.join(ROOT, 'licenses', 'starlark-grammar.txt'), 'utf8').includes('MagicStack'), 'its license is packed with it');
  const conf = JSON.parse(fs.readFileSync(path.join(ROOT, '..', c.languages[0].configuration), 'utf8'));
  assert.equal(conf.comments.lineComment, '#');
});

test('index.js wires the part in: a Codex page\'s messages, the sidebar\'s home page, the program found and the missing-program row', () => {
  const index = fs.readFileSync(path.join(ROOT, 'index.js'), 'utf8');
  assert.match(index, /if \(cxComposer\) codexCmds\.page\(cxComposer, \{ panel, post: \(m\) => chat\.post\(m\), waiting: \(\) => typeof conv\.standsBy === 'function' && conv\.standsBy\(\) === true \}\);/);
  assert.match(index, /start: \(o\) => \{ raiseTokenAsk\(o && o\.text\); return codexCmds\.startInSidebar\(\{ \.\.\.\(o \|\| \{\}\), text: \(o && o\.text\) \|\| '' \}\); \}, home: \(\) => codexCmds\.home\(\)/);
  assert.match(index, /deliver: \(id, text, extra\) => deliverHere\(id, text, extra\)/);
  assert.match(index, /newEngine: \(\) => newEngine\(\), codexEngine: \(\) => backend\.engine\('codex'\), conversationOf: \(id\) => \{ const e = manager\.get\(id\); return e \? e\.conversation : null; \},/);
  assert.match(index, /attach: \(webview, o\) => history\.attach\(webview, \{ where: \(\) => 'sidebar', always: !!\(o && o\.always\) \}\)/);
  assert.match(index, /codexFoundNow = found === true; codexCmds\.foundChanged\(\);/);
  assert.match(index, /engineOf: engineOfId, codexFound: \(\) => codexFoundNow, lookProgram, lensReady: renamedSettings,/, 'the link over TODO comments looks for the other programs and waits for the renamed setting');
  assert.match(index, /const e = \(backend\.engines\(\) \|\| \[\]\)\.find\(\(x\) => x && x\.id === engine\);\s+return e \? newEnginePick\.programHere\(e\) : null;/, 'as New Conversation\'s auto looks for them');
  assert.match(index, /const renamedSettings = takeRenamedSettings\(\{ vscode, state: context\.globalState, workspaceState: context\.workspaceState, log, tell \}\);/);
  assert.match(index, /try \{ codexCmds\.lookAgain\(\); \} catch \(_\) \{ \/\* not made yet \*\/ \}/, 'after OpenCode is downloaded the link looks for it again');
  assert.match(index, /missingNoted: \(engine\) => \(engine === 'codex' \? codexUsed \|\| codexCmds\.codexWanted\(\)/);
});

test('a Codex conversation started for a goal is started as one, so that the engine leaves its goal tools on', async () => {
  const { c, made, openNow } = make({ engines: {} });
  const goal = c.startInSidebar({ engine: 'codex', text: 'Ship the parser', goal: true });
  await settle(20);
  assert.equal(made[0].goal, true, 'the goal goes with the conversation it starts');
  openNow('new-1');
  await goal;
  const plain = c.startInSidebar({ engine: 'codex', text: 'Ship the parser' });
  await settle(20);
  assert.equal('goal' in made[1], false, 'a message that is not a goal starts it as it is');
  openNow('new-2');
  await plain;
  const empty = c.startInSidebar({ engine: 'codex', text: '  ', goal: true });
  await settle(20);
  assert.equal('goal' in made[2], false, 'goal mode with no words sets no goal');
  openNow('new-3');
  await empty;
  const index = fs.readFileSync(path.join(ROOT, 'index.js'), 'utf8');
  assert.match(index, /if \(goal === true && engine === 'codex'\) opts\.goal = true;/, 'index.js hands it to the engine with the new conversation');
  c.dispose();
});
