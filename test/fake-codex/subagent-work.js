// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * The part of the stand-in app-server (test/fake-codex-app-server.js) that the checks of a sub-agent's commands use
 * (test/parts/96zp-codex-subagent-work.js), as Codex 0.177.4 reports them: a multi-agent v2 sub-agent's spawn and
 * started activity come in its parent's turn, with no thread/started of the sub-agent; every notification of the
 * sub-agent's own thread comes to the client too. A command it runs through unified exec is item/started (source
 * unifiedExecStartup) in its thread, and item/completed once the process ends or is stopped; Codex lists it with
 * thread/backgroundTerminals/list of the sub-agent's thread in the sub-agent's turn and after it, stops one with
 * thread/backgroundTerminals/terminate and all of a thread's with thread/backgroundTerminals/clean.
 *
 * The text of the message that starts a turn:
 *   "agent work: spawn"   spawns the sub-agent Boyle (/root/cx_sleeper) and ends the turn while it works
 *   "agent work: hold"    spawns it and stays in progress until turn/interrupt
 * Requests the checks send ({ parent } names the conversation whose sub-agent it is):
 *   test/workCommand { parent, grand?, item, command, source?, processId?, quiet? }   the sub-agent (its own sub-agent
 *        with `grand`) starts a command: item/started in its thread, unless `quiet`; Codex lists it from then on
 *   test/workEnd { parent, grand?, item, quiet? }   the command ends: item/completed, unless `quiet`; Codex no longer
 *        lists it
 *   test/workGrand { parent }   the sub-agent spawns one of its own (Hooke, /root/cx_sleeper/cx_helper): its started
 *        activity in the sub-agent's thread; answers { id }
 *   test/workSeed { parent, child, terms: [{ item, command, processId }] }   a sub-agent of `parent` Codex keeps from an
 *        earlier window, running those commands, with no notification
 *   test/workIdle { parent }   the sub-agent's turn ends (completed): thread/status/changed idle and turn/completed
 *   test/workLog {}   answers { requests: [[method, threadId, processId?]] } of the terminal requests in order
 *   test/workNoTerminate { on }   thread/backgroundTerminals/terminate answers unknown method while on
 */
const kids = new Map();
const held = new Map();
/* Per sub-agent thread: its parent, and its commands Codex lists, item -> { command, processId }. */
const threads = new Map();
const order = [];
let noTerminate = false;

const spawn = (parent, path, nick, depth) => ({ subAgent: { thread_spawn: { parent_thread_id: parent, depth, agent_path: path, agent_nickname: nick, agent_role: null } } });
const threadOf = (p) => { const k = kids.get(p.parent); return k ? (p.grand ? k.grand : k.id) : ''; };

function startCommand(fake, thread, p) {
  const t = threads.get(thread);
  if (!t) return false;
  const item = String(p.item);
  if ((p.source || 'unifiedExecStartup') === 'unifiedExecStartup') t.terms.set(item, { command: String(p.command || ''), processId: String(p.processId || '') });
  if (!p.quiet) {
    fake.send({ method: 'item/started', params: { threadId: thread, turnId: t.turn, startedAtMs: 1797000400000, item: { type: 'commandExecution', id: item,
      command: `/bin/bash -lc "${String(p.command || '').replace(/"/g, '\\"')}"`, cwd: '/w', processId: p.processId || null, source: p.source || 'unifiedExecStartup',
      status: 'inProgress', commandActions: [], aggregatedOutput: null, exitCode: null, durationMs: null } } });
  }
  return true;
}
function endCommand(fake, thread, item, { quiet = false, status = 'completed', exitCode = 0 } = {}) {
  const t = threads.get(thread);
  if (!t) return;
  const had = t.terms.get(item);
  t.terms.delete(item);
  if (quiet || !had) return;
  fake.send({ method: 'item/completed', params: { threadId: thread, turnId: t.turn, completedAtMs: 1797000450000, item: { type: 'commandExecution', id: item,
    command: `/bin/bash -lc "${had.command}"`, cwd: '/w', processId: had.processId || null, source: 'unifiedExecStartup', status, commandActions: [],
    aggregatedOutput: '', exitCode, durationMs: 10 } } });
}

function handle(method, p, fake) {
  const reply = fake.reply;
  if (method === 'turn/start') {
    const text = ((p.input || []).find((c) => c.type === 'text') || {}).text || '';
    if (text !== 'agent work: spawn' && text !== 'agent work: hold') return false;
    const threadId = p.threadId;
    const turnId = `turn-agent-work-${fake.uuid()}`;
    const child = fake.uuid();
    kids.set(threadId, { id: child, grand: '' });
    threads.set(child, { parent: threadId, turn: `turn-child-${fake.uuid()}`, terms: new Map(), path: '/root/cx_sleeper', nick: 'Boyle', depth: 1, active: true });
    reply({ turn: { id: turnId, items: [], status: 'inProgress', error: null } });
    setImmediate(() => {
      const s = (m, params) => fake.send({ method: m, params: { threadId, turnId, ...params } });
      s('turn/started', { turn: { id: turnId, items: [], status: 'inProgress', error: null } });
      s('item/completed', { item: { type: 'subAgentActivity', id: `act-${child}`, kind: 'started', agentThreadId: child, agentPath: '/root/cx_sleeper', model: null, reasoningEffort: null } });
      fake.send({ method: 'thread/status/changed', params: { threadId: child, status: { type: 'active', activeFlags: [] } } });
      fake.send({ method: 'turn/started', params: { threadId: child, turn: { id: threads.get(child).turn, items: [], status: 'inProgress', error: null } } });
      if (text === 'agent work: hold') { held.set(turnId, threadId); return; }
      s('item/completed', { item: { type: 'agentMessage', id: `m-${child}`, text: 'A sub-agent runs the commands.' } });
      s('turn/completed', { turn: { id: turnId, items: [], status: 'completed', error: null } });
    });
    return true;
  }
  if (method === 'turn/interrupt' && held.has(p.turnId)) {
    const threadId = held.get(p.turnId);
    held.delete(p.turnId);
    reply({});
    fake.send({ method: 'turn/completed', params: { threadId, turn: { id: p.turnId, items: [], status: 'interrupted', error: null } } });
    return true;
  }
  if (method === 'test/workCommand') {
    if (!startCommand(fake, threadOf(p), p)) fake.fail(`no sub-agent of ${p.parent}`);
    else reply({});
    return true;
  }
  if (method === 'test/workEnd') {
    endCommand(fake, threadOf(p), String(p.item), { quiet: !!p.quiet });
    reply({});
    return true;
  }
  if (method === 'test/workGrand') {
    const k = kids.get(p.parent);
    if (!k) { fake.fail(`no sub-agent of ${p.parent}`); return true; }
    const grand = fake.uuid();
    k.grand = grand;
    threads.set(grand, { parent: k.id, turn: `turn-grand-${fake.uuid()}`, terms: new Map(), path: '/root/cx_sleeper/cx_helper', nick: 'Hooke', depth: 2 });
    reply({ id: grand });
    fake.send({ method: 'item/completed', params: { threadId: k.id, turnId: threads.get(k.id).turn, item: { type: 'subAgentActivity', id: `act-${grand}`, kind: 'started',
      agentThreadId: grand, agentPath: '/root/cx_sleeper/cx_helper', model: null, reasoningEffort: null } } });
    return true;
  }
  if (method === 'test/workSeed') {
    kids.set(p.parent, { id: p.child, grand: '' });
    threads.set(p.child, { parent: p.parent, turn: `turn-seed-${fake.uuid()}`, terms: new Map((p.terms || []).map((t) => [String(t.item), { command: t.command, processId: t.processId }])),
      path: '/root/cx_sleeper', nick: 'Boyle', depth: 1 });
    reply({});
    return true;
  }
  if (method === 'test/workIdle') {
    const id = threadOf(p);
    const t = threads.get(id);
    if (!t) { fake.fail(`no sub-agent of ${p.parent}`); return true; }
    t.active = false;
    reply({});
    fake.send({ method: 'thread/status/changed', params: { threadId: id, status: { type: 'idle' } } });
    fake.send({ method: 'turn/completed', params: { threadId: id, turn: { id: t.turn, items: [], status: 'completed', error: null } } });
    return true;
  }
  if (method === 'test/workLog') { reply({ requests: order.slice() }); return true; }
  if (method === 'test/workNoTerminate') { noTerminate = !!p.on; reply({}); return true; }
  if (method === 'thread/list' && p.ancestorThreadId && [...threads.values()].some((t) => t.parent === p.ancestorThreadId)) {
    const under = (id) => [...threads].filter(([, t]) => t.parent === id).flatMap(([cid, t]) => [[cid, t], ...under(cid)]);
    reply({ data: under(p.ancestorThreadId).map(([cid, t]) => ({ ...fake.thread(cid, '/w'), name: null, preview: '', parentThreadId: t.parent,
      source: spawn(t.parent, t.path, t.nick, t.depth), agentNickname: t.nick, status: t.active ? { type: 'active', activeFlags: [] } : { type: 'idle' } })), nextCursor: null });
    return true;
  }
  if (method === 'thread/backgroundTerminals/list') {
    const t = threads.get(p.threadId);
    order.push([method, p.threadId]);
    reply({ data: t ? [...t.terms].map(([item, c]) => ({ itemId: item, processId: c.processId, command: c.command, cwd: '/w', osPid: null, cpuPercent: null, rssKb: null })) : [], nextCursor: null });
    return true;
  }
  if (method === 'thread/backgroundTerminals/clean') {
    order.push([method, p.threadId]);
    reply({});
    const t = threads.get(p.threadId);
    /* As Codex: the answer first, the stopped commands' items about 50 ms later. */
    if (t) {
      const items = [...t.terms];
      setTimeout(() => { for (const [item] of items) { t.terms.set(item, items.find((x) => x[0] === item)[1]); endCommand(fake, p.threadId, item, { status: 'failed', exitCode: 143 }); } }, 30);
      t.terms.clear();
    }
    return true;
  }
  if (method === 'thread/backgroundTerminals/terminate') {
    order.push([method, p.threadId, p.processId]);
    if (noTerminate) { fake.fail('unknown method thread/backgroundTerminals/terminate'); return true; }
    const t = threads.get(p.threadId);
    const hit = t ? [...t.terms].find(([, c]) => c.processId === p.processId) : null;
    reply({ terminated: !!hit });
    if (hit) setTimeout(() => endCommand(fake, p.threadId, hit[0], { status: 'failed', exitCode: 143 }), 10);
    return true;
  }
  return false;
}

module.exports = { handle };
