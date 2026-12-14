// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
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
  assert.match(html, /vscode\.postMessage\(\{ type: 'start', text: box\.value, \.\.\.picks\(\) \}\)/, 'the message box sends what was picked with its text');
  assert.match(html, /if \(m\.type === 'homeCodex'\) \{/);
  assert.match(html, /"label":"Codex settings"/);
  assert.match(html, /"label":"Files and folders"/);
  assert.match(html, /"label":"Plan mode"/);
  assert.ok(!/<img|codex-mark|openai/i.test(html), 'its centre stays empty');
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
  assert.deepEqual(h.executed, [['agentTower.chat.openCodexSettings'], ['workbench.action.openGlobalKeybindings', 'agentTower']]);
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
  assert.deepEqual(await c.home(), { modes: MODES, mode: 'full-access', title: 'How should Codex actions be approved?', learn: 'https://developers.openai.com/codex/concepts/sandboxing#how-you-control-it' });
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
