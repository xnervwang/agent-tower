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

/* OpenCode's user messages by session, newest first, as the query gives them: [{ time_created, data }]; and its
   other messages by session, in order: [[type, data]], numbered from 1 as `seq`, which the queries of a type read
   newest first, those of type 'assistant' before a given seq; and when each session started (session_v2), by id. */
function fakeDatabase(bySession, others = {}, starts = {}) {
  const asked = [];
  const ofType = (sql) => (/type = 'idle'/.test(sql) ? 'idle' : /type = 'assistant'/.test(sql) ? 'assistant' : 'user');
  return {
    asked,
    open: () => ({
      prepare: (sql) => ({
        all: (id, before) => {
          asked.push({ sql, id });
          if (/FROM session_v2/.test(sql)) return starts[id] ? [{ time_created: starts[id] }] : [];
          const type = ofType(sql);
          if (type === 'user') return (bySession[id] || []).map(([t, d]) => ({ time_created: t, data: JSON.stringify(d) }));
          const rows = (others[id] || []).map(([k, d], i) => ({ seq: i + 1, type: k, data: JSON.stringify(d) }))
            .filter((r) => r.type === type && (before === undefined || r.seq < before)).reverse();
          return type === 'assistant' ? rows.slice(0, 1) : rows;
        },
      }),
      close() {},
    }),
  };
}
const userQueries = (fake) => fake.asked.filter((a) => /type = 'user'/.test(a.sql));
const messageQueries = (fake) => fake.asked.filter((a) => /FROM session_message/.test(a.sql));

function setup(t, { bySession, others, starts, listed, open }) {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'agent-tower-chat-user-times-'));
  t.after(() => fs.rmSync(root, { recursive: true, force: true }));
  const dataDir = path.join(root, 'data');
  fs.mkdirSync(dataDir);
  const db = path.join(dataDir, 'opencode.db');
  fs.writeFileSync(db, '');
  const lines = [];
  const fake = fakeDatabase(bySession, others, starts);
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
  assert.equal(userQueries(fake).length, 1, 'the second listing reads nothing');
  assert.equal(messageQueries(fake).length, 2, 'nor its turns\' ends again');
  assert.match(userQueries(fake)[0].sql, /WHERE session_id = \? AND type = 'user' ORDER BY seq DESC LIMIT \d+$/);
  bySession[A].unshift([7000, { text: 'Second.' }]);
  stamp = '2026-12-15T10:05:00.000Z';
  const rows = await oc.listSessions({ cwd: CWD });
  assert.deepEqual([userQueries(fake).length, at(rows, A)], [2, 7000]);
});

test('a database it cannot read leaves the time at 0, said once, and is not opened again', async (t) => {
  let opened = 0;
  const { oc, lines } = setup(t, { bySession: {}, listed: () => [row(A, '1')], open: () => { opened++; throw new Error('node:sqlite is not in this Node'); } });
  const rows = await oc.listSessions({ cwd: CWD });
  await oc.listSessions({ cwd: CWD });
  assert.deepEqual([at(rows, A), opened, lines.filter((l) => /is not possible/.test(l)).length], [0, 1, 1]);
});

const replyAt = (rows, id) => (rows.find((r) => r.id === id) || {}).lastReplyAt;

test("a conversation never opened here says when its last turn ended with a reply: not a stopped turn's, nor one still running", async (t) => {
  /* As OpenCode 2.4.1 writes them: an assistant message per step, completed at time.completed; an idle message as the
     turn ends, with its outcome. */
  const others = {
    [A]: [
      ['user', { text: 'One.' }], ['assistant', { time: { created: 1100, completed: 1200 }, finish: 'tool-calls' }],
      ['assistant', { time: { created: 1300, completed: 1500 }, finish: 'stop' }], ['idle', { time: { created: 1501 }, outcome: 'succeeded' }],
      ['user', { text: 'Two.' }], ['assistant', { time: { created: 2100, completed: 2500 }, finish: 'error', error: { type: 'aborted', message: 'Step interrupted' } }],
      ['idle', { time: { created: 2501 }, outcome: 'interrupted' }],
      ['user', { text: 'Three.' }], ['assistant', { time: { created: 3100 } }],
    ],
    [B]: [['user', { text: 'Go.' }], ['assistant', { time: { created: 800, completed: 900 }, finish: 'error', error: { type: 'APIError' } }],
      ['idle', { time: { created: 901 }, outcome: 'failed' }]],
  };
  const { oc } = setup(t, { bySession: {}, others, listed: () => [row(A, '1'), row(B, '1'), row('ses_userTimesListed0C', '1')] });
  const rows = await oc.listSessions({ cwd: CWD });
  assert.equal(replyAt(rows, A), 1500, 'the turn that ended, its last reply');
  assert.equal(replyAt(rows, B), 900, 'a turn that failed ended too, as a conversation open here counts it');
  assert.equal(replyAt(rows, 'ses_userTimesListed0C'), 0, 'none without a turn that ended');
  assert.ok(rows.every((r) => r.status === 'idle'), 'its state is not guessed from the times');
});

test("a turn's end is read again only once updatedAt has changed, and a database it cannot read leaves it at 0", async (t) => {
  let stamp = '1';
  const others = { [A]: [['user', { text: 'One.' }], ['assistant', { time: { completed: 1500 } }], ['idle', { outcome: 'succeeded' }]] };
  const { oc, fake } = setup(t, { bySession: {}, others, listed: () => [row(A, stamp)] });
  assert.equal(replyAt(await oc.listSessions({ cwd: CWD }), A), 1500);
  const asked = messageQueries(fake).length;
  others[A].push(['user', { text: 'Two.' }], ['assistant', { time: { completed: 2600 } }], ['idle', { outcome: 'succeeded' }]);
  assert.equal(replyAt(await oc.listSessions({ cwd: CWD }), A), 1500, 'the same updatedAt: read from what was kept');
  assert.equal(messageQueries(fake).length, asked);
  stamp = '2';
  assert.equal(replyAt(await oc.listSessions({ cwd: CWD }), A), 2600);

  const broken = setup(t, { bySession: {}, listed: () => [row(B, '1')], open: () => { throw new Error('no such table: session_message'); } });
  const rows = await broken.oc.listSessions({ cwd: CWD });
  await broken.oc.listSessions({ cwd: CWD });
  assert.deepEqual([replyAt(rows, B), broken.lines.filter((l) => /is not possible/.test(l)).length], [0, 1]);
});

test("a listed conversation says when it started, from OpenCode's table of sessions; one not there yet says nothing until it is", async (t) => {
  const starts = { [A]: 1797386000363 };
  const { oc } = setup(t, { bySession: {}, starts, listed: () => [row(A, '2026-12-15T10:00:00.000Z'), row(B, '2026-12-15T10:00:00.000Z')] });
  const rows = await oc.listSessions({ cwd: CWD });
  assert.equal(rows.find((r) => r.id === A).createdAt, 1797386000363);
  assert.equal('createdAt' in rows.find((r) => r.id === B), false, 'not its last activity in its place');
  starts[B] = 1797386005000;
  assert.equal((await oc.listSessions({ cwd: CWD })).find((r) => r.id === B).createdAt, 1797386005000);
});

test('a database without the table of sessions still gives the other times, and says once that it cannot give the starts', async (t) => {
  const base = fakeDatabase({ [A]: [[3000, { text: 'Hi.' }]] });
  const open = () => { const d = base.open(); return { prepare: (sql) => { if (/session_v2/.test(sql)) throw new Error('no such table: session_v2'); return d.prepare(sql); }, close() {} }; };
  const { oc, lines } = setup(t, { bySession: {}, open, listed: () => [row(A, '1')] });
  const rows = await oc.listSessions({ cwd: CWD });
  await oc.listSessions({ cwd: CWD });
  assert.deepEqual([at(rows, A), 'createdAt' in rows[0], lines.filter((l) => /when each conversation started/.test(l)).length], [3000, false, 1]);
});

test("with a supervisor's New conversations on, an OpenCode conversation that started after the switch is taken in, and one that started before is not", async (t) => {
  const service = require('../../../src/supervisors/service.js');
  const table = require('../../../src/supervisors/table.js');
  const { createModuleApi } = require('../../../src/agent-host/module-api.js');
  const on = 1797386000000;
  const OLD = 'ses_d83722843ffeOlderOne00', NEW = 'ses_d83722843ffeNewerOne00';
  const SUP = '11111111-0000-4000-8000-111111111111';
  const starts = { [OLD]: on - 3600000, [NEW]: on + 5000 };
  const { oc } = setup(t, { bySession: {}, starts, listed: () => [row(OLD, '2026-12-15T10:00:00.000Z'), row(NEW, '2026-12-15T10:01:00.000Z')] });
  await oc.listSessions({});
  /* Both open in the conversation host, as a window shows them there (its session table, module-api.js sessions). */
  const rec = (id) => ({ key: `opencode:${id}`, id, engine: 'opencode', conv: { title: id, cwd: CWD, status: 'idle' }, clients: new Set([{}]), lastActiveAt: on });
  const { api } = createModuleApi({ records: new Map([OLD, NEW].map((id) => [`opencode:${id}`, rec(id)])), log: () => {}, now: () => on + 60000,
    stateOf: () => 'stopped', backend: () => oc });
  await api.relist();
  const keyOf = (id) => (api.sessions().find((r) => r.sessionId === id) || {}).key;
  assert.deepEqual([OLD, NEW].map((id) => (api.sessions().find((r) => r.sessionId === id) || {}).createdAt), [on - 3600000, on + 5000],
    "the host's session table has when each started");
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'agent-tower-chat-new-conversations-'));
  t.after(() => fs.rmSync(dir, { recursive: true, force: true }));
  const sup = { key: SUP, title: 'Default supervisor', activity: 'stopped', open: true, running: true, createdAt: on - 86400000 };
  const svc = service.create({ dir, pid: process.pid, now: () => on + 60000, sessions: () => [sup, ...api.sessions()], actsFor: (k) => k === SUP,
    deliver: async () => ({ outcome: 'submitted', reason: '' }), rename: async () => ({ outcome: 'done', reason: '' }),
    close: async () => ({ outcome: 'closed', reason: '' }), resume: async () => ({ outcome: 'opened', reason: '', opened: true }),
    open: async () => ({ outcome: 'submitted', reason: '' }), setModel: async () => ({ outcome: 'set', reason: '' }),
    draft: async () => ({ outcome: 'drafted', reason: '' }), archive: async () => [], confirm: async () => true });
  t.after(() => svc.dispose());
  table.setManaged(SUP, [], {}, { dir, title: 'Default supervisor', now: on, later: true, before: [] });
  await svc.pass();
  assert.deepEqual(table.read(dir)[SUP].manages, [keyOf(NEW)]);
});

/* OpenCode 2.4.1's own table and its index, as its database has them. */
const SCHEMA = [
  'CREATE TABLE `session_message` ( `id` text PRIMARY KEY, `session_id` text NOT NULL, `type` text NOT NULL, `seq` integer NOT NULL, `time_created` integer NOT NULL, `time_updated` integer NOT NULL, `data` text NOT NULL )',
  'CREATE INDEX `session_message_session_type_seq_idx` ON `session_message` (`session_id`,`type`,`seq`)',
  /* Of its table of sessions, only the columns read here. */
  'CREATE TABLE `session_v2` ( `id` text PRIMARY KEY, `time_created` integer NOT NULL )',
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
  for (const [type, t0, data] of [['user', 100, { text: 'Hi.' }], ['assistant', 110, { time: { created: 110, completed: 115 } }], ['idle', 120, { outcome: 'succeeded' }],
    ['user', 200, { text: 'Handoff from "Docs" (opencode:ses_x), passed on by Agent Tower.' }], ['user', 300, { text: 'Later.' }], ['assistant', 310, { time: { created: 310 } }]]) {
    seq++;
    put.run(`msg_${seq}`, A, type, seq, t0, t0, JSON.stringify(data));
  }
  db.prepare('INSERT INTO session_v2 VALUES (?, ?)').run(A, 90);
  const plan = db.prepare("EXPLAIN QUERY PLAN SELECT time_created, data FROM session_message WHERE session_id = ? AND type = 'user' ORDER BY seq DESC LIMIT 20").all(A);
  const before = db.prepare("EXPLAIN QUERY PLAN SELECT data FROM session_message WHERE session_id = ? AND type = 'assistant' AND seq < ? ORDER BY seq DESC LIMIT 1").all(A, 3);
  db.close();
  assert.match(plan.map((r) => r.detail).join(' | '), /USING INDEX session_message_session_type_seq_idx/);
  assert.match(before.map((r) => r.detail).join(' | '), /USING INDEX session_message_session_type_seq_idx \(session_id=\? AND type=\? AND seq<\?\)/);
  const times = createUserTimes();
  t.after(() => times.close());
  assert.deepEqual([...times.read(file, [{ id: A, updatedAt: '1' }, { id: B, updatedAt: '1' }])], [[A, 300]]);
  assert.deepEqual([...times.replies(file, [{ id: A, updatedAt: '1' }, { id: B, updatedAt: '1' }])], [[A, 115]], 'the turn that ended; the last one still runs');
  assert.deepEqual([...times.created(file, [A, B])], [[A, 90]]);
}, { skip: sqlite ? false : 'node:sqlite is not in this Node' });
