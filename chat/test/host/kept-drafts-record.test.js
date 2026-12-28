// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * Words not sent survive the extension host starting again while the window stays (src/host/kept-drafts.js): VS Code
 * keeps the chat tab's page, the new host cannot answer it, so the window opens the tab again with a new page that has
 * no saved state, and the drafts the old host kept in memory are gone. The window records each page's draft in the
 * global state, which outlives the host and the window's first folder being added, and a new page of the conversation
 * whose box is empty once it has loaded gets it back. A page that keeps nothing when it closes takes its draft out of
 * the record.
 */
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const path = require('path');
const { keepClosedDraft, createDraftRecord, followDrafts, KEY } = require('../../src/host/kept-drafts');

const INDEX = fs.readFileSync(path.join(__dirname, '..', '..', 'index.js'), 'utf8');

/* A global state: what one extension host writes, the next one reads. */
function memento() {
  const data = new Map();
  return { data, keys: () => [...data.keys()], get: (k, d) => (data.has(k) ? JSON.parse(data.get(k)) : d),
    update: async (k, v) => { if (v === undefined) data.delete(k); else data.set(k, JSON.stringify(v)); } };
}
const kept = (memo) => [...memo.data.keys()].filter((k) => k.startsWith(KEY)).map((k) => k.slice(KEY.length)).sort();
/* A chat page of conversation `id`: its webview's messages go to fromPage(); `box` is what its message box holds. */
function chatPage(id, { box = '', inSidebar = false } = {}) {
  const listeners = [];
  const composed = [];
  const asked = [];
  const chat = {
    conversation: { id }, disposed: false, keptDraft: '', box,
    panel: { inSidebar },
    draftText: async (ms) => { asked.push(ms); return chat.box; },
    compose: (p) => { composed.push(p); chat.box = p.draft; },
  };
  const panel = { inSidebar, webview: { onDidReceiveMessage: (fn) => { listeners.push(fn); return { dispose() { listeners.splice(listeners.indexOf(fn), 1); } }; } } };
  const fromPage = (m) => { if (m.type === 'draftKept') chat.keptDraft = m.text; for (const fn of [...listeners]) fn(m); };
  return { chat, panel, fromPage, composed, asked, listeners };
}
const settle = () => new Promise((r) => setImmediate(r));

test('the record keeps the draft each conversation last saved, takes out a blank one, and keeps the ones saved last', () => {
  const memo = memento();
  let clock = 0;
  const r = createDraftRecord({ memo, max: 3, now: () => ++clock });
  r.set('a', 'words of a');
  r.set('b', 'words of b');
  assert.equal(r.get('a'), 'words of a');
  assert.equal(createDraftRecord({ memo }).get('b'), 'words of b', 'another extension host reads what this one wrote');
  r.set('a', '   ');
  assert.equal(r.get('a'), '', 'a blank box takes its draft out');
  r.set('c', 'c'); r.set('d', 'd');
  memo.data.set('another.extension.key', JSON.stringify(1));
  r.set('e', 'e');
  assert.deepEqual(kept(memo), ['c', 'd', 'e'], 'only the ones saved last are kept, each under a key of its own');
  assert.equal(memo.data.has('another.extension.key'), true, 'the other keys of the state are left alone');
  r.set('c', ''); r.set('d', ''); r.set('e', '');
  assert.deepEqual(kept(memo), [], 'nothing left, nothing written');
  assert.equal(createDraftRecord({ memo: null }).get('a'), '', 'without a global state nothing is kept');
  memo.data.set(`${KEY}x`, JSON.stringify(['not', 'a', 'record']));
  assert.equal(createDraftRecord({ memo }).get('x'), '', 'a value that is not a record is ignored');
});

test("what a page saves goes into the record; after the host restarts, the tab's new page gets it back", async () => {
  const memo = memento();
  const before = createDraftRecord({ memo });
  const old = chatPage('cx1');
  followDrafts({ chat: old.chat, panel: old.panel, record: before, chats: new Set([old.chat]) });
  old.fromPage({ type: 'draftKept', text: 'half a thought' });
  assert.equal(before.get('cx1'), 'half a thought');
  /* The old host stops without the page closing; the new one opens the tab again with a page of no saved state. */
  const after = createDraftRecord({ memo });
  const fresh = chatPage('cx1');
  followDrafts({ chat: fresh.chat, panel: fresh.panel, record: after, chats: new Set([fresh.chat]), askMs: 1500 });
  assert.deepEqual(fresh.composed, [], 'nothing goes into the box before the page has loaded');
  fresh.fromPage({ type: 'ready' });
  await settle();
  assert.deepEqual(fresh.asked, [1500], 'once it has loaded, the page is asked what its box holds');
  assert.deepEqual(fresh.composed, [{ draft: 'half a thought' }], 'its empty box gets the draft');
});

test('a box that holds words of its own, or a conversation with another page open, gets nothing', async () => {
  const memo = memento();
  const r = createDraftRecord({ memo });
  r.set('cx1', 'recorded words');
  const restored = chatPage('cx1', { box: 'words VS Code restored with the page' });
  followDrafts({ chat: restored.chat, panel: restored.panel, record: r, chats: new Set([restored.chat]) });
  restored.fromPage({ type: 'ready' });
  await settle();
  assert.deepEqual(restored.composed, [], 'a page restored with its own state keeps it');
  const one = chatPage('cx1', { box: 'typed here' });
  const two = chatPage('cx1');
  followDrafts({ chat: two.chat, panel: two.panel, record: r, chats: new Set([one.chat, two.chat]) });
  two.fromPage({ type: 'ready' });
  await settle();
  assert.deepEqual([two.asked, two.composed], [[], []], 'while another page of it is open, that page has the box');
});

test("closing a page takes its draft out of the record unless the window keeps it; a closed Codex tab's is kept", () => {
  const memo = memento();
  const r = createDraftRecord({ memo });
  const drafts = new Map();
  const close = (p, engine, chats) => {
    const f = followDrafts({ chat: p.chat, panel: p.panel, record: r, chats });
    p.fromPage({ type: 'draftKept', text: `words of ${p.chat.conversation.id}` });
    f.close(keepClosedDraft({ chat: p.chat, chats, drafts, engine }));
    return p;
  };
  const cx = close(chatPage('cx1'), 'codex', new Set());
  assert.equal(r.get('cx1'), 'words of cx1', 'a Codex tab keeps its draft, in memory and in the record');
  assert.equal(drafts.get('cx1'), 'words of cx1');
  assert.equal(cx.listeners.length, 0, 'the closed page is no longer followed');
  close(chatPage('oc1'), 'opencode', new Set());
  assert.equal(r.get('oc1'), '', 'an OpenCode tab keeps none, as before: its next page opens empty');
  close(chatPage('cc1'), 'claude', new Set());
  assert.equal(r.get('cc1'), '', 'nor does a Claude Code tab');
  close(chatPage('oc2', { inSidebar: true }), 'opencode', new Set());
  assert.equal(r.get('oc2'), 'words of oc2', "the sidebar keeps the draft of every agent's conversation it leaves");
  const p = chatPage('cc2');
  const twin = chatPage('cc2');
  const both = new Set([p.chat, twin.chat]);
  const f = followDrafts({ chat: p.chat, panel: p.panel, record: r, chats: both });
  p.fromPage({ type: 'draftKept', text: 'words of cc2' });
  f.close(keepClosedDraft({ chat: p.chat, chats: both, drafts, engine: 'claude' }));
  assert.equal(r.get('cc2'), 'words of cc2', 'while another page of it stays open, the draft stays for that page');
});

test("after a restart an OpenCode tab's box gets back what it held when the host stopped", async () => {
  const memo = memento();
  const old = chatPage('oc1');
  followDrafts({ chat: old.chat, panel: old.panel, record: createDraftRecord({ memo }), chats: new Set([old.chat]) });
  old.fromPage({ type: 'draftKept', text: 'not sent yet' });
  const fresh = chatPage('oc1');
  followDrafts({ chat: fresh.chat, panel: fresh.panel, record: createDraftRecord({ memo }), chats: new Set([fresh.chat]) });
  fresh.fromPage({ type: 'ready' });
  await settle();
  assert.deepEqual(fresh.composed, [{ draft: 'not sent yet' }], 'the restart leaves its box as it was, as for Codex');
});

test('the window follows each page with the record in the global state, and hands the closing page what it kept', () => {
  assert.match(INDEX, /const draftRecord = createDraftRecord\(\{ memo: context\.globalState \}\);/);
  const added = INDEX.indexOf('chats.add(chat);');
  const follow = INDEX.indexOf('const keptDraft = followDrafts({ chat, panel, record: draftRecord, chats });');
  assert.ok(added > 0 && follow > added && follow - added < 400, 'the page is followed once it is among the window\'s pages');
  const at = INDEX.indexOf('panel.onDidDispose(() => { off();');
  const dispose = INDEX.slice(at, at + 400);
  assert.match(INDEX, /const keepDraft = \(text\) => keepClosedDraft\(\{ chat, chats, drafts, engine: conv\.engine, text \}\);/);
  assert.match(dispose, /keptDraft\.close\(keepDraft\(\), keepDraft\);/, 'and what the page sends once its panel is gone, as keepClosedDraft would keep it');
  assert.ok(dispose.indexOf('keptDraft.close(') < dispose.indexOf('chats.delete(chat)'), 'while the page is still among the window\'s pages');
  assert.match(INDEX, /const forgetDeleted = \(id\) => \{ drafts\.delete\(id\); draftRecord\.set\(id, ''\);/, 'a deleted conversation leaves no draft behind');
});
