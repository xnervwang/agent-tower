// BSD 3-Clause License
// Copyright (c) 2026-2027, Xnerv Wang
// All rights reserved.

'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const vm = require('../../src/ui/view-model');

const T0 = Date.UTC(2026, 10, 23, 12, 0, 0);
const GROK = { id: 'us.xai.grok-4.7', name: 'Grok 4.7', vendor: 'xAI', contextWindow: 200000 };

function run(events, opts = {}) {
  let s = vm.initialState();
  if (opts.model !== null) s = vm.reduce(s, { type: 'ui.model', model: opts.model || GROK });
  let t = T0;
  for (const ev of events) {
    t += 1000;
    s = vm.reduce(s, ev, t);
  }
  return s;
}

const kinds = (s) => s.items.map((i) => i.kind);

test('text deltas stream into one reply item, reasoning into its own', () => {
  const s = run([
    { type: 'turnStart', turnId: 't1', at: T0 },
    { type: 'userMessage', text: 'hi', at: T0 },
    { type: 'reasoning', delta: 'Think' },
    { type: 'reasoning', delta: 'ing.' },
    { type: 'text', delta: 'Hel' },
    { type: 'text', delta: 'lo' },
  ]);
  assert.deepEqual(kinds(s), ['user', 'reasoning', 'text']);
  assert.equal(s.items[1].text, 'Thinking.');
  assert.equal(s.items[2].text, 'Hello');
  assert.equal(s.items[2].at, T0 + 5000, 'a reply block takes the time its first delta arrived');
  assert.equal(s.status, 'working');
});

test('changed items are found by identity; untouched ones stay the same objects', () => {
  const a = run([{ type: 'turnStart', turnId: 't1', at: T0 }, { type: 'userMessage', text: 'q', at: T0 }, { type: 'text', delta: 'A' }]);
  const b = vm.reduce(a, { type: 'text', delta: 'B' }, T0 + 9000);
  assert.equal(b.items[0], a.items[0]);
  const changed = vm.changedItems(a, b);
  assert.equal(changed.length, 1);
  assert.equal(changed[0].text, 'AB');
  assert.deepEqual(vm.changedItems(null, b).map((i) => i.id), ['i1', 'i2']);
});

test('tool calls become cards that take their result, and an error marks the card', () => {
  const s = run([
    { type: 'turnStart', turnId: 't1', at: T0 },
    { type: 'userMessage', text: 'run tests', at: T0 },
    { type: 'text', delta: 'Running.' },
    { type: 'toolCall', id: 'c1', name: 'bash', input: { command: 'npm test\necho done' }, at: T0 + 2000 },
    { type: 'toolCall', id: 'c2', name: 'read_file', input: { path: 'a.js', offset: 10, limit: 5 }, at: T0 + 2500 },
    { type: 'toolResult', id: 'c1', content: 'fail: 1', isError: true, at: T0 + 4000 },
    { type: 'toolResult', id: 'c2', content: '10\tx', isError: false, at: T0 + 4100 },
    { type: 'text', delta: 'One failed.' },
  ]);
  assert.deepEqual(kinds(s), ['user', 'text', 'tool', 'tool', 'text']);
  const [bash, read] = [s.items[2], s.items[3]];
  assert.equal(bash.name, 'bash');
  assert.equal(bash.summary, 'npm test');
  assert.equal(bash.state, 'error');
  assert.equal(bash.result, 'fail: 1');
  assert.equal(bash.at, T0 + 2000);
  assert.equal(bash.doneAt, T0 + 4000);
  assert.match(bash.input, /"command": "npm test\\necho done"/);
  assert.equal(read.summary, 'a.js:10-14');
  assert.equal(read.state, 'done');
  assert.equal(s.items[4].text, 'One failed.', 'text after a tool card starts a new block');
});

test('a result, an answer or a decision that comes after its turn lands on the latest item with that id', () => {
  let s = run([
    { type: 'turnStart', turnId: 't1', at: T0 },
    { type: 'toolCall', id: 'c1', name: 'bash', input: { command: 'a' }, at: T0 },
    { type: 'permission', requestId: 'r1', request: { kind: 'command', tool: 'bash', summary: 'Run a' } },
    { type: 'turnEnd', turnId: 't1', reason: 'endTurn', at: T0 + 1000 },
    { type: 'turnStart', turnId: 't2', at: T0 + 2000 },
    { type: 'toolCall', id: 'c1', name: 'bash', input: { command: 'b' }, at: T0 + 2000 },
    { type: 'permission', requestId: 'r1', request: { kind: 'command', tool: 'bash', summary: 'Run b' } },
    { type: 'question', requestId: 'q1', message: 'Which?', schema: { type: 'object', properties: { a: { type: 'string' } } } },
    { type: 'turnEnd', turnId: 't2', reason: 'endTurn', at: T0 + 3000 },
  ]);
  s = vm.reduce(s, { type: 'toolResult', id: 'c1', content: 'late', isError: false }, T0 + 4000);
  s = vm.reduce(s, { type: 'permissionSettled', requestId: 'r1', decision: 'deny' }, T0 + 4000);
  s = vm.reduce(s, { type: 'ui.questionAnswer', requestId: 'q1', content: { a: 'x' } }, T0 + 4000);
  s = vm.reduce(s, { type: 'questionSettled', requestId: 'q1', action: 'accept' }, T0 + 4000);
  const calls = s.items.filter((i) => i.kind === 'tool');
  const asks = s.items.filter((i) => i.kind === 'permission');
  assert.deepEqual(calls.map((i) => i.result), ['', 'late']);
  assert.deepEqual(asks.map((i) => i.decision), ['cancelled', 'deny']);
  const q = s.items.find((i) => i.kind === 'question');
  assert.deepEqual([q.decision, q.answer], ['answered', { a: 'x' }]);
});

test('a batch of events builds its list in place, ends in the same state as the events applied one by one, and leaves the starting state unchanged', () => {
  const start = run([{ type: 'turnStart', turnId: 't0', at: T0 }, { type: 'userMessage', text: 'first', at: T0 }, { type: 'text', delta: 'ok' }]);
  const items = start.items;
  const copy = items.slice();
  const events = [];
  for (let k = 1; k <= 40; k++) {
    events.push({ type: 'turnStart', turnId: `t${k}`, at: T0 + k }, { type: 'userMessage', text: `q${k}`, at: T0 + k },
      { type: 'text', delta: 'Look' }, { type: 'text', delta: 'ing.' },
      { type: 'toolCall', id: `c${k}`, name: 'bash', input: { command: `echo ${k}` }, at: T0 + k },
      { type: 'permission', requestId: `r${k}`, request: { kind: 'command', tool: 'bash', summary: `Run echo ${k}` } },
      { type: 'permissionSettled', requestId: `r${k}`, decision: 'allowOnce' },
      { type: 'toolResult', id: `c${k}`, content: String(k), isError: false, at: T0 + k },
      { type: 'turnEnd', turnId: `t${k}`, reason: 'endTurn', at: T0 + k });
  }
  const batch = vm.reduceAll(events, start, T0);
  let one = start;
  for (const ev of events) one = vm.reduce(one, ev, T0);
  assert.deepEqual(batch, one);
  assert.equal(start.items, items);
  assert.deepEqual(start.items, copy, 'the state it started from keeps its own list');
  assert.equal(batch.items[0], start.items[0], 'items the batch did not touch stay the same objects');
  const next = vm.reduce(batch, { type: 'text', delta: '!' }, T0);
  assert.notEqual(next.items, batch.items, 'after the batch, each event copies the list again');
  assert.deepEqual(vm.changedItems(batch, next).map((i) => i.kind), ['text']);
  const restored = vm.fromRecords([{ kind: 'message', at: T0, message: { role: 'user', content: [{ type: 'text', text: 'hi' }] } },
    { kind: 'message', at: T0 + 1, message: { role: 'assistant', content: [{ type: 'text', text: 'hello' }] } }]);
  const later = vm.reduce(restored, { type: 'text', delta: ' there' }, T0 + 2);
  assert.deepEqual([restored.items.length, restored.items[1].text, vm.changedItems(restored, later).length], [3, 'hello', 1], 'a restored history is changed as any other state');
});

test('long tool results are clipped with a count of what was left out', () => {
  const s = run([
    { type: 'toolCall', id: 'c1', name: 'bash', input: { command: 'cat big' }, at: T0 },
    { type: 'toolResult', id: 'c1', content: 'x'.repeat(20010), isError: false, at: T0 },
  ]);
  assert.match(s.items[0].result, /… \(10 more characters\)$/);
});

test('a permission request waits for the user and settles with the decision', () => {
  const diff = { path: 'src/a.js', before: 'old', after: 'new' };
  let s = run([
    { type: 'turnStart', turnId: 't1', at: T0 },
    { type: 'toolCall', id: 'c1', name: 'edit_file', input: { path: 'src/a.js' }, at: T0 },
    { type: 'permission', requestId: 'r1', request: { kind: 'edit', tool: 'edit_file', summary: 'Edit src/a.js', path: 'src/a.js', diff } },
  ]);
  assert.equal(s.status, 'waiting');
  const card = s.items[1];
  assert.equal(card.kind, 'permission');
  assert.equal(card.decision, null);
  assert.equal(card.request.hasDiff, true);
  assert.equal(card.request.diff, undefined, 'the diff texts stay out of the posted item');
  assert.deepEqual(s.diffs.r1, diff);
  assert.equal(vm.head(s).pending, 1);

  s = vm.reduce(s, { type: 'permissionSettled', requestId: 'r1', decision: 'allowSession' }, T0 + 9000);
  assert.equal(s.items[1].decision, 'allowSession');
  assert.equal(s.status, 'working');
  assert.deepEqual(s.pending, {});
  assert.deepEqual(s.diffs.r1, diff, 'the diff can still be viewed after the answer');
});

test('ending a turn cancels open permission requests and stops running tools', () => {
  const s = run([
    { type: 'turnStart', turnId: 't1', at: T0 },
    { type: 'toolCall', id: 'c1', name: 'bash', input: { command: 'sleep 100' }, at: T0 },
    { type: 'permission', requestId: 'r1', request: { kind: 'command', tool: 'bash', summary: 'Run sleep 100', command: 'sleep 100' } },
    { type: 'turnEnd', turnId: 't1', reason: 'aborted', at: T0 + 5000 },
  ]);
  assert.equal(s.items[0].state, 'aborted');
  assert.equal(s.items[1].decision, 'cancelled');
  assert.equal(s.status, 'idle');
  assert.deepEqual(kinds(s), ['tool', 'permission', 'figures'], 'an OpenCode turn you stopped ends with the Interrupted row its page draws, not a notice');
  assert.equal(s.items[2].reason, 'aborted');
});

test('a permission request marks the call it names as waiting until the request is answered', () => {
  let s = run([
    { type: 'turnStart', turnId: 't1', at: T0 },
    { type: 'toolCall', id: 'c1', name: 'bash', input: { command: 'ls' }, at: T0 },
    { type: 'toolCall', id: 'c2', name: 'bash', input: { command: 'pwd' }, at: T0 },
    { type: 'permission', requestId: 'r1', toolId: 'c1', request: { kind: 'execute', tool: 'bash', summary: 'ls', command: 'ls' } },
  ]);
  const [first, second, req] = s.items;
  assert.equal(first.permissionItem, req.id);
  assert.equal(second.permissionItem, undefined);
  assert.equal(req.toolItem, first.id);
  s = vm.reduce(s, { type: 'permissionSettled', requestId: 'r1', decision: 'allowOnce' }, T0 + 9000);
  assert.equal(s.items[0].permissionItem, null);
  assert.equal(s.items[0].state, 'running');
});

test('a request without a call marks the latest running call of its tool, and one with an unknown call marks nothing', () => {
  const s = run([
    { type: 'turnStart', turnId: 't1', at: T0 },
    { type: 'toolCall', id: 'c1', name: 'bash', input: { command: 'ls' }, at: T0 },
    { type: 'toolCall', id: 'c2', name: 'bash', input: { command: 'pwd' }, at: T0 },
    { type: 'permission', requestId: 'r1', request: { kind: 'execute', tool: 'bash', summary: 'pwd', command: 'pwd' } },
  ]);
  assert.equal(s.items[1].permissionItem, s.items[2].id);
  const other = vm.reduce(s, { type: 'permission', requestId: 'r2', toolId: 'ses_child:c9', request: { kind: 'execute', tool: 'bash', summary: 'ls', command: 'ls' } }, T0 + 9000);
  assert.equal(other.items[0].permissionItem, undefined);
  assert.equal(other.items[3].toolItem, undefined);
});

test('ending a turn clears the mark of a call still waiting on a request', () => {
  const s = run([
    { type: 'turnStart', turnId: 't1', at: T0 },
    { type: 'toolCall', id: 'c1', name: 'bash', input: { command: 'sleep 100' }, at: T0 },
    { type: 'permission', requestId: 'r1', toolId: 'c1', request: { kind: 'execute', tool: 'bash', summary: 'sleep 100', command: 'sleep 100' } },
    { type: 'turnEnd', turnId: 't1', reason: 'aborted', at: T0 + 5000 },
  ]);
  assert.equal(s.items[0].permissionItem, null);
  assert.equal(s.items[1].decision, 'cancelled');
});

test('a message sent while working shows as queued until its turn starts', () => {
  let s = run([
    { type: 'turnStart', turnId: 't1', at: T0 },
    { type: 'userMessage', text: 'first', at: T0 },
    { type: 'text', delta: 'working on it' },
  ]);
  s = vm.reduce(s, { type: 'ui.queued', text: 'second' }, T0 + 5000);
  s = vm.reduce(s, { type: 'ui.queued', text: 'third' }, T0 + 5100);
  assert.deepEqual(vm.head(s).queued.map((q) => q.text), ['second', 'third']);
  assert.equal(s.items.filter((i) => i.kind === 'user').length, 1);

  s = vm.reduce(s, { type: 'turnEnd', turnId: 't1', reason: 'endTurn', at: T0 + 6000 }, T0 + 6000);
  s = vm.reduce(s, { type: 'turnStart', turnId: 't2', at: T0 + 6001 }, T0 + 6001);
  s = vm.reduce(s, { type: 'userMessage', text: 'second', at: T0 + 6001 }, T0 + 6001);
  assert.deepEqual(vm.head(s).queued.map((q) => q.text), ['third']);
  assert.equal(s.items[s.items.length - 1].text, 'second');
  assert.equal(s.items[s.items.length - 1].kind, 'user');
});

test('a retry shows until the stream resumes', () => {
  let s = run([
    { type: 'turnStart', turnId: 't1', at: T0 },
    { type: 'retry', attempt: 2, waitMs: 4000, error: { kind: 'throttled', message: 'Too many requests' } },
  ]);
  const h = vm.head(s);
  assert.equal(h.retry.attempt, 2);
  assert.equal(h.retry.waitMs, 4000);
  assert.equal(h.retry.error, 'Throttled: Too many requests');
  assert.equal(h.retry.at, T0 + 2000);
  assert.equal(h.status, 'working');
  s = vm.reduce(s, { type: 'text', delta: 'back' }, T0 + 7000);
  assert.equal(vm.head(s).retry, null);
});

test('reply figures: duration, context share, cost so far and model', () => {
  const s = run([
    { type: 'turnStart', turnId: 't1', at: T0 },
    { type: 'userMessage', text: 'one', at: T0 },
    { type: 'usage', input: 60000, output: 1000, contextUsed: 61000, costUsd: 0.25 },
    { type: 'usage', input: 65000, output: 1000, contextUsed: 66000, costUsd: 0.17 },
    { type: 'text', delta: 'done' },
    { type: 'turnEnd', turnId: 't1', reason: 'endTurn', at: T0 + 130000 },
  ]);
  const f = s.items[s.items.length - 1];
  assert.equal(f.kind, 'figures');
  assert.equal(f.durationMs, 130000);
  assert.equal(f.contextPct, 33);
  assert.ok(Math.abs(f.costUsd - 0.42) < 1e-9);
  assert.equal(f.model, 'grok-4.7 (US)');
  assert.equal(f.text, '2m10s · ctx 33% · cost $0.42 · grok-4.7');

  const s2 = vm.reduceAll([
    { type: 'turnStart', turnId: 't2', at: T0 + 200000 },
    { type: 'usage', input: 70000, output: 500, contextUsed: 70500, costUsd: 0.08 },
    { type: 'turnEnd', turnId: 't2', reason: 'endTurn', at: T0 + 205000 },
  ], s);
  const f2 = s2.items[s2.items.length - 1];
  assert.ok(Math.abs(f2.turnCostUsd - 0.08) < 1e-9, 'the turn cost is its own');
  assert.ok(Math.abs(f2.costUsd - 0.5) < 1e-9, 'the shown cost is the conversation so far');
  assert.equal(f2.text, '5s · ctx 35% · cost $0.50 · grok-4.7');
});

test('figures leave out what is unknown: no price, no context window', () => {
  const s = run([
    { type: 'turnStart', turnId: 't1', at: T0 },
    { type: 'usage', input: 1500, output: 20, contextUsed: 1520 },
    { type: 'turnEnd', turnId: 't1', reason: 'endTurn', at: T0 + 3000 },
  ], { model: { id: 'deepseek.v3.2' } });
  const f = s.items[s.items.length - 1];
  assert.equal(f.costUsd, null);
  assert.equal(f.contextPct, null);
  assert.equal(f.text, '3s · ctx 1.5k · v3.2');
  assert.equal(vm.head(s).costUsd, null);
});

test('turn errors and end reasons leave a notice', () => {
  const s = run([
    { type: 'turnStart', turnId: 't1', at: T0 },
    { type: 'turnEnd', turnId: 't1', reason: 'error', at: T0 + 1000, error: { kind: 'modelNotEnabled', message: 'Enable it in the console.' } },
    { type: 'turnStart', turnId: 't2', at: T0 + 2000 },
    { type: 'text', delta: 'partial' },
    { type: 'turnEnd', turnId: 't2', reason: 'maxTokens', at: T0 + 3000 },
  ]);
  const notices = s.items.filter((i) => i.kind === 'notice');
  assert.equal(notices[0].level, 'error');
  assert.equal(notices[0].text, 'Model not enabled: Enable it in the console.');
  assert.equal(notices[1].level, 'info');
  assert.match(notices[1].text, /output limit/);
});

test('head reports the context ring and the title', () => {
  const s = run([
    { type: 'title', title: 'Fix the sum test' },
    { type: 'turnStart', turnId: 't1', at: T0 },
    { type: 'usage', input: 170000, output: 2000, contextUsed: 172000, costUsd: 1.5 },
  ]);
  const h = vm.head(s);
  assert.equal(h.title, 'Fix the sum test');
  assert.equal(h.contextPct, 86);
  assert.equal(h.contextText, '172.0k of 200.0k tokens');
  assert.equal(h.costText, '$1.50');
  assert.equal(h.model.short, 'grok-4.7 (US)');
  assert.equal(h.turnStartedAt, T0);
});

test('a saved session is restored with its turns, tool cards and figures', () => {
  const records = [
    { kind: 'meta', format: 1, id: 's1', cwd: '/w', createdAt: T0, providerId: 'bedrock', modelId: 'us.xai.grok-4.7', title: 'Old chat' },
    { kind: 'message', at: T0 + 1000, message: { role: 'user', content: [{ type: 'text', text: 'read a.js' }] } },
    {
      kind: 'message', at: T0 + 5000, message: {
        role: 'assistant', content: [
          { type: 'reasoning', text: 'Need the file.', providerId: 'bedrock', opaque: 'sig' },
          { type: 'text', text: 'Reading it.' },
          { type: 'toolUse', id: 'u1', name: 'read_file', input: { path: 'a.js' } },
        ],
      },
    },
    { kind: 'usage', at: T0 + 5000, input: 9000, output: 200, cacheRead: 800 },
    {
      kind: 'message', at: T0 + 6000, message: {
        role: 'user', content: [{ type: 'toolResult', toolUseId: 'u1', content: [{ type: 'text', text: '1\tok' }] }],
      },
    },
    { kind: 'message', at: T0 + 9000, message: { role: 'assistant', content: [{ type: 'text', text: 'It says ok.' }] } },
    { kind: 'usage', at: T0 + 9000, input: 9400, output: 100, costUsd: 0.03 },
    { kind: 'title', at: T0 + 9500, title: 'Reading a.js' },
    { kind: 'model', at: T0 + 9600, providerId: 'bedrock', modelId: 'deepseek.v3.2' },
    { kind: 'message', at: T0 + 20000, message: { role: 'user', content: [{ type: 'text', text: 'thanks' }, { type: 'image', mediaType: 'image/png', data: 'AA==' }] } },
    { kind: 'message', at: T0 + 22000, message: { role: 'assistant', content: [{ type: 'text', text: 'Welcome.' }] } },
  ];
  const windows = { 'us.xai.grok-4.7': 200000, 'deepseek.v3.2': 128000 };
  const s = vm.fromRecords(records, { modelInfo: (p, id) => ({ id, contextWindow: windows[id] }) });
  assert.deepEqual(kinds(s), ['user', 'reasoning', 'text', 'tool', 'text', 'figures', 'user', 'text', 'figures']);
  assert.equal(s.title, 'Reading a.js');
  assert.equal(s.status, 'idle');
  const tool = s.items[3];
  assert.equal(tool.state, 'done');
  assert.equal(tool.result, '1\tok');
  assert.equal(tool.summary, 'a.js');
  const f1 = s.items[5];
  assert.equal(f1.durationMs, 8000, 'a restored turn ends at its last record');
  assert.equal(f1.model, 'grok-4.7 (US)');
  assert.equal(f1.contextUsed, 9500);
  assert.equal(f1.text, '8s · ctx 5% · cost $0.03 · grok-4.7');
  assert.equal(s.items[6].text, 'thanks\n[1 image]');
  assert.equal(s.items[8].model, 'v3.2', 'the model record changes the model of later turns');
  assert.equal(s.items[8].durationMs, 2000);
});

test('restoring tolerates junk and an empty file', () => {
  assert.deepEqual(vm.fromRecords([]).items, []);
  assert.deepEqual(vm.fromRecords(null).items, []);
  const s = vm.fromRecords([null, { kind: 'weird' }, { kind: 'message', at: 1, message: { role: 'assistant', content: [{ type: 'text', text: 'x' }] } }]);
  assert.deepEqual(kinds(s), ['text', 'figures']);
});

test('formatting helpers', () => {
  assert.equal(vm.fmtDuration(400), '0s');
  assert.equal(vm.fmtDuration(59400), '59s');
  assert.equal(vm.fmtDuration(65000), '1m05s');
  assert.equal(vm.fmtDuration(3723000), '1h02m');
  assert.equal(vm.fmtCost(0.004), '$0.004');
  assert.equal(vm.fmtCost(12.345), '$12.35');
  assert.equal(vm.shortModel('us.xai.grok-4.7'), 'grok-4.7 (US)');
  assert.equal(vm.shortModel('global.anthropic.claude-opus-5-5-v1:0'), 'claude-opus-5-5 (Global)');
  assert.equal(vm.shortModel('amazon-bedrock/in.openai.gpt-5.6-luna'), 'gpt-5.6-luna (India)');
  assert.equal(vm.shortModel('us-gov.anthropic.claude-sonnet-5'), 'claude-sonnet-5 (GovCloud)');
  assert.equal(vm.shortModel('openai.gpt-5.6-luna'), 'gpt-5.6-luna');
  assert.equal(vm.shortModel('qwen.qwen3-coder-30b-a3b-v1:0'), 'qwen3-coder-30b-a3b');
  assert.equal(vm.shortModel('openai.gpt-oss-120b-1:0'), 'gpt-oss-120b');
  assert.equal(vm.shortModel('moonshotai.kimi-k2.5'), 'kimi-k2.5');
  assert.equal(vm.summarizeInput('glob', { pattern: '**/*.js', path: 'src' }), '**/*.js  in src');
  assert.equal(vm.summarizeInput('x', { query: 'hello' }), 'hello');
  assert.equal(vm.summarizeInput('x', { n: 3 }), '{"n":3}');
});

test('unknown events and actions leave the state as it was', () => {
  const s = run([{ type: 'turnStart', turnId: 't1', at: T0 }]);
  assert.equal(vm.reduce(s, { type: 'somethingNew' }, T0), s);
  assert.equal(vm.reduce(s, null, T0), s);
  assert.equal(vm.reduce(s, { type: 'permissionSettled', requestId: 'nope', decision: 'deny' }, T0), s);
});

test("a turn's model comes from turnStart.modelId, and a later ui.model for that model brings its context window", () => {
  let s = vm.initialState();
  s = vm.reduce(s, { type: 'ui.model', model: { id: 'amazon-bedrock/us.xai.grok-4.7', name: 'Grok 4.7', contextWindow: 500000 } }, 1000);
  s = vm.reduce(s, { type: 'turnStart', turnId: 't1', at: 1000, modelId: 'amazon-bedrock/us.anthropic.claude-haiku-4-5' }, 1000);
  assert.equal(s.model.id, 'amazon-bedrock/us.anthropic.claude-haiku-4-5');
  assert.equal(s.turn.modelId, 'amazon-bedrock/us.anthropic.claude-haiku-4-5');
  assert.equal(s.turn.contextWindow, 0);
  s = vm.reduce(s, { type: 'ui.model', model: { id: 'amazon-bedrock/us.anthropic.claude-haiku-4-5', name: 'Haiku', contextWindow: 200000 } }, 1100);
  assert.equal(s.turn.contextWindow, 200000);
  s = vm.reduce(s, { type: 'usage', input: 1000, output: 100, contextUsed: 20000 }, 1200);
  s = vm.reduce(s, { type: 'turnEnd', turnId: 't1', reason: 'endTurn', at: 2000 }, 2000);
  const fig = s.items.find((i) => i.kind === 'figures');
  assert.equal(fig.contextPct, 10);
  const same = vm.reduce(s, { type: 'turnStart', turnId: 't2', at: 3000, modelId: 'amazon-bedrock/us.anthropic.claude-haiku-4-5' }, 3000);
  assert.equal(same.model.name, 'Haiku', 'the same model keeps what was known of it');
});

test('a synthetic user message is not drawn', () => {
  let s = vm.initialState();
  s = vm.reduce(s, { type: 'turnStart', turnId: 't1', at: 1000 }, 1000);
  s = vm.reduce(s, { type: 'userMessage', text: 'Work plan: row 3 is open', synthetic: true, at: 1000 }, 1000);
  assert.equal(s.items.filter((i) => i.kind === 'user').length, 0);
  s = vm.reduce(s, { type: 'userMessage', text: 'hello', at: 1001 }, 1001);
  assert.equal(s.items.filter((i) => i.kind === 'user').length, 1);
});

test('stopping a turn drops the queued messages from the view', () => {
  let s = vm.initialState();
  s = vm.reduce(s, { type: 'turnStart', turnId: 't1', at: 1000 }, 1000);
  s = vm.reduce(s, { type: 'ui.queued', text: 'next one' }, 1100);
  assert.equal(s.queued.length, 1);
  s = vm.reduce(s, { type: 'turnEnd', turnId: 't1', reason: 'aborted', at: 1200 }, 1200);
  assert.deepEqual(s.queued, []);
  s = vm.reduce(s, { type: 'ui.queued', text: 'kept' }, 1300);
  s = vm.reduce(s, { type: 'turnEnd', reason: 'endTurn', at: 1400 }, 1400);
  assert.equal(s.queued.length, 1, 'a turn that ended by itself leaves the queue to its next turn');
});

test('a turn ended after OpenCode failed to stop it drops the queue and shows its notice unlabeled, while other errors keep the queue', () => {
  const stuck = 'OpenCode did not stop the turn within 10 seconds, so it was ended here.';
  let s = vm.initialState();
  s = vm.reduce(s, { type: 'turnStart', turnId: 't1', at: 1000 }, 1000);
  s = vm.reduce(s, { type: 'ui.queued', text: 'next one' }, 1100);
  s = vm.reduce(s, { type: 'turnEnd', turnId: 't1', reason: 'error', error: { kind: 'stuck', message: stuck }, at: 1200 }, 1200);
  assert.deepEqual(s.queued, []);
  const notice = s.items.filter((i) => i.kind === 'notice').pop();
  assert.equal(notice.text, stuck);
  assert.equal(notice.level, 'error');
  s = vm.reduce(s, { type: 'turnStart', turnId: 't2', at: 1300 }, 1300);
  s = vm.reduce(s, { type: 'ui.queued', text: 'kept' }, 1400);
  s = vm.reduce(s, { type: 'turnEnd', turnId: 't2', reason: 'error', error: { kind: 'unavailable', message: 'Service down.' }, at: 1500 }, 1500);
  assert.equal(s.queued.length, 1, 'after a failed turn the queue stays, to be sent next');
  assert.equal(s.items.filter((i) => i.kind === 'notice').pop().text, 'Model unavailable: Service down.');
});

test('a replayed turn with no time and no usage shows neither 0s nor ctx 0%', () => {
  let s = vm.initialState();
  s = vm.reduce(s, { type: 'ui.model', model: { id: 'p/m', name: 'M', contextWindow: 1000 } }, 5000);
  s = vm.reduce(s, { type: 'turnStart', turnId: 't1', at: 5000 }, 5000);
  s = vm.reduce(s, { type: 'userMessage', text: 'q', at: 5000 }, 5000);
  s = vm.reduce(s, { type: 'text', delta: 'a', at: 5000 }, 5000);
  s = vm.reduce(s, { type: 'turnEnd', turnId: 't1', reason: 'endTurn', at: 5000 }, 5000);
  const fig = s.items.find((i) => i.kind === 'figures');
  assert.equal(fig.text, 'm');
});

test('short model names for OpenCode and Bedrock ids', () => {
  const short = (id) => {
    let s = vm.reduce(vm.initialState(), { type: 'turnStart', turnId: 't', at: 1, modelId: id }, 1);
    s = vm.reduce(s, { type: 'turnEnd', turnId: 't', reason: 'endTurn', at: 2 }, 2);
    return s.items.find((i) => i.kind === 'figures').model;
  };
  assert.equal(short('amazon-bedrock/us.xai.grok-4.7'), 'grok-4.7 (US)');
  assert.equal(short('openai/gpt-5.1'), 'gpt-5.1');
  assert.equal(short('anthropic/claude-sonnet-4-5'), 'claude-sonnet-4-5');
  assert.equal(short('amazon-bedrock/deepseek.v3.2'), 'v3.2');
  assert.equal(short('us.anthropic.claude-haiku-4-5-20251001-v1:0'), 'claude-haiku-4-5-20251001 (US)');
});

test('a usage event that carries the context window gives the share from the first turn', () => {
  const s = run([
    { type: 'turnStart', turnId: 't1', at: T0, modelId: 'amazon-bedrock/us.xai.grok-4.7' },
    { type: 'usage', input: 0, output: 0, contextUsed: 25000, contextWindow: 500000 },
    { type: 'usage', input: 24000, output: 1000, contextUsed: 25000, contextWindow: 500000 },
    { type: 'turnEnd', turnId: 't1', reason: 'endTurn', at: T0 + 4000 },
  ], { model: { id: 'amazon-bedrock/us.xai.grok-4.7', name: 'Grok 4.7', contextWindow: 0 } });
  const f = s.items[s.items.length - 1];
  assert.equal(f.contextPct, 5);
  assert.match(f.text, /ctx 5%/);
  assert.equal(vm.head(s).contextPct, 5);
  assert.equal(vm.head(s).contextWindow, 500000);
});

test('a reported window replaces the one the model list gave, which is at most an earlier report', () => {
  const s = run([
    { type: 'turnStart', turnId: 't1', at: T0 },
    { type: 'usage', input: 0, output: 0, contextUsed: 20000, contextWindow: 100000 },
    { type: 'turnEnd', turnId: 't1', reason: 'endTurn', at: T0 + 2000 },
  ]);
  assert.equal(vm.head(s).contextWindow, 100000);
  assert.equal(s.items[s.items.length - 1].contextPct, 20, 'the turn uses what the agent reported for it');
});

test('in a Claude Code conversation the window Claude Code reports replaces the one its model list guessed', () => {
  const model = { id: 'claude/claude-opus-5', name: 'Opus', contextWindow: 200000 };
  let s = vm.reduce(vm.initialState(), { type: 'ui.agent', engine: 'claude' });
  s = vm.reduce(s, { type: 'ui.model', model });
  s = vm.reduce(s, { type: 'turnStart', turnId: 't1', at: T0, modelId: model.id }, T0);
  s = vm.reduce(s, { type: 'usage', input: 0, output: 0, contextUsed: 180000 }, T0 + 1000);
  assert.equal(vm.head(s).contextWindow, 200000, 'before Claude Code reports a window, the list\'s');
  s = vm.reduce(s, { type: 'usage', input: 0, output: 0, contextUsed: 180000, contextWindow: 1000000 }, T0 + 2000);
  s = vm.reduce(s, { type: 'turnEnd', turnId: 't1', reason: 'endTurn', at: T0 + 3000 }, T0 + 3000);
  assert.deepEqual([vm.head(s).contextWindow, vm.head(s).contextPct], [1000000, 18], 'then the window it reports');
  const again = vm.reduce(s, { type: 'ui.model', model }, T0 + 4000);
  assert.equal(vm.head(again).contextWindow, 1000000, 'which the list naming the model again with its guess does not take back');
});

test('a Claude Code turn with no usage of its own, after one that has it, takes neither its context nor the cost so far', () => {
  let s = vm.reduce(vm.initialState(), { type: 'ui.agent', engine: 'claude' });
  s = vm.reduce(s, { type: 'turnStart', turnId: 't1', at: T0 }, T0);
  s = vm.reduce(s, { type: 'usage', input: 10, output: 5, contextUsed: 40000, costUsd: 0.25 }, T0 + 1000);
  s = vm.reduce(s, { type: 'turnEnd', turnId: 't1', reason: 'endTurn', at: T0 + 2000 }, T0 + 2000);
  s = vm.reduce(s, { type: 'turnStart', turnId: 't2', at: T0 + 3000 }, T0 + 3000);
  s = vm.reduce(s, { type: 'turnEnd', turnId: 't2', reason: 'endTurn', at: T0 + 4000 }, T0 + 4000);
  const [first, second] = s.items.filter((i) => i.kind === 'figures');
  assert.deepEqual([first.contextUsed, first.costUsd], [40000, 0.25], 'the turn with usage shows its own');
  assert.deepEqual([second.contextUsed, second.costUsd], [0, null], 'the one without shows neither');
});

test('a message of images or selections alone shows as queued, and leaves the queue when it arrives', () => {
  let s = run([
    { type: 'turnStart', turnId: 't1', at: T0 },
    { type: 'userMessage', text: 'first', at: T0 },
  ]);
  s = vm.reduce(s, { type: 'ui.queued', text: '', images: 2 }, T0 + 5000);
  s = vm.reduce(s, { type: 'ui.queued', text: '  ' }, T0 + 5100);
  assert.deepEqual(vm.head(s).queued.map((q) => [q.text, q.images, q.selections]), [['', 2, undefined]]);
  s = vm.reduce(s, { type: 'turnEnd', turnId: 't1', reason: 'endTurn', at: T0 + 6000 }, T0 + 6000);
  s = vm.reduce(s, { type: 'turnStart', turnId: 't2', at: T0 + 6001 }, T0 + 6001);
  s = vm.reduce(s, { type: 'userMessage', text: '', at: T0 + 6001 }, T0 + 6001);
  assert.deepEqual(vm.head(s).queued, []);
});

test("the line on a turn the agent started by itself names the conversation's agent", () => {
  const own = (engine) => {
    let s = vm.initialState();
    if (engine) s = vm.reduce(s, { type: 'ui.agent', engine });
    s = vm.reduce(s, { type: 'turnStart', turnId: 'o1', at: T0, unsolicited: true });
    return s.items.find((it) => it.kind === 'notice');
  };
  assert.equal(own('').text, 'OpenCode started this turn on its own, for a background subagent or command.', 'OpenCode without the action');
  assert.equal(own('opencode').text, 'OpenCode started this turn on its own, for a background subagent or command.');
  assert.equal(own('claude').text, 'Claude Code started this turn on its own, for a background task or a scheduled prompt.');
  assert.equal(own('codex'), undefined, 'Codex\'s panel draws a turn toward the goal with no line of its own');
  assert.equal(own('claude').unsolicited, true, 'the page can tell the line from other notices');
  assert.equal(vm.reduce(vm.initialState(), { type: 'ui.agent', engine: 'other' }).engine, 'opencode', 'an unknown agent changes nothing');
});

test('a stopped turn empties the queue only for OpenCode, which drops those messages; the others keep theirs until each arrives', () => {
  const stopped = (engine, end = { type: 'turnEnd', turnId: 't1', reason: 'aborted' }) => {
    let s = vm.reduce(vm.initialState(), { type: 'ui.agent', engine });
    s = vm.reduceAll([{ type: 'turnStart', turnId: 't1', at: T0 }, { type: 'userMessage', text: 'first', at: T0 }], s, T0);
    s = vm.reduce(s, { type: 'ui.queued', text: 'next' }, T0 + 1000);
    return vm.reduce(s, { ...end, at: T0 + 2000 }, T0 + 2000);
  };
  assert.deepEqual(vm.head(stopped('opencode')).queued, []);
  assert.deepEqual(vm.head(stopped('opencode', { type: 'turnEnd', turnId: 't1', reason: 'error', error: { kind: 'stuck', message: 'ended here' } })).queued, [],
    'a turn OpenCode did not stop in time');
  for (const engine of ['claude']) {
    let s = stopped(engine);
    assert.deepEqual(vm.head(s).queued.map((q) => q.text), ['next'], `${engine} sends it after the stop`);
    s = vm.reduceAll([{ type: 'turnStart', turnId: 't2', at: T0 + 3000 }, { type: 'userMessage', text: 'next', at: T0 + 3000 }], s, T0 + 3000);
    assert.deepEqual(vm.head(s).queued, [], `${engine}: it leaves once its userMessage arrives`);
  }
});

test('a message that comes before its turn starts, as Codex sends it, belongs to that turn and says whose turn it is', () => {
  const line = require('../../../src/message-line');
  const peer = line.compose({ title: 'Docs pass', sourceId: 'codex', sessionId: 'ses_x', text: 'Check it.' });
  let s = vm.reduce(vm.initialState(), { type: 'ui.agent', engine: 'codex' });
  s = vm.reduceAll([
    { type: 'turnStart', turnId: 't1', at: T0 }, { type: 'userMessage', text: 'Mine.', at: T0 }, { type: 'turnEnd', turnId: 't1', reason: 'endTurn', at: T0 + 1 },
    { type: 'userMessage', text: peer, at: T0 + 10 }, { type: 'turnStart', turnId: 't2', at: T0 + 11 }, { type: 'text', delta: 'Done.' },
  ], s, T0);
  const u = s.items.filter((it) => it.kind === 'user').pop();
  assert.equal(u.turn, 't2', 'drawn in the turn it started');
  assert.equal(vm.head(s).byMessage, true, 'no chime when it ends, as for the other agents');
  s = vm.reduceAll([{ type: 'turnEnd', turnId: 't2', reason: 'endTurn', at: T0 + 20 }, { type: 'userMessage', text: 'Me.', at: T0 + 30 },
    { type: 'turnStart', turnId: 't3', at: T0 + 31 }], s, T0 + 20);
  assert.equal(vm.head(s).byMessage, false);
  s = vm.reduceAll([{ type: 'turnEnd', turnId: 't3', reason: 'endTurn', at: T0 + 40 }, { type: 'userMessage', text: 'Lost.', at: T0 + 50 },
    { type: 'turnEnd', turnId: '', reason: 'error', error: { kind: 'unavailable', message: 'gone' }, at: T0 + 51 },
    { type: 'turnStart', turnId: 't4', at: T0 + 60, unsolicited: true }], s, T0 + 40);
  assert.equal(s.items.filter((it) => it.kind === 'user').pop().turn, null, 'a message whose turn failed to start stays out of the next one');
  assert.equal(s.turn && s.turn.id, 't4', 'the turn Codex began itself has started');
  assert.equal(s.items.some((it) => it.turn === 't4'), false, 'with no line of its own, as on Codex\'s panel');
});

test("Claude Code's word that a background task ended is a line in the turn, not a message of the user's; its turn still chimes", () => {
  const note = '<task-notification>\n<task-id>b1</task-id>\n<status>completed</status>\n<summary>Background command "make test" completed (exit code 0)</summary>\n</task-notification>\nRead the output file.';
  let s = vm.reduce(vm.initialState(), { type: 'ui.agent', engine: 'claude' });
  s = vm.reduceAll([{ type: 'turnStart', turnId: 'r1', at: T0 }, { type: 'userMessage', text: note, at: T0 }, { type: 'text', delta: 'The tests pass.' }], s, T0);
  assert.deepEqual(s.items.map((it) => it.kind), ['notice', 'text']);
  assert.deepEqual([s.items[0].text, s.items[0].unsolicited, s.items[0].turn], ['Background command "make test" completed (exit code 0)', true, 'r1']);
  assert.equal(vm.head(s).byMessage, false);
  s = vm.reduce(vm.initialState(), { type: 'ui.agent', engine: 'claude' });
  s = vm.reduceAll([{ type: 'userMessage', text: '<task-notification><status>failed</status></task-notification>', at: T0 },
    { type: 'turnStart', turnId: 'o1', at: T0 + 1, unsolicited: true }], s, T0);
  assert.deepEqual(s.items.map((it) => [it.kind, it.text, it.turn]), [['notice', 'A background task failed.', 'o1']],
    'one that comes before the turn it starts explains that turn, so the turn gets no line of its own');
  assert.deepEqual(vm.taskNoticeOf('Look at <task-notification>'), null, 'only at the start of the message');
});

test('a turn the agent started by itself ends with a chime for every agent, a turn started by another conversation\'s message without one', () => {
  const line = require('../../../src/message-line');
  const peer = line.compose({ title: 'Lead', sourceId: 'claude-code', sessionId: 'c1', text: 'Go.' });
  const ended = (engine, events) => {
    let s = vm.reduce(vm.initialState(), { type: 'ui.agent', engine });
    s = vm.reduceAll(events, s, T0);
    return vm.head(vm.reduce(s, { type: 'turnEnd', turnId: 'x', reason: 'endTurn', at: T0 + 100 }, T0 + 100)).byMessage;
  };
  for (const engine of ['opencode', 'claude', 'codex']) {
    assert.equal(ended(engine, [{ type: 'turnStart', turnId: 'x', at: T0, unsolicited: true }, { type: 'text', delta: 'ok' }]), false, `${engine}: its own turn`);
    assert.equal(ended(engine, [{ type: 'turnStart', turnId: 'x', at: T0 }, { type: 'userMessage', text: peer, at: T0 }]), true, `${engine}: a message, turnStart first`);
    assert.equal(ended(engine, [{ type: 'userMessage', text: peer, at: T0 }, { type: 'turnStart', turnId: 'x', at: T0 + 1 }]), true, `${engine}: a message, turnStart after`);
  }
});

test("a supervisor's quiet reply, a lone dash or [[quiet]], is kept as a reply marked quiet", () => {
  const reply = (...deltas) => run([{ type: 'turnStart', turnId: 't1', at: T0 }, ...deltas.map((d) => ({ type: 'text', delta: d })),
    { type: 'turnEnd', turnId: 't1', reason: 'endTurn', at: T0 + 10 }]).items.find((it) => it.kind === 'text');
  assert.deepEqual([reply('-').text, reply('-').quiet], ['-', true]);
  assert.equal(reply('[[qu', 'iet]]', '\n').quiet, true, 'streamed in parts');
  assert.equal(reply('-', ' and more').quiet, false, 'a reply that goes on is no longer quiet');
  assert.equal('quiet' in reply('Done.'), false);
  const thought = run([{ type: 'turnStart', turnId: 't1', at: T0 }, { type: 'reasoning', delta: '-' }]).items[0];
  assert.equal('quiet' in thought, false, 'only replies');
});

test('the context in use is broken down by kind of token, from the counts of the call that left it', () => {
  const head = (...usage) => vm.head(run([{ type: 'turnStart', turnId: 't1', at: T0 }, ...usage.map((u) => ({ type: 'usage', ...u }))]));
  assert.equal(head({ input: 2, cacheRead: 21000, cacheWrite: 1500, output: 8, contextUsed: 22510 }).contextBreakdown,
    'Input: 2 tokens\nCache read: 21,000 tokens\nCache write: 1,500 tokens\nOutput: 8 tokens', 'Claude Code: the counts add up to the context');
  assert.equal(head({ input: 50000, cacheRead: 40000, cacheWrite: 0, output: 300, contextUsed: 50000 }).contextBreakdown,
    'Input: 50,000 tokens, 40,000 read from the cache\nOutput: 300 tokens', 'Codex: the input holds the cached tokens');
  assert.equal(head({ input: 1, output: 0, cacheRead: 0, cacheWrite: 0, contextUsed: 1 }).contextBreakdown, 'Input: 1 token', 'a kind without a count is left out');
  assert.equal(head({ input: 0, output: 0, contextUsed: 9000 }).contextBreakdown, '', 'no counts');
  assert.equal(head({ input: 3, cacheRead: 1100, output: 6, contextUsed: 1109 }, { input: 5, cacheRead: 2100, cacheWrite: 50, output: 14, contextUsed: 1109, costUsd: 0.2 }).contextBreakdown,
    'Input: 3 tokens\nCache read: 1,100 tokens\nOutput: 6 tokens', "a whole turn's counts leave the last call's");
  assert.equal(head({ input: 3, cacheRead: 1100, output: 6, contextUsed: 1109 }, { input: 0, output: 0, contextUsed: 4000 }).contextBreakdown, '',
    'none once the context has changed since those counts');
  const back = vm.fromRecords([{ kind: 'usage', at: 10, input: 4, output: 2, cacheRead: 100, cacheWrite: 0 }]);
  assert.equal(vm.head(back).contextBreakdown, 'Input: 4 tokens\nCache read: 100 tokens\nOutput: 2 tokens', 'a saved conversation');
});

test("the head keeps where the agent compacts, the last call's reasoning and counts, and the conversation's totals from the latest usage that gives them", () => {
  const head = (...usage) => vm.head(run([{ type: 'turnStart', turnId: 't1', at: T0 }, ...usage.map((u) => ({ type: 'usage', ...u }))]));
  const codex = { input: 21994, cacheRead: 21991, cacheWrite: 0, output: 40, contextUsed: 21994, contextWindow: 828400, reasoning: 30,
    totals: { input: 44303, cacheRead: 21991, cacheWrite: 0, output: 40, reasoning: 30, total: 44343 }, compactAt: 784800, compactSource: 'window' };
  const h = head(codex);
  assert.deepEqual([h.compactAt, h.compactSource, h.reasoning], [784800, 'window', 30]);
  assert.deepEqual(h.totals, { input: 44303, cacheRead: 21991, cacheWrite: 0, output: 40, reasoning: 30, total: 44343 });
  assert.deepEqual(h.lastCall, { input: 21994, cacheRead: 21991, cacheWrite: 0, output: 40 });
  assert.equal(h.contextBreakdown, 'Input: 21,994 tokens, 21,991 read from the cache\nOutput: 40 tokens', 'the breakdown means what it did');

  const plain = head({ input: 2, cacheRead: 21000, cacheWrite: 1500, output: 8, contextUsed: 22510 });
  assert.deepEqual([plain.compactAt, plain.compactSource, plain.reasoning, plain.totals, plain.lastCall], [null, '', null, null, null],
    'an agent that gives none of them, as Claude Code and OpenCode');
  const after = head(codex, { input: 3, cacheRead: 1100, output: 6, contextUsed: 1109, costUsd: 0.2 });
  assert.deepEqual([after.compactAt, after.reasoning, after.lastCall.input], [784800, 30, 21994], 'a usage without them leaves the last ones');
  const limited = head(codex, { ...codex, input: 0, contextUsed: 5000, compactAt: 400000, compactSource: 'limit', reasoning: 0, totals: undefined });
  assert.deepEqual([limited.compactAt, limited.compactSource, limited.reasoning, limited.totals.total, limited.lastCall.input], [400000, 'limit', 0, 44343, 0],
    'each figure from the latest event that has it');
  assert.equal(head({ ...codex, compactAt: 0, compactSource: 'odd' }).compactAt, null, 'no point without a count');
  assert.equal(head({ ...codex, compactSource: 'odd' }).compactSource, '', 'only the sources the contract names');
});

test('the ring takes the latest window the usage events report while the model list has none', () => {
  const model = { id: 'codex/gpt-6.2-sol', name: 'gpt-6.2-sol', contextWindow: 0 };
  const s = run([
    { type: 'turnStart', turnId: 't1', at: T0, modelId: 'codex/gpt-6.2-sol' },
    { type: 'usage', input: 10, output: 1, contextUsed: 20000, contextWindow: 258400 },
    { type: 'turnEnd', turnId: 't1', reason: 'endTurn', at: T0 + 1000 },
    { type: 'turnStart', turnId: 't2', at: T0 + 2000, modelId: 'codex/gpt-6.2-sol' },
    { type: 'usage', input: 10, output: 1, contextUsed: 47500, contextWindow: 475000 },
    { type: 'turnEnd', turnId: 't2', reason: 'endTurn', at: T0 + 3000 },
  ], { model });
  assert.equal(vm.head(s).contextWindow, 475000);
  assert.equal(vm.head(s).contextPct, 10);
  const figures = s.items.filter((i) => i.kind === 'figures');
  assert.deepEqual(figures.map((f) => f.contextWindow), [258400, 475000], 'each reply keeps the window of its own turn');
  const again = vm.reduce(s, { type: 'ui.model', model: { id: 'codex/gpt-6.2-sol', name: 'gpt-6.2-sol', contextWindow: 0 } }, T0 + 4000);
  assert.equal(vm.head(again).contextWindow, 475000, 'the same model named again without a window keeps it');
  const listed = vm.reduce(s, { type: 'ui.model', model: { id: 'codex/gpt-6.2-sol', name: 'gpt-6.2-sol', contextWindow: 448400 } }, T0 + 4000);
  assert.equal(vm.head(listed).contextWindow, 475000, 'the window the agent reported for this load stays over the one the list kept');
  const after = vm.reduce(listed, { type: 'usage', input: 1, output: 1, contextUsed: 1000, contextWindow: 258400 }, T0 + 5000);
  assert.equal(vm.head(after).contextWindow, 258400, 'and the next report replaces it');
});

test('a Codex reply\'s figures name its model with only the openai. taken off, and a turn under a second says 0s', () => {
  const figs = (engine, id, ms) => {
    let s = vm.reduce(vm.initialState(), { type: 'ui.agent', engine });
    s = vm.reduce(s, { type: 'turnStart', turnId: 't', at: 1000, modelId: id, effort: 'high' }, 1000);
    s = vm.reduce(s, { type: 'turnEnd', turnId: 't', reason: 'endTurn', at: 1000 + ms, durationMs: ms }, 1000 + ms);
    return s.items.find((i) => i.kind === 'figures');
  };
  const codex = figs('codex', 'openai.gpt-oss-120b-1:0', 400);
  assert.deepEqual([codex.model, codex.text, codex.showsDuration], ['gpt-oss-120b-1:0', '0s · gpt-oss-120b-1:0 high', true]);
  assert.equal(figs('codex', 'us.openai.gpt-6.1-sol', 3000).model, 'us.openai.gpt-6.1-sol', 'a geography in front is kept');
  assert.equal(figs('codex', 'gpt-6.1-sol', 3000).text, '3s · gpt-6.1-sol high');
  const other = figs('opencode', 'openai.gpt-oss-120b-1:0', 400);
  assert.deepEqual([other.model, other.text, other.showsDuration], ['gpt-oss-120b', 'gpt-oss-120b high', false], 'the others keep their names, and no 0s');
  assert.equal(figs('codex', 'gpt-6.1-sol', 0).showsDuration, false, 'no time at all says none');
});

test("a Codex reply's figures leave out the codex/ the engine puts before the model of a turn, as Claude Code's leave out claude/", () => {
  const turnOf = (id) => {
    let s = vm.reduce(vm.initialState(), { type: 'ui.agent', engine: 'codex' });
    s = vm.reduce(s, { type: 'turnStart', turnId: 't', at: 1000, modelId: id, effort: 'medium' }, 1000);
    s = vm.reduce(s, { type: 'toolCall', id: 'c1', name: 'shell', input: { command: 'ls' }, at: 1500 }, 1500);
    s = vm.reduce(s, { type: 'usage', input: 10, output: 5, contextUsed: 2000, contextWindow: 100000 }, 1600);
    return vm.reduce(s, { type: 'turnEnd', turnId: 't', reason: 'endTurn', at: 4000, durationMs: 3000 }, 4000);
  };
  const s = turnOf('codex/gpt-5.5');
  const fig = s.items.find((i) => i.kind === 'figures');
  assert.deepEqual([fig.model, fig.text], ['gpt-5.5', '3s · ctx 2% · gpt-5.5 medium']);
  const call = s.items.find((i) => i.kind === 'tool');
  assert.doesNotMatch(String(call.callFigures || ''), /codex\//, "a call's figures name the model the same way");
  assert.equal(turnOf('codex/openai.gpt-oss-120b-1:0').items.find((i) => i.kind === 'figures').model, 'gpt-oss-120b-1:0', 'then the openai. in front');
  assert.equal(vm.figureModel('codex/gpt-6.1-sol', 'codex'), 'gpt-6.1-sol');
});

test('a turn that failed with an error Codex offers to resume has resumable on its figures, for the page\'s Resume', () => {
  const end = (error, reason = 'error') => {
    let s = vm.reduce(vm.initialState(), { type: 'ui.agent', engine: 'codex' });
    s = vm.reduce(s, { type: 'turnStart', turnId: 't', at: 1000 }, 1000);
    s = vm.reduce(s, { type: 'turnEnd', turnId: 't', reason, at: 2000, ...(error ? { error } : {}) }, 2000);
    return s.items.find((i) => i.kind === 'figures');
  };
  assert.equal(end({ kind: 'provider', message: 'stream disconnected', resumable: true }).resumable, true);
  assert.equal('resumable' in end({ kind: 'provider', message: 'bad request' }), false, 'not for an error that cannot be resumed');
  assert.equal('resumable' in end({ kind: 'provider', message: 'x', resumable: 'yes' }), false, 'only for true');
  assert.equal('resumable' in end(null, 'aborted'), false, 'nor for a stopped turn, which the page tells by its reason');
});

test('the error of a turn the busy server failed is a notice of kind serverBusy, for the Retry under it on Codex\'s page', () => {
  const notice = (error) => {
    let s = vm.reduce(vm.initialState(), { type: 'ui.agent', engine: 'codex' });
    s = vm.reduce(s, { type: 'turnStart', turnId: 't', at: 1000 }, 1000);
    s = vm.reduce(s, { type: 'turnEnd', turnId: 't', reason: 'error', at: 2000, error }, 2000);
    return s.items.find((i) => i.kind === 'notice');
  };
  const busy = notice({ kind: 'provider', message: 'Selected model is at capacity', busy: true });
  assert.equal(busy.errorKind, 'serverBusy');
  assert.equal(busy.turnError, true, 'it keeps the actions of an error');
  assert.equal(busy.level, 'error');
  assert.equal('errorKind' in notice({ kind: 'provider', message: 'bad request' }), false, 'not for another error');
  assert.equal('errorKind' in notice({ kind: 'provider', message: 'x', busy: 'yes' }), false, 'only for true');
  assert.equal(notice({ kind: 'usageLimit', message: 'limit', busy: true }).errorKind, 'usageLimit', 'a usage limit stays one');
});

test('a new Codex conversation\'s first message shows as it is sent, and Codex\'s message takes its place', () => {
  let s = vm.reduce(vm.initialState(), { type: 'ui.agent', engine: 'codex' });
  s = vm.reduce(s, { type: 'ui.sending', text: 'Add a test' }, 1000);
  const rows = (x) => x.items.filter((i) => i.kind === 'user').map((i) => [i.text, !!i.sending]);
  assert.deepEqual(rows(s), [['Add a test', true]], 'at once, before Codex gives it back');
  s = vm.reduce(s, { type: 'userMessage', text: 'Add a test', at: 1300 }, 1300);
  s = vm.reduce(s, { type: 'turnStart', turnId: 't1', at: 1400 }, 1400);
  assert.deepEqual(rows(s), [['Add a test', false]], 'one row, Codex\'s');
  s = vm.reduce(s, { type: 'turnEnd', turnId: 't1', reason: 'endTurn', at: 2000 }, 2000);
  s = vm.reduce(s, { type: 'ui.sending', text: 'And another' }, 2100);
  assert.deepEqual(rows(s), [['Add a test', false]], 'a later message waits for Codex, as before');
  let c = vm.reduce(vm.initialState(), { type: 'ui.agent', engine: 'codex' });
  c = vm.reduce(c, { type: 'ui.sending', text: '/review' }, 1000);
  assert.deepEqual(rows(c), [], 'nor a command, which Codex gives back in other words');
  let o = vm.reduce(vm.initialState(), { type: 'ui.agent', engine: 'opencode' });
  o = vm.reduce(o, { type: 'ui.sending', text: 'Hi' }, 1000);
  assert.deepEqual(rows(o), [], 'OpenCode as before');
});

test('the head carries the thinking token estimate while the turn thinks without showing it, and drops it at null and at the turn\'s end', () => {
  const on = [{ type: 'turnStart', turnId: 't1', at: T0 }, { type: 'thinkingTokens', estimate: 0 }];
  assert.equal(vm.head(run(on)).thinkingTokens, 0);
  assert.equal(vm.head(run([...on, { type: 'thinkingTokens', estimate: 1234 }])).thinkingTokens, 1234);
  assert.equal(vm.head(run([...on, { type: 'thinkingTokens', estimate: 1234 }, { type: 'thinkingTokens', estimate: null }])).thinkingTokens, null);
  assert.equal(vm.head(run([...on, { type: 'thinkingTokens', estimate: 900 }, { type: 'turnEnd', turnId: 't1', reason: 'done' }])).thinkingTokens, null);
  assert.equal(vm.head(run([{ type: 'thinkingTokens', estimate: 5 }])).thinkingTokens, null, 'none outside a turn');
});

test('the working row writes the estimate as Claude Code\'s panel does', () => {
  const P = require('../../media/chat.js');
  assert.deepEqual([0, 5, 999, 1000, 1234, 12500].map(P.thinkingWords),
    ['thinking', 'thinking · 5 tokens', 'thinking · 999 tokens', 'thinking · 1k tokens', 'thinking · 1.2k tokens', 'thinking · 12.5k tokens']);
});

test('a thinking block without words gets its time on the turn\'s reasoning row, or a row of its own from 10 s on', () => {
  const start = { type: 'turnStart', turnId: 't1', at: T0 };
  let s = run([start, { type: 'reasoning', delta: 'Let me look.' }, { type: 'reasoning', delta: '', durationMs: 4000 }]);
  assert.deepEqual(kinds(s), ['reasoning']);
  assert.equal(s.items[0].durationMs, 4000, 'the row with words takes the time');
  s = run([start, { type: 'reasoning', delta: '', durationMs: 12000 }]);
  assert.deepEqual(kinds(s), ['reasoning']);
  assert.equal(s.items[0].text, '');
  assert.equal(s.items[0].durationMs, 12000);
  assert.deepEqual(kinds(run([start, { type: 'reasoning', delta: '', durationMs: 3000 }])), [], 'a short one is not drawn');
  assert.deepEqual(kinds(run([start, { type: 'reasoning', delta: '' }])), [], 'nor one without its time');
});

test("the head carries how long the running turn waited for the user and since when it waits, from the requests' own times", () => {
  const ask = (requestId, at) => ({ type: 'question', requestId, message: 'Which?', schema: { type: 'object', properties: {} }, at });
  const events = [
    { type: 'turnStart', turnId: 't1', at: T0 },
    { type: 'userMessage', text: 'go', at: T0 },
    ask('q1', T0 + 10000),
    { type: 'questionSettled', requestId: 'q1', action: 'accept', at: T0 + 70000 },
    { type: 'permission', requestId: 'p1', request: { tool: 'Bash' }, at: T0 + 80000 },
    { type: 'permission', requestId: 'p2', request: { tool: 'Bash' }, at: T0 + 85000 },
    { type: 'permissionSettled', requestId: 'p1', decision: 'allowOnce', at: T0 + 90000 },
    { type: 'permissionSettled', requestId: 'p2', decision: 'allowOnce', at: T0 + 95000 },
    ask('q2', T0 + 100000),
  ];
  const live = run(events);
  assert.deepEqual([vm.head(live).turnWaitedMs, vm.head(live).turnWaitingSince], [75000, T0 + 100000],
    'a minute on the first question, 15 s on two requests that overlapped, counted once; the second question waits since it was asked');
  /* A page drawn again much later, from the same events: the same figures, not the time it was drawn. */
  const again = vm.reduceAll(events, vm.initialState(), T0 + 3600000);
  assert.deepEqual([vm.head(again).turnWaitedMs, vm.head(again).turnWaitingSince], [75000, T0 + 100000]);
  const answered = vm.reduce(live, { type: 'questionSettled', requestId: 'q2', action: 'accept', at: T0 + 130000 });
  assert.deepEqual([vm.head(answered).turnWaitedMs, vm.head(answered).turnWaitingSince], [105000, null]);
  const ended = vm.reduce(answered, { type: 'turnEnd', turnId: 't1', reason: 'endTurn', at: T0 + 140000 });
  assert.deepEqual([vm.head(ended).turnWaitedMs, vm.head(ended).turnWaitingSince], [0, null], 'no turn, no waits');
});

test("an AskUserQuestion call of several questions keeps how many it asks, for Focus view's row", () => {
  const two = { questions: [{ question: 'A?', options: [] }, { question: 'B?', options: [] }] };
  const s = run([
    { type: 'turnStart', turnId: 't1', at: T0 },
    { type: 'toolCall', id: 'c1', name: 'AskUserQuestion', input: two },
    { type: 'toolCall', id: 'c2', name: 'AskUserQuestion', input: { questions: [{ question: 'C?', options: [] }] } },
  ]);
  const calls = s.items.filter((i) => i.kind === 'tool');
  assert.deepEqual(calls.map((c) => c.questionCount), [2, undefined]);
});

test("a Claude Code question's options keep the preview the model gave each, for the card to show", () => {
  const QA = require('../../../src/engines/claude/question-answer');
  const form = QA.questionForm({ questions: [{ question: 'Which layout?', header: 'Layout', options: [{ label: 'Table', description: 'Rows', preview: '| a | b |' }, { label: 'List' }] }] });
  assert.deepEqual(form.schema.properties.q0.oneOf.map((o) => o.preview), ['| a | b |', undefined], 'the form carries it beside the option\'s words');
  const s = run([{ type: 'turnStart', turnId: 't1', at: T0 }, { type: 'question', requestId: 'q1', message: form.message, schema: form.schema }]);
  const q = s.items.find((i) => i.kind === 'question');
  assert.deepEqual(q.fields[0].options.map((o) => o.preview), ['| a | b |', undefined]);
});
