// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * Claude Code's stream-json messages as the AgentEvents of src/engines/contract.js.
 *
 * With --include-partial-messages the program sends each model call twice over: as stream_event deltas while it
 * streams, and as one assistant message per content block once the block is complete. Text and reasoning come from
 * the deltas, so they show as they arrive; a block whose message streamed no deltas (a program run without that
 * option, a reply the program made up itself) comes from the assistant message instead, as do tool calls, whose whole
 * input only the assistant message has.
 *
 * A subagent's messages carry the id of the tool call that started it in parent_tool_use_id; they become `subagent`
 * events of that call, titled by the call's description. A subagent the program runs in the background answers its
 * call at once; it stays running until its task's notification, whose summary (its report) the `done` event carries.
 *
 * What the conversation leaves running or scheduled (background.js) becomes `background` events, for commands and
 * monitors in the background and for `claude --bg` sessions, and `pending` events, the whole list of what it still
 * waits for (src/engines/contract.js PendingItem), sent when the list changes; pendingNow() gives the list as it stands,
 * for the conversation to send once its program has started, and later lists are sent as they differ from it. A
 * scheduled prompt that fires shows as a command_lifecycle message with a
 * wakeup_source, which the conversation passes on here as well. check() reads the records of `claude --bg` sessions again (`jobs`, background.js
 * createJobs()); without `jobs` they are not followed. A command or a subagent that has run in the foreground for a few
 * seconds becomes a task of the program (task_started with is_backgrounded false), and a `foreground` event names its
 * call: from then until the call's result the conversation's runInBackground() can move it to the background.
 *
 * A permission request carries what allowing the call in the project grants (allowSessionOf()), from the program's
 * permission_suggestions: the rules and folders, and the settings file they are kept in.
 *
 * Every turn ends with a result message, which carries the stop reason, the whole session's cost so far and the
 * figures of each model. The program also begins turns on its own, when a background task it waited for has finished;
 * such a turn starts with content and no message from here, and is reported as a turnStart with `unsolicited: true`.
 *
 * `notice` is an extra event for a warning the program showed the user (a model the organization does not allow, and
 * the model it used instead); the conversation logs it and does not pass it to the chat page.
 */
const { createWork, durableJobs } = require('./background');

const PROVIDER = 'claude';
const AGENT_TOOLS = new Set(['Task', 'Agent']);
/* The kinds of task a call running in the foreground can be moved to the background as. */
const MOVABLE = new Set(['local_bash', 'local_agent']);
const INTERRUPTED = '[Request interrupted by user';
const STOP = Object.freeze({ end_turn: 'endTurn', stop_sequence: 'endTurn', tool_use: 'endTurn', pause_turn: 'endTurn', max_tokens: 'maxTokens', refusal: 'refused' });

const num = (v) => (typeof v === 'number' && Number.isFinite(v) ? v : 0);
const timeOf = (msg, now) => { const t = msg && Date.parse(msg.timestamp || msg.written_at || ''); return t > 0 ? t : now(); };

/* A tool's result as text; the program's <tool_use_error> wrapper around an error is left out. */
function resultText(content) {
  const text = typeof content === 'string' ? content : !Array.isArray(content) ? ''
    : content.map((p) => (p && p.type === 'text' ? String(p.text || '') : p && p.type === 'image' ? '[image]' : '')).filter(Boolean).join('\n');
  const m = /^\s*<tool_use_error>([\s\S]*)<\/tool_use_error>\s*$/.exec(text);
  return m ? m[1] : text;
}

function userText(content) {
  if (typeof content === 'string') return content;
  if (!Array.isArray(content)) return '';
  return content.filter((p) => p && p.type === 'text').map((p) => String(p.text || '')).join('\n');
}

/* A ProviderError for a failed turn, from the HTTP status of the model call and the program's error text. */
function errorOf(result) {
  const words = Array.isArray(result.errors) && result.errors.length ? result.errors.join('\n')
    : typeof result.result === 'string' && result.result ? result.result : 'Claude Code ended the turn with an error.';
  const status = num(result.api_error_status);
  if (status === 401 || status === 403 || /authenticat|log ?in|credential|api key/i.test(words) && !status) return { kind: 'auth', message: words };
  if (status === 429) return { kind: 'throttled', message: words };
  if (/prompt is too long|context (?:length|window)|too many tokens/i.test(words)) return { kind: 'contextTooLong', message: words };
  if (status === 400 || status === 404 || status === 422) return { kind: 'badRequest', message: words };
  if (/refus/i.test(words)) return { kind: 'refused', message: words };
  return { kind: 'unavailable', message: words };
}

/* The usage figures of one model call; contextUsed is its input, cache and output tokens together. */
function usageOf(u) {
  const input = num(u.input_tokens), output = num(u.output_tokens);
  const cacheRead = num(u.cache_read_input_tokens), cacheWrite = num(u.cache_creation_input_tokens);
  return { input, output, cacheRead, cacheWrite, contextUsed: input + cacheRead + cacheWrite + output };
}

/* Where a permission rule is kept, as Claude Code's own prompt names each destination, and the settings file. */
const DESTINATIONS = Object.freeze({
  localSettings: { where: 'this project (just you)', file: '.claude/settings.local.json' },
  projectSettings: { where: 'this project (shared)', file: '.claude/settings.json' },
  userSettings: { where: 'all projects', file: '~/.claude/settings.json' },
  session: { where: 'this session', file: '' },
  cliArg: { where: 'startup options', file: '' },
});
/*
 * The permission updates that allowing a call in the project applies: the program's permission_suggestions, without
 * a switch of permission mode when rules are suggested, as Claude Code's own prompt does.
 */
function grantOf(suggestions) {
  const list = (Array.isArray(suggestions) ? suggestions : []).filter((s) => s && typeof s === 'object' && typeof s.type === 'string');
  const rules = list.some((s) => (s.type === 'addRules' || s.type === 'replaceRules') && Array.isArray(s.rules) && s.rules.length);
  return rules ? list.filter((s) => s.type !== 'setMode') : list;
}

/* A rule as Claude Code's settings write it: Bash(npm test *), or the tool's name alone for the whole tool. */
const ruleText = (r) => (r && r.toolName ? (r.ruleContent ? `${r.toolName}(${r.ruleContent})` : String(r.toolName)) : '');

/*
 * What allowing a call in the project grants (PermissionRequest.allowSession in src/engines/contract.js), from the
 * updates grantOf() applies; null when none of them is a rule, a folder or a mode, which is all it can name.
 *   label        one line naming what is allowed and where it is kept, without a verb: "Bash(npm test *) for this
 *                project (just you)"
 *   rules        each rule as the settings file writes it
 *   directories  folders the call gets access to
 *   mode         a permission mode the conversation switches to
 *   destination  the program's name for where it is kept: localSettings, projectSettings, userSettings, session
 *   where, file  that place as the user would say it, and the settings file it is written to ('' when none)
 */
function allowSessionOf(suggestions) {
  const granted = grantOf(suggestions);
  if (!granted.length) return null;
  const rules = [], directories = [];
  let mode = '', destination = '';
  /* Rules, folders and a mode are what the label can name; another kind of update is applied all the same. */
  for (const s of granted) {
    if (s.type === 'setMode') { if (typeof s.mode === 'string') mode = s.mode; continue; }
    if (s.type !== 'addRules' && s.type !== 'replaceRules' && s.type !== 'addDirectories') continue;
    if (!destination && typeof s.destination === 'string') destination = s.destination;
    if (s.type === 'addDirectories') { for (const d of Array.isArray(s.directories) ? s.directories : []) if (typeof d === 'string' && d) directories.push(d); }
    else for (const r of Array.isArray(s.rules) ? s.rules : []) { const t = ruleText(r); if (t && !rules.includes(t)) rules.push(t); }
  }
  if (!rules.length && !directories.length && !mode) return null;
  if (!destination) destination = (granted.find((s) => typeof s.destination === 'string') || {}).destination || 'session';
  const place = DESTINATIONS[destination] || { where: destination, file: '' };
  const named = rules.length === 1 ? rules[0] : rules.length === 2 ? `${rules[0]} and ${rules[1]}` : rules.length ? `${rules[0]} and ${rules.length - 1} more` : '';
  const folders = directories.length === 1 ? directories[0] : directories.length ? `${directories.length} directories` : '';
  const modeWords = mode === 'acceptEdits' ? 'all edits and deletes this session' : mode === 'default' ? 'switching back to normal mode' : mode ? `${mode} mode this session` : '';
  const access = destination === 'session' ? 'access' : 'lasting access';
  let label;
  if (named) label = `${named} for ${place.where}${folders ? `, and ${access} to ${folders}` : ''}`;
  else if (folders) label = `access to ${folders} for ${place.where}${mode === 'acceptEdits' ? `, and ${modeWords}` : ''}`;
  else label = modeWords;
  const out = { label, rules, directories, destination, where: place.where, file: place.file };
  if (mode) out.mode = mode;
  return out;
}

/* The PermissionRequest (src/engines/contract.js) of a can_use_tool request. */
function permissionOf(req) {
  const out = requestOf(req);
  const allowSession = allowSessionOf(req.permission_suggestions);
  if (allowSession) out.allowSession = allowSession;
  return out;
}

function requestOf(req) {
  const tool = String(req.tool_name || '');
  const input = req.input && typeof req.input === 'object' ? req.input : {};
  const summary = String(req.description || req.decision_reason || req.display_name || tool);
  const file = typeof input.file_path === 'string' ? input.file_path : typeof input.notebook_path === 'string' ? input.notebook_path : '';
  if (tool === 'Write') return { kind: 'write', tool, summary, path: file, detail: req.decision_reason || undefined };
  if (tool === 'Edit' || tool === 'MultiEdit' || tool === 'NotebookEdit') {
    const out = { kind: 'edit', tool, summary, path: file, detail: req.decision_reason || undefined };
    if (tool === 'Edit' && typeof input.old_string === 'string' && typeof input.new_string === 'string') {
      out.diff = { path: file, before: input.old_string, after: input.new_string };
    }
    return out;
  }
  if (tool === 'Bash' || tool === 'PowerShell') {
    return { kind: 'command', tool, summary: String(input.description || summary), command: String(input.command || ''), detail: req.decision_reason || undefined };
  }
  if ((tool === 'Read' || tool === 'Glob' || tool === 'Grep') && req.blocked_path) {
    return { kind: 'read-outside', tool, summary, path: String(req.blocked_path), detail: req.decision_reason || undefined };
  }
  return { kind: 'other', tool, summary, detail: JSON.stringify(input) };
}

/*
 * One mapper per conversation. `now` stamps the events of a message that has no timestamp. `newTurnId()` names a turn
 * the program began. `jobs` follows the `claude --bg` sessions the conversation starts (background.js createJobs()),
 * and `durable(cwd, sessionId)` gives the durable prompts the program takes up again as it starts.
 */
function createMapper({ now = Date.now, newTurnId = () => `turn_${Date.now().toString(36)}`, jobs = null, durable = durableJobs } = {}) {
  const state = { sessionId: '', model: '', permissionMode: '', tools: [], contextWindow: 0, costSoFar: null, cwd: '' };
  const work = createWork({ now, jobs });
  /* The last pending list sent, as JSON; null before the first. */
  let pendingKey = null;
  let seeded = false;
  let turn = null;
  const streamed = new Set();
  const subagents = new Map();
  /* The context size of the conversation's last model call; the result message's usage covers the whole turn and
     does not give it. */
  let lastContext = 0;
  /* Each model call's usage as message_start gave it, by message, for the message_delta that may give only output. */
  const started = new Map();
  /* The message whose text came last, by parent, while nothing else came after it: the next message's text in the
     same turn starts a paragraph of its own instead of running on. */
  const lastText = new Map();
  const textOf = (msg, key, delta) => {
    const parent = msg.parent_tool_use_id || '';
    const prev = lastText.get(parent);
    lastText.set(parent, key);
    return prev && prev !== key ? `\n\n${delta}` : delta;
  };

  /* A message_delta's usage, with the input and cache figures message_start gave where it has none of its own. */
  const mergedUsage = (key, u) => {
    const first = started.get(key) || {};
    const out = { ...first };
    for (const [k, v] of Object.entries(u || {})) if (typeof v === 'number' && (v > 0 || !(k in out))) out[k] = v;
    return out;
  };

  const begin = (out, at, unsolicited) => {
    if (turn) return;
    lastText.clear();
    turn = { id: newTurnId(), interrupted: false };
    const ev = { type: 'turnStart', turnId: turn.id, at, modelId: state.model ? `${PROVIDER}/${state.model}` : undefined };
    if (unsolicited) ev.unsolicited = true;
    out.push(ev);
  };

  const wrap = (msg, ev) => {
    const parent = msg.parent_tool_use_id;
    if (!parent) return ev;
    const sub = subagents.get(parent) || { title: 'Subagent' };
    return { type: 'subagent', childId: parent, title: sub.title, status: 'running', toolId: parent, event: ev };
  };

  const onStream = (msg, out, at) => {
    const ev = msg.event || {};
    const key = `${msg.parent_tool_use_id || ''}:${msg.api_message_id || ''}`;
    if (ev.type === 'message_start' && ev.message && typeof ev.message.model === 'string' && !msg.parent_tool_use_id && !state.model) state.model = ev.message.model;
    if (ev.type === 'message_start' && ev.message && ev.message.usage && !msg.parent_tool_use_id) started.set(key, ev.message.usage);
    if (ev.type === 'content_block_delta' && ev.delta) {
      const d = ev.delta;
      if (d.type === 'text_delta' && d.text) { begin(out, at, true); streamed.add(key); out.push(wrap(msg, { type: 'text', delta: textOf(msg, key, String(d.text)) })); }
      else if (d.type === 'thinking_delta' && d.thinking) { begin(out, at, true); streamed.add(key); out.push(wrap(msg, { type: 'reasoning', delta: String(d.thinking) })); }
    }
    if (ev.type === 'message_delta' && ev.usage && !msg.parent_tool_use_id) {
      const u = usageOf(mergedUsage(key, ev.usage));
      out.push({ type: 'usage', ...u, ...(state.contextWindow ? { contextWindow: state.contextWindow } : {}) });
    }
  };

  const onAssistant = (msg, out, at) => {
    const m = msg.message || {};
    const key = `${msg.parent_tool_use_id || ''}:${m.id || ''}`;
    for (const b of Array.isArray(m.content) ? m.content : []) {
      if (!b) continue;
      if (b.type === 'text' && b.text && !streamed.has(key)) { begin(out, at, true); out.push(wrap(msg, { type: 'text', delta: textOf(msg, key, String(b.text)), at })); }
      else if (b.type === 'thinking' && b.thinking && !streamed.has(key)) { begin(out, at, true); out.push(wrap(msg, { type: 'reasoning', delta: String(b.thinking), at })); }
      else if (b.type === 'tool_use') {
        begin(out, at, true);
        lastText.delete(msg.parent_tool_use_id || '');
        const input = b.input && typeof b.input === 'object' ? b.input : {};
        work.call(b.id, b.name, input);
        if (AGENT_TOOLS.has(b.name)) {
          const title = String(input.description || input.subagent_type || 'Subagent');
          subagents.set(b.id, { title });
          out.push({ type: 'toolCall', id: String(b.id), name: String(b.name), input, at });
          out.push({ type: 'subagent', childId: String(b.id), title, status: 'running', toolId: String(b.id) });
        } else out.push(wrap(msg, { type: 'toolCall', id: String(b.id), name: String(b.name), input, at }));
      }
    }
  };

  const onUser = (msg, out, at) => {
    const m = msg.message || {};
    const content = m.content;
    if (msg.isReplay) {
      const text = userText(content);
      if (!text || text.startsWith(INTERRUPTED)) return;
      const ev = { type: 'userMessage', text, at, messageId: msg.uuid || undefined };
      if (msg.isSynthetic) ev.synthetic = true;
      out.push(ev);
      return;
    }
    if (!Array.isArray(content)) return;
    const results = content.filter((b) => b && b.type === 'tool_result');
    /* tool_use_result is the program's own account of the call, given for a message that answers one call. */
    const meta = results.length === 1 && msg.tool_use_result && typeof msg.tool_use_result === 'object' ? msg.tool_use_result : null;
    for (const b of results) {
      const id = String(b.tool_use_id || '');
      const ev = { type: 'toolResult', id, content: resultText(b.content), isError: b.is_error === true, at };
      if (subagents.has(id) && !msg.parent_tool_use_id) {
        out.push(ev);
        const async = !!meta && (meta.isAsync === true || meta.status === 'async_launched');
        if (b.is_error !== true && (async || work.isBackground(id))) subagents.get(id).background = true;
        else {
          out.push({ type: 'subagent', childId: id, title: subagents.get(id).title, status: b.is_error === true ? 'failed' : 'done', toolId: id });
          subagents.delete(id);
        }
      } else out.push(wrap(msg, ev));
      take(work.result(id, { meta, text: ev.content, isError: ev.isError }), out);
    }
  };

  /* The events of background.js, with a subagent's end as a `subagent` event of the call that started it. */
  const take = (evs, out) => {
    for (const ev of evs) {
      if (ev.type !== 'subagentEnd') { out.push(ev); continue; }
      const sub = subagents.get(ev.toolId);
      const done = { type: 'subagent', childId: ev.toolId, title: (sub && sub.title) || ev.title || 'Subagent', status: ev.status, toolId: ev.toolId };
      if (ev.summary) done.summary = ev.summary;
      if (ev.status === 'failed' && ev.summary) done.error = ev.summary;
      subagents.delete(ev.toolId);
      out.push(done);
    }
  };

  /* A `pending` event when the list differs from the one sent last; an empty one is not sent before any other. */
  const notePending = (out) => {
    const items = work.pending();
    const key = JSON.stringify(items);
    if (key === pendingKey || (pendingKey === null && !items.length)) return;
    pendingKey = key;
    out.push({ type: 'pending', items });
  };

  const onResult = (msg, out, at) => {
    begin(out, at, true);
    const usage = msg.modelUsage && typeof msg.modelUsage === 'object' ? msg.modelUsage : {};
    const mine = usage[state.model] || Object.values(usage)[0];
    if (mine && num(mine.contextWindow)) state.contextWindow = num(mine.contextWindow);
    const total = num(msg.total_cost_usd);
    const cost = state.costSoFar === null || total < state.costSoFar ? total : total - state.costSoFar;
    state.costSoFar = total;
    out.push({ type: 'usage', ...usageOf(msg.usage || {}), contextUsed: lastContext, ...(state.contextWindow ? { contextWindow: state.contextWindow } : {}), costUsd: cost });
    const aborted = turn.interrupted || /^aborted/.test(String(msg.terminal_reason || ''));
    let reason, error;
    if (aborted) reason = 'aborted';
    else if (msg.is_error || msg.subtype !== 'success') { reason = 'error'; error = errorOf(msg); }
    else reason = STOP[msg.stop_reason] || 'endTurn';
    const ev = { type: 'turnEnd', turnId: turn.id, reason, at };
    if (error) ev.error = error;
    out.push(ev);
    turn = null;
    streamed.clear();
  };

  const onSystem = (msg, out, at) => {
    const s = msg.subtype;
    if (s === 'init') {
      if (typeof msg.session_id === 'string') state.sessionId = msg.session_id;
      if (typeof msg.model === 'string') state.model = msg.model;
      if (typeof msg.permissionMode === 'string') state.permissionMode = msg.permissionMode;
      if (Array.isArray(msg.tools)) state.tools = msg.tools.slice();
      if (typeof msg.cwd === 'string') state.cwd = msg.cwd;
      if (!seeded && state.cwd && state.sessionId && typeof durable === 'function') {
        seeded = true;
        try { work.scheduled(durable(state.cwd, state.sessionId)); } catch (_) { /* none read */ }
      }
    } else if (s === 'task_started' || s === 'task_updated' || s === 'task_notification' || s === 'background_tasks_changed') {
      /* A command or a subagent that has run in the foreground for a few seconds becomes a task the program can move
         to the background (the conversation's runInBackground()). */
      if (s === 'task_started' && msg.is_backgrounded === false && msg.skip_transcript !== true && MOVABLE.has(msg.task_type)
        && typeof msg.tool_use_id === 'string' && msg.tool_use_id) out.push({ type: 'foreground', toolId: msg.tool_use_id, at });
      take(work.system(msg), out);
    } else if (s === 'commands_changed' && Array.isArray(msg.commands)) {
      out.push({ type: 'commands', commands: commandsOf(msg.commands) });
    } else if (s === 'status' && msg.status === 'compacting') {
      out.push({ type: 'compaction', status: 'running' });
    } else if (s === 'compact_boundary') {
      out.push({ type: 'compaction', status: 'completed', id: msg.uuid || undefined });
    } else if (s === 'api_retry') {
      const ev = { type: 'retry', attempt: num(msg.attempt), at };
      if (num(msg.retry_delay_ms)) ev.waitMs = num(msg.retry_delay_ms);
      if (msg.error_status || msg.error) ev.error = errorOf({ api_error_status: msg.error_status, result: typeof msg.error === 'string' ? msg.error : '' });
      out.push(ev);
    } else if (s === 'informational' && typeof msg.content === 'string' && msg.content) {
      out.push({ type: 'notice', level: msg.level === 'warning' || msg.level === 'error' ? msg.level : 'info', text: msg.content, at });
    }
  };

  return {
    state,
    /* Sets the id of a turn the conversation began with a message, or '' when none runs. */
    startTurn(turnId) { turn = { id: turnId, interrupted: false }; lastText.clear(); },
    /* Marks the turn as stopped from here, so that its end is reported as aborted whatever the program says. */
    interrupted() { if (turn) turn.interrupted = true; },
    get turnId() { return turn ? turn.id : ''; },
    feed(msg) {
      const out = [];
      if (!msg || typeof msg !== 'object') return out;
      const at = timeOf(msg, now);
      if (msg.type === 'stream_event') {
        onStream(msg, out, at);
        const u = msg.event && msg.event.type === 'message_delta' && !msg.parent_tool_use_id && msg.event.usage;
        if (u) lastContext = usageOf(mergedUsage(`${msg.parent_tool_use_id || ''}:${msg.api_message_id || ''}`, u)).contextUsed;
        return out;
      }
      if (msg.type === 'assistant') onAssistant(msg, out, at);
      else if (msg.type === 'user') onUser(msg, out, at);
      else if (msg.type === 'result') onResult(msg, out, at);
      else if (msg.type === 'system') onSystem(msg, out, at);
      else if (msg.type === 'command_lifecycle' && msg.state === 'started' && typeof msg.wakeup_source === 'string') work.fired(msg.wakeup_source);
      notePending(out);
      return out;
    },
    /* Reads the records of the `claude --bg` sessions again and works out when scheduled prompts are due; the events of
       what changed. */
    check() {
      const out = [];
      take(work.check(), out);
      notePending(out);
      return out;
    },
    /* Whether check() can still learn something from the records of `claude --bg` sessions. */
    watching: () => work.watching(),
    /* What stopping item `id` stops: background.js stoppable(), for stop.js. */
    stoppable: (id) => work.stoppable(id),
    /* The program has exited: what ran in its process ended with it, and its prompts other than durable ones. */
    processEnded() {
      const out = [];
      take(work.ended(), out);
      for (const [id, sub] of [...subagents]) if (sub.background) { out.push({ type: 'subagent', childId: id, title: sub.title, status: 'stopped', toolId: id }); subagents.delete(id); }
      notePending(out);
      return out;
    },
    /* What the conversation waits for now, as a `pending` event, taken as sent. */
    pendingNow() {
      const items = work.pending();
      pendingKey = JSON.stringify(items);
      return { type: 'pending', items };
    },
  };
}

function commandsOf(list) {
  return (Array.isArray(list) ? list : []).filter((c) => c && typeof c.name === 'string' && c.name)
    .map((c) => ({ name: c.name, description: String(c.description || '') }));
}

module.exports = { PROVIDER, createMapper, permissionOf, grantOf, allowSessionOf, errorOf, commandsOf, resultText, userText, usageOf };
