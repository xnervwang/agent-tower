// BSD 3-Clause License
// Copyright (c) 2027, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * The stand-in Codex's pages of a conversation's turns, as Codex 0.177's thread/turns/list gives them
 * (test/fake-codex/turns-page.js): newest first by default, `limit` at a time, each page's cursor naming the earliest
 * turn given so that the next page begins before it, none twice and none left out, and a turn's items only in the full
 * view. The window tests' conv.js gives a conversation's turns so over the stand-in app-server, and the Codex engine
 * (src/engines/codex/history-read.js) reads a long one from its latest turns, a page at a time.
 */
const test = require('node:test');
const assert = require('node:assert/strict');
const cp = require('child_process');
const fs = require('fs');
const os = require('os');
const path = require('path');
const { turnsPage, byIndex } = require('../../fake-codex/turns-page');
const historyRead = require('../../../src/engines/codex/history-read');

const FAKE = path.join(__dirname, '..', '..', 'fake-codex-app-server.js');
const CONV = path.join(__dirname, '..', '..', 'fake-codex', 'conv.js');
const THREAD = '01a2c0de-0000-7000-8000-00000000fa9e';

const turnsOf = (n) => Array.from({ length: n }, (_, i) => ({ id: `t${i + 1}`, items: [{ type: 'agentMessage', id: `a${i + 1}`, text: `reply ${i + 1}` }] }));
const ids = (page) => page.data.map((t) => t.id);

test('a page is the newest turns first by default, limit of them, and its cursor brings the ones before it, to the first', () => {
  const all = byIndex(turnsOf(12));
  const seen = [];
  let cursor = null;
  for (let k = 0; k < 10; k++) {
    const p = turnsPage(all, { limit: 5, itemsView: 'full', ...(cursor ? { cursor } : {}) }, { threadId: THREAD });
    seen.push(ids(p));
    cursor = p.nextCursor;
    if (!cursor) break;
    assert.equal(JSON.parse(cursor).requestedThreadId, THREAD, 'the cursor names the thread');
  }
  assert.deepEqual(seen, [['t12', 't11', 't10', 't9', 't8'], ['t7', 't6', 't5', 't4', 't3'], ['t2', 't1']]);
  const asc = turnsPage(all, { sortDirection: 'asc', limit: 5 });
  assert.deepEqual(ids(asc), ['t1', 't2', 't3', 't4', 't5'], 'oldest first when asked');
  assert.deepEqual(ids(turnsPage(all, { sortDirection: 'asc', limit: 5, cursor: asc.nextCursor })), ['t6', 't7', 't8', 't9', 't10']);
  assert.deepEqual(ids(turnsPage(all, {})), ids(turnsPage(all, { sortDirection: 'desc' })), 'every turn, newest first, without a limit');
});

test('a turn has its items in the full view only, and says which view it is in', () => {
  const all = byIndex(turnsOf(2));
  assert.deepEqual(turnsPage(all, { itemsView: 'full' }).data.map((t) => [t.itemsView, t.items.length]), [['full', 1], ['full', 1]]);
  assert.deepEqual(turnsPage(all, { itemsView: 'notLoaded' }).data.map((t) => [t.itemsView, t.items.length]), [['notLoaded', 0], ['notLoaded', 0]]);
  assert.deepEqual(turnsPage(all, {}).data.map((t) => [t.itemsView, t.items.length]), [['summary', 0], ['summary', 0]], 'summary by default, as Codex');
});

test('a cursor past the newest turn, as after a rewind, gives the newest again; one that names no place, the newest too', () => {
  const all = byIndex(turnsOf(6));
  const before = turnsPage(all, { limit: 2 });
  const cut = all.slice(0, 2);
  assert.deepEqual(ids(turnsPage(cut, { limit: 2, cursor: before.nextCursor })), ['t2', 't1']);
  assert.deepEqual(ids(turnsPage(all, { limit: 2, cursor: 'not a cursor' })), ['t6', 't5']);
  const own = turnsPage(all, { limit: 4 }, { cursorOf: (at) => `page-${at}`, placeOf: (c) => Number(String(c).slice(5)) });
  assert.equal(own.nextCursor, 'page-30', 'a thread\'s own cursors, where it has them');
});

/* An app-server of the stand-in with conv.js and `env`: request(method, params) resolves to the answer; end() to its
   exit once its input has ended. */
function server(env) {
  const child = cp.spawn(process.execPath, [FAKE, 'app-server'], { env: { ...process.env, FAKE_CODEX_EXTRA: CONV, ...env }, stdio: ['pipe', 'pipe', 'inherit'] });
  const waiting = new Map();
  let n = 0, buf = '';
  child.stdout.setEncoding('utf8');
  child.stdout.on('data', (d) => {
    buf += d;
    let i;
    while ((i = buf.indexOf('\n')) >= 0) {
      const m = JSON.parse(buf.slice(0, i));
      buf = buf.slice(i + 1);
      if (m.id !== undefined && !m.method && waiting.has(m.id)) { waiting.get(m.id)(m); waiting.delete(m.id); }
    }
  });
  const exited = new Promise((r) => child.on('exit', r));
  return {
    request: (method, params) => new Promise((resolve) => { const id = ++n; waiting.set(id, resolve); child.stdin.write(`${JSON.stringify({ id, method, params })}\n`); }),
    end: () => { child.stdin.end(); return exited; },
  };
}

test('conv.js gives a kept conversation\'s turns a page at a time, and the Codex engine reads the latest five first, then the pages before', async () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'fake-codex-pages-'));
  const state = path.join(dir, 'conv.json');
  const turns = Array.from({ length: 12 }, (_, i) => ({ id: `turn-${i + 1}`, startedAt: 1797000000 + i, model: 'gpt-test', items: [
    { type: 'userMessage', id: `u-${i + 1}`, content: [{ type: 'text', text: `ask ${i + 1}`, text_elements: [] }], clientId: null },
    { type: 'agentMessage', id: `a-${i + 1}`, text: `reply ${i + 1}` }] }));
  fs.writeFileSync(state, JSON.stringify({ [THREAD]: { turns, queue: [], model: 'gpt-test', effort: 'medium', createdAt: 1797000000 } }));
  const s = server({ FAKE_CONV_STATE: state });
  const asked = (t) => t.items[0].content[0].text;
  try {
    const first = (await s.request('thread/turns/list', { threadId: THREAD, itemsView: 'full', sortDirection: 'desc', limit: 5 })).result;
    assert.deepEqual(first.data.map(asked), ['ask 12', 'ask 11', 'ask 10', 'ask 9', 'ask 8']);
    assert.notEqual(first.nextCursor, null, 'with a cursor for the turns before them');
    const last = (await s.request('thread/turns/list', { threadId: THREAD, itemsView: 'full', limit: 1 })).result;
    assert.deepEqual(last.data.map(asked), ['ask 12'], 'one turn asked for with no direction is the latest, as on Codex');
    const client = { request: async (method, params) => { const m = await s.request(method, params); if (m.error) throw Object.assign(new Error(m.error.message), { code: m.error.code }); return m.result; } };
    const latest = await historyRead.readLatest(client, THREAD);
    assert.deepEqual(latest.thread.turns.map(asked), ['ask 8', 'ask 9', 'ask 10', 'ask 11', 'ask 12'], 'the engine opens it from its latest five turns');
    const read = [...latest.thread.turns];
    let earlier = latest.earlier;
    for (let k = 0; earlier && k < 5; k++) {
      const page = await historyRead.readBefore(client, THREAD, earlier.cursor);
      read.unshift(...page.thread.turns);
      earlier = page.earlier;
    }
    assert.deepEqual(read.map(asked), turns.map((t) => asked(t)), 'and the pages before them to the first, each turn once, in order');
    const whole = await historyRead.readWhole(client, THREAD);
    assert.deepEqual(whole.thread.turns.map(asked), turns.map((t) => asked(t)), 'read whole, every turn in order');
  } finally {
    await s.end();
  }
});
