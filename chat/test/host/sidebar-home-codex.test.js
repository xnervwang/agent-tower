// BSD 3-Clause License
// Copyright (c) 2026-2027, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * The chat sidebar's home page while Codex is the agent of new conversations, as Codex's own sidebar has it
 * (src/host/chat-sidebar.js, src/host/codex-cmds.js home() and startInSidebar()): a settings button at the top with Codex
 * settings and Keyboard shortcuts, "+" with Files and folders and Plan mode, and the approval mode under the message box;
 * what was picked goes to the conversation the box starts, set before its first message. Another agent's home page has
 * none of them.
 */
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const os = require('os');
const path = require('path');
const sidebarMod = require('../../src/host/chat-sidebar');
const cmds = require('../../src/host/codex-cmds');

const settle = () => new Promise((r) => setTimeout(r, 20));
class Emitter {
  constructor() { this.fns = new Set(); this.event = (fn) => { this.fns.add(fn); return { dispose: () => this.fns.delete(fn) }; }; }
  fire(v) { for (const fn of [...this.fns]) fn(v); }
  dispose() { this.fns.clear(); }
}
const MODES = [{ value: 'ask', name: 'Ask for approval', description: 'Always ask' }, { value: 'auto-review', name: 'Approve for me', description: 'Only ask when unsafe' },
  { value: 'full-access', name: 'Full access', description: 'Unrestricted' }];

/* A sidebar whose view is built at once, with a home() that answers `info` (null for another agent's home page). */
function make(info) {
  const executed = [], opened = [], started = [], posts = [];
  const conf = new Emitter();
  let picked = [];
  const vscode = {
    version: '1.110.0', EventEmitter: Emitter,
    commands: { executeCommand: async (...a) => { executed.push(a); } },
    env: { openExternal: async (u) => { opened.push(String(u)); } },
    Uri: { parse: (s) => s },
    window: { showOpenDialog: async (o) => { opened.push(o.openLabel); return picked.map((p) => ({ fsPath: p })); } },
    workspace: { workspaceFolders: [{ uri: { fsPath: '/w' } }], onDidChangeConfiguration: conf.event },
  };
  const heard = new Set();
  const view = { visible: true, description: '', webview: { options: {}, html: '', postMessage: async (m) => { posts.push(m); return true; },
    onDidReceiveMessage: (fn) => { heard.add(fn); return { dispose: () => heard.delete(fn) }; } },
  onDidChangeVisibility: () => ({ dispose() {} }), onDidDispose: () => ({ dispose() {} }), show() {} };
  let answer = info;
  const s = sidebarMod.createChatSidebar({ vscode, editor: { resolveCustomEditor: async () => {} }, uriOf: (id) => ({ id }), tabOf: () => null,
    start: (o) => { started.push(o); }, home: async () => answer, history: { parts: () => ({ roots: [], csp: 'x', head: '', tail: '' }), attach: () => ({ dispose() {} }) } });
  s.provider.resolveWebviewView(view);
  const say = (m) => { for (const fn of heard) fn(m); };
  return { s, view, say, posts, started, executed, opened, conf, setPicked: (p) => { picked = p; }, setAnswer: (a) => { answer = a; } };
}

test('the home page has Codex\'s buttons, hidden until the host says the home page is Codex\'s, and no Codex mark', () => {
  const html = sidebarMod.emptyPage('n0nce', { csp: 'x', head: '', tail: '' });
  for (const id of ['homeSettings', 'homeAdd', 'homeMode', 'homeChips', 'homePop']) assert.ok(html.includes(`id="${id}"`), id);
  assert.match(html, /<button id="homeSettings" class="home-icon" type="button" hidden /);
  assert.match(html, /<div id="homeTools" hidden>/);
  assert.match(html, /vscode\.postMessage\(\{ type: 'start', text: box\.value, \.\.\.\(CX \? CX\.picks\(box\.value\) : \{\}\), \.\.\.\(HS \? HS\.picks\(\) : \{\}\), \.\.\.\(carried\.images\.length \? \{ images: carried\.images \} : \{\}\),\n\s*\.\.\.\(carried\.documents\.length \? \{ documents: carried\.documents \} : \{\}\), \.\.\.\(carried\.files\.length \? \{ refs: carried\.files \} : \{\}\) \}\)/, 'the message box sends what was picked, Codex\'s or the mode and model of another agent\'s home page, its pictures and files and the @ references its words name, with its text');
  assert.match(html, /if \(m\.type === 'homeCodex'\) \{/, 'the page embeds its Codex part (media/codex-home.js)');
  for (const f of ['codex-composer.js', 'codex-chrome.js', 'codex-home.js']) {
    const code = fs.readFileSync(path.join(__dirname, '..', '..', 'media', f), 'utf8');
    assert.ok(html.includes(`<script nonce="n0nce">${code}</script>`), `${f} is embedded whole, under the page's nonce`);
  }
  const markup = html.replace(/<script[\s\S]*?<\/script>/g, '');
  assert.ok(!/<img|codex-mark|openai/i.test(markup), 'its centre stays empty');
});

test('Codex\'s home page gets its modes and the mode a new conversation starts with; another agent\'s is told it has none', async () => {
  const codex = make({ modes: MODES, mode: 'auto-review', title: 'How should Codex actions be approved?', learn: 'https://developers.openai.com/codex/x' });
  await settle();
  assert.deepEqual(codex.posts, [{ type: 'homeCodex', on: true, modes: MODES, mode: 'auto-review', title: 'How should Codex actions be approved?', learn: true }]);
  const other = make(null);
  await settle();
  assert.deepEqual(other.posts, [{ type: 'homeCodex', on: false }]);
  other.setAnswer({ modes: MODES, mode: 'ask', title: 'q', learn: '' });
  other.conf.fire({ affectsConfiguration: (k) => k === 'agentTower.chat.engine' });
  await settle();
  assert.deepEqual(other.posts[1], { type: 'homeCodex', on: true, modes: MODES, mode: 'ask', title: 'q', learn: false }, 'a change of the agent of new conversations tells it again');
  codex.s.dispose();
  other.s.dispose();
});

test('the message box starts its conversation with the mode, plan mode and files picked, only on Codex\'s home page', async () => {
  const codex = make({ modes: MODES, mode: 'ask', title: 'q', learn: '' });
  await settle();
  codex.say({ type: 'start', text: 'Fix the tests', mode: 'full-access', plan: true, files: ['/w/a.png', 'relative.txt', 7] });
  codex.say({ type: 'start', text: 'Again', mode: 'not-a-mode' });
  await settle();
  assert.deepEqual(codex.started, [{ text: 'Fix the tests', mode: 'full-access', plan: true, files: ['/w/a.png'] }, { text: 'Again' }],
    'a mode Codex does not offer and a path that is not absolute are left out');
  const other = make(null);
  await settle();
  other.say({ type: 'start', text: 'Hello', mode: 'full-access', plan: true, files: ['/w/a.png'] });
  await settle();
  assert.deepEqual(other.started, [{ text: 'Hello' }]);
  codex.s.dispose();
  other.s.dispose();
});

test('Files and folders opens VS Code\'s dialog and the files come back to the page; the settings menu and Learn more', async () => {
  const h = make({ modes: MODES, mode: 'ask', title: 'q', learn: 'https://developers.openai.com/codex/concepts/sandboxing' });
  await settle();
  h.setPicked(['/w/src', '/w/notes.md']);
  h.say({ type: 'homePick' });
  await settle();
  assert.deepEqual(h.posts.find((m) => m.type === 'homePicked'), { type: 'homePicked', items: [{ path: '/w/src', name: 'src' }, { path: '/w/notes.md', name: 'notes.md' }] });
  h.say({ type: 'homeSettings', id: 'settings' });
  h.say({ type: 'homeSettings', id: 'shortcuts' });
  h.say({ type: 'homeSettings', id: 'other' });
  h.say({ type: 'homeLearn' });
  await settle();
  /* The view's context keys (setContext) aside, which it sets as it is shown and as its page takes the focus. */
  assert.deepEqual(h.executed.filter((a) => a[0] !== 'setContext'), [['agentTower.chat.openCodexSettings'], ['workbench.action.openGlobalKeybindings', 'agentTower']]);
  assert.deepEqual(h.opened, ['Add', 'https://developers.openai.com/codex/concepts/sandboxing']);
  h.s.dispose();
});

/* codex-cmds' side: home(), and startInSidebar() with what the home page picked. */
function cmdsWith({ engine = 'codex', given = null, conv = null } = {}) {
  const made = [], delivered = [];
  const open = new Set();
  const opened = new Emitter();
  const vscode = {
    EventEmitter: Emitter, Uri: { file: (p) => ({ fsPath: p }) },
    commands: { registerCommand: () => ({ dispose() {} }), executeCommand: async () => {} },
    window: { tabGroups: { activeTabGroup: { activeTab: undefined }, onDidChangeTabs: () => ({ dispose() {} }) } },
    workspace: { isTrusted: true, workspaceFolders: [{ uri: { fsPath: '/w' } }], getConfiguration: () => ({ get: (k, d) => d }), onDidChangeConfiguration: () => ({ dispose() {} }) },
  };
  const c = cmds.createCodexCmds({
    vscode, log: () => {}, sidebar: { current: () => '', onDidChangeLook: () => ({ dispose() {} }) },
    newConversationId: async (o) => { made.push(o); return 'cx-1'; },
    manager: { has: (id) => open.has(id), onDidChange: opened.event },
    deliver: (...a) => delivered.push(a), toFrontChat: async () => true, refsOfFiles: () => ({ refs: [], note: '' }),
    isChatTab: () => false, sessionOfUri: () => '', engineOf: () => 'codex', codexFound: () => true,
    newEngine: () => engine, codexEngine: () => (given ? { newConversationMode: async (o) => ({ ...given, asked: o }) } : null), conversationOf: () => conv,
  });
  return { c, made, delivered, openNow: (id) => { open.add(id); opened.fire(); } };
}

test('home() is what Codex\'s home page draws: the engine\'s modes and the mode, with the menu\'s question and Learn more; null for another agent', async () => {
  const { c } = cmdsWith({ given: { mode: 'full-access', modes: MODES } });
  assert.deepEqual(await c.home(), { modes: MODES, mode: 'full-access', title: 'How should Codex actions be approved?', learn: 'https://developers.openai.com/codex/concepts/sandboxing#how-you-control-it',
    tools: { info: true, sound: { shown: false, on: true } }, init: true }, 'with the information and chime buttons, the chime one left out with no chimes to switch, and Init offered in the folder');
  c.dispose();
  const other = cmdsWith({ engine: 'claude', given: { mode: 'ask', modes: MODES } });
  assert.equal(await other.c.home(), null);
  other.c.dispose();
});

test('the conversation the home page starts gets its mode and plan mode before its first message, which carries the files', async () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'home-codex-'));
  const png = path.join(dir, 'shot.png'), md = path.join(dir, 'notes.md');
  fs.writeFileSync(png, Buffer.from([0x89, 0x50, 0x4e, 0x47]));
  fs.writeFileSync(md, '# notes\n');
  const steps = [];
  let mode = 'ask', collab = 'default';
  const conv = {
    options: () => [{ id: 'mode', value: mode, values: MODES }, { id: 'collaborationMode', value: collab, values: [{ value: 'default' }, { value: 'plan' }] }],
    setOption: async (id, v) => { steps.push([id, v]); if (id === 'mode') mode = v; else collab = v; },
  };
  const h = cmdsWith({ conv });
  const run = h.c.startInSidebar({ text: 'Look at these', mode: 'full-access', plan: true, files: [png, md, 'relative'] });
  await settle();
  assert.deepEqual(h.made, [{ engine: '', where: 'sidebar' }]);
  assert.deepEqual([steps, h.delivered], [[], []], 'nothing before the conversation is open');
  h.openNow('cx-1');
  assert.equal(await run, 'cx-1');
  assert.deepEqual(steps, [['mode', 'full-access'], ['collaborationMode', 'plan']]);
  assert.deepEqual(h.delivered, [['cx-1', 'Look at these', { images: [{ mediaType: 'image/png', data: 'iVBORw==', name: 'shot.png' }], files: [{ path: md, name: 'notes.md' }] }]],
    'an image goes as an image, another file as a file');
  h.c.dispose();

  const quiet = cmdsWith({ conv });
  const run2 = quiet.c.startInSidebar({ text: 'Hello', mode: 'full-access' });
  await settle();
  quiet.openNow('cx-1');
  await run2;
  assert.deepEqual(quiet.delivered, [['cx-1', 'Hello']], 'already in that mode: no change, and a message with nothing attached as before');
  quiet.c.dispose();
});

const MODEL = { model: 'codex/gpt-5.5', effort: 'high', models: [{ id: 'codex/gpt-5.5', name: 'GPT-5.5', efforts: ['low', 'medium', 'high'], defaultEffort: 'medium' }], def: { model: 'gpt-5.5', effort: 'medium' } };

test('the home page\'s goal, model, effort, IDE context and plugins go to the conversation it starts, the model only one it was told of', async () => {
  const codex = make({ modes: MODES, mode: 'ask', title: 'q', learn: '', model: MODEL, ide: true });
  await settle();
  assert.deepEqual(codex.posts[0], { type: 'homeCodex', on: true, modes: MODES, mode: 'ask', title: 'q', learn: false, model: MODEL, ide: true }, 'the page is told the model and IDE context');
  const plugin = { kind: 'plugin', name: 'Work plan', path: 'plugin://agent-work-plan@x' };
  codex.say({ type: 'start', text: 'Make the tests pass', goal: true, model: 'codex/gpt-5.5', effort: 'low', ide: false, mentions: [plugin] });
  codex.say({ type: 'start', text: 'Other', model: 'codex/gpt-unknown', effort: 'low' });
  await settle();
  assert.deepEqual(codex.started, [{ text: 'Make the tests pass', goal: true, model: 'codex/gpt-5.5', effort: 'low', ide: false, mentions: [plugin] }, { text: 'Other' }]);
  codex.s.dispose();
});

test('the home page\'s asks for plugins and files, and IDE context turned, go to the host, and its answers back to the page', async () => {
  const asked = [];
  const posts = [];
  const heard = new Set();
  const view = { visible: true, description: '', webview: { options: {}, html: '', postMessage: async (m) => { posts.push(m); return true; },
    onDidReceiveMessage: (fn) => { heard.add(fn); return { dispose: () => heard.delete(fn) }; } },
  onDidChangeVisibility: () => ({ dispose() {} }), onDidDispose: () => ({ dispose() {} }), show() {} };
  const vscode = { version: '1.110.0', EventEmitter: Emitter, commands: { executeCommand: async () => {} }, workspace: { workspaceFolders: [], onDidChangeConfiguration: () => ({ dispose() {} }) } };
  const s = sidebarMod.createChatSidebar({ vscode, editor: { resolveCustomEditor: async () => {} }, uriOf: (id) => ({ id }), tabOf: () => null, start: () => {},
    home: async () => ({ modes: MODES, mode: 'ask', title: 'q', learn: '' }), ask: async (m) => { asked.push(m); return m.type === 'homeIde' ? null : { type: m.type, seq: m.seq, answered: true }; },
    history: { parts: () => ({ roots: [], csp: 'x', head: '', tail: '' }), attach: () => ({ dispose() {} }) } });
  s.provider.resolveWebviewView(view);
  await settle();
  for (const fn of heard) { fn({ type: 'homePlugins', seq: 1 }); fn({ type: 'homeFiles', seq: 2, query: 'bud' }); fn({ type: 'homeIde', on: false }); }
  await settle();
  assert.deepEqual(asked.map((m) => m.type), ['homePlugins', 'homeFiles', 'homeIde']);
  assert.deepEqual(posts.filter((m) => m.answered), [{ type: 'homePlugins', seq: 1, answered: true }, { type: 'homeFiles', seq: 2, answered: true }]);
  s.dispose();
});

/* codex-cmds with the engine's newConversationModel, setGoal and pluginList, and the window's files and IDE context. */
function cmdsMore({ conv = null } = {}) {
  const made = [], delivered = [], goals = [], ide = { on: true, set: [] };
  const open = new Set();
  const opened = new Emitter();
  const vscode = {
    EventEmitter: Emitter, Uri: { file: (p) => ({ fsPath: p }) },
    commands: { registerCommand: () => ({ dispose() {} }), executeCommand: async () => {} },
    window: { tabGroups: { activeTabGroup: { activeTab: undefined }, onDidChangeTabs: () => ({ dispose() {} }) } },
    workspace: { isTrusted: true, workspaceFolders: [{ uri: { fsPath: '/w' } }], getConfiguration: () => ({ get: (k, d) => d }), onDidChangeConfiguration: () => ({ dispose() {} }) },
  };
  const engine = {
    newConversationMode: async () => ({ mode: 'ask', modes: MODES }),
    newConversationModel: async (o) => ({ ...MODEL, asked: o }),
    setGoal: async (id, g) => { goals.push([id, g, { sentBefore: delivered.length }]); },
    pluginList: async (o) => ({ plugins: [{ id: 'agent-work-plan@x', description: 'A tree', mention: { kind: 'plugin', name: 'Work plan', path: 'plugin://agent-work-plan@x' } }], asked: o }),
  };
  const c = cmds.createCodexCmds({
    vscode, log: () => {}, sidebar: { current: () => '', onDidChangeLook: () => ({ dispose() {} }) },
    newConversationId: async (o) => { made.push(o); return 'cx-1'; },
    manager: { has: (id) => open.has(id), onDidChange: opened.event },
    deliver: (...a) => delivered.push(a), toFrontChat: async () => true, refsOfFiles: () => ({ refs: [], note: '' }),
    isChatTab: () => false, sessionOfUri: () => '', engineOf: () => 'codex', codexFound: () => true,
    newEngine: () => 'codex', codexEngine: () => engine, conversationOf: () => conv, newModel: () => '',
    findFiles: async (q) => [{ path: '/w/budget.py', rel: 'budget.py', name: 'budget.py', q }],
    ideContext: { on: () => ide.on, set: async (on) => { ide.set.push(on); }, text: (cwd) => `# Context from my IDE setup: (${cwd})` },
  });
  return { c, made, delivered, goals, ide, openNow: (id) => { open.add(id); opened.fire(); } };
}

test('home() also gives the model and effort the new conversation runs, the models, and IDE context', async () => {
  const { c } = cmdsMore();
  const h = await c.home();
  assert.deepEqual([h.model.model, h.model.effort, h.model.models.map((m) => m.id), h.model.def, h.ide], ['codex/gpt-5.5', 'high', ['codex/gpt-5.5'], { model: 'gpt-5.5', effort: 'medium' }, true]);
  c.dispose();
});

test('the conversation the home page starts runs the model and effort picked; with Goal its words are the goal; IDE context and plugins go with the message', async () => {
  const goal = cmdsMore();
  const run = goal.c.startInSidebar({ text: 'Make every test pass', goal: true, model: 'codex/gpt-5.5', effort: 'low' });
  await settle();
  assert.deepEqual(goal.made, [{ engine: '', where: 'sidebar', model: 'codex/gpt-5.5', effort: 'low', goal: true }],
    'the model and effort as it starts, started for a goal so that its thread keeps Codex\'s goal tools');
  goal.openNow('cx-1');
  await run;
  assert.deepEqual([goal.delivered, goal.goals], [[['cx-1', '/goal Make every test pass']], [['cx-1', { objective: 'Make every test pass', status: 'active' }, { sentBefore: 1 }]]],
    'as on Codex\'s page, the first message is "/goal <the words>", and the words are then set as its goal');
  goal.c.dispose();

  const msg = cmdsMore();
  const plugin = { kind: 'plugin', name: 'Work plan', path: 'plugin://agent-work-plan@x' };
  const run2 = msg.c.startInSidebar({ text: 'Plan it with @Work plan', ide: true, mentions: [plugin, { kind: 'plugin', name: 'x', path: 'file:///no' }] });
  await settle();
  msg.openNow('cx-1');
  await run2;
  assert.deepEqual(msg.delivered, [['cx-1', 'Plan it with @Work plan', { mentions: [plugin], ideContext: '# Context from my IDE setup: (/w)' }]]);
  msg.c.dispose();

  const off = cmdsMore();
  const run3 = off.c.startInSidebar({ text: 'Hello', ide: false });
  await settle();
  off.openNow('cx-1');
  await run3;
  assert.deepEqual(off.delivered, [['cx-1', 'Hello']], 'IDE context off: the message goes alone');
  off.c.dispose();
});

test('homeAsk answers the home page\'s plugins and files and turns IDE context', async () => {
  const h = cmdsMore();
  assert.deepEqual(await h.c.homeAsk({ type: 'homePlugins', seq: 3 }), { type: 'homePlugins', seq: 3,
    plugins: [{ id: 'agent-work-plan@x', name: 'Work plan', description: 'A tree', mention: { kind: 'plugin', name: 'Work plan', path: 'plugin://agent-work-plan@x' } }] });
  assert.deepEqual(await h.c.homeAsk({ type: 'homeFiles', seq: 4, query: 'bud' }), { type: 'homeFiles', seq: 4, query: 'bud', files: [{ path: '/w/budget.py', rel: 'budget.py', name: 'budget.py' }] });
  assert.equal(await h.c.homeAsk({ type: 'homeIde', on: false }), null);
  assert.deepEqual(h.ide.set, [false]);
  h.c.dispose();
});

test('a search for files that failed comes back with what went wrong, for the home page to say it could not search', async () => {
  const h = cmdsMore();
  const { c } = h;
  c.dispose();
  const failing = cmds.createCodexCmds({
    vscode: { EventEmitter: Emitter, Uri: { file: (p) => ({ fsPath: p }) }, commands: { registerCommand: () => ({ dispose() {} }), executeCommand: async () => {} },
      window: { tabGroups: { activeTabGroup: { activeTab: undefined }, onDidChangeTabs: () => ({ dispose() {} }) } },
      workspace: { isTrusted: true, workspaceFolders: [{ uri: { fsPath: '/w' } }], getConfiguration: () => ({ get: (k, d) => d }), onDidChangeConfiguration: () => ({ dispose() {} }) } },
    log: () => {}, sidebar: { current: () => '', onDidChangeLook: () => ({ dispose() {} }) }, newConversationId: async () => '', manager: { has: () => false, onDidChange: () => ({ dispose() {} }) },
    deliver: () => {}, toFrontChat: async () => true, refsOfFiles: () => ({ refs: [], note: '' }), isChatTab: () => false, sessionOfUri: () => '', engineOf: () => 'codex', codexFound: () => true,
    findFiles: async () => { throw new Error('ripgrep died'); },
  });
  assert.deepEqual(await failing.homeAsk({ type: 'homeFiles', seq: 5, query: 'bud' }), { type: 'homeFiles', seq: 5, query: 'bud', error: 'ripgrep died', files: [] });
  failing.dispose();
});
