// BSD 3-Clause License
// Copyright (c) 2026-2027, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * A stand-in `codex app-server` that the checks of src/engines/codex/ run against: it speaks the same JSON lines over
 * stdio and runs a turn the way Codex reports one. Started as `node fake-codex-app-server.js app-server`.
 *
 * Each request and notification it gets is appended to the file FAKE_CODEX_LOG names, one JSON line { method, params }.
 * The text of the message that starts a turn decides what the turn does:
 *   "approve"   asks to run a command and runs it only if it is approved
 *   "approve hidden"  the same for a command with characters in it that would not show as what they are
 *               (test/hidden-command.js)
 *   "ask"       asks a question and replies with the answer
 *   "wait"      stays in progress until turn/interrupt
 *   "fail"      fails with a context window error
 *   "edit <f>"  asks to change line 2 of file <f> and reports the change as applied or declined
 *   otherwise   reasons, replies with text, runs a command, changes a file, updates the plan and reports usage
 * thread/start and thread/resume report Codex's Read only settings, or, when FAKE_CODEX_MODE is set, the settings of
 * the mode it names: auto (Codex's default, approvals on request in the workspace sandbox) or granular.
 * When FAKE_CODEX_RESUME_POLICY is set, thread/resume reports the { approvalPolicy, sandbox } JSON it holds instead.
 * With FAKE_CODEX_RESUME_USAGE set the thread's token usage follows the answer at once, as Codex sends it.
 * Its conversations run on the model provider fake-codex/thread-provider.js names (FAKE_CODEX_THREAD_PROVIDER, openai
 * without it). FAKE_CODEX_THREAD_MODEL is the model thread/read and thread/resume give a thread it has not started (gpt-test
 * without it), FAKE_CODEX_PREVIEW the preview of the threads it gives (Fix the parser without it), and
 * FAKE_CODEX_SKILLS the JSON of config.toml's skills.config list that config/read gives. FAKE_CODEX_CHILD is
 * "<parent>:<child>", a sub-agent that thread/list gives for ancestorThreadId <parent>. Asked for a folder named
 * old-project (/old-project, or D:\\old-project as Windows resolves it), thread/list gives one conversation in it that
 * its list of the newest does not have.
 * FAKE_CODEX_HELD names a thread whose resume fails with the error Codex gives when another process holds it, and
 * FAKE_CODEX_RELEASING one whose first resume fails that way and whose next one succeeds, as when an exiting process lets
 * the lock go. FAKE_CODEX_HELD_BY_FILE names one whose resume fails that way while another process has its lock file in
 * CODEX_HOME open, as Codex keeps the file open while it holds a conversation; Windows alone tells that (heldByFile()),
 * elsewhere its resume succeeds. FAKE_CODEX_UNKEPT names threads, separated by commas, that Codex has no record of, as one started by an
 * earlier app-server and sent no message.
 * FAKE_CODEX_EXTRA names modules, separated by the path delimiter, that answer more methods before these do (one for
 * each part of the engine that needs them, under test/fake-codex/): each exports handle(method, params, fake) and
 * returns true when it answered. `fake` is { reply, fail, send, threads, thread, uuid, ask, asking, startConfigOf },
 * asking(cwd) the settings thread/start reports for a thread in folder `cwd`, startConfigOf(id) the `config` thread/start
 * of thread `id` asked for (null without one, or for a thread this app-server did not start).
 * FAKE_CODEX_KEEP names a file where it keeps what Codex keeps in a conversation's rollout: each thread that has had a
 * turn, with its turns, each with the message that started it, the items it completed and how it ended, and the count
 * its ids go on from. An app-server started later with the same file, as after a window's reload, reads them back:
 * thread/resume and thread/read give a thread it knows as it is, turns and all, and the ids it makes are none of the
 * kept ones. Without it, each app-server starts knowing no thread, and resumes one with the one earlier turn below.
 * With FAKE_CODEX_PAGES set as well, thread/turns/list pages a kept thread's turns as Codex 0.177 does
 * (src/engines/codex/history-read.js): newest first with sortDirection 'desc', `limit` turns a page, with their items
 * only for itemsView 'full', and a cursor that is JSON naming a place in the rollout (rolloutOrdinal), the turns before
 * it coming next; so a long conversation opens from its latest turns, as on Codex. Without it there is no
 * thread/turns/list, as on an older Codex, and a conversation is read whole.
 * FAKE_CODEX_START_MS is how many milliseconds thread/start takes to answer, as Codex takes a while to make a thread
 * (at once without it).
 */
const fs = require('fs');
const path = require('path');
const PROVIDER = require('./fake-codex/thread-provider');

const logFile = process.env.FAKE_CODEX_LOG || '';
const GRANULAR = Object.freeze({ granular: { sandbox_approval: false, rules: false, skill_approval: false, request_permissions: true, mcp_elicitations: true } });
const workspace = (cwd) => ({ type: 'workspaceWrite', writableRoots: [cwd], networkAccess: false, excludeTmpdirEnvVar: false, excludeSlashTmp: false });
function asking(cwd = '/w') {
  const mode = process.env.FAKE_CODEX_MODE || '';
  if (mode === 'auto') return { approvalPolicy: 'on-request', approvalsReviewer: 'user', sandbox: workspace(cwd) };
  if (mode === 'granular') return { approvalPolicy: GRANULAR, approvalsReviewer: 'user', sandbox: workspace(cwd) };
  return { approvalPolicy: 'on-request', sandbox: { type: 'readOnly', networkAccess: false } };
}
const held = process.env.FAKE_CODEX_HELD || '';
const releasing = process.env.FAKE_CODEX_RELEASING || '';
let released = false;
const heldWhileOpen = process.env.FAKE_CODEX_HELD_BY_FILE || '';
/* Whether another process has the lock file of thread `id` open: on Windows a file another process has open cannot be
   opened shared with no one (libuv's UV_FS_O_EXLOCK, which Node names no constant for). */
function heldByFile(id) {
  if (process.platform !== 'win32') return false;
  let fd;
  try { fd = fs.openSync(path.join(process.env.CODEX_HOME || '', 'thread-writer-locks', `${String(id).toLowerCase()}.lock`), fs.constants.O_RDONLY | 0x10000000); } catch (e) { return !!e && e.code === 'EBUSY'; }
  fs.closeSync(fd);
  return false;
}
const unkept = new Set((process.env.FAKE_CODEX_UNKEPT || '').split(',').filter(Boolean));
let nextServerId = 1000;
const waitingAnswers = new Map();
const running = new Map();
const threads = new Map();
/* The `config` of each thread/start, by the id of the thread it started (startConfigOf). */
const startConfigs = new Map();
const startConfigOf = (id) => startConfigs.get(String(id || '')) || null;
let seq = 0;

const send = (m) => { process.stdout.write(`${JSON.stringify(m)}\n`); keep(m); };
const note = (method, params) => { if (logFile) fs.appendFileSync(logFile, `${JSON.stringify({ method, params })}\n`); };
const uuid = () => `01a20000-0000-7000-8000-${String(++seq).padStart(12, '0')}`;
const thread = (id, cwd, turns = []) => ({ id, sessionId: id, preview: process.env.FAKE_CODEX_PREVIEW || 'Fix the parser', name: null, cwd, createdAt: 1797000000, updatedAt: 1797000100,
  status: { type: 'idle' }, model: 'gpt-test', modelProvider: PROVIDER, source: 'appServer', path: null, turns });

/* The record FAKE_CODEX_KEEP names: { seq, threads: { <id>: thread } }. `said` holds the text of each thread's turn/start
   until its turn starts; `touched` the threads this app-server has added turns to, which it writes over the file's. */
const keepFile = process.env.FAKE_CODEX_KEEP || '';
const said = new Map();
const touched = new Set();
function readKept() { try { return JSON.parse(fs.readFileSync(keepFile, 'utf8')); } catch (_) { return null; } }
function writeKept() {
  const was = readKept() || {};
  const all = { ...(was.threads || {}) };
  for (const id of touched) if (threads.has(id)) all[id] = threads.get(id);
  const tmp = `${keepFile}.${process.pid}.tmp`;
  fs.writeFileSync(tmp, JSON.stringify({ seq: Math.max(seq, Number(was.seq) || 0), threads: all }));
  fs.renameSync(tmp, keepFile);
}
if (keepFile) {
  const kept = readKept();
  if (kept) {
    seq = Math.max(seq, Number(kept.seq) || 0);
    for (const [id, t] of Object.entries(kept.threads || {})) threads.set(id, t);
  }
}
/* What message `m`, as it goes out, adds to the turns of a thread it knows: a turn that starts, with the message that
   started it; an item it completed; how it ended. Each is written to the record at once. */
function keep(m) {
  const p = m && m.method && m.params;
  const t = keepFile && p && p.threadId ? threads.get(p.threadId) : null;
  if (!t) return;
  const turnOf = (id) => t.turns.find((x) => x.id === id);
  const now = Math.floor(Date.now() / 1000);
  if (m.method === 'turn/started' && p.turn && !turnOf(p.turn.id)) {
    const text = said.get(p.threadId);
    said.delete(p.threadId);
    t.turns.push({ id: p.turn.id, status: 'inProgress', startedAt: now, completedAt: null, error: null,
      items: text === undefined ? [] : [{ type: 'userMessage', id: `user-${p.turn.id}`, content: [{ type: 'text', text, text_elements: [] }] }] });
  } else if (m.method === 'item/completed' && p.item && turnOf(p.turnId)) {
    const items = turnOf(p.turnId).items;
    const at = items.findIndex((i) => i.id === p.item.id && i.type === p.item.type);
    if (at >= 0) items[at] = p.item; else items.push(p.item);
  } else if (m.method === 'turn/completed' && p.turn && turnOf(p.turn.id)) {
    Object.assign(turnOf(p.turn.id), { status: p.turn.status, error: p.turn.error || null, completedAt: now });
  } else return;
  touched.add(p.threadId);
  writeKept();
}

function ask(method, params) {
  const id = nextServerId++;
  return new Promise((resolve) => { waitingAnswers.set(id, resolve); send({ id, method, params }); });
}

async function runTurn(threadId, turnId, text) {
  const n = (method, params) => send({ method, params: { threadId, turnId, ...params } });
  n('turn/started', { turn: { id: turnId, items: [], status: 'inProgress', error: null } });
  if (text === 'wait') { running.set(turnId, threadId); return; }
  if (text === 'fail') {
    n('turn/completed', { turn: { id: turnId, items: [], status: 'failed', error: { message: 'Your input exceeds the context window of this model.', codexErrorInfo: 'contextWindowExceeded' } } });
    return;
  }
  if (text === 'ask') {
    const reply = await ask('item/tool/requestUserInput', { threadId, turnId, itemId: 'q1', isBlocking: true, autoResolutionMs: null,
      questions: [{ id: 'color', header: 'Colour', question: 'Which colour?', isOther: false, isSecret: false, options: [{ label: 'red', description: '' }, { label: 'blue', description: '' }] }] });
    const got = reply && reply.answers && reply.answers.color ? reply.answers.color.answers.join(',') : 'none';
    n('item/completed', { item: { type: 'agentMessage', id: 'm1', text: `You chose ${got}.` }, completedAtMs: Date.now() });
    n('turn/completed', { turn: { id: turnId, items: [], status: 'completed', error: null } });
    return;
  }
  if (text.startsWith('edit ')) {
    const file = text.slice(5);
    const change = { path: file, kind: { type: 'update', move_path: null }, diff: '@@ -2 +2 @@\n-two\n+TWO' };
    n('item/started', { item: { type: 'fileChange', id: 'f2', status: 'inProgress', changes: [change] }, startedAtMs: Date.now() });
    const reply = await ask('item/fileChange/requestApproval', { threadId, turnId, itemId: 'f2', startedAtMs: Date.now(), reason: null });
    n('item/completed', { item: { type: 'fileChange', id: 'f2', status: reply && reply.decision === 'accept' ? 'completed' : 'declined', changes: [change] }, completedAtMs: Date.now() });
    n('turn/completed', { turn: { id: turnId, items: [], status: 'completed', error: null } });
    return;
  }
  const asked = text === 'approve hidden' ? require('./hidden-command').COMMAND : 'echo hi';
  const cmd = { type: 'commandExecution', id: 'c1', command: asked, cwd: '/w', status: 'inProgress', commandActions: [], aggregatedOutput: null, exitCode: null, durationMs: null, processId: null, source: 'agent' };
  if (text === 'approve' || text === 'approve hidden') {
    n('item/started', { item: cmd, startedAtMs: Date.now() });
    const reply = await ask('item/commandExecution/requestApproval', { threadId, turnId, itemId: 'c1', kind: 'command', startedAtMs: Date.now(), command: asked, cwd: '/w', reason: 'needs approval' });
    const ok = reply && (reply.decision === 'accept' || reply.decision === 'acceptForSession');
    n('item/completed', { item: { ...cmd, status: ok ? 'completed' : 'declined', aggregatedOutput: ok ? 'hi\n' : null, exitCode: ok ? 0 : null }, completedAtMs: Date.now() });
    n('turn/completed', { turn: { id: turnId, items: [], status: 'completed', error: null } });
    return;
  }
  n('item/started', { item: { type: 'reasoning', id: 'r1', summary: [], content: [] }, startedAtMs: Date.now() });
  n('item/reasoning/summaryTextDelta', { itemId: 'r1', delta: 'Thinking.', summaryIndex: 0 });
  n('item/completed', { item: { type: 'reasoning', id: 'r1', summary: ['Thinking.'], content: [] }, completedAtMs: Date.now() });
  n('item/started', { item: { type: 'agentMessage', id: 'm1', text: '' }, startedAtMs: Date.now() });
  n('item/agentMessage/delta', { itemId: 'm1', delta: 'Running ' });
  n('item/agentMessage/delta', { itemId: 'm1', delta: 'it.' });
  n('item/completed', { item: { type: 'agentMessage', id: 'm1', text: 'Running it.' }, completedAtMs: Date.now() });
  n('item/started', { item: cmd, startedAtMs: Date.now() });
  n('item/completed', { item: { ...cmd, status: 'completed', aggregatedOutput: 'hi\n', exitCode: 0, durationMs: 5 }, completedAtMs: Date.now() });
  n('item/started', { item: { type: 'fileChange', id: 'f1', status: 'inProgress', changes: [{ path: '/w/a.txt', kind: { type: 'update', move_path: null }, diff: '@@ -1 +1 @@\n-old\n+new' }] }, startedAtMs: Date.now() });
  n('item/completed', { item: { type: 'fileChange', id: 'f1', status: 'completed', changes: [{ path: '/w/a.txt', kind: { type: 'update', move_path: null }, diff: '@@ -1 +1 @@\n-old\n+new' }] }, completedAtMs: Date.now() });
  n('turn/plan/updated', { explanation: null, plan: [{ step: 'Read', status: 'completed' }, { step: 'Fix', status: 'inProgress' }] });
  n('thread/tokenUsage/updated', { tokenUsage: { total: { totalTokens: 150, inputTokens: 120, cachedInputTokens: 100, cacheWriteInputTokens: 0, outputTokens: 30, reasoningOutputTokens: 5 },
    last: { totalTokens: 150, inputTokens: 120, cachedInputTokens: 100, cacheWriteInputTokens: 0, outputTokens: 30, reasoningOutputTokens: 5 }, modelContextWindow: 400000 } });
  n('turn/completed', { turn: { id: turnId, items: [], status: 'completed', error: null } });
}

const extras = (process.env.FAKE_CODEX_EXTRA || '').split(path.delimiter).filter(Boolean).map((f) => require(f));

/* A page of thread/turns/list of thread `t`, as Codex 0.177 gives it: each turn's place in the rollout is told by its
   index, so that a turn added later comes after the places the cursors given before name. */
function turnsPage(t, params) {
  const place = (i) => (i + 1) * 10;
  const cursorOf = (at) => JSON.stringify({ requestedThreadId: t.id, rolloutOrdinal: at, includeAnchor: false, scope: { kind: 'turns' } });
  let at = null;
  try { at = params.cursor ? JSON.parse(params.cursor).rolloutOrdinal : null; } catch (_) { at = null; }
  const all = t.turns.map((turn, i) => ({ turn, at: place(i) }));
  if (!Number.isInteger(at) || (all.length && at > all[all.length - 1].at)) at = null;
  const desc = params.sortDirection === 'desc';
  const list = desc ? all.filter((x) => at === null || x.at < at).reverse() : all.filter((x) => at === null || x.at > at);
  const limit = Number(params.limit) > 0 ? Number(params.limit) : list.length;
  const page = list.slice(0, limit);
  const full = params.itemsView === 'full';
  return { data: page.map((x) => ({ ...x.turn, items: full ? x.turn.items : [], itemsView: full ? 'full' : 'notLoaded' })),
    nextCursor: list.length > page.length ? cursorOf(page[page.length - 1].at) : null };
}

function handle(msg) {
  const { id, method, params = {} } = msg;
  const reply = (result) => send({ id, result });
  const fail = (message) => send({ id, error: { code: -32600, message } });
  note(method, params);
  if (keepFile && method === 'turn/start') said.set(params.threadId, (params.input || []).filter((c) => c && c.type === 'text').map((c) => c.text).join('\n'));
  for (const x of extras) if (x.handle(method, params, { reply, fail, send, threads, thread, uuid, ask, asking, startConfigOf })) return undefined;
  switch (method) {
    case 'initialize': return reply({ userAgent: 'fake/0.0.1', codexHome: process.env.CODEX_HOME || '/nowhere', platformFamily: 'unix', platformOs: 'linux' });
    case 'model/list': return reply({ data: [
      { id: 'gpt-test', model: 'gpt-test', displayName: 'GPT Test', isDefault: true, hidden: false, inputModalities: ['text', 'image'], defaultReasoningEffort: 'medium',
        supportedReasoningEfforts: [{ reasoningEffort: 'low', description: 'Fast' }, { reasoningEffort: 'medium', description: '' }, { reasoningEffort: 'high', description: '' }] },
      { id: 'gpt-other', model: 'gpt-other', displayName: 'GPT Other', isDefault: false, hidden: false, inputModalities: ['text'], defaultReasoningEffort: 'low', supportedReasoningEfforts: [] },
      { id: 'gpt-mini', model: 'gpt-mini', displayName: 'GPT Mini', isDefault: false, hidden: false, inputModalities: ['text'], defaultReasoningEffort: 'low',
        supportedReasoningEfforts: [{ reasoningEffort: 'low', description: '' }, { reasoningEffort: 'medium', description: '' }] },
    ], nextCursor: null });
    case 'thread/start': {
      const t = thread(uuid(), params.cwd || '/w');
      if (params.config && typeof params.config === 'object') startConfigs.set(t.id, params.config);
      threads.set(t.id, t);
      const answer = () => reply({ thread: t, model: params.model || 'gpt-test', modelProvider: PROVIDER, reasoningEffort: 'medium', ...asking(t.cwd) });
      const ms = Number(process.env.FAKE_CODEX_START_MS) || 0;
      if (ms > 0) { setTimeout(answer, ms); return undefined; }
      return answer();
    }
    case 'thread/resume': {
      if (params.threadId === held) return fail(`failed to acquire thread writer lock: thread ${held} already has an active writer`);
      if (heldWhileOpen && params.threadId === heldWhileOpen && heldByFile(heldWhileOpen)) return fail(`failed to acquire thread writer lock: thread ${heldWhileOpen} already has an active writer`);
      if (params.threadId === releasing && !released) {
        released = true;
        return fail(`failed to acquire thread writer lock: thread ${releasing} already has an active writer`);
      }
      if (unkept.has(params.threadId)) return fail(`no rollout found for thread id ${params.threadId}`);
      const t = (keepFile && threads.get(params.threadId)) || thread(params.threadId, '/w', [{ id: 't0', status: 'completed', startedAt: 1797000000, completedAt: 1797000050, error: null,
        items: [{ type: 'userMessage', id: 'u0', content: [{ type: 'text', text: 'Earlier question', text_elements: [] }] }, { type: 'agentMessage', id: 'a0', text: 'Earlier answer' }] }]);
      threads.set(t.id, t);
      reply({ thread: params.excludeTurns ? { ...t, turns: [] } : t, model: process.env.FAKE_CODEX_THREAD_MODEL || 'gpt-test', modelProvider: PROVIDER, reasoningEffort: 'high',
        ...(process.env.FAKE_CODEX_RESUME_POLICY ? JSON.parse(process.env.FAKE_CODEX_RESUME_POLICY) : asking(t.cwd)) });
      /* As Codex does, the thread's token usage right after the answer. */
      if (process.env.FAKE_CODEX_RESUME_USAGE) {
        send({ method: 'thread/tokenUsage/updated', params: { threadId: t.id, turnId: 't0', tokenUsage: {
          total: { totalTokens: 900, inputTokens: 800, cachedInputTokens: 0, cacheWriteInputTokens: 0, outputTokens: 100, reasoningOutputTokens: 0 },
          last: { totalTokens: 300, inputTokens: 250, cachedInputTokens: 0, cacheWriteInputTokens: 0, outputTokens: 50, reasoningOutputTokens: 0 }, modelContextWindow: 400000 } } });
      }
      return undefined;
    }
    case 'thread/list': {
      if (params.ancestorThreadId) {
        const [parent, child] = (process.env.FAKE_CODEX_CHILD || '').split(':');
        return reply({ data: parent && parent === params.ancestorThreadId ? [{ ...thread(child, '/w'), parentThreadId: parent }] : [], nextCursor: null });
      }
      if (params.cwd) {
        const old = [].concat(params.cwd).find((c) => /(^|[\\/])old-project$/.test(String(c)));
        return reply({ data: old ? [{ ...thread('01a2ffff-0000-7000-8000-0000000000f0', old), name: 'From last year' }] : [], nextCursor: null });
      }
      return reply({ data: [{ ...thread('01a2ffff-0000-7000-8000-000000000001', '/w'), name: 'Parser fix', status: { type: 'active', activeFlags: ['waitingOnApproval'] } }], nextCursor: null });
    }
    case 'thread/read':
      if (unkept.has(params.threadId)) return fail(`no rollout found for thread id ${params.threadId}`);
      return reply({ thread: threads.get(params.threadId) || { ...thread(params.threadId, '/w'), model: process.env.FAKE_CODEX_THREAD_MODEL || 'gpt-test' } });
    case 'thread/turns/list': {
      if (!keepFile || !process.env.FAKE_CODEX_PAGES) return fail(`unknown method ${method}`);
      const t = threads.get(params.threadId);
      return t ? reply(turnsPage(t, params)) : fail(`no rollout found for thread id ${params.threadId}`);
    }
    case 'config/read': return reply({ config: { skills: { config: JSON.parse(process.env.FAKE_CODEX_SKILLS || '[]') } } });
    case 'turn/start': {
      const turnId = `turn-${++seq}`;
      const text = ((params.input || []).find((c) => c.type === 'text') || {}).text || '';
      reply({ turn: { id: turnId, items: [], status: 'inProgress', error: null } });
      setImmediate(() => runTurn(params.threadId, turnId, text));
      return undefined;
    }
    case 'turn/steer': return running.has(params.expectedTurnId) ? reply({ turnId: params.expectedTurnId }) : fail('no active turn to steer');
    case 'turn/interrupt': {
      reply({});
      if (running.has(params.turnId)) {
        running.delete(params.turnId);
        send({ method: 'turn/completed', params: { threadId: params.threadId, turn: { id: params.turnId, items: [], status: 'interrupted', error: null } } });
      }
      return undefined;
    }
    case 'thread/unsubscribe': case 'thread/name/set': case 'thread/delete': return reply({});
    case 'thread/fork': return reply({ thread: thread(uuid(), '/w') });
    default: return fail(`unknown method ${method}`);
  }
}

/* The lines it reads are taken one at a time, in the order they came, as Codex takes them. An answer settles the
   promise ask() gave, and the next line is taken only after a turn of the event loop, once what the answer set going
   (a module's turn going on from it, noting what it now waits for) has run: a line read in the same chunk as an
   answer finds what it would find had it come later. */
let buf = '';
let taking = false;
let ended = false;
async function take() {
  taking = true;
  let i;
  while ((i = buf.indexOf('\n')) >= 0) {
    const line = buf.slice(0, i).trim();
    buf = buf.slice(i + 1);
    if (!line) continue;
    const msg = JSON.parse(line);
    if (msg.method) handle(msg);
    else if (waitingAnswers.has(msg.id)) {
      const r = waitingAnswers.get(msg.id);
      waitingAnswers.delete(msg.id);
      r(msg.result);
      await new Promise((go) => setImmediate(go));
    }
  }
  taking = false;
  if (ended) process.exit(0);
}
process.stdin.setEncoding('utf8');
process.stdin.on('data', (d) => { buf += d; if (!taking) take(); });
process.stdin.on('end', () => { ended = true; if (!taking) process.exit(0); });
