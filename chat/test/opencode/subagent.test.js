// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * Subagents on OpenCode 2.4.1, tested against recordings: their sessions kept out of the list, the turn OpenCode starts in the
 * parent when one finishes, a retry, and the mode and effort settings.
 */
const nodeTest = require('node:test');
const test = (name, fn) => nodeTest(name, { timeout: 15000 }, fn);
const assert = require('node:assert/strict');
const fs = require('fs');
const os = require('os');
const path = require('path');
const { createOpenCode } = require('../../src/opencode');
const { fakeStarter } = require('./fake-agent');
const vm = require('../../src/ui/view-model');
const { scanHere } = require('../../../test/lib/scan-here');

/* The list reads /proc for OpenCode's processes elsewhere (src/opencode/elsewhere.js): in this process, not in the child
   of src/proc-scan.js, which a loaded machine can keep past its few seconds, when this file runs on its own as well. */
scanHere();

const V1 = { major: 1, minor: 19, patch: 6, text: '1.19.6' };
const V2 = { major: 2, minor: 4, patch: 1, text: '2.4.1' };
const CWD = '/work/project';
const GROK = 'amazon-bedrock/us.xai.grok-4.7';
const PARENT = 'ses_df3440001ffeFakeSession024';
const CHILD = 'ses_df3440000ffeFakeSession023';

function setup(t, script, version, more = {}) {
  const root = more.root || fs.mkdtempSync(path.join(os.tmpdir(), 'agent-tower-chat-sub-'));
  if (!more.root) t.after(() => fs.rmSync(root, { recursive: true, force: true }));
  const starter = fakeStarter(script, more.extra || []);
  const calls = [];
  /* `opencode debug paths` names OpenCode's database, for when the user last wrote (user-times.js), and `opencode api
     config.get` and `model.list` read where OpenCode compacts (compaction-point.js): not questions about sessions. */
  const notAboutSessions = (args) => (args[0] === 'debug' && args[1] === 'paths') || (args[0] === 'api' && (args[1] === 'config.get' || args[1] === 'model.list'));
  const execFile = more.execFile || ((file, args, opts, cb) => { if (!notAboutSessions(args)) calls.push(args); cb(new Error('not expected')); });
  const oc = createOpenCode({
    root,
    findOpenCode: () => ({ path: '/fake/bin/opencode', version }),
    startAcp: starter.start,
    idleStopMs: 0,
    execFile,
    ownQuietMs: 300,
    ownAfterTextMs: 40,
  });
  t.after(() => oc.dispose());
  return { oc, agents: starter.agents, root, calls };
}

const types = (evs) => evs.map((e) => e.type);
const until = async (fn, ms = 5000) => {
  const end = Date.now() + ms;
  while (!fn()) {
    if (Date.now() > end) throw new Error('timed out waiting');
    await new Promise((r) => setTimeout(r, 5));
  }
};

test('2.x: a subagent\'s session is learned from child_update and kept out of the list', async (t) => {
  const { oc, agents, root, calls } = setup(t, 'v2-subagent.jsonl', V2);
  const s = await oc.createSession(CWD, { model: GROK });
  assert.equal(s.id, PARENT);
  const init = agents[0].received.find((m) => m.method === 'initialize');
  assert.equal(init.params.clientCapabilities._meta['opencode/child-session-updates'], true, 'the capability is declared');
  s.on((ev) => { if (ev.type === 'permission') setImmediate(() => s.respondPermission(ev.requestId, 'allowOnce')); });
  await s.send('Use the subagent tool to start one subagent…');
  await until(() => oc.isChild(CHILD));
  await until(() => s.status === 'idle' && agents[0].playedAfter.length === 22);
  const list = await oc.listSessions();
  assert.deepEqual(list.map((x) => x.id), [PARENT]);
  assert.deepEqual(calls, [], 'both were known without asking OpenCode');
  const saved = JSON.parse(fs.readFileSync(path.join(root, 'opencode-sessions.json'), 'utf8'));
  assert.deepEqual(saved.parents, { [PARENT]: '', [CHILD]: PARENT });
});

test('2.x: when a subagent finishes, the turn OpenCode then starts in the parent is reported, and ends once it goes quiet', async (t) => {
  const { oc } = setup(t, 'v2-subagent.jsonl', V2);
  const s = await oc.createSession(CWD, { model: GROK });
  const events = [];
  const statusAtAsk = [];
  s.on((ev) => {
    events.push(ev);
    if (ev.type === 'permission') {
      statusAtAsk.push(s.status);
      setImmediate(() => s.respondPermission(ev.requestId, 'allowOnce'));
    }
  });
  const first = await s.send('Use the subagent tool to start one subagent…');
  assert.equal(first.reason, 'endTurn');
  const mine = events.splice(0);
  assert.equal(mine.filter((e) => e.type === 'turnStart').length, 1);

  await until(() => events.some((e) => e.type === 'turnEnd'));
  const all = events.splice(0);
  const own = all.slice(all.findIndex((e) => e.type === 'turnStart'));
  assert.ok(all.slice(0, all.indexOf(own[0])).every((e) => e.type === 'title' || e.type === 'subagent'), "only the title of the turn before and the subagent's progress come first");
  const start = own[0];
  assert.equal(start.type, 'turnStart');
  assert.equal(start.unsolicited, true);
  assert.equal(start.modelId, GROK);
  assert.ok(!own.some((e) => e.type === 'userMessage'), 'no user message: nobody wrote one');
  const kinds = types(own);
  for (const k of ['permission', 'permissionSettled', 'reasoning', 'toolCall', 'toolResult', 'text']) assert.ok(kinds.includes(k), k);
  assert.equal(own.filter((e) => e.type === 'permission').length, 2, "the subagent's request and the parent's own");
  assert.deepEqual(statusAtAsk, ['waiting', 'waiting']);
  assert.equal(own.filter((e) => e.type === 'turnStart').length, 1, 'one turn, not one per step');
  /* After the turn, what the conversation still waits for (src/engines/contract.js reportsPending). */
  const endAt = own.map((e) => e.type).lastIndexOf('turnEnd');
  const end = own[endAt];
  assert.deepEqual(own.slice(endAt + 1).map((e) => e.type), ['pending'], 'the turn ends with its pending list after it');
  assert.equal(end.type, 'turnEnd');
  assert.equal(end.reason, 'endTurn');
  assert.equal(end.turnId, start.turnId);
  assert.match(own.filter((e) => e.type === 'text').map((e) => e.delta).join(''), /seed\.txt contains: seed/);
  assert.equal(s.status, 'idle');
  assert.equal(s.lastReplyAt, end.at);
  const results = new Set(own.filter((e) => e.type === 'toolResult').map((e) => e.id));
  for (const call of own.filter((e) => e.type === 'toolCall')) assert.ok(results.has(call.id), `${call.name} ${call.id} ends`);
  assert.ok(own.some((e) => e.type === 'toolCall' && e.id.startsWith(`${CHILD}:`)), "the subagent's asking tool is drawn");

  const view = vm.reduceAll([...mine, ...own], vm.initialState(), 1);
  assert.ok(view.items.some((it) => it.kind === 'notice' && /started this turn on its own/.test(it.text)), 'the page says why a reply came');
  assert.equal(view.status, 'idle');
});

test('2.x: Stop ends such a turn', async (t) => {
  const { oc } = setup(t, 'v2-subagent.jsonl', V2);
  const s = await oc.createSession(CWD, { model: GROK });
  const events = [];
  s.on((ev) => {
    events.push(ev);
    if (ev.type === 'permission') setImmediate(() => s.respondPermission(ev.requestId, 'allowOnce'));
  });
  await s.send('Use the subagent tool to start one subagent…');
  await until(() => events.some((e) => e.type === 'turnStart' && e.unsolicited));
  s.abort();
  const ends = events.filter((e) => e.type === 'turnEnd');
  assert.equal(ends[ends.length - 1].reason, 'aborted', 'Stop ends it');
  assert.equal(s.status, 'idle');
});

test('2.x: sessions nobody here has seen are looked up once with `opencode api --standalone session.list`', async (t) => {
  const A = 'ses_df3c30000ffeFakeSession031';
  const B = 'ses_df3c40000ffeFakeSession032';
  const calls = [];
  const execFile = (file, args, opts, cb) => {
    if (args[0] === 'debug' && args[1] === 'paths') { cb(new Error('not here')); return; }
    calls.push({ file, args, env: opts.env });
    cb(null, JSON.stringify({ data: [{ id: A }, { id: B, parentID: A }], cursor: {} }), '');
  };
  const { oc } = setup(t, 'v2-load.jsonl', V2, { execFile });
  const list = await oc.listSessions();
  assert.equal(list.length, 2);
  assert.ok(!list.some((x) => x.id === B));
  assert.equal(calls.length, 1);
  assert.equal(calls[0].file, '/fake/bin/opencode');
  assert.deepEqual(calls[0].args, ['api', 'session.list', '--param', 'limit=200', '--standalone']);
  assert.equal(calls[0].env.OPENCODE_DISABLE_AUTOUPDATE, '1');
  await oc.listSessions();
  assert.equal(calls.length, 1, 'an id not listed by it counts as a root and is not looked up again');
  assert.equal(oc.isChild(B), true);
});

test('a subagent session another window recorded stays out of the list; 1.x is never looked up; after a failed lookup the rest all show', async (t) => {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'agent-tower-chat-sub-'));
  t.after(() => fs.rmSync(root, { recursive: true, force: true }));
  fs.writeFileSync(path.join(root, 'opencode-sessions.json'), JSON.stringify({ format: 1, parents: { ses_df3c40000ffeFakeSession032: 'ses_df3c30000ffeFakeSession031' } }));
  const v2 = setup(t, 'v2-load.jsonl', V2, { root, execFile: (f, a, o, cb) => { if (!(a[0] === 'debug' && a[1] === 'paths')) v2calls.push(a); cb(new Error('boom')); } });
  const v2calls = [];
  const list = await v2.oc.listSessions();
  assert.equal(list.length, 2, 'the child another window recorded is hidden; the failed lookup leaves the rest');
  assert.equal(v2calls.length, 1);
  assert.equal((await v2.oc.listSessions()).length, 2);
  assert.equal(v2calls.length, 1);

  const v1 = setup(t, 'v1-load.jsonl', V1);
  await v1.oc.listSessions();
  assert.deepEqual(v1.calls, []);
});

test('the list of subagent sessions is read again only after another window has written it', async (t) => {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'agent-tower-chat-sub-'));
  t.after(() => fs.rmSync(root, { recursive: true, force: true }));
  const file = path.join(root, 'opencode-sessions.json');
  fs.writeFileSync(file, JSON.stringify({ format: 1, parents: {} }));
  const { oc } = setup(t, 'v2-load.jsonl', V2, { root, execFile: (f, a, o, cb) => cb(null, JSON.stringify({ data: [], cursor: {} }), '') });
  const reads = t.mock.method(fs, 'readFileSync');
  const kindsReads = () => reads.mock.calls.filter((c) => c.arguments[0] === file).length;
  const first = await oc.listSessions();
  assert.ok(first.length >= 1);
  const n = kindsReads();
  await oc.listSessions();
  await oc.listSessions();
  assert.equal(kindsReads(), n, 'unchanged since this window wrote it: not read again');
  const child = first[0].id;
  fs.writeFileSync(file, JSON.stringify({ format: 1, parents: { [child]: 'ses_df3c30000ffeFakeSession031' } }));
  const later = new Date(Date.now() + 60000);
  fs.utimesSync(file, later, later);
  const after = await oc.listSessions();
  assert.equal(kindsReads(), n + 1);
  assert.ok(!after.some((x) => x.id === child), 'a subagent another window recorded is left out');
});

test('2.x: a retry OpenCode schedules becomes a retry event, cleared when the next try starts', async (t) => {
  const { oc } = setup(t, 'v2-retry.jsonl', V2);
  const s = await oc.createSession(CWD, { model: 'fakeup/m1' });
  const events = [];
  s.on((ev) => events.push(ev));
  const end = await s.send('Say hello.');
  assert.equal(end.reason, 'endTurn');
  const retries = events.filter((e) => e.type === 'retry');
  assert.equal(retries.length, 2);
  assert.equal(retries[0].attempt, 2);
  assert.equal(retries[0].error.kind, 'unavailable');
  assert.match(retries[0].error.message, /overloaded/);
  assert.equal(retries[0].reason, 'serverError', 'its status of 503 is a server\'s failure, as the Claude Code panel names it');
  assert.equal('cause' in retries[0], false);
  assert.ok(retries[0].waitMs >= 0);
  assert.equal(retries[1].attempt, 0);
  const at = (i) => types(events).indexOf(i);
  assert.ok(events.indexOf(retries[1]) < events.findIndex((e) => e.type === 'text'));
  assert.ok(at('retry') > at('turnStart'));
  let st = vm.initialState();
  for (const ev of events.slice(0, events.indexOf(retries[0]) + 1)) st = vm.reduce(st, ev, 10);
  assert.equal(st.retry.attempt, 2);
  assert.match(st.retry.error, /Model unavailable: The fake upstream is overloaded/);
  assert.equal(st.retry.reason, 'serverError');
  st = vm.reduce(st, retries[1], 11);
  assert.equal(st.retry, null);
});

test('2.x: mode and effort come from configOptions; setting one keeps the value asked for over a stale answer', async (t) => {
  const { oc, agents } = setup(t, 'v2-options.jsonl', V2);
  const s = await oc.createSession(CWD, { model: GROK });
  const byId = () => Object.fromEntries(s.options().map((o) => [o.id, o.value]));
  assert.deepEqual(s.options().map((o) => o.id), ['mode', 'effort']);
  assert.deepEqual(byId(), { mode: 'build', effort: 'default' });
  assert.deepEqual(s.options().find((o) => o.id === 'effort').values.map((v) => v.value), ['low', 'medium', 'high', 'xhigh', 'default'], 'the effort values of the model now chosen');
  const seen = [];
  s.on((ev) => { if (ev.type === 'options') seen.push(Object.fromEntries(ev.options.map((o) => [o.id, o.value]))); });
  await s.setOption('effort', 'low');
  assert.deepEqual(byId(), { mode: 'build', effort: 'low' });
  await s.setOption('mode', 'plan');
  assert.deepEqual(byId(), { mode: 'plan', effort: 'low' });
  await s.setOption('mode', 'build');
  assert.equal(byId().mode, 'build', 'OpenCode answered with the old mode; the one asked for stays');
  assert.deepEqual(seen, [{ mode: 'build', effort: 'low' }, { mode: 'plan', effort: 'low' }, { mode: 'build', effort: 'low' }],
    'an update of the earlier change, sent while the request ran, did not show plan again');
  const sets = agents[0].received.filter((m) => m.method === 'session/set_config_option').map((m) => [m.params.configId, m.params.value]);
  assert.deepEqual(sets, [['model', GROK], ['effort', 'low'], ['mode', 'plan'], ['mode', 'build']]);
  await assert.rejects(s.setOption('effort', 'turbo'), /not one of the effort values/);
  await assert.rejects(s.setOption('speed', 'fast'), /no speed setting/);

  const events = [];
  s.on((ev) => { events.push(ev); if (ev.type === 'permission') setImmediate(() => s.respondPermission(ev.requestId, 'allowOnce')); });
  await s.send('Use the subagent tool…');
  assert.equal(byId().mode, 'build', "OpenCode's own update during the turn says build too");
  const start = events.find((e) => e.type === 'turnStart');
  assert.equal(start.effort, 'low', 'the turn says which effort it ran with');
  const view = vm.reduceAll(events, vm.initialState(), 1);
  const figures = view.items.find((it) => it.kind === 'figures');
  assert.match(figures.text, /· grok-4\.7 low$/);
});

test('2.x: a setting changed while a turn runs is sent before the next message', async (t) => {
  const { oc, agents } = setup(t, 'v2-options.jsonl', V2);
  const s = await oc.createSession(CWD, { model: GROK });
  let changed = null;
  s.on((ev) => {
    if (ev.type === 'permission') setImmediate(() => s.respondPermission(ev.requestId, 'allowOnce'));
    if (ev.type === 'text' && !changed) changed = s.setOption('effort', 'low');
  });
  await s.send('first');
  await changed;
  const before = agents[0].received.filter((m) => m.method === 'session/set_config_option').length;
  assert.equal(before, 1, 'not sent while the turn ran');
  assert.equal(s.options().find((o) => o.id === 'effort').value, 'low', 'shown as chosen meanwhile');
  await s.send('second');
  const methods = agents[0].methods();
  const i = methods.lastIndexOf('session/prompt');
  assert.equal(methods[i - 1], 'session/set_config_option');
});

test('2.x: an effort picked just before a message applies to that turn, though OpenCode has not confirmed it yet', async (t) => {
  const { oc, agents } = setup(t, 'v2-options.jsonl', V2);
  const s = await oc.createSession(CWD, { model: GROK });
  const events = [];
  s.on((ev) => { events.push(ev); if (ev.type === 'permission') setImmediate(() => s.respondPermission(ev.requestId, 'allowOnce')); });
  const picked = s.setOption('effort', 'low');
  assert.equal(s.options().find((o) => o.id === 'effort').value, 'low', 'shown as picked at once');
  const done = s.send('Use the subagent tool…');
  const start = events.find((e) => e.type === 'turnStart');
  assert.equal(start.effort, 'low', 'the turn began before OpenCode answered, and still names the effort');
  await picked;
  await done;
  const methods = agents[0].methods();
  const sets = agents[0].received.filter((m) => m.method === 'session/set_config_option').map((m) => [m.params.configId, m.params.value]);
  assert.deepEqual(sets, [['model', GROK], ['effort', 'low']], 'sent once');
  assert.ok(methods.lastIndexOf('session/set_config_option') < methods.indexOf('session/prompt'), 'set before the message went');
  const figures = vm.reduceAll(events, vm.initialState(), 1).items.find((it) => it.kind === 'figures');
  assert.match(figures.text, /· grok-4\.7 low$/);
});

test('2.x: two settings picked at once are each sent once, in the order picked', async (t) => {
  const { oc, agents } = setup(t, 'v2-options.jsonl', V2);
  const s = await oc.createSession(CWD, { model: GROK });
  const a = s.setOption('effort', 'low');
  const b = s.setOption('mode', 'plan');
  await Promise.all([a, b]);
  const sets = agents[0].received.filter((m) => m.method === 'session/set_config_option').map((m) => [m.params.configId, m.params.value]);
  assert.deepEqual(sets, [['model', GROK], ['effort', 'low'], ['mode', 'plan']]);
  assert.deepEqual(s.options().map((o) => [o.id, o.value]), [['mode', 'plan'], ['effort', 'low']]);
});

test('1.x lists mode too: settings follow what OpenCode offers, not its version', async (t) => {
  const { oc } = setup(t, 'v1-run.jsonl', V1);
  const s = await oc.createSession(CWD);
  assert.deepEqual(s.options().map((o) => o.id), ['mode']);
  await s.setModel(GROK);
  assert.deepEqual(s.options().map((o) => o.id), ['mode', 'effort'], 'the model chosen offers effort levels');
});

test('2.x: a second window loading a parent replays the turn OpenCode started as part of the one before', async (t) => {
  const { oc } = setup(t, 'v2-subagent-load.jsonl', V2);
  const s = await oc.openSession(PARENT, { cwd: CWD });
  const h = await s.history();
  assert.equal(h.filter((e) => e.type === 'userMessage').length, 1, 'no user bubble for the wake-up');
  assert.match(h.filter((e) => e.type === 'text').map((e) => e.delta).join(''), /seed\.txt contains: seed/);
  assert.deepEqual(s.options().map((o) => [o.id, o.value]), [['mode', 'build'], ['effort', 'default']]);
});

/* A script on the recorded start of v2-subagent.jsonl: the prompt starts a subagent, and session/close on the
   subagent's session interrupts it, as 2.4.1 answers it. `caps` replaces the session capabilities initialize gives. */
function stopScript(caps) {
  const [init, created, set] = require('./fake-agent').loadScript('v2-subagent.jsonl');
  const status = (s) => ({ notify: 'opencode/session/child_update', params: { rootSessionId: PARENT, childSessionId: CHILD, parentSessionId: PARENT, depth: 1, title: 'oc sleeper', type: 'status', status: s } });
  const initialize = caps ? { ...init, reply: { ...init.reply, agentCapabilities: { ...init.reply.agentCapabilities, sessionCapabilities: caps } } } : init;
  return [initialize, created, set,
    { on: 'session/prompt', send: [status('created'), status('running')], reply: { stopReason: 'end_turn' } },
    { on: 'session/close', send: [status('interrupted')], reply: {} }];
}

test('2.x: one subagent is stopped on its own with session/close on its session, as OpenCode stops it', async (t) => {
  const { oc, agents } = setup(t, stopScript(null), V2);
  const s = await oc.createSession(CWD, { model: GROK });
  const subs = [];
  s.on((ev) => { if (ev.type === 'subagent' && !ev.event) subs.push(ev.status); });
  await s.send('Start one subagent');
  await until(() => subs.includes('running'));
  assert.deepEqual([s.stopsSubagents(), s.remoteCalls.includes('stopSubagent'), s.remoteFields.includes('stopsSubagents')], [true, true, true],
    'OpenCode offers session/close, and a window reaches both through the conversation host');
  const r = await s.stopSubagent(CHILD);
  assert.deepEqual(r, { ok: true, said: '' });
  assert.deepEqual(agents[0].received.filter((m) => m.method === 'session/close').map((m) => m.params), [{ sessionId: CHILD }]);
  assert.equal(subs[subs.length - 1], 'stopped', 'it counts as stopped once OpenCode says it was interrupted');
  assert.deepEqual(await s.stopSubagent(CHILD), { ok: false, said: 'It has already ended.' });
  assert.deepEqual(agents[0].received.filter((m) => m.method === 'session/cancel'), [], 'the turn is not stopped for it');
});

test('2.x: without session/close OpenCode cannot stop one subagent, and none is asked to', async (t) => {
  const { oc, agents } = setup(t, stopScript({ list: {}, fork: {} }), V2);
  const s = await oc.createSession(CWD, { model: GROK });
  const subs = [];
  s.on((ev) => { if (ev.type === 'subagent' && !ev.event) subs.push(ev.status); });
  await s.send('Start one subagent');
  await until(() => subs.includes('running'));
  assert.equal(s.stopsSubagents(), false);
  assert.deepEqual(await s.stopSubagent(CHILD), { ok: false, said: 'This OpenCode cannot stop one subagent on its own.' });
  assert.deepEqual(agents[0].received.filter((m) => m.method === 'session/close'), []);
});

/* A subagent that, once the parent's turn is over, asks to run a command and then waits on the answer: as OpenCode
   2.4.1 does on session/close, it is interrupted, but it stops only once its request is answered, after which it says
   so in a child_update (`stopped`, the status it then sends). `ask` is the request it sends: a permission request or a
   question form, each naming the subagent in its tool call id. */
function askingScript(ask, stopped = 'interrupted') {
  const [init, created, set] = require('./fake-agent').loadScript('v2-subagent.jsonl');
  const status = (s) => ({ notify: 'opencode/session/child_update', params: { rootSessionId: PARENT, childSessionId: CHILD, parentSessionId: PARENT, depth: 1, title: 'oc sleeper', type: 'status', status: s } });
  return [init, created, set,
    { on: 'session/prompt', send: [status('created'), status('running')], reply: { stopReason: 'end_turn' }, after: [ask, status(stopped)] },
    { on: 'session/close', reply: {} }];
}
const CHILD_ASK = {
  request: 'session/request_permission',
  params: {
    sessionId: PARENT,
    toolCall: {
      toolCallId: `${CHILD}:call_sleep90`, name: 'shell', title: 'sleep 90', kind: 'execute', status: 'pending', locations: [{ path: CWD }],
      rawInput: { command: 'sleep 90', cwd: CWD }, _meta: { 'opencode/child-session': { id: CHILD, parentID: PARENT, depth: 1, title: 'oc sleeper' } },
    },
    options: [{ optionId: 'once', kind: 'allow_once', name: 'Allow once' }, { optionId: 'always', kind: 'allow_always', name: 'Always allow' }, { optionId: 'reject', kind: 'reject_once', name: 'Reject' }],
  },
};
const CHILD_QUESTION = {
  request: 'elicitation/create',
  params: {
    mode: 'form', sessionId: PARENT, toolCallId: `${CHILD}:call_ask`, message: 'Questions',
    requestedSchema: { type: 'object', properties: { q0: { type: 'string', title: 'Color', oneOf: [{ const: 'Red', title: 'Red' }, { const: 'Blue', title: 'Blue' }] } }, required: [] },
  },
};

test('2.x: a subagent stopped while its permission request waits has the request answered as cancelled after session/close, and its card settled', async (t) => {
  const { oc, agents } = setup(t, askingScript(CHILD_ASK), V2);
  const s = await oc.createSession(CWD, { model: GROK });
  const events = [];
  s.on((ev) => events.push(ev));
  await s.send('Start one subagent');
  await until(() => events.some((e) => e.type === 'permission'));
  assert.equal(s.status, 'waiting');
  const requestId = events.find((e) => e.type === 'permission').requestId;
  const r = await s.stopSubagent(CHILD);
  assert.deepEqual(r, { ok: true, said: '' }, 'it stops: OpenCode ends it once its request is answered');
  const got = agents[0].received;
  const close = got.findIndex((m) => m.method === 'session/close');
  const answer = got.findIndex((m) => !m.method && m.result && m.result.outcome);
  assert.ok(close >= 0 && answer > close, 'the request is answered once session/close has interrupted the subagent');
  assert.deepEqual(got[answer].result, { outcome: { outcome: 'cancelled' } }, 'answered as a client answers the requests of a turn it cancels');
  assert.ok(events.some((e) => e.type === 'permissionSettled' && e.requestId === requestId && e.decision === 'cancelled'), 'its card is settled');
  assert.equal(s.respondPermission(requestId, 'allowOnce'), false, 'nothing is left to answer');
  assert.deepEqual(got.filter((m) => m.method === 'session/cancel'), [], 'the turn is not stopped for it');
  await until(() => s.status === 'idle');
  const view = vm.reduceAll(events, vm.initialState(), 1);
  const card = view.items.find((it) => it.kind === 'permission' && it.requestId === requestId);
  assert.equal(card.decision, 'cancelled', 'the card says it ended before an answer');
  assert.deepEqual(view.pending, {}, 'nothing waits on the user');
  assert.equal(view.status, 'idle');
});

test('2.x: a subagent stopped while its question waits has the form answered as cancelled after session/close', async (t) => {
  const { oc, agents } = setup(t, askingScript(CHILD_QUESTION), V2);
  const s = await oc.createSession(CWD, { model: GROK });
  const events = [];
  s.on((ev) => events.push(ev));
  await s.send('Start one subagent');
  await until(() => events.some((e) => e.type === 'question'));
  const requestId = events.find((e) => e.type === 'question').requestId;
  assert.deepEqual(await s.stopSubagent(CHILD), { ok: true, said: '' });
  const got = agents[0].received;
  const close = got.findIndex((m) => m.method === 'session/close');
  const answer = got.findIndex((m) => !m.method && m.result && m.result.action);
  assert.ok(close >= 0 && answer > close);
  assert.deepEqual(got[answer].result, { action: 'cancel' });
  assert.ok(events.some((e) => e.type === 'questionSettled' && e.requestId === requestId && e.action === 'cancel'), 'its form is settled');
  assert.equal(s.respondQuestion(requestId, { action: 'accept', content: {} }), false);
  await until(() => s.status === 'idle');
});

test("2.x: stopping one subagent leaves the parent's own request open", async (t) => {
  const other = JSON.parse(JSON.stringify(CHILD_ASK));
  other.params.toolCall.toolCallId = 'call_parent_own';
  delete other.params.toolCall._meta;
  const script = askingScript(CHILD_ASK);
  script[3].after = [other];
  script[4] = { on: 'session/close', send: [{ notify: 'opencode/session/child_update', params: { rootSessionId: PARENT, childSessionId: CHILD, parentSessionId: PARENT, depth: 1, title: 'oc sleeper', type: 'status', status: 'interrupted' } }], reply: {} };
  const { oc, agents } = setup(t, script, V2);
  const s = await oc.createSession(CWD, { model: GROK });
  const events = [];
  s.on((ev) => events.push(ev));
  await s.send('Start one subagent');
  await until(() => events.some((e) => e.type === 'permission'));
  const own = events.find((e) => e.type === 'permission').requestId;
  assert.deepEqual(await s.stopSubagent(CHILD), { ok: true, said: '' });
  assert.ok(!events.some((e) => e.type === 'permissionSettled'), "the parent's request is not the subagent's");
  assert.equal(agents[0].received.filter((m) => !m.method && m.result && m.result.outcome).length, 0);
  assert.equal(s.status, 'waiting');
  assert.equal(s.respondPermission(own, 'allowOnce'), true);
});
