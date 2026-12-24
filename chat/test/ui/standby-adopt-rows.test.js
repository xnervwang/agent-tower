// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * The first message of a Codex conversation that waits (the sidebar's, its standsBy()), which the conversation started
 * for it takes over the page of (src/ui/chat-panel.js adoptsPage). The page that waited may have drawn the message as it
 * sent it before the other one takes the page over, or not, as the two race: where it has, the row it drew stays the
 * row the page shows; the view the page's 'ready' gets keeps the rows it reports having where they are the view's first
 * rows, of the same kinds, and is drawn whole otherwise. The page reports its rows, by id and kind, in the 'ready' it
 * answers 'adopt' with.
 *
 * The page here is a model of media/chat.js: a reset forgets every row and makes the view's rows anew, an update fills a
 * row it has in place and adds the others (upsert); the last test holds chat.js to that.
 */
const test = require('node:test');
const assert = require('node:assert/strict');
const path = require('path');
const { ChatPanel } = require('../../src/ui/chat-panel');
const { createFakeVscode, createFakePanel, Uri } = require('./fake-vscode');
const chatText = require('./page-text');

const ROOT = path.join(__dirname, '..', '..');
const PAGE = chatText.script();
const TEXT = 'Hold steady, side first message';
const drained = () => new Promise((r) => setImmediate(r));
const until = async (fn, ms = 5000) => {
  const end = Date.now() + ms;
  for (;;) {
    const v = await fn();
    if (v || Date.now() > end) return v;
    await new Promise((r) => setTimeout(r, 10));
  }
};

/* A Codex conversation in /w/app with no message yet; `waits`, one with no thread that stands by. */
function codexConversation(id, waits = false) {
  return { id, engine: 'codex', cwd: '/w/app', on: () => () => {}, send: async () => ({}), abort() {}, setModel: async () => {}, ...(waits ? { standsBy: () => true } : {}) };
}

/* The page's log: its rows by id, each with the element drawn for it. */
function pageModel() {
  let rows = new Map();
  let made = 0;
  const make = (item) => ({ el: { made: ++made }, item });
  return {
    take(m) {
      if (!m) return;
      if (m.type === 'reset') rows = new Map((m.items || []).filter((it) => it.kind !== 'figures').map((it) => [it.id, make(it)]));
      else if (m.type === 'update') {
        for (const it of m.items || []) {
          if (it.kind === 'figures') continue;
          const r = rows.get(it.id);
          if (r) r.item = it; else rows.set(it.id, make(it));
        }
      }
    },
    /* What the page reports with its 'ready' after 'adopt'. */
    reported: () => [...rows.values()].map((r) => ({ id: r.item.id, kind: r.item.kind })),
    el: (id) => (rows.get(id) ? rows.get(id).el : null),
    users: () => [...rows.values()].filter((r) => r.item.kind === 'user').map((r) => [r.item.id, r.item.text, r.item.sending === true]),
  };
}

/* The page of the conversation that waited, with its first message sent; with `drawn`, once the panel has posted it
   the row it shows the message in as it sends. The page model has taken what was posted. */
async function waitingPage(vscode, page, { drawn }) {
  const panel = createFakePanel();
  const chat = new ChatPanel({ vscode, panel, extensionUri: Uri.file(ROOT), conversation: codexConversation('01a20000-0000-7000-8000-00000000dd01', true),
    listModels: async () => [], respond: () => {}, startAnew: () => new Promise(() => {}) });
  panel.fromPage({ type: 'ready' });
  await drained();
  panel.fromPage({ type: 'send', text: TEXT });
  if (drawn) {
    const shown = await until(() => panel.posted.some((m) => m && m.type === 'update' && (m.items || []).some((it) => it.kind === 'user')));
    assert.ok(shown, 'the page that waited is posted the message as it sends');
  }
  for (const m of panel.posted) page.take(m);
  chat.dispose();
  return panel;
}

/* The panel of the conversation started for the message, which takes the page over; the page answers its 'adopt' with
   a 'ready' that reports `rows` (the page model's own where not given). What it posts after that goes to the page. */
async function takeOver(vscode, page, rows) {
  const panel = createFakePanel();
  panel.adoptsPage = { text: TEXT };
  const chat = new ChatPanel({ vscode, panel, extensionUri: Uri.file(ROOT), conversation: codexConversation('01a20000-0000-7000-8000-00000000dd02'), listModels: async () => [], respond: () => {} });
  await drained();
  const told = panel.posted.findIndex((m) => m && m.type === 'adopt');
  assert.ok(told >= 0, 'the page is told the conversation it shows now');
  for (const m of panel.posted.slice(0, told + 1)) page.take(m);
  const from = panel.posted.length;
  panel.fromPage({ type: 'ready', tz: 'UTC', bookmarks: [], rows: rows || page.reported() });
  await drained();
  const after = panel.posted.slice(from);
  for (const m of after) page.take(m);
  return { chat, panel, after };
}

test('the row the page that waited drew its first message in as it sent is the row the page shows once the conversation started for it takes the page over', async () => {
  const vscode = createFakeVscode();
  const page = pageModel();
  await waitingPage(vscode, page, { drawn: true });
  assert.deepStrictEqual(page.users(), [['i1', TEXT, true]], 'the page that waited shows the message as it sends');
  const before = page.el('i1');
  const { chat, after } = await takeOver(vscode, page);
  try {
    assert.deepStrictEqual(page.users(), [['i1', TEXT, true]], 'one row of the message, as it sends');
    assert.strictEqual(page.el('i1'), before, 'drawn in the row it was drawn in, not taken out and made again');
    assert.deepStrictEqual(after.filter((m) => m && m.type === 'reset').length, 0, 'the view comes without a reset');
    assert.ok(after.some((m) => m && m.type === 'update' && m.head), 'with the conversation\'s head');
  } finally { chat.dispose(); }
});

test('a page whose waiting panel was let go before it posted the message gets the message once', async () => {
  const vscode = createFakeVscode();
  const page = pageModel();
  await waitingPage(vscode, page, { drawn: false });
  assert.deepStrictEqual(page.users(), [], 'the message did not reach the page that waited');
  const { chat } = await takeOver(vscode, page);
  try {
    assert.deepStrictEqual(page.users(), [['i1', TEXT, true]], 'the view the page gets shows it, as it sends');
  } finally { chat.dispose(); }
});

test('a page whose rows are not the view\'s first rows of the same kinds gets the view whole', async () => {
  const vscode = createFakeVscode();
  for (const rows of [[{ id: 'i1', kind: 'aside' }], [{ id: 'i2', kind: 'user' }], [{ id: 'i1', kind: 'user' }, { id: 'i2', kind: 'user' }], 'i1']) {
    const page = pageModel();
    const { chat, after } = await takeOver(vscode, page, rows);
    try {
      const reset = after.filter((m) => m && m.type === 'reset');
      assert.strictEqual(reset.length, 1, `rows ${JSON.stringify(rows)}: the view comes whole`);
      assert.deepStrictEqual((reset[0].items || []).filter((i) => i.kind === 'user').map((i) => [i.id, i.text]), [['i1', TEXT]], 'with the message');
    } finally { chat.dispose(); }
  }
});

test('the page reports its rows with the ready it answers adopt with, and draws a reset anew and an update in place', () => {
  const at = PAGE.indexOf("} else if (m.type === 'adopt') {");
  assert.ok(at > 0, 'the page hears adopt');
  const body = PAGE.slice(at, PAGE.indexOf('} else if (', at + 10));
  assert.match(body, /const rows = ordered\.filter\(\(e\) => e\.item && typeof e\.item\.id === 'string'\)\.map\(\(e\) => \(\{ id: e\.item\.id, kind: e\.item\.kind \}\)\);/,
    'its rows in the order it shows them, by id and kind');
  assert.match(body, /api\.postMessage\(\{ type: 'ready', tz: zone, bookmarks: \[\.\.\.marked\], rows, tellsTaken: true \}\);/, 'with the ready');
  const reset = PAGE.slice(PAGE.indexOf("if (m.type === 'reset') {"), PAGE.indexOf("} else if (m.type === 'update') {"));
  assert.match(reset, /\n\s*nodes\.clear\(\);\n/, 'a reset forgets the rows it had');
  assert.match(reset, /makeRows\(m\.items \|\| \[\], \(\) => \{\n\s*log\.replaceChildren\(\);/, 'and puts the rows it makes in their place');
  const up = PAGE.slice(PAGE.indexOf('  function upsert(item) {'), PAGE.indexOf('  /* ---------- a part that could not be drawn ---------- */'));
  assert.match(up, /let entry = nodes\.get\(item\.id\);/, 'an update fills the row it has');
  assert.match(up, /if \(!entry\) \{\n\s*entry = create\(item\);/, 'and makes one it has not');
});
