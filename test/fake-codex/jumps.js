// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * The stand-in app-server (test/fake-codex-app-server.js) loads this add-on through FAKE_CODEX_EXTRA to send messages
 * in Codex 0.177.4 formats for the window step (test/vscode/chat/lib/cx-jumps.js) that watches for parts of a Codex
 * page that move as the page updates.
 *
 * A turn whose message begins with WORD stays in progress and skips lines already in the file named by FAKE_CODEX_JUMPS
 * because they belong to an earlier turn; as the step appends command lines, the turn carries out each new line in
 * order, finishing one before it reads the next:
 *   think <id>            a thinking item with a two-part summary, then completed
 *   stream <id> <n>       a reply item streamed in n deltas, 40ms apart, then completed
 *   cmd <id>              a command that starts and keeps running; cmdend <id> ends it
 *   slow <id> <ms>        a command that runs `ms` milliseconds and ends
 *   quick <id> <n> <ms>   n commands, one after the other, each running `ms` milliseconds
 *   exec <id>             a command run through Codex's unified exec, counted among the turn's terminals; execend <id>
 *                         ends it
 *   approve <id>          a command that asks for approval, and runs once it is allowed; the next line waits for it
 *   ask <id>              a question from the model (request_user_input); the next line waits for the answer
 *   agent <id>            a sub-agent spawned and working; agentdone <id> ends it
 *   keep <id>             a command through unified exec that runs on after the turn's end, listed by
 *                         thread/backgroundTerminals/list, as Codex runs a command the model stopped waiting on;
 *                         bgend <id> ends it; its item/completed carries the turn it started in
 *   plan <n>              the plan, with step n in progress
 *   usage <tokens>        the thread's tokens in use, of a 400000-token window
 *   slowstart <ms>        the next turn to start says so (turn/started) `ms` milliseconds after it was asked for, as an
 *                         app-server on a slow machine can, while turn/start itself is answered at once
 *   slowlist <ms>         the next thread/backgroundTerminals/list is answered `ms` milliseconds late, as on a slow
 *                         machine
 *   end                   the turn ends
 * turn/interrupt ends such a turn at once with status interrupted and stops reading its lines; a line already under
 * way (a stream, say) still sends the rest of its messages. Each such turn, once it has counted the lines already in
 * the file, appends its id as a line to `<file>.started`, so that the step writes the lines for the turn after that.
 *
 * And conversations to open, by thread id (THREADS): SHORT, three turns; LONG, sixty turns with long replies; COMPACT,
 * thirty turns with Codex's compaction in two of them; RUNNING, eight turns of which the last is still in progress, its
 * reply still streaming in deltas once the conversation is resumed. thread/turns/list pages their turns as Codex 0.177
 * does, newest first with sortDirection 'desc' and oldest first otherwise (test/fake-codex/longhist.js).
 */
const fs = require('fs');
/* The model provider the stand-in reports for a conversation (thread-provider.js). */
const PROVIDER = require('./thread-provider');

const WORD = 'Jump watch';
const T0 = 1797000000;
const THREADS = Object.freeze({
  SHORT: '01a2b0b0-0000-7000-8000-000000000003',
  LONG: '01a2b0b0-0000-7000-8000-000000000060',
  COMPACT: '01a2b0b0-0000-7000-8000-000000000030',
  RUNNING: '01a2b0b0-0000-7000-8000-000000000008',
});

/* Fixed words for replies; para(seed, n) is a paragraph of n of them. */
const WORDS = ['parser', 'totals', 'rounding', 'month', 'ledger', 'report', 'column', 'offset', 'value', 'rows', 'check', 'branch', 'cache', 'index', 'range'];
function para(seed, n) {
  const out = [];
  for (let i = 0; i < n; i++) out.push(WORDS[(seed * 7 + i * 3) % WORDS.length]);
  return `${out.join(' ')}.`;
}
function longReply(i) {
  return [`Reply ${i}: ${para(i, 30)}`, `- ${para(i + 1, 8)}\n- ${para(i + 2, 9)}\n- ${para(i + 3, 7)}`,
    '```js\nfunction monthly(total) {\n  return Math.round(total / 12 * 100) / 100;\n}\n```', para(i + 4, 40)].join('\n\n');
}
const userMsg = (id, text) => ({ type: 'userMessage', id, content: [{ type: 'text', text, text_elements: [] }] });
const command = (id, title, status = 'completed') => ({ type: 'commandExecution', id, command: title, cwd: '/w', status, commandActions: [{ type: 'unknown', command: title }],
  aggregatedOutput: status === 'completed' ? 'ok\n' : null, exitCode: status === 'completed' ? 0 : null, durationMs: status === 'completed' ? 800 : null, processId: null, source: 'agent' });

/* Conversation `id`'s turns, oldest first; `place` is a turn's position in the rollout, which thread/turns/list uses
   for paging. */
function turnsOf(id) {
  const n = id === THREADS.SHORT ? 3 : id === THREADS.LONG ? 60 : id === THREADS.COMPACT ? 30 : id === THREADS.RUNNING ? 8 : 0;
  const out = [];
  let place = 10;
  for (let i = 1; i <= n; i++) {
    const tid = `${id.slice(-4)}-turn-${i}`;
    const long = id === THREADS.LONG || id === THREADS.COMPACT;
    const items = [userMsg(`u-${i}`, `Message ${i}`)];
    if (i % 3 === 0) items.push({ type: 'reasoning', id: `r-${i}`, summary: [`Reading the ${WORDS[i % WORDS.length]}`], content: [] });
    if (i % 2 === 0) items.push(command(`c-${i}`, `npm test -- ${WORDS[i % WORDS.length]}`));
    if (id === THREADS.COMPACT && (i === 10 || i === 20)) items.push({ type: 'contextCompaction', id: `cc-${i}` });
    const running = id === THREADS.RUNNING && i === n;
    items.push({ type: 'agentMessage', id: `a-${i}`, text: running ? 'Working on it: ' : long ? longReply(i) : `Reply ${i}: ${para(i, 12)}` });
    out.push({ id: tid, rootTurnId: tid, status: running ? 'inProgress' : 'completed', error: null, startedAt: T0 + i * 60, completedAt: running ? null : T0 + i * 60 + 5,
      durationMs: running ? null : 5000, items, place: place += 10 });
  }
  return out;
}
const known = (id) => Object.values(THREADS).includes(id);
const cursorOf = (id, place) => JSON.stringify({ requestedThreadId: id, rolloutOrdinal: place, includeAnchor: false, scope: { kind: 'turns' } });
const shown = ({ place, ...t }, full) => ({ ...t, items: full ? t.items : [], itemsView: full ? 'full' : 'notLoaded' });
function threadOf(id, turns) {
  const name = id === THREADS.SHORT ? 'Short one' : id === THREADS.LONG ? 'Long one' : id === THREADS.COMPACT ? 'Compacted one' : 'Running one';
  return { id, sessionId: id, preview: 'Message 1', name, cwd: '/w', createdAt: T0, updatedAt: T0 + 4000, recencyAt: T0 + 4000,
    status: id === THREADS.RUNNING ? { type: 'active', activeFlags: [] } : { type: 'idle' }, model: 'gpt-test', modelProvider: PROVIDER, source: 'vscode', path: null,
    historyMode: 'paginated', turns };
}

/* thread/resume, thread/read and thread/turns/list for the THREADS conversations; resuming RUNNING streams the rest of
   its last reply. */
const goingOn = new Set();
function openThread(method, params, fake) {
  const id = params && params.threadId;
  if (!known(id)) return false;
  const all = turnsOf(id);
  if (method === 'thread/resume') {
    fake.reply({ thread: threadOf(id, params.excludeTurns ? [] : all.map((t) => shown(t, true))), model: 'gpt-test', modelProvider: PROVIDER, reasoningEffort: 'medium',
      approvalPolicy: 'on-request', sandbox: { type: 'readOnly', networkAccess: false } });
    if (id === THREADS.RUNNING && !goingOn.has(id)) {
      goingOn.add(id);
      const turn = all[all.length - 1];
      let i = 0;
      const timer = setInterval(() => {
        if (i++ >= 40) {
          clearInterval(timer);
          fake.send({ method: 'turn/completed', params: { threadId: id, turn: { id: turn.id, items: [], status: 'completed', error: null } } });
          return;
        }
        fake.send({ method: 'item/agentMessage/delta', params: { threadId: id, turnId: turn.id, itemId: `a-${all.length}`, delta: `${WORDS[i % WORDS.length]} ` } });
      }, 80);
    }
    return true;
  }
  if (method === 'thread/read') {
    fake.reply({ thread: threadOf(id, params.includeTurns ? all.map((t) => shown(t, true)) : []) });
    return true;
  }
  if (method === 'thread/turns/list') {
    const desc = params.sortDirection === 'desc';
    const limit = Number(params.limit) > 0 ? Number(params.limit) : all.length;
    let at = params.cursor ? JSON.parse(params.cursor).rolloutOrdinal : null;
    const newest = all.length ? all[all.length - 1].place : 0;
    if (at !== null && at > newest) at = null;
    const list = desc ? all.filter((t) => at === null || t.place < at).reverse() : all.filter((t) => at === null || t.place > at);
    const page = list.slice(0, limit);
    fake.reply({ data: page.map((t) => shown(t, params.itemsView === 'full')), nextCursor: list.length > page.length ? cursorOf(id, page[page.length - 1].place) : null });
    return true;
  }
  return false;
}

/* Sub-agents started by `agent <id>` lines. */
const agents = new Map();
const live = new Map();
/* Commands from `keep <id>` lines, which run on after their turn. */
const kept = new Map();
/* Delays in milliseconds: before the next turn reports that it started (slowstart), and before the next list of
   background terminals is answered (slowlist). */
let startLag = 0;
let listLag = 0;
/* For model/list, MODELS uses the same display name pattern that Codex uses for its own models: the id with its parts
   capitalized, as in GPT-5.6-Sol for gpt-5.6-sol. Before the model list arrives, guessWidth in
   chat/media/codex-chrome.js uses that pattern to predict the model pill's display name from the conversation's model
   id. For gpt-test, MODELS uses GPT-Test and the base list in test/fake-codex-app-server.js uses GPT Test. */
const MODELS = Object.freeze([
  { id: 'gpt-test', model: 'gpt-test', displayName: 'GPT-Test', isDefault: true, hidden: false, inputModalities: ['text', 'image'], defaultReasoningEffort: 'medium',
    supportedReasoningEfforts: [{ reasoningEffort: 'low', description: 'Fast' }, { reasoningEffort: 'medium', description: '' }, { reasoningEffort: 'high', description: '' }] },
  { id: 'gpt-other', model: 'gpt-other', displayName: 'GPT-Other', isDefault: false, hidden: false, inputModalities: ['text'], defaultReasoningEffort: 'low', supportedReasoningEfforts: [] },
  { id: 'gpt-mini', model: 'gpt-mini', displayName: 'GPT-Mini', isDefault: false, hidden: false, inputModalities: ['text'], defaultReasoningEffort: 'low',
    supportedReasoningEfforts: [{ reasoningEffort: 'low', description: '' }, { reasoningEffort: 'medium', description: '' }] },
]);

function handle(method, params, fake) {
  if (method === 'model/list') { fake.reply({ data: MODELS, nextCursor: null }); return true; }
  if (openThread(method, params, fake)) return true;
  if (method === 'turn/interrupt' && live.has(params.turnId)) {
    fake.reply({});
    live.get(params.turnId)();
    live.delete(params.turnId);
    fake.send({ method: 'turn/completed', params: { threadId: params.threadId, turn: { id: params.turnId, items: [], status: 'interrupted', error: null } } });
    return true;
  }
  if (method === 'thread/backgroundTerminals/list') {
    const data = [...kept.values()].filter((c) => c.threadId === params.threadId)
      .map((c) => ({ itemId: c.item.id, processId: c.item.processId, command: c.item.command, cwd: '/w', osPid: null, cpuPercent: null, rssKb: null }));
    const lag = listLag;
    listLag = 0;
    if (lag) setTimeout(() => fake.reply({ data, nextCursor: null }), lag); else fake.reply({ data, nextCursor: null });
    return true;
  }
  if (method === 'thread/list' && params.ancestorThreadId) {
    const rows = [...agents.values()].filter((a) => a.threadId === params.ancestorThreadId)
      .map((a) => ({ ...fake.thread(a.child, '/w'), name: null, preview: '', parentThreadId: a.threadId, agentNickname: a.name, status: a.status, createdAt: T0 + 100, updatedAt: T0 + 200,
        source: { subAgent: { thread_spawn: { parent_thread_id: a.threadId, depth: 1, agent_path: `/root/${a.name.toLowerCase()}`, agent_nickname: a.name, agent_role: null } } } }));
    if (!rows.length) return false;
    fake.reply({ data: rows, nextCursor: null });
    return true;
  }
  if (method !== 'turn/start') return false;
  const text = ((params.input || []).find((c) => c && c.type === 'text') || {}).text || '';
  if (!text.startsWith(WORD)) return false;
  const file = process.env.FAKE_CODEX_JUMPS || '';
  const threadId = params.threadId;
  const turnId = `turn-jw-${fake.uuid()}`;
  fake.reply({ turn: { id: turnId, items: [], status: 'inProgress', error: null } });
  const n = (m, p) => fake.send({ method: m, params: { threadId, turnId, ...p } });
  const lines = () => { try { return fs.readFileSync(file, 'utf8').split('\n').filter(Boolean); } catch (_) { return []; } };
  const wait = (ms) => new Promise((r) => setTimeout(r, ms));
  const cmd = (id, unified = false, title = unified ? 'npm run build' : `npm test -- ${id}`) => ({ type: 'commandExecution', id, command: title, cwd: '/w', status: 'inProgress',
    commandActions: [{ type: 'unknown', command: title }], aggregatedOutput: null, exitCode: null, durationMs: null, processId: unified ? `53-${id}` : null,
    source: unified ? 'unifiedExecStartup' : 'agent' });
  const ended = (c, ms = 600) => ({ ...c, status: 'completed', aggregatedOutput: 'ok\n', exitCode: 0, durationMs: ms });
  const PLAN = ['Read the parser', 'Fix the totals', 'Run the tests'];
  async function act(line) {
    const [what, a, b, c] = line.split(' ');
    if (what === 'think') {
      n('item/started', { item: { type: 'reasoning', id: a, summary: [], content: [] }, startedAtMs: Date.now() });
      n('item/reasoning/summaryPartAdded', { itemId: a, summaryIndex: 0 });
      n('item/reasoning/summaryTextDelta', { itemId: a, delta: 'Reading how the totals are rounded', summaryIndex: 0 });
      await wait(400);
      n('item/reasoning/summaryPartAdded', { itemId: a, summaryIndex: 1 });
      n('item/reasoning/summaryTextDelta', { itemId: a, delta: 'Checking the month boundaries', summaryIndex: 1 });
      await wait(400);
      n('item/completed', { item: { type: 'reasoning', id: a, summary: ['Reading how the totals are rounded', 'Checking the month boundaries'], content: [] }, completedAtMs: Date.now() });
    } else if (what === 'stream') {
      const count = Number(b) || 20;
      const words = [];
      n('item/started', { item: { type: 'agentMessage', id: a, text: '' }, startedAtMs: Date.now() });
      for (let i = 0; i < count; i++) {
        const w = i === count - 1 ? `done-${a}.` : `${WORDS[i % WORDS.length]}${i % 11 === 10 ? '\n\n' : ' '}`;
        words.push(w);
        n('item/agentMessage/delta', { itemId: a, delta: w });
        await wait(40);
      }
      n('item/completed', { item: { type: 'agentMessage', id: a, text: words.join('') }, completedAtMs: Date.now() });
    } else if (what === 'cmd') {
      n('item/started', { item: cmd(a), startedAtMs: Date.now() });
    } else if (what === 'cmdend') {
      n('item/completed', { item: ended(cmd(a)), completedAtMs: Date.now() });
    } else if (what === 'slow') {
      n('item/started', { item: cmd(a), startedAtMs: Date.now() });
      await wait(Number(b) || 3000);
      n('item/completed', { item: ended(cmd(a), Number(b) || 3000), completedAtMs: Date.now() });
    } else if (what === 'quick') {
      const count = Number(b) || 8, ms = Number(c) || 60;
      for (let i = 0; i < count; i++) {
        const id = `${a}-${i}`;
        n('item/started', { item: cmd(id), startedAtMs: Date.now() });
        await wait(ms);
        n('item/completed', { item: ended(cmd(id), ms), completedAtMs: Date.now() });
        await wait(10);
      }
    } else if (what === 'exec') {
      n('item/started', { item: cmd(a, true), startedAtMs: Date.now() });
    } else if (what === 'execend') {
      n('item/completed', { item: ended(cmd(a, true), 1500), completedAtMs: Date.now() });
    } else if (what === 'approve') {
      const item = cmd(a, false, `rm -rf build/${a}`);
      n('item/started', { item, startedAtMs: Date.now() });
      const reply = await fake.ask('item/commandExecution/requestApproval', { threadId, turnId, itemId: a, startedAtMs: Date.now(), command: item.command, cwd: '/w', reason: 'It deletes the build folder.' });
      const ok = reply && (reply.decision === 'accept' || reply.decision === 'acceptForSession');
      n('item/completed', { item: { ...item, status: ok ? 'completed' : 'declined', aggregatedOutput: ok ? 'removed\n' : null, exitCode: ok ? 0 : null }, completedAtMs: Date.now() });
    } else if (what === 'ask') {
      await fake.ask('item/tool/requestUserInput', { threadId, turnId, itemId: a, isBlocking: true, autoResolutionMs: null,
        questions: [{ id: 'format', header: 'Format', question: 'Which date format should the report use?', isOther: false, isSecret: false,
          options: [{ label: 'ISO 8601', description: 'Dates like 2024-03-09' }, { label: 'US', description: 'Dates like 03/09/2024' }] }] });
    } else if (what === 'agent') {
      const child = fake.uuid();
      const name = 'Boyle';
      const ag = { child, turnId, threadId, name, status: { type: 'active', activeFlags: [] } };
      agents.set(a, ag);
      const call = { type: 'collabAgentToolCall', id: `collab-${a}`, tool: 'spawnAgent', status: 'inProgress', senderThreadId: threadId, receiverThreadIds: [child],
        prompt: 'Check that the October totals add up.', model: null, reasoningEffort: null, agentsStates: {} };
      n('item/started', { item: call });
      fake.send({ method: 'thread/started', params: { thread: { ...fake.thread(child, '/w'), name: null, preview: '', parentThreadId: threadId, agentNickname: name,
        source: { subAgent: { thread_spawn: { parent_thread_id: threadId, depth: 1, agent_path: '/root/boyle', agent_nickname: name, agent_role: null } } }, status: ag.status } } });
      n('item/completed', { item: { ...call, status: 'completed', agentsStates: { [child]: { status: 'running', message: null } } } });
      n('item/completed', { item: { type: 'subAgentActivity', id: `act-${a}`, kind: 'started', agentThreadId: child, agentPath: '/root/boyle', model: null, reasoningEffort: null } });
    } else if (what === 'agentdone') {
      const ag = agents.get(a);
      if (ag) {
        ag.status = { type: 'idle' };
        fake.send({ method: 'thread/status/changed', params: { threadId: ag.child, status: ag.status } });
        n('item/completed', { item: { type: 'subAgentActivity', id: `act-${a}-done`, kind: 'completed', agentThreadId: ag.child, agentPath: '/root/boyle', model: null, reasoningEffort: null } });
      }
    } else if (what === 'keep') {
      const item = cmd(a, true, `npm run serve ${a}`);
      kept.set(a, { threadId, turnId, item });
      n('item/started', { item, startedAtMs: Date.now() });
    } else if (what === 'bgend') {
      const c2 = kept.get(a);
      if (c2) {
        kept.delete(a);
        fake.send({ method: 'item/completed', params: { threadId: c2.threadId, turnId: c2.turnId, item: ended(c2.item, 9000), completedAtMs: Date.now() } });
      }
    } else if (what === 'plan') {
      const at = Number(a) || 0;
      n('turn/plan/updated', { explanation: null, plan: PLAN.map((step, i) => ({ step, status: i < at ? 'completed' : i === at ? 'inProgress' : 'pending' })) });
    } else if (what === 'usage') {
      const t = Number(a) || 0;
      const u = { totalTokens: t, inputTokens: t - 100, cachedInputTokens: 0, cacheWriteInputTokens: 0, outputTokens: 100, reasoningOutputTokens: 0 };
      n('thread/tokenUsage/updated', { tokenUsage: { total: u, last: u, modelContextWindow: 400000 } });
    } else if (what === 'slowstart') {
      startLag = Math.max(0, Number(a) || 0);
    } else if (what === 'slowlist') {
      listLag = Math.max(0, Number(a) || 0);
    } else if (what === 'end') {
      n('turn/completed', { turn: { id: turnId, items: [], status: 'completed', error: null } });
    }
  }
  let done = lines().length, busy = false;
  if (file) { try { fs.appendFileSync(`${file}.started`, `${turnId}\n`); } catch (_) { /* the step waits for it in vain, and says so */ } }
  const lag = startLag;
  startLag = 0;
  const started = () => n('turn/started', { turn: { id: turnId, items: [], status: 'inProgress', error: null } });
  if (lag) setTimeout(started, lag); else setImmediate(started);
  const timer = setInterval(() => {
    if (busy) return;
    const all = lines();
    if (all.length <= done) return;
    const line = all[done++];
    busy = true;
    act(line).catch(() => {}).then(() => {
      busy = false;
      if (line === 'end') { clearInterval(timer); live.delete(turnId); }
    });
  }, 25);
  live.set(turnId, () => clearInterval(timer));
  return true;
}

module.exports = { handle, WORD, THREADS, turnsOf };
