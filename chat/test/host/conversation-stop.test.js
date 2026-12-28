// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * Stop... on a row of the session list for the chat pages' conversations (src/host/conversation-stop.js): what each
 * engine says stopping stops and leaves running, which calls the stop makes on each engine's conversation, and the
 * sources' side of it (src/host/engine-source.js for Claude Code, Codex and Antigravity, src/host/session-source.js
 * for OpenCode): which rows offer it, describeStop and the 'stop' action. The conversations are stand-ins.
 */
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const os = require('os');
const path = require('path');

const stop = require('../../src/host/conversation-stop');
const { registerAll } = require('../../src/host/engine-source');
const { createSessionSource } = require('../../src/host/session-source');

const CC = 'c1a0f000-1111-4222-8333-44445555a001';
const CC_IDLE = 'c1a0f000-1111-4222-8333-44445555a002';
const CC_OLD = 'c1a0f000-1111-4222-8333-44445555a003';
const CC_HOST = 'c1a0f000-1111-4222-8333-44445555a004';
const CX = '01a30000-0000-7000-8000-0000000a0001';
const CX_IDLE = '01a30000-0000-7000-8000-0000000a0002';

/* A snapshot's background work (src/host/session-manager.js): a command, a sub-agent in the background, one of the
   turn, and what left the program. */
const BACKGROUND = [
  { kind: 'command', id: 'bash-1', title: 'npm test', pid: 4301 },
  { kind: 'subagent', id: 'agent-2', title: 'Explore the parser', backgrounded: true },
  { kind: 'subagent', id: 'agent-3', title: 'Read the logs', backgrounded: false },
  { kind: 'session', id: 'job-4', title: 'Nightly report' },
  { kind: 'worker', id: 'w-5', title: 'claude -p summarize', pid: 4305 },
  { kind: 'detached', id: 'd-6', title: 'nohup ./serve.sh', pid: 4306 },
];

/* A stand-in conversation of `engine` that records the calls made on it, in order. */
function convOf(engine, { info = {}, queued = null, stopsSubagents = false, missing = [] } = {}) {
  const calls = [];
  const c = { calls };
  const rec = (name, answer) => (...args) => { calls.push(args.length ? [name, ...args] : [name]); return answer; };
  c.abort = rec('abort');
  if (engine === 'claude') {
    c.stopInfo = async () => ({ pid: 0, left: [], held: [], ...info });
    c.stopAll = async (o) => { calls.push(['stopAll', o]); return { ok: true, said: '' }; };
  }
  if (engine === 'codex') {
    c.queued = () => queued || { items: [] };
    c.clearQueue = async () => { calls.push(['clearQueue']); return 1; };
    c.stopAllBackground = async () => { calls.push(['stopAllBackground']); return { ok: true, said: '' }; };
    c.stopSubagents = async () => { calls.push(['stopSubagents']); };
  }
  if (engine === 'opencode') {
    c.queued = async () => queued || [];
    c.stopTurn = rec('stopTurn');
    c.stopsSubagents = () => stopsSubagents;
    c.stopSubagent = async (id) => { calls.push(['stopSubagent', id]); return { ok: true, said: '' }; };
  }
  for (const m of missing) delete c[m];
  return c;
}

test('canStop: an engine\'s conversation needs the calls its stop makes', () => {
  assert.equal(stop.canStop('claude', convOf('claude')), true);
  assert.equal(stop.canStop('claude', convOf('claude', { missing: ['stopAll'] })), false, 'a Claude Code conversation of a host without stopAll()');
  assert.equal(stop.canStop('opencode', convOf('opencode')), true);
  assert.equal(stop.canStop('opencode', convOf('opencode', { missing: ['stopTurn'] })), false, 'an OpenCode one without stopTurn() could not keep its messages');
  assert.equal(stop.canStop('codex', convOf('codex')), true);
  assert.equal(stop.canStop('antigravity', convOf('antigravity')), true);
  assert.equal(stop.canStop('codex', null), false);
});

test('Claude Code: its turn, its program and its pid, its background work by name; what left the program keeps running', async () => {
  const conv = convOf('claude', { info: { pid: 4242, held: [{ messageId: 'm1', text: 'Also update the README' }, { messageId: 'm2', text: '' }] } });
  const plan = await stop.planOf({ engine: 'claude', conv, snap: { activity: 'working', background: BACKGROUND } });
  assert.deepEqual(plan, {
    stops: ['its turn', "Claude Code's program (pid 4242)", 'the background command “npm test”', 'the sub-agent “Explore the parser”'],
    keeps: ['the claude --bg session “Nightly report”', 'the claude -p worker “claude -p summarize” (pid 4305)', 'the detached command “nohup ./serve.sh” (pid 4306)', stop.LEFT_LINE],
    held: ['Also update the README', ''],
    kept: stop.KEPT_WORDS.claude,
  });
  assert.deepEqual(await stop.stopNow({ engine: 'claude', conv, snap: { background: BACKGROUND }, discard: true }), { outcome: 'done', reason: '' });
  assert.deepEqual(conv.calls, [['stopAll', { discard: true, work: ['bash-1', 'agent-2'] }]],
    'one call: the background command and the background sub-agent by their ids; the turn\'s own sub-agent goes with the turn, and the rest is left');
});

test('Claude Code: one that follows a program an earlier host left names that process, not a program of its own', async () => {
  const conv = convOf('claude', { info: { pid: 0, left: [5150, 5151] } });
  const plan = await stop.planOf({ engine: 'claude', conv, snap: { activity: 'working', background: [] } });
  assert.deepEqual(plan.stops, ['its turn', 'the claude process 5150, 5151 that runs it, which an earlier Agent Tower background process left']);
  assert.equal(plan.kept, '', 'no message waits, so nothing is said of kept ones');
  const idle = await stop.planOf({ engine: 'claude', conv: convOf('claude', { info: { pid: 77 } }), snap: { activity: 'stopped' } });
  assert.deepEqual(idle.stops, ["Claude Code's program (pid 77)"], 'an idle one stops its program alone');
});

test('Claude Code: a stop that did not all go is failed, with what did not stop', async () => {
  const conv = convOf('claude');
  conv.stopAll = async () => ({ ok: false, said: 'It has already ended.' });
  assert.deepEqual(await stop.stopNow({ engine: 'claude', conv, snap: {} }), { outcome: 'failed', reason: 'It has already ended.' });
  conv.stopAll = async () => { throw new Error('the conversation host did not answer'); };
  assert.deepEqual(await stop.stopNow({ engine: 'claude', conv, snap: {} }), { outcome: 'failed', reason: 'the conversation host did not answer' });
});

test('Codex: its turn and background work stop; the app-server goes on; the queue is cleared only when discarded', async () => {
  const conv = convOf('codex', { queued: { items: [{ id: 'q1', text: 'Next, the tests' }], paused: 'interrupted' } });
  const snap = { activity: 'working', background: [{ kind: 'command', id: 'cmd-1', title: 'cargo build' }, { kind: 'subagent', id: 'kid-1', title: 'Hubble' }] };
  const plan = await stop.planOf({ engine: 'codex', conv, snap });
  assert.deepEqual(plan, { stops: ['its turn', 'the background command “cargo build”', 'the sub-agent “Hubble”'],
    keeps: [stop.SHARED_WORDS.codex, stop.LEFT_LINE], held: ['Next, the tests'], kept: stop.KEPT_WORDS.codex });
  await stop.stopNow({ engine: 'codex', conv, snap, discard: true });
  assert.deepEqual(conv.calls, [['clearQueue'], ['abort'], ['stopAllBackground'], ['stopSubagents']]);
  const kept = convOf('codex');
  await stop.stopNow({ engine: 'codex', conv: kept, snap: { activity: 'working', background: [] }, discard: false });
  assert.deepEqual(kept.calls, [['abort'], ['stopAllBackground']], 'kept messages stay in Codex\'s queue; no sub-agent, no stopSubagents()');
});

test('OpenCode: kept messages run after the turn, discarded ones go with abort(); background commands by pid, sub-agents where OpenCode can', async () => {
  const snap = { activity: 'working', detached: 2, background: [{ kind: 'command', id: 'sh-1', title: 'make watch', pid: 7001 }, { kind: 'command', id: 'sh-2', title: 'no pid' },
    { kind: 'subagent', id: 'ses_kid', title: 'General' }] };
  const conv = convOf('opencode', { queued: [{ messageId: 'h1', text: 'then deploy' }], stopsSubagents: true });
  const plan = await stop.planOf({ engine: 'opencode', conv, snap });
  assert.deepEqual(plan, { stops: ['its turn', 'the background command “make watch”', 'the background command “no pid”', 'the sub-agent “General”'],
    keeps: [stop.SHARED_WORDS.opencode, '2 commands it left running outside OpenCode', stop.LEFT_LINE], held: ['then deploy'], kept: stop.KEPT_WORDS.opencode });
  const signalled = [];
  const stopCommand = async (b) => { signalled.push(b.pid); return { ok: true, said: '' }; };
  await stop.stopNow({ engine: 'opencode', conv, snap, discard: false, stopCommand });
  assert.deepEqual([conv.calls, signalled], [[['stopTurn'], ['stopSubagent', 'ses_kid']], [7001]], 'a command with no pid is not signalled');
  const thrown = convOf('opencode');
  const r = await stop.stopNow({ engine: 'opencode', conv: thrown, snap, discard: true, stopCommand: async () => ({ ok: false, said: 'It has already ended, or it is no longer a process of this conversation.' }) });
  assert.deepEqual([thrown.calls, r.outcome], [[['abort']], 'failed'], 'discarded: abort(), which drops the queue with the turn; a command that did not stop is said');
});

test('Antigravity: its turn, and agy goes on', async () => {
  const conv = convOf('antigravity');
  assert.deepEqual(await stop.planOf({ engine: 'antigravity', conv, snap: { activity: 'waiting' } }),
    { stops: ['its turn'], keeps: [stop.SHARED_WORDS.antigravity, stop.LEFT_LINE], held: [], kept: '' });
  await stop.stopNow({ engine: 'antigravity', conv, snap: {} });
  assert.deepEqual(conv.calls, [['abort']]);
});

/* The Claude Code and Codex sources against stand-ins for the backend, the session manager and the conversation host. */
function sources(t) {
  const home = fs.mkdtempSync(path.join(os.tmpdir(), 'stop-rows-'));
  t.after(() => fs.rmSync(home, { recursive: true, force: true }));
  const rows = [CC, CC_IDLE, CC_OLD, CC_HOST].map((id, i) => ({ id, title: `Claude ${i}`, cwd: '/w', createdAt: 1, lastActiveAt: 900 - i, status: 'idle', engine: 'claude' }))
    .concat([CX, CX_IDLE].map((id, i) => ({ id, title: `Codex ${i}`, cwd: '/w', createdAt: 1, lastActiveAt: 800 - i, status: 'idle', engine: 'codex' })));
  const engines = Object.fromEntries(rows.map((r) => [r.id, r.engine]));
  const backend = { listSessions: async () => rows, onDidChangeSessions: () => ({ dispose() {} }), engineOf: (id) => engines[id] || '', engine: () => null, engines: () => [] };
  const snaps = new Map([[CC, { sessionId: CC, cwd: '/w', activity: 'stopped', background: [{ kind: 'command', id: 'bash-9', title: 'tail -f log' }] }],
    [CC_IDLE, { sessionId: CC_IDLE, cwd: '/w', activity: 'stopped', background: [] }], [CC_OLD, { sessionId: CC_OLD, cwd: '/w', activity: 'working', background: [] }],
    [CX, { sessionId: CX, cwd: '/w', activity: 'working', background: [] }], [CX_IDLE, { sessionId: CX_IDLE, cwd: '/w', activity: 'stopped', background: [] }]]);
  const convs = new Map([[CC, convOf('claude', { info: { pid: 4242 } })], [CC_IDLE, convOf('claude')], [CC_OLD, convOf('claude', { missing: ['stopAll'] })],
    [CX, convOf('codex')], [CX_IDLE, convOf('codex')]]);
  const opened = [];
  const manager = { has: (id) => snaps.has(id), snapshot: (id) => (snaps.has(id) ? { ...snaps.get(id) } : null), get: (id) => (convs.has(id) ? { conversation: convs.get(id) } : null),
    list: () => [...snaps.values()], panelOf: () => null, send: () => {}, onDidChange: () => ({ dispose() {} }) };
  const vscode = { Uri: { file: (fsPath) => ({ fsPath }) }, extensions: { getExtension: () => undefined }, workspace: { isTrusted: true },
    window: { tabGroups: { activeTabGroup: { activeTab: null }, onDidChangeTabs: () => ({ dispose() {} }) } } };
  const regs = [];
  const all = registerAll({ vscode, core: { registerSource: (s) => { regs.push(s); return { accepted: true, registration: { dispose() {} } }; } }, backend, manager,
    open: async () => true, create: async () => '', isChatTab: () => false, sessionOfUri: () => '', folders: () => ['/w'], log: () => {}, env: {}, home,
    /* CC's program runs; CC_IDLE's has stopped. CC_HOST runs in the conversation host with no window showing it. */
    programRuns: (id) => (id === CC ? true : id === CC_IDLE ? false : null),
    goesOn: () => true, hostUnshown: (id) => id === CC_HOST,
    hosted: async (engine) => (engine === 'claude' ? [{ id: CC_HOST, state: 'working' }] : []),
    openUnshown: async (id) => { opened.push(id); snaps.set(id, { sessionId: id, cwd: '/w', activity: 'working', background: [] }); convs.set(id, convOf('claude', { info: { pid: 4343 } })); } });
  t.after(() => all.dispose());
  return { claude: regs.find((s) => s.id === 'claude-code'), codex: regs.find((s) => s.id === 'codex'), convs, opened };
}

test('engine sources: Stop... on rows whose program runs, or whose turn or background work runs; describeStop and the stop', async (t) => {
  const { claude, codex, convs, opened } = sources(t);
  assert.deepEqual([claude.sessionActions.stop, codex.sessionActions.stop], [true, true]);
  const cc = Object.fromEntries((await claude.listSessions({ folders: ['/w'] })).sessions.map((s) => [s.sessionId, s.stoppable === true]));
  assert.deepEqual(cc, { [CC]: true, [CC_IDLE]: false, [CC_OLD]: false, [CC_HOST]: true },
    'a Claude Code conversation whose program runs, not one whose program has stopped, nor one whose host has no stopAll(); and one the host runs with no window showing it, while its turn runs there');
  const cx = Object.fromEntries((await codex.listSessions({ folders: ['/w'] })).sessions.map((s) => [s.sessionId, s.stoppable === true]));
  assert.deepEqual(cx, { [CX]: true, [CX_IDLE]: false }, 'a Codex conversation while its turn runs, not an idle one: its app-server is shared');

  assert.deepEqual(await claude.describeStop([CC, CX]), [{ sessionId: CC, stops: ["Claude Code's program (pid 4242)", 'the background command “tail -f log”'],
    keeps: [stop.LEFT_LINE], held: [], kept: '' }], 'another agent\'s conversation is left out');
  assert.deepEqual((await claude.runSessionAction('stop', [CC], { discardHeld: true })).results, [{ sessionId: CC, outcome: 'done', reason: '' }]);
  assert.deepEqual(convs.get(CC).calls, [['stopAll', { discard: true, work: ['bash-9'] }]]);

  const plan = await claude.describeStop([CC_HOST]);
  assert.deepEqual([opened, plan[0].stops], [[CC_HOST], ['its turn', "Claude Code's program (pid 4343)"]], 'one the host runs with no page here opens here with no page first');
  await claude.runSessionAction('stop', [CC_HOST], {});
  assert.deepEqual(convs.get(CC_HOST).calls, [['stopAll', { discard: false, work: [] }]], 'with no discardHeld its messages are kept');
  assert.equal((await codex.runSessionAction('stop', [CC], {})).results[0].outcome, 'refused', 'a source refuses another agent\'s conversation');
});

test('OpenCode source: Stop... on a row open here while its turn or background work runs, describeStop and the stop', async () => {
  const here = { ses_busy: { sessionId: 'ses_busy', activity: 'working', background: [{ kind: 'command', id: 'sh-1', title: 'make watch', pid: 7001 }] },
    ses_idle: { sessionId: 'ses_idle', activity: 'stopped', background: [] } };
  const convs = { ses_busy: convOf('opencode', { queued: [{ messageId: 'h1', text: 'then deploy' }] }), ses_idle: convOf('opencode') };
  const records = Object.keys(here).concat('ses_away').map((id) => ({ id, title: id, cwd: '/w', parentId: '', createdAt: 100, lastActiveAt: 300, lastReplyAt: 300, viewedAt: 0, archivedAt: 0, busy: false }));
  const signalled = [];
  const source = createSessionSource({
    index: { list: async () => records, all: async () => records, stamp: async () => 's1', invalidate: () => {} },
    elsewhere: { scan: async () => ({ at: 1, procs: [], tabs: new Map(), active: new Set() }), placesOf: () => [], kindOf: () => 'user', noteRuns: () => ({}) },
    manager: { has: (id) => id in here, snapshot: (id) => here[id] || null, get: (id) => (convs[id] ? { conversation: convs[id] } : null) },
    ours: () => false, holder: () => null, otherWindows: async () => [], open: async () => true, create: async () => '', canRename: () => true, rename: async () => {},
    remove: async () => {}, canFork: () => false, fork: async () => {}, platform: 'linux', commands: {},
    stopCommand: async (id, b) => { signalled.push([id, b.pid]); return { ok: true, said: '' }; },
    setInterval: () => 0, clearInterval: () => {},
  });
  assert.equal(source.sessionActions.stop, true);
  const rows = Object.fromEntries((await source.listSessions({ folders: ['/w'] })).sessions.map((s) => [s.sessionId, s.stoppable === true]));
  assert.deepEqual(rows, { ses_busy: true, ses_idle: false, ses_away: false });
  assert.deepEqual(await source.describeStop(['ses_busy', 'ses_away']), [{ sessionId: 'ses_busy', stops: ['its turn', 'the background command “make watch”'],
    keeps: [stop.SHARED_WORDS.opencode, stop.LEFT_LINE], held: ['then deploy'], kept: stop.KEPT_WORDS.opencode }]);
  assert.deepEqual((await source.runSessionAction('stop', ['ses_busy'], { discardHeld: false })).results, [{ sessionId: 'ses_busy', outcome: 'done', reason: '' }]);
  assert.deepEqual([convs.ses_busy.calls, signalled], [[['stopTurn']], [['ses_busy', 7001]]]);
  assert.equal((await source.runSessionAction('stop', ['ses_away'], {})).results[0].outcome, 'refused', 'one not open here is refused');
});
