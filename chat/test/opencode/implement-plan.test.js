// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * Implement this plan? on an OpenCode conversation (src/opencode/index.js implementPlan, mapper.js, times.js,
 * src/ui/view-model.js): each turn names the mode it runs in, live and replayed, and its figures record that mode;
 * implementPlan() switches to build and, after OpenCode has answered, sends the message that asks for the plan to be
 * carried out: one message however often it is asked in the meantime, and none while a turn runs. Against the 2.4.1
 * recording fixtures/v2-options.jsonl replayed by fake-agent.js.
 */
const nodeTest = require('node:test');
const test = (name, fn) => nodeTest(name, { timeout: 15000 }, fn);
const assert = require('node:assert/strict');
const fs = require('fs');
const os = require('os');
const path = require('path');
const { createOpenCode } = require('../../src/opencode');
const { createMapper } = require('../../src/opencode/mapper');
const times = require('../../src/opencode/times');
const { fakeStarter, loadScript } = require('./fake-agent');
const vm = require('../../src/ui/view-model');

const V1 = { major: 1, minor: 19, patch: 6, text: '1.19.6' };
const V2 = { major: 2, minor: 4, patch: 1, text: '2.4.1' };
const CWD = '/work/project';
const GROK = 'amazon-bedrock/us.xai.grok-4.7';
const fixture = (name) => fs.readFileSync(path.join(__dirname, 'fixtures', name), 'utf8');

function setup(t, script, version, more = {}) {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'agent-tower-chat-implement-'));
  t.after(() => fs.rmSync(root, { recursive: true, force: true }));
  const starter = fakeStarter(script, more.extra || []);
  const oc = createOpenCode({
    root,
    findOpenCode: () => ({ path: '/fake/bin/opencode', version }),
    startAcp: starter.start,
    idleStopMs: 0,
    execFile: (file, args, opts, cb) => cb(new Error('not expected')),
    ownQuietMs: 300,
    ownAfterTextMs: 40,
  });
  t.after(() => oc.dispose());
  return { oc, agents: starter.agents };
}
/* The recording with its turns reporting plan as their mode, as turns run in plan mode do: it was recorded with the
   session on build, and implementPlan() needs a plan mode to switch from. */
function inPlan() {
  return loadScript('v2-options.jsonl').map((line) => (line.on !== 'session/prompt' ? line : { ...line, send: (line.send || []).map((x) => {
    const u = x && x.params && x.params.update;
    if (!u || u.sessionUpdate !== 'config_option_update') return x;
    return { ...x, params: { ...x.params, update: { ...u, configOptions: u.configOptions.map((o) => (o.id === 'mode' ? { ...o, currentValue: 'plan' } : o)) } } };
  }) }));
}
const allowing = (s, events) => s.on((ev) => { events.push(ev); if (ev.type === 'permission') setImmediate(() => s.respondPermission(ev.requestId, 'allowOnce')); });
const prompts = (a) => a.received.filter((m) => m.method === 'session/prompt').map((m) => m.params.prompt.map((b) => b.text || '').join(''));
const sets = (a) => a.received.filter((m) => m.method === 'session/set_config_option').map((m) => `${m.params.configId}=${m.params.value}`);

test('2.x: a turn names the mode it runs in, and its figures record that mode', async (t) => {
  const { oc } = setup(t, 'v2-options.jsonl', V2);
  const s = await oc.createSession(CWD, { model: GROK });
  const events = [];
  allowing(s, events);
  await s.setOption('mode', 'plan');
  await s.send('Plan it.');
  const start = events.find((e) => e.type === 'turnStart');
  assert.equal(start.mode, 'plan');
  const figures = vm.reduceAll(events, vm.initialState(), 1).items.find((it) => it.kind === 'figures');
  assert.deepEqual([figures.mode, figures.reason], ['plan', 'endTurn']);
});

test('2.x: implementPlan() switches to build and, after OpenCode has answered, asks once for the plan to be carried out', async (t) => {
  const { oc, agents } = setup(t, inPlan(), V2);
  const s = await oc.createSession(CWD, { model: GROK });
  const events = [];
  allowing(s, events);
  await s.setOption('mode', 'plan');
  await s.send('Plan it.');
  assert.equal(s.options().find((o) => o.id === 'mode').value, 'plan', 'OpenCode says plan after the turn');
  assert.equal(typeof s.implementPlan, 'function');
  assert.ok(s.remoteCalls.includes('implementPlan'), 'a window reaches it in the conversation host too');
  const first = s.implementPlan();
  const again = s.implementPlan();
  assert.equal(again, first, 'asked again meanwhile, the same promise');
  await first;
  const a = agents[0];
  assert.deepEqual(sets(a), [`model=${GROK}`, 'mode=plan', 'mode=build']);
  assert.deepEqual(prompts(a), ['Plan it.', 'Please implement the plan.'], 'sent once');
  const methods = a.methods();
  assert.ok(methods.lastIndexOf('session/set_config_option') < methods.lastIndexOf('session/prompt'), 'the mode was set before the message went');
  assert.equal(s.options().find((o) => o.id === 'mode').value, 'build');
  const starts = events.filter((e) => e.type === 'turnStart').map((e) => e.mode);
  assert.deepEqual(starts, ['plan', 'build'], 'the turn that carries the plan out runs in build');
  const users = events.filter((e) => e.type === 'userMessage').map((e) => e.text);
  assert.deepEqual(users, ['Plan it.', 'Please implement the plan.']);
});

test('2.x: implementPlan() is refused while a turn runs, and where OpenCode offers no mode', async (t) => {
  const { oc } = setup(t, 'v2-options.jsonl', V2);
  const s = await oc.createSession(CWD, { model: GROK });
  const events = [];
  let refused = null;
  s.on((ev) => {
    events.push(ev);
    if (ev.type === 'permission') setImmediate(() => s.respondPermission(ev.requestId, 'allowOnce'));
    if (ev.type === 'turnStart' && !refused) refused = s.implementPlan().then(() => 'sent', (e) => e.message);
  });
  await s.send('Plan it.');
  assert.match(await refused, /Wait for the turn to end/);
  assert.equal(events.filter((e) => e.type === 'userMessage').length, 1, 'nothing more was sent');

  /* The 1.19.6 recording with no mode among the options OpenCode gives. */
  const noMode = loadScript('v1-run.jsonl').map((line) => (line.reply && Array.isArray(line.reply.configOptions)
    ? { ...line, reply: { ...line.reply, configOptions: line.reply.configOptions.filter((o) => o.id !== 'mode') } } : line));
  const v1 = setup(t, noMode, V1);
  const none = await v1.oc.createSession(CWD, {});
  assert.equal(none.options().some((o) => o.id === 'mode'), false);
  await assert.rejects(none.implementPlan(), /no mode to carry out a plan in/);
  assert.equal(v1.agents[0].received.filter((m) => m.method === 'session/prompt').length, 0, 'nothing sent');
});

test('the mapper names the mode on a turnStart, live and for a turn OpenCode began on its own', () => {
  const m = createMapper();
  const [start] = m.begin('t1', 'Plan it.', 5, 'p/m', 'low', [], 'plan');
  assert.deepEqual(start, { type: 'turnStart', turnId: 't1', at: 5, modelId: 'p/m', effort: 'low', mode: 'plan' });
  assert.equal(m.beginOwn('t2', 6, 'p/m', '', 'build')[0].mode, 'build');
  assert.equal('mode' in m.begin('t3', 'x', 7, 'p/m', '', [])[0], false, 'none where none is known');
});

test('a replayed turn names the mode its reply ran in: 2.x and 1.x agent, and mode before that', () => {
  const v1 = JSON.parse(fixture('v1-export.json'));
  const look = times.lookupOf(v1);
  const user = look.users[0].id;
  const turn = [
    { type: 'turnStart', turnId: 'replay-1', at: 1 },
    { type: 'userMessage', text: look.users[0].text, messageId: user, at: 1 },
    { type: 'turnEnd', turnId: 'replay-1', reason: 'endTurn', at: 2 },
  ];
  assert.equal(times.fillTurns(turn, [{}, { mid: user }, {}], look)[0].mode, 'build', "1.x's agent");
  const planned = JSON.parse(JSON.stringify(v1));
  const reply = planned.messages.find((m) => m.info.role === 'assistant').info;
  reply.agent = 'plan';
  assert.equal(times.fillTurns(turn, [{}, { mid: user }, {}], times.lookupOf(planned))[0].mode, 'plan');
  delete reply.agent;
  reply.mode = 'plan';
  assert.equal(times.fillTurns(turn, [{}, { mid: user }, {}], times.lookupOf(planned))[0].mode, 'plan', 'mode, as OpenCode named it before');
  delete reply.mode;
  assert.equal('mode' in times.fillTurns(turn, [{}, { mid: user }, {}], times.lookupOf(planned))[0], false);
  const v2 = JSON.parse(fixture('v2-effort-export.json'));
  const look2 = times.lookupOf(v2);
  assert.ok([...look2.assistants.values()].every((a) => a.mode === 'build'), "2.x's agent");
});
