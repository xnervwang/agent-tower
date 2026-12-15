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

/* ── A supervisor's model change to a Codex conversation: Codex Plus's refusals and notice ── */
test("a supervisor's model change to a Codex conversation is refused in Codex Plus's words, and its notice is Codex Plus's in Simplified and Traditional Chinese", async () => {
  const { createSetModel, noticeText, languageOf } = require('../../src/host/set-model');
  const models = [{ id: 'codex/gpt-5.5', name: 'GPT-5.5' }, { id: 'codex/gpt-5.5-mini', name: 'GPT-5.5 mini' }];
  const conv = { modelName: 'codex/gpt-5.5', options: () => [{ id: 'effort', value: 'medium', values: [{ value: 'low' }, { value: 'medium' }, { value: 'high' }] }] };
  const manager = { get: (id) => (id === A ? { conversation: conv, state: 'stopped' } : null), snapshot: () => null };
  const files = { currentOf: (c) => ({ model: c.modelName, effort: 'medium', efforts: ['low', 'medium', 'high'] }), read: () => null, write() {}, writeKept() {} };
  const sm = createSetModel({ manager, models: async () => models, engineOf: () => 'codex', files, keep: async () => true });
  const by = { key: 'codex:lead', title: 'Lead' };
  assert.equal((await sm.setModel(A, { model: 'gpt-9', by })).reason, 'Codex has no model gpt-9 for this conversation; it can switch to gpt-5.5, gpt-5.5-mini');
  assert.equal((await sm.setModel(A, { effort: 'max', by })).reason, 'GPT-5.5 takes the efforts low, medium, high, not max');
  assert.equal(noticeText('zh', { supervisor: 'Lead', conversation: 'Docs', label: 'GPT-5.5', effort: 'high' }), '主管「Lead」照你的要求把「Docs」的模型改成了 GPT-5.5，思考档位 high。');
  assert.equal(noticeText('zh-tw', { supervisor: 'Lead', conversation: 'Docs', label: 'GPT-5.5', effort: 'high' }), '主管「Lead」照你的要求把「Docs」的模型改成了 GPT-5.5，思考程度 high。');
  assert.equal(noticeText('zh-tw', { supervisor: 'Lead', conversation: 'Docs', label: 'GPT-5.5', effort: '' }), '主管「Lead」照你的要求把「Docs」的模型改成了 GPT-5.5。');
  assert.deepEqual([languageOf('auto', 'zh-tw'), languageOf('chinese', 'zh-hk'), languageOf('auto', 'zh-cn')], ['zh-tw', 'zh-tw', 'zh']);
});

/* ── The work plan off in Codex (M449, M463, M515): no model change, and the host's Codex source does not supervise ── */
test("a supervisor's model change to a Codex conversation is refused while the work plan is off, as Codex Plus keeps no model file then", async () => {
  const { createSetModel } = require('../../src/host/set-model');
  const brand = require('../../src/brand');
  const kept = [];
  const sm = createSetModel({ manager: { get: () => null, snapshot: () => null }, models: async () => [{ id: 'codex/gpt-5.5', name: 'GPT-5.5' }], engineOf: () => 'codex',
    files: { currentOf: () => null, read: () => ({}), write() {}, writeKept() {} }, keep: async (id, c) => { kept.push(c); return true; }, planOn: () => false });
  const r = await sm.setModel(A, { model: 'gpt-5.5', by: { key: 'codex:lead', title: 'Lead' } });
  assert.deepEqual([r.outcome, r.reason, kept], ['refused', `${brand.displayName} keeps no model file here, as the work plan is off`, []]);
});

test("the conversation host's Codex source lists 'supervise' only while Codex has the plugin and the settings a window wrote keep the plan on", () => {
  const { createChecks } = require('../../../src/agent-host/checks');
  const names = require('../../../src/engines/codex/plugin-names');
  const home = fs.mkdtempSync(path.join(os.tmpdir(), 'alive-gaps-codex-'));
  try {
    const api = { conversations: () => [], onEvent: () => ({ dispose() {} }), sourceIdOf: (e) => e, engineOfSource: (s) => s, record: () => null, deliver: async () => ({}) };
    const make = () => createChecks(api, { engines: ['codex', 'claude'], codexHome: () => home });
    const of = (c) => [c.registry.get('codex').features.includes('supervise'), c.registry.get('claude').features.includes('supervise')];
    let c = make();
    assert.deepEqual(of(c), [false, true], 'no plugin installed in Codex: the Codex source does not supervise; Claude Code\'s does');
    c.dispose();
    fs.mkdirSync(path.join(names.cacheDir(home), '1.0.0', '.codex-plugin'), { recursive: true });
    c = make();
    assert.deepEqual(of(c), [true, true], 'with the plugin installed and no settings written, it does');
    c.dispose();
    fs.mkdirSync(names.planDir(home), { recursive: true });
    fs.writeFileSync(path.join(names.planDir(home), 'config.json'), JSON.stringify({ enabled: false, unloaded: false }));
    c = make();
    assert.deepEqual(of(c), [false, true], 'with the work plan off in the settings a window wrote, it does not');
    c.dispose();
  } finally { fs.rmSync(home, { recursive: true, force: true }); }
});
