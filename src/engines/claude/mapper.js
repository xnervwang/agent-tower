// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * Claude Code's stream-json messages as agent events: the events a chat page draws a conversation from, as OpenCode
 * Agent Plus's chat page defines them (turnStart, userMessage, text, reasoning, toolCall, toolResult, permission,
 * question, usage, turnEnd and the rest).
 *
 * With --include-partial-messages the program sends each model call twice over: as stream_event deltas while it
 * streams, and as one assistant message per content block once the block is complete. Text and reasoning are taken
 * from the deltas, so they show as they arrive; a block whose message streamed no deltas (a program run without that
 * option, a reply the program made up itself) is taken from the assistant message instead. Tool calls are taken from
 * the assistant message, which has the whole input.
 *
 * A subagent's messages carry the id of the tool call that started it in parent_tool_use_id; they become `subagent`
 * events of that call, titled by the call's description.
 *
 * Every turn ends with a result message, which carries the stop reason, the whole session's cost so far and the
 * figures of each model. A turn the program begins on its own (a background task it waited for finished) starts with
 * content and no message from here, and is reported as a turnStart with `unsolicited: true`.
 *
 * Beyond those events, `notice` carries a warning the program showed the user (a model the organisation does not
 * allow, and the model it used instead); the conversation logs it rather than passing it to the chat page.
 */
const PROVIDER = 'claude';
const AGENT_TOOLS = new Set(['Task', 'Agent']);
const INTERRUPTED = '[Request interrupted by user';
const STOP = Object.freeze({ end_turn: 'endTurn', stop_sequence: 'endTurn', tool_use: 'endTurn', pause_turn: 'endTurn', max_tokens: 'maxTokens', refusal: 'refused' });

const num = (v) => (typeof v === 'number' && Number.isFinite(v) ? v : 0);
const timeOf = (msg, now) => { const t = msg && Date.parse(msg.timestamp || msg.written_at || ''); return t > 0 ? t : now(); };

/* The text of a tool result's content, which is a string or an array of text and image parts. */
function resultText(content) {
  if (typeof content === 'string') return content;
  if (!Array.isArray(content)) return '';
  return content.map((p) => (p && p.type === 'text' ? String(p.text || '') : p && p.type === 'image' ? '[image]' : '')).filter(Boolean).join('\n');
}

/* The text of a user message, which is a string or an array of parts. */
function userText(content) {
  if (typeof content === 'string') return content;
  if (!Array.isArray(content)) return '';
  return content.filter((p) => p && p.type === 'text').map((p) => String(p.text || '')).join('\n');
}

/* A ProviderError for a failed turn, from the HTTP status of the model call and the program's own words. */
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

/* The usage figures of one model call, with the share of the context window it took. */
function usageOf(u) {
  const input = num(u.input_tokens), output = num(u.output_tokens);
  const cacheRead = num(u.cache_read_input_tokens), cacheWrite = num(u.cache_creation_input_tokens);
  return { input, output, cacheRead, cacheWrite, contextUsed: input + cacheRead + cacheWrite + output };
}

/*
 * The permission request of a can_use_tool request: { kind, tool, summary, detail?, path?, command?, diff? }, kind
 * being edit, write, command, read-outside or other.
 */
function permissionOf(req) {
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
 * One mapper per conversation. `now` gives the time of events that carry none. `id()` names a turn the program began.
 */
function createMapper({ now = Date.now, newTurnId = () => `turn_${Date.now().toString(36)}` } = {}) {
  const state = { sessionId: '', model: '', permissionMode: '', tools: [], contextWindow: 0, costSoFar: null };
  let turn = null;
  const streamed = new Set();
  const subagents = new Map();
  /* The context the last model call of the conversation took, which the turn's own usage does not say. */
  let lastContext = 0;

  const begin = (out, at, unsolicited) => {
    if (turn) return;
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
    if (ev.type === 'content_block_delta' && ev.delta) {
      const d = ev.delta;
      if (d.type === 'text_delta' && d.text) { begin(out, at, true); streamed.add(key); out.push(wrap(msg, { type: 'text', delta: String(d.text) })); }
      else if (d.type === 'thinking_delta' && d.thinking) { begin(out, at, true); streamed.add(key); out.push(wrap(msg, { type: 'reasoning', delta: String(d.thinking) })); }
    }
    if (ev.type === 'message_delta' && ev.usage && !msg.parent_tool_use_id) {
      const u = usageOf(ev.usage);
      out.push({ type: 'usage', ...u, ...(state.contextWindow ? { contextWindow: state.contextWindow } : {}) });
    }
  };

  const onAssistant = (msg, out, at) => {
    const m = msg.message || {};
    const key = `${msg.parent_tool_use_id || ''}:${m.id || ''}`;
    for (const b of Array.isArray(m.content) ? m.content : []) {
      if (!b) continue;
      if (b.type === 'text' && b.text && !streamed.has(key)) { begin(out, at, true); out.push(wrap(msg, { type: 'text', delta: String(b.text), at })); }
      else if (b.type === 'thinking' && b.thinking && !streamed.has(key)) { begin(out, at, true); out.push(wrap(msg, { type: 'reasoning', delta: String(b.thinking), at })); }
      else if (b.type === 'tool_use') {
        begin(out, at, true);
        const input = b.input && typeof b.input === 'object' ? b.input : {};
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
    for (const b of content) {
      if (!b || b.type !== 'tool_result') continue;
      const id = String(b.tool_use_id || '');
      const ev = { type: 'toolResult', id, content: resultText(b.content), isError: b.is_error === true, at };
      if (subagents.has(id) && !msg.parent_tool_use_id) {
        out.push(ev);
        out.push({ type: 'subagent', childId: id, title: subagents.get(id).title, status: b.is_error === true ? 'failed' : 'done', toolId: id });
        subagents.delete(id);
      } else out.push(wrap(msg, ev));
    }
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
    /* Marks the start of a turn begun here, for the turnStart sent with the message. */
    startTurn(turnId) { turn = { id: turnId, interrupted: false }; },
    /* Marks the turn as stopped from here, so that its end is reported as aborted whatever the program says. */
    interrupted() { if (turn) turn.interrupted = true; },
    get turnId() { return turn ? turn.id : ''; },
    /* The AgentEvents of one message from the program. */
    feed(msg) {
      const out = [];
      if (!msg || typeof msg !== 'object') return out;
      const at = timeOf(msg, now);
      if (msg.type === 'stream_event') {
        onStream(msg, out, at);
        const u = msg.event && msg.event.type === 'message_delta' && !msg.parent_tool_use_id && msg.event.usage;
        if (u) lastContext = usageOf(u).contextUsed;
      } else if (msg.type === 'assistant') onAssistant(msg, out, at);
      else if (msg.type === 'user') onUser(msg, out, at);
      else if (msg.type === 'result') onResult(msg, out, at);
      else if (msg.type === 'system') onSystem(msg, out, at);
      return out;
    },
  };
}

/* The slash commands of an initialize response or a commands_changed message. */
function commandsOf(list) {
  return (Array.isArray(list) ? list : []).filter((c) => c && typeof c.name === 'string' && c.name)
    .map((c) => ({ name: c.name, description: String(c.description || '') }));
}

module.exports = { PROVIDER, createMapper, permissionOf, errorOf, commandsOf, resultText, userText, usageOf };
