// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * Where OpenCode compacts a conversation on its own (src/opencode/compaction-point.js), as OpenCode 2.4.1 reckons it,
 * and the conversation's `context` event that gives the page that point (src/opencode/index.js), so that the box over
 * the context ring says how much is left until OpenCode compacts, as the Claude Code panel's does: none with
 * compaction.auto off, and none for an OpenCode other than 2.4.1, whose reckoning may differ.
 */
const nodeTest = require('node:test');
const test = (name, fn) => nodeTest(name, { timeout: 15000 }, fn);
const assert = require('node:assert/strict');
const fs = require('fs');
const os = require('os');
const path = require('path');
const CP = require('../../src/opencode/compaction-point');
const { createOpenCode } = require('../../src/opencode');
const { fakeStarter } = require('./fake-agent');
const vm = require('../../src/ui/view-model');
const U = require('../../media/context-usage.js');

const V2 = { major: 2, minor: 4, patch: 1, text: '2.4.1' };
const CWD = '/work/project';
const GROK = 'amazon-bedrock/us.xai.grok-4.7';
const doc = (compaction, where = '/work/project/opencode.json') => ({ type: 'document', path: where, info: compaction === undefined ? {} : { compaction } });

test('with no buffer set, OpenCode compacts 15% under the window, at least 16,000 under it from 32,000 up', () => {
  assert.equal(CP.ceiling({ context: 200000 }), 170000);
  assert.equal(CP.ceiling({ context: 1000000 }), 850000);
  assert.equal(CP.ceiling({ context: 64000 }), 48000, '16,000 is more than 15% of it');
  assert.equal(CP.ceiling({ context: 20000 }), 17000, 'under 32,000, 15% alone');
  assert.equal(CP.ceiling({ context: 400000, input: 272000 }), 231200, 'of the input where it is less than the window');
  assert.equal(CP.ceiling({ context: 0 }), 0, 'no window, no point');
  assert.equal(CP.pointOf({ version: V2, entries: [doc(undefined)], models: [], model: GROK, window: 200000 }), 170000);
  assert.equal(CP.pointOf({ version: V2, entries: [], models: [], model: GROK, window: 1000000 }), 850000);
});

test('a buffer set as a share of the window, or as tokens, is what is left under it', () => {
  assert.equal(CP.ceiling({ context: 200000 }, '20%'), 160000);
  assert.equal(CP.ceiling({ context: 200000 }, '2.5%'), 195000);
  assert.equal(CP.ceiling({ context: 200000 }, 25000), 175000);
  assert.equal(CP.ceiling({ context: 200000 }, 250000), 170000, 'a buffer that leaves nothing is passed over');
  const entries = [doc({ buffer: 30000, auto: false }, '/home/u/.config/opencode/opencode.json'), { type: 'directory', path: '/home/u/.config/opencode' },
    doc({ buffer: '10%' }), { type: 'document', info: { compaction: { auto: true } } }];
  assert.deepEqual(CP.settingsOf(entries), { auto: true, buffer: '10%' }, 'each document over the ones before it');
  assert.equal(CP.pointOf({ version: V2, entries, models: [], model: GROK, window: 200000 }), 180000);
});

test('the model\'s input limit, where OpenCode lists one, bounds what a request may hold', () => {
  const models = [{ id: 'gpt-5', modelID: 'gpt-5', providerID: 'openai', limit: { context: 400000, input: 272000, output: 128000 } },
    { id: 'us.xai.grok-4.7', modelID: 'us.xai.grok-4.7', providerID: 'amazon-bedrock', limit: { context: 500000, output: 64000 } }];
  assert.deepEqual(CP.limitOf(models, 'openai/gpt-5', 400000), { context: 400000, input: 272000 });
  assert.deepEqual(CP.limitOf(models, GROK, 500000), { context: 500000, input: 0 });
  assert.deepEqual(CP.limitOf(models, 'anthropic/claude-x', 200000), { context: 200000, input: 0 }, 'not listed: the window the conversation reports');
  assert.equal(CP.pointOf({ version: V2, entries: [], models, model: 'openai/gpt-5', window: 400000 }), 231200);
});

test('no point with compaction.auto off, or for an OpenCode other than 2.4.1', () => {
  assert.equal(CP.pointOf({ version: V2, entries: [doc({ auto: false })], models: [], model: GROK, window: 200000 }), 0);
  for (const v of [{ major: 2, minor: 4, patch: 2, text: '2.4.2' }, { major: 2, minor: 5, patch: 0, text: '2.5.0' }, { major: 1, minor: 19, patch: 6, text: '1.19.6' }, null]) {
    assert.equal(CP.knows(v), false, JSON.stringify(v));
    assert.equal(CP.pointOf({ version: v, entries: [], models: [], model: GROK, window: 200000 }), 0);
  }
  assert.equal(CP.knows(V2), true);
  assert.equal(CP.pointOf({ version: V2, entries: null, models: [], model: GROK, window: 200000 }), 0, 'no settings read, no point');
});

/* An engine on the recording of a 2.4.1 turn on GROK (a 500,000-token window), its `opencode api` answered by `api`. */
function setup(t, api, version = V2) {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'agent-tower-chat-oc-'));
  t.after(() => fs.rmSync(root, { recursive: true, force: true }));
  const calls = [];
  const execFile = (file, args, o, cb) => {
    calls.push(args);
    const op = args[0] === 'api' ? args[1] : '';
    const answer = api[op];
    setImmediate(() => (answer === undefined ? cb(new Error(`not answered here: ${args.join(' ')}`), '', '') : cb(null, JSON.stringify(answer), '')));
    return { kill() {} };
  };
  const starter = fakeStarter('v2-run.jsonl', [{ on: 'session/delete', reply: {} }]);
  const oc = createOpenCode({ root, findOpenCode: () => ({ path: '/fake/bin/opencode', version }), startAcp: starter.start, idleStopMs: 0, execFile });
  t.after(() => oc.dispose());
  return { oc, calls };
}

async function oneTurn(oc) {
  const s = await oc.createSession(CWD, { model: GROK });
  const events = [];
  s.on((ev) => {
    events.push(ev);
    if (ev.type === 'permission') setImmediate(() => s.respondPermission(ev.requestId, 'allowOnce'));
  });
  await s.send('Run the shell command `ls -la` in the working directory and tell me how many entries it printed.');
  return { s, events };
}
const until = async (fn, ms = 5000) => {
  const end = Date.now() + ms;
  for (;;) { const v = fn(); if (v || Date.now() > end) return v; await new Promise((r) => setTimeout(r, 20)); }
};

test('a 2.4.1 conversation gives the page where OpenCode compacts it, and the box says how much is left until then', async (t) => {
  const { oc, calls } = setup(t, { 'config.get': [doc({ keep: { tokens: 12000 } })], 'model.list': { location: { directory: CWD }, data: [] } });
  const { events } = await oneTurn(oc);
  const ctx = await until(() => events.find((e) => e.type === 'context'));
  assert.deepEqual(ctx, { type: 'context', window: 500000, autoCompactAt: 425000, modelId: GROK });
  const asked = calls.filter((a) => a[0] === 'api').map((a) => [a[1], a.slice(2).join(' ')]);
  assert.deepEqual(asked, [['config.get', `--param location[directory]=${CWD} --standalone`], ['model.list', `--param location[directory]=${CWD} --standalone`]],
    'the settings and the models of the conversation\'s folder, from a private server');
  let st = vm.reduce(vm.initialState(), { type: 'ui.agent', engine: 'opencode' });
  st = vm.reduceAll([{ type: 'ui.model', model: { id: GROK, name: 'Grok 4.7' } }, ...events], st, Date.now());
  const head = vm.toView(st).head;
  const left = Math.round(100 - (100 * head.contextUsed) / 425000);
  assert.equal(U.remainingLine(head), `${left}% of context remaining until auto-compact.`);
});

test('with compaction.auto off the conversation gives no point and the box says how much of the window is left', async (t) => {
  const { oc } = setup(t, { 'config.get': [doc({ auto: false })], 'model.list': { data: [] } });
  const { events } = await oneTurn(oc);
  await new Promise((r) => setTimeout(r, 200));
  assert.equal(events.some((e) => e.type === 'context' && e.autoCompactAt > 0), false);
  let st = vm.reduce(vm.initialState(), { type: 'ui.agent', engine: 'opencode' });
  st = vm.reduceAll(events, st, Date.now());
  assert.match(U.remainingLine(vm.toView(st).head), /^\d+% of context remaining\.$/);
});

test('an OpenCode other than 2.4.1 is not asked for its settings and gives no point', async (t) => {
  const { oc, calls } = setup(t, { 'config.get': [], 'model.list': { data: [] } }, { major: 2, minor: 5, patch: 0, text: '2.5.0' });
  const { events } = await oneTurn(oc);
  await new Promise((r) => setTimeout(r, 200));
  assert.equal(events.some((e) => e.type === 'context'), false);
  assert.equal(calls.some((a) => a[0] === 'api' && (a[1] === 'config.get' || a[1] === 'model.list')), false);
});
