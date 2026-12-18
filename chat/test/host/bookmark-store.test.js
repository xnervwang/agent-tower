// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * src/host/bookmark-store.js and a chat page's panel with it (src/ui/chat-panel.js opts.marks): each conversation's
 * bookmarks kept in the extension's global storage, by the records their replies follow, so a tab opened again, the
 * sidebar and another window show the same ones; a deleted conversation's go with it.
 */
const test = require('node:test');
const assert = require('node:assert');
const fs = require('fs');
const os = require('os');
const path = require('path');
const { ChatPanel } = require('../../src/ui/chat-panel');
const { createFakeVscode, createFakePanel, Uri } = require('../ui/fake-vscode');
const { createBookmarkStore } = require('../../src/host/bookmark-store');
const forkMarks = require('../../src/ui/fork-marks');
const keptMarks = require('../../src/ui/kept-marks');

const ROOT = path.join(__dirname, '..', '..');
const HOME = fs.mkdtempSync(path.join(os.tmpdir(), 'at-bookmarks-'));

test('the store saves each conversation\'s bookmarks in a file of its own: null when none were saved, [] when all were removed', () => {
  const dir = path.join(HOME, 'store-a');
  const s = createBookmarkStore({ dir });
  assert.strictEqual(s.get('ses_bookmarks00000000000001'), null);
  assert.strictEqual(s.set('ses_bookmarks00000000000001', [{ messageId: 'msg_1', nth: 0 }, { messageId: 'msg_2', nth: 1, extra: 'x' }, { messageId: '', nth: 0 }, { nth: 2 }]), true);
  assert.deepStrictEqual(s.get('ses_bookmarks00000000000001'), [{ messageId: 'msg_1', nth: 0 }, { messageId: 'msg_2', nth: 1 }], 'only bookmarks, as named');
  assert.ok(fs.existsSync(path.join(dir, 'ses_bookmarks00000000000001.json')));
  assert.deepStrictEqual(createBookmarkStore({ dir }).get('ses_bookmarks00000000000001'), [{ messageId: 'msg_1', nth: 0 }, { messageId: 'msg_2', nth: 1 }], 'read again, as by another window');
  s.set('ses_bookmarks00000000000001', []);
  assert.deepStrictEqual(s.get('ses_bookmarks00000000000001'), []);
  assert.strictEqual(s.set('../escape', [{ messageId: 'm', nth: 0 }]), false, 'an id that is not a file name keeps nothing');
  assert.strictEqual(s.set('', []), false);
  const many = Array.from({ length: forkMarks.MARKS_MAX + 5 }, (_, i) => ({ messageId: `msg_${i}`, nth: 0 }));
  s.set('ses_bookmarks00000000000002', many);
  assert.strictEqual(s.get('ses_bookmarks00000000000002').length, forkMarks.MARKS_MAX, 'the newest MARKS_MAX');
  s.drop(['ses_bookmarks00000000000001', 'ses_bookmarks00000000000009']);
  assert.strictEqual(s.get('ses_bookmarks00000000000001'), null);
  assert.ok(!fs.existsSync(path.join(dir, 'ses_bookmarks00000000000001.json')));
});

test('the store keeps a bookmark on any block of reply and on a turn\'s error by its place, and one with no place or two names it by one', () => {
  const s = createBookmarkStore({ dir: path.join(HOME, 'store-places') });
  const id = 'ses_bookmarks00000000000003';
  s.set(id, [{ messageId: 'msg_1', text: 2, said: 'a-1' }, { messageId: 'msg_1', error: 0 }, { messageId: 'msg_2', nth: 1 }, { messageId: 'msg_3', text: -1 }, { messageId: 'msg_4', text: 1.5 }, { messageId: 'msg_5', error: 1, text: 3 }]);
  assert.deepStrictEqual(s.get(id), [{ messageId: 'msg_1', text: 2, said: 'a-1' }, { messageId: 'msg_1', error: 0 }, { messageId: 'msg_2', nth: 1 }, { messageId: 'msg_5', error: 1 }]);
});

/* A conversation the test plays events into, with one turn: your message with its record, a reply, the turn's end. */
function conversation(id) {
  const listeners = new Set();
  const c = {
    id, engine: 'opencode', cwd: '/w/app',
    on(fn) { listeners.add(fn); return () => listeners.delete(fn); },
    fire(ev) { for (const fn of [...listeners]) fn(ev); },
    send() {}, abort() {}, setModel: async () => {},
  };
  return c;
}
const T = Date.parse('2026-03-02T10:00:00Z');
const turn = (c) => {
  c.fire({ type: 'turnStart', turnId: 'turn-1', at: T });
  c.fire({ type: 'userMessage', text: 'What does the importer do?', messageId: 'msg_u1', at: T });
  c.fire({ type: 'text', delta: 'The importer reads bank statements.', at: T + 1000 });
  c.fire({ type: 'turnEnd', turnId: 'turn-1', reason: 'endTurn', at: T + 2000 });
};
const settle = () => new Promise((r) => setTimeout(r, 30));
const SAID = keptMarks.digest('What does the importer do?');

test('a panel saves its page\'s bookmarks with the conversation; a page opened again gets all of them; another page of the same conversation is told of a change', async () => {
  const store = createBookmarkStore({ dir: path.join(HOME, 'store-b') });
  const chats = new Set();
  const marks = { get: (id) => store.get(id), set: (id, list, from) => { store.set(id, list); for (const c of chats) if (c !== from && c.conversation.id === id) c.postKeptMarks(store.get(id)); return true; } };
  const open = (conv) => {
    const panel = createFakePanel();
    const chat = new ChatPanel({ vscode: createFakeVscode(), panel, extensionUri: Uri.file(ROOT), conversation: conv, listModels: async () => [], respond() {}, marks });
    chats.add(chat);
    return { panel, chat };
  };
  const A = conversation('ses_bookmarks0000000000000a');
  const a1 = open(A);
  /* A second page of A, as the sidebar showing it or a tab opened again, which loads once A has a bookmark. */
  const a2 = open(A);
  const other = open(conversation('ses_bookmarks0000000000000b'));
  const marksOf = (x) => x.panel.posted.filter((m) => m.type === 'marks').map(({ now, ...m }) => m);
  try {
    turn(A);
    const reply = a1.chat.state.items.find((it) => it.kind === 'text');
    assert.ok(reply && forkMarks.bookmarkable(a1.chat.state.items).has(reply.id), 'the turn has a reply that can be bookmarked');
    a1.panel.fromPage({ type: 'ready', bookmarks: [] });
    other.panel.fromPage({ type: 'ready', bookmarks: [] });
    await settle();
    assert.strictEqual(store.get(A.id), null, 'nothing kept before a bookmark is set');

    a1.panel.fromPage({ type: 'bookmarks', ids: [reply.id] });
    assert.deepStrictEqual(store.get(A.id), [{ messageId: 'msg_u1', nth: 0, said: SAID }], 'saved by the record and the text of the message the reply answers');
    assert.deepStrictEqual(marksOf(other), [], 'a page of another conversation hears nothing');

    /* A's second page loads: its own saved state kept none. */
    a2.panel.fromPage({ type: 'ready', bookmarks: [] });
    await settle();
    const got = marksOf(a2);
    assert.deepStrictEqual(got[got.length - 1], { type: 'marks', all: [reply.id] }, 'it gets A\'s bookmarks whole');
    assert.deepStrictEqual(a2.chat.pageMarks, [reply.id]);

    /* Taken off on the second page: the first hears of it. */
    const before = a1.panel.posted.length;
    a2.panel.fromPage({ type: 'bookmarks', ids: [] });
    assert.deepStrictEqual(store.get(A.id), [], 'an empty list is saved too');
    assert.deepStrictEqual(a1.panel.posted.slice(before).filter((m) => m.type === 'marks').map(({ now, ...m }) => m), [{ type: 'marks', all: [] }]);
    const again = a2.panel.posted.length;
    a2.panel.fromPage({ type: 'bookmarks', ids: [] });
    assert.strictEqual(a2.panel.posted.length, again, 'the page that made the change is sent nothing back');
  } finally { a1.chat.dispose(); a2.chat.dispose(); other.chat.dispose(); }
});

test('a page with saved bookmarks gives them to its conversation when the conversation has none saved', async () => {
  const store = createBookmarkStore({ dir: path.join(HOME, 'store-c') });
  const A = conversation('ses_bookmarks0000000000000c');
  const panel = createFakePanel();
  const chat = new ChatPanel({ vscode: createFakeVscode(), panel, extensionUri: Uri.file(ROOT), conversation: A, listModels: async () => [], respond() {},
    marks: { get: (id) => store.get(id), set: (id, list) => store.set(id, list) } });
  try {
    turn(A);
    const reply = chat.state.items.find((it) => it.kind === 'text');
    panel.fromPage({ type: 'ready', bookmarks: [reply.id] });
    await settle();
    assert.deepStrictEqual(store.get(A.id), [{ messageId: 'msg_u1', nth: 0, said: SAID }]);
    assert.deepStrictEqual(panel.posted.filter((m) => m.type === 'marks').length, 0, 'the page keeps its own, untouched');
  } finally { chat.dispose(); }
});

test('a bookmark whose message has another record now, as when the page is drawn from the transcript, is found by the message\'s words', () => {
  const items = [
    { id: 'i1', kind: 'user', turn: 't1', messageId: 'rec-from-transcript-1', text: 'What does the importer do?' },
    { id: 'i2', kind: 'text', turn: 't1', text: 'It reads bank statements.' },
    { id: 'i3', kind: 'figures', turn: 't1' },
    { id: 'i4', kind: 'user', turn: 't2', messageId: 'rec-from-transcript-2', text: 'And the exporter?' },
    { id: 'i5', kind: 'text', turn: 't2', text: 'It writes CSV.' },
    { id: 'i6', kind: 'figures', turn: 't2' },
  ];
  const named = keptMarks.name(items, ['i5']);
  assert.deepStrictEqual(named, [{ messageId: 'rec-from-transcript-2', nth: 0, said: keptMarks.digest('And the exporter?') }]);
  assert.deepStrictEqual(keptMarks.place(items, named), { ids: ['i5'], left: [] }, 'by its record');
  const live = [{ messageId: 'sent-while-it-ran', nth: 0, said: keptMarks.digest('What does the importer do?') }];
  assert.deepStrictEqual(keptMarks.place(items, live), { ids: ['i2'], left: [] }, 'by the words of its message');
  const gone = [{ messageId: 'sent-while-it-ran', nth: 0, said: keptMarks.digest('A message no longer here') }];
  assert.deepStrictEqual(keptMarks.place(items, gone), { ids: [], left: gone }, 'kept for a view that shows it');
  assert.deepStrictEqual(keptMarks.place(items, [{ messageId: 'rec-from-transcript-1', nth: 0 }]), { ids: ['i2'], left: [] }, 'one saved without its message\'s words is found by the record alone');
  assert.strictEqual(keptMarks.digest('  What does\nthe importer do? '), keptMarks.digest('What does the importer do?'), 'spaces and line breaks aside');
});
