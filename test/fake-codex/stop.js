// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * The part of the stand-in app-server (test/fake-codex-app-server.js) that the checks of a stop use
 * (test/parts/96z-codex-stop.js). It does what Codex 0.177.4 does: turn/interrupt ends the turn at once and leaves the
 * commands the turn runs going, as background terminals; thread/backgroundTerminals/clean answers first, and each
 * command it stopped ends after the next list of background terminals, which no longer has it, failed with exit code
 * 143.
 *
 * The text of the message that starts a turn:
 *   "stop: command"    runs a command through unified exec and stays in progress until turn/interrupt
 *   "stop: requests"   asks to approve a command, to grant permissions, for input and for an MCP server's form, and
 *                      stays in progress
 *   "stop: agents"     spawns the sub-agent test/stopChildren named as known, and stays in progress
 *   "stop: slow"       is answered only when test/stopRelease comes, and then stays in progress
 * Requests the checks send:
 *   test/stopChildren { parent, listed: [{ id, active, turn }], known: [{ id, turn }] }
 *                      the threads thread/list gives as spawned under `parent` (active or idle), and the sub-agent the
 *                      "stop: agents" turn spawns, which thread/list does not give; `turn` is the latest turn
 *                      thread/turns/list gives for each ({ id, status }, or null for none)
 *   test/stopLog       { order }: the answers to its requests ({ answer: method, threadId, result }) and the stops it
 *                      got ({ interrupt: threadId, turnId }, { clean: threadId }), in the order they came
 *   test/stopRelease   answers the turn/start of "stop: slow"
 *   test/stopNoClean { on }   thread/backgroundTerminals/clean is an unknown method while `on`
 */
/* A stop is noted after the answers read before it in the same chunk of input: those settle their promises first. */
const noteStop = (entry) => queueMicrotask(() => order.push(entry));
const commands = new Map();
const running = new Map();
const order = [];
const listed = new Map();
const known = new Map();
const turns = new Map();
let cleanedOut = [];
let slow = null;
let noClean = false;
let n = 0;

function commandOf(threadId, turnId) {
  const id = `exec-stop-${++n}`;
  const cmd = `sleep 25; echo done ${n}`;
  const item = { type: 'commandExecution', id, command: `/bin/bash -lc '${cmd}'`, cwd: '/w', processId: String(5100 + n), source: 'unifiedExecStartup',
    status: 'inProgress', commandActions: [{ type: 'unknown', command: cmd }], aggregatedOutput: null, exitCode: null, durationMs: null,
    startedAtMs: 1797000001000 + n * 1000, completedAtMs: null };
  commands.set(id, { threadId, turnId, item, cmd });
  return item;
}

function start(fake, threadId, turnId, text) {
  const s = (m, params) => fake.send({ method: m, params: { threadId, turnId, ...params } });
  running.set(turnId, threadId);
  s('turn/started', { turn: { id: turnId, items: [], status: 'inProgress', error: null } });
  if (text === 'stop: command') s('item/started', { item: commandOf(threadId, turnId), startedAtMs: Date.now() });
  if (text === 'stop: agents') {
    const kids = known.get(threadId) || [];
    s('item/started', { item: { type: 'collabAgentToolCall', id: `spawn-${++n}`, tool: 'spawnAgent', status: 'inProgress', senderThreadId: threadId,
      receiverThreadIds: kids.map((k) => k.id), prompt: 'Look into the parser', agentsStates: {} }, startedAtMs: Date.now() });
  }
  if (text === 'stop: requests') {
    const asked = (method, params) => fake.ask(method, { threadId, turnId, ...params }).then((result) => order.push({ answer: method, threadId, result }));
    asked('item/commandExecution/requestApproval', { itemId: 'stop-c1', kind: 'command', startedAtMs: Date.now(), command: 'make clean', cwd: '/w', reason: 'clean the build' });
    asked('item/permissions/requestApproval', { itemId: 'stop-p1', permissions: { network: { enabled: true } }, reason: 'download the fixtures' });
    asked('item/tool/requestUserInput', { itemId: 'stop-q1', isBlocking: true, autoResolutionMs: null,
      questions: [{ id: 'branch', header: 'Branch', question: 'Which branch?', isOther: false, isSecret: false, options: [{ label: 'main', description: '' }] }] });
    asked('mcpServer/elicitation/request', { serverName: 'docs', mode: 'form', message: 'Who are you?', requestedSchema: { type: 'object', properties: { name: { type: 'string' } } } });
  }
}

function handle(method, p, fake) {
  const reply = fake.reply;
  if (method === 'turn/start') {
    const text = ((p.input || []).find((c) => c.type === 'text') || {}).text || '';
    if (!text.startsWith('stop: ')) return false;
    const turnId = `turn-stop-${++n}`;
    const answer = () => reply({ turn: { id: turnId, items: [], status: 'inProgress', error: null } });
    if (text === 'stop: slow') { slow = () => { answer(); start(fake, p.threadId, turnId, text); }; return true; }
    answer();
    setImmediate(() => start(fake, p.threadId, turnId, text));
    return true;
  }
  if (method === 'test/stopRelease') { const go = slow; slow = null; reply({ released: !!go }); if (go) go(); return true; }
  if (method === 'test/stopLog') { reply({ order: order.slice() }); return true; }
  if (method === 'test/stopNoClean') { noClean = !!p.on; reply({}); return true; }
  if (method === 'test/stopChildren') {
    listed.set(p.parent, (p.listed || []).map((t) => ({ ...fake.thread(t.id, '/w'), source: 'subAgentThreadSpawn', parentThreadId: p.parent,
      status: t.active ? { type: 'active', activeFlags: [] } : { type: 'idle' } })));
    known.set(p.parent, p.known || []);
    for (const t of [...(p.listed || []), ...(p.known || [])]) turns.set(t.id, t.turn || null);
    reply({});
    return true;
  }
  if (method === 'turn/interrupt') {
    if (turns.has(p.threadId)) { noteStop({ interrupt: p.threadId, turnId: p.turnId }); reply({}); return true; }
    if (!running.has(p.turnId)) return false;
    noteStop({ interrupt: p.threadId, turnId: p.turnId });
    running.delete(p.turnId);
    reply({});
    fake.send({ method: 'turn/completed', params: { threadId: p.threadId, turn: { id: p.turnId, items: [], status: 'interrupted', error: null } } });
    return true;
  }
  if (method === 'thread/list' && p.ancestorThreadId) {
    reply({ data: listed.get(p.ancestorThreadId) || [], nextCursor: null });
    return true;
  }
  if (method === 'thread/turns/list' && turns.has(p.threadId)) {
    const t = turns.get(p.threadId);
    reply({ data: t ? [{ id: t.id, items: [], status: t.status, error: null }] : [], nextCursor: null });
    return true;
  }
  if (method === 'thread/backgroundTerminals/list') {
    reply({ data: [...commands.values()].filter((e) => e.threadId === p.threadId)
      .map((e) => ({ itemId: e.item.id, processId: e.item.processId, command: e.cmd, cwd: '/w', osPid: null, cpuPercent: null, rssKb: null })), nextCursor: null });
    /* What a clean stopped ends after this list, which no longer has it. */
    const out = cleanedOut.filter((e) => e.threadId === p.threadId);
    cleanedOut = cleanedOut.filter((e) => e.threadId !== p.threadId);
    for (const { threadId, turnId, item } of out) {
      fake.send({ method: 'item/completed', params: { threadId, turnId, completedAtMs: item.startedAtMs + 6500,
        item: { ...item, status: 'failed', exitCode: 143, aggregatedOutput: null, durationMs: 6500, completedAtMs: item.startedAtMs + 6500 } } });
    }
    return true;
  }
  if (method === 'thread/backgroundTerminals/clean') {
    if (noClean) return false;
    noteStop({ clean: p.threadId });
    for (const [id, e] of [...commands]) if (e.threadId === p.threadId) { commands.delete(id); cleanedOut.push(e); }
    reply({});
    return true;
  }
  return false;
}

module.exports = { handle };
