// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * Codex's app-server events and stored turns, as the AgentEvents of src/engines/contract.js that the chat page draws.
 *
 * Codex's items become the tool calls the page already knows: a command is `shell` with its command line, a file
 * change is `apply_patch` with the change as patch text, the plan Codex keeps with update_plan is `todowrite`, an MCP
 * call is `<server>_<tool>`. A tool call's result comes with the item's completion. Agent messages and reasoning arrive
 * as deltas; an item that completes without any delta gives its whole text then. Times are epoch milliseconds; Codex's
 * thread times are seconds.
 */

const TEXT_MAX = 200000;

const clip = (s, n = TEXT_MAX) => (typeof s === 'string' && s.length > n ? `${s.slice(0, n)}…` : String(s == null ? '' : s));
const ms = (v) => (Number.isFinite(Number(v)) && Number(v) > 0 ? Number(v) : 0);
/* Codex keeps a thread's createdAt and updatedAt in seconds, and an item's or a turn's times in milliseconds. */
const secondsToMs = (v) => { const n = ms(v); return n && n < 1e11 ? n * 1000 : n; };

/* Codex's error codes, as the error kinds of src/engines/contract.js. */
const ERROR_KIND = {
  contextWindowExceeded: 'contextTooLong',
  sessionBudgetExceeded: 'throttled',
  usageLimitExceeded: 'throttled',
  apiKeySpendLimitExceeded: 'throttled',
  projectSpendLimitExceeded: 'throttled',
  organizationSpendLimitExceeded: 'throttled',
  rateLimitExceeded: 'throttled',
  serverOverloaded: 'unavailable',
  flexUnavailable: 'unavailable',
  policyCapacityUnavailable: 'unavailable',
  internalServerError: 'unavailable',
  httpConnectionFailed: 'unavailable',
  responseStreamConnectionFailed: 'unavailable',
  responseStreamDisconnected: 'unavailable',
  responseTooManyFailedAttempts: 'unavailable',
  modelNotFound: 'modelNotEnabled',
  unauthorized: 'auth',
  badRequest: 'badRequest',
  cyberPolicy: 'refused',
  bioPolicy: 'refused',
  misalignmentPolicyViolation: 'refused',
  inferenceHookDenied: 'refused',
  tooManyDenials: 'permission',
  sandboxError: 'permission',
};

/* The code of a CodexErrorInfo, which is a string or an object with one key. */
function errorCode(info) {
  if (typeof info === 'string') return info;
  if (info && typeof info === 'object') return Object.keys(info)[0] || '';
  return '';
}

/* A TurnError (or any error) as a ProviderError. */
function errorOf(err) {
  if (!err) return { kind: 'unavailable', message: 'Codex reported an error' };
  const message = clip(String(err.message || err), 4000) + (err.additionalDetails ? `\n${clip(String(err.additionalDetails), 2000)}` : '');
  const kind = ERROR_KIND[errorCode(err.codexErrorInfo)] || 'unavailable';
  return { kind, message };
}

/* The stop reason of a finished turn. */
function stopReasonOf(turn) {
  const st = turn && turn.status;
  if (st === 'interrupted') return 'aborted';
  if (st === 'failed') return 'error';
  return 'endTurn';
}

const KIND_WORD = { add: 'Add', delete: 'Delete', update: 'Update' };

/* A file change's per-file diffs as one patch text in the `*** Begin Patch` form the page reads. */
function patchTextOf(changes) {
  const out = ['*** Begin Patch'];
  for (const c of Array.isArray(changes) ? changes : []) {
    if (!c || typeof c.path !== 'string') continue;
    const type = (c.kind && c.kind.type) || 'update';
    out.push(`*** ${KIND_WORD[type] || 'Update'} File: ${c.path}`);
    if (type === 'update' && c.kind.move_path) out.push(`*** Move to: ${c.kind.move_path}`);
    const diff = String(c.diff || '');
    for (const line of diff.split('\n')) {
      if (/^(diff --git |index |--- |\+\+\+ )/.test(line)) continue;
      if (type === 'add' && line && !/^[+@]/.test(line)) out.push(`+${line}`); else if (line !== '') out.push(line);
    }
  }
  out.push('*** End Patch');
  return out.join('\n');
}

/*
 * `before` with a unified diff's hunks applied, or null when a hunk does not match it. Codex's diff for an updated
 * file is its hunks alone, without file header lines.
 */
function applyUnifiedDiff(before, diff) {
  const src = String(before).split('\n');
  const lines = String(diff).split('\n');
  const out = [];
  let pos = 0;
  let i = 0;
  while (i < lines.length) {
    const m = /^@@ -(\d+)(?:,(\d+))? \+\d+(?:,\d+)? @@/.exec(lines[i]);
    if (!m) { i++; continue; }
    const at = m[2] === '0' ? Number(m[1]) : Number(m[1]) - 1;
    if (at < pos || at > src.length) return null;
    out.push(...src.slice(pos, at));
    pos = at;
    for (i++; i < lines.length && !lines[i].startsWith('@@'); i++) {
      const l = lines[i];
      if (l.startsWith('\\')) continue;
      if (l === '' && i === lines.length - 1) break;
      const tag = l === '' ? ' ' : l[0];
      const text = l.slice(1);
      if (tag === '+') out.push(text);
      else if (tag === '-' || tag === ' ') {
        if (src[pos] !== text) return null;
        if (tag === ' ') out.push(text);
        pos++;
      } else return null;
    }
  }
  out.push(...src.slice(pos));
  return out.join('\n');
}

/*
 * A file change's whole text before and after, for the diff view of an approval: { path, before, after }, or null when
 * the file cannot be read or the diff does not apply to it. `read(path)` gives the file's text now.
 */
function diffOfChange(change, read) {
  if (!change || typeof change.path !== 'string') return null;
  const type = (change.kind && change.kind.type) || 'update';
  const added = () => String(change.diff || '').split('\n').filter((l) => !l.startsWith('@@')).map((l) => (l.startsWith('+') ? l.slice(1) : l)).join('\n');
  let now = null;
  try { now = read(change.path); } catch (_) { now = null; }
  if (type === 'add') return { path: change.path, before: '', after: added() };
  if (now == null) return null;
  if (type === 'delete') return { path: change.path, before: now, after: '' };
  const after = applyUnifiedDiff(now, change.diff || '');
  return after == null ? null : { path: (change.kind && change.kind.move_path) || change.path, before: now, after };
}

const TODO_STATE = { pending: 'pending', inProgress: 'in_progress', completed: 'completed' };

/* update_plan's steps as todowrite's list. */
const todosOf = (plan) => (Array.isArray(plan) ? plan : [])
  .filter((s) => s && typeof s.step === 'string' && s.step.trim())
  .map((s) => ({ content: s.step, status: TODO_STATE[s.status] || 'pending' }));

/* The text of an MCP or dynamic tool's result content. */
function contentText(items) {
  const out = [];
  for (const c of Array.isArray(items) ? items : []) {
    if (!c || typeof c !== 'object') continue;
    if (typeof c.text === 'string') out.push(c.text);
    else if (c.type === 'image' || c.type === 'inputImage') out.push('[image]');
    else out.push(JSON.stringify(c));
  }
  return out.join('\n');
}

/* A user message's text and what was sent with it ({ kind, name, path } as src/engines/contract.js names them). */
function userInputOf(content) {
  const text = [];
  const attachments = [];
  for (const c of Array.isArray(content) ? content : []) {
    if (!c || typeof c !== 'object') continue;
    if (c.type === 'text' && typeof c.text === 'string') text.push(c.text);
    else if (c.type === 'localImage' && c.path) attachments.push({ kind: 'image', name: String(c.path).split(/[\\/]/).pop(), path: c.path });
    else if (c.type === 'image') attachments.push({ kind: 'image', name: 'image' });
    else if ((c.type === 'mention' || c.type === 'skill') && c.path) attachments.push({ kind: 'file', name: c.name || String(c.path).split(/[\\/]/).pop(), path: c.path });
  }
  return { text: text.join('\n'), attachments };
}

/*
 * The tool call an item stands for: { id, name, input }, or null for an item that is not one (messages, reasoning,
 * compaction).
 */
function toolCallOf(item) {
  if (!item || typeof item !== 'object' || !item.id) return null;
  const id = String(item.id);
  switch (item.type) {
    case 'commandExecution':
      return { id, name: 'shell', input: { command: String(item.command || ''), ...(item.cwd ? { cwd: String(item.cwd) } : {}) } };
    case 'fileChange': {
      const changes = Array.isArray(item.changes) ? item.changes : [];
      return { id, name: 'apply_patch', input: { patchText: patchTextOf(changes), ...(changes[0] ? { path: changes[0].path } : {}) } };
    }
    case 'mcpToolCall':
      return { id, name: `${item.server || 'mcp'}_${item.tool || 'tool'}`, input: item.arguments && typeof item.arguments === 'object' ? item.arguments : { arguments: item.arguments } };
    case 'dynamicToolCall':
      return { id, name: item.namespace ? `${item.namespace}_${item.tool}` : String(item.tool || 'tool'), input: item.arguments && typeof item.arguments === 'object' ? item.arguments : { arguments: item.arguments } };
    case 'webSearch':
      return { id, name: 'websearch', input: { query: String(item.query || '') } };
    case 'imageView':
      return { id, name: 'read', input: { path: String(item.path || '') } };
    case 'collabAgentToolCall':
      return { id, name: 'task', input: { description: clip(String(item.prompt || item.tool || ''), 120), prompt: String(item.prompt || ''), ...(item.model ? { model: item.model } : {}) } };
    case 'imageGeneration':
    case 'sleep':
      return { id, name: item.type, input: {} };
    default:
      return null;
  }
}

/* The result of a completed tool item: { id, content, isError }, or null when the item is no tool call. */
function toolResultOf(item) {
  const call = toolCallOf(item);
  if (!call) return null;
  switch (item.type) {
    case 'commandExecution': {
      const failed = item.status === 'failed' || item.status === 'declined' || (Number.isInteger(item.exitCode) && item.exitCode !== 0);
      const out = item.aggregatedOutput == null ? '' : String(item.aggregatedOutput);
      const note = item.status === 'declined' ? 'The command was declined.' : Number.isInteger(item.exitCode) && item.exitCode !== 0 ? `Exit code ${item.exitCode}` : '';
      return { id: call.id, content: clip([out, note].filter(Boolean).join('\n')), isError: failed };
    }
    case 'fileChange': {
      const failed = item.status === 'failed' || item.status === 'declined';
      const paths = (item.changes || []).map((c) => c && c.path).filter(Boolean);
      return { id: call.id, content: item.status === 'declined' ? 'The change was declined.' : paths.join('\n'), isError: failed };
    }
    case 'mcpToolCall':
      if (item.error) return { id: call.id, content: clip(String(item.error.message || item.error)), isError: true };
      return { id: call.id, content: clip(contentText(item.result && item.result.content)), isError: item.status === 'failed' };
    case 'dynamicToolCall':
      return { id: call.id, content: clip(contentText(item.contentItems)), isError: item.success === false };
    case 'webSearch':
      return { id: call.id, content: clip(Array.isArray(item.results) ? item.results.map((r) => (typeof r === 'string' ? r : JSON.stringify(r))).join('\n') : ''), isError: false };
    case 'collabAgentToolCall':
      return { id: call.id, content: (item.receiverThreadIds || []).join('\n'), isError: item.status === 'failed' };
    default:
      return { id: call.id, content: '', isError: false };
  }
}

/* The reasoning text of a completed reasoning item: its summary, else its raw content. */
function reasoningTextOf(item) {
  const parts = Array.isArray(item.summary) && item.summary.length ? item.summary : Array.isArray(item.content) ? item.content : [];
  return parts.filter((p) => typeof p === 'string' && p).join('\n\n');
}

/* thread/tokenUsage/updated's figures as a usage event: the last model call's input is what the context holds. */
function usageOf(tokenUsage) {
  const last = (tokenUsage && tokenUsage.last) || {};
  const ev = {
    type: 'usage',
    input: ms(last.inputTokens),
    output: ms(last.outputTokens),
    cacheRead: ms(last.cachedInputTokens),
    cacheWrite: ms(last.cacheWriteInputTokens),
    contextUsed: ms(last.inputTokens),
  };
  if (tokenUsage && ms(tokenUsage.modelContextWindow)) ev.contextWindow = ms(tokenUsage.modelContextWindow);
  return ev;
}

/*
 * Turns live app-server notifications of one thread into AgentEvents passed to `emit`. One mapper per conversation; it
 * keeps which items have streamed so that their completion does not repeat the text.
 */
function createLiveMapper(emit, { now = Date.now, modelId = () => '', effort = () => '' } = {}) {
  const streamed = new Set();
  const called = new Set();
  let planSeq = 0;
  let turnId = '';

  const startTool = (item, at) => {
    const call = toolCallOf(item);
    if (!call || called.has(call.id)) return;
    called.add(call.id);
    emit({ type: 'toolCall', id: call.id, name: call.name, input: call.input, at });
  };

  function onItem(item, phase, at) {
    if (!item || !item.id) return;
    const id = String(item.id);
    switch (item.type) {
      case 'agentMessage':
        if (phase === 'completed' && !streamed.has(id) && item.text) emit({ type: 'text', delta: String(item.text), at });
        if (phase === 'completed') streamed.delete(id);
        return;
      case 'reasoning':
        if (phase === 'completed' && !streamed.has(id)) { const t = reasoningTextOf(item); if (t) emit({ type: 'reasoning', delta: t, at }); }
        if (phase === 'completed') streamed.delete(id);
        return;
      case 'hookPrompt':
        if (phase === 'started') {
          const text = (item.fragments || []).map((f) => f && f.text).filter(Boolean).join('\n');
          if (text) emit({ type: 'userMessage', text, at, synthetic: true });
        }
        return;
      case 'contextCompaction':
        emit({ type: 'compaction', status: phase === 'started' ? 'running' : 'completed', id });
        return;
      case 'userMessage':
      case 'plan':
      case 'enteredReviewMode':
      case 'exitedReviewMode':
      case 'subAgentActivity':
      case 'functionCallOutput':
        return;
      default:
        startTool(item, at);
        if (phase === 'completed') {
          const r = toolResultOf(item);
          if (r) emit({ type: 'toolResult', id: r.id, content: r.content, isError: r.isError, at });
          called.delete(id);
        }
    }
  }

  /* Returns true for a notification of this thread that it handled. */
  function handle(method, p) {
    const at = now();
    switch (method) {
      case 'turn/started':
        turnId = String((p.turn && p.turn.id) || '');
        emit({ type: 'turnStart', turnId, at, ...(modelId() ? { modelId: modelId() } : {}), ...(effort() ? { effort: effort() } : {}) });
        return true;
      case 'turn/completed': {
        const turn = p.turn || {};
        const reason = stopReasonOf(turn);
        const ev = { type: 'turnEnd', turnId: String(turn.id || turnId), reason, at };
        if (reason === 'error') ev.error = errorOf(turn.error);
        turnId = '';
        streamed.clear();
        called.clear();
        emit(ev);
        return true;
      }
      case 'item/started': onItem(p.item, 'started', ms(p.startedAtMs) || at); return true;
      case 'item/completed': onItem(p.item, 'completed', ms(p.completedAtMs) || at); return true;
      case 'item/agentMessage/delta':
        if (p.itemId) streamed.add(String(p.itemId));
        if (p.delta) emit({ type: 'text', delta: String(p.delta) });
        return true;
      case 'item/reasoning/summaryTextDelta':
      case 'item/reasoning/textDelta':
        if (p.itemId) streamed.add(String(p.itemId));
        if (p.delta) emit({ type: 'reasoning', delta: String(p.delta) });
        return true;
      case 'item/reasoning/summaryPartAdded':
        if (p.itemId && streamed.has(String(p.itemId))) emit({ type: 'reasoning', delta: '\n\n' });
        return true;
      case 'turn/plan/updated': {
        const todos = todosOf(p.plan);
        const id = `plan:${p.turnId || turnId}:${++planSeq}`;
        emit({ type: 'toolCall', id, name: 'todowrite', input: { todos }, at });
        emit({ type: 'toolResult', id, content: p.explanation ? String(p.explanation) : '', isError: false, at });
        return true;
      }
      case 'thread/tokenUsage/updated':
        emit(usageOf(p.tokenUsage));
        return true;
      case 'thread/name/updated':
        if (typeof p.threadName === 'string' && p.threadName) emit({ type: 'title', title: p.threadName });
        return true;
      case 'error':
        if (p.willRetry) emit({ type: 'retry', attempt: 1, error: errorOf(p.error), at });
        return true;
      case 'thread/compacted':
        emit({ type: 'compaction', status: 'completed' });
        return true;
      default:
        return false;
    }
  }

  return { handle, get turnId() { return turnId; } };
}

/*
 * A stored thread (thread/read or thread/resume with its turns) as the AgentEvents of a replay. Codex records times
 * for an item only in newer builds; an item without one gets `at: 0`, which the page shows without a time or a
 * duration. A user message keeps its turn's start, since the turn begins with it.
 */
function historyEvents(thread) {
  const out = [];
  const turns = thread && Array.isArray(thread.turns) ? thread.turns : [];
  for (const turn of turns) {
    const start = ms(turn.startedAt) ? secondsToMs(turn.startedAt) : 0;
    out.push({ type: 'turnStart', turnId: String(turn.id || ''), at: start });
    for (const item of Array.isArray(turn.items) ? turn.items : []) {
      const at = ms(item.startedAtMs);
      switch (item.type) {
        case 'userMessage': {
          const u = userInputOf(item.content);
          out.push({ type: 'userMessage', text: u.text, at: at || start, ...(u.attachments.length ? { attachments: u.attachments } : {}), messageId: String(item.id) });
          break;
        }
        case 'hookPrompt': {
          const text = (item.fragments || []).map((f) => f && f.text).filter(Boolean).join('\n');
          if (text) out.push({ type: 'userMessage', text, at: at || start, synthetic: true });
          break;
        }
        case 'agentMessage':
          if (item.text) out.push({ type: 'text', delta: String(item.text), at });
          break;
        case 'reasoning': {
          const t = reasoningTextOf(item);
          if (t) out.push({ type: 'reasoning', delta: t, at });
          break;
        }
        case 'contextCompaction':
          out.push({ type: 'compaction', status: 'completed', id: String(item.id) });
          break;
        default: {
          const call = toolCallOf(item);
          if (!call) break;
          out.push({ type: 'toolCall', id: call.id, name: call.name, input: call.input, at });
          const r = toolResultOf(item);
          if (r) out.push({ type: 'toolResult', id: r.id, content: r.content, isError: r.isError, at: ms(item.completedAtMs) });
        }
      }
    }
    if (turn.status !== 'inProgress') {
      const end = { type: 'turnEnd', turnId: String(turn.id || ''), reason: stopReasonOf(turn), at: secondsToMs(turn.completedAt) };
      if (end.reason === 'error') end.error = errorOf(turn.error);
      out.push(end);
    }
  }
  return out;
}

/* A thread from thread/list as the SessionInfo of src/engines/contract.js. */
function sessionInfoOf(t) {
  if (!t || !t.id) return null;
  const st = t.status || {};
  const flags = Array.isArray(st.activeFlags) ? st.activeFlags : [];
  const waiting = flags.includes('waitingOnApproval') ? 'permission' : flags.includes('waitingOnUserInput') ? 'question' : '';
  const status = st.type === 'active' ? (waiting ? 'waiting' : 'working') : 'idle';
  const info = {
    id: String(t.id),
    title: String(t.name || t.preview || '').split('\n')[0].slice(0, 200),
    cwd: String(t.cwd || ''),
    createdAt: secondsToMs(t.createdAt),
    lastActiveAt: secondsToMs(t.recencyAt) || secondsToMs(t.updatedAt),
    status,
    lastUserAt: 0,
    lastReplyAt: 0,
  };
  if (waiting) info.waitingFor = { kind: waiting, tool: '' };
  return info;
}

module.exports = {
  errorOf, stopReasonOf, patchTextOf, applyUnifiedDiff, diffOfChange, todosOf, userInputOf, toolCallOf, toolResultOf, reasoningTextOf, usageOf,
  createLiveMapper, historyEvents, sessionInfoOf, secondsToMs,
};
