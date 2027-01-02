// BSD 3-Clause License
// Copyright (c) 2026-2027, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * Install under a turn's error that its agent's program is not installed: once the install finds the program, the
 * message whose turn ended that way is sent again, once, as it went (its words, its attachments, the IDE context that
 * went with it), and the page says so in VS Code's language. Nothing goes again when the install does not find the
 * program, when anything was sent in the conversation since, or a second time for the same error.
 */
const test = require('node:test');
const assert = require('node:assert/strict');
const path = require('path');
const { resendOf } = require('../../src/ui/install-resend');
const P = require('../../media/chat.js');
const { ChatPanel } = require('../../src/ui/chat-panel');
const { createFakeVscode, createFakePanel, Uri } = require('./fake-vscode');
const { createFakeConversation } = require('./fake-conversation');
const chatText = require('./page-text');

const ROOT = path.join(__dirname, '..', '..');
const PAGE = chatText.script();
const NOT_INSTALLED = { type: 'turnEnd', reason: 'error', error: { kind: 'notInstalled', message: 'Codex is not installed.', notInstalled: true, engine: 'codex' } };
const IMAGE = { mediaType: 'image/png', data: 'iVBORw0KGgo=', name: 'square.png' };

const until = async (fn, ms = 5000, what = 'it') => {
  for (const end = Date.now() + ms; Date.now() < end;) { if (fn()) return; await new Promise((r) => setTimeout(r, 10)); }
  throw new Error(`timed out waiting for ${what}`);
};

/* A Codex page whose first turn ends with the error that codex is not installed; `installed` is what Install an Agent
   answers, `turns` the turns after that. */
function setup({ installed = true, turns = [] } = {}) {
  const vscode = createFakeVscode();
  const commands = [];
  vscode.commands.executeCommand = async (...args) => { commands.push(args); return args[0] === 'agentTower.installAgent' ? installed : undefined; };
  const panel = createFakePanel();
  const conversation = createFakeConversation({ turns: [[NOT_INSTALLED], ...turns] });
  conversation.engine = 'codex';
  const calls = [];
  const send = conversation.send;
  conversation.send = (text, extra, steps) => { calls.push({ text, extra }); return send(text, extra, steps); };
  const chat = new ChatPanel({ vscode, panel, extensionUri: Uri.file(ROOT), conversation, listModels: async () => [], respond: () => {}, now: () => Date.now() });
  panel.fromPage({ type: 'ready' });
  const notice = () => chat.state.items.find((it) => it.kind === 'notice' && it.install);
  return { vscode, panel, conversation, chat, commands, calls, notice };
}

test('resendOf: the last send when it is the failed turn\'s message and nothing was sent since', () => {
  const last = { msg: { type: 'send', text: 'hello' }, ide: '', text: 'hello' };
  const items = [{ id: 'i1', kind: 'user', turn: 't1', text: 'hello' }, { id: 'i2', kind: 'notice', turn: 't1', install: { engine: 'codex', name: 'Codex' } }];
  const s = { items, turn: null, sending: [], queued: [] };
  assert.equal(resendOf(s, 'i2', last), last);
  assert.equal(resendOf({ ...s, items: [...items, { id: 'i3', kind: 'user', turn: 't2', text: 'other' }] }, 'i2', last), null, 'something sent since');
  assert.equal(resendOf({ ...s, turn: { id: 't2' } }, 'i2', last), null, 'a turn runs');
  assert.equal(resendOf({ ...s, sending: [{ id: 'x', text: 'y' }] }, 'i2', last), null, 'one is on its way');
  assert.equal(resendOf({ ...s, queued: [{ id: 'q' }] }, 'i2', last), null, 'one waits in the queue');
  assert.equal(resendOf(s, 'i2', { ...last, text: 'another' }), null, 'the last send was another message');
  assert.equal(resendOf({ ...s, items: [items[1]] }, 'i2', last), last, 'a message given back unsent has no row: the last send');
  assert.equal(resendOf({ ...s, items: [items[0], { id: 'i2', kind: 'notice', turn: 't1' }] }, 'i2', last), null, 'an error with no Install');
  assert.equal(resendOf(s, 'nope', last), null);
  assert.equal(resendOf(s, 'i2', null), null, 'this page sent nothing');
});

test('once the install finds the program, the message goes again with its attachments, once, and the page says so', async () => {
  const s = setup();
  try {
    s.panel.fromPage({ type: 'send', text: 'fix the build', images: [IMAGE] });
    await until(() => !!s.notice(), 5000, 'the not-installed error');
    const n = s.notice();
    assert.deepEqual(n.install, { engine: 'codex', name: 'Codex' });
    s.panel.posted.length = 0;
    s.panel.fromPage({ type: 'installAgent', engine: 'codex', notice: n.id });
    s.panel.fromPage({ type: 'installAgent', engine: 'codex', notice: n.id });
    await until(() => s.calls.length === 2, 5000, 'the message sent again');
    assert.deepEqual(s.commands.filter((c) => c[0] === 'agentTower.installAgent'), [['agentTower.installAgent', 'codex', { from: 'page' }]],
      'a second click while the install runs asks nothing more');
    assert.equal(s.calls[1].text, 'fix the build');
    assert.deepEqual(s.calls[1].extra, s.calls[0].extra, 'with what went with it the first time');
    assert.deepEqual(s.calls[1].extra.images.map((i) => i.name), ['square.png']);
    assert.deepEqual(s.panel.posted.filter((m) => m.type === 'installResent').map((m) => m.text), ['fix the build'], 'the page is told once, with its words');
    await until(() => s.chat.state.status === 'idle' && !s.chat.state.turn, 5000, 'the turn sent again to end');
    s.panel.fromPage({ type: 'installAgent', engine: 'codex', notice: n.id });
    await new Promise((r) => setTimeout(r, 50));
    assert.equal(s.calls.length, 2, 'never twice for the same error');
  } finally { s.chat.dispose(); }
});

test('nothing goes again when the install does not find the program, or when something was sent since', async () => {
  const failed = setup({ installed: false });
  try {
    failed.panel.fromPage({ type: 'send', text: 'hello' });
    await until(() => !!failed.notice(), 5000, 'the error');
    failed.panel.fromPage({ type: 'installAgent', engine: 'codex', notice: failed.notice().id });
    await until(() => failed.commands.some((c) => c[0] === 'agentTower.installAgent'), 5000, 'the install');
    await new Promise((r) => setTimeout(r, 50));
    assert.equal(failed.calls.length, 1, 'not found: nothing sent again');
    assert.equal(failed.panel.posted.some((m) => m.type === 'installResent'), false);
  } finally { failed.chat.dispose(); }
  const since = setup({ turns: [[NOT_INSTALLED]] });
  try {
    since.panel.fromPage({ type: 'send', text: 'first' });
    await until(() => !!since.notice(), 5000, 'the first error');
    const first = since.notice().id;
    since.panel.fromPage({ type: 'send', text: 'second' });
    await until(() => since.chat.state.items.filter((it) => it.kind === 'notice' && it.install).length === 2, 5000, 'the second error');
    since.panel.fromPage({ type: 'installAgent', engine: 'codex', notice: first });
    await until(() => since.commands.some((c) => c[0] === 'agentTower.installAgent'), 5000, 'the install');
    await new Promise((r) => setTimeout(r, 50));
    assert.deepEqual(since.calls.map((c) => c.text), ['first', 'second'], "the first error's message is not sent again once another went after it");
  } finally { since.chat.dispose(); }
});

test("the page's line is in VS Code's language, and its Install button names the error it is under", () => {
  assert.deepEqual(P.INSTALL_RESENT, { en: 'Installed. Sent your last message again.', zh: '已安装，重新发送了刚才的消息。', 'zh-tw': '已安裝，重新傳送了剛才的訊息。' });
  assert.equal(P.installResentWords('zh-cn'), '已安装，重新发送了刚才的消息。');
  assert.equal(P.installResentWords('en'), 'Installed. Sent your last message again.');
  assert.equal(P.installResentWords(''), 'Installed. Sent your last message again.');
  assert.match(PAGE, /api\.postMessage\(\{ type: 'installAgent', engine: w, notice: b\.dataset\.notice \|\| '' \}\);/);
  assert.match(PAGE, /entry\.installBtn\.dataset\.notice = String\(item\.id \|\| ''\);/);
  assert.match(PAGE, /\} else if \(m\.type === 'installResent'\) \{[\s\S]*?showNote\(P\.installResentWords\(supBadge\.ui\)\);/);
});
