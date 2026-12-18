// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * A chat panel with the conversation's bookmark store (src/ui/chat-panel.js opts.marks, src/host/bookmark-store.js):
 * every row a Claude Code or OpenCode page has Bookmark under is kept for the conversation and found again in the
 * page of a tab opened anew, a block in the middle of a turn's reply included, and one put on while the turn still
 * runs. A bookmark is named by the message before its row and the row's place among the rows of its kind after that
 * message (src/ui/fork-marks.js), so the error a turn ended with, which can be bookmarked too, moves no reply's
 * bookmark along: one kept before error rows could be bookmarked is still on its reply.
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
const HOME = fs.mkdtempSync(path.join(os.tmpdir(), 'at-bookmark-rows-'));
const T = Date.parse('2026-03-02T10:00:00Z');
const settle = () => new Promise((r) => setTimeout(r, 30));

/* A Claude Code conversation the test plays events into. */
function conversation(id) {
  const listeners = new Set();
  return {
    id, engine: 'claude', cwd: '/w/app',
    on(fn) { listeners.add(fn); return () => listeners.delete(fn); },
    fire(ev) { for (const fn of [...listeners]) fn(ev); },
    send() {}, abort() {}, setModel: async () => {},
  };
}
/* The pages of one store's conversations, as the extension keeps them: a change on one page reaches the others. */
function pages(dir) {
  const store = createBookmarkStore({ dir: path.join(HOME, dir) });
  const chats = new Set();
  const marks = { get: (id) => store.get(id), set: (id, list, from) => { store.set(id, list); for (const c of chats) if (c !== from && c.conversation.id === id) c.postKeptMarks(store.get(id)); return true; } };
  const open = (conv) => {
    const panel = createFakePanel();
    const chat = new ChatPanel({ vscode: createFakeVscode(), panel, extensionUri: Uri.file(ROOT), conversation: conv, listModels: async () => [], respond() {}, marks });
    chats.add(chat);
    return { panel, chat, close: () => { chats.delete(chat); chat.dispose(); } };
  };
  return { store, open };
}
const marksOf = (x) => x.panel.posted.filter((m) => m.type === 'marks').map(({ now, ...m }) => m);
const texts = (chat) => chat.state.items.filter((it) => it.kind === 'text');

/* One turn of three blocks of reply with a command between each two, as Claude Code answers. */
const threeBlocks = (end) => [
  { type: 'turnStart', turnId: 'turn-1', at: T },
  { type: 'userMessage', text: 'Check the importer and fix it.', messageId: 'msg_u1', at: T },
  { type: 'text', delta: 'First I read the importer.', replyId: 'msg_a1', at: T + 1000 },
  { type: 'toolCall', id: 'call-1', name: 'Bash', input: { command: 'cat importer.js' }, replyId: 'msg_a1', at: T + 1100 },
  { type: 'toolResult', id: 'call-1', content: 'module.exports = {}', isError: false, at: T + 1200 },
  { type: 'text', delta: 'The importer exports nothing, so I add its reader.', replyId: 'msg_a2', at: T + 2000 },
  { type: 'toolCall', id: 'call-2', name: 'Bash', input: { command: 'npm test' }, replyId: 'msg_a2', at: T + 2100 },
  { type: 'toolResult', id: 'call-2', content: 'ok', isError: false, at: T + 2200 },
  { type: 'text', delta: 'The tests pass now.', replyId: 'msg_a3', at: T + 3000 },
  ...(end ? [{ type: 'turnEnd', turnId: 'turn-1', reason: 'endTurn', at: T + 4000 }] : []),
];

test('a bookmark on the second of a turn\'s three blocks of reply is kept and is on that block in a tab opened again', async () => {
  const { store, open } = pages('three-blocks');
  const A = conversation('ses_bookmarkrows000000000001');
  const first = open(A);
  try {
    for (const ev of threeBlocks(true)) A.fire(ev);
    first.panel.fromPage({ type: 'ready', bookmarks: [] });
    await settle();
    const [, second] = texts(first.chat);
    assert.ok(second, 'the turn has three blocks of reply');
    assert.ok(forkMarks.bookmarkable(first.chat.state.items).has(second.id), 'the host takes a bookmark on a block in the middle of the reply');
    first.panel.fromPage({ type: 'bookmarks', ids: [second.id] });
    const kept = store.get(A.id) || [];
    assert.strictEqual(kept.length, 1, `the conversation keeps the bookmark: ${JSON.stringify(kept)}`);
  } finally { first.close(); }

  /* The last tab closed, the conversation opened again: its page is built anew from the same events. */
  const B = conversation(A.id);
  const again = open(B);
  try {
    for (const ev of threeBlocks(true)) B.fire(ev);
    again.panel.fromPage({ type: 'ready', bookmarks: [] });
    await settle();
    const [, second] = texts(again.chat);
    assert.deepStrictEqual(marksOf(again), [{ type: 'marks', all: [second.id] }], 'the page opened again has the bookmark on the second block');
  } finally { again.close(); }
});

test('a bookmark put on a block of reply while its turn runs is kept, and is on it once the turn has ended and in a tab opened again', async () => {
  const { store, open } = pages('running');
  const A = conversation('ses_bookmarkrows000000000002');
  const first = open(A);
  const other = open(A);
  try {
    first.panel.fromPage({ type: 'ready', bookmarks: [] });
    other.panel.fromPage({ type: 'ready', bookmarks: [] });
    for (const ev of threeBlocks(false).slice(0, 6)) A.fire(ev);
    await settle();
    const [one, two] = texts(first.chat);
    first.panel.fromPage({ type: 'bookmarks', ids: [one.id, two.id] });
    assert.strictEqual((store.get(A.id) || []).length, 2, `both kept while the turn runs: ${JSON.stringify(store.get(A.id))}`);
    const told = marksOf(other);
    assert.deepStrictEqual(told[told.length - 1], { type: 'marks', all: [one.id, two.id] }, 'another page of the conversation is given both');
    for (const ev of threeBlocks(true).slice(6)) A.fire(ev);
    await settle();
  } finally { first.close(); other.close(); }
  const B = conversation(A.id);
  const again = open(B);
  try {
    for (const ev of threeBlocks(true)) B.fire(ev);
    again.panel.fromPage({ type: 'ready', bookmarks: [] });
    await settle();
    const [one, two] = texts(again.chat);
    assert.deepStrictEqual(marksOf(again), [{ type: 'marks', all: [one.id, two.id] }], 'both are on their blocks in a tab opened again');
  } finally { again.close(); }
});

test('a page whose saved state has a bookmark on a block in the middle of a reply gives it to a conversation that keeps none yet', async () => {
  const { store, open } = pages('saved-state');
  const A = conversation('ses_bookmarkrows000000000003');
  const page = open(A);
  try {
    for (const ev of threeBlocks(true)) A.fire(ev);
    const [, second] = texts(page.chat);
    page.panel.fromPage({ type: 'ready', bookmarks: [second.id] });
    await settle();
    assert.strictEqual((store.get(A.id) || []).length, 1, `kept for the conversation: ${JSON.stringify(store.get(A.id))}`);
    assert.deepStrictEqual(keptMarks.place(page.chat.state.items, store.get(A.id)), { ids: [second.id], left: [] }, 'and named so that the view finds it again');
  } finally { page.close(); }
});

/* Your message, a turn that failed, and a turn that went on with no new message of yours, which replied. */
const ERROR = 'API Error: Connection refused (ECONNREFUSED)';
const failedThenOn = [
  { type: 'turnStart', turnId: 'turn-1', at: T },
  { type: 'userMessage', text: 'Fetch the statements.', messageId: 'msg_u1', at: T },
  { type: 'turnEnd', turnId: 'turn-1', reason: 'error', error: { kind: 'unavailable', message: ERROR }, at: T + 1000 },
  { type: 'turnStart', turnId: 'turn-2', at: T + 2000 },
  { type: 'text', delta: 'The statements are fetched.', replyId: 'msg_a1', at: T + 2500 },
  { type: 'turnEnd', turnId: 'turn-2', reason: 'endTurn', at: T + 3000 },
];

test('after a turn that failed and one that went on with no new message, a bookmark kept before error rows could be bookmarked is still on its reply', async () => {
  const { store, open } = pages('failed-then-on');
  const A = conversation('ses_bookmarkrows000000000004');
  /* As a build that numbered the replies after a message without the error rows kept the bookmark on the reply. */
  store.set(A.id, [{ messageId: 'msg_u1', nth: 0, said: keptMarks.digest('Fetch the statements.') }]);
  const page = open(A);
  try {
    for (const ev of failedThenOn) A.fire(ev);
    page.panel.fromPage({ type: 'ready', bookmarks: [] });
    await settle();
    const reply = page.chat.state.items.find((it) => it.kind === 'text');
    const failed = page.chat.state.items.find((it) => it.kind === 'notice' && it.turnError === true);
    assert.ok(reply && failed, 'the view has the failed row and the reply');
    assert.deepStrictEqual(marksOf(page), [{ type: 'marks', all: [reply.id] }], 'the kept bookmark is on the reply, not on the failed row');

    /* Both bookmarked now: each is named apart from the other, and both are found again. */
    page.panel.fromPage({ type: 'bookmarks', ids: [failed.id, reply.id] });
    const kept = store.get(A.id) || [];
    assert.strictEqual(kept.length, 2, `both kept: ${JSON.stringify(kept)}`);
    assert.deepStrictEqual(keptMarks.place(page.chat.state.items, kept).ids.slice().sort(), [failed.id, reply.id].sort(), 'each found on its own row');
    assert.deepStrictEqual(keptMarks.name(page.chat.state.items, [reply.id]), [{ messageId: 'msg_u1', nth: 0, said: keptMarks.digest('Fetch the statements.') }],
      'the reply is named as before error rows could be bookmarked');
  } finally { page.close(); }
});
