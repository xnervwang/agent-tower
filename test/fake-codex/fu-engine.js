// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * The stand-in app-server's answers for test/parts/96zzf-codex-fu-engine.js, loaded through FAKE_CODEX_EXTRA. It keeps
 * the turns of its own (what it is asked for and what it starts), with their items, so that thread/turns/list,
 * thread/read, thread/revert and thread/rollback read and change them as Codex does.
 *
 *   turn/start "buffer..."     a turn that stays in progress, its reply held, until turn/interrupt; "buffer-old"
 *                              whose thread/revert this Codex does not have, "buffer-stuck" whose turn/interrupt fails
 *   turn/start "elsewhere"     a turn that ends at once, after which another client's turn starts in the conversation
 *                              and stays in progress, its message "From another window."
 *   turn/start "figures"       a turn with an approved and a denied automatic review and a reply citing a memory
 *   turn/start "spawn"         a turn that spawns sub-agent <thread>-child on gpt-mini, whose own turn then changes a
 *                              file; "spawn-plain" spawns <thread>-plain without naming a model
 *   fake/child                 { threadId, turnId, diff? }: a turn of a sub-agent starts, and with `diff` reports it
 *   any other turn/start       a turn that replies "Done." and ends, as one of turnTrigger safety_buffer_retry does
 *   thread/settings/update     taken
 *   thread/list (ancestor)     the sub-agents a "spawn" turn of that thread spawned, with their roles
 *   app/list                   two pages of apps, some not accessible or not enabled
 */
const textOf = (params) => ((params.input || []).find((c) => c.type === 'text') || {}).text || '';
/* Thread id -> its turns, oldest first: { id, status, startedAt, completedAt, error, items, text }. */
const turns = new Map();
/* Turns of this module in progress, by id: the thread they are in. */
const waiting = new Map();
/* Parent thread id -> its sub-agents: [{ id, role }]. */
const children = new Map();
let n = 0;

const turnsOf = (threadId) => { if (!turns.has(threadId)) turns.set(threadId, []); return turns.get(threadId); };
const userMessage = (turnId, content) => ({ type: 'userMessage', id: `u-${turnId}`, content });
const record = (threadId, turnId, input, text) => {
  const t = { id: turnId, status: 'inProgress', startedAt: 1797300000 + n, completedAt: null, error: null, items: [userMessage(turnId, input)], text };
  turnsOf(threadId).push(t);
  return t;
};

function endTurn(fake, threadId, t, status = 'completed') {
  t.status = status;
  t.completedAt = 1797300000 + n + 1;
  fake.send({ method: 'turn/completed', params: { threadId, turn: { id: t.id, items: [], status, error: null, startedAt: t.startedAt, completedAt: t.completedAt, durationMs: 1000 } } });
}

function run(fake, threadId, t) {
  const say = (method, params) => fake.send({ method, params: { threadId, turnId: t.id, ...params } });
  say('turn/started', { turn: { id: t.id, items: [], status: 'inProgress', error: null } });
  const item = (it) => { t.items.push(it); say('item/completed', { item: it, completedAtMs: Date.now() }); };
  if (t.text.startsWith('buffer')) { waiting.set(t.id, threadId); return; }
  if (t.text === 'figures') {
    const review = (id, status, command, started, done) => {
      const base = { reviewId: id, targetItemId: `c-${id}`, action: { type: 'command', source: 'shell', command, cwd: '/w' }, startedAtMs: started };
      say('item/autoApprovalReview/started', { ...base, review: { status: 'inProgress', riskLevel: null, userAuthorization: null, rationale: null } });
      say('item/autoApprovalReview/completed', { ...base, completedAtMs: done, decisionSource: 'agent', review: { status, riskLevel: 'low', userAuthorization: 'high', rationale: status === 'approved' ? 'Reading is fine.' : null } });
    };
    review('r1', 'approved', 'cat README.md', 1000, 1300);
    review('r2', 'denied', 'rm -rf /w/out', 2000, 2500);
    item({ type: 'agentMessage', id: `a-${t.id}`, text: 'Done.', memoryCitation: { entries: [{ path: '/m/notes.md', lineStart: 2, lineEnd: 4, note: 'Small commits.' }], threadIds: [] } });
    endTurn(fake, threadId, t);
    return;
  }
  if (t.text === 'spawn' || t.text === 'spawn-plain') {
    const plain = t.text === 'spawn-plain';
    const child = `${threadId}-${plain ? 'plain' : 'child'}`;
    children.set(threadId, [...(children.get(threadId) || []).filter((c) => c.id !== child), { id: child, role: plain ? 'default' : 'explorer' }]);
    item({ type: 'collabAgentToolCall', id: `s-${t.id}`, tool: 'spawnAgent', status: 'completed', senderThreadId: threadId, receiverThreadIds: [child],
      prompt: 'Look around', model: plain ? null : 'gpt-mini', reasoningEffort: null, agentsStates: { [child]: { status: 'running', message: null } } });
    endTurn(fake, threadId, t);
    return;
  }
  item({ type: 'agentMessage', id: `a-${t.id}`, text: 'Done.' });
  endTurn(fake, threadId, t);
  if (t.text === 'elsewhere') {
    n++;
    const other = record(threadId, `turn-other-${n}`, [{ type: 'text', text: 'From another window.', text_elements: [] }], 'buffer-other');
    other.items[0].clientId = null;
    run(fake, threadId, other);
  }
}

const listed = (threadId, desc) => {
  const all = turnsOf(threadId).map(({ text, ...t }) => ({ ...t, items: t.items.slice() }));
  return desc ? all.reverse() : all;
};

function handle(method, params, fake) {
  if (method === 'thread/settings/update') { fake.reply({}); return true; }
  if (method === 'turn/start') {
    n++;
    /* A retry of a held reply runs as any other turn does. */
    const t = record(params.threadId, `turn-fu-${n}`, params.input || [], params.turnTrigger === 'safety_buffer_retry' ? 'retried' : textOf(params));
    fake.reply({ turn: { id: t.id, items: [], status: 'inProgress', error: null } });
    setImmediate(() => run(fake, params.threadId, t));
    return true;
  }
  if (method === 'turn/interrupt' && waiting.has(params.turnId)) {
    const threadId = waiting.get(params.turnId);
    const t = turnsOf(threadId).find((x) => x.id === params.turnId);
    if (t && t.text === 'buffer-stuck') { fake.fail('no active turn to interrupt'); return true; }
    waiting.delete(params.turnId);
    fake.reply({});
    if (t) endTurn(fake, threadId, t, 'interrupted');
    return true;
  }
  /* The notices come before the answer, so that they have been heard once the request is answered. */
  if (method === 'fake/child') {
    fake.send({ method: 'turn/started', params: { threadId: params.threadId, turn: { id: params.turnId, items: [], status: 'inProgress', error: null } } });
    if (params.diff) fake.send({ method: 'turn/diff/updated', params: { threadId: params.threadId, turnId: params.turnId, diff: params.diff } });
    fake.reply({});
    return true;
  }
  if (method === 'thread/turns/list' && turns.has(params.threadId)) {
    const all = listed(params.threadId, params.sortDirection !== 'asc');
    fake.reply({ data: params.limit ? all.slice(0, params.limit) : all, nextCursor: null });
    return true;
  }
  if (method === 'thread/revert' && turns.has(params.threadId)) {
    const list = turnsOf(params.threadId);
    const at = list.findIndex((t) => t.id === params.beforeTurnId);
    if (at >= 0 && list[at].text === 'buffer-old') { fake.fail('unknown method thread/revert'); return true; }
    if (at >= 0) list.splice(at);
    fake.reply({ thread: { ...fake.thread(params.threadId, '/w'), turns: [] } });
    return true;
  }
  if (method === 'thread/rollback' && turns.has(params.threadId)) {
    const list = turnsOf(params.threadId);
    list.splice(Math.max(0, list.length - (Number(params.numTurns) || 1)));
    fake.reply({ thread: { ...fake.thread(params.threadId, '/w'), turns: [] } });
    return true;
  }
  if (method === 'thread/list' && params.ancestorThreadId && children.has(params.ancestorThreadId)) {
    const parent = params.ancestorThreadId;
    fake.reply({ data: children.get(parent).map((c) => ({ ...fake.thread(c.id, '/w'), parentThreadId: parent, agentNickname: 'Scout', agentRole: c.role,
      source: { subAgent: { thread_spawn: { parent_thread_id: parent, depth: 1, agent_nickname: 'Scout', agent_role: c.role } } } })), nextCursor: null });
    return true;
  }
  if (method === 'app/list') {
    const app = (id, more) => ({ id, name: id[0].toUpperCase() + id.slice(1), description: null, isAccessible: true, isEnabled: true, pluginDisplayNames: [], ...more });
    if (!params.cursor) {
      fake.reply({ data: [app('drive', { description: 'Files in Drive', appMetadata: { developer: 'Drive Inc.' }, branding: { developer: 'Other', isDiscoverableApp: true } }),
        app('mail', { isEnabled: false }), app('chat', { isAccessible: false })], nextCursor: 'page-2' });
    } else {
      fake.reply({ data: [app('calendar', { branding: { developer: 'Cal Co.', isDiscoverableApp: true } })], nextCursor: null });
    }
    return true;
  }
  return false;
}

module.exports = { handle };
