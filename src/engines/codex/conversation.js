// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * Implements the Conversation of src/engines/contract.js for one Codex thread, which is loaded in its channel's
 * app-server.
 *
 * A message starts a turn with turn/start. While a turn runs, a new message goes into it with turn/steer, as in Codex's
 * own extension, and when Codex refuses to steer, the message waits and starts the next turn. send() resolves with the
 * turnEnd of the turn that took the message and never rejects.
 *
 * The model, effort and mode chosen here go with the next turn/start; a mode of `default` leaves Codex's own approval
 * and sandbox settings. Approval requests and questions from the app-server wait for
 * respondPermission() and respondQuestion(); serverRequest/resolved settles one that was answered elsewhere.
 */
const fs = require('fs');
const { createLiveMapper, historyEvents, errorOf, userInputOf, diffOfChange } = require('./mapper');
const { commandChoicesOf } = require('./native');

const MODES = Object.freeze([
  { value: 'default', name: 'Codex settings', description: 'Uses Codex\'s own approval and sandbox settings' },
  { value: 'read-only', name: 'Read only', description: 'Asks before any change' },
  { value: 'full-access', name: 'Full access', description: 'Runs everything without asking' },
]);
const MODE_PARAMS = {
  'read-only': { approvalPolicy: 'on-request', sandboxPolicy: { type: 'readOnly', networkAccess: false } },
  'full-access': { approvalPolicy: 'never', sandboxPolicy: { type: 'dangerFullAccess' } },
};
const COMMANDS = Object.freeze([{ name: 'compact', description: 'Summarize the conversation to free context' }]);
/* The mode whose settings are the approval policy and sandbox Codex reported for a conversation, 'default' for any
   other: Codex keeps a conversation's last settings, so one opened again keeps the mode it ran in. */
function modeOf(policy) {
  const p = policy && typeof policy === 'object' ? policy : {};
  const sandbox = p.sandbox && typeof p.sandbox === 'object' ? p.sandbox : {};
  if (p.approvalPolicy === 'never' && sandbox.type === 'dangerFullAccess') return 'full-access';
  if (p.approvalPolicy === 'on-request' && sandbox.type === 'readOnly' && !sandbox.networkAccess) return 'read-only';
  return 'default';
}
const DECISION = { allowOnce: 'accept', allowSession: 'acceptForSession', deny: 'decline' };
/* Codex's first protocol, which some builds still use for a few approvals. Its denial is an object carrying the text
   the model is told; a bare 'denied' is not one of its decisions. */
const LEGACY_DENIED = Object.freeze({ denied: Object.freeze({ rejection: 'The user denied this request.' }) });
const LEGACY_DECISION = { allowOnce: 'approved', allowSession: 'approved_for_session', deny: LEGACY_DENIED };
const METHOD_NOT_FOUND = -32601;

const DIFF_FILE_MAX = 2 * 1024 * 1024;
const readSmall = (file) => (fs.statSync(file).size > DIFF_FILE_MAX ? null : fs.readFileSync(file, 'utf8'));

const modelIdOf = (m) => (typeof m === 'string' ? m.replace(/^codex\//, '') : m && (m.invokeId || String(m.id || '').replace(/^codex\//, ''))) || '';

/*
 * opts: server (the app-server handle), thread (the Thread of thread/start or thread/resume), policy (the
 * { approvalPolicy, sandbox } the same answer gave), existing (the thread was
 * resumed, so Codex has it on disk), model, effort, models() (the entries of model/list), channel and channels() (the
 * channel it runs on and every channel's name), moveTo(name, { persisted }) (resolves with the new channel's handle,
 * or rejects), reattach() (resolves with a new handle after the app-server exited), onDispose(id), readFile(path), now,
 * log.
 */
function createConversation(opts) {
  const { now = Date.now, log = () => {} } = opts;
  let server = opts.server;
  /* Codex writes a conversation to disk with its first turn; until then no other app-server can resume it. */
  let persisted = !!opts.existing;
  const thread = opts.thread || {};
  const id = String(thread.id);
  const listeners = new Set();
  const pending = new Map();
  const items = new Map();
  let model = modelIdOf(opts.model || thread.model || '');
  let effort = String(opts.effort || thread.reasoningEffort || '');
  /* The approval policy and sandbox Codex reported when the conversation started or was opened, or null. */
  const policy = opts.policy && typeof opts.policy === 'object' && opts.policy.approvalPolicy ? opts.policy : null;
  let mode = opts.existing && policy ? modeOf(policy) : 'default';
  let channel = String(opts.channel || '');
  const readFile = opts.readFile || readSmall;
  let title = String(thread.name || thread.preview || '').split('\n')[0];
  let status = 'idle';
  let waitingTool = '';
  let waitingKind = '';
  let lastUserAt = 0;
  let lastReplyAt = 0;
  let turnId = '';
  let waiters = [];
  let queued = [];
  /* Turns that ended, so that a turn/start answer arriving after its own turn/completed does not mark it running. */
  const ended = new Set();
  /* The turns this conversation asked Codex for, so that one Codex starts on its own is told apart: `asking` counts
     requests (turn/start, thread/compact/start) whose turn has not yet started, `asked` holds the ids turn/start
     answered with before their turn/started came, and `begun` the turns that started before their answer. */
  let asking = 0;
  const asked = new Set();
  const begun = new Set();
  function solicited(tid) {
    if (asked.delete(tid)) return true;
    if (asking > 0) { asking--; begun.add(tid); return true; }
    return false;
  }
  /* A request's answer: '' when it failed, so no turn of its own will start. */
  function answered(tid) {
    if (tid && begun.delete(tid)) return;
    asking = Math.max(0, asking - 1);
    if (tid) asked.add(tid);
  }
  let replay = thread.turns && thread.turns.length ? historyEvents(thread) : null;
  let disposed = false;

  const emit = (ev) => {
    if (ev.type === 'text' || ev.type === 'toolCall') lastReplyAt = now();
    for (const fn of [...listeners]) { try { fn(ev); } catch (e) { log(`codex listener failed: ${(e && e.stack) || e}`); } }
  };
  const mapper = createLiveMapper((ev) => {
    if (ev.type === 'turnStart') { turnId = ev.turnId; status = 'working'; }
    if (ev.type === 'title') title = ev.title;
    if (ev.type === 'turnEnd') {
      if (ev.turnId) ended.add(ev.turnId);
      turnId = '';
      status = 'idle';
      settleAll('cancel');
      emit(ev);
      const done = waiters;
      waiters = [];
      for (const w of done) w(ev);
      startQueued();
      return;
    }
    emit(ev);
  }, { now, modelId: () => (model ? `codex/${model}` : ''), effort: () => effort, solicited });

  function refreshWaiting() {
    const open = [...pending.values()];
    const last = open[open.length - 1];
    waitingKind = last ? last.kind : '';
    waitingTool = last ? last.tool : '';
    if (turnId) status = last ? 'waiting' : 'working';
  }

  function settleAll(action) {
    for (const [requestId, p] of [...pending]) {
      pending.delete(requestId);
      p.resolve(p.answerFor(action));
      emit(p.kind === 'permission' ? { type: 'permissionSettled', requestId, decision: 'deny' } : { type: 'questionSettled', requestId, action });
    }
    refreshWaiting();
  }

  function inputOf(text, extra = {}) {
    const input = [];
    const parts = [String(text == null ? '' : text)];
    const images = Array.isArray(extra) ? extra : (extra.images || []);
    const files = Array.isArray(extra) ? [] : (extra.files || []);
    for (const f of files) {
      if (!f || !f.path) continue;
      if (typeof f.text === 'string') {
        const range = f.startLine ? `:${f.startLine}${f.endLine && f.endLine !== f.startLine ? `-${f.endLine}` : ''}` : '';
        parts.push(`\n\n${f.path}${range}\n\`\`\`\n${f.text}\n\`\`\``);
      } else input.push({ type: 'mention', name: f.name || String(f.path).split(/[\\/]/).pop(), path: f.path });
    }
    input.unshift({ type: 'text', text: parts.join(''), text_elements: [] });
    for (const img of images) {
      if (img && img.data && img.mediaType) input.push({ type: 'image', url: `data:${img.mediaType};base64,${img.data}` });
    }
    return input;
  }

  function attachmentsOf(input) {
    return userInputOf(input).attachments.concat(input.filter((c) => c.type === 'image').map(() => ({ kind: 'image', name: 'image' })));
  }

  function waitTurnEnd() {
    let resolve;
    const promise = new Promise((r) => { resolve = r; });
    waiters.push(resolve);
    return { promise, resolve };
  }

  async function live() {
    if (!server.exited) return server;
    if (typeof opts.reattach !== 'function') throw new Error('Codex stopped (codex app-server exited)');
    server = await opts.reattach();
    return server;
  }

  async function startTurn(input) {
    const params = { threadId: id, input, ...(model ? { model } : {}), ...(effort ? { effort } : {}), ...(MODE_PARAMS[mode] || {}) };
    const end = waitTurnEnd();
    asking++;
    try {
      const r = await (await live()).request('turn/start', params, { timeoutMs: 120000 });
      persisted = true;
      const started = r && r.turn && r.turn.id ? String(r.turn.id) : '';
      if (started) answered(started);
      if (started && !turnId && !ended.has(started)) { turnId = started; status = 'working'; }
    } catch (e) {
      answered('');
      const ev = { type: 'turnEnd', turnId: '', reason: 'error', at: now(), error: errorOf(e) };
      waiters = waiters.filter((w) => w !== end.resolve);
      emit(ev);
      return ev;
    }
    return end.promise;
  }

  function startQueued() {
    if (!queued.length || turnId) return;
    const next = queued.shift();
    startTurn(next.input).then(next.resolve);
  }

  async function compact() {
    asking++;
    try { await (await live()).request('thread/compact/start', { threadId: id }); } catch (e) {
      answered('');
      emit({ type: 'compaction', status: 'failed', error: e.message });
    }
    return null;
  }

  async function send(text, extra = {}) {
    if (disposed) return { type: 'turnEnd', turnId: '', reason: 'error', at: now(), error: { kind: 'unavailable', message: 'The conversation is closed' } };
    if (/^\/compact\s*$/.test(String(text || ''))) return compact();
    const input = inputOf(text, extra);
    lastUserAt = now();
    const attachments = attachmentsOf(input);
    emit({ type: 'userMessage', text: String(text == null ? '' : text), at: lastUserAt, ...(attachments.length ? { attachments } : {}) });
    if (turnId) {
      try {
        const end = waitTurnEnd();
        try {
          await (await live()).request('turn/steer', { threadId: id, input, expectedTurnId: turnId });
        } catch (e) {
          waiters = waiters.filter((w) => w !== end.resolve);
          throw e;
        }
        return end.promise;
      } catch (e) {
        log(`codex could not add the message to turn ${turnId}: ${e.message}`);
        if (turnId) return new Promise((resolve) => queued.push({ input, resolve }));
      }
    }
    return startTurn(input);
  }

  function abort() {
    for (const q of queued.splice(0)) q.resolve({ type: 'turnEnd', turnId: '', reason: 'aborted', at: now() });
    if (!turnId) return;
    server.request('turn/interrupt', { threadId: id, turnId }).catch((e) => log(`codex turn/interrupt: ${e.message}`));
  }

  /* A request this conversation does not know, such as a dynamic tool's call, is answered with JSON-RPC's
     method-not-found error: Codex cannot read a null result as any of its replies. */
  function onServerRequest(method, p, requestId) {
    const key = String(requestId);
    return new Promise((resolve, reject) => {
      const add = (entry, ev) => {
        pending.set(key, { ...entry, resolve });
        refreshWaiting();
        emit(ev);
      };
      if (method === 'item/commandExecution/requestApproval' || method === 'execCommandApproval') {
        const legacy = method === 'execCommandApproval';
        const command = legacy ? (Array.isArray(p.command) ? p.command.join(' ') : String(p.command || '')) : String(p.command || '');
        const network = !legacy && p.networkApprovalContext;
        /* The choices Codex offers beyond the common three, its rules among them; respondPermission() takes their ids. */
        const choices = legacy ? null : commandChoicesOf(p);
        const request = network
          ? { kind: 'other', tool: 'shell', summary: 'Allow network access', detail: [p.reason, command].filter(Boolean).join('\n') }
          : { kind: 'command', tool: 'shell', summary: command || 'Run a command', command, ...(p.reason ? { detail: String(p.reason) } : {}) };
        if (!legacy && p.cwd) request.cwd = String(p.cwd);
        if (choices) request.choices = choices.map((c) => ({ id: c.id, label: c.label, ...(c.description ? { description: c.description } : {}) }));
        add({ kind: 'permission', tool: 'shell', choices, answerFor: (d) => {
          const choice = choices && choices.find((c) => c.id === d);
          if (choice) return { decision: choice.answer };
          return legacy ? { decision: d === 'cancel' ? 'abort' : LEGACY_DECISION[d] || LEGACY_DENIED } : { decision: d === 'cancel' ? 'cancel' : DECISION[d] || 'decline' };
        } },
          { type: 'permission', requestId: key, request, ...(p.itemId || p.callId ? { toolId: String(p.itemId || p.callId) } : {}) });
        return;
      }
      if (method === 'item/fileChange/requestApproval' || method === 'applyPatchApproval') {
        const legacy = method === 'applyPatchApproval';
        const item = items.get(String(p.itemId || p.callId || ''));
        const paths = legacy ? Object.keys(p.fileChanges || {}) : ((item && item.changes) || []).map((c) => c.path);
        const diff = !legacy && item && item.changes && item.changes.length === 1 ? diffOfChange(item.changes[0], readFile) : null;
        const request = { kind: 'edit', tool: 'apply_patch', summary: paths.length ? `Edit ${paths.join(', ')}` : 'Edit files', ...(paths[0] ? { path: paths[0] } : {}),
          ...(p.reason ? { detail: String(p.reason) } : {}), ...(diff ? { diff } : {}) };
        add({ kind: 'permission', tool: 'apply_patch', answerFor: (d) => (legacy ? { decision: d === 'cancel' ? 'abort' : LEGACY_DECISION[d] || LEGACY_DENIED } : { decision: d === 'cancel' ? 'cancel' : DECISION[d] || 'decline' }) },
          { type: 'permission', requestId: key, request, ...(p.itemId || p.callId ? { toolId: String(p.itemId || p.callId) } : {}) });
        return;
      }
      if (method === 'item/permissions/requestApproval') {
        const asked = p.permissions || {};
        const granted = {};
        if (asked.network) granted.network = asked.network;
        if (asked.fileSystem) granted.fileSystem = asked.fileSystem;
        const request = { kind: 'other', tool: 'permissions', summary: 'Grant more permissions', detail: [p.reason, JSON.stringify(granted)].filter(Boolean).join('\n') };
        add({ kind: 'permission', tool: 'permissions', answerFor: (d) => (d === 'allowOnce' || d === 'allowSession' ? { permissions: granted, scope: d === 'allowSession' ? 'session' : 'turn' } : { permissions: {}, scope: 'turn' }) },
          { type: 'permission', requestId: key, request, ...(p.itemId ? { toolId: String(p.itemId) } : {}) });
        return;
      }
      if (method === 'item/tool/requestUserInput') {
        const questions = Array.isArray(p.questions) ? p.questions : [];
        const properties = {};
        for (const q of questions) {
          if (!q || !q.id) continue;
          const labels = Array.isArray(q.options) ? q.options.map((o) => o && o.label).filter(Boolean) : [];
          properties[q.id] = labels.length && !q.isOther
            ? { type: 'string', enum: labels, title: q.header || q.question, description: q.question }
            : { type: 'string', title: q.header || q.question, description: q.question };
        }
        const schema = { type: 'object', properties, required: Object.keys(properties) };
        const message = questions.map((q) => q && q.question).filter(Boolean).join('\n');
        add({ kind: 'question', tool: 'question', answerFor: (action, content) => {
          if (action !== 'accept' || !content) return { answers: {} };
          const answers = {};
          for (const [k, v] of Object.entries(content)) answers[k] = { answers: (Array.isArray(v) ? v : [v]).map(String) };
          return { answers };
        } }, { type: 'question', requestId: key, message, schema, ...(p.itemId ? { toolId: String(p.itemId) } : {}) });
        return;
      }
      if (method === 'mcpServer/elicitation/request') {
        const form = p.mode !== 'url';
        const schema = form && p.requestedSchema && typeof p.requestedSchema === 'object' ? p.requestedSchema : { type: 'object', properties: {} };
        const message = [p.serverName ? `${p.serverName}: ${p.message || ''}` : String(p.message || ''), p.url ? String(p.url) : ''].filter(Boolean).join('\n');
        add({ kind: 'question', tool: String(p.serverName || 'mcp'), answerFor: (action, content) => ({ action, content: action === 'accept' && form ? (content || {}) : null, _meta: null }) },
          { type: 'question', requestId: key, message, schema });
        return;
      }
      reject({ code: METHOD_NOT_FOUND, message: `Method not found: ${method}` });
    });
  }

  /* `decision` is a PermissionDecision, or the id of one of the request's `choices`, which settles as the common
     decision closest to it and names the choice. */
  function respondPermission(requestId, decision) {
    const p = pending.get(String(requestId));
    if (!p || p.kind !== 'permission') return false;
    pending.delete(String(requestId));
    p.resolve(p.answerFor(decision));
    refreshWaiting();
    const choice = p.choices && p.choices.find((c) => c.id === decision);
    emit({ type: 'permissionSettled', requestId: String(requestId), decision: choice ? choice.decision : decision, ...(choice ? { choice: choice.id } : {}) });
    return true;
  }

  function respondQuestion(requestId, answer) {
    const p = pending.get(String(requestId));
    if (!p || p.kind !== 'question') return false;
    const action = answer && ['accept', 'decline', 'cancel'].includes(answer.action) ? answer.action : 'cancel';
    pending.delete(String(requestId));
    p.resolve(p.answerFor(action, answer && answer.content));
    refreshWaiting();
    emit({ type: 'questionSettled', requestId: String(requestId), action });
    return true;
  }

  function onNotification(method, p) {
    if ((method === 'item/started' || method === 'item/completed') && p.item && p.item.type === 'fileChange') items.set(String(p.item.id), p.item);
    if (method === 'serverRequest/resolved') {
      const key = String(p.requestId);
      const entry = pending.get(key);
      if (entry) {
        pending.delete(key);
        entry.resolve(entry.answerFor('cancel'));
        refreshWaiting();
        emit(entry.kind === 'permission' ? { type: 'permissionSettled', requestId: key, decision: 'deny' } : { type: 'questionSettled', requestId: key, action: 'cancel' });
      }
      return;
    }
    if (method === 'thread/status/changed' && p.status && p.status.type !== 'active' && turnId) return;
    mapper.handle(method, p);
  }

  function options() {
    const entries = typeof opts.models === 'function' ? opts.models() : [];
    const current = entries.find((m) => m.id === model || m.model === model);
    const efforts = current && Array.isArray(current.supportedReasoningEfforts) ? current.supportedReasoningEfforts : [];
    const out = [];
    const names = typeof opts.channels === 'function' ? opts.channels() : [];
    if (names.length > 1) out.push({ id: 'channel', name: 'Channel', value: channel || names[0], values: names.map((n) => ({ value: n, name: n })) });
    if (efforts.length) {
      out.push({ id: 'effort', name: 'Effort', value: effort || String(current.defaultReasoningEffort || ''),
        values: efforts.map((e) => ({ value: String(e.reasoningEffort), name: String(e.reasoningEffort), ...(e.description ? { description: e.description } : {}) })) });
    }
    out.push({ id: 'mode', name: 'Mode', value: mode, values: MODES.map((m) => ({ ...m })) });
    return out;
  }

  async function setOption(optionId, value) {
    if (optionId === 'channel') {
      if (!value || value === channel) return;
      if (typeof opts.moveTo !== 'function') throw new Error('The channel of this conversation cannot be changed');
      if (turnId) throw new Error('Wait for the turn to end before changing the channel.');
      server = await opts.moveTo(String(value), { persisted });
      channel = String(value);
    } else if (optionId === 'effort') effort = String(value || '');
    else if (optionId === 'mode' && MODES.some((m) => m.value === value)) mode = value;
    else return;
    emit({ type: 'options', options: options() });
  }

  return {
    id,
    get cwd() { return String(thread.cwd || ''); },
    get title() { return title; },
    get status() { return status; },
    get waitingTool() { return waitingTool; },
    get waitingKind() { return waitingKind; },
    get lastUserAt() { return lastUserAt; },
    get lastReplyAt() { return lastReplyAt; },
    on(fn) { listeners.add(fn); return () => listeners.delete(fn); },
    send,
    abort,
    async setModel(m) {
      model = modelIdOf(m);
      const entry = (typeof opts.models === 'function' ? opts.models() : []).find((x) => x.id === model || x.model === model);
      const levels = entry && Array.isArray(entry.supportedReasoningEfforts) ? entry.supportedReasoningEfforts.map((e) => String(e.reasoningEffort)) : [];
      if (effort && levels.length && !levels.includes(effort)) effort = String(entry.defaultReasoningEffort || levels[0]);
      emit({ type: 'options', options: options() });
    },
    getModel: () => (model ? `codex/${model}` : ''),
    preferEffort(value) { return setOption('effort', value); },
    options,
    setOption,
    /* Whether Codex runs this conversation's tools without asking: as its mode sets, or for `default` as Codex reported
       when the conversation started or was opened; null when Codex reported nothing. */
    runsUnasked() {
      if (mode === 'full-access') return true;
      if (mode === 'read-only') return false;
      if (!policy) return null;
      return modeOf(policy) === 'full-access';
    },
    commands: () => COMMANDS.map((c) => ({ ...c })),
    attachments: () => ({ images: true, files: true, selection: true }),
    respondPermission,
    respondQuestion,
    async history() {
      if (replay) return replay.slice();
      if (!persisted) return [];
      return this.reload();
    },
    async reload() {
      const r = await (await live()).request('thread/read', { threadId: id, includeTurns: true });
      replay = historyEvents(r && r.thread);
      return replay.slice();
    },
    checkBackground() {},
    dispose() {
      if (disposed) return;
      disposed = true;
      settleAll('cancel');
      listeners.clear();
      if (typeof opts.onDispose === 'function') opts.onDispose(id);
    },
    /* Used by the engine (src/engines/codex/index.js) to pass in this thread's app-server messages. */
    _onNotification: onNotification,
    get _channel() { return channel; },
    get _server() { return server; },
    _onServerRequest: onServerRequest,
  };
}

module.exports = { createConversation, MODES, modelIdOf };
