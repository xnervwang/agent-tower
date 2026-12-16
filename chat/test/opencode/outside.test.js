// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * Tests for an OpenCode conversation that a program outside Agent Tower writes while this window has it: an
 * `opencode run` that continues it with -s. Where the session list places it (src/opencode/elsewhere.js), the commands
 * that run's shell runs, which are not the conversation's detached commands (src/host/detached.js), and its row in the
 * session list (src/host/session-source.js).
 */
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const os = require('os');
const path = require('path');
const { createElsewhere, writersIn } = require('../../src/opencode/elsewhere');
const detached = require('../../src/host/detached');
const { fakePid } = require('../../../test/lib/fake-pids');

const LINUX_ONLY = { skip: process.platform === 'win32' && 'a fake /proc needs POSIX symbolic links; the reader runs on Linux only' };
const SESSION = 'ses_d83711a87ffe3kdH2TkzYp0qoO';

/* A folder standing in for /proc: each process with its parent, start, environment, command line and folder. */
function fakeProc(t, procs) {
  const proc = fs.mkdtempSync(path.join(os.tmpdir(), 'agent-tower-outside-proc-'));
  t.after(() => fs.rmSync(proc, { recursive: true, force: true }));
  fs.writeFileSync(path.join(proc, 'stat'), 'cpu  1 2 3\nbtime 1795590000\nprocesses 9\n');
  for (const p of procs) {
    const d = path.join(proc, String(p.pid));
    fs.mkdirSync(path.join(d, 'fd'), { recursive: true });
    if (p.cwd) fs.symlinkSync(p.cwd, path.join(d, 'cwd'));
    fs.writeFileSync(path.join(d, 'stat'), `${p.pid} (x) S ${p.ppid || 0} ${p.pid} ${p.pid} 0 -1 4194560 0 0 0 0 0 0 0 0 20 0 1 0 ${p.start || 100} 0 0`);
    fs.writeFileSync(path.join(d, 'environ'), `${(p.env || []).join('\0')}\0`);
    fs.writeFileSync(path.join(d, 'cmdline'), `${p.cmd.join('\0')}\0`);
  }
  fs.mkdirSync(path.join(proc, 'self'));
  return proc;
}

const INIT = { pid: 1, ppid: 0, cmd: ['/sbin/init'] };
const ACP = fakePid(1);
const RUN = fakePid(2);
const SHELL = fakePid(3);
const SLEEP = fakePid(4);
const DETACHED = fakePid(5);
/* This window's OpenCode, a detached command the conversation left, and an `opencode run --session` started in a
   terminal (its own environment names no session) with the shell its bash tool runs and that shell's sleep. */
const scene = (run) => [
  INIT,
  { pid: ACP, ppid: 1, cmd: ['opencode', 'acp'] },
  { pid: DETACHED, ppid: 1, start: 90, env: [`OPENCODE_SESSION_ID=${SESSION}`], cmd: ['sleep', '600'] },
  { pid: RUN, ppid: 1, start: 200, env: ['HOME=/h'], cmd: run, cwd: '/w/p' },
  { pid: SHELL, ppid: RUN, start: 210, env: [`OPENCODE_SESSION_ID=${SESSION}`], cmd: ['/bin/bash', '-c', 'sleep 40; echo OCRUN-SHELL'] },
  { pid: SLEEP, ppid: SHELL, start: 211, env: [`OPENCODE_SESSION_ID=${SESSION}`], cmd: ['sleep', '40'] },
];
const RUN_ARGV = ['/home/u/.opencode/bin/opencode', 'run', '--session', SESSION, '-m', 'amazon-bedrock/x', 'Run sleep 40'];

test('what the shell of an opencode run outside this window runs for the conversation is that run\'s, not a detached command', LINUX_ONLY, (t) => {
  const proc = fakeProc(t, scene(RUN_ARGV));
  const found = detached.scanAll({ sessionId: SESSION, rootPid: ACP, proc, self: fakePid(99) });
  assert.deepEqual(found.detached.map((d) => d.pid), [DETACHED], 'the detached sleep alone, not the run\'s bash or its sleep');
  assert.deepEqual(found.runs, [], 'nor is that run one the conversation started');
  assert.deepEqual(detached.scanAll({ sessionId: SESSION, rootPid: 0, proc, self: fakePid(99) }).detached.map((d) => d.pid), [DETACHED],
    'without this window\'s OpenCode too');
});

test('a program of this window\'s that is not named opencode still has its commands left out by its process id', LINUX_ONLY, (t) => {
  const own = fakePid(6);
  const proc = fakeProc(t, [INIT,
    { pid: ACP, ppid: 1, cmd: ['node', 'stand-in.js', 'acp'] },
    { pid: own, ppid: ACP, env: [`OPENCODE_SESSION_ID=${SESSION}`], cmd: ['/bin/bash', '-c', 'npm test'] }]);
  assert.deepEqual(detached.scan({ sessionId: SESSION, rootPid: ACP, proc, self: fakePid(99) }), []);
  assert.deepEqual(detached.scan({ sessionId: SESSION, rootPid: 0, proc, self: fakePid(99) }).map((d) => d.pid), [own], 'only by that id');
});

function elsewhereOf(t, procs) {
  const proc = fakeProc(t, procs);
  return createElsewhere({ platform: 'linux', proc, fs, home: '/w', stateDir: async () => '', active: async () => new Set(),
    memory: { get: () => ({}), set() {} }, ours: () => false });
}
const rec = (id, cwd) => ({ id, cwd, createdAt: 1, parentId: '' });

test('an opencode run that continues a session with -s, --session or --session= runs it: the list places it there, running', LINUX_ONLY, async (t) => {
  for (const argv of [RUN_ARGV, ['opencode', 'run', '-s', SESSION, 'go on'], ['opencode', 'run', `--session=${SESSION}`, 'go on']]) {
    const e = elsewhereOf(t, scene(argv));
    const places = e.placesOf(rec(SESSION, '/w/p'), await e.scan());
    assert.deepEqual(places.map((p) => [p.kind, p.label, p.running]), [['exec', 'opencode run in ~/p', true]], argv.join(' '));
    assert.ok(places[0].detail.some((d) => d.includes(`Process ${RUN}`)));
    assert.deepEqual(e.placesOf(rec('ses_other', '/w/p'), await e.scan()), [], 'not another session of that folder');
  }
});

test('an opencode run that forks the session it is given does not write that one', LINUX_ONLY, async (t) => {
  const e = elsewhereOf(t, scene(['opencode', 'run', '-s', SESSION, '--fork', 'again']));
  assert.deepEqual(e.placesOf(rec(SESSION, '/w/p'), await e.scan()), []);
});

test('writers() finds, in one reading of the processes, the opencode runs that write each of the sessions asked about', LINUX_ONLY, async (t) => {
  const e = elsewhereOf(t, scene(RUN_ARGV));
  const got = await e.writers([SESSION, 'ses_other']);
  assert.deepEqual([...got.keys()], [SESSION]);
  assert.deepEqual(got.get(SESSION).map((p) => [p.label, p.pid]), [['opencode run in ~/p', RUN]]);
  assert.deepEqual(writersIn([{ pid: 7, argv: ['opencode', 'run', '-s', 'ses_a'], cwd: '', tty: '', startedAt: 0 }], ['ses_a'], ['/w']).get('ses_a').map((p) => p.label),
    ['opencode run'], 'a run whose folder cannot be read (Windows) is named without one');
});

/* ---------- the session list's row: src/host/session-source.js with the places above ---------- */

const { createSessionSource } = require('../../src/host/session-source');

function listOf(t, procs, here = {}) {
  const opened = [];
  const record = { id: SESSION, title: 'T', cwd: '/w/p', parentId: '', createdAt: 100, lastActiveAt: 300, lastReplyAt: 300, viewedAt: 0, archivedAt: 0, busy: true,
    cost: 0, tokens: { input: 0, output: 0, reasoning: 0, cacheRead: 0, cacheWrite: 0 }, model: '', outcome: '' };
  const source = createSessionSource({
    index: { list: async () => [record], all: async () => [record], find: async () => record, stamp: async () => 's', invalidate() {} },
    elsewhere: elsewhereOf(t, procs),
    manager: { has: (id) => id in here, snapshot: (id) => here[id] || null }, ours: () => false, holder: () => null,
    open: async (id, where) => { opened.push([id, where]); return true; },
    canRename: () => true, canFork: () => true, setInterval: () => 0, clearInterval() {},
  });
  return { source, opened };
}

test('the row of a conversation an opencode run writes runs there, also while this window keeps it, and is not opened here meanwhile', LINUX_ONLY, async (t) => {
  for (const here of [{}, { [SESSION]: { activity: 'stopped', title: 'T' } }]) {
    const { source, opened } = listOf(t, scene(RUN_ARGV), here);
    const [row] = (await source.listSessions({ folders: ['/w/p'] })).sessions;
    assert.deepEqual([row.activity, row.running, row.elsewhere.map((p) => [p.kind, p.label, p.running])], ['working', true, [['exec', 'opencode run in ~/p', true]]],
      Object.keys(here).length ? 'kept open here' : 'not open here');
    if (Object.keys(here).length) continue;
    const r = (await source.runSessionAction('open', [SESSION], { where: 'tab' })).results[0];
    assert.deepEqual([r.outcome, r.reason], ['refused', 'Not opened: it is in use elsewhere (opencode run in ~/p); close it there first.']);
    assert.deepEqual(opened, []);
  }
  const { source, opened } = listOf(t, scene(['opencode', 'run', '-s', 'ses_other', 'go on']));
  const [row] = (await source.listSessions({ folders: ['/w/p'] })).sessions;
  assert.equal(row.elsewhere, undefined, 'a run of another session');
  assert.equal((await source.runSessionAction('open', [SESSION], { where: 'tab' })).results[0].outcome, 'done');
  assert.deepEqual(opened, [[SESSION, 'tab']]);
});
