// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * Each way a Claude Code conversation is started in a folder Claude Code does not trust meets the trust question before
 * its first message. The Command Palette's commands, the Conversations list's New and the side bar start it through
 * newConversationId() in index.js, and every chat page comes from show() there, which gives a Claude Code page the
 * trust gate (src/host/claude-folder-trust.js; the page's side is in test/ui/folder-trust.test.js). A supervisor's
 * --open and a message from another conversation reach it through the source's deliverAnswer() (engine-source.js
 * deliver()), which refuses what they bring while the page holds for trust (ChatPanel holdsForTrust), with the reason,
 * and puts nothing in the message box.
 */
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const path = require('path');
const { registerAll } = require('../../src/host/engine-source');
const supervisorLine = require('../../../src/supervisor-line');

const ROOT = path.join(__dirname, '..', '..');
const INDEX = fs.readFileSync(path.join(ROOT, 'index.js'), 'utf8');
const SIDEBAR = fs.readFileSync(path.join(ROOT, 'src', 'host', 'chat-sidebar.js'), 'utf8');
const CC = 'c1a0d000-1111-4222-8333-444455556666';
const CX = '01a20000-0000-7000-8000-00000000c0d1';

/* The body of the function `name` in index.js, up to the next line that closes a function at its indentation. */
function bodyOf(name) {
  const at = INDEX.indexOf(`function ${name}(`);
  assert.ok(at >= 0, `index.js has ${name}()`);
  const indent = INDEX.lastIndexOf('\n', at);
  const pad = INDEX.slice(indent + 1, at).match(/^\s*/)[0];
  const end = INDEX.indexOf(`\n${pad}}\n`, at);
  return INDEX.slice(at, end);
}

/* The Claude Code and Codex sources, with conversation CC (Claude Code) and CX (Codex) open, idle and asking before
   they run tools; `held` is what trustHeld() answers for CC. */
function sources({ held, inbound = 'accept' } = {}) {
  const registered = [];
  const drafted = [];
  const sent = [];
  const created = [];
  const snaps = new Map([[CC, { sessionId: CC, title: 'Night desk', cwd: '/w/app', activity: 'idle' }], [CX, { sessionId: CX, title: 'Release', cwd: '/w/app', activity: 'idle' }]]);
  const one = registerAll({
    vscode: { Uri: { file: (fsPath) => ({ fsPath }) }, extensions: { getExtension: () => undefined }, workspace: { isTrusted: true },
      window: { tabGroups: { activeTabGroup: { activeTab: null }, onDidChangeTabs: () => ({ dispose() {} }) } } },
    core: { registerSource: (s) => { registered.push(s); return { accepted: true, registration: { dispose() {} } }; } },
    backend: { listSessions: async () => [], onDidChangeSessions: () => ({ dispose() {} }), engineOf: (id) => (id === CC ? 'claude' : id === CX ? 'codex' : '') },
    manager: { has: (id) => snaps.has(id), snapshot: (id) => ({ ...snaps.get(id) }), list: () => [...snaps.values()], panelOf: () => null,
      send: (id, text) => sent.push([id, text]), onDidChange: () => ({ dispose() {} }),
      get: () => ({ conversation: { runsUnasked: () => false, hasThread: () => true } }) },
    open: async () => true, create: async (engine, where) => { created.push([engine, where]); return engine === 'claude' ? CC : CX; },
    isChatTab: () => false, sessionOfUri: () => '', folders: () => ['/w'], installed: () => false,
    log: () => {}, env: { CLAUDE_CONFIG_DIR: '/cfg' }, home: '/h',
    messages: { madeRequest: async () => true, draft: async (id, text) => { drafted.push([id, text]); return { outcome: 'drafted' }; } },
    ...(held === undefined ? {} : { trustHeld: async (id) => (id === CC ? held : true) }),
    inbound: () => inbound,
  });
  return { cc: registered.find((s) => s.id === 'claude-code'), cx: registered.find((s) => s.id === 'codex'), drafted, sent, created, dispose: () => one.dispose() };
}
const MESSAGE = `Message from "Release checks" (codex:${CX}), not from the user:\nRun the tests.`;

test("the Command Palette's New commands start conversations through newConversationId(), and every page comes from show() with the trust gate", () => {
  for (const [command, call] of [['newConversation', 'newConversation()'],
    ['newClaudeConversation', "newConversationId({ engine: 'claude', user: true })"], ['newConversationInSidebar', "newConversationId({ where: 'sidebar', waits: true, user: true, keepsOwn: true })"]]) {
    const line = INDEX.split('\n').find((l) => l.includes(`registerCommand(\`\${brand.prefix}.${command}\``));
    assert.ok(line && line.includes(call), `${command} calls ${call}`);
  }
  assert.match(INDEX, /const newConversation = \(\) => newConversationId\(\{ waits: true, user: true \}\)/);
  const make = bodyOf('newConversationId');
  assert.equal(INDEX.split('backend.createSession(').length, 2, 'one place makes a conversation');
  assert.ok(make.includes('backend.createSession(') && /openSession\(s\.id, where, Object\.assign\(viewColumn \? \{ viewColumn \} : \{\}/.test(make), 'and opens its page');
  assert.equal(INDEX.split('new ChatPanel(').length, 2, 'one place makes a chat page');
  assert.match(bodyOf('show'), /new ChatPanel\(\{[\s\S]*trustGate: conv\.engine === 'claude' \? folderTrust : null,/);
});

test("the Conversations list's New starts the conversation through the window's create, where the list asked", async () => {
  const t = sources();
  const r = await t.cc.runSessionAction('create', [], { where: 'sidebar' });
  assert.deepEqual([r.results[0].outcome, r.results[0].sessionId, t.created], ['done', CC, [['claude', 'sidebar']]]);
  await t.cc.runSessionAction('create', [], { where: 'tab' });
  assert.deepEqual(t.created.pop(), ['claude', 'tab']);
  t.dispose();
  assert.match(INDEX, /create: \(engine, where, opts\) => createFor\(engine, opts,\n\s*\(\) => newConversationId\(\{ temporary: [^}]*, engine, where, keepsOwn: true, \.\.\.placeHow\(opts\), \.\.\.chosenHow\(opts\), \.\.\.folderHow\(opts\) \}\)\)/,
    'the window\'s create is newConversationId(), in the folder a supervisor\'s worktree gives when it gives one');
  assert.match(INDEX, /const createFor = \(engine, opts, run\) => \(folderHow\(opts\)\.folder \? run\(\) : listCreate\(engine, [^\n]*, run, opts && opts\.first\)\);/,
    'and, without such a folder, answered at once while the dialog of an agent not installed waits (listCreate)');
});

test('New Conversation in Sidebar shows the conversation through the chat editor, so its page comes from show() as a tab\'s does', () => {
  assert.match(SIDEBAR, /editor\.resolveCustomEditor\(\{ uri: uriOf\(id\) \}, p\)/);
  assert.match(INDEX, /chatSidebar\.createChatSidebar\(\{ vscode, editor,/);
  assert.match(bodyOf('openSession'), /if \(where === 'sidebar'\) \{\s*const shown = await sidebar\.open\(id\);/);
});

test("a supervisor's word to a conversation whose page holds for trust is refused with the reason, and nothing goes into its box or is sent", async () => {
  const t = sources({ held: true });
  const word = `${supervisorLine.firstLine({ title: 'Boss', key: `codex:${CX}` })}\nStart on the release notes.`;
  const r = await t.cc.deliverAnswer(CC, word);
  assert.deepEqual([r.outcome, t.drafted, t.sent], ['notReceived', [], []]);
  assert.match(r.reason, /Claude Code does not trust its folder yet/);
  t.dispose();
  const free = sources({ held: false });
  assert.deepEqual([await free.cc.deliverAnswer(CC, word), free.sent], [{ outcome: 'submitted' }, [[CC, word]]], 'once the folder is trusted it goes in');
  free.dispose();
});

test("another conversation's message to such a conversation is refused too, even where Claude Code's setting accepts it; a Codex conversation is not held", async () => {
  const t = sources({ held: true, inbound: 'accept' });
  const r = await t.cc.deliverAnswer(CC, MESSAGE);
  assert.deepEqual([r.outcome, t.drafted.length, t.sent], ['notReceived', 0, []]);
  assert.deepEqual(await t.cx.deliverAnswer(CX, 'Carry on.'), { outcome: 'submitted' }, 'trust is Claude Code\'s: Codex is not asked about it');
  t.dispose();
  const none = sources();
  assert.deepEqual([await none.cc.deliverAnswer(CC, MESSAGE), none.drafted.length], [{ outcome: 'submitted' }, 0], 'a window without trustHeld() sends as before');
  none.dispose();
});
