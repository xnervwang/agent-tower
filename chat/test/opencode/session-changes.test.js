// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * A conversation's changes as OpenCode 2 gives them (src/opencode/session-changes.js): the two versions of a file from
 * session.diff's whole-file patches (as OpenCode 2.4.1 and 2.6.4 print them), the files and their totals, which
 * OpenCode gives them, the Git repository whose root the files are named from, and what the database says of a
 * conversation's turns; then the conversation's sessionChanges() and showsChanges() (src/opencode/index.js): the one
 * private server it runs and what it gives back.
 */
const nodeTest = require('node:test');
const test = (name, fn) => nodeTest(name, { timeout: 15000 }, fn);
const assert = require('node:assert/strict');
const fs = require('fs');
const os = require('os');
const path = require('path');
const C = require('../../src/opencode/session-changes');
const { createOpenCode } = require('../../src/opencode');
const { fakeStarter } = require('./fake-agent');

/* Patches as OpenCode 2.4.1 printed them for a file added, one changed and one deleted. */
const ADDED = 'diff --git a/app/a.txt b/app/a.txt\nnew file mode 100644\nindex 0000000..85c3040\n--- /dev/null\n+++ b/app/a.txt\n@@ -0,0 +1,3 @@\n+alpha\n+beta\n+gamma\n';
const CHANGED = 'diff --git a/app/c.txt b/app/c.txt\nindex 4cb29ea..dca1c22 100644\n--- a/app/c.txt\n+++ b/app/c.txt\n@@ -1,3 +1,4 @@\n one\n-two\n+TWO\n three\n+shell line\n';
const DELETED = 'diff --git a/app/d.txt b/app/d.txt\ndeleted file mode 100644\nindex 2d030d7..0000000\n--- a/app/d.txt\n+++ /dev/null\n@@ -1 +0,0 @@\n-delete me\n';

test('a whole-file patch gives the file before and after: added, changed, deleted', () => {
  assert.deepEqual(C.sidesOf(ADDED), { before: '', after: 'alpha\nbeta\ngamma\n' });
  assert.deepEqual(C.sidesOf(CHANGED), { before: 'one\ntwo\nthree\n', after: 'one\nTWO\nthree\nshell line\n' });
  assert.deepEqual(C.sidesOf(DELETED), { before: 'delete me\n', after: '' });
});

test('"No newline at end of file" leaves the side it follows without its last newline', () => {
  assert.deepEqual(C.sidesOf('@@ -1 +1 @@\n-old\n\\ No newline at end of file\n+new\n\\ No newline at end of file\n'), { before: 'old', after: 'new' });
  assert.deepEqual(C.sidesOf('@@ -1,2 +1,2 @@\n a\n-b\n+c\n\\ No newline at end of file\n'), { before: 'a\nb\n', after: 'a\nc' });
  assert.deepEqual(C.sidesOf('@@ -1 +1,2 @@\n same\n\\ No newline at end of file\n+more\n'), { before: 'same', after: 'same\nmore\n' });
});

test('a patch without hunks, or with lines left out between or before its hunks, gives no versions', () => {
  assert.equal(C.sidesOf('Binary files a/x.png and b/x.png differ\n'), null);
  assert.equal(C.sidesOf(''), null);
  assert.equal(C.sidesOf('@@ -3,2 +3,2 @@\n a\n-b\n+c\n'), null);
  assert.equal(C.sidesOf('@@ -1,1 +1,1 @@\n-a\n+b\n@@ -5,1 +5,1 @@\n-c\n+d\n'), null);
});

test('the files of an answer, checked, and their totals', () => {
  const files = C.filesOf({ data: [{ file: 'app/a.txt', patch: ADDED, additions: 3, deletions: 0, status: 'added' }, { file: '', patch: '' }, null,
    { file: 'app/c.txt', patch: CHANGED, additions: '2', deletions: 1, status: 'renamed' }] });
  assert.deepEqual(files.map((f) => [f.file, f.status, f.additions, f.deletions]), [['app/a.txt', 'added', 3, 0], ['app/c.txt', 'modified', 2, 1]]);
  assert.deepEqual(C.totalsOf(files), { count: 2, added: 5, removed: 1 });
  assert.deepEqual(C.filesOf({ _tag: 'MessageNotFoundError', message: 'Message not found' }), []);
  assert.deepEqual(C.totalsOf([]), { count: 0, added: 0, removed: 0 });
});

test('OpenCode gives a conversation\'s changes from 2.0.10 on; 2.0.0 and OpenCode 1 do not; a dev build does', () => {
  assert.equal(C.gives({ major: 2, minor: 0, patch: 0 }), false);
  assert.equal(C.gives({ major: 2, minor: 0, patch: 9 }), false);
  assert.equal(C.gives({ major: 2, minor: 0, patch: 10 }), true);
  assert.equal(C.gives({ major: 2, minor: 4, patch: 1 }), true);
  assert.equal(C.gives({ major: 1, minor: 19, patch: 6 }), false);
  assert.equal(C.gives({ major: 0, minor: 0, patch: 0 }), true);
  assert.equal(C.gives(null), false);
});

test('the files are named from the root of the Git repository the folder is in, else from the folder', () => {
  const at = new Set(['/w/.git']);
  assert.deepEqual(C.repositoryOf('/w/app/sub', { exists: (p) => at.has(p) }), { root: '/w', repository: true });
  assert.deepEqual(C.repositoryOf('/w', { exists: (p) => at.has(p) }), { root: '/w', repository: true });
  assert.deepEqual(C.repositoryOf('/x/app', { exists: () => false }), { root: '/x/app', repository: false });
});

/* A database that answers the four reads of turnsOf() for conversation `id` with `rows` (session_message rows). */
function fakeDb(rows, seen = []) {
  return () => ({
    prepare: (sql) => ({ all: (id) => {
      seen.push(sql);
      const mine = rows.filter((r) => r.session_id === id);
      const users = mine.filter((r) => r.type === 'user').sort((a, b) => a.seq - b.seq);
      if (/COUNT\(\*\)/.test(sql)) return [{ n: users.length }];
      if (/snapshot\.start/.test(sql)) return mine.some((r) => r.type === 'assistant' && r.start) ? [{ one: 1 }] : [];
      if (/ORDER BY seq ASC/.test(sql)) return users.slice(0, 1).map((r) => ({ id: r.id }));
      if (/ORDER BY seq DESC/.test(sql)) return users.slice(-1).map((r) => ({ id: r.id }));
      return [];
    } }),
    close: () => {},
  });
}
const ROWS = [
  { session_id: 'ses_a', id: 'msg_u1', type: 'user', seq: 5 },
  { session_id: 'ses_a', id: 'msg_r1', type: 'assistant', seq: 8, start: '834e47' },
  { session_id: 'ses_a', id: 'msg_u2', type: 'user', seq: 37 },
  { session_id: 'ses_b', id: 'msg_u3', type: 'user', seq: 2 },
  { session_id: 'ses_b', id: 'msg_r3', type: 'assistant', seq: 3 },
];

test('the database gives a conversation\'s first and last user messages, and whether any reply has a snapshot', () => {
  const seen = [];
  assert.deepEqual(C.turnsOf('/d/opencode.db', 'ses_a', { open: fakeDb(ROWS, seen) }), { first: 'msg_u1', last: 'msg_u2', users: 2, snapshots: true });
  assert.ok(seen.every((sql) => /session_id = \?/.test(sql)), 'each read goes by the conversation, through the index');
  assert.deepEqual(C.turnsOf('/d/opencode.db', 'ses_b', { open: fakeDb(ROWS) }), { first: 'msg_u3', last: 'msg_u3', users: 1, snapshots: false });
  assert.deepEqual(C.turnsOf('/d/opencode.db', 'ses_none', { open: fakeDb(ROWS) }), { first: '', last: '', users: 0, snapshots: false });
  assert.equal(C.turnsOf('', 'ses_a', { open: fakeDb(ROWS) }), null);
  assert.throws(() => C.turnsOf('/d/opencode.db', 'ses_a', { open: () => { throw new Error('no such table: session_message'); } }), /no such table/);
});

let sqlite = null;
try { sqlite = require('node:sqlite'); } catch (_) { sqlite = null; }
test('with node:sqlite, the reads work on a database of OpenCode 2\'s shape', { skip: !sqlite && 'node:sqlite is not in this Node' }, () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'agent-tower-chat-changes-'));
  try {
    const file = path.join(dir, 'opencode.db');
    const db = new sqlite.DatabaseSync(file);
    db.exec('CREATE TABLE session_message (id TEXT PRIMARY KEY, session_id TEXT NOT NULL, type TEXT NOT NULL, seq INTEGER NOT NULL, time_created INTEGER, data TEXT NOT NULL)');
    db.exec('CREATE INDEX session_message_session_type_seq_idx ON session_message (session_id, type, seq)');
    const put = db.prepare('INSERT INTO session_message (id, session_id, type, seq, data) VALUES (?, ?, ?, ?, ?)');
    put.run('msg_u1', 'ses_a', 'user', 5, '{}');
    put.run('msg_r1', 'ses_a', 'assistant', 8, JSON.stringify({ snapshot: { start: '834e47', end: '908a62' } }));
    put.run('msg_u2', 'ses_a', 'user', 37, '{}');
    put.run('msg_u3', 'ses_b', 'user', 2, '{}');
    put.run('msg_r3', 'ses_b', 'assistant', 3, '{}');
    db.close();
    assert.deepEqual(C.turnsOf(file, 'ses_a'), { first: 'msg_u1', last: 'msg_u2', users: 2, snapshots: true });
    assert.deepEqual(C.turnsOf(file, 'ses_b'), { first: 'msg_u3', last: 'msg_u3', users: 1, snapshots: false });
  } finally { fs.rmSync(dir, { recursive: true, force: true }); }
});

/* ---------- the conversation's sessionChanges() ---------- */

const V2 = { major: 2, minor: 4, patch: 1, text: '2.4.1' };
const ORIGINAL = 'ses_df2530004ffeFakeSession014';
const DIFF = JSON.stringify({ data: [{ file: 'app/a.txt', patch: ADDED, additions: 3, deletions: 0, status: 'added' }, { file: 'app/c.txt', patch: CHANGED, additions: 2, deletions: 1, status: 'modified' }] });

function setup(t, { version = V2, reply, rows = ROWS.map((r) => ({ ...r, session_id: r.session_id === 'ses_a' ? ORIGINAL : r.session_id })), dbFails = false } = {}) {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'agent-tower-chat-changes-'));
  t.after(() => fs.rmSync(root, { recursive: true, force: true }));
  const starter = fakeStarter('v2-rewind.jsonl');
  const calls = [];
  const execFile = (file, args, opts, cb) => {
    calls.push(args);
    const [err, out, errOut] = (reply || (() => [null, '', '']))(args);
    cb(err, out, errOut);
  };
  const openDatabase = dbFails ? () => { throw new Error('node:sqlite is not in this Node'); } : fakeDb(rows);
  const oc = createOpenCode({ root, findOpenCode: () => ({ path: '/fake/bin/opencode', version }), startAcp: starter.start, idleStopMs: 0, execFile, exportWaitMs: 500, openDatabase });
  t.after(() => oc.dispose());
  return { oc, calls };
}
const answers = (diff) => (args) => {
  if (args[0] === 'debug' && args[1] === 'paths') return [null, 'data   /d/share\ndb     /d/share/opencode.db\nstate  /d/state\n', ''];
  if (args[0] === 'api' && args[1] === 'session.diff') return diff;
  return [Object.assign(new Error('Command failed'), { code: 1 }), '', 'no such command here'];
};

test('sessionChanges() runs one session.diff in a private server, from the first user message to the last, and gives its files', async (t) => {
  const { oc, calls } = setup(t, { reply: answers([null, DIFF, '']) });
  const h = await oc.openSession(ORIGINAL, { cwd: '/work/project' });
  assert.equal(h.showsChanges(), true);
  assert.ok(h.remoteCalls.includes('sessionChanges') && h.remoteFields.includes('showsChanges'), 'a window reaches both through the conversation host');
  const before = calls.length;
  const r = await h.sessionChanges();
  const diffs = calls.slice(before).filter((a) => a[1] === 'session.diff');
  assert.equal(diffs.length, 1);
  assert.deepEqual(diffs[0], ['api', 'session.diff', '--param', `sessionID=${ORIGINAL}`, '--param', 'from=msg_u1', '--param', 'to=msg_u2', '--standalone']);
  assert.deepEqual(r.files.map((f) => [f.file, f.status, f.additions, f.deletions]), [['app/a.txt', 'added', 3, 0], ['app/c.txt', 'modified', 2, 1]]);
  assert.equal(r.snapshots, true);
  assert.deepEqual([r.root, r.repository], [path.resolve('/work/project'), false]);
  assert.equal(calls.slice(before).filter((a) => a[0] === 'session' && a[1] === 'export').length, 0, 'no export when the database gives the messages');
});

test('a conversation with no user message gives no files and runs no session.diff', async (t) => {
  const { oc, calls } = setup(t, { reply: answers([null, DIFF, '']), rows: [] });
  const h = await oc.openSession(ORIGINAL, { cwd: '/work/project' });
  const r = await h.sessionChanges();
  assert.deepEqual(r.files, []);
  assert.equal(r.snapshots, false);
  assert.equal(calls.filter((a) => a[1] === 'session.diff').length, 0);
});

test('OpenCode\'s refusal comes back as an error with its words', async (t) => {
  const refused = [Object.assign(new Error('Command failed'), { code: 1 }), JSON.stringify({ _tag: 'TurnRangeError', message: 'Turn range spans a location change' }), 'HTTP 400 Bad Request\n'];
  const { oc } = setup(t, { reply: answers(refused) });
  const h = await oc.openSession(ORIGINAL, { cwd: '/work/project' });
  await assert.rejects(h.sessionChanges(), (e) => e.code === 'changesFailed' && /Turn range spans a location change/.test(e.message));
});

test('an answer that lists no files is an error, not an empty list', async (t) => {
  const { oc } = setup(t, { reply: answers([null, JSON.stringify({ message: 'something else' }), '']) });
  const h = await oc.openSession(ORIGINAL, { cwd: '/work/project' });
  await assert.rejects(h.sessionChanges(), (e) => e.code === 'changesFailed' && /something else/.test(e.message));
});

test('where the database cannot be read, the user messages come from the export, and whether there are snapshots is not known', async (t) => {
  const exported = JSON.stringify({ info: { id: ORIGINAL }, messages: [
    { info: { id: 'msg_e1', role: 'user', time: { created: 1 } }, parts: [{ type: 'text', text: 'one' }] },
    { info: { id: 'msg_e2', role: 'assistant', time: { created: 2, completed: 3 } }, parts: [] },
    { info: { id: 'msg_e3', role: 'user', time: { created: 4 } }, parts: [{ type: 'text', text: 'two' }] },
  ] });
  const reply = (args) => (args[0] === 'session' && args[1] === 'export' ? [null, exported, ''] : answers([null, DIFF, ''])(args));
  const { oc, calls } = setup(t, { reply, dbFails: true });
  const h = await oc.openSession(ORIGINAL, { cwd: '/work/project' });
  const r = await h.sessionChanges();
  const diff = calls.find((a) => a[1] === 'session.diff');
  assert.ok(diff && diff.includes('from=msg_e1') && diff.includes('to=msg_e3'), JSON.stringify(diff));
  assert.equal(r.snapshots, null);
  assert.equal(r.files.length, 2);
});

test('OpenCode 2.0.0 and OpenCode 1 do not show a conversation\'s changes', async (t) => {
  const { oc } = setup(t, { version: { major: 2, minor: 0, patch: 0, text: '2.0.0' }, reply: answers([null, DIFF, '']) });
  const h = await oc.openSession(ORIGINAL, { cwd: '/work/project' });
  assert.equal(h.showsChanges(), false);
  await assert.rejects(h.sessionChanges(), (e) => e.code === 'unsupported' && /2\.0\.10/.test(e.message));
});
