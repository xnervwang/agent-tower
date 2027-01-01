// BSD 3-Clause License
// Copyright (c) 2027, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * The sources' side of Stop... and Delete... on a conversation the conversation host runs with no page of it in this
 * window, its tab closed while it waited on a question (src/host/session-source.js for OpenCode, src/host/engine-source.js
 * for Claude Code, Codex and Antigravity): its row offers Stop...; describeStop and 'stop' open it here with no page
 * first, as for a message; and a 'delete' once it has stopped lets go of it here before deleting it, rather than
 * refusing it as open in this window. One still running when the delete comes is refused. The conversations, the
 * session manager and the host are stand-ins.
 */
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const os = require('os');
const path = require('path');

const stop = require('../../src/host/conversation-stop');
const { registerAll } = require('../../src/host/engine-source');
const { createSessionSource } = require('../../src/host/session-source');

const OC = 'ses_0pickAColour0000000000';
const CC = 'c1a0f000-1111-4222-8333-44445555b001';
const HOST_PLACE = 'the Agent Tower background process';

/* The conversation host's record of the conversation, and this window's session manager over what opens here with no
   page. `stops` false for a conversation whose stop does not end its wait. */
function world({ engine, id, stops = true }) {
  const calls = [];
  const here = {};
  const convs = {};
  const unshown = new Set();
  let host = { id, state: 'waiting', waitingFor: { kind: 'question' } };
  const ended = () => { if (stops) { here[id].activity = 'stopped'; host = { id, state: 'stopped' }; } };
  const rec = (c, name, then) => (...args) => { c.calls.push([name, ...args]); then(); return name === 'stopAll' ? { ok: true, said: '' } : undefined; };
  const conv = () => {
    const c = { calls: [] };
    c.abort = rec(c, 'abort', ended);
    if (engine === 'opencode') { c.stopTurn = rec(c, 'stopTurn', ended); c.queued = async () => []; }
    if (engine === 'claude') { c.stopAll = async (o) => rec(c, 'stopAll', ended)(o); c.stopInfo = async () => ({ pid: 0, left: [], held: [] }); }
    return c;
  };
  const manager = {
    has: (x) => x in here,
    snapshot: (x) => (here[x] ? { ...here[x] } : null),
    get: (x) => (convs[x] ? { conversation: convs[x] } : null),
    ids: () => Object.keys(here),
    list: () => Object.values(here),
    unshown: (x) => unshown.has(x),
    letGo: (x) => { calls.push(['letGo', x]); if (!unshown.has(x)) return false; delete here[x]; delete convs[x]; unshown.delete(x); return true; },
    panelOf: () => null,
    onDidChange: () => ({ dispose() {} }),
  };
  const openUnshown = async (x) => {
    calls.push(['openUnshown', x]);
    here[x] = { sessionId: x, cwd: '/w', activity: host.state, ...(host.waitingFor ? { waitingFor: host.waitingFor } : {}), background: [] };
    convs[x] = conv();
    unshown.add(x);
  };
  return { calls, here, convs, manager, openUnshown, hosted: async () => [host], hostUnshown: (x) => x === id && !(x in here), convOf: () => convs[id] };
}

test('OpenCode: a conversation the host runs with no page here, waiting on a question: Stop..., then Delete... once it stopped', async () => {
  const w = world({ engine: 'opencode', id: OC });
  const records = [{ id: OC, title: 'Pick a colour', cwd: '/w', parentId: '', createdAt: 100, lastActiveAt: 300, lastReplyAt: 300, viewedAt: 0, archivedAt: 0, busy: true }];
  const source = createSessionSource({
    index: { list: async () => records, all: async () => records, find: async (x) => records.find((r) => r.id === x) || null, stamp: async () => 's1', invalidate: () => {} },
    elsewhere: { scan: async () => ({ at: 1, procs: [], tabs: new Map(), active: new Set() }), placesOf: () => [], kindOf: () => 'user', noteRuns: () => ({}) },
    manager: w.manager, hosted: w.hosted, goesOn: () => true, hostUnshown: w.hostUnshown, openUnshown: w.openUnshown,
    ours: () => false, holder: () => null, otherWindows: async () => [], open: async () => true, create: async () => '', canRename: () => true, rename: async () => {},
    remove: async (x) => { w.calls.push(['remove', x]); }, canFork: () => false, fork: async () => {}, platform: 'linux', commands: {},
    setInterval: () => 0, clearInterval: () => {},
  });
  const [row] = (await source.listSessions({ folders: ['/w'] })).sessions;
  assert.deepEqual([row.activity, row.waitingFor, row.live, (row.elsewhere || []).map((e) => [e.label, e.background]), row.stoppable],
    ['waiting', { kind: 'question' }, true, [[HOST_PLACE, true]], true], 'its row waits on the question, held by the host, and offers Stop...');
  assert.deepEqual(await source.describeStop([OC]), [{ sessionId: OC, stops: ['its turn'], keeps: [stop.SHARED_WORDS.opencode, stop.LEFT_LINE], held: [], kept: '' }],
    'what stopping it stops, once it has opened here with no page');
  assert.deepEqual(w.calls, [['openUnshown', OC]]);
  assert.deepEqual((await source.runSessionAction('stop', [OC], { discardHeld: true })).results, [{ sessionId: OC, outcome: 'done', reason: '' }]);
  assert.deepEqual(w.convOf().calls, [['abort']], 'discarded messages: abort(), as Stop on its page does');
  assert.deepEqual((await source.runSessionAction('delete', [OC], {})).results, [{ sessionId: OC, outcome: 'done' }]);
  assert.deepEqual(w.calls, [['openUnshown', OC], ['letGo', OC], ['remove', OC]], 'stopped, it is let go of here, then deleted');
});

test('OpenCode: a delete of one opened here with no page that still waits is refused, and it stays', async () => {
  const w = world({ engine: 'opencode', id: OC, stops: false });
  const records = [{ id: OC, title: 'Pick a colour', cwd: '/w', parentId: '', createdAt: 100, lastActiveAt: 300, lastReplyAt: 300, viewedAt: 0, archivedAt: 0, busy: true }];
  const source = createSessionSource({
    index: { list: async () => records, all: async () => records, find: async (x) => records.find((r) => r.id === x) || null, stamp: async () => 's1', invalidate: () => {} },
    elsewhere: { scan: async () => ({ at: 1, procs: [], tabs: new Map(), active: new Set() }), placesOf: () => [], kindOf: () => 'user', noteRuns: () => ({}) },
    manager: w.manager, hosted: w.hosted, goesOn: () => true, hostUnshown: w.hostUnshown, openUnshown: w.openUnshown,
    ours: () => false, holder: () => null, otherWindows: async () => [], open: async () => true, create: async () => '', canRename: () => true, rename: async () => {},
    remove: async (x) => { w.calls.push(['remove', x]); }, canFork: () => false, fork: async () => {}, platform: 'linux', commands: {},
    setInterval: () => 0, clearInterval: () => {},
  });
  await source.runSessionAction('stop', [OC], { discardHeld: true });
  const [res] = (await source.runSessionAction('delete', [OC], {})).results;
  assert.deepEqual([res.outcome, /running/.test(res.reason), w.calls.filter((c) => c[0] !== 'openUnshown')], ['refused', true, []],
    'still waiting: refused as running, neither let go of nor removed');
});

test('Claude Code: the same through the engine source', async (t) => {
  const home = fs.mkdtempSync(path.join(os.tmpdir(), 'stop-delete-'));
  t.after(() => fs.rmSync(home, { recursive: true, force: true }));
  const w = world({ engine: 'claude', id: CC });
  const rows = [{ id: CC, title: 'Pick a colour', cwd: '/w', createdAt: 1, lastActiveAt: 900, status: 'idle', engine: 'claude', live: true,
    elsewhere: [{ kind: 'other', label: HOST_PLACE, detail: [], running: true }] }];
  const backend = { listSessions: async () => rows, onDidChangeSessions: () => ({ dispose() {} }), engineOf: () => 'claude', engine: () => null, engines: () => [],
    deleteSession: async (x) => { w.calls.push(['deleteSession', x]); return {}; } };
  const vscode = { Uri: { file: (fsPath) => ({ fsPath }) }, extensions: { getExtension: () => undefined }, workspace: { isTrusted: true },
    window: { tabGroups: { activeTabGroup: { activeTab: null }, onDidChangeTabs: () => ({ dispose() {} }) } } };
  const regs = [];
  const all = registerAll({ vscode, core: { registerSource: (s) => { regs.push(s); return { accepted: true, registration: { dispose() {} } }; } }, backend, manager: w.manager,
    open: async () => true, create: async () => '', isChatTab: () => false, sessionOfUri: () => '', folders: () => ['/w'], log: () => {}, env: {}, home,
    programRuns: () => null, goesOn: () => true, hostUnshown: w.hostUnshown, hosted: async (engine) => (engine === 'claude' ? w.hosted() : []), openUnshown: w.openUnshown });
  t.after(() => all.dispose());
  const claude = regs.find((s) => s.id === 'claude-code');
  const [row] = (await claude.listSessions({ folders: ['/w'] })).sessions;
  assert.deepEqual([row.activity, row.live, row.stoppable], ['waiting', true, true], 'it waits on the question in the host, and offers Stop...');
  assert.equal((await claude.runSessionAction('stop', [CC], { discardHeld: true })).results[0].outcome, 'done');
  assert.deepEqual((await claude.runSessionAction('delete', [CC], {})).results, [{ sessionId: CC, outcome: 'done', reason: '' }]);
  assert.deepEqual(w.calls, [['openUnshown', CC], ['letGo', CC], ['deleteSession', CC]], 'stopped, it is let go of here, then deleted');
});

test('OpenCode: a turn its background service runs, with no tab of it anywhere: Stop... interrupts it there, and Delete... once it stopped', async () => {
  const SVC = 'ses_0runsInTheService0000';
  let active = new Set([SVC]);
  const calls = [];
  const records = [{ id: SVC, title: 'Runs in the service', cwd: '/w', parentId: '', createdAt: 100, lastActiveAt: 300, lastReplyAt: 300, viewedAt: 0, archivedAt: 0, busy: true }];
  const source = createSessionSource({
    index: { list: async () => records, all: async () => records, find: async (x) => records.find((r) => r.id === x) || null, stamp: async () => 's1', invalidate: () => {},
      interrupt: async (x) => { calls.push(['interrupt', x]); const was = active.has(x); active = new Set([...active].filter((y) => y !== x)); return was; } },
    elsewhere: { scan: async () => ({ at: 1, procs: [], tabs: new Map(), active: new Set(active) }), placesOf: () => [], kindOf: () => 'user', noteRuns: () => ({}) },
    manager: { has: () => false, snapshot: () => null, get: () => null, ids: () => [], unshown: () => false, letGo: () => false },
    hosted: async () => [], goesOn: () => true, hostUnshown: () => false, openUnshown: async (x) => { calls.push(['openUnshown', x]); },
    ours: () => false, holder: () => null, otherWindows: async () => [], open: async () => true, create: async () => '', canRename: () => true, rename: async () => {},
    remove: async (x) => { calls.push(['remove', x]); }, canFork: () => false, fork: async () => {}, platform: 'linux', commands: {},
    setInterval: () => 0, clearInterval: () => {},
  });
  const [row] = (await source.listSessions({ folders: ['/w'] })).sessions;
  assert.deepEqual([row.activity, row.running, row.stoppable, row.elsewhere, row.hover],
    ['working', true, true, undefined, ['A turn runs in OpenCode\'s background service']], 'its row runs a turn, says where, and offers Stop...');
  assert.deepEqual(await source.describeStop([SVC]), [{ sessionId: SVC, stops: ['its turn in OpenCode\'s background service'],
    keeps: ['OpenCode\'s background service, which runs the turns of OpenCode\'s other clients too'], held: [], kept: '' }], 'what stopping it stops, with nothing opened here');
  assert.deepEqual((await source.runSessionAction('stop', [SVC], { discardHeld: true })).results, [{ sessionId: SVC, outcome: 'done', reason: '' }]);
  assert.deepEqual(calls, [['interrupt', SVC]], 'the service interrupts it, as its terminal interface does; it is not opened here');
  const [after] = (await source.listSessions({ folders: ['/w'] })).sessions;
  assert.deepEqual([after.activity, after.stoppable], ['stopped', undefined], 'once interrupted its row no longer runs');
  assert.deepEqual((await source.runSessionAction('delete', [SVC], {})).results, [{ sessionId: SVC, outcome: 'done' }]);
  assert.deepEqual(calls, [['interrupt', SVC], ['remove', SVC]], 'then it is deleted');
});
