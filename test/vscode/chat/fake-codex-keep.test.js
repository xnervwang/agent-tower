// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * The stand-in app-server (test/fake-codex-app-server.js) with FAKE_CODEX_KEEP keeps its threads' turns in that file as
 * Codex keeps a rollout, so that one started after it with the same file, as after a window's reload, gives a thread back
 * with its turns (the window step cx-reply-flicker checks the page's rows after the window's reload on it): the message
 * that started each turn, the items it completed and how it ended; and the ids it makes are none of the kept ones.
 * Without the file, a thread the app-server does not know is resumed with the one earlier turn, as before.
 */
const test = require('node:test');
const assert = require('node:assert/strict');
const cp = require('child_process');
const fs = require('fs');
const os = require('os');
const path = require('path');

const FAKE = path.join(__dirname, '..', '..', 'fake-codex-app-server.js');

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
