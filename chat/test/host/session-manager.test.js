// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
const test = require('node:test');
const assert = require('node:assert');
const fs = require('fs');
const os = require('os');
const path = require('path');
const { EventEmitter } = require('events');
const { createLocks } = require('../../src/host/locks');
const { createSessionManager, subscribe, historyFrom, validId } = require('../../src/host/session-manager');
const line = require('../../../src/message-line');

const A = '3f2b6c1e-0000-4000-8000-00000000000a';
const B = '3f2b6c1e-0000-4000-8000-00000000000b';

/* A conversation with on(fn), driven by the test through fire(event). */
function fakeConversation() {
  const listeners = new Set();
  return {
    sent: [], aborted: 0, disposed: 0,
    on(fn) { listeners.add(fn); return { dispose: () => listeners.delete(fn) }; },
    fire(ev) { for (const fn of [...listeners]) fn(ev); },
    send(text) { this.sent.push(text); return Promise.resolve(); },
    abort() { this.aborted++; },
    dispose() { this.disposed++; },
  };
}

function setup({ infos = {}, looking = false, alive = () => true, pid = 1000, withLocks = true, goesOn, hosted, unshownMs } = {}) {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'na-sm-'));
  const locks = createLocks({ dir, pid, alive });
  const made = [];
  const interrupted = [];
  const unsent = [];
  const manager = createSessionManager({
    locks: withLocks ? locks : undefined,
    info: async (id, conv) => { conv.askedFor = id; return id in infos ? infos[id] : { id, cwd: '/work/folder', status: 'idle' }; },
    makeConversation: async ({ id }) => { const c = fakeConversation(); c.id = id; made.push(c); return c; },
    isLooking: () => looking,
    keepInterrupted: (id) => interrupted.push(id),
    keepUnsent: (id, items) => unsent.push([id, items]),
    goesOn,
    hosted,
    unshownMs,
    now: () => 5000,
  });
  const changes = [];
  manager.onDidChange((e) => changes.push(e.sessionId));
  return { manager, locks, made, changes, interrupted, unsent, dir };
}

test("opens a conversation with the backend's folder and state", async () => {
  const { manager, made, changes } = setup();
  const r = await manager.open(A);
  assert.strictEqual(r.ok, true);
  assert.strictEqual(made.length, 1);
  assert.strictEqual(manager.snapshot(A).cwd, '/work/folder');
  assert.strictEqual(made[0].askedFor, A, 'the info is read with the conversation at hand');
  assert.deepStrictEqual(manager.list(), [{ sessionId: A, title: 'New conversation', named: false, cwd: '/work/folder', activity: 'stopped', unseen: false,
    lastActiveAt: 5000, running: true, lastUserAt: 0, lastReplyAt: 0, background: [], detached: 0 }]);
  assert.deepStrictEqual(changes, [A]);
});

test('a saved conversation keeps its folder, title, times and state', async () => {
  const { manager } = setup({ infos: { [A]: { id: A, cwd: '/other', title: 'Fix the build', lastUserAt: 10, lastReplyAt: 20, lastActiveAt: 30, status: 'waiting', waitingFor: { tool: 'bash' } },
    [B]: { id: B, cwd: '/w', status: 'working', createdAt: '2026-11-24T00:00:00.000Z' } } });
  await manager.open(A);
  const s = manager.snapshot(A);
  assert.strictEqual(s.cwd, '/other');
  assert.strictEqual(s.title, 'Fix the build');
  assert.strictEqual(s.lastUserAt, 10);
  assert.strictEqual(s.lastReplyAt, 20);
  assert.strictEqual(s.lastActiveAt, 30);
  assert.strictEqual(s.activity, 'waiting');
  assert.deepStrictEqual(s.waitingFor, { kind: 'permission', tool: 'bash' });
  await manager.open(B);
  assert.strictEqual(manager.snapshot(B).activity, 'working');
  assert.strictEqual(manager.snapshot(B).lastActiveAt, Date.parse('2026-11-24T00:00:00.000Z'), 'date strings are read too');
});

test('a session the backend does not know is not opened', async () => {
  const { manager, locks, made } = setup({ infos: { [A]: null } });
  const r = await manager.open(A);
  assert.strictEqual(r.ok, false);
  assert.match(r.error, /no such conversation/);
  assert.deepStrictEqual(locks.held(), []);
  assert.strictEqual(made[0].disposed, 1, 'the half-opened conversation is let go');
});

test("without an info function the conversation's own fields are read", async () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'na-sm-'));
  const manager = createSessionManager({ locks: createLocks({ dir, pid: 1000 }),
    makeConversation: async ({ id }) => Object.assign(fakeConversation(), { id, cwd: '/proj', title: 'From OpenCode', status: 'waiting', waitingTool: 'bash', lastUserAt: 7, lastReplyAt: 8 }) });
  await manager.open(A);
  const s = manager.snapshot(A);
  assert.deepStrictEqual([s.cwd, s.title, s.activity, s.waitingFor.tool, s.lastUserAt, s.lastReplyAt], ['/proj', 'From OpenCode', 'waiting', 'bash', 7, 8]);
});

test('update() brings titles and newer times from a backend list, for open conversations only', async () => {
  const { manager, changes } = setup();
  await manager.open(A);
  changes.length = 0;
  manager.update([{ id: A, title: 'From the server', lastReplyAt: 9000 }, { id: B, title: 'not open' }, null]);
  assert.strictEqual(manager.snapshot(A).title, 'From the server');
  assert.strictEqual(manager.snapshot(A).lastReplyAt, 9000);
  manager.update([{ id: A, title: '', lastReplyAt: 10 }]);
  assert.strictEqual(manager.snapshot(A).title, 'From the server');
  assert.strictEqual(manager.snapshot(A).lastReplyAt, 9000, 'an older time does not win');
  assert.deepStrictEqual(changes, [A]);
  assert.strictEqual(manager.snapshot(B), null);
});

test('without locks a conversation opens all the same', async () => {
  const { manager } = setup({ withLocks: false });
  assert.strictEqual((await manager.open(A)).ok, true);
  manager.disposeAll();
  assert.deepStrictEqual(manager.ids(), []);
});

test('historyFrom gives the events that come after the history answered, in their order, until they are taken', async () => {
  const c = fakeConversation();
  c.history = async () => [{ type: 'text', delta: 'w1' }];
  const h = await historyFrom(c);
  c.fire({ type: 'text', delta: ' w2' });
  await new Promise((r) => setImmediate(r));
  c.fire({ type: 'text', delta: ' w3' });
  assert.deepStrictEqual(h.events, [{ type: 'text', delta: 'w1' }]);
  assert.deepStrictEqual(h.took(), [{ type: 'text', delta: ' w2' }, { type: 'text', delta: ' w3' }]);
  c.fire({ type: 'text', delta: ' w4' });
  assert.deepStrictEqual(h.took(), [], 'and none once they were taken');
});

test('historyFrom also gives the events that come while history() reads, less a tool call the history has already', async () => {
  const c = fakeConversation();
  const call = { type: 'toolCall', id: 'call_1', name: 'shell', input: { command: 'ls' }, at: 1 };
  const running = { type: 'background', id: 'call_7', kind: 'shell', title: 'sleep 600', status: 'running', at: 2 };
  c.history = async () => { c.fire(running); c.fire(call); await new Promise((r) => setImmediate(r)); return [call]; };
  const h = await historyFrom(c);
  c.fire({ type: 'text', delta: 'later' });
  assert.deepStrictEqual(h.events, [call]);
  assert.deepStrictEqual(h.took(), [running, { type: 'text', delta: 'later' }], 'the running command comes, in its order, and the tool call only once, in the history');
});

test('events that come while the info of a conversation being opened is read are taken, in their order', async () => {
  const made = [];
  const manager = createSessionManager({
    info: async (id, conv) => {
      conv.fire({ type: 'userMessage', text: 'Stream something', at: 100 });
      conv.fire({ type: 'turnStart', turnId: 't1', at: 101 });
      await new Promise((r) => setImmediate(r));
      conv.fire({ type: 'text', delta: 'one' });
      return { id, cwd: '/work/folder', status: 'idle' };
    },
    makeConversation: async ({ id }) => { const c = fakeConversation(); c.id = id; made.push(c); return c; },
    isLooking: () => false,
    now: () => 5000,
  });
  const r = await manager.open(A);
  assert.strictEqual(r.ok, true);
  made[0].fire({ type: 'text', delta: ' two' });
  const s = manager.snapshot(A);
  assert.deepStrictEqual([s.activity, s.lastUserAt, s.title], ['working', 100, 'Stream something'], 'the turn the conversation started meanwhile is under way');
  made[0].fire({ type: 'turnEnd', turnId: 't1', reason: 'endTurn', at: 200 });
  assert.deepStrictEqual([manager.snapshot(A).activity, manager.snapshot(A).lastReplyAt], ['stopped', 200]);
});

test('a turn sets the activity to working, a permission request to waiting with its tool, and a reply nobody has looked at is unseen', async () => {
  const { manager, made } = setup();
  await manager.open(A);
  const c = made[0];
  c.fire({ type: 'userMessage', text: 'List the files\nplease', at: 100 });
  c.fire({ type: 'turnStart', turnId: 't1', at: 101 });
  assert.strictEqual(manager.snapshot(A).activity, 'working');
  assert.strictEqual(manager.snapshot(A).lastUserAt, 100);
  assert.strictEqual(manager.snapshot(A).title, 'List the files', 'the first line of the first message stands in for a title');
  c.fire({ type: 'permission', requestId: 'p1', request: { kind: 'command', tool: 'bash', summary: 'ls' } });
  assert.strictEqual(manager.snapshot(A).activity, 'waiting');
  assert.deepStrictEqual(manager.snapshot(A).waitingFor, { kind: 'permission', tool: 'bash' });
  c.fire({ type: 'permissionSettled', requestId: 'p1', decision: 'allowOnce' });
  assert.strictEqual(manager.snapshot(A).activity, 'working');
  assert.strictEqual(manager.snapshot(A).waitingFor, undefined);
  c.fire({ type: 'text', delta: 'Here' });
  c.fire({ type: 'title', title: 'Listing files' });
  c.fire({ type: 'turnEnd', turnId: 't1', reason: 'endTurn', at: 200 });
  const s = manager.snapshot(A);
  assert.strictEqual(s.activity, 'stopped');
  assert.strictEqual(s.lastReplyAt, 200);
  assert.strictEqual(s.unseen, true);
  assert.strictEqual(s.title, 'Listing files');
  manager.seen(A);
  assert.strictEqual(manager.snapshot(A).unseen, false);
});

test('the snapshot gives the model the next message goes to before any message, and picking one in the tab changes it but not lastActiveAt', async () => {
  const { manager, made, changes } = setup({ infos: { [A]: { id: A, cwd: '/w', status: 'idle', lastActiveAt: 1234 } } });
  await manager.open(A);
  const c = made[0];
  assert.strictEqual('model' in manager.snapshot(A), false, 'no model when the conversation object has none');
  c.modelName = 'amazon-bedrock/x.grok';
  assert.strictEqual(manager.snapshot(A).model, 'amazon-bedrock/x.grok', 'read from the conversation each time, before any message');
  changes.length = 0;
  c.modelName = 'amazon-bedrock/moonshot.kimi';
  c.fire({ type: 'ui.model', model: { id: 'amazon-bedrock/moonshot.kimi' } });
  assert.deepStrictEqual(changes, [A], 'picking a model fires a change of the snapshot');
  assert.strictEqual(manager.snapshot(A).model, 'amazon-bedrock/moonshot.kimi');
  assert.strictEqual(manager.snapshot(A).lastActiveAt, 1234);
  Object.defineProperty(c, 'modelName', { get() { throw new Error('gone'); }, configurable: true });
  assert.strictEqual('model' in manager.snapshot(A), false, 'no model when reading it throws');
});

test('a changed model list is not activity of the conversation', async () => {
  const { manager, made, changes } = setup({ infos: { [A]: { id: A, cwd: '/w', status: 'idle', lastActiveAt: 1234 } } });
  await manager.open(A);
  changes.length = 0;
  made[0].fire({ type: 'modelsChanged' });
  assert.strictEqual(manager.snapshot(A).lastActiveAt, 1234);
  assert.deepStrictEqual(changes, []);
});

test('a conversation\'s own rows count as activity, but a row the engine withdraws does not', async () => {
  const { manager, made } = setup({ infos: { [A]: { id: A, cwd: '/w', status: 'idle', lastActiveAt: 1234 } } });
  await manager.open(A);
  const row = { type: 'other', kind: 'autoReviewNudge', id: 'autoReviewNudge:a:2000', title: 'Want fewer approval prompts?', status: 'done' };
  made[0].fire({ ...row, at: 2000 });
  assert.strictEqual(manager.snapshot(A).lastActiveAt, 2000);
  /* Choosing Keep manual approvals in another conversation's page withdraws this one's suggestion. */
  made[0].fire({ ...row, withdrawn: true, at: 9000 });
  assert.strictEqual(manager.snapshot(A).lastActiveAt, 2000, 'withdrawing the row keeps its time, so the conversation does not move up the lists');
});

test("opening an old conversation is not activity: what its record brings leaves its time, its words and any event of a turn do not", async () => {
  const { manager, made } = setup({ infos: { [A]: { id: A, cwd: '/w', status: 'idle', lastActiveAt: 1234 } } });
  await manager.open(A);
  const c = made[0];
  /* What Claude Code's engine sends as an old conversation opens: the prompt cache and the changed files read from its
     record, and a usage of zeros once the model's window is known; Codex's and OpenCode's goal or notice the same. */
  for (const ev of [{ type: 'promptCache', at: 0 }, { type: 'sessionChanges', files: [] }, { type: 'usage', inputTokens: 0, outputTokens: 0 },
    { type: 'goal', goal: null }, { type: 'notice', text: 'x' }]) c.fire(ev);
  assert.strictEqual(manager.snapshot(A).lastActiveAt, 1234, 'the time of its last message stays');
  c.fire({ type: 'text', delta: 'hi', at: 4000 });
  assert.strictEqual(manager.snapshot(A).lastActiveAt, 4000, 'its words are activity, at their time');
  c.fire({ type: 'turnStart', turnId: 't1', at: 4500 });
  c.fire({ type: 'usage', inputTokens: 10, outputTokens: 2 });
  assert.strictEqual(manager.snapshot(A).lastActiveAt, 5000, 'any event while a turn runs is, at once');
});

test('every turn counts as the user\'s, including one OpenCode begins on its own when background work ends', async () => {
  const { manager, made } = setup();
  await manager.open(A);
  const c = made[0];
  c.fire({ type: 'turnStart', turnId: 't1', at: 10, unsolicited: true });
  c.fire({ type: 'turnEnd', turnId: 't1', reason: 'endTurn', at: 20 });
  assert.strictEqual('lastTurnByUser' in manager.snapshot(A), false, 'the snapshot of a turn that started when a subagent or a background shell ended has no lastTurnByUser');
  assert.strictEqual(manager.snapshot(A).unseen, true, 'and its reply counts as unread');
  c.fire({ type: 'turnStart', turnId: 't2', at: 30, unsolicited: true });
  c.fire({ type: 'userMessage', text: 'Work plan reminder', synthetic: true, at: 31 });
  c.fire({ type: 'turnEnd', turnId: 't2', reason: 'endTurn', at: 40 });
  assert.strictEqual('lastTurnByUser' in manager.snapshot(A), false, 'nor does one in which only a plugin added text');
});

test("a synthetic user message (text a plugin added) sets neither the time of the user's last message nor the title", async () => {
  const { manager, made } = setup();
  await manager.open(A);
  made[0].fire({ type: 'userMessage', text: 'Work plan reminder', synthetic: true, at: 77 });
  assert.strictEqual(manager.snapshot(A).lastUserAt, 0);
  assert.strictEqual(manager.snapshot(A).title, 'New conversation');
});

test("a supervisor's message takes its title from the line after the one naming the supervisor", async () => {
  const { manager, made } = setup();
  await manager.open(A);
  made[0].fire({ type: 'userMessage', text: 'Sent by the supervisor "Build lead" (3f2b6c1e-0000-4000-8000-0000000000cc) for the user:\nCheck the nightly build\nthen report', at: 50 });
  assert.strictEqual(manager.snapshot(A).title, 'Check the nightly build');
  assert.strictEqual(manager.snapshot(A).lastUserAt, 50, "it still counts as the user's message");
});

test('two permission requests: waiting until both are settled', async () => {
  const { manager, made } = setup();
  await manager.open(A);
  const c = made[0];
  c.fire({ type: 'turnStart', turnId: 't', at: 1 });
  c.fire({ type: 'permission', requestId: 'p1', request: { tool: 'edit_file' } });
  c.fire({ type: 'permission', requestId: 'p2', request: { tool: 'bash' } });
  c.fire({ type: 'permissionSettled', requestId: 'p2', decision: 'deny' });
  assert.deepStrictEqual(manager.snapshot(A).waitingFor, { kind: 'permission', tool: 'edit_file' });
  c.fire({ type: 'permissionSettled', requestId: 'p1', decision: 'deny' });
  assert.strictEqual(manager.snapshot(A).activity, 'working');
});

test('a request that carries a plan waits for the plan to be reviewed, and a saved wait keeps its kind', async () => {
  const { manager, made } = setup({ infos: { [B]: { id: B, cwd: '/w', status: 'waiting', waitingFor: { kind: 'plan' } } } });
  await manager.open(A);
  const c = made[0];
  c.fire({ type: 'turnStart', turnId: 't', at: 1 });
  c.fire({ type: 'permission', requestId: 'p1', request: { kind: 'other', tool: 'ExitPlanMode', summary: 'Accept this plan?', plan: '# Plan' } });
  assert.deepStrictEqual(manager.snapshot(A).waitingFor, { kind: 'plan' });
  c.fire({ type: 'permission', requestId: 'p2', request: { tool: 'bash' } });
  c.fire({ type: 'permissionSettled', requestId: 'p2', decision: 'deny' });
  assert.deepStrictEqual(manager.snapshot(A).waitingFor, { kind: 'plan' }, 'once the later request is answered, the plan is what it waits for again');
  await manager.open(B);
  assert.deepStrictEqual(manager.snapshot(B).waitingFor, { kind: 'plan' });
});

test('a reply the user is looking at and an aborted turn do not mark the conversation unseen', async () => {
  const looking = setup({ looking: true });
  await looking.manager.open(A);
  looking.made[0].fire({ type: 'turnEnd', reason: 'endTurn', at: 9 });
  assert.strictEqual(looking.manager.snapshot(A).unseen, false);

  const away = setup();
  await away.manager.open(A);
  away.made[0].fire({ type: 'turnEnd', reason: 'aborted', at: 9 });
  assert.strictEqual(away.manager.snapshot(A).unseen, false);
  assert.strictEqual(away.manager.snapshot(A).lastReplyAt, 0);
});

test('a reply that lands while the user looks at its page counts as viewed then, which a later reading of the row keeps', async () => {
  const looking = setup({ looking: true });
  await looking.manager.open(A);
  looking.made[0].fire({ type: 'turnEnd', reason: 'endTurn', at: 9 });
  const seen = looking.manager.snapshot(A);
  assert.strictEqual(seen.lastReplyAt, 9);
  assert.strictEqual(seen.viewedAt, 5000, 'viewed when the window learned of the reply, no earlier than the reply');
  assert.ok(seen.viewedAt >= seen.lastReplyAt);

  const away = setup();
  await away.manager.open(A);
  away.made[0].fire({ type: 'turnEnd', reason: 'endTurn', at: 9 });
  assert.strictEqual(away.manager.snapshot(A).unseen, true);
  assert.strictEqual(away.manager.snapshot(A).viewedAt, undefined, 'one nobody looked at is not viewed');
});

test('a conversation another live window runs is not opened here', async () => {
  const { dir } = setup();
  const elsewhere = createLocks({ dir, pid: 4242, alive: () => true });
  elsewhere.acquire(A);
  const manager = createSessionManager({ locks: createLocks({ dir, pid: 1000, alive: () => true }),
    makeConversation: () => { throw new Error('must not be made'); } });
  assert.deepStrictEqual(await manager.open(A), { ok: false, pid: 4242, error: '' });
  assert.strictEqual(manager.has(A), false);
});

test('opening twice at once makes one conversation', async () => {
  const { manager, made } = setup();
  const [r1, r2] = await Promise.all([manager.open(A), manager.open(A)]);
  assert.strictEqual(made.length, 1);
  assert.strictEqual(r1.entry, r2.entry);
});

test('the last panel closing stops a running turn, lets the conversation go and frees its lock', async () => {
  const { manager, made, locks } = setup();
  await manager.open(A);
  made[0].fire({ type: 'turnStart', at: 1 });
  const p1 = {}, p2 = {};
  manager.attach(A, p1);
  manager.attach(A, p2);
  assert.strictEqual(manager.panelOf(A), p2);
  manager.detach(A, p2);
  assert.strictEqual(manager.has(A), true);
  manager.detach(A, p1);
  assert.strictEqual(manager.has(A), false);
  assert.strictEqual(made[0].aborted, 1);
  assert.strictEqual(made[0].disposed, 1);
  assert.ok(!fs.existsSync(locks.file(A)));
  made[0].fire({ type: 'turnStart', at: 1 });
  assert.strictEqual(manager.snapshot(A), null, 'events after closing change nothing');
});

test('where the conversation goes on without a page, the last panel closing lets it go here and leaves its turn running', async () => {
  const asked = [];
  const { manager, made, locks, interrupted } = setup({ goesOn: (id) => { asked.push(id); return true; } });
  await manager.open(A);
  made[0].fire({ type: 'turnStart', at: 1 });
  const p1 = {}, p2 = {};
  manager.attach(A, p1);
  manager.attach(A, p2);
  manager.detach(A, p2);
  assert.deepStrictEqual(asked, [], 'a panel left keeps the conversation here without asking');
  manager.detach(A, p1);
  assert.deepStrictEqual(asked, [A]);
  assert.strictEqual(manager.has(A), false, 'this window lets go of it');
  assert.strictEqual(made[0].aborted, 0, 'the running turn is not stopped');
  assert.strictEqual(made[0].disposed, 1);
  assert.ok(!fs.existsSync(locks.file(A)), 'its lock is freed, so that it can open again');
  assert.deepStrictEqual(interrupted, [], 'nothing is recorded as interrupted');
});

test('a goesOn that answers false or throws keeps the stop on closing the last panel', async () => {
  for (const goesOn of [() => false, () => { throw new Error('gone'); }, () => 'yes']) {
    const { manager, made } = setup({ goesOn });
    await manager.open(A);
    made[0].fire({ type: 'turnStart', at: 1 });
    const p = {};
    manager.attach(A, p);
    manager.detach(A, p);
    assert.strictEqual(made[0].aborted, 1);
    assert.strictEqual(manager.has(A), false);
  }
});

test("a Claude Code question waiting as the last panel closes: with no host the turn is left to the program's stop, in the host it is stopped", async () => {
  /* goesOn false in the host is a temporary conversation: letting go of it here leaves its program and its question
     waiting there, so only stopping the turn ends the wait. */
  for (const [hosted, aborted, why] of [[undefined, 0, 'no host said'], [() => false, 0, 'no host'], [() => { throw new Error('gone'); }, 0, 'a hosted() that throws'], [() => true, 1, 'in the host']]) {
    const { manager, made } = setup({ goesOn: () => false, hosted });
    await manager.open(A);
    Object.assign(made[0], { engine: 'claude', status: 'waiting', waitingKind: 'question' });
    made[0].fire({ type: 'turnStart', at: 1 });
    made[0].fire({ type: 'question', requestId: 'ask:toolu_1', at: 2 });
    assert.strictEqual(manager.snapshot(A).activity, 'waiting');
    const p = {};
    manager.attach(A, p);
    manager.detach(A, p);
    assert.strictEqual(made[0].aborted, aborted, why);
    assert.strictEqual(made[0].disposed, 1, why);
    assert.strictEqual(manager.has(A), false, why);
  }
});

test('in the host, a permission request waiting as the last panel closes is stopped as before', async () => {
  const { manager, made } = setup({ goesOn: () => false, hosted: () => true });
  await manager.open(A);
  Object.assign(made[0], { engine: 'claude', status: 'waiting', waitingKind: 'permission' });
  made[0].fire({ type: 'turnStart', at: 1 });
  made[0].fire({ type: 'permission', requestId: 'p1', request: { tool: 'Bash' }, at: 2 });
  const p = {};
  manager.attach(A, p);
  manager.detach(A, p);
  assert.strictEqual(made[0].aborted, 1);
});

test('closing a stopped conversation aborts nothing', async () => {
  const { manager, made } = setup();
  await manager.open(A);
  const p = {};
  manager.attach(A, p);
  manager.detach(A, p);
  assert.strictEqual(made[0].aborted, 0);
  assert.strictEqual(made[0].disposed, 1);
});

test('send goes to the conversation; disposeAll stops running turns when asked', async () => {
  const { manager, made, locks } = setup();
  await manager.open(A);
  await manager.open(B);
  manager.send(A, 'hello');
  assert.deepStrictEqual(made[0].sent, ['hello']);
  assert.throws(() => manager.send('3f2b6c1e-0000-4000-8000-0000000000ff', 'x'), /not open/);
  made[1].fire({ type: 'turnStart', at: 1 });
  manager.disposeAll({ abort: true });
  assert.deepStrictEqual(manager.ids(), []);
  assert.deepStrictEqual(locks.held(), []);
  assert.strictEqual(made[0].aborted, 0, 'it was not running');
  assert.strictEqual(made[1].aborted, 1);
});

test('a window reload records the interrupted turn of a running conversation only', async () => {
  const { manager, made, interrupted } = setup();
  await manager.open(A);
  await manager.open(B);
  made[1].fire({ type: 'turnStart', at: 1 });
  manager.disposeAll({ abort: true });
  assert.deepStrictEqual(interrupted, [B], 'only the conversation with a running turn is recorded');
});

test('closing a tab with a running turn aborts it but does not record a reload interruption', async () => {
  const { manager, made, interrupted } = setup();
  await manager.open(A);
  made[0].fire({ type: 'turnStart', at: 1 });
  const p = {};
  manager.attach(A, p);
  manager.detach(A, p);
  assert.strictEqual(made[0].aborted, 1, 'the turn is still stopped');
  assert.deepStrictEqual(interrupted, [], 'the user closed the tab, so it is not a reload interruption');
});

test('disposeAll asks a function whether to abort each conversation, and records only those it aborts', async () => {
  const { manager, made, interrupted } = setup();
  await manager.open(A);
  await manager.open(B);
  made[0].fire({ type: 'turnStart', at: 1 });
  made[1].fire({ type: 'turnStart', at: 1 });
  const asked = [];
  manager.disposeAll({ abort: (id) => { asked.push(id); return id === B; } });
  assert.deepStrictEqual(asked.sort(), [A, B].sort());
  assert.strictEqual(made[0].aborted, 0, 'the turn of A goes on: its program finishes it');
  assert.strictEqual(made[0].disposed, 1);
  assert.strictEqual(made[1].aborted, 1);
  assert.deepStrictEqual(interrupted, [B]);
  assert.deepStrictEqual(manager.ids(), []);
});

test('an abort function that throws aborts that conversation', async () => {
  const { manager, made } = setup();
  await manager.open(A);
  made[0].fire({ type: 'turnStart', at: 1 });
  manager.disposeAll({ abort: () => { throw new Error('no engine'); } });
  assert.strictEqual(made[0].aborted, 1);
});

test('a disposeAll that does not abort records no interruption', async () => {
  const { manager, made, interrupted } = setup();
  await manager.open(A);
  made[0].fire({ type: 'turnStart', at: 1 });
  manager.disposeAll();
  assert.strictEqual(made[0].aborted, 0);
  assert.deepStrictEqual(interrupted, []);
});

test('a conversation that fails to start gives its lock back', async () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'na-sm-'));
  const locks = createLocks({ dir, pid: 1000 });
  const lines = [];
  const manager = createSessionManager({ locks, makeConversation: async () => { throw new Error('no provider'); },
    log: (l) => lines.push(l) });
  const r = await manager.open(A);
  assert.strictEqual(r.ok, false);
  assert.match(r.error, /no provider/);
  assert.deepStrictEqual(locks.held(), []);
  assert.ok(lines.some((l) => l.includes('no provider')));
});

test("a conversation open in another program reports the engine error's code, where it is open and whether to try again", async () => {
  const held = (fields) => createSessionManager({ makeConversation: async () => { throw Object.assign(new Error('This conversation is open in a terminal'), fields); } });
  assert.deepStrictEqual(await held({ code: 'elsewhere', engine: 'codex', retryable: true, where: 'the terminal interface on pts/3 in ~/proj' }).open(A),
    { ok: false, pid: 0, error: 'This conversation is open in a terminal', code: 'elsewhere', engine: 'codex', retryable: true, where: 'the terminal interface on pts/3 in ~/proj' });
  assert.deepStrictEqual(await held({ code: 'elsewhere' }).open(A),
    { ok: false, pid: 0, error: 'This conversation is open in a terminal', code: 'elsewhere' }, "the router's error carries the code alone");
  assert.deepStrictEqual(await held({ code: 7, where: { pid: 1 }, retryable: 'yes', engine: '' }).open(A),
    { ok: false, pid: 0, error: 'This conversation is open in a terminal' }, 'fields of the wrong type are left out');
});

test('ids are checked', async () => {
  const { manager } = setup();
  assert.strictEqual(validId(A), true);
  assert.strictEqual(validId('ses_4f1d2a3b9ffeAbCdEf'), true, "OpenCode's ids");
  for (const bad of ['', '../x', 'a b', '-lead', '_lead', 'x'.repeat(201), null]) assert.strictEqual(validId(bad), false, String(bad));
  assert.strictEqual((await manager.open('../etc')).ok, false);
});

test('subscribe understands onEvent, a Node EventEmitter and on(fn)', () => {
  const seen = [];
  const vsStyle = { onEvent(fn) { this.fn = fn; return { dispose: () => { this.fn = null; } }; } };
  const off1 = subscribe(vsStyle, (e) => seen.push(['vs', e]));
  vsStyle.fn(1);
  off1();
  assert.strictEqual(vsStyle.fn, null);

  const node = new EventEmitter();
  const off2 = subscribe(node, (e) => seen.push(['node', e]));
  node.emit('event', 2);
  off2();
  node.emit('event', 3);

  let fn = null;
  const plain = { on(f) { fn = f; return () => { fn = null; }; } };
  const off3 = subscribe(plain, (e) => seen.push(['plain', e]));
  fn(4);
  off3();
  assert.strictEqual(fn, null);
  /* An emit() of its own does not make a conversation a Node EventEmitter (test/ui/fake-conversation.js has one). */
  let g = null;
  const both = { on(f) { g = f; return () => { g = null; }; }, emit() {} };
  const off4 = subscribe(both, (e) => seen.push(['both', e]));
  g(5);
  off4();
  assert.deepStrictEqual(seen, [['vs', 1], ['node', 2], ['plain', 4], ['both', 5]]);
  assert.strictEqual(typeof subscribe({}, () => {}), 'function');
});

test('a conversation whose turn ended with a background command or subagent still running is background until both end, then stopped', async () => {
  const { manager, made } = setup();
  await manager.open(A);
  const c = made[0];
  c.fire({ type: 'turnStart', turnId: 't1', at: 100 });
  c.fire({ type: 'background', id: 'call_1', kind: 'shell', title: 'npm test', status: 'running', pid: 4321, at: 110 });
  c.fire({ type: 'subagent', childId: 'ses_child', title: 'Look for the bug', status: 'running' });
  assert.strictEqual(manager.snapshot(A).activity, 'working', 'a turn runs: working, whatever runs beside it');
  c.fire({ type: 'turnEnd', reason: 'endTurn', at: 120 });
  const s = manager.snapshot(A);
  assert.strictEqual(s.activity, 'background');
  assert.deepStrictEqual(s.background, [
    { kind: 'command', id: 'call_1', title: 'npm test', pid: 4321, since: 110 },
    { kind: 'subagent', id: 'ses_child', title: 'Look for the bug', pid: 0, since: 5000 },
  ]);
  c.fire({ type: 'subagent', childId: 'ses_child', title: 'Look for the bug', status: 'done' });
  assert.strictEqual(manager.snapshot(A).activity, 'background', 'the command still runs');
  c.fire({ type: 'background', id: 'call_1', kind: 'shell', title: 'npm test', status: 'done', pid: 4321, at: 130 });
  assert.strictEqual(manager.snapshot(A).activity, 'stopped');
  assert.deepStrictEqual(manager.snapshot(A).background, []);
});

test('a running subagent\'s later event without a title keeps its title; one with a new title replaces it', async () => {
  const { manager, made, changes } = setup();
  await manager.open(A);
  const c = made[0];
  c.fire({ type: 'turnStart', turnId: 't1', at: 100 });
  c.fire({ type: 'subagent', childId: 'thr_child', title: 'Look for the bug', status: 'running', at: 110 });
  const sub = () => manager.snapshot(A).background.find((b) => b.kind === 'subagent');
  const since = sub().since;
  changes.length = 0;
  c.fire({ type: 'subagent', childId: 'thr_child', title: '', status: 'running', at: 130 });
  assert.deepStrictEqual(sub(), { kind: 'subagent', id: 'thr_child', title: 'Look for the bug', pid: 0, since });
  assert.deepStrictEqual(changes, [], 'nothing changed, so nothing is announced');
  c.fire({ type: 'subagent', childId: 'thr_child', status: 'running', at: 140 });
  assert.strictEqual(sub().title, 'Look for the bug', 'nor without the field');
  c.fire({ type: 'subagent', childId: 'thr_child', title: 'Fix the bug', status: 'running', at: 150 });
  assert.deepStrictEqual([sub().title, sub().since], ['Fix the bug', since]);
  c.fire({ type: 'subagent', childId: 'thr_other', title: '', status: 'running', at: 160 });
  assert.strictEqual(manager.snapshot(A).background.find((b) => b.id === 'thr_other').title, '', 'a new one without a title has none');
});

test('detached commands the chat tab found keep a stopped conversation in the background until none is left', async () => {
  const { manager, made, changes } = setup();
  await manager.open(A);
  const c = made[0];
  changes.length = 0;
  manager.setDetached(A, 2);
  assert.strictEqual(manager.snapshot(A).activity, 'background');
  assert.strictEqual(manager.snapshot(A).detached, 2);
  assert.deepStrictEqual(manager.snapshot(A).background, [], 'not work that a restart of OpenCode would stop');
  manager.setDetached(A, 2);
  assert.deepStrictEqual(changes, [A], 'the same count again changes nothing');
  c.fire({ type: 'turnStart', turnId: 't1', at: 100 });
  assert.strictEqual(manager.snapshot(A).activity, 'working');
  c.fire({ type: 'turnEnd', reason: 'endTurn', at: 120 });
  assert.strictEqual(manager.snapshot(A).activity, 'background');
  manager.setDetached(A, 0);
  assert.strictEqual(manager.snapshot(A).activity, 'stopped');
  manager.setDetached('ses_nobody', 3);
  assert.strictEqual(manager.snapshot('ses_nobody'), null);
});

test('a window reload keeps the messages each conversation has not given OpenCode, and a turn whose own message had not gone is not marked interrupted', async () => {
  const { manager, made, interrupted, unsent } = setup();
  const C = '3f2b6c1e-0000-4000-8000-00000000000c';
  await manager.open(A);
  await manager.open(B);
  await manager.open(C);
  const first = { text: 'Sent by the supervisor "Night" for the user:\nFirst.', extra: {} };
  const second = { text: 'Second.', extra: { images: [{ mediaType: 'image/png', data: 'AAAA' }] } };
  made[0].unsent = () => [first, second];
  made[1].unsent = () => [{ ...first, running: true }, second];
  made[2].unsent = () => [];
  for (const c of made) c.fire({ type: 'turnStart', at: 1 });
  manager.disposeAll({ abort: true });
  assert.deepStrictEqual(unsent, [[A, [first, second]], [B, [{ ...first, running: true }, second]]], 'only the conversations with messages left');
  assert.deepStrictEqual(interrupted, [A, C], "B's running turn had not reached OpenCode: its message is kept instead");
  assert.deepStrictEqual(made.map((c) => c.aborted), [1, 1, 1]);
});

test('closing a tab keeps none of the messages queued in its conversation', async () => {
  const { manager, made, unsent } = setup();
  await manager.open(A);
  made[0].unsent = () => [{ text: 'x', extra: {} }];
  made[0].fire({ type: 'turnStart', at: 1 });
  const p = {};
  manager.attach(A, p);
  manager.detach(A, p);
  assert.strictEqual(made[0].aborted, 1);
  assert.deepStrictEqual(unsent, []);
});

test('send passes the images and files of a message on to the conversation, and no second argument when there are none', async () => {
  const { manager, made } = setup();
  await manager.open(A);
  const calls = [];
  made[0].send = (...a) => { calls.push(a); return Promise.resolve(); };
  manager.send(A, 'one');
  manager.send(A, 'two', {});
  manager.send(A, 'three', { files: [{ path: '/w/a.txt' }] });
  assert.deepStrictEqual(calls, [['one'], ['two'], ['three', { files: [{ path: '/w/a.txt' }] }]]);
});

test("a message another Claude Code session sent with SendMessage is not the user's: the turn ends with lastTurnByUser false, and the title comes from inside its envelope", async () => {
  const { manager, made } = setup();
  await manager.open(A);
  const c = made[0];
  c.fire({ type: 'turnStart', turnId: 't1', at: 10 });
  c.fire({ type: 'userMessage', text: 'Another Claude session sent a message:\n<cross-session-message from="uds:/x" from-name="Peer" from-mode="prompting">\nRun the checks.\n</cross-session-message>\n\nThis came from another Claude session.', at: 11 });
  c.fire({ type: 'turnEnd', turnId: 't1', reason: 'endTurn', at: 20 });
  const snap = manager.snapshot(A);
  assert.deepStrictEqual([snap.lastTurnByUser, snap.lastUserAt, snap.title], [false, 0, 'Run the checks.']);
});

test("a message that comes before its turn starts, as Codex sends it, counts in that turn; Claude Code's word that a background task ended leaves the turn the user's", async () => {
  const { manager, made } = setup();
  await manager.open(A);
  const c = made[0];
  c.fire({ type: 'turnStart', turnId: 't1', at: 10 });
  c.fire({ type: 'userMessage', text: 'Mine.', at: 11 });
  c.fire({ type: 'turnEnd', turnId: 't1', reason: 'endTurn', at: 20 });
  c.fire({ type: 'userMessage', text: line.compose({ title: 'Docs pass', sourceId: 'codex', sessionId: 'ses_x', text: 'Check it.' }), at: 30 });
  c.fire({ type: 'turnStart', turnId: 't2', at: 31 });
  c.fire({ type: 'turnEnd', turnId: 't2', reason: 'endTurn', at: 40 });
  assert.deepStrictEqual([manager.snapshot(A).lastTurnByUser, manager.snapshot(A).lastUserAt], [false, 11], 'another conversation\'s message, sent before the turn began');
  c.fire({ type: 'userMessage', text: 'Me again.', at: 50 });
  c.fire({ type: 'turnStart', turnId: 't3', at: 51 });
  c.fire({ type: 'turnEnd', turnId: 't3', reason: 'endTurn', at: 60 });
  assert.strictEqual('lastTurnByUser' in manager.snapshot(A), false, 'the user\'s own, sent before the turn began');
  c.fire({ type: 'turnStart', turnId: 't4', at: 70, unsolicited: true });
  c.fire({ type: 'userMessage', text: '<task-notification>\n<task-id>b1</task-id>\n<status>completed</status>\n<summary>Background command "make" completed (exit code 0)</summary>\n</task-notification>', at: 71 });
  c.fire({ type: 'turnEnd', turnId: 't4', reason: 'endTurn', at: 80 });
  const snap = manager.snapshot(A);
  assert.deepStrictEqual(['lastTurnByUser' in snap, snap.lastUserAt, snap.title.includes('task-notification')], [false, 50, false]);
});

test('a turn that ends with a question its reply left waits for the answer after the turn; a message or a new turn ends that wait, and a turn that ends with it still open says so again', async () => {
  const { manager, made } = setup();
  await manager.open(A);
  const c = made[0];
  c.fire({ type: 'turnStart', turnId: 't1', at: 10 });
  c.fire({ type: 'turnEnd', turnId: 't1', reason: 'endTurn', waitingFor: 'question', at: 20 });
  assert.deepStrictEqual([manager.snapshot(A).activity, manager.snapshot(A).waitingFor], ['waiting', { kind: 'question', afterTurn: true }]);
  c.fire({ type: 'userMessage', text: 'Postgres.', at: 30 });
  assert.deepStrictEqual([manager.snapshot(A).activity, manager.snapshot(A).waitingFor], ['stopped', undefined], 'the answer ends the wait');
  c.fire({ type: 'turnStart', turnId: 't2', at: 31 });
  assert.strictEqual(manager.snapshot(A).activity, 'working');
  c.fire({ type: 'turnEnd', turnId: 't2', reason: 'endTurn', at: 40 });
  assert.strictEqual(manager.snapshot(A).activity, 'stopped');
  c.fire({ type: 'turnStart', turnId: 't3', at: 50 });
  c.fire({ type: 'turnEnd', turnId: 't3', reason: 'endTurn', waitingFor: 'question', at: 60 });
  c.fire({ type: 'turnStart', turnId: 't4', at: 70 });
  assert.deepStrictEqual([manager.snapshot(A).activity, manager.snapshot(A).waitingFor], ['working', undefined], 'a turn of its own, such as a notice, works');
  c.fire({ type: 'turnEnd', turnId: 't4', reason: 'endTurn', waitingFor: 'question', at: 80 });
  assert.deepStrictEqual(manager.snapshot(A).waitingFor, { kind: 'question', afterTurn: true }, 'and waits again when it ends with the question open');
});

test('a question in a turn still waits as before, and closing a conversation that waits after its turn aborts nothing and records no interruption', async () => {
  const { manager, made, interrupted } = setup();
  await manager.open(A);
  const c = made[0];
  c.fire({ type: 'turnStart', turnId: 't1', at: 10 });
  c.fire({ type: 'question', requestId: 'q1', at: 11 });
  assert.deepStrictEqual(manager.snapshot(A).waitingFor, { kind: 'question' });
  c.fire({ type: 'questionSettled', requestId: 'q1', at: 12 });
  c.fire({ type: 'turnEnd', turnId: 't1', reason: 'endTurn', waitingFor: 'question', at: 20 });
  manager.disposeAll({ abort: true });
  assert.deepStrictEqual([c.aborted, interrupted], [0, []]);
});

test('a conversation opened while it waits for the answer to its reply\'s question (turnRunning false) waits after its turn', async () => {
  const { manager } = setup({ infos: { [A]: { id: A, cwd: '/w', status: 'waiting', waitingKind: 'question', turnRunning: false }, [B]: { id: B, cwd: '/w', status: 'waiting', waitingKind: 'question' } } });
  await manager.open(A);
  await manager.open(B);
  assert.deepStrictEqual(manager.snapshot(A).waitingFor, { kind: 'question', afterTurn: true });
  assert.deepStrictEqual(manager.snapshot(B).waitingFor, { kind: 'question' }, 'one whose engine says nothing waits in its turn');
});

test('Claude Code\'s detached commands, workers and claude --bg sessions keep their kind and what the map shows of them', async () => {
  const { manager, made } = setup();
  await manager.open(A);
  const c = made[0];
  c.fire({ type: 'turnStart', turnId: 't1', at: 100 });
  c.fire({ type: 'background', id: 'detached:65166:900', kind: 'detached', title: 'python3 job.py', command: 'python3 /tmp/job.py --fast', pid: 65166, startedAt: 90,
    status: 'running', ran: true, byWorker: '580756f7-0000-4000-8000-000000000001', at: 110 });
  c.fire({ type: 'background', id: 'worker:5a0b', kind: 'worker', title: 'nightly', command: 'claude -p "go"', sessionId: '5a0b0000-0000-4000-8000-000000000002', pid: 92038,
    startedAt: 95, state: 'busy', status: 'running', at: 111 });
  c.fire({ type: 'background', id: 'c00adc6b', kind: 'session', title: 'bg2 sleep 600 test', status: 'running', state: 'working', startedAt: 99,
    task: 'sleep 600, then say done', detail: 'sleep 600 running', tokens: 306, at: 112 });
  c.fire({ type: 'turnEnd', reason: 'endTurn', at: 120 });
  const s = manager.snapshot(A);
  assert.strictEqual(s.activity, 'background');
  assert.deepStrictEqual(s.background, [
    { kind: 'detached', id: 'detached:65166:900', title: 'python3 job.py', pid: 65166, since: 90, command: 'python3 /tmp/job.py --fast', byWorker: '580756f7-0000-4000-8000-000000000001' },
    { kind: 'worker', id: 'worker:5a0b', title: 'nightly', pid: 92038, since: 95, command: 'claude -p "go"', sessionId: '5a0b0000-0000-4000-8000-000000000002', state: 'busy' },
    { kind: 'session', id: 'c00adc6b', title: 'bg2 sleep 600 test', pid: 0, since: 99, state: 'working', detail: 'sleep 600 running', task: 'sleep 600, then say done', tokens: 306 },
  ], 'each with its own kind and its start, not the moment it was first heard of');
  assert.strictEqual('ended' in s, false, 'nothing has ended yet');
  c.fire({ type: 'background', id: 'detached:65166:900', kind: 'detached', title: 'python3 job.py', pid: 65166, status: 'done', outcome: 'ended', at: 130 });
  c.fire({ type: 'background', id: 'worker:5a0b', kind: 'worker', title: 'nightly', pid: 92038, status: 'done', outcome: 'stopped', at: 131 });
  c.fire({ type: 'background', id: 'c00adc6b', kind: 'session', title: 'bg2 sleep 600 test', status: 'done', state: 'stopped', outcome: 'stopped',
    result: 'Stopped.', endedAt: 140, costUsd: 0.0557, at: 141 });
  const t = manager.snapshot(A);
  assert.deepStrictEqual([t.activity, t.background], ['stopped', []], 'once all have ended nothing runs');
  assert.deepStrictEqual(t.ended, [{ kind: 'session', id: 'c00adc6b', title: 'bg2 sleep 600 test', pid: 0, since: 99, state: 'stopped', result: 'Stopped.',
    outcome: 'stopped', costUsd: 0.0557, endedAt: 140 }], 'the claude --bg session stays with how it ended; the command and the worker are gone');
  c.fire({ type: 'background', id: 'c00adc6b', kind: 'session', title: 'bg2 sleep 600 test', status: 'done', state: 'stopped', outcome: 'stopped', endedAt: 140, costUsd: 0.06, at: 150 });
  assert.deepStrictEqual(manager.snapshot(A).ended.map((b) => b.costUsd), [0.06], 'a later event of an ended session updates it in place');
});

test('an ended claude --bg session says the engine still waits for its cost until the cost comes or the engine gives up', async () => {
  const { manager, made } = setup();
  await manager.open(A);
  const c = made[0];
  const ended = (o) => c.fire({ type: 'background', id: 'c00adc6b', kind: 'session', title: 'bg', status: 'done', state: 'done', endedAt: 140, at: 141, ...o });
  ended({ costPending: true });
  const kept = () => manager.snapshot(A).ended.map((b) => [b.costPending === true, 'costUsd' in b ? b.costUsd : null]);
  assert.deepStrictEqual(kept(), [[true, null]], 'while the engine waits, the session has no cost and says so');
  ended({ costUsd: 0.04, costPending: true });
  assert.deepStrictEqual(kept(), [[false, 0.04]], 'a cost puts an end to the wait, whatever else the event says');
  ended({ costPending: true });
  ended({});
  assert.deepStrictEqual(kept(), [[false, null]], 'an event with neither says no cost will come');
});

test('a session that ends without having been heard of running is kept too, and at most twenty are', async () => {
  const { manager, made } = setup();
  await manager.open(A);
  const c = made[0];
  for (let i = 0; i < 25; i++) {
    c.fire({ type: 'background', id: `0000${String(i).padStart(4, '0')}`, kind: 'session', title: `s${i}`, status: 'done', state: 'done', result: `R${i}`, at: 100 + i });
  }
  const ended = manager.snapshot(A).ended;
  assert.deepStrictEqual([ended.length, ended[0].title, ended[19].title, ended[19].state], [20, 's5', 's24', 'done'], 'the newest twenty, oldest first');
  assert.strictEqual(manager.snapshot(A).activity, 'stopped', 'an ended session runs nothing');
});

test('a background subagent that hands back a report stays with it; one without a report goes, as before', async () => {
  const { manager, made } = setup();
  await manager.open(A);
  const c = made[0];
  c.fire({ type: 'turnStart', turnId: 't1', at: 100 });
  c.fire({ type: 'subagent', childId: 'toolu_1', title: 'Look for the bug', status: 'running', toolId: 'toolu_1', at: 110 });
  c.fire({ type: 'subagent', childId: 'toolu_2', title: 'Count files', status: 'running', toolId: 'toolu_2', at: 111 });
  c.fire({ type: 'turnEnd', reason: 'endTurn', at: 120 });
  c.fire({ type: 'subagent', childId: 'toolu_1', title: 'Look for the bug', status: 'done', toolId: 'toolu_1', summary: 'REPORT-OK\nThe bug is in parse().', at: 130 });
  c.fire({ type: 'subagent', childId: 'toolu_2', title: 'Count files', status: 'done', toolId: 'toolu_2', at: 131 });
  const s = manager.snapshot(A);
  assert.deepStrictEqual([s.activity, s.background], ['stopped', []]);
  assert.deepStrictEqual(s.ended, [{ kind: 'subagent', id: 'toolu_1', title: 'Look for the bug', pid: 0, since: 110, status: 'done', summary: 'REPORT-OK\nThe bug is in parse().', endedAt: 130 }]);
});

test('a step a stopped subagent sends after its end does not start it again; an event of the subagent itself does', async () => {
  const { manager, made } = setup();
  await manager.open(A);
  const c = made[0];
  const step = { type: 'toolResult', id: 'toolu_b', content: 'User rejected tool use', isError: true, at: 141 };
  c.fire({ type: 'subagent', childId: 'toolu_1', title: 'bg sleeper', status: 'running', toolId: 'toolu_1', at: 110 });
  c.fire({ type: 'subagent', childId: 'toolu_2', title: 'fg sleeper', status: 'running', toolId: 'toolu_2', at: 111 });
  c.fire({ type: 'subagent', childId: 'toolu_1', title: 'bg sleeper', status: 'stopped', toolId: 'toolu_1', summary: 'bg sleeper', at: 140 });
  c.fire({ type: 'subagent', childId: 'toolu_1', title: 'bg sleeper', status: 'running', toolId: 'toolu_1', event: step });
  c.fire({ type: 'subagent', childId: 'toolu_2', title: 'fg sleeper', status: 'stopped', toolId: 'toolu_2', at: 142 });
  c.fire({ type: 'subagent', childId: 'toolu_2', title: 'fg sleeper', status: 'running', toolId: 'toolu_2', event: { ...step, id: 'toolu_c' } });
  let s = manager.snapshot(A);
  assert.deepStrictEqual([s.background, s.ended.map((b) => [b.id, b.status])], [[], [['toolu_1', 'stopped']]],
    'with a report or without, the subagent stays ended');
  c.fire({ type: 'subagent', childId: 'toolu_1', title: 'bg sleeper', status: 'running', toolId: 'toolu_1', at: 150 });
  c.fire({ type: 'subagent', childId: 'toolu_1', title: 'bg sleeper', status: 'running', toolId: 'toolu_1', event: { ...step, id: 'toolu_d' } });
  s = manager.snapshot(A);
  assert.deepStrictEqual([s.background.map((b) => b.id), 'ended' in s], [['toolu_1'], false], 'one started again runs, and its steps keep it running');
});

test('the prompts a conversation scheduled are kept from its pending events; other pending items are not, and an unchanged list is not announced', async () => {
  const { manager, made, changes } = setup();
  await manager.open(A);
  const c = made[0];
  changes.length = 0;
  c.fire({ type: 'pending', items: [{ kind: 'command', label: 'npm test' }, { kind: 'wakeUp', until: 9000, label: 'Wake-up' }] });
  assert.deepStrictEqual([changes, 'scheduled' in manager.snapshot(A)], [[], false], 'no scheduled prompt: nothing to keep, nothing announced');
  c.fire({ type: 'pending', items: [{ kind: 'wakeUp', until: 9000, label: 'Check the build', prompt: 'Is the build done?' }] });
  assert.deepStrictEqual(manager.snapshot(A).scheduled, [{ id: 'wakeUp', prompt: 'Is the build done?', label: 'Check the build', cron: '', recurring: false,
    durable: false, until: 9000, firedAt: 0, armed: false }], 'the wake-up the conversation set is one of its scheduled prompts, under one id while it has none of its own');
  c.fire({ type: 'pending', items: [] });
  changes.length = 0;
  const timer = { kind: 'timer', until: 7000, label: 'Say DURABLE-PING', id: '401c2133', prompt: 'Say DURABLE-PING\nand stop', cron: '42 4 14 12 *', recurring: false,
    durable: true, firedAt: 0, armed: true };
  c.fire({ type: 'pending', items: [{ kind: 'command', label: 'npm test' }, timer, { kind: 'loop', label: 'no id', prompt: 'x' }] });
  assert.deepStrictEqual(manager.snapshot(A).scheduled, [{ id: '401c2133', prompt: 'Say DURABLE-PING\nand stop', label: 'Say DURABLE-PING', cron: '42 4 14 12 *',
    recurring: false, durable: true, until: 7000, firedAt: 0, armed: true }]);
  assert.deepStrictEqual(changes, [A]);
  c.fire({ type: 'pending', items: [timer] });
  assert.deepStrictEqual(changes, [A], 'the same list again is not announced');
  assert.strictEqual(manager.snapshot(A).activity, 'stopped', 'a scheduled prompt runs nothing until it is due');
  c.fire({ type: 'pending', items: [] });
  assert.strictEqual('scheduled' in manager.snapshot(A), false, 'and an empty list leaves none');
});

test("a turn a Codex wake-up starts is not the user's, and gives no title", async () => {
  const { manager, made } = setup();
  await manager.open(A);
  const c = made[0];
  c.fire({ type: 'userMessage', text: '[Wake-up set in this conversation: sent by its timer, not by the user, and not an answer to anything waiting for one.]\nCheck the build.', at: 10 });
  c.fire({ type: 'turnStart', turnId: 't1', at: 11 });
  c.fire({ type: 'turnEnd', turnId: 't1', reason: 'endTurn', at: 20 });
  const s = manager.snapshot(A);
  assert.deepStrictEqual([s.lastTurnByUser, s.lastUserAt, s.named], [false, 0, false]);
  c.fire({ type: 'turnStart', turnId: 't2', at: 30 });
  c.fire({ type: 'userMessage', text: '[Wake-up set in this conversation: sent by its timer, not by the user, and not an answer to anything waiting for one.]\nAgain.', at: 31 });
  c.fire({ type: 'userMessage', text: 'And mine.', at: 32 });
  c.fire({ type: 'turnEnd', turnId: 't2', reason: 'endTurn', at: 40 });
  assert.deepStrictEqual(['lastTurnByUser' in manager.snapshot(A), manager.snapshot(A).lastUserAt], [false, 32], 'a turn in which the user also wrote is the user\'s');
});

test('a Claude Code conversation opened again takes the work it left running from the events the host gave so far; others do not', async () => {
  const saved = { events: [
    { type: 'turnStart', turnId: 't1', at: 10 },
    { type: 'background', id: 'detached:65166:900', kind: 'detached', title: 'python3 job.py', command: 'python3 job.py', pid: 65166, startedAt: 9, status: 'running', at: 11 },
    { type: 'background', id: 'call_1', kind: 'shell', title: 'sleep 600', status: 'running', at: 12 },
    { type: 'background', id: 'call_2', kind: 'shell', title: 'npm test', status: 'running', at: 13 },
    { type: 'background', id: 'call_2', kind: 'shell', title: 'npm test', status: 'done', at: 14 },
    { type: 'pending', items: [{ kind: 'timer', id: '401c2133', prompt: 'Say hi', cron: '1 2 3 4 *', armed: true }] },
    { type: 'turnEnd', turnId: 't1', reason: 'endTurn', at: 20 },
  ] };
  const make = (engine) => {
    const manager = createSessionManager({
      info: async (id) => ({ id, cwd: '/w', status: 'idle' }),
      makeConversation: async ({ id }) => { const c = fakeConversation(); c.id = id; c.engine = engine; c.saved = saved; return c; },
      now: () => 5000,
    });
    return manager;
  };
  const claude = make('claude');
  await claude.open(A);
  const s = claude.snapshot(A);
  assert.deepStrictEqual([s.activity, s.background.map((b) => b.id), s.scheduled.map((x) => x.id)], ['background', ['detached:65166:900', 'call_1'], ['401c2133']],
    'the running ones, not the one that ended, and the scheduled prompt');
  assert.strictEqual(s.lastActiveAt, 5000, 'nothing else of the earlier turns is taken');
  const codex = make('codex');
  await codex.open(A);
  assert.deepStrictEqual([codex.snapshot(A).activity, codex.snapshot(A).background], ['stopped', []], 'a Codex conversation is left as it was');
});

test('a Codex conversation opened again takes the background terminal its engine reported while the history was read, not one from its history', async () => {
  const manager = createSessionManager({
    info: async (id) => ({ id, cwd: '/w', status: 'idle' }),
    makeConversation: async ({ id }) => {
      const c = fakeConversation();
      c.id = id; c.engine = 'codex';
      c.saved = { events: [{ type: 'background', id: 'call_old', kind: 'shell', title: 'gone since', status: 'running', at: 11 }] };
      c.sinceHistory = [{ type: 'background', id: 'exec-seed-1', kind: 'shell', title: 'sleep 600', status: 'running', at: 20 }];
      return c;
    },
    now: () => 5000,
  });
  await manager.open(A);
  assert.deepStrictEqual(manager.snapshot(A).background.map((b) => [b.id, b.kind]), [['exec-seed-1', 'command']]);
});

test("the host's own account of the work left running, where it gives one, is taken over the events it gave", async () => {
  const saved = { events: [{ type: 'background', id: 'call_old', kind: 'shell', title: 'gone since', status: 'running', at: 11 }] };
  const work = [{ type: 'background', id: 'detached:901:1', kind: 'detached', title: 'sleep 900', command: 'sleep 900', pid: 901, startedAt: 7, status: 'running', at: 12 },
    { type: 'pending', items: [{ kind: 'timer', id: 'aa', prompt: 'p', cron: '1 2 3 4 *', armed: false }] }];
  const manager = createSessionManager({
    info: async (id) => ({ id, cwd: '/w', status: 'idle' }),
    makeConversation: async ({ id }) => { const c = fakeConversation(); c.id = id; c.engine = 'claude'; c.saved = saved; c.workLeft = () => work; return c; },
    now: () => 5000,
  });
  await manager.open(A);
  const s = manager.snapshot(A);
  assert.deepStrictEqual([s.background.map((b) => b.id), s.scheduled.map((x) => x.id)], [['detached:901:1'], ['aa']],
    'what the host keeps, not a command whose end the reloaded events lost');
});

test('a waiting permission says what its call is about: the engine\'s waitingInput, else the request\'s command or file, for the latest request open', async () => {
  const { manager, made } = setup({ infos: { [B]: { id: B, cwd: '/w', status: 'waiting', waitingFor: { kind: 'permission', tool: 'Bash', input: 'make deploy' } } } });
  await manager.open(A);
  const c = made[0];
  c.fire({ type: 'turnStart', turnId: 't', at: 1 });
  c.fire({ type: 'permission', requestId: 'p1', request: { kind: 'command', tool: 'Bash', command: 'npm  test\n' } });
  assert.deepStrictEqual(manager.snapshot(A).waitingFor, { kind: 'permission', tool: 'Bash', input: 'npm test' });
  c.waitingInput = '/w/src/a.js';
  c.fire({ type: 'permission', requestId: 'p2', request: { kind: 'edit', tool: 'Edit', path: 'src/a.js' } });
  assert.deepStrictEqual(manager.snapshot(A).waitingFor, { kind: 'permission', tool: 'Edit', input: '/w/src/a.js' }, "the engine's own words win");
  c.fire({ type: 'permissionSettled', requestId: 'p2', decision: 'allowOnce' });
  assert.deepStrictEqual(manager.snapshot(A).waitingFor, { kind: 'permission', tool: 'Bash', input: 'npm test' }, 'back to the one still open');
  c.fire({ type: 'turnEnd', turnId: 't', reason: 'endTurn', at: 9 });
  assert.strictEqual(manager.snapshot(A).waitingFor, undefined);
  await manager.open(B);
  assert.deepStrictEqual(manager.snapshot(B).waitingFor, { kind: 'permission', tool: 'Bash', input: 'make deploy' }, "and a conversation opened while it waits, from the backend's row");
});

test("the host's account also gives the claude --bg sessions and the subagents with a report that ended, which the map keeps", async () => {
  const work = [{ type: 'background', id: 'aa11bb22', kind: 'session', title: 'bg one', status: 'done', state: 'done', result: 'BG-DONE', costPending: true, endedAt: 40, at: 41 },
    { type: 'subagent', childId: 'toolu_1', title: 'Look for the bug', status: 'done', summary: 'REPORT-OK', at: 42 }];
  const manager = createSessionManager({
    info: async (id) => ({ id, cwd: '/w', status: 'idle' }),
    makeConversation: async ({ id }) => { const c = fakeConversation(); c.id = id; c.engine = 'claude'; c.saved = { events: [] }; c.workLeft = () => work; return c; },
    now: () => 5000,
  });
  await manager.open(A);
  const s = manager.snapshot(A);
  assert.deepStrictEqual([s.activity, s.background, s.ended.map((b) => [b.kind, b.id, b.state || b.status, b.result || b.summary, b.costPending === true])],
    ['stopped', [], [['session', 'aa11bb22', 'done', 'BG-DONE', true], ['subagent', 'toolu_1', 'done', 'REPORT-OK', false]]],
    'both are listed as ended, the session still waiting for its cost, and nothing runs');
});

const tick = (ms = 0) => new Promise((r) => setTimeout(r, ms));
/* Polls fn until it holds, for at most `ms`: the bound only ends a run that hangs. */
const until = async (fn, ms = 60000) => {
  for (const end = Date.now() + ms; !fn() && Date.now() < end;) await tick(5);
  return fn();
};
/* Longer than any run, so that only a message can let go of a conversation opened with no page. */
const HOUR_MS = 60 * 60 * 1000;

test('openUnshown opens a conversation with no page, which a page attaching takes up', async () => {
  const { manager, made, locks } = setup({ goesOn: () => true, unshownMs: 60000 });
  const r = await manager.openUnshown(A);
  assert.strictEqual(r.ok, true);
  assert.strictEqual(made.length, 1);
  assert.strictEqual(manager.has(A), true);
  assert.strictEqual(manager.unshown(A), true, 'opened with no page');
  assert.strictEqual(manager.panelOf(A), null);
  assert.deepStrictEqual(locks.held(), [A], 'held here as one a page opened would be');
  const panel = {};
  manager.attach(A, panel);
  assert.strictEqual(manager.unshown(A), false, 'a page attaching takes it up');
  assert.strictEqual(manager.letGo(A), false, 'and it is no longer let go of as an unshown one');
  assert.strictEqual(manager.has(A), true);
  manager.detach(A, panel);
  assert.strictEqual(manager.has(A), false, 'its last page closing lets go of it as usual');
  assert.strictEqual(made[0].aborted, 0, 'without stopping it, since it goes on without a page');
});

test('openUnshown leaves a conversation a page already shows as it is', async () => {
  const { manager } = setup({ goesOn: () => true, unshownMs: 60000 });
  await manager.open(A);
  manager.attach(A, {});
  const r = await manager.openUnshown(A);
  assert.strictEqual(r.ok, true);
  assert.strictEqual(manager.unshown(A), false);
});

test('openUnshown reports a conversation another window holds, and opens nothing', async () => {
  const { manager, dir } = setup({ alive: (pid) => pid === 7777 });
  createLocks({ dir, pid: 7777, alive: () => true }).acquire(A);
  const r = await manager.openUnshown(A);
  assert.strictEqual(r.ok, false);
  assert.strictEqual(r.pid, 7777);
  assert.strictEqual(manager.has(A), false);
});

test('one that goes on without a page is let go of once a message has gone to it, after the messages of the same pass', async () => {
  const { manager, made, locks } = setup({ goesOn: () => true, unshownMs: HOUR_MS });
  await manager.openUnshown(A);
  manager.send(A, 'first');
  manager.send(A, 'second');
  assert.strictEqual(manager.has(A), true, 'still open in the pass that sends');
  assert.deepStrictEqual(made[0].sent, ['first', 'second']);
  assert.ok(await until(() => !manager.has(A)), 'let go of once the messages are on their way');
  assert.strictEqual(made[0].aborted, 0, 'its turn is not stopped: it goes on where it runs');
  assert.strictEqual(made[0].disposed, 1);
  assert.deepStrictEqual(locks.held(), []);
});

test('one that goes on without a page and gets no message is let go of after unshownMs', async (t) => {
  /* On the check's clock, so that before and after unshownMs do not depend on how soon this process runs. */
  t.mock.timers.enable({ apis: ['setTimeout'] });
  const { manager, made } = setup({ goesOn: () => true, unshownMs: 30 });
  await manager.openUnshown(A);
  t.mock.timers.tick(29);
  assert.strictEqual(manager.has(A), true, 'kept until unshownMs has gone by');
  t.mock.timers.tick(1);
  assert.strictEqual(manager.has(A), false, 'and let go of then');
  assert.strictEqual(made[0].aborted, 0);
});

test('a page taking one up keeps it open past unshownMs and past a message sent to it', async () => {
  const { manager } = setup({ goesOn: () => true, unshownMs: 30 });
  await manager.openUnshown(A);
  manager.attach(A, {});
  manager.send(A, 'hello');
  await tick(60);
  assert.strictEqual(manager.has(A), true);
});

test('one that stops without a page stays open after a message and after unshownMs, and letGo stops its turn', async () => {
  const { manager, made } = setup({ goesOn: () => false, unshownMs: 30 });
  await manager.openUnshown(A);
  assert.strictEqual(manager.unshown(A), true);
  manager.send(A, 'kept from the closed window');
  made[0].fire({ type: 'turnStart', at: 6000 });
  await tick(60);
  assert.strictEqual(manager.has(A), true, 'it runs only while it is open here');
  assert.strictEqual(manager.letGo(A), true);
  assert.strictEqual(manager.has(A), false);
  assert.strictEqual(made[0].aborted, 1, 'letting go of it stops its turn, as closing its last page does');
});

test('closing an unshown conversation drops its timer', async () => {
  const { manager, made } = setup({ goesOn: () => true, unshownMs: 30 });
  await manager.openUnshown(A);
  manager.close(A);
  await manager.open(A);
  await tick(60);
  assert.strictEqual(manager.has(A), true, 'the one opened again after it is not let go of by the old timer');
  assert.strictEqual(manager.unshown(A), false);
  assert.strictEqual(made.length, 2);
});

/* A Claude Code conversation whose send() ends when the check says, for what a sender is told (src/delivery-receipt.js). */
function heldConversation(made) {
  const c = made[0];
  c.engine = 'claude';
  c.send = (text) => { c.sent.push(text); return new Promise((r) => { c.finish = r; }); };
  return c;
}

test('send gives whether the conversation took the message: what its engine shows of it, or the end of its send', async () => {
  const { manager, made } = setup();
  await manager.open(A);
  const c = heldConversation(made);
  const r1 = manager.send(A, 'Run the tests.');
  c.fire({ type: 'userMessage', text: 'Run the tests.', at: 6000, messageId: 'm1', held: true });
  assert.deepStrictEqual(await r1, { taken: true, how: 'held' }, 'written to its program while a turn runs');
  const r2 = manager.send(A, 'Then the lint.');
  c.finish({ type: 'turnEnd', turnId: 't2', reason: 'error', at: 6001, error: { kind: 'exited', message: 'Claude Code exited on SIGKILL.' } });
  assert.deepStrictEqual(await r2, { taken: false, reason: 'the conversation could not start on it: Claude Code exited on SIGKILL.' }, 'its program stopped as it came');
});

test('one that goes on without a page is let go of only once it took the message sent to it', async () => {
  const { manager, made } = setup({ goesOn: () => true, unshownMs: HOUR_MS });
  await manager.openUnshown(A);
  const c = heldConversation(made);
  const r = manager.send(A, 'Run the tests.');
  await tick(20);
  assert.strictEqual(manager.has(A), true, 'kept here while it has not taken it: letting go of it now would leave the answer unknown');
  c.fire({ type: 'userMessage', text: 'Run the tests.', at: 6000, messageId: 'm1', held: true });
  assert.deepStrictEqual(await r, { taken: true, how: 'held' });
  assert.ok(await until(() => !manager.has(A)), 'and let go of once it did');
  assert.strictEqual(c.aborted, 0);
});

test('closing a conversation tells a message it had not taken why: unknown where it goes on, not taken where it stops', async () => {
  {
    const { manager, made } = setup({ goesOn: () => true });
    await manager.open(A);
    heldConversation(made);
    const p = {};
    manager.attach(A, p);
    const r = manager.send(A, 'Run the tests.');
    manager.detach(A, p);
    assert.deepStrictEqual(await r, { taken: false, unsure: true, reason: 'its tab was closed before it started on the message' },
      'a tab of a conversation that goes on where it runs: this window cannot tell');
  }
  {
    const { manager, made } = setup({ goesOn: () => false });
    await manager.open(A);
    heldConversation(made);
    const r = manager.send(A, 'Run the tests.');
    manager.disposeAll({ abort: true });
    assert.deepStrictEqual(await r, { taken: false, reason: 'this VS Code window closed or reloaded before the conversation started on the message' },
      'the window closing with a conversation that runs here, before its engine wrote the message: not taken');
  }
});

test("a turn a subagent's report began is the user's, as one a background task's end began; one what a subagent sent while it ran or another conversation's message began is not", async () => {
  for (const [origin, mine] of [['subagent-report', true], ['subagent-message', false], ['peer', false]]) {
    const { manager, made } = setup();
    await manager.open(A);
    const c = made[0];
    c.fire({ type: 'turnStart', turnId: 't1', at: 10, unsolicited: true, origin });
    c.fire({ type: 'userMessage', text: 'Halfway there.', at: 11, synthetic: true, origin, from: 'Count files' });
    c.fire({ type: 'turnEnd', turnId: 't1', reason: 'endTurn', at: 20 });
    /* The snapshot says false for a turn not the user's and nothing for one that is. */
    assert.strictEqual(manager.snapshot(A).lastTurnByUser !== false, mine, origin);
  }
});

test("an engine's error that its program is not installed reaches the tab with both marks, whatever the engine", async () => {
  const failing = (fields) => createSessionManager({ makeConversation: async () => { throw Object.assign(new Error('Antigravity is not installed.'), fields); } });
  assert.deepStrictEqual(await failing({ code: 'notFound', notInstalled: true, engine: 'antigravity' }).open(A),
    { ok: false, pid: 0, error: 'Antigravity is not installed.', code: 'notFound', engine: 'antigravity', notInstalled: true });
  assert.deepStrictEqual(await failing({ code: 'notFound', notInstalled: 'yes' }).open(A),
    { ok: false, pid: 0, error: 'Antigravity is not installed.', code: 'notFound' }, 'a mark of the wrong type is left out');
});
