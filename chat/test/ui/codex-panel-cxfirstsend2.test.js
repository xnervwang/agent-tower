// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * The first message of a new Codex conversation on the page it was typed on, which the conversation started for it
 * takes over (src/ui/chat-panel.js adoptsPage, in the sidebar and in a tab): the message shows at the time the page is
 * taken over, and keeps that time once Codex gives it back, so that each row of its turn says how long after the message
 * it came, as on a page the conversation was opened on (media/chat.js turnSent, stampIn). A message row with no time
 * leaves every row of its turn without that delay.
 */
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const path = require('path');
const vmod = require('vm');
const { ChatPanel } = require('../../src/ui/chat-panel');
const { createFakeVscode, createFakePanel, Uri } = require('./fake-vscode');
const KIT = require('../../media/kit.js');
const chatText = require('./page-text');
const { pageHook } = require('./page-hook');

const ROOT = path.join(__dirname, '..', '..');
const PAGE = chatText.script();
const drained = () => new Promise((r) => setImmediate(r));
const until = async (fn, ms = 5000) => {
  const end = Date.now() + ms;
  for (;;) {
    const v = await fn();
    if (v || Date.now() > end) return v;
    await new Promise((r) => setTimeout(r, 10));
  }
};

/* Today at 09:53:31, so that the times are written without a day. */
const T0 = (() => { const d = new Date(); d.setHours(9, 53, 31, 0); return d.getTime(); })();

/* A Codex conversation in /w/app with no message yet, whose events emit() sends. */
function codexConversation(id) {
  const heard = new Set();
  return {
    id, engine: 'codex', cwd: '/w/app', send: async () => ({}), abort() {}, setModel: async () => {},
    on: (fn) => { heard.add(fn); return () => heard.delete(fn); },
    emit: (ev) => { for (const fn of [...heard]) fn(ev); },
  };
}

/* The rows the page has now: the whole view of its last reset, with the updates since put in by id. */
function shownRows(posted) {
  const at = posted.map((m) => m && m.type).lastIndexOf('reset');
  if (at < 0) return [];
  const rows = new Map();
  for (const m of posted.slice(at)) for (const it of (m && (m.type === 'reset' || m.type === 'update') ? m.items : null) || []) rows.set(it.id, it);
  return [...rows.values()];
}

/* A stand-in for the nodes of a row's time line: its text, the node after it, and its classes. */
function node(cls = '') {
  const n = { textContent: '', cls, next: null, prev: null };
  n.classList = { contains: (c) => n.cls.split(' ').includes(c) };
  Object.defineProperty(n, 'nextElementSibling', { get: () => n.next });
  n.after = (x) => { x.next = n.next; x.prev = n; n.next = x; };
  n.remove = () => { if (n.prev) n.prev.next = n.next; };
  return n;
}

/* What the page writes on the time lines of `rows`, its own code run on its own: a message keeps the time its turn was
   sent; a thinking row and a reply write their time, then how long after that message they came. */
function timeLines(rows) {
  const cut = (from, to) => {
    const a = PAGE.indexOf(from), b = PAGE.indexOf(to, a);
    assert.ok(a >= 0 && b > a, `chat.js has the part from ${JSON.stringify(from)}`);
    return PAGE.slice(a, b);
  };
  assert.match(PAGE, /entry\.time\.textContent = stamp\(item\.at\);\n\s*if \(item\.turn != null && item\.at\) turnSent\.set\(item\.turn, item\.at\);/,
    'a message keeps the time its turn was sent, when it has a turn and a time');
  const ctx = { KIT, hook: pageHook({ AGENT: 'Codex' }), el: (tag, cls) => node(cls) };
  vmod.runInNewContext(`${cut("  const p2 = (n) => String(n).padStart(2, '0');", '  const DAYS = [')}\n${cut("  /* The time each turn's message was sent", "  /* The figures over a call's row")}
    this.stampIn = stampIn; this.turnSent = turnSent; this.stamp = stamp;`, ctx);
  const out = [];
  for (const it of rows) {
    const time = node('time');
    if (it.kind === 'user') { time.textContent = it.at ? ctx.stamp(it.at) : ''; if (it.turn != null && it.at) ctx.turnSent.set(it.turn, it.at); }
    else if (it.kind === 'reasoning' || it.kind === 'text') ctx.stampIn(time, it);
    else continue;
    out.push([it.kind, time.textContent, time.next ? time.next.textContent : '']);
  }
  return out;
}

test('the panel that takes over a page shows the first message at the time it does, which the message keeps once Codex gives it back, and its turn\'s rows say how long after it they came', async () => {
  const vscode = createFakeVscode();
  const panel = createFakePanel();
  panel.adoptsPage = { text: 'Think it over before you answer.' };
  const conv = codexConversation('01a20000-0000-7000-8000-00000000cc02');
  let now = T0;
  const chat = new ChatPanel({ vscode, panel, extensionUri: Uri.file(ROOT), conversation: conv, listModels: async () => [], respond: () => {}, now: () => now });
  try {
    await drained();
    panel.fromPage({ type: 'ready' });
    await drained();
    const first = shownRows(panel.posted).filter((i) => i.kind === 'user');
    assert.deepStrictEqual(first.map((i) => [i.text, i.at]), [['Think it over before you answer.', T0]], 'the message shows at the time the page was taken over');
    /* Codex starts the turn and gives the message back; its thinking starts at once, its reply 4 seconds later. */
    now = T0 + 40;
    conv.emit({ type: 'turnStart', turnId: 'turn-think', at: T0 + 30 });
    conv.emit({ type: 'userMessage', text: 'Think it over before you answer.', at: T0 + 40 });
    conv.emit({ type: 'reasoning', delta: 'Weighing the two ways to round the totals', at: T0 + 60 });
    now = T0 + 4100;
    conv.emit({ type: 'text', delta: 'Round each line, then add them up.', at: T0 + 4100 });
    const rows = await until(() => { const r = shownRows(panel.posted); return r.some((i) => i.kind === 'text') ? r : null; });
    assert.ok(rows, 'the page gets the reply');
    const user = rows.find((i) => i.kind === 'user');
    assert.deepStrictEqual([user.at, user.turn, rows.filter((i) => i.kind === 'user').length], [T0, 'turn-think', 1], 'given back, the message keeps that time, in the turn it started, in one row');
    assert.deepStrictEqual(timeLines(rows), [
      ['user', '09:53:31', ''],
      ['reasoning', '09:53:31', '0s'],
      ['text', '09:53:35', '4s'],
    ], 'the thinking row 0s after the message, the reply 4s after it, as on a page the conversation was opened on');
  } finally { chat.dispose(); }
});

test('the time line of a message row with no time gives its turn no delays: the page measures them from it', () => {
  const rows = [
    { kind: 'user', id: 'i1', turn: 't', at: 0, text: 'x' },
    { kind: 'reasoning', id: 'i2', turn: 't', at: T0 + 60, text: 'y' },
    { kind: 'text', id: 'i3', turn: 't', at: T0 + 4100, text: 'z' },
  ];
  assert.deepStrictEqual(timeLines(rows).map((r) => r[2]), ['', '', ''], 'which is why the message row must have one');
});
