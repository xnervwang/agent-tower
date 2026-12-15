// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * A listed OpenCode conversation says when the user last wrote in it, read from OpenCode's own database, also for one
 * this window never opened: the newest user message the user wrote, from whichever program it was sent, not a notice
 * an extension sent or what OpenCode gave the model itself; read again only once session/list's updatedAt has changed.
 * The database's rows are given by a stand-in for node:sqlite; the last test reads a real one where node:sqlite is there.
 */
const nodeTest = require('node:test');
const test = (name, fn, o = {}) => nodeTest(name, { timeout: 15000, ...o }, fn);
const assert = require('node:assert/strict');
const fs = require('fs');
const os = require('os');
const path = require('path');
const { EventEmitter } = require('events');
const { PassThrough } = require('stream');
const { createOpenCode } = require('../../src/opencode');
const { createUserTimes } = require('../../src/opencode/user-times');
const { fakePid } = require('../../../test/lib/fake-pids');

const V2 = { major: 2, minor: 4, patch: 1, text: '2.4.1' };
const CWD = '/work/project';
const A = 'ses_userTimesListed0A';
const B = 'ses_userTimesListed0B';

function fakeAcp(n, listed) {
  const child = new EventEmitter();
  child.stdin = new PassThrough();
  child.stdout = new PassThrough();
  child.stderr = new PassThrough();
  child.pid = fakePid(n);
  child.exitCode = null;
  child.signalCode = null;
  const send = (m) => { if (child.exitCode === null) child.stdout.write(`${JSON.stringify(m)}\n`); };
  const reply = (id, result) => send({ jsonrpc: '2.0', id, result });
  const alive = setInterval(() => {}, 1 << 30);
  const exit = (code) => { if (child.exitCode !== null) return; clearInterval(alive); child.exitCode = code; setImmediate(() => { child.stdout.end(); child.emit('exit', code, null); }); };
  child.kill = () => { exit(143); return true; };
  let buf = '';
  child.stdin.setEncoding('utf8');
  child.stdin.on('data', (d) => {
    buf += d;
    for (let i = buf.indexOf('\n'); i >= 0; i = buf.indexOf('\n')) {
      const msg = JSON.parse(buf.slice(0, i));
      buf = buf.slice(i + 1);
      if (msg.method === 'initialize') reply(msg.id, { protocolVersion: 1, agentCapabilities: { loadSession: true, sessionCapabilities: { list: {} } } });
      else if (msg.method === 'session/list') reply(msg.id, { sessions: listed() });
      else if (msg.method === 'session/load') reply(msg.id, { configOptions: [] });
      else if (msg.id !== undefined) reply(msg.id, {});
    }
  });
  child.stdin.on('finish', () => exit(0));
  return { child };
}

/* OpenCode's user messages by session, newest first, as the query gives them: [{ time_created, data }]. */
function fakeDatabase(bySession) {
  const asked = [];
  return {
    asked,
    open: () => ({ prepare: (sql) => ({ all: (id) => { asked.push({ sql, id }); return (bySession[id] || []).map(([t, d]) => ({ time_created: t, data: JSON.stringify(d) })); } }), close() {} }),
  };
}

function setup(t, { bySession, listed, open }) {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'agent-tower-chat-user-times-'));
  t.after(() => fs.rmSync(root, { recursive: true, force: true }));
  const dataDir = path.join(root, 'data');
  fs.mkdirSync(dataDir);
  const db = path.join(dataDir, 'opencode.db');
  fs.writeFileSync(db, '');
  const lines = [];
  const fake = fakeDatabase(bySession);
  const execFile = (file, args, o, cb) => {
    if (args[0] === 'debug' && args[1] === 'paths') return cb(null, `data       ${dataDir}\ndb         ${db}\n`, '');
    return cb(Object.assign(new Error('Command failed'), { code: 1 }), '', 'no');
  };
  let n = 0;
  const oc = createOpenCode({ root, findOpenCode: () => ({ path: '/fake/bin/opencode', version: V2 }), startAcp: () => ({ child: fakeAcp(++n, listed).child, stderrTail: () => '', args: ['acp'] }),
    idleStopMs: 0, execFile, isAlive: () => false, log: (l) => lines.push(l), openDatabase: open || fake.open });
  t.after(() => oc.dispose());
  return { oc, fake, lines };
}

const row = (id, updatedAt) => ({ sessionId: id, cwd: CWD, title: id, updatedAt });
const at = (rows, id) => (rows.find((r) => r.id === id) || {}).lastUserAt;

test('a conversation never opened here says when the user last wrote in it, from OpenCode\'s database', async (t) => {
  const bySession = {
    [A]: [
      [5000, { text: '<background-result kind="shell">done</background-result>', metadata: { source: 'shell' } }],
      [4000, { text: 'Supervisor notice from Agent Tower: the plan has an open question.' }],
      [3000, { text: 'Sent by the supervisor "Night" for the user:\nCheck the logs.' }],
      [1000, { text: 'Hello.' }],
    ],
    [B]: [[2000, { text: 'Typed in the terminal.' }]],
  };
  const { oc } = setup(t, { bySession, listed: () => [row(A, '2026-12-15T10:00:00.000Z'), row(B, '2026-12-15T09:00:00.000Z')] });
  const rows = await oc.listSessions({ cwd: CWD });
  assert.deepEqual([at(rows, A), at(rows, B)], [3000, 2000], 'a relayed message counts; a background result and a notice do not');
});

test('a conversation is read again only once its updatedAt has changed', async (t) => {
  let stamp = '2026-12-15T10:00:00.000Z';
  const bySession = { [A]: [[1000, { text: 'First.' }]] };
  const { oc, fake } = setup(t, { bySession, listed: () => [row(A, stamp)] });
  await oc.listSessions({ cwd: CWD });
  await oc.listSessions({ cwd: CWD });
  assert.equal(fake.asked.length, 1, 'the second listing reads nothing');
  assert.match(fake.asked[0].sql, /WHERE session_id = \? AND type = 'user' ORDER BY seq DESC LIMIT \d+$/);
  bySession[A].unshift([7000, { text: 'Second.' }]);
  stamp = '2026-12-15T10:05:00.000Z';
  const rows = await oc.listSessions({ cwd: CWD });
  assert.deepEqual([fake.asked.length, at(rows, A)], [2, 7000]);
});

test('a database it cannot read leaves the time at 0, said once, and is not opened again', async (t) => {
  let opened = 0;
  const { oc, lines } = setup(t, { bySession: {}, listed: () => [row(A, '1')], open: () => { opened++; throw new Error('node:sqlite is not in this Node'); } });
  const rows = await oc.listSessions({ cwd: CWD });
  await oc.listSessions({ cwd: CWD });
  assert.deepEqual([at(rows, A), opened, lines.filter((l) => /is not possible/.test(l)).length], [0, 1, 1]);
});

/* OpenCode 2.4.1's own table and its index, as its database has them. */
const SCHEMA = [
  'CREATE TABLE `session_message` ( `id` text PRIMARY KEY, `session_id` text NOT NULL, `type` text NOT NULL, `seq` integer NOT NULL, `time_created` integer NOT NULL, `time_updated` integer NOT NULL, `data` text NOT NULL )',
  'CREATE INDEX `session_message_session_type_seq_idx` ON `session_message` (`session_id`,`type`,`seq`)',
];
let sqlite = null;
try { sqlite = require('node:sqlite'); } catch (_) { /* older Node */ }

test('read from a real database through its index', async (t) => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'agent-tower-chat-user-times-db-'));
  t.after(() => fs.rmSync(dir, { recursive: true, force: true }));
  const file = path.join(dir, 'opencode.db');
  const db = new sqlite.DatabaseSync(file);
  for (const s of SCHEMA) db.exec(s);
  const put = db.prepare('INSERT INTO session_message VALUES (?, ?, ?, ?, ?, ?, ?)');
  let seq = 0;
  for (const [type, t0, data] of [['user', 100, { text: 'Hi.' }], ['assistant', 110, {}], ['idle', 120, { outcome: 'succeeded' }],
    ['user', 200, { text: 'Handoff from "Docs" (opencode:ses_x), passed on by Agent Tower.' }], ['user', 300, { text: 'Later.' }], ['assistant', 310, {}]]) {
    seq++;
    put.run(`msg_${seq}`, A, type, seq, t0, t0, JSON.stringify(data));
  }
  const plan = db.prepare("EXPLAIN QUERY PLAN SELECT time_created, data FROM session_message WHERE session_id = ? AND type = 'user' ORDER BY seq DESC LIMIT 20").all(A);
  db.close();
  assert.match(plan.map((r) => r.detail).join(' | '), /USING INDEX session_message_session_type_seq_idx/);
  const times = createUserTimes();
  t.after(() => times.close());
  assert.deepEqual([...times.read(file, [{ id: A, updatedAt: '1' }, { id: B, updatedAt: '1' }])], [[A, 300]]);
}, { skip: sqlite ? false : 'node:sqlite is not in this Node' });
