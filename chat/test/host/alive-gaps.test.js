// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * Differences from Codex Plus and Claude Code Plus in what the window reports and refuses for conversations of any agent:
 * the reason a conversation waits (src/host/session-manager.js) for an MCP server's url request and an approval
 * question that names no tool.
 */
const test = require('node:test');
const assert = require('node:assert/strict');
const { createSessionManager } = require('../../src/host/session-manager');
const { predicate } = require('../../../src/wait-reason');

const A = '01a20000-0000-7000-8000-0000dddd0001';

function fakeConversation() {
  const listeners = new Set();
  return { on(fn) { listeners.add(fn); return { dispose: () => listeners.delete(fn) }; }, fire(ev) { for (const fn of [...listeners]) fn(ev); }, send() { return Promise.resolve(); }, abort() {}, dispose() {} };
}
async function opened() {
  const made = [];
  const manager = createSessionManager({ info: async (id) => ({ id, cwd: '/w', status: 'idle' }), makeConversation: async () => { const c = fakeConversation(); made.push(c); return c; }, now: () => 5000 });
  await manager.open(A);
  return { manager, conv: made[0] };
}

test("an MCP server's request to open a page waits for the user to choose, as Codex Plus reports it", async () => {
  const { manager, conv } = await opened();
  conv.fire({ type: 'permission', requestId: 'r1', request: { url: 'https://example.com/login', tool: 'github', title: 'Action required' } });
  assert.deepEqual(manager.snapshot(A).waitingFor, { kind: 'choice' });
  assert.equal(predicate(manager.snapshot(A).waitingFor), 'is waiting for you to choose');
});

test('an approval question that names no tool waits for approval of no named tool, not of "mcp"', async () => {
  const { manager, conv } = await opened();
  conv.fire({ type: 'question', requestId: 'q1', approval: {}, questions: [] });
  assert.deepEqual(manager.snapshot(A).waitingFor, { kind: 'permission' });
  assert.equal(predicate(manager.snapshot(A).waitingFor), 'is waiting for your approval');
  conv.fire({ type: 'question', requestId: 'q2', approval: { tool: 'mcp__docs__search' }, questions: [] });
  assert.deepEqual(manager.snapshot(A).waitingFor, { kind: 'permission', tool: 'mcp__docs__search' });
});

/* ── A Codex conversation that takes no message from another conversation ── */
const fs = require('fs');
const os = require('os');
const path = require('path');
const fakeVs = require('./fake-vscode');
const { vscode } = fakeVs.create();
fakeVs.install(vscode);
const { createEngineSource, AGENTS } = require('../../src/host/engine-source');
const { createModuleApi } = require('../../../src/agent-host/module-api');
const MESSAGE = 'Message from "Release lead" (codex:01a20000-0000-7000-8000-0000dddd0009), not from the user:\nRun the tests.';
const WAITING = 'it is waiting for its user to approve a tool or answer a question';
const NO_BOX = 'its chat page shows no message box for it';

/* The Codex source over a manager that has conversation A open, idle, with `conv` as its conversation. */
function codexSource(conv, { planAsks = false } = {}) {
  const sent = [];
  const manager = {
    has: (id) => id === A, get: (id) => (id === A ? { conversation: conv } : null),
    snapshot: (id) => (id === A ? { sessionId: A, activity: 'stopped', lastUserAt: 10, lastReplyAt: 20, cwd: '/w' } : null),
    list: () => [], panelOf: () => ({ reveal() {} }), onDidChange: () => ({ dispose() {} }), send: (id, text) => sent.push([id, text]),
  };
  const source = createEngineSource(AGENTS.find((a) => a.engine === 'codex'), {
    vscode, manager, backend: { listSessions: async () => [], onDidChangeSessions: () => ({ dispose() {} }), engineOf: (id) => (id === A ? 'codex' : '') },
    messages: { madeRequest: () => false, draft: async () => ({ outcome: 'drafted' }) },
    planAsks: () => planAsks, open: async () => true, isChatTab: () => false, sessionOfUri: () => '', folders: () => [], log: () => {},
  }).source;
  return { source, sent };
}

test('a Codex conversation whose plan asks the user a question it has not answered takes no message from another conversation, in a window', async () => {
  const asking = codexSource({ runsUnasked: () => false, hasThread: () => true, readOnly: () => '' }, { planAsks: true });
  assert.deepEqual(await asking.source.deliverAnswer(A, MESSAGE), { outcome: 'notReceived', reason: WAITING });
  assert.deepEqual(await asking.source.deliverAnswer(A, 'My own answer.'), { outcome: 'submitted' }, "the user's own answer still goes");
  const free = codexSource({ runsUnasked: () => false, hasThread: () => true, readOnly: () => '' });
  assert.deepEqual(await free.source.deliverAnswer(A, MESSAGE), { outcome: 'submitted' });
});

test("a read-only Codex sub-agent takes nothing from elsewhere, though its approvals are known, in a window", async () => {
  const sub = codexSource({ runsUnasked: () => false, hasThread: () => true, readOnly: () => 'This sub-agent takes no message of its own.' });
  assert.deepEqual(await sub.source.deliverAnswer(A, MESSAGE), { outcome: 'notReceived', reason: NO_BOX });
  assert.deepEqual(sub.sent, []);
});

/* The conversation host's moduleApi() over one record of conversation A of `engine`. */
function hostApi(conv, engine = 'codex') {
  const sent = [];
  const rec = { key: `${engine}:${A}`, id: A, engine, conv, clients: new Set(), ring: { all: () => [{ type: 'turnStart' }] } };
  const { api } = createModuleApi({ records: new Map([[rec.key, rec]]), backend: () => null, stateOf: () => 'stopped', send: (k, text) => { sent.push([k, text]); return Promise.resolve(); },
    actions: { run: async () => ({ outcome: 'noWindow' }) }, runsUnasked: () => false, log: () => {} });
  return { api, sent, key: rec.key };
}

test('in the conversation host too: a plan question unanswered, or a read-only sub-agent, takes no message from another conversation', async () => {
  const home = fs.mkdtempSync(path.join(os.tmpdir(), 'alive-gaps-codex-'));
  const was = process.env.CODEX_HOME;
  process.env.CODEX_HOME = home;
  try {
    const dir = path.join(home, 'plugins', 'data', 'agent-work-plan-agent-tower');
    fs.mkdirSync(dir, { recursive: true });
    fs.writeFileSync(path.join(dir, `${A}.json`), JSON.stringify({ format: 1, nodes: [{ title: 'Pick a name', state: 'waiting', waitingOn: 'user', question: 'Which name?', asked: new Date(5000).toISOString() }] }));
    const conv = { status: 'idle', lastUserAt: 1000, runsUnasked: () => false, readOnly: () => '' };
    const asked = hostApi(conv);
    assert.deepEqual(await asked.api.deliver(asked.key, MESSAGE), { outcome: 'notReceived', reason: WAITING, waiting: true });
    conv.lastUserAt = 9000;
    assert.equal((await asked.api.deliver(asked.key, MESSAGE)).outcome, 'submitted', 'once the user has written since, it takes one');
    const sub = hostApi({ status: 'idle', lastUserAt: 9000, runsUnasked: () => false, readOnly: () => 'This sub-agent takes no message of its own.' });
    assert.deepEqual(await sub.api.deliver(sub.key, MESSAGE), { outcome: 'notReceived', reason: NO_BOX });
    assert.deepEqual(sub.sent, []);
  } finally {
    if (was === undefined) delete process.env.CODEX_HOME; else process.env.CODEX_HOME = was;
  }
});

/* ── The Codex source's open action says why it failed ── */
test("the Codex source's open action that fails says why, so the session list's warning has a reason", async () => {
  const manager = { has: () => false, get: () => null, snapshot: () => null, list: () => [], panelOf: () => null, onDidChange: () => ({ dispose() {} }) };
  const source = createEngineSource(AGENTS.find((a) => a.engine === 'codex'), {
    vscode, manager, backend: { listSessions: async () => [], onDidChangeSessions: () => ({ dispose() {} }), engineOf: () => 'codex' },
    open: async () => false, isChatTab: () => false, sessionOfUri: () => '', folders: () => [], log: () => {},
  }).source;
  assert.deepEqual((await source.runSessionAction('open', [A], { where: 'tab' })).results,
    [{ sessionId: A, outcome: 'failed', reason: 'Codex could not open that conversation in a tab' }]);
});

/* ── A message request confirmed from a call made minutes before, as when its approval waited ── */
test("a Codex conversation's message_conversation call made two minutes before its request, its approval in between, confirms the request", async () => {
  const { createMessageChecks } = require('../../src/host/messages');
  let t = 1000000;
  const c = createMessageChecks({ now: () => t, confirmMs: 100, pollMs: 20, isOpen: () => true, engineOf: () => 'codex' });
  const listeners = new Set();
  c.track(A, { on(fn) { listeners.add(fn); return () => listeners.delete(fn); } });
  const fire = (ev) => { for (const fn of listeners) fn(ev); };
  const to = 'opencode:ses_0000dddd0001AAAAAAAA';
  fire({ type: 'toolCall', id: 'mcp-1', name: 'work_plan_message_conversation', input: { to, text: 'Run the tests.' }, at: t });
  t += 60000;
  fire({ type: 'permission', requestId: 'p1', request: { tool: 'work_plan_message_conversation' } });
  t += 60000;
  fire({ type: 'permissionSettled', requestId: 'p1' });
  assert.equal(await c.madeRequest(A, 'send', 'Run the tests.', { to, at: t, via: 'tool' }), true);
});
