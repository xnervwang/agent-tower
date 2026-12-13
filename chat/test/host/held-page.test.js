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
