// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/* The agent map's model (src/host/agent-map.js), built from the session manager's snapshot and the last /proc scan. */
const test = require('node:test');
const assert = require('node:assert/strict');
const { mapOf, NO_MAP, stopOf, find, STOP_BY_KIND, ENGINE_STOPS, BACKGROUND_STOPS, GOAL_ACTIONS, TYPE } = require('../../src/host/agent-map');

const T0 = 1795590000000;
const snap = (extra = {}) => ({ sessionId: 'ses_a', title: 'Fix the build', activity: 'background', background: [], detached: 0, ...extra });
const found = {
  detached: [{ pid: 777, command: 'sleep 287', startedAt: T0 + 30 }, { pid: 701, command: 'nohup ./watch.sh', startedAt: T0 + 10 }],
  runs: [{ pid: 800, command: 'opencode run summarize the logs', startedAt: T0 + 20, sessionId: 'ses_run', title: 'Summarize the logs' }],
};

test('no conversation, or nothing of it running, is NO_MAP', () => {
  assert.equal(mapOf(null, found), NO_MAP);
  assert.equal(mapOf(undefined), NO_MAP);
  assert.equal(mapOf('ses_a', found), NO_MAP, 'a snapshot is an object');
  assert.equal(mapOf(snap(), { detached: [], runs: [] }), NO_MAP);
  assert.equal(mapOf(snap(), []), NO_MAP);
  assert.equal(mapOf(snap()), NO_MAP);
  assert.equal(mapOf(snap(), { detached: [{ pid: 0, command: 'bad' }, null, 'x'] }), NO_MAP, 'entries without a pid are not listed');
  assert.deepEqual(NO_MAP, { type: TYPE, shown: false, me: null, background: [], detached: [], runs: [], subagents: [] });
  assert.equal(TYPE, 'agentMap');
  assert.ok(Object.isFrozen(NO_MAP) && Object.isFrozen(NO_MAP.detached), 'frozen, since every page is sent the same object');
});

test('the map is shown for each kind on its own', () => {
  const only = (m) => Object.fromEntries(['background', 'detached', 'runs', 'subagents'].map((k) => [k, m[k].length]));
  const cmd = mapOf(snap({ background: [{ kind: 'command', id: 'call_1', title: 'npm test', pid: 4321, since: T0 }] }), null);
  assert.equal(cmd.shown, true);
  assert.deepEqual(only(cmd), { background: 1, detached: 0, runs: 0, subagents: 0 });
  const sub = mapOf(snap({ background: [{ kind: 'subagent', id: 'ses_child', title: 'Look for the bug', pid: 0, since: T0 }] }), null);
  assert.deepEqual(only(sub), { background: 0, detached: 0, runs: 0, subagents: 1 });
  const away = mapOf(snap(), [{ pid: 777, command: 'sleep 287', startedAt: T0 }]);
  assert.deepEqual(only(away), { background: 0, detached: 1, runs: 0, subagents: 0 }, 'a scan that found no runs gives the detached list alone');
  const run = mapOf(snap(), { runs: found.runs });
  assert.deepEqual(only(run), { background: 0, detached: 0, runs: 1, subagents: 0 });
  const all = mapOf(snap({ background: [{ kind: 'command', id: 'c', title: 'x', pid: 9, since: T0 }, { kind: 'subagent', id: 's', title: 'y', since: T0 }] }), found);
  assert.deepEqual(only(all), { background: 1, detached: 2, runs: 1, subagents: 1 });
});

test('the fields of each entry', () => {
  const m = mapOf(snap({ background: [
    { kind: 'command', id: 'call_1', title: 'npm test', pid: 4321, since: T0 + 5 },
    { kind: 'subagent', id: 'ses_child', title: 'Look for the bug', pid: 0, since: T0 + 6 },
  ] }), found, { signals: true });
  assert.deepEqual(m.me, { title: 'Fix the build', dot: 'background' });
  assert.deepEqual(m.background, [{ key: 'command:4321:call_1', kind: 'command', id: 'call_1', pid: 4321, command: 'npm test', title: '', startMs: T0 + 5, stop: 'signal' }]);
  assert.deepEqual(m.subagents, [{ key: 'subagent:0:ses_child', kind: 'subagent', id: 'ses_child', pid: 0, command: '', title: 'Look for the bug', startMs: T0 + 6, stop: '' }]);
  assert.deepEqual(m.detached[0], { key: 'detached:701:', kind: 'detached', id: '', pid: 701, command: 'nohup ./watch.sh', title: '', startMs: T0 + 10, stop: 'signal' });
  assert.deepEqual(m.runs, [{ key: 'run:800:', kind: 'run', id: '', pid: 800, command: 'opencode run summarize the logs', title: 'Summarize the logs', startMs: T0 + 20,
    stop: 'signal', sessionId: 'ses_run' }]);
  assert.deepEqual(Object.keys(m), ['type', 'shown', 'me', 'background', 'detached', 'runs', 'subagents']);
  const odd = mapOf(snap({ title: 7, activity: 'nonsense', background: [{ kind: 'command', id: 3, title: null, pid: '12', since: 'soon' }] }), null);
  assert.deepEqual(odd.me, { title: '7', dot: 'stopped' });
  assert.equal(mapOf(snap({ asks: true }), found).me.dot, 'waiting', "a question in the plan makes the conversation's own card red once the turn is over, as on its tab");
  assert.equal(mapOf(snap({ asks: true, activity: 'working' }), found).me.dot, 'working', 'but not while a turn runs');
  assert.deepEqual(odd.background[0], { key: 'command:12:3', kind: 'command', id: '3', pid: 12, command: '', title: '', startMs: 0, stop: '' });
  const long = mapOf(snap(), [{ pid: 5, command: 'x'.repeat(1000), startedAt: T0 }]);
  assert.equal(long.detached[0].command.length, 1000, 'whole, up to 1000 characters, as Codex Plus keeps it; the page cuts its hover to 500');
});

test('each list is oldest first, then by pid', () => {
  const m = mapOf(snap({ background: [
    { kind: 'subagent', id: 'b', title: 'second', since: T0 + 2 },
    { kind: 'subagent', id: 'a', title: 'first', since: T0 + 1 },
    { kind: 'command', id: 'c2', title: 'later', pid: 30, since: T0 + 9 },
    { kind: 'command', id: 'c1', title: 'earlier', pid: 40, since: T0 + 3 },
  ] }), { detached: [...found.detached, { pid: 700, command: 'same start', startedAt: T0 + 30 }], runs: [] });
  assert.deepEqual(m.subagents.map((e) => e.title), ['first', 'second']);
  assert.deepEqual(m.background.map((e) => e.command), ['earlier', 'later']);
  assert.deepEqual(m.detached.map((e) => e.pid), [701, 700, 777], 'two that started together go by pid');
});

test('the Stop button signals a detached command, a run or a background command, never a subagent', () => {
  assert.deepEqual(STOP_BY_KIND, { command: 'signal', detached: 'signal', run: 'signal', subagent: '' });
  assert.equal(stopOf('detached', 777), 'signal');
  assert.equal(stopOf('run', 800), 'signal');
  assert.equal(stopOf('command', 4321), 'signal');
  assert.equal(stopOf('subagent', 0), '');
  assert.equal(stopOf('subagent', 55), '', 'not even with a pid');
  assert.equal(stopOf('command', 0), '', 'no pid, nothing to signal');
  assert.equal(stopOf('detached', 777, false), '', 'not without /proc to check whose process it is');
  assert.equal(stopOf('other', 777), '');
  const off = mapOf(snap({ background: [{ kind: 'command', id: 'c', title: 'x', pid: 9, since: T0 }] }), found);
  assert.deepEqual([...off.background, ...off.detached, ...off.runs].map((e) => e.stop), ['', '', '', ''], 'signals are off unless asked for');
});

test('find() looks an entry up by its key in any list', () => {
  const m = mapOf(snap({ background: [{ kind: 'subagent', id: 'ses_child', title: 'y', since: T0 }] }), found, { signals: true });
  assert.equal(find(m, 'run:800:').pid, 800);
  assert.equal(find(m, 'detached:777:').command, 'sleep 287');
  assert.equal(find(m, 'subagent:0:ses_child').title, 'y');
  assert.equal(find(m, 'detached:9999:'), null);
  assert.equal(find(m, ''), null);
  assert.equal(find(null, 'run:800:'), null);
  assert.equal(find(NO_MAP, 'run:800:'), null);
});

/* A Codex conversation's map (src/host/codex-map.js gives the goal, the wake-ups and the engine's stops). */
const THREAD = '01a27100-0000-7000-8000-00000000c0de';
const goal = (extra = {}) => ({ status: 'active', objective: 'Make the parser pass every test\nthen tidy up', tokensUsed: 12345, tokenBudget: 50000,
  timeUsedSeconds: 60, createdAt: T0, updatedAt: T0 + 1, actions: ['pause', 'clear'], ...extra });
const wakeup = (extra = {}) => ({ sessionId: THREAD, prompt: 'Check the build\nand report', everyMinutes: 10, setAt: T0, expiresAt: T0 + 7 * 86400e3,
  firedAt: 0, nextAt: T0 + 600e3, paused: false, open: true, ...extra });

test('a goal, a wake-up or a codex exec alone shows the map, each in a field of its own', () => {
  const g = mapOf(snap({ title: 'Parser fix' }), null, { goal: goal() });
  assert.equal(g.shown, true);
  assert.deepEqual(g.goal, { key: 'goal', kind: 'goal', status: 'active', objective: 'Make the parser pass every test\nthen tidy up', tokensUsed: 12345,
    tokenBudget: 50000, timeUsedSeconds: 60, updatedAt: T0 + 1, actions: ['pause', 'clear'] });
  assert.deepEqual(Object.keys(g), ['type', 'shown', 'me', 'background', 'detached', 'runs', 'subagents', 'goal']);
  const w = mapOf(snap(), null, { wakeups: [wakeup()] });
  assert.deepEqual(w.wakeups, [{ key: `wakeup:${THREAD}`, kind: 'wakeup', id: THREAD, prompt: 'Check the build\nand report', everyMinutes: 10,
    nextMs: T0 + 600e3, expiresMs: T0 + 7 * 86400e3, paused: false }]);
  assert.deepEqual(Object.keys(w), ['type', 'shown', 'me', 'background', 'detached', 'runs', 'subagents', 'wakeups']);
  const x = mapOf(snap(), { detached: [], runs: [], codexExec: [{ pid: 920, command: 'codex exec run the tests', startedAt: T0 + 3 }] }, { engine: true });
  assert.deepEqual(x.codexExec, [{ key: 'codexExec:920:', kind: 'codexExec', id: '', pid: 920, command: 'codex exec run the tests', title: '', startMs: T0 + 3, stop: 'engine' }]);
  assert.deepEqual(Object.keys(x), ['type', 'shown', 'me', 'background', 'detached', 'runs', 'subagents', 'codexExec']);
  const all = mapOf(snap(), { codexExec: [{ pid: 920, command: 'codex exec x', startedAt: T0 }] }, { goal: goal(), wakeups: [wakeup()] });
  assert.deepEqual(Object.keys(all).slice(-3), ['codexExec', 'wakeups', 'goal']);
  assert.equal(mapOf(snap(), null, { goal: null, wakeups: [] }), NO_MAP);
  assert.equal(mapOf(null, null, { goal: goal(), wakeups: [wakeup()] }), NO_MAP, 'no conversation, no map');
  assert.equal(mapOf(snap(), { codexExec: [{ pid: 0, command: 'bad' }] }), NO_MAP, 'a codex exec without a pid is not listed');
});

test('the goal: its budget is 0 without one, only the actions the buttons know are kept, and a complete goal is still shown', () => {
  assert.equal(mapOf(snap(), null, { goal: goal({ tokenBudget: null }) }).goal.tokenBudget, 0);
  assert.deepEqual(mapOf(snap(), null, { goal: goal({ actions: ['clear', 'explode', 'resume', 'clear'] }) }).goal.actions, ['resume', 'clear'], 'in the order of GOAL_ACTIONS');
  assert.deepEqual(GOAL_ACTIONS, ['pause', 'resume', 'clear']);
  const done = mapOf(snap(), null, { goal: goal({ status: 'complete', actions: ['clear'] }) });
  assert.deepEqual([done.shown, done.goal.status, done.goal.actions], [true, 'complete', ['clear']]);
  const odd = mapOf(snap(), null, { goal: { status: 7, objective: null, tokensUsed: 'x', actions: 'pause' } }).goal;
  assert.deepEqual(odd, { key: 'goal', kind: 'goal', status: '7', objective: '', tokensUsed: 0, tokenBudget: 0, timeUsedSeconds: 0, updatedAt: 0, actions: [] });
  assert.equal(mapOf(snap(), null, { goal: goal({ objective: 'y'.repeat(20000) }) }).goal.objective.length, 10000);
  assert.equal(mapOf(snap(), null, { goal: 'active' }), NO_MAP, 'a goal is an object');
});

test('the wake-ups: a paused one has no next time, one per conversation, and one without a prompt is left out', () => {
  assert.deepEqual(mapOf(snap(), null, { wakeups: [wakeup({ paused: true, nextAt: 0 })] }).wakeups.map((w) => [w.paused, w.nextMs]), [[true, 0]]);
  assert.equal(mapOf(snap(), null, { wakeups: [wakeup({ paused: true, nextAt: T0 })] }).wakeups[0].nextMs, 0);
  assert.equal(mapOf(snap(), null, { wakeups: [wakeup(), wakeup({ prompt: 'again' })] }).wakeups.length, 1);
  assert.equal(mapOf(snap(), null, { wakeups: [wakeup({ prompt: 5 }), wakeup({ sessionId: '' }), null, 'x'] }), NO_MAP);
  assert.equal(mapOf(snap(), null, { wakeups: 'none' }), NO_MAP);
});

test('a conversation whose engine stops its own work: a command still running after its turn by its id, one that left the agent or a codex exec by pid', () => {
  assert.deepEqual(ENGINE_STOPS, { command: 'id', detached: 'pid', codexExec: 'pid', claudeWorker: 'pid', claudeBg: 'pid' });
  assert.equal(stopOf('command', 0, false, true), 'engine', 'Codex gives no pid for a command it still runs');
  assert.equal(stopOf('detached', 777, false, true), 'engine');
  assert.equal(stopOf('codexExec', 920, true, true), 'engine', 'not by signal, even where signals could');
  assert.equal(stopOf('detached', 0, true, true), '');
  assert.equal(stopOf('subagent', 0, true, true), '');
  assert.equal(stopOf('run', 800, true, true), '');
  assert.equal(stopOf('codexExec', 920, true), '', 'without the engine, nothing stops a codex exec');
  const m = mapOf(snap({ background: [{ kind: 'command', id: 'item_7', title: 'sleep 20; echo finished', pid: 0, since: T0 },
    { kind: 'subagent', id: THREAD, title: 'Look', since: T0 }] }), { detached: [{ pid: 777, command: 'setsid sleep 20', startedAt: T0 }] }, { engine: true });
  assert.deepEqual([...m.background, ...m.detached, ...m.subagents].map((e) => [e.key, e.stop]),
    [['command:0:item_7', 'engine'], ['detached:777:', 'engine'], [`subagent:0:${THREAD}`, '']]);
});

test('a conversation with stopBackground stops its background commands and subagents by id, and the rest of its map is by signal', () => {
  assert.deepEqual(BACKGROUND_STOPS, { command: 'id', subagent: 'id', worker: 'id', session: 'id' });
  assert.equal(stopOf('command', 0, false, BACKGROUND_STOPS), 'engine', 'Claude Code gives no pid for a background command');
  assert.equal(stopOf('subagent', 0, false, BACKGROUND_STOPS), 'engine');
  assert.equal(stopOf('detached', 777, true, BACKGROUND_STOPS), 'signal', 'one that left the agent is still stopped by signal');
  assert.equal(stopOf('detached', 777, false, BACKGROUND_STOPS), '', 'and not at all without signals');
  assert.equal(stopOf('run', 800, true, BACKGROUND_STOPS), 'signal');
  const m = mapOf(snap({ background: [{ kind: 'command', id: 'bash_3', title: 'npm run watch', pid: 0, since: 1000 },
    { kind: 'subagent', id: 'agent_9', title: 'Look for the tests', since: 1000 }] }), { detached: [{ pid: 777, command: 'setsid sleep 20', startedAt: 1000 }] },
  { signals: true, engine: BACKGROUND_STOPS });
  assert.deepEqual([...m.background, ...m.detached, ...m.subagents].map((e) => [e.key, e.stop]),
    [['command:0:bash_3', 'engine'], ['detached:777:', 'signal'], ['subagent:0:agent_9', 'engine']]);
});

test('an OpenCode conversation that stops one subagent itself has its subagents stopped through it, and its commands by signal', async () => {
  const { ChatPanel } = require('../../src/ui/chat-panel');
  const { createFakeVscode, createFakePanel, Uri } = require('../ui/fake-vscode');
  const path = require('path');
  const open = (stops) => {
    const asked = [];
    const conv = { id: 'ses_parent', engine: 'opencode', on() { return () => {}; }, send() {}, abort() {}, setModel: async () => {}, options: () => [],
      attachments: () => ({ images: true, files: true, selection: true }), dispose() {}, stopsSubagents: () => stops };
    const panel = createFakePanel();
    const chat = new ChatPanel({ vscode: createFakeVscode(), panel, extensionUri: Uri.file(path.join(__dirname, '..', '..')), conversation: conv, listModels: async () => [], respond() {},
      snapshot: () => snap({ background: [{ kind: 'command', id: 'call_1', title: 'sleep 60', pid: 4242, since: T0 }, { kind: 'subagent', id: 'ses_child', title: 'oc sleeper', since: T0 }] }),
      stop: (work) => { asked.push([work.kind, work.id, work.stop]); return { ok: true, said: '' }; }, signals: true });
    return { panel, chat, asked };
  };
  const settle = () => new Promise((r) => setTimeout(r, 30));
  for (const [stops, want] of [[true, [['command:4242:call_1', 'signal'], ['subagent:0:ses_child', 'engine']]], [false, [['command:4242:call_1', 'signal'], ['subagent:0:ses_child', '']]]]) {
    const { panel, chat, asked } = open(stops);
    panel.fromPage({ type: 'ready' });
    await settle();
    const m = panel.posted.filter((x) => x.type === 'agentMap').pop();
    assert.deepEqual([...m.background, ...m.subagents].map((e) => [e.key, e.stop]), want, stops ? 'it stops subagents' : 'it cannot');
    panel.fromPage({ type: 'stopWork', key: 'subagent:0:ses_child' });
    await settle();
    assert.deepEqual(asked, stops ? [['subagent', 'ses_child', 'engine']] : [], 'Stop on the subagent goes to the conversation by its session id');
    chat.dispose();
  }
});

test('find() looks up a codex exec, a wake-up and the goal too', () => {
  const m = mapOf(snap(), { codexExec: [{ pid: 920, command: 'codex exec x', startedAt: T0 }] }, { engine: true, goal: goal(), wakeups: [wakeup()] });
  assert.equal(find(m, 'codexExec:920:').pid, 920);
  assert.equal(find(m, `wakeup:${THREAD}`).everyMinutes, 10);
  assert.equal(find(m, 'goal').status, 'active');
  assert.equal(find(mapOf(snap(), found), 'goal'), null);
});

test('a Claude Code conversation\'s detached commands, workers, claude --bg sessions and scheduled prompts each have a list of their own', () => {
  const m = mapOf(snap({ background: [
    { kind: 'detached', id: 'detached:65166:900', title: 'python3 job.py', pid: 65166, since: T0 + 3, command: 'python3 /tmp/job.py --fast', byWorker: '580756f7-aaaa' },
    { kind: 'worker', id: 'worker:5a0b', title: 'nightly', pid: 92038, since: T0 + 2, command: 'claude -p "go"', sessionId: '5a0b-ses', state: 'busy' },
    { kind: 'session', id: 'c00adc6b', title: 'bg2 sleep 600 test', pid: 0, since: T0 + 4, state: 'blocked', needs: 'approve Write: notes.txt', tokens: 306, task: 'Write notes' },
  ], ended: [
    { kind: 'session', id: 'aa11bb22', title: 'sleep 20 bg-done', pid: 0, since: T0, state: 'done', result: 'BG-DONE', costUsd: 0.0557, endedAt: T0 + 9 },
  ], scheduled: [
    { id: '401c2133', prompt: 'Say DURABLE-PING\nand stop', label: 'Say DURABLE-PING', cron: '42 4 14 12 *', recurring: false, durable: true, until: T0 + 100, firedAt: 0, armed: true },
    { id: 'bad', label: 'no prompt' },
  ] }), { detached: [{ pid: 65166, command: 'python3 /tmp/job.py --fast', startedAt: T0 + 3 }] }, { signals: true, engine: BACKGROUND_STOPS });
  assert.deepEqual(m.detached, [{ key: 'detached:65166:detached:65166:900', kind: 'detached', id: 'detached:65166:900', pid: 65166, command: 'python3 /tmp/job.py --fast',
    title: 'python3 job.py', startMs: T0 + 3, stop: 'engine', byWorker: '580756f7-aaaa' }], 'the engine\'s own report, stopped through it; the same process found by the scan is not listed twice');
  assert.deepEqual(m.workers, [{ key: 'worker:92038:worker:5a0b', kind: 'worker', id: 'worker:5a0b', pid: 92038, command: 'claude -p "go"', title: 'nightly', startMs: T0 + 2,
    stop: 'engine', sessionId: '5a0b-ses', state: 'busy' }]);
  assert.deepEqual(m.sessions.map((x) => [x.id, x.state, x.ended, x.stop, x.costUsd, x.endMs]), [['aa11bb22', 'done', true, '', 0.0557, T0 + 9], ['c00adc6b', 'blocked', false, 'engine', null, 0]],
    'ended and running, oldest first; only a running one can be stopped');
  assert.deepEqual([m.sessions[1].needs, m.sessions[1].tokens, m.sessions[1].task, m.sessions[0].result], ['approve Write: notes.txt', 306, 'Write notes', 'BG-DONE']);
  const waiting = mapOf(snap({ background: [{ kind: 'session', id: 'c00adc6b', title: 'runs', pid: 0, since: T0, state: 'working', costPending: true }],
    ended: [{ kind: 'session', id: 'aa11bb22', title: 'ended', pid: 0, since: T0, state: 'done', costPending: true, endedAt: T0 + 9 },
      { kind: 'session', id: 'aa11bb33', title: 'paid', pid: 0, since: T0, state: 'done', costPending: true, costUsd: 0.5, endedAt: T0 + 8 }] }), {}, { signals: true, engine: BACKGROUND_STOPS });
  assert.deepEqual(waiting.sessions.map((x) => [x.id, x.costPending, x.costUsd]).sort(), [['aa11bb22', true, null], ['aa11bb33', false, 0.5], ['c00adc6b', false, null]],
    'an ended session the engine still waits for the cost of says so; one with its cost, or one that runs, does not');
  assert.deepEqual(m.scheduled, [{ key: 'scheduled:401c2133', kind: 'scheduled', id: '401c2133', prompt: 'Say DURABLE-PING\nand stop', cron: '42 4 14 12 *', recurring: false,
    durable: true, nextMs: T0 + 100, firedMs: 0, armed: true }], 'a scheduled prompt without its prompt is left out');
  assert.deepEqual([m.background, m.subagents, m.runs], [[], [], []]);
  for (const e of [...m.detached, ...m.workers, ...m.sessions, ...m.scheduled]) assert.equal(find(m, e.key), e, `find() looks up ${e.key}`);
});

test('ended claude --bg sessions, a scheduled prompt or a subagent that ended show the map on their own', () => {
  assert.equal(mapOf(snap({ ended: [{ kind: 'session', id: 'aa11bb22', title: 's', state: 'stopped', endedAt: T0 }] })).sessions.length, 1);
  assert.equal(mapOf(snap({ scheduled: [{ id: '401c2133', prompt: 'p' }] })).scheduled.length, 1);
  const sub = mapOf(snap({ ended: [{ kind: 'subagent', id: 'toolu_1', title: 'Look for the bug', since: T0, status: 'done', summary: 'REPORT-OK', endedAt: T0 + 5 }] }), null,
    { engine: BACKGROUND_STOPS });
  assert.deepEqual(sub.subagents, [{ key: 'subagent:0:toolu_1', kind: 'subagent', id: 'toolu_1', pid: 0, command: '', title: 'Look for the bug', startMs: T0, stop: '', ended: true,
    status: 'done', summary: 'REPORT-OK', endMs: T0 + 5 }], 'with its report, and nothing to stop');
  const counted = mapOf(snap({ ended: [{ kind: 'subagent', id: 'toolu_3', title: 'y', since: T0, status: 'done', summary: 'R', endedAt: T0 + 5, tokens: 12100 }] }));
  assert.equal(counted.subagents[0].tokens, 12100, 'its tokens when the engine counted them');
  /* The snapshot keeps one without a report only for a Claude Code conversation (session-manager.js keepsEveryEnd()). */
  const quiet = mapOf(snap({ ended: [{ kind: 'subagent', id: 'toolu_2', title: 'x', since: T0, status: 'done', summary: '', endedAt: T0 + 45000, tokens: 13700 }] }));
  assert.deepEqual(quiet.subagents.map((x) => [x.key, x.ended, x.status, x.summary, x.startMs, x.endMs, x.tokens, x.stop]),
    [['subagent:0:toolu_2', true, 'done', '', T0, T0 + 45000, 13700, '']], 'one the snapshot keeps without a report shows the map on its own, with no report');
  assert.equal(mapOf(snap({ scheduled: [{ id: 'x', label: 'no prompt' }] })), NO_MAP);
});

test('a Codex conversation that lists its subagents shows them all, finished ones too, with their dot and when each was last active', () => {
  const list = [{ id: 'thr_b', title: 'Kepler', dot: 'stopped', lastActiveMs: T0 + 50, createdMs: T0 + 2 }, { id: 'thr_a', title: 'Newton', dot: 'working', lastActiveMs: T0 + 60, createdMs: T0 + 1 },
    { id: 'thr_c', title: 'Odd', dot: 'nonsense', createdMs: T0 + 3 }, { title: 'no id' }];
  const m = mapOf(snap({ activity: 'stopped', background: [{ kind: 'subagent', id: 'thr_a', title: 'Newton', since: T0 }] }), null, { engine: true, subagents: list });
  assert.deepEqual(m.subagents.map((x) => [x.key, x.title, x.dot, x.lastActiveMs, x.startMs, x.stop]),
    [['subagent:0:thr_a', 'Newton', 'working', T0 + 60, T0 + 1, ''], ['subagent:0:thr_b', 'Kepler', 'stopped', T0 + 50, T0 + 2, ''], ['subagent:0:thr_c', 'Odd', 'stopped', 0, T0 + 3, '']],
    'oldest first, in place of the ones the session manager has running');
  assert.equal(mapOf(snap({ activity: 'stopped' }), null, { engine: true, subagents: [list[0]] }).shown, true, 'a finished one alone shows the map');
  assert.equal(mapOf(snap({ activity: 'stopped' }), null, { engine: true, subagents: [] }), NO_MAP, 'none, nothing');
  assert.deepEqual(mapOf(snap({ background: [{ kind: 'subagent', id: 'thr_a', title: 'Newton', since: T0 }] }), null, { engine: true }).subagents.map((x) => x.id), ['thr_a'],
    'an engine that does not list them leaves the session manager\'s');
});

test("a Codex sub-agent says whether it has a reply nobody has read, and is Codex's to open in a tab, as Codex Plus has it", () => {
  const list = [{ id: 'thr_a', title: 'Newton', dot: 'working', createdMs: T0 + 1, unseen: true }, { id: 'thr_b', title: 'Kepler', dot: 'stopped', createdMs: T0 + 2, unseen: 'yes' }];
  const m = mapOf(snap({ activity: 'stopped' }), null, { engine: true, subagents: list });
  assert.deepEqual(m.subagents.map((x) => [x.id, x.unseen, x.source]), [['thr_a', true, 'codex'], ['thr_b', false, 'codex']], 'only true is unseen');
  assert.equal(mapOf(snap({ background: [{ kind: 'subagent', id: 'toolu_1', title: 'x', since: T0 }] })).subagents[0].source, undefined,
    "a subagent of another engine's conversation has no tab of its own to open");
});

test('a Codex conversation\'s claude -p workers and claude --bg sessions go into the map, by their names and jobs', () => {
  const m = mapOf({ title: 'c', activity: 'working', background: [] }, { claudeWorkers: [{ pid: 7, command: 'claude -p hi', startedAt: 5, name: 'Fix tests' }],
    claudeBg: [{ pid: 8, command: 'claude --bg run', startedAt: 6, name: '', job: 'job42' }] }, { engine: true });
  assert.deepEqual(m.claudeWorkers.map((e) => [e.kind, e.pid, e.title, e.command, e.stop]), [['claudeWorker', 7, 'Fix tests', 'claude -p hi', 'engine']]);
  assert.deepEqual(m.claudeBg.map((e) => [e.kind, e.pid, e.job, e.stop]), [['claudeBg', 8, 'job42', 'engine']]);
  /* The page's Stop on their cards sends their keys, and the host stops only what find() gives back. */
  assert.equal(find(m, m.claudeWorkers[0].key), m.claudeWorkers[0], 'find() looks up a claude -p worker');
  assert.equal(find(m, m.claudeBg[0].key), m.claudeBg[0], 'find() looks up a claude --bg session');
  const sub =mapOf({ title: 'c', background: [] }, null, { subagents: [{ id: 's1', title: 'worker', name: 'Look into the parser', dot: 'waiting' }] });
  assert.equal(sub.subagents[0].threadTitle, 'Look into the parser');
});
