// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * The slash menu of the sidebar's home page while it is Codex's, as Codex's home page has it (src/host/codex-cmds.js
 * homeAsk, src/host/chat-sidebar.js): Feedback sends the report with no conversation once the user says yes; MCP lists
 * Codex's servers by name; Status is Codex's /status with no conversation; Init says an AGENTS.md is there already or
 * starts a conversation with Codex's request to write one, with what the page picked, and home() says whether the
 * folder takes Init at all. A Codex conversation's page hears where it is, for its background.
 */
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const os = require('os');
const path = require('path');
const sidebarMod = require('../../src/host/chat-sidebar');
const cmds = require('../../src/host/codex-cmds');
const { INIT_PROMPT, INIT_EXISTS } = require('../../../src/engines/codex/review-init');

const settle = () => new Promise((r) => setTimeout(r, 20));
class Emitter {
  constructor() { this.fns = new Set(); this.event = (fn) => { this.fns.add(fn); return { dispose: () => this.fns.delete(fn) }; }; }
  fire(v) { for (const fn of [...this.fns]) fn(v); }
  dispose() { this.fns.clear(); }
}

function make({ folder = fs.mkdtempSync(path.join(os.tmpdir(), 'home-slash-')), answer = 'Send to OpenAI', engine = {} } = {}) {
  const asked = [], sent = [], status = [], mcp = [], started = [], delivered = [];
  const vscode = {
    EventEmitter: Emitter, Uri: { file: (p) => ({ fsPath: p }) }, env: {},
    commands: { registerCommand: () => ({ dispose() {} }), executeCommand: async () => {} },
    window: { tabGroups: { activeTabGroup: { activeTab: undefined }, onDidChangeTabs: () => ({ dispose() {} }) },
      showWarningMessage: async (...a) => { asked.push(a); return answer; } },
    workspace: { isTrusted: true, workspaceFolders: [{ uri: { fsPath: folder } }], getConfiguration: () => ({ get: (k, d) => d }), onDidChangeConfiguration: () => ({ dispose() {} }) },
  };
  const codex = {
    newConversationMode: async () => ({ mode: 'ask', modes: [{ value: 'ask', name: 'Ask for approval' }] }),
    feedbackKinds: async () => [{ id: 'bug', label: 'Bug' }, { id: 'other', label: 'Other' }],
    sendFeedback: async (o) => { sent.push(o); return { feedbackId: 'thread-made-up-1' }; },
    statusInfo: async (id) => { status.push(id); return { sessionId: '', threadIds: [], context: null, limits: [], reached: '', spendCapReached: false, why: 'Not signed in with ChatGPT' }; },
    mcpServers: async (o) => { mcp.push(o); return { servers: [{ name: 'search', enabled: false, authStatus: 'unsupported' }, { name: 'notes', enabled: true, authStatus: 'oAuth' }] }; },
    ...engine,
  };
  const c = cmds.createCodexCmds({
    vscode, log: () => {}, sidebar: { current: () => '', onDidChangeLook: () => ({ dispose() {} }), tellHomePage: () => true },
    newConversationId: async (o) => { started.push(o); return 'conv-made-up-1'; }, manager: { has: () => true, onDidChange: () => ({ dispose() {} }) },
    deliver: (id, text, extra) => { delivered.push({ id, text, extra }); }, toFrontChat: async () => true, refsOfFiles: () => ({ refs: [], note: '' }),
    isChatTab: () => false, sessionOfUri: () => '', engineOf: () => 'codex', codexFound: () => true, newEngine: () => 'codex',
    codexEngine: () => codex, conversationOf: () => null,
  });
  return { c, folder, asked, sent, status, mcp, started, delivered };
}

test('home() says the slash menu offers Init in a folder of a project, not in the home folder or at a root', async () => {
  const h = make();
  assert.equal((await h.c.home()).init, true);
  h.c.dispose();
  for (const folder of [os.homedir(), path.parse(os.homedir()).root]) {
    const o = make({ folder });
    assert.equal((await o.c.home()).init, false, folder);
    o.c.dispose();
  }
});

test('Status is Codex\'s /status with no conversation: the account\'s rate limits', async () => {
  const h = make();
  const r = await h.c.homeAsk({ type: 'homeStatus' });
  assert.deepEqual(h.status, [''], 'asked of no conversation');
  assert.equal(r.type, 'homeStatus');
  assert.deepEqual([r.status.sessionId, r.status.limits, r.status.why, typeof r.now], ['', [], 'Not signed in with ChatGPT', 'number']);
  const off = make({ engine: { statusInfo: undefined } });
  assert.deepEqual(await off.c.homeAsk({ type: 'homeStatus' }), { type: 'homeStatus', error: 'Codex has not started yet.' });
  h.c.dispose(); off.c.dispose();
});

test('Status asks for the limit of the model the home page has picked, as Codex\'s /status picks the one named for it', async () => {
  const got = [];
  const h = make({ engine: { statusInfo: async (id, o) => { got.push([id, o]); return { sessionId: '', threadIds: [], context: null, limits: [],
    alert: { remainingPercent: 7, window: 'Weekly limit' } }; } } });
  const r = await h.c.homeAsk({ type: 'homeStatus', model: 'codex/gpt-made-up-spark' });
  assert.deepEqual(got, [['', { model: 'codex/gpt-made-up-spark' }]]);
  assert.deepEqual(r.status.alert, { remainingPercent: 7, window: 'Weekly limit' }, 'the alert goes to the home page too');
  await h.c.homeAsk({ type: 'homeStatus' });
  assert.deepEqual(got[1], ['', { model: '' }], 'no model picked yet');
  h.c.dispose();
});

test('MCP lists Codex\'s servers for the window\'s folder by name, each on or off and how it signs in', async () => {
  const h = make();
  const r = await h.c.homeAsk({ type: 'homeMcp', seq: 7 });
  assert.deepEqual(h.mcp, [{ cwd: h.folder }]);
  assert.deepEqual(r, { type: 'homeMcp', seq: 7, servers: [{ name: 'notes', state: 'Enabled', how: 'Authenticated (OAuth)' }, { name: 'search', state: 'Disabled', how: 'Auth unsupported' }] });
  const bad = make({ engine: { mcpServers: async () => { throw new Error('no app-server'); } } });
  assert.deepEqual(await bad.c.homeAsk({ type: 'homeMcp', seq: 1 }), { type: 'homeMcp', seq: 1, servers: [], error: 'no app-server' });
  h.c.dispose(); bad.c.dispose();
});

test('Feedback: the dialog\'s kinds, and the report sent with no conversation only once the user says yes', async () => {
  const h = make();
  assert.deepEqual(await h.c.homeAsk({ type: 'homeFeedback', open: true }), { type: 'homeFeedbackOpen', kinds: [{ id: 'bug', label: 'Bug' }, { id: 'other', label: 'Other' }] });
  assert.deepEqual(await h.c.homeAsk({ type: 'homeFeedback', classification: 'bug', reason: '  ' }), { type: 'homeFeedbackDone', ok: false, error: 'Share the details: Codex sends no feedback without them.' });
  assert.equal(h.asked.length, 0, 'nothing asked without the details');
  const r = await h.c.homeAsk({ type: 'homeFeedback', classification: 'bug', reason: 'The totals are off.', includeLogs: true });
  assert.deepEqual(r, { type: 'homeFeedbackDone', ok: true, feedbackId: 'thread-made-up-1' }, 'the dialog turns into the Feedback submitted box with the report\'s ID');
  assert.equal(h.asked[0][0], 'Send this feedback to OpenAI?');
  assert.match(h.asked[0][1].detail, /your report and Codex's diagnostic logs to OpenAI/);
  assert.deepEqual(h.sent, [{ cwd: h.folder, classification: 'bug', reason: 'The totals are off.', includeLogs: true }], 'no conversation goes with it');
  const no = make({ answer: 'Cancel' });
  assert.deepEqual(await no.c.homeAsk({ type: 'homeFeedback', classification: 'other', reason: 'x' }), { type: 'homeFeedbackDone', ok: false, cancelled: true });
  assert.deepEqual(no.sent, [], 'nothing sent without the yes');
  h.c.dispose(); no.c.dispose();
});

test('Init: with an AGENTS.md there the page says so and nothing starts; else a conversation is sent Codex\'s request', async () => {
  const h = make();
  fs.writeFileSync(path.join(h.folder, 'AGENTS.md'), '# Notes\n');
  assert.deepEqual(await h.c.homeAsk({ type: 'homeInit' }), { type: 'homeToast', text: INIT_EXISTS });
  assert.deepEqual([h.started, h.delivered], [[], []]);
  fs.renameSync(path.join(h.folder, 'AGENTS.md'), path.join(h.folder, 'AGENTS.kept.md'));
  assert.equal(await h.c.homeAsk({ type: 'homeInit', model: 'codex/gpt-5.5', effort: 'high', ide: false }), null);
  await settle();
  assert.deepEqual(h.started, [{ engine: '', where: 'sidebar', model: 'codex/gpt-5.5', effort: 'high' }], 'with the model and effort the page picked');
  assert.deepEqual(h.delivered.map((d) => [d.id, d.text]), [['conv-made-up-1', INIT_PROMPT]]);
  const home = make({ folder: os.homedir() });
  assert.equal(await home.c.homeAsk({ type: 'homeInit' }), null);
  assert.deepEqual(home.started, [], 'not in the home folder');
  h.c.dispose(); home.c.dispose();
});

test('a Codex conversation\'s page hears where it is, a tab or the sidebar, once it has loaded', () => {
  const h = make();
  for (const [panel, where] of [[{ inSidebar: true }, 'sidebar'], [{ inSidebar: false }, 'tab'], [null, 'tab']]) {
    const posts = [];
    const part = h.c.page(null, { panel, post: (m) => posts.push(m) });
    assert.equal(part.onMessage({ type: 'codexCmdsReady' }), true);
    assert.deepEqual(posts.map((m) => m.type), ['codexEnter', 'codexPlace']);
    assert.deepEqual(posts[1], { type: 'codexPlace', where });
    part.dispose();
  }
  h.c.dispose();
});

test('the home page\'s Feedback, MCP, Status and Init go to the host, Init with what the page picked, and its answer back', async () => {
  const asked = [], posts = [];
  const heard = new Set();
  const vscode = { version: '1.110.0', EventEmitter: Emitter, commands: { executeCommand: async () => {} }, env: { openExternal: async (u) => { posts.push({ opened: String(u) }); } }, Uri: { parse: (s) => s },
    window: {}, workspace: { workspaceFolders: [{ uri: { fsPath: '/w' } }], onDidChangeConfiguration: () => ({ dispose() {} }) } };
  const view = { visible: true, description: '', webview: { options: {}, html: '', postMessage: async (m) => { posts.push(m); return true; }, onDidReceiveMessage: (fn) => { heard.add(fn); return { dispose: () => heard.delete(fn) }; } },
    onDidChangeVisibility: () => ({ dispose() {} }), onDidDispose: () => ({ dispose() {} }), show() {} };
  const models = { model: 'codex/gpt-5.5', effort: 'high', models: [{ id: 'codex/gpt-5.5', name: 'GPT-5.5', efforts: ['high'] }] };
  const s = sidebarMod.createChatSidebar({ vscode, editor: { resolveCustomEditor: async () => {} }, uriOf: (id) => ({ id }), tabOf: () => null,
    home: async () => ({ modes: [{ value: 'ask', name: 'Ask' }], mode: 'ask', title: 'q', learn: '', model: models, init: true }),
    ask: async (m) => { asked.push(m); return m.type === 'homeStatus' ? { type: 'homeStatus', status: {} } : null; } });
  s.provider.resolveWebviewView(view);
  await settle();
  assert.equal(posts[0].init, true, 'the page is told the folder takes Init');
  const say = (m) => { for (const fn of heard) fn(m); };
  say({ type: 'homeStatus' });
  say({ type: 'homeMcp', seq: 3 });
  say({ type: 'homeFeedback', open: true });
  say({ type: 'homeFeedback', classification: 'bug', reason: 'r', includeLogs: false, extra: 'dropped' });
  say({ type: 'homeInit', model: 'codex/gpt-5.5', effort: 'high', mode: 'ask', ide: true, files: ['/w/a.txt', 'relative.txt'], goal: true });
  say({ type: 'homeLearn', what: 'feedback' });
  say({ type: 'homeLearn', what: 'fullAccessCyber' });
  await settle();
  assert.deepEqual(asked, [{ type: 'homeStatus' }, { type: 'homeMcp', seq: 3 }, { type: 'homeFeedback', open: true }, { type: 'homeFeedback', classification: 'bug', reason: 'r', includeLogs: false },
    { type: 'homeInit', mode: 'ask', goal: true, files: ['/w/a.txt'], model: 'codex/gpt-5.5', effort: 'high', ide: true }]);
  assert.ok(posts.some((m) => m.type === 'homeStatus'), 'the answer goes back to the page');
  assert.ok(posts.some((m) => m.opened === 'https://help.openai.com/en/articles/5722486-how-your-data-is-used-to-improve-model-performance'), 'the dialog\'s Learn more');
  assert.ok(posts.some((m) => m.opened === 'https://learn.chatgpt.com/docs/sandboxing/auto-review#configuration'), 'Learn more of Full access for a Cyber model');
  s.dispose();
});
