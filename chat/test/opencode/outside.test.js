// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * Tests for an OpenCode conversation that a program outside Agent Tower writes while this window has it: an
 * `opencode run` that continues it with -s. Where the session list places it (src/opencode/elsewhere.js), the commands
 * that run's shell runs, which are not the conversation's detached commands (src/host/detached.js), and the pages that
 * follow it while it runs and read it again once it has ended (src/opencode/outside.js).
 */
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const os = require('os');
const path = require('path');
const { createElsewhere, writersIn } = require('../../src/opencode/elsewhere');
const detached = require('../../src/host/detached');
const { fakePid } = require('../../../test/lib/fake-pids');
const { scanHere } = require('../../../test/lib/scan-here');

/* The readings of /proc run in this process, not in the child of src/proc-scan.js, which a loaded machine can keep past
   its few seconds; proc-reads.test.js tests the child. */
const here = scanHere();

const LINUX_ONLY = { skip: process.platform === 'win32' && 'a fake /proc needs POSIX symbolic links; the reader runs on Linux only' };
const SESSION = 'ses_d83710000ffeFakeSession003';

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
const chatText = require('../ui/page-text');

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
    assert.equal(r.openIn, 'opencode run in ~/p', 'the refusal names the run, for the session list to say as it says one it lists open there');
    assert.deepEqual(opened, []);
  }
  const { source, opened } = listOf(t, scene(['opencode', 'run', '-s', 'ses_other', 'go on']));
  const [row] = (await source.listSessions({ folders: ['/w/p'] })).sessions;
  assert.equal(row.elsewhere, undefined, 'a run of another session');
  assert.equal((await source.runSessionAction('open', [SESSION], { where: 'tab' })).results[0].outcome, 'done');
  assert.deepEqual(opened, [[SESSION, 'tab']]);
});

/* ---------- following a conversation: src/opencode/outside.js ---------- */

const { createOutside } = require('../../src/opencode/outside');
const settle = (ms = 5) => new Promise((r) => setTimeout(r, ms));

function watch({ writers = new Map(), rows = [], busy = () => false, ended, began } = {}) {
  const timers = [];
  const state = { writers, rows, stamp: 's1', clock: 1000, scans: 0 };
  const out = createOutside({
    writers: async (ids) => { state.scans++; return new Map([...state.writers].filter(([k]) => ids.includes(k))); },
    stamp: async () => state.stamp, records: async () => state.rows, busy, ...(ended ? { ended } : {}), ...(began ? { began } : {}),
    now: () => state.clock, platform: 'linux',
    setInterval: (fn, ms) => { const t = { fn, ms, on: true }; timers.push(t); return t; }, clearInterval: (t) => { if (t) t.on = false; },
  });
  const fire = async (ms) => { for (const t of timers.filter((x) => x.on && x.ms === ms)) t.fn(); await settle(); };
  return { out, state, timers, fire };
}
const page = (upTo = 0) => {
  const seen = [];
  return { seen, f: { held: (p) => seen.push(['held', p.label]), released: (p) => seen.push(['released', p.label]), behind: () => seen.push(['behind']), shownUpTo: () => upTo } };
};
const PLACE = { kind: 'exec', label: 'opencode run in ~/p', detail: [], running: true, pid: RUN };

test('a page that follows a conversation an opencode run writes is held at once, looked at every two seconds, and released once the run ends', async () => {
  const { out, state, timers, fire } = watch({ writers: new Map([[SESSION, [PLACE]]]) });
  const a = page();
  const fa = out.follow(SESSION, a.f);
  await settle();
  assert.deepEqual(a.seen, [['held', 'opencode run in ~/p']]);
  assert.equal(out.writer(SESSION).pid, RUN);
  assert.ok(timers.some((t) => t.on && t.ms === 2000), 'looked at again while it is held');
  const b = page();
  out.follow(SESSION, b.f);
  assert.deepEqual(b.seen, [['held', 'opencode run in ~/p']], 'a second page of it is held as it opens');
  await fire(2000);
  assert.equal(a.seen.length, 1, 'nothing new while the run goes on');
  state.writers = new Map();
  await fire(2000);
  assert.deepEqual(a.seen.pop(), ['released', 'opencode run in ~/p']);
  assert.deepEqual(b.seen.pop(), ['released', 'opencode run in ~/p']);
  assert.ok(!timers.some((t) => t.on && t.ms === 2000), 'no more looking every two seconds');
  state.writers = new Map([[SESSION, [PLACE]]]);
  await fa.check();
  assert.deepEqual(a.seen.pop(), ['held', 'opencode run in ~/p'], 'Retry looks at once');
  out.dispose();
});

test('once a run is seen writing a conversation, began() is told once for it as its pages are held, whatever number of pages follow it, and again for the next run', async () => {
  const told = [];
  const { out, state, fire } = watch({ began: (id, place) => told.push([id, place.pid]) });
  const a = page();
  out.follow(SESSION, a.f);
  out.follow(SESSION, page().f);
  await settle();
  assert.deepEqual(told, [], 'nothing while no run writes it');
  state.writers = new Map([[SESSION, [PLACE]]]);
  await out.follow(SESSION, page().f).check();
  assert.deepEqual(told, [[SESSION, RUN]]);
  assert.deepEqual(a.seen, [['held', 'opencode run in ~/p']]);
  await fire(2000);
  await fire(2000);
  assert.deepEqual(told, [[SESSION, RUN]], 'once while that run goes on');
  state.writers = new Map();
  await fire(2000);
  state.writers = new Map([[SESSION, [{ ...PLACE, pid: SHELL }]]]);
  await out.follow(SESSION, page().f).check();
  assert.deepEqual(told, [[SESSION, RUN], [SESSION, SHELL]], 'and once for the next run');
  const quiet = watch({ writers: new Map([[SESSION, [PLACE]]]), began: () => { throw new Error('broken'); } });
  const p = page();
  quiet.out.follow(SESSION, p.f);
  await settle();
  assert.deepEqual(p.seen, [['held', 'opencode run in ~/p']], 'a failing began() still holds the page');
  out.dispose();
  quiet.out.dispose();
});

test('once the run that wrote a conversation ends, ended() is told once for it, whatever number of pages follow it, and not while it goes on', async () => {
  const told = [];
  const { out, state, fire } = watch({ writers: new Map([[SESSION, [PLACE]]]), ended: (id, place) => told.push([id, place.pid]) });
  out.follow(SESSION, page().f);
  out.follow(SESSION, page().f);
  await settle();
  await fire(2000);
  assert.deepEqual(told, [], 'nothing while the run goes on');
  state.writers = new Map();
  await fire(2000);
  assert.deepEqual(told, [[SESSION, RUN]]);
  await fire(2000);
  assert.deepEqual(told, [[SESSION, RUN]], 'once');
  const quiet = watch({ writers: new Map([[SESSION, [PLACE]]]), ended: () => { throw new Error('broken'); } });
  const p = page();
  quiet.out.follow(SESSION, p.f);
  await settle();
  quiet.state.writers = new Map();
  await quiet.fire(2000);
  assert.deepEqual(p.seen.pop(), ['released', 'opencode run in ~/p'], 'a failing ended() keeps no page held');
  out.dispose();
  quiet.out.dispose();
});

test('a page that runs no turn here is looked at again once OpenCode\'s database changes, no more often than every ten seconds', async () => {
  const { out, state, fire } = watch();
  const a = page();
  out.follow(SESSION, a.f);
  await settle();
  const first = state.scans;
  await fire(3000);
  await fire(3000);
  assert.equal(state.scans, first, 'the database has not changed');
  state.stamp = 's2';
  state.clock += 10000;
  state.writers = new Map([[SESSION, [PLACE]]]);
  await fire(3000);
  assert.equal(state.scans, first + 1);
  assert.deepEqual(a.seen, [['held', 'opencode run in ~/p']]);
  out.dispose();
});

test('a page is told it is behind when OpenCode\'s record has a turn that ended after what it shows, once, and not while a turn runs', async () => {
  const rows = [{ id: SESSION, busy: false, lastReplyAt: 50000 }];
  let running = true;
  const { out, state } = watch({ rows, busy: () => running });
  const a = page(40000);
  out.follow(SESSION, a.f);
  await settle();
  assert.deepEqual(a.seen, [], 'a turn runs here');
  running = false;
  out.noted(rows);
  assert.deepEqual(a.seen, [['behind']]);
  out.noted(rows);
  assert.deepEqual(a.seen, [['behind']], 'once for that turn');
  out.noted([{ id: SESSION, busy: true, lastReplyAt: 90000 }]);
  assert.equal(a.seen.length, 1, 'nor while the record says a turn runs');
  const b = page(48000);
  out.follow('ses_b', b.f);
  out.noted([{ id: 'ses_b', busy: false, lastReplyAt: 50000 }]);
  assert.deepEqual(b.seen, [], 'within the slack between the two clocks');
  const c = page(0);
  out.follow('ses_c', c.f);
  out.noted([{ id: 'ses_c', busy: false, lastReplyAt: 50000 }]);
  assert.deepEqual(c.seen, [], 'a page that does not know its times');
  state.rows = [];
  out.dispose();
});

test('once a run that wrote a conversation ends, the record of what it did does not count as a turn the page lacks', async () => {
  const { out, state, fire } = watch({ writers: new Map([[SESSION, [PLACE]]]) });
  const a = page(1000);
  out.follow(SESSION, a.f);
  await settle();
  state.clock = 60000;
  state.writers = new Map();
  await fire(2000);
  assert.deepEqual(a.seen.map((x) => x[0]), ['held', 'released']);
  out.noted([{ id: SESSION, busy: false, lastReplyAt: 59000 }]);
  assert.deepEqual(a.seen.map((x) => x[0]), ['held', 'released'], 'the release already reads it again');
  out.dispose();
});

/* ---------- the chat page held: src/ui/chat-panel.js hold(), release() and the page ---------- */

const { ChatPanel } = require('../../src/ui/chat-panel');
const { createFakeVscode, createFakePanel, Uri } = require('../ui/fake-vscode');
const CHAT = path.join(__dirname, '..', '..');
const PAGE = chatText.script();

function chatPage() {
  const panel = createFakePanel();
  const sent = [];
  const conversation = { id: SESSION, engine: 'opencode', cwd: '/w/p', on: () => () => {}, send: (text) => { sent.push(text); return Promise.resolve({ type: 'turnEnd', reason: 'endTurn' }); }, abort() {}, setModel: async () => {} };
  const chat = new ChatPanel({ vscode: createFakeVscode(), panel, extensionUri: Uri.file(CHAT), conversation, listModels: async () => [], respond: () => {} });
  return { panel, chat, sent };
}
const readOnlies = (panel) => panel.posted.filter((m) => m.type === 'readOnly').map(({ text, retry, clear }) => ({ text, retry, ...(clear ? { clear } : {}) }));

test('a held page shows the banner and sends nothing; Retry looks again; released, its message box sends again', async () => {
  const { panel, chat, sent } = chatPage();
  const checks = [];
  panel.fromPage({ type: 'ready' });
  await settle(20);
  chat.hold({ text: 'Open in opencode run in ~/p. This tab opens it here once it is closed there.', retry: true }, () => checks.push(1));
  await settle(20);
  assert.deepEqual(readOnlies(panel), [{ text: 'Open in opencode run in ~/p. This tab opens it here once it is closed there.', retry: true }]);
  panel.fromPage({ type: 'send', text: 'hello' });
  panel.fromPage({ type: 'retry' });
  await settle(20);
  assert.deepEqual(sent, [], 'nothing sent while held');
  assert.deepEqual(checks, [1], "the banner's Retry looks again");
  panel.fromPage({ type: 'ready' });
  await settle(20);
  assert.equal(readOnlies(panel).length, 2, 'a page loaded again gets the banner again');
  chat.release();
  await settle(20);
  assert.deepEqual(readOnlies(panel).pop(), { text: '', retry: false, clear: true });
  panel.fromPage({ type: 'send', text: 'hello' });
  await settle(20);
  assert.deepEqual(sent, ['hello']);
  panel.fromPage({ type: 'ready' });
  await settle(20);
  assert.equal(readOnlies(panel).filter((m) => !m.clear).length, 2, 'no banner for a page loaded once released');
  chat.dispose();
});

test('hold() leaves alone a page that shows a history only for another reason, and release() does not open it', async () => {
  const panel = createFakePanel();
  const conversation = { id: SESSION, engine: 'opencode', cwd: '/w/p', on: () => () => {}, send: () => Promise.resolve(), abort() {}, setModel: async () => {} };
  const chat = new ChatPanel({ vscode: createFakeVscode(), panel, extensionUri: Uri.file(CHAT), conversation, listModels: async () => [], respond: () => {},
    readOnly: { text: 'Open in the terminal interface on pts/3 in ~/p.', retry: true } });
  panel.fromPage({ type: 'ready' });
  await settle(20);
  chat.hold({ text: 'Open in opencode run in ~/p.', retry: true });
  chat.release();
  await settle(20);
  assert.deepEqual(readOnlies(panel), [{ text: 'Open in the terminal interface on pts/3 in ~/p.', retry: true }]);
  chat.dispose();
});

test('the page takes the banner down and puts the message box back in use when it is released', () => {
  const fn = PAGE.slice(PAGE.indexOf('function applyReadOnly(m)'), PAGE.indexOf("/* 'historyFailed' { failed, busy }"));
  assert.match(fn, /if \(m\.clear === true\) \{ releaseReadOnly\(\); return; \}/);
  const rel = PAGE.slice(PAGE.indexOf('function releaseReadOnly()'), PAGE.indexOf('function applyReadOnly(m)'));
  assert.match(rel, /heldBar\.remove\(\);/);
  assert.match(rel, /classList\.remove\('read-only'\)/);
  assert.match(rel, /form\.inert = false;/);
  assert.match(rel, /form\.removeAttribute\('aria-disabled'\);/);
  assert.match(rel, /placeholder\(\);/);
});

/* ---------- a message sent meanwhile: src/opencode/index.js send() ---------- */

const { EventEmitter } = require('events');
const { PassThrough } = require('stream');
const { createOpenCode } = require('../../src/opencode');
const sendBlocked = require('../../src/host/send-blocked');

/* A stand-in for `opencode acp` that answers a prompt once the test says so. */
function fakeAcp() {
  const child = new EventEmitter();
  child.stdin = new PassThrough();
  child.stdout = new PassThrough();
  child.stderr = new PassThrough();
  child.pid = fakePid(40);
  child.exitCode = null;
  child.signalCode = null;
  const got = [];
  const prompts = new Map();
  const send = (m) => { if (child.exitCode === null) child.stdout.write(`${JSON.stringify(m)}\n`); };
  const reply = (id, result) => send({ jsonrpc: '2.0', id, result });
  const alive = setInterval(() => {}, 1 << 30);
  const exit = (code, signal) => {
    if (child.exitCode !== null) return;
    clearInterval(alive);
    child.exitCode = code === null ? 1 : code;
    setImmediate(() => { child.stdout.end(); child.emit('exit', code, signal || null); });
  };
  child.kill = (signal) => { exit(null, signal || 'SIGTERM'); return true; };
  let buf = '';
  child.stdin.setEncoding('utf8');
  child.stdin.on('data', (d) => {
    buf += d;
    for (let i = buf.indexOf('\n'); i >= 0; i = buf.indexOf('\n')) {
      const msg = JSON.parse(buf.slice(0, i));
      buf = buf.slice(i + 1);
      got.push(msg);
      const p = msg.params || {};
      if (msg.method === 'initialize') reply(msg.id, { protocolVersion: 1, agentCapabilities: { loadSession: true, sessionCapabilities: {} } });
      else if (msg.method === 'session/new') reply(msg.id, { sessionId: SESSION, configOptions: [] });
      else if (msg.method === 'session/prompt') prompts.set(p.sessionId, msg.id);
      else if (msg.id !== undefined) reply(msg.id, {});
    }
  });
  child.stdin.on('finish', () => exit(0));
  return { child, prompts: () => got.filter((m) => m.method === 'session/prompt').length, finish: (id) => reply(prompts.get(id), { stopReason: 'end_turn' }) };
}

test('a message that would start a turn while an opencode run writes the conversation is not sent: the page says why and gets it back', { timeout: 15000 }, async (t) => {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'agent-tower-outside-send-'));
  t.after(() => fs.rmSync(root, { recursive: true, force: true }));
  let writer = '';
  const asked = [];
  const agent = fakeAcp();
  const oc = createOpenCode({ root, findOpenCode: () => ({ path: '/fake/bin/opencode', version: { major: 2, minor: 4, patch: 1, text: '2.4.1' } }),
    startAcp: () => ({ child: agent.child, stderrTail: () => '', args: ['acp'] }), execFile: (file, args, o, cb) => cb(new Error('not expected')),
    idleStopMs: 0, stopWaitMs: 2000, log: () => {}, outsideWriter: (id) => { asked.push(id); return writer; } });
  t.after(() => oc.dispose());
  const s = await oc.createSession('/w/p');
  writer = 'opencode run in ~/p';
  const r = await s.send('Hello.');
  assert.deepEqual([r.type, r.reason, r.error.outside], ['turnEnd', 'error', true]);
  assert.equal(r.error.message, 'This conversation runs in opencode run in ~/p. Send the message again once it has ended there.');
  assert.deepEqual(sendBlocked.refusedOf(r), { title: 'Unable to send message', message: r.error.message }, "the page's dialog, with the words back in the box");
  assert.equal(agent.prompts(), 0, 'nothing went to OpenCode');
  assert.deepEqual(asked, [SESSION]);
  writer = '';
  const next = s.send('Hello.');
  for (let i = 0; i < 300 && !agent.prompts(); i++) await settle(10);
  assert.equal(agent.prompts(), 1, 'once the run has ended, it goes');
  agent.finish(SESSION);
  assert.equal((await next).reason, 'endTurn');
});

test('where the check for an opencode run answers later, the message is queued and its turn begins at once: it is not sent when one writes the conversation, a stop meanwhile ends it, and it goes once none does', { timeout: 15000 }, async (t) => {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'agent-tower-outside-later-'));
  t.after(() => fs.rmSync(root, { recursive: true, force: true }));
  const answers = [];
  const agent = fakeAcp();
  const oc = createOpenCode({ root, findOpenCode: () => ({ path: '/fake/bin/opencode', version: { major: 2, minor: 4, patch: 1, text: '2.4.1' } }),
    startAcp: () => ({ child: agent.child, stderrTail: () => '', args: ['acp'] }), execFile: (file, args, o, cb) => cb(new Error('not expected')),
    idleStopMs: 0, stopWaitMs: 2000, log: () => {}, outsideWriter: () => new Promise((resolve) => { answers.push(resolve); }) });
  t.after(() => oc.dispose());
  const s = await oc.createSession('/w/p');
  const events = [];
  s.on((ev) => events.push(ev));
  const asked = async (n) => { for (let i = 0; i < 300 && answers.length < n; i++) await settle(10); return answers.length; };

  const refused = s.send('Hello.');
  assert.equal(events.filter((e) => e.type === 'turnStart').length, 1, 'its turn begins at once, before the check has answered');
  assert.equal(await asked(1), 1);
  answers[0]('opencode run in ~/p');
  const r = await refused;
  assert.deepEqual([r.type, r.reason, r.error.outside], ['turnEnd', 'error', true]);
  assert.deepEqual(sendBlocked.refusedOf(r), { title: 'Unable to send message', message: 'This conversation runs in opencode run in ~/p. Send the message again once it has ended there.' },
    'the same dialog as for a check that answers at once, with the words back in the box');
  await settle(20);
  assert.ok(events.some((e) => e.type === 'userMessageWithdrawn' && e.reason === 'unsent'), 'the message the turn showed is taken back');
  assert.equal(agent.prompts(), 0, 'nothing went to OpenCode');

  const stopped = s.send('Again.');
  assert.equal(await asked(2), 2);
  s.abort();
  const end = await Promise.race([stopped, settle(1000).then(() => null)]);
  assert.ok(end, 'a stop ends it while the check has not answered');
  assert.equal(end.reason, 'aborted');
  answers[1]('');
  await settle(20);
  assert.equal(agent.prompts(), 0, 'and it is not sent once the check answers');

  const sent = s.send('Go on.');
  assert.equal(await asked(3), 3);
  answers[2]('');
  for (let i = 0; i < 300 && !agent.prompts(); i++) await settle(10);
  assert.equal(agent.prompts(), 1, 'with no opencode run, it goes');
  agent.finish(SESSION);
  assert.equal((await sent).reason, 'endTurn');
});

test('a change of OpenCode\'s database right after a page starts to follow is not taken as where the database stands', async () => {
  const { out, state, fire } = watch();
  const a = page();
  out.follow(SESSION, a.f);
  state.stamp = 's2';
  state.writers = new Map([[SESSION, [PLACE]]]);
  await settle();
  await fire(3000);
  assert.deepEqual(a.seen, [['held', 'opencode run in ~/p']]);
  out.dispose();
});

test('records the session list reads that say a turn runs, with none running here, make the page look, no more often than every ten seconds', async () => {
  const { out, state } = watch();
  const a = page();
  out.follow(SESSION, a.f);
  await settle();
  const first = state.scans;
  state.writers = new Map([[SESSION, [PLACE]]]);
  state.clock += 10000;
  out.noted([{ id: SESSION, busy: true, lastReplyAt: 1 }]);
  await settle();
  assert.equal(state.scans, first + 1);
  assert.deepEqual(a.seen, [['held', 'opencode run in ~/p']]);
  const b = page();
  out.follow('ses_b', b.f);
  await settle();
  const second = state.scans;
  out.noted([{ id: 'ses_b', busy: true, lastReplyAt: 1 }]);
  await settle();
  assert.equal(state.scans, second, 'not within ten seconds of the last look');
  out.dispose();
});

test('the readings of the processes above ran in this process, not in a child that a loaded machine can keep past its time', LINUX_ONLY, () => {
  assert.ok(here.jobs.includes('opencode'), `scans run here: ${here.jobs.join(', ')}`);
});
