// BSD 3-Clause License
// Copyright (c) 2026-2027, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * The stand-in app-server (test/fake-codex-app-server.js) with FAKE_CODEX_KEEP keeps its threads' turns in that file as
 * Codex keeps a rollout, so that one started after it with the same file, as after a window's reload, gives a thread back
 * with its turns (the window step cx-reply-flicker checks the page's rows after the window's reload on it): the message
 * that started each turn, the items it completed and how it ended; and the ids it makes are none of the kept ones.
 * With FAKE_CODEX_PAGES too, thread/turns/list pages a kept thread's turns as Codex 0.177 does, so that the Codex engine
 * (src/engines/codex/history-read.js) reads a long one from its latest turns and the turns before them a page at a time,
 * as the long run's Codex conversations are read; without it the app-server has no thread/turns/list.
 * Without the file, a thread the app-server does not know is resumed with the one earlier turn, as before.
 */
const test = require('node:test');
const assert = require('node:assert/strict');
const cp = require('child_process');
const fs = require('fs');
const os = require('os');
const path = require('path');

const FAKE = path.join(__dirname, '..', '..', 'fake-codex-app-server.js');
const historyRead = require('../../../src/engines/codex/history-read');

/* An app-server of the stand-in with `env`: request(method, params) resolves to the answer, notified(method, test)
   to the first notification of `method` that `test` takes, and end() to its exit once its input has ended. */
function server(env) {
  const child = cp.spawn(process.execPath, [FAKE, 'app-server'], { env: { ...process.env, ...env }, stdio: ['pipe', 'pipe', 'inherit'] });
  const waiting = new Map();
  const notes = [];
  const watchers = [];
  let n = 0, buf = '';
  child.stdout.setEncoding('utf8');
  child.stdout.on('data', (d) => {
    buf += d;
    let i;
    while ((i = buf.indexOf('\n')) >= 0) {
      const m = JSON.parse(buf.slice(0, i));
      buf = buf.slice(i + 1);
      if (m.id !== undefined && !m.method && waiting.has(m.id)) { waiting.get(m.id)(m); waiting.delete(m.id); }
      else if (m.method) { notes.push(m); for (const w of watchers.slice()) w(m); }
    }
  });
  const exited = new Promise((r) => child.on('exit', r));
  return {
    request: (method, params) => new Promise((resolve) => { const id = ++n; waiting.set(id, resolve); child.stdin.write(`${JSON.stringify({ id, method, params })}\n`); }),
    notified: (method, take) => new Promise((resolve) => {
      const hit = notes.find((m) => m.method === method && take(m.params));
      if (hit) return resolve(hit.params);
      const w = (m) => { if (m.method === method && take(m.params)) { watchers.splice(watchers.indexOf(w), 1); resolve(m.params); } };
      return watchers.push(w);
    }),
    end: () => { child.stdin.end(); return exited; },
  };
}

/* Starts a thread on `s` and runs one turn of the stand-in's own (a reply, a command, a change of a file) with `text`;
   resolves to the thread's id once the turn has ended. */
async function oneTurn(s, text) {
  const started = await s.request('thread/start', { cwd: '/w' });
  const id = started.result.thread.id;
  const turn = await s.request('turn/start', { threadId: id, input: [{ type: 'text', text }] });
  await s.notified('turn/completed', (p) => p.threadId === id && p.turn.id === turn.result.turn.id);
  return id;
}

test('with FAKE_CODEX_KEEP, an app-server started after another with the same file gives its thread back with its turn', async () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'fake-codex-keep-'));
  const env = { FAKE_CODEX_KEEP: path.join(dir, 'threads.json') };
  const first = server(env);
  const id = await oneTurn(first, 'Look at the parser');
  await first.end();

  const second = server(env);
  try {
    const resumed = await second.request('thread/resume', { threadId: id, excludeTurns: true });
    assert.equal(resumed.result.thread.id, id, 'thread/resume gives the thread');
    const read = await second.request('thread/read', { threadId: id, includeTurns: true });
    const turns = read.result.thread.turns;
    assert.equal(turns.length, 1, 'with the one turn it had, not the one earlier turn a thread it does not know is given');
    assert.equal(turns[0].status, 'completed', 'which ended as it did');
    assert.deepEqual(turns[0].items.map((i) => i.type), ['userMessage', 'reasoning', 'agentMessage', 'commandExecution', 'fileChange'],
      'the message that started it first, then the items it completed in the order they completed');
    assert.deepEqual(turns[0].items[0].content, [{ type: 'text', text: 'Look at the parser', text_elements: [] }], 'the message as it was sent');
    assert.equal(turns[0].items[2].text, 'Running it.', 'and the reply whole');
    const next = await second.request('thread/start', { cwd: '/w' });
    assert.notEqual(next.result.thread.id, id, 'a thread it starts has an id none of the kept ones has');
    const unknown = await second.request('thread/read', { threadId: '01a2ffff-0000-7000-8000-00000000abcd', includeTurns: true });
    assert.deepEqual(unknown.result.thread.turns, [], 'a thread it does not know has no turns');
  } finally {
    await second.end();
  }
});

test('with FAKE_CODEX_PAGES, a kept thread\'s turns come a page at a time, newest first, and the Codex engine reads the latest of a long one first', async () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'fake-codex-pages-'));
  const env = { FAKE_CODEX_KEEP: path.join(dir, 'threads.json'), FAKE_CODEX_PAGES: '1' };
  const first = server(env);
  const id = await oneTurn(first, 'ask 1');
  for (let n = 2; n <= 7; n++) {
    const turn = await first.request('turn/start', { threadId: id, input: [{ type: 'text', text: `ask ${n}` }] });
    await first.notified('turn/completed', (p) => p.threadId === id && p.turn.id === turn.result.turn.id);
  }
  await first.end();

  const second = server(env);
  const asked = (t) => t.items[0].content[0].text;
  try {
    await second.request('thread/resume', { threadId: id, excludeTurns: true });
    const newest = (await second.request('thread/turns/list', { threadId: id, itemsView: 'full', sortDirection: 'desc', limit: 5 })).result;
    assert.deepEqual(newest.data.map(asked), ['ask 7', 'ask 6', 'ask 5', 'ask 4', 'ask 3'], 'the newest five, newest first');
    assert.equal(historyRead.cursorOrdinal(newest.nextCursor) !== null, true, 'and a cursor naming a place in the rollout');
    const rest = (await second.request('thread/turns/list', { threadId: id, itemsView: 'full', sortDirection: 'desc', limit: 5, cursor: newest.nextCursor })).result;
    assert.deepEqual(rest.data.map(asked), ['ask 2', 'ask 1'], 'then the turns before them');
    assert.equal(rest.nextCursor, null);
    const bare = (await second.request('thread/turns/list', { threadId: id, itemsView: 'notLoaded', sortDirection: 'asc', limit: 100 })).result;
    assert.deepEqual(bare.data.map((t) => t.items.length), [0, 0, 0, 0, 0, 0, 0], 'without their items unless asked for them');

    /* The engine's own reads, over a client that gives each answer's result or throws its error. */
    const client = { request: async (method, params) => { const m = await second.request(method, params); if (m.error) throw Object.assign(new Error(m.error.message), { code: m.error.code }); return m.result; } };
    const latest = await historyRead.readLatest(client, id);
    assert.deepEqual(latest.thread.turns.map(asked), ['ask 3', 'ask 4', 'ask 5', 'ask 6', 'ask 7'], 'the engine opens it from its latest five turns');
    assert.ok(latest.earlier && latest.earlier.cursor, 'with the turns before them still to read');
    const before = await historyRead.readBefore(client, id, latest.earlier.cursor);
    assert.deepEqual(before.thread.turns.map(asked), ['ask 1', 'ask 2']);
    assert.equal(before.earlier, null, 'and none before those');
  } finally {
    await second.end();
  }
  const plain = server({ FAKE_CODEX_KEEP: env.FAKE_CODEX_KEEP });
  try {
    const none = await plain.request('thread/turns/list', { threadId: id, itemsView: 'full', sortDirection: 'desc', limit: 5 });
    assert.match(none.error.message, /unknown method/, 'without FAKE_CODEX_PAGES there is no thread/turns/list, as on an older Codex');
  } finally {
    await plain.end();
  }
});

test('without FAKE_CODEX_KEEP, an app-server started after another resumes the thread with the one earlier turn', async () => {
  const first = server({ FAKE_CODEX_KEEP: '' });
  const id = await oneTurn(first, 'Look at the parser');
  await first.end();
  const second = server({ FAKE_CODEX_KEEP: '' });
  try {
    await second.request('thread/resume', { threadId: id, excludeTurns: true });
    const read = await second.request('thread/read', { threadId: id, includeTurns: true });
    assert.deepEqual(read.result.thread.turns.map((t) => t.items.map((i) => i.text || (i.content && i.content[0].text))), [['Earlier question', 'Earlier answer']]);
  } finally {
    await second.end();
  }
});
