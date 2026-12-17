// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * The page of a chat tab whose conversation another program has open (src/host/held-page.js): the history its engine
 * reads without opening it, the banner, Retry, and a message box that reaches nothing.
 */
const test = require('node:test');
const assert = require('node:assert/strict');
const path = require('path');
const { createHeldPage, REFUSED } = require('../../src/host/held-page');
const { ChatPanel } = require('../../src/ui/chat-panel');
const { createFakeVscode, createFakePanel, Uri } = require('../ui/fake-vscode');

const ROOT = path.join(__dirname, '..', '..');
const ID = '01a27300-0000-7000-8000-0000000000aa';
const settle = (ms = 20) => new Promise((r) => setTimeout(r, ms));
const HISTORY = [
  { type: 'turnStart', turnId: 't1', at: 1000 },
  { type: 'userMessage', messageId: 'u1', text: 'Fix the build', at: 1000 },
  { type: 'text', delta: 'Done.', at: 1100 },
  { type: 'turnEnd', turnId: 't1', reason: 'endTurn', at: 1200 },
];

function setup({ engines = null, engineOf = () => 'codex' } = {}) {
  const vscode = createFakeVscode();
  const reads = [];
  const codex = { readHistory: async (id) => { reads.push(id); return HISTORY; } };
  const all = engines || { codex };
  const made = [];
  const logs = [];
  const heldPage = createHeldPage({
    backend: { engine: (e) => all[e] || null, engineOf },
    folderOf: (id) => (id === ID ? '/work/proj' : ''),
    makePanel: (opts) => { const c = new ChatPanel({ ...opts, vscode, extensionUri: Uri.file(ROOT) }); made.push({ opts, chat: c }); return c; },
    log: (l) => logs.push(l),
  });
  return { heldPage, reads, made, logs, codex };
}
const kinds = (chat) => chat.state.items.map((it) => it.kind);

test('the tab shows the history the engine reads, with the banner, and sends nothing to anybody', async () => {
  const s = setup();
  const panel = createFakePanel();
  const retried = [];
  const view = s.heldPage(panel, { sessionId: ID, engine: 'codex', banner: { text: 'Open in codex exec in ~/proj. This tab opens it here once it is closed there.', retry: true }, retry: () => retried.push(1) });
  assert.ok(view);
  await settle();
  assert.deepEqual(s.reads, [ID]);
  const { chat, opts } = s.made[0];
  assert.equal(opts.conversation.engine, 'codex');
  assert.equal(opts.conversation.cwd, '/work/proj');
  assert.ok(kinds(chat).includes('user') && kinds(chat).includes('text'), `the history is drawn: ${kinds(chat)}`);
  assert.match(panel.webview.html, /data-agent="Codex"/);

  panel.fromPage({ type: 'ready' });
  await settle();
  assert.deepEqual(panel.posted.filter((m) => m.type === 'readOnly').map((m) => m.text), ['Open in codex exec in ~/proj. This tab opens it here once it is closed there.']);
  panel.fromPage({ type: 'retry' });
  await settle();
  assert.deepEqual(retried, [1]);
  await assert.rejects(opts.conversation.send('hi'), { message: REFUSED });
  await assert.rejects(opts.respond('r1', 'allowOnce'), { message: REFUSED });

  view.banner({ text: 'Opening this conversation here…', retry: true, busy: true });
  await settle();
  const { type, text, retry, busy } = panel.posted.filter((m) => m.type === 'readOnly').pop();
  assert.deepEqual({ type, text, retry, busy }, { type: 'readOnly', text: 'Opening this conversation here…', retry: true, busy: true });
  view.dispose();
  assert.equal(chat.disposed, true);
});

test('refresh reads the history again, and a read that answers after a newer one is not drawn', async () => {
  const s = setup();
  const answers = [];
  s.codex.readHistory = (id) => new Promise((resolve) => { s.reads.push(id); answers.push(resolve); });
  const view = s.heldPage(createFakePanel(), { sessionId: ID, engine: 'codex', banner: { text: 'Open in another Codex process.', retry: true }, retry: () => {} });
  view.refresh();
  await settle();
  assert.equal(answers.length, 2);
  answers[1](HISTORY.slice(0, 2));
  await settle();
  answers[0](HISTORY);
  await settle();
  const { chat } = s.made[0];
  assert.ok(!kinds(chat).includes('text'), 'the older, longer read did not replace the newer one');
  assert.ok(kinds(chat).includes('user'));
  view.dispose();
});

test('an engine without readHistory, or none, gives no page; a failed read is logged and leaves the banner', async () => {
  assert.equal(setup({ engines: { claude: {} }, engineOf: () => 'claude' }).heldPage(createFakePanel(), { sessionId: ID, engine: '', banner: { text: 'x' } }), null);
  assert.equal(setup({ engineOf: () => '' }).heldPage(createFakePanel(), { sessionId: ID, engine: '', banner: { text: 'x' } }), null);
  const s = setup({ engineOf: () => 'codex' });
  s.codex.readHistory = async () => { throw new Error('thread/read failed'); };
  const panel = createFakePanel();
  const view = s.heldPage(panel, { sessionId: ID, engine: '', banner: { text: 'Open in another Codex process.', retry: true }, retry: () => {} });
  assert.ok(view, 'the engine comes from engineOf when the error did not name it');
  await settle();
  assert.ok(s.logs.some((l) => l.includes('thread/read failed')));
  panel.fromPage({ type: 'ready' });
  await settle();
  assert.equal(panel.posted.filter((m) => m.type === 'readOnly').length, 1);
  view.dispose();
});

/* A turn that runs on in the Agent Tower background process, as its peek gives it: no end yet. */
const RUNNING = [
  { type: 'turnStart', turnId: 't1', at: 1000 },
  { type: 'userMessage', messageId: 'u1', text: 'Wait a minute, then reply.', at: 1000 },
  { type: 'toolCall', id: 'call-1', name: 'bash', input: { command: 'sleep 60' }, at: 1050 },
  { type: 'foreground', toolId: 'call-1', at: 1060 },
];

/* A page of a conversation whose turn runs in the background process, reading `events` and doing what it asks with
   `act`, whose answers are `answers` by method. */
function livePage({ live = true, takes = true, answers = {}, later = null } = {}) {
  const s = setup({ engines: { claude: {} }, engineOf: () => 'claude' });
  const acted = [];
  const kept = [];
  const box = { events: RUNNING.slice() };
  const panel = createFakePanel();
  const view = s.heldPage(panel, {
    sessionId: ID, engine: 'claude', banner: { text: 'Running in the Agent Tower background process.', retry: true, busy: false, ...(live ? { live: true } : {}) },
    retry: () => {}, read: async () => box.events,
    act: (method, params) => { acted.push([method, params]); const a = answers[method]; return typeof a === 'function' ? a(params) : Promise.resolve(a); },
    takes: () => takes,
    later: later || ((text, extra) => kept.push([text, extra])),
  });
  return { s, panel, view, acted, kept, box, chat: () => s.made[0].chat };
}
const queuedTexts = (chat) => (chat.state.queued || []).map((q) => q.text);

test('while its turn runs in the background process, the page sends a message there, which shows queued until the history has it', async () => {
  let taken = null;
  const t = livePage({ answers: { send: () => new Promise((resolve) => { taken = resolve; }) } });
  t.panel.fromPage({ type: 'ready' });
  await settle();
  const banner = t.panel.posted.filter((m) => m.type === 'readOnly').pop();
  assert.equal(banner.live, true, 'the page gets the banner with its box in use');
  t.panel.fromPage({ type: 'send', text: 'Then reply heldqueued.' });
  await settle();
  assert.deepEqual(t.acted.map(([m, p]) => [m, p.text, typeof p.op]), [['send', 'Then reply heldqueued.', 'string']], 'the message goes to the background process, with an operation id');
  assert.deepEqual(queuedTexts(t.chat()), ['Then reply heldqueued.'], 'and shows queued behind the turn');
  t.view.refresh();
  await settle();
  assert.deepEqual(queuedTexts(t.chat()), ['Then reply heldqueued.'], 'a history read again that does not have it yet leaves it queued');
  t.box.events = [...RUNNING, { type: 'userMessage', messageId: 'h1', text: 'Then reply heldqueued.', held: true, at: 1100 }];
  t.view.refresh();
  await settle();
  assert.deepEqual(queuedTexts(t.chat()), [], 'once the history has it, the page shows it as the history does');
  assert.deepEqual((t.chat().state.held || []).map((h) => h.text), ['Then reply heldqueued.']);
  taken({ end: { type: 'turnEnd', turnId: 't2', reason: 'endTurn' } });
  await settle();
  assert.deepEqual(t.kept, [], 'nothing is kept for later');
  t.view.dispose();
});

test("the page's Stop, Esc and Run in background reach the turn in the background process", async () => {
  const t = livePage({ answers: { abort: true, runInBackground: 'moved' } });
  t.panel.fromPage({ type: 'ready' });
  await settle();
  t.panel.fromPage({ type: 'abort' });
  t.panel.fromPage({ type: 'runInBackground', toolId: 'call-1', from: 'card' });
  await settle();
  assert.deepEqual(t.acted, [['abort', {}], ['runInBackground', { toolId: 'call-1' }]]);
  const moved = t.panel.posted.filter((m) => m.type === 'runInBackground').pop();
  assert.deepEqual(moved && { toolId: moved.toolId, outcome: moved.outcome }, { toolId: 'call-1', outcome: 'moved' }, "the background process's answer comes back to the page");
  t.view.dispose();
});

test('a message the background process did not take, as it had let go of the conversation, is kept for the tab to send once, and stays queued', async () => {
  const t = livePage({ answers: { send: () => Promise.reject(Object.assign(new Error('The conversation is not open in the conversation host.'), { code: 'notOpen' })) } });
  t.panel.fromPage({ type: 'ready' });
  await settle();
  t.panel.fromPage({ type: 'send', text: 'Reply heldlater.' });
  await settle(40);
  assert.deepEqual(t.kept.map((k) => k[0]), ['Reply heldlater.'], 'kept once for the tab');
  t.view.refresh();
  await settle();
  assert.deepEqual(queuedTexts(t.chat()), ['Reply heldlater.'], 'and still shown queued until the tab opens the conversation');
  assert.equal(t.panel.posted.filter((m) => m.type === 'unsent').length, 0, 'not given back to the box as unsent');
  t.view.dispose();

  const none = livePage({ answers: { send: () => Promise.reject(Object.assign(new Error('no host'), { code: 'noHost' })) } });
  none.panel.fromPage({ type: 'ready' });
  await settle();
  none.panel.fromPage({ type: 'send', text: 'Reply heldnone.' });
  await settle(40);
  assert.deepEqual(none.kept.map((k) => k[0]), ['Reply heldnone.'], 'as when no background process answers');
  none.view.dispose();
});

test('the box sends nothing while no turn runs there, or while the background process takes nothing from the tab; once it does, the box is in use', async () => {
  const off = livePage({ live: false, answers: { abort: true } });
  off.panel.fromPage({ type: 'ready' });
  await settle();
  off.panel.fromPage({ type: 'send', text: 'hello' });
  await settle();
  assert.deepEqual(off.acted, [], 'with no turn there, nothing is sent');
  assert.notEqual(off.panel.posted.filter((m) => m.type === 'readOnly').pop().live, true);
  off.view.dispose();

  let takes = false;
  const s = setup({ engines: { claude: {} }, engineOf: () => 'claude' });
  const acted = [];
  const panel = createFakePanel();
  const view = s.heldPage(panel, { sessionId: ID, engine: 'claude', banner: { text: 'Running there.', retry: true, live: true }, retry: () => {},
    read: async () => RUNNING, act: async (m, p) => { acted.push([m, p]); return null; }, takes: () => takes });
  panel.fromPage({ type: 'ready' });
  await settle();
  panel.fromPage({ type: 'send', text: 'hello' });
  await settle();
  assert.deepEqual(acted, [], 'a background process that gives no key takes nothing');
  assert.notEqual(panel.posted.filter((m) => m.type === 'readOnly').pop().live, true);
  takes = true;
  view.refresh();
  await settle();
  assert.equal(panel.posted.filter((m) => m.type === 'readOnly').pop().live, true, 'its peek gave a key: the box is in use');
  view.banner({ text: 'Running work in the background there.', retry: true, busy: false });
  await settle();
  assert.notEqual(panel.posted.filter((m) => m.type === 'readOnly').pop().live, true, 'the turn over, with work in the background there: out of use again');
  view.dispose();
});
