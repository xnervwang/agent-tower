// BSD 3-Clause License
// Copyright (c) 2026-2027, Xnerv Wang
// All rights reserved.

'use strict';
const test = require('node:test');
const assert = require('node:assert');
const { withModelChoice } = require('../../src/host/model-choice');

function inner() {
  const listeners = new Set();
  return {
    id: 'ses_1', cwd: '/w', title: 'T', status: 'idle', waitingTool: '', lastUserAt: 1, lastReplyAt: 2,
    sent: [], models: [], aborted: 0, disposed: 0, answered: [], current: 'opencode/default',
    on(fn) { listeners.add(fn); return () => listeners.delete(fn); },
    fire(ev) { for (const fn of [...listeners]) fn(ev); },
    send(text) { this.sent.push(text); return Promise.resolve('turn over'); },
    setModel(m) { this.models.push(m); this.current = m.id; return Promise.resolve(); },
    getModel() { return this.current; },
    abort() { this.aborted++; },
    respondPermission(id, d) { this.answered.push([id, d]); return true; },
    history: async () => [{ type: 'userMessage', text: 'x' }],
    dispose() { this.disposed++; },
    count: () => listeners.size,
  };
}

const GROK = { id: 'amazon-bedrock/us.xai.grok-4.7', providerId: 'amazon-bedrock' };

test("a new conversation's first message waits until the user picks a model, and a ui.model event tells the page", async () => {
  const c = inner();
  const told = [];
  let asked = 0;
  const f = withModelChoice(c, { needsChoice: true, choose: async () => { asked++; return GROK; }, tell: (t) => told.push(t) });
  const events = [];
  f.on((e) => events.push(e));
  assert.strictEqual(f.modelName, 'opencode/default');
  assert.strictEqual(await f.send('hi'), 'turn over');
  await f.send('again');
  assert.strictEqual(asked, 1);
  assert.deepStrictEqual(c.models, [GROK]);
  assert.deepStrictEqual(c.sent, ['hi', 'again']);
  assert.deepStrictEqual(events, [{ type: 'ui.model', model: GROK }]);
  assert.strictEqual(f.modelName, 'amazon-bedrock/us.xai.grok-4.7');
  c.fire({ type: 'text', delta: 'x' });
  assert.deepStrictEqual(events.at(-1), { type: 'text', delta: 'x' });
  assert.deepStrictEqual(told, []);
});

test('a dismissed picker or a failed list sends nothing and says why', async () => {
  const c = inner();
  const told = [];
  const f = withModelChoice(c, { needsChoice: true, choose: async () => null, tell: (t) => told.push(t) });
  /* null, a message not taken: the page puts its words back in the box, and one handed on is not counted as delivered
     (src/delivery-receipt.js). */
  assert.strictEqual(await f.send('hi'), null);
  assert.strictEqual(f.needsChoice, true, 'it asks again next time');
  const broken = withModelChoice(inner(), { needsChoice: true, choose: async () => { throw new Error('expired token'); }, tell: (t) => told.push(t) });
  assert.strictEqual(await broken.send('hi'), null);
  assert.deepStrictEqual(c.sent, []);
  assert.deepStrictEqual(told, ["Couldn't send the message: choose a model first.", "Couldn't send the message: listing the models failed (expired token)."]);
});

test('a saved conversation, or a model picked in the page, needs no question', async () => {
  const c = inner();
  const f = withModelChoice(c, { needsChoice: false, choose: async () => { throw new Error('must not ask'); }, tell() {} });
  await f.send('hi');
  assert.deepStrictEqual(c.sent, ['hi']);
  const d = inner();
  const g = withModelChoice(d, { needsChoice: true, choose: async () => { throw new Error('must not ask'); }, tell() {} });
  await g.setModel(GROK);
  await g.send('go');
  assert.deepStrictEqual(d.sent, ['go']);
});

test('the rest passes through', async () => {
  const c = inner();
  const f = withModelChoice(c, { needsChoice: false, choose: async () => null, tell() {} });
  assert.deepStrictEqual([f.id, f.cwd, f.title, f.status, f.lastUserAt, f.lastReplyAt], ['ses_1', '/w', 'T', 'idle', 1, 2]);
  assert.deepStrictEqual(await f.history(), [{ type: 'userMessage', text: 'x' }]);
  f.respond('p1', 'deny');
  f.respondPermission('p2', 'allowSession');
  assert.deepStrictEqual(c.answered, [['p1', 'deny'], ['p2', 'allowSession']]);
  f.abort();
  assert.strictEqual(f.getModel(), 'opencode/default');
  const off = f.on(() => {});
  off.dispose();
  f.dispose();
  assert.strictEqual(c.aborted, 1);
  assert.strictEqual(c.disposed, 1);
  assert.strictEqual(c.count(), 0, 'unsubscribed from the session');
});

test("the information box rows and whether it runs unasked come from the agent's conversation, and are empty or unknown without them", async () => {
  const c = Object.assign(inner(), { info: async () => [{ label: 'Process', value: 'pid 7' }], runsUnasked: () => false });
  const f = withModelChoice(c, { needsChoice: false, choose: async () => null, tell() {} });
  assert.deepStrictEqual([await f.info(), f.runsUnasked()], [[{ label: 'Process', value: 'pid 7' }], false]);
  const g = withModelChoice(inner(), { needsChoice: false, choose: async () => null, tell() {} });
  assert.deepStrictEqual([typeof g.info, g.runsUnasked()], ['undefined', undefined]);
});

test("the conversation's last activity and creation time come from the agent's conversation", () => {
  const c = Object.assign(inner(), { lastActiveAt: 1234, createdAt: 99 });
  const f = withModelChoice(c, { needsChoice: false, choose: async () => null, tell() {} });
  assert.deepStrictEqual([f.lastActiveAt, f.createdAt], [1234, 99]);
});

test('a Deny passes its words on, and moving a call to the background and the context use pass through', async () => {
  const c = Object.assign(inner(), { runInBackground: async (id) => `moved ${id}`, contextUsage: async (o) => ({ estimate: !!(o && o.estimate) }) });
  c.respondPermission = function (id, d, words) { this.answered.push(words === undefined ? [id, d] : [id, d, words]); return true; };
  const f = withModelChoice(c, { needsChoice: false, choose: async () => null, tell() {} });
  f.respondPermission('p1', 'deny', { message: 'Use yarn test instead.' });
  f.respondPermission('p2', 'deny');
  assert.deepStrictEqual(c.answered, [['p1', 'deny', 'Use yarn test instead.'], ['p2', 'deny']], 'the page\'s { message } reaches the conversation as the string');
  assert.deepStrictEqual([await f.runInBackground('t1'), await f.contextUsage({ estimate: true })], ['moved t1', { estimate: true }]);
  const g = withModelChoice(inner(), { needsChoice: false, choose: async () => null, tell() {} });
  assert.equal(await g.runInBackground('t1'), 'notFound');
  assert.equal(g.contextUsage, undefined, 'an agent with no contextUsage gets none, so the panel does not offer the breakdown');
});

test('stopping what the conversation left running passes through where its engine\'s conversation can, and is absent where it cannot', async () => {
  const c = Object.assign(inner(), { stopBackground: async (id) => ({ ok: id === 'b1', said: id === 'b1' ? '' : 'It has already ended.' }) });
  const f = withModelChoice(c, { needsChoice: false, choose: async () => null, tell() {} });
  const g = withModelChoice(inner(), { needsChoice: false, choose: async () => null, tell() {} });
  assert.deepStrictEqual([await f.stopBackground('b1'), await f.stopBackground('b2'), typeof g.stopBackground],
    [{ ok: true, said: '' }, { ok: false, said: 'It has already ended.' }, 'undefined']);
});

test("a Codex conversation's agent map reaches its goal, its detached commands and its wake-up through the facade", async () => {
  let heard = 0;
  const c = Object.assign(inner(), {
    goal: () => ({ status: 'active', objective: 'Ship it' }),
    onGoal: (fn) => { fn(); heard++; return { dispose() {} }; },
    detached: () => [{ pid: 42, command: 'sleep 9', startedAt: 1 }],
    stopDetached: async (w) => ({ ok: w.pid === 42, said: '' }),
    removeWakeup: async () => true,
    subagents: async () => [{ id: 'thr_child', title: 'Boyle', dot: 'stopped' }],
  });
  const f = withModelChoice(c, { needsChoice: false });
  assert.deepStrictEqual([f.goal().objective, f.detached()[0].pid, (await f.stopDetached({ pid: 42 })).ok, await f.removeWakeup()], ['Ship it', 42, true, true]);
  assert.deepStrictEqual((await f.subagents()).map((x) => x.title), ['Boyle'], 'and its sub-agents, for their cards');
  f.onGoal(() => {});
  assert.equal(heard, 1);
  const g = withModelChoice(inner(), { needsChoice: false });
  assert.deepStrictEqual(['goal', 'onGoal', 'detached', 'stopDetached', 'removeWakeup', 'subagents'].map((n) => typeof g[n]),
    ['undefined', 'undefined', 'undefined', 'undefined', 'undefined', 'undefined'], 'absent where the engine has none');
});

test("an OpenCode conversation's stopping one subagent reaches the agent map through the facade", async () => {
  const c = Object.assign(inner(), { stopsSubagents: () => true, stopSubagent: async (id) => ({ ok: id === 'ses_child', said: '' }) });
  const f = withModelChoice(c, { needsChoice: false });
  assert.deepStrictEqual([f.stopsSubagents(), (await f.stopSubagent('ses_child')).ok], [true, true]);
  const g = withModelChoice(inner(), { needsChoice: false });
  assert.deepStrictEqual([typeof g.stopsSubagents, typeof g.stopSubagent], ['undefined', 'undefined'], 'absent where the engine has none');
});

test("a Codex conversation's queue, Edit message, goal changes, and a sub-agent's parent and read-only words reach the page through the facade", async () => {
  const names = ['queued', 'unqueue', 'editQueued', 'steerQueued', 'resumeQueue', 'clearQueue', 'editMessage', 'setGoal', 'pauseGoal', 'resumeGoal', 'clearGoal', 'parent', 'readOnly'];
  const c = Object.assign(inner(), Object.fromEntries(names.map((n) => [n, (...a) => [n, ...a]])));
  const f = withModelChoice(c, { needsChoice: false });
  assert.deepStrictEqual(names.map((n) => f[n]('x')), names.map((n) => [n, 'x']));
  const g = withModelChoice(inner(), { needsChoice: false });
  assert.deepStrictEqual(names.map((n) => typeof g[n]), names.map(() => 'undefined'), 'absent where the engine has none');
});

test('the buttons of the messages an agent holds reach it through the facade: take back, send them all now, send one alone, and Codex\'s new order', async () => {
  const names = ['takeBack', 'sendNow', 'sendOne', 'queueActions', 'reorderQueued'];
  const c = Object.assign(inner(), Object.fromEntries(names.map((n) => [n, (...a) => [n, ...a]])));
  const f = withModelChoice(c, { needsChoice: false });
  assert.deepStrictEqual(names.map((n) => f[n]('x')), names.map((n) => [n, 'x']));
  const g = withModelChoice(inner(), { needsChoice: false });
  assert.deepStrictEqual(names.map((n) => typeof g[n]), names.map(() => 'undefined'), 'absent where the engine has none');
});

test('a conversation asks for a model before its first message while its history has no turn, whatever else it holds', () => {
  const { hadTurn } = require('../../src/host/model-choice');
  const index = require('fs').readFileSync(require('path').join(__dirname, '..', '..', 'index.js'), 'utf8');
  assert.strictEqual(hadTurn([]), false);
  assert.strictEqual(hadTurn([{ type: 'options', options: [] }, { type: 'ui.model', model: { id: 'amazon-bedrock/x' } }, { type: 'title', title: 'New' }]), false,
    'its options, its model and its title are no turn');
  assert.strictEqual(hadTurn([{ type: 'turnStart', turnId: 't1', at: 1 }]), true);
  assert.strictEqual(hadTurn([{ type: 'userMessage', text: 'hi', at: 1 }]), true);
  assert.ok(index.includes("const fresh = inner.engine === 'opencode' && !hadTurn(events);") && index.includes('needsChoice: fresh && !models.startListed(),'),
    'the chat host asks by it while OpenCode lists neither the model set for new OpenCode conversations nor the one used last');
  assert.ok(index.includes("choose: () => models.pick(undefined, { agent: 'opencode', firstMessage: true }),"), "and its picker lists OpenCode's models alone");
});
