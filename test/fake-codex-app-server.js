// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * A stand-in `codex app-server` that the checks of src/engines/codex/ run against: it speaks the same JSON lines over
 * stdio and runs a turn the way Codex reports one. Started as `node fake-codex-app-server.js app-server`.
 *
 * Each request and notification it gets is appended to the file FAKE_CODEX_LOG names, one JSON line { method, params }.
 * The text of the message that starts a turn decides what the turn does:
 *   "approve"   asks to run a command and runs it only if it is approved
 *   "ask"       asks a question and replies with the answer
 *   "wait"      stays in progress until turn/interrupt
 *   "fail"      fails with a context window error
 *   "edit <f>"  asks to change line 2 of file <f> and reports the change as applied or declined
 *   otherwise   reasons, replies with text, runs a command, changes a file, updates the plan and reports usage
 * thread/start and thread/resume report Codex's Read only settings, or, when FAKE_CODEX_MODE is set, the settings of
 * the mode it names: auto (Codex's default, approvals on request in the workspace sandbox) or granular.
 * When FAKE_CODEX_RESUME_POLICY is set, thread/resume reports the { approvalPolicy, sandbox } JSON it holds instead.
 * With FAKE_CODEX_RESUME_USAGE set the thread's token usage follows the answer at once, as Codex sends it.
 * FAKE_CODEX_THREAD_MODEL is the model thread/read and thread/resume give a thread it has not started (gpt-test
 * without it), FAKE_CODEX_PREVIEW the preview of the threads it gives (Fix the parser without it), and
 * FAKE_CODEX_SKILLS the JSON of config.toml's skills.config list that config/read gives. FAKE_CODEX_CHILD is
 * "<parent>:<child>", a sub-agent that thread/list gives for ancestorThreadId <parent>. Asked for a folder named
 * old-project (/old-project, or D:\\old-project as Windows resolves it), thread/list gives one conversation in it that
 * its list of the newest does not have.
 * FAKE_CODEX_HELD names a thread whose resume fails with the error Codex gives when another process holds it, and
 * FAKE_CODEX_RELEASING one whose first resume fails that way and whose next one succeeds, as when an exiting process lets
 * the lock go. FAKE_CODEX_UNKEPT names threads, separated by commas, that Codex has no record of, as one started by an
 * earlier app-server and sent no message.
 * FAKE_CODEX_EXTRA names modules, separated by the path delimiter, that answer more methods before these do (one for
 * each part of the engine that needs them, under test/fake-codex/): each exports handle(method, params, fake) and
 * returns true when it answered. `fake` is { reply, fail, send, threads, thread, uuid, ask, asking }, asking(cwd) the
 * settings thread/start reports for a thread in folder `cwd`.
 */
const fs = require('fs');
const path = require('path');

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
const unkept = new Set((process.env.FAKE_CODEX_UNKEPT || '').split(',').filter(Boolean));
let nextServerId = 1000;
const waitingAnswers = new Map();
const running = new Map();
const threads = new Map();
let seq = 0;

const send = (m) => process.stdout.write(`${JSON.stringify(m)}\n`);
const note = (method, params) => { if (logFile) fs.appendFileSync(logFile, `${JSON.stringify({ method, params })}\n`); };
const uuid = () => `01a20000-0000-7000-8000-${String(++seq).padStart(12, '0')}`;
const thread = (id, cwd, turns = []) => ({ id, sessionId: id, preview: process.env.FAKE_CODEX_PREVIEW || 'Fix the parser', name: null, cwd, createdAt: 1797000000, updatedAt: 1797000100,
  status: { type: 'idle' }, model: 'gpt-test', modelProvider: 'test', source: 'appServer', path: null, turns });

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
  const cmd = { type: 'commandExecution', id: 'c1', command: 'echo hi', cwd: '/w', status: 'inProgress', commandActions: [], aggregatedOutput: null, exitCode: null, durationMs: null, processId: null, source: 'agent' };
  if (text === 'approve') {
    n('item/started', { item: cmd, startedAtMs: Date.now() });
    const reply = await ask('item/commandExecution/requestApproval', { threadId, turnId, itemId: 'c1', kind: 'command', startedAtMs: Date.now(), command: 'echo hi', cwd: '/w', reason: 'needs approval' });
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

function handle(msg) {
  const { id, method, params = {} } = msg;
  const reply = (result) => send({ id, result });
  const fail = (message) => send({ id, error: { code: -32600, message } });
  note(method, params);
  for (const x of extras) if (x.handle(method, params, { reply, fail, send, threads, thread, uuid, ask, asking })) return undefined;
  switch (method) {
    case 'initialize': return reply({ userAgent: 'fake/0.0.1', codexHome: process.env.CODEX_HOME || '/nowhere', platformFamily: 'unix', platformOs: 'linux' });
    case 'model/list': return reply({ data: [
      { id: 'gpt-test', model: 'gpt-test', displayName: 'GPT Test', isDefault: true, hidden: false, inputModalities: ['text', 'image'], defaultReasoningEffort: 'medium',
        supportedReasoningEfforts: [{ reasoningEffort: 'low', description: 'Fast' }, { reasoningEffort: 'medium', description: '' }, { reasoningEffort: 'high', description: '' }] },
      { id: 'gpt-other', model: 'gpt-other', displayName: 'GPT Other', isDefault: false, hidden: false, inputModalities: ['text'], defaultReasoningEffort: 'low', supportedReasoningEfforts: [] },
      { id: 'gpt-mini', model: 'gpt-mini', displayName: 'GPT Mini', isDefault: false, hidden: false, inputModalities: ['text'], defaultReasoningEffort: 'low',
        supportedReasoningEfforts: [{ reasoningEffort: 'low', description: '' }, { reasoningEffort: 'medium', description: '' }] },
    ], nextCursor: null });
    case 'thread/start': { const t = thread(uuid(), params.cwd || '/w'); threads.set(t.id, t); return reply({ thread: t, model: params.model || 'gpt-test', modelProvider: 'test', reasoningEffort: 'medium', ...asking(t.cwd) }); }
    case 'thread/resume': {
      if (params.threadId === held) return fail(`failed to acquire thread writer lock: thread ${held} already has an active writer`);
      if (params.threadId === releasing && !released) {
        released = true;
        return fail(`failed to acquire thread writer lock: thread ${releasing} already has an active writer`);
      }
      if (unkept.has(params.threadId)) return fail(`no rollout found for thread id ${params.threadId}`);
      const t = thread(params.threadId, '/w', [{ id: 't0', status: 'completed', startedAt: 1797000000, completedAt: 1797000050, error: null,
        items: [{ type: 'userMessage', id: 'u0', content: [{ type: 'text', text: 'Earlier question', text_elements: [] }] }, { type: 'agentMessage', id: 'a0', text: 'Earlier answer' }] }]);
      threads.set(t.id, t);
      reply({ thread: params.excludeTurns ? { ...t, turns: [] } : t, model: process.env.FAKE_CODEX_THREAD_MODEL || 'gpt-test', modelProvider: 'test', reasoningEffort: 'high',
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
