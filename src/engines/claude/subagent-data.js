// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * What a Claude Code subagent's `subagent` events carry besides its steps (src/engines/contract.js): `tokens`, what it
 * has used so far; `transcript`, the absolute path of its own transcript; `model`, the model it runs on; and
 * `backgrounded`, true when its task runs in the background and false in the foreground, once the program says which,
 * as Claude Code's panel writes "background" or "foreground" in its details. mapper.js learns them from the program's
 * messages (createSubagentData()), history.js from the transcripts (tokensOf(), modelOf()), and both put them on the
 * events with decorate().
 *
 * The program's messages (2.1.346):
 *   task_started       { task_id, tool_use_id, task_type: 'local_agent', is_backgrounded, … }: the task id is the
 *                      subagent's agent id, and its transcript is <session>/subagents/agent-<agent id>.jsonl beside
 *                      the conversation's own <session>.jsonl (subagentFile()), written from the moment it starts.
 *   task_updated       { task_id, patch: { is_backgrounded: true } } once the program moves it to the background.
 *   task_progress      { task_id, tool_use_id, description, usage: { total_tokens, tool_uses, duration_ms }, last_tool_name },
 *                      as each of its tool calls begins, before the call's own message: `description` is the program's
 *                      words for the call ("Reading src/a.js", "Running <the command's description, else the command>",
 *                      "Searching for TODO"), `last_tool_name` its tool, `tool_uses` the calls so far. With progress
 *                      summaries on (CLAUDE_CODE_AGENT_PROGRESS_SUMMARIES, which neither Claude Code's panel nor this
 *                      engine turns on) one comes now and then with `summary` and no `last_tool_name` instead. The
 *                      task_notification of its end has the same usage.
 *   tool_use_result    of its Agent call: { agentId, resolvedModel }, and totalTokens once one in the foreground ended;
 *                      { status: 'async_launched' } for one started in the background.
 *   assistant messages of its own (parent_tool_use_id its call) name the model that answered in message.model.
 * Its call's input may name a model too, the alias it asked for ("haiku").
 *
 * total_tokens is what the subagent's last model call took in and gave out: that call's input_tokens,
 * cache_creation_input_tokens, cache_read_input_tokens and output_tokens added up (tokensOf()), which is how a replay
 * works it out from the subagent's transcript. A subagent that ended has the count its end gave: its call's
 * totalTokens, or the <subagent_tokens> of its task's notice.
 *
 * The model named is the one its latest model call answered from, else the one its call resolved to, else the alias
 * its call asked for: the order in which Claude Code's panel takes them for the subagent's details.
 *
 * Each event also has `startedAt`, when its call was made, and `at`, when the message it comes from was sent: a window
 * that attaches to a conversation again gets only each subagent's latest event (src/agent-host/host.js track()), from
 * which the agent map has to tell how long it ran.
 *
 * And `progress`, what its task_progress messages said, as Claude Code's panel keeps it for the subagent
 * (handleTaskProgress): { step, tool, summary, toolUses }, each only once known. `step` is the latest message's
 * description where it differs from the task's own, else its last_tool_name, from the latest message that had one and
 * no summary; `tool` that message's last_tool_name; `summary` the latest summary, kept once one came; `toolUses` the
 * latest count. Bidirectional control characters in them are written as \uXXXX, as the panel writes them. A page words
 * them (chat/media/claude-subagent-progress.js).
 */
const path = require('path');

const AGENT_TOOLS = new Set(['Task', 'Agent']);
const AGENT_ID = /^[A-Za-z0-9_-]{1,128}$/;
const MAX_KEPT = 500;

const count = (v) => (typeof v === 'number' && Number.isFinite(v) && v > 0 ? v : 0);
const str = (v) => (typeof v === 'string' ? v.trim() : '');
/* The most of a progress message's words kept; a page shows the first line of them, cut far shorter. */
const MAX_WORDS = 2000;
/* Bidirectional control characters, which Claude Code's panel writes as \uXXXX in a subagent's words (its We()). */
const BIDI = /[\u061C\u200E\u200F\u202A-\u202E\u2066-\u2069]/g;
/* Words of a progress message as the panel keeps them: the string as it came, its bidirectional controls written out,
   cut to MAX_WORDS; '' for anything else. */
const said = (v) => (typeof v === 'string' ? v.replace(BIDI, (c) => `\\u${c.charCodeAt(0).toString(16).toUpperCase().padStart(4, '0')}`).slice(0, MAX_WORDS) : '');

/* What a model call took in and gave out, from its usage; 0 without one. */
function tokensOf(usage) {
  if (!usage || typeof usage !== 'object') return 0;
  return count(usage.input_tokens) + count(usage.cache_creation_input_tokens) + count(usage.cache_read_input_tokens) + count(usage.output_tokens);
}

/* The model an assistant message names; '' for a reply the program made up itself (<synthetic>). */
function modelOf(message) {
  const m = str(message && message.model);
  return m === '<synthetic>' ? '' : m;
}

/* The file of the transcript of subagent `agentId` of the conversation whose transcript is `file`; '' when either is
   not one. */
function subagentFile(file, agentId) {
  const f = String(file || '');
  if (!f.endsWith('.jsonl') || !AGENT_ID.test(String(agentId || ''))) return '';
  return path.join(f.slice(0, -'.jsonl'.length), 'subagents', `agent-${agentId}.jsonl`);
}

/* What its progress messages said of one subagent, as its events' `progress`: { step, tool, summary, toolUses }, each
   only once known; null before any. */
function progressOf(p) {
  if (!p) return null;
  const out = {};
  if (p.step) { out.step = p.step; if (p.tool) out.tool = p.tool; }
  if (p.summary) out.summary = p.summary;
  if (count(p.toolUses)) out.toolUses = p.toolUses;
  if (count(p.durationMs)) out.durationMs = p.durationMs;
  return Object.keys(out).length ? out : null;
}

/* Takes in the duration_ms of usage `u` of one of the program's messages for subagent `s` (a task_progress, or the
   task_notification of its end) as its progress's `durationMs`, besides the fields the head of this file names: how
   long the program says the subagent has run, which Claude Code's panel writes as the time a subagent took. The panel
   keeps the latest usage given, so a message without one leaves it as it was, and progressOf() gives none while the
   latest says 0. */
function timed(s, u) {
  if (!u || typeof u !== 'object' || typeof u.duration_ms !== 'number' || !Number.isFinite(u.duration_ms)) return;
  const p = s.progress || (s.progress = { step: '', tool: '', summary: '', toolUses: 0, durationMs: 0 });
  p.durationMs = Math.max(0, Math.round(u.duration_ms));
}

/* What is known of one subagent, { tokens, transcript, model, resolved, asked, startedAt, backgrounded, progress }, as
   the fields its events carry. */
function fieldsOf(s) {
  const out = {};
  if (!s) return out;
  if (count(s.startedAt)) out.startedAt = s.startedAt;
  if (count(s.tokens)) out.tokens = s.tokens;
  if (s.transcript) out.transcript = s.transcript;
  const model = s.model || s.resolved || s.asked;
  if (model) out.model = model;
  if (typeof s.backgrounded === 'boolean') out.backgrounded = s.backgrounded;
  const progress = progressOf(s.progress);
  if (progress) out.progress = progress;
  return out;
}

/* Takes in task_progress message `msg` for subagent `s` (whose task's own description is `s.described`: its
   task_started's, which the program sends before any progress, else its Agent call's), as Claude Code's panel does
   (handleTaskProgress): the step only from a message with no summary, the summary kept once one came, the count of
   calls from each. */
function progressed(s, msg) {
  const p = s.progress || (s.progress = { step: '', tool: '', summary: '', toolUses: 0, durationMs: 0 });
  const description = said(msg.description);
  const summary = said(msg.summary);
  const tool = said(msg.last_tool_name);
  const step = description && description !== s.described ? description : tool;
  if (summary) p.summary = summary;
  else if (step) { p.step = step; p.tool = tool; }
  const uses = count(msg.usage && msg.usage.tool_uses);
  if (uses) p.toolUses = uses;
  timed(s, msg.usage);
}

/* Puts on each `subagent` event of `events` that carries no step of its own the fields `of(id)` gives for the call
   that started it, and `at` where it has none and `at` is given; a field the event has already is kept. */
function decorate(events, of, at = 0) {
  for (const ev of events) {
    if (!ev || ev.type !== 'subagent' || ev.event) continue;
    const f = of(String(ev.toolId || ev.childId || ''));
    for (const [k, v] of Object.entries(f || {})) if (ev[k] === undefined) ev[k] = v;
    if (ev.at === undefined && count(at)) ev.at = at;
  }
  return events;
}

/*
 * The subagents of a running conversation, by the id of the call that started each. see(msg, at) takes in one of the
 * program's messages, sent at `at`, and returns the ids of the calls whose subagent the message changed (its tokens or
 * transcript) or moved to the background; their events show these changes as they happen, while a subagent's model and
 * where its task started go with its next event. `transcript()` gives the conversation's own transcript, '' while it is
 * not known; the subagent's is looked for again at its next message until it is.
 */
function createSubagentData({ transcript = () => '' } = {}) {
  const subs = new Map();
  const fileOf = (agentId) => {
    let main = '';
    try { main = String(transcript() || ''); } catch (_) { main = ''; }
    return subagentFile(main, agentId);
  };
  const add = (id, asked, at, described = '') => {
    if (subs.has(id)) return;
    subs.set(id, { agentId: '', transcript: '', tokens: 0, model: '', resolved: '', asked, startedAt: count(at), backgrounded: undefined, described, progress: null });
    if (subs.size > MAX_KEPT) subs.delete(subs.keys().next().value);
  };
  const shown = (s) => `${s.tokens}\n${s.transcript}\n${JSON.stringify(progressOf(s.progress))}`;
  /* Runs `fn` on the subagent of call `id` and gives [id] when what its events show changed. */
  const change = (id, fn) => {
    const s = subs.get(id);
    if (!s) return [];
    const before = shown(s);
    fn(s);
    if (s.agentId && !s.transcript) s.transcript = fileOf(s.agentId);
    return shown(s) === before ? [] : [id];
  };
  const named = (s, agentId) => { if (!s.agentId && AGENT_ID.test(agentId)) s.agentId = agentId; };
  const counted = (s, n) => { if (count(n)) s.tokens = n; };

  return {
    see(msg, at = 0) {
      if (!msg || typeof msg !== 'object') return [];
      if (msg.type === 'assistant') {
        const m = msg.message || {};
        for (const b of Array.isArray(m.content) ? m.content : []) {
          if (b && b.type === 'tool_use' && AGENT_TOOLS.has(b.name) && b.id) add(String(b.id), str(b.input && b.input.model), at, said(b.input && b.input.description));
        }
        const parent = str(msg.parent_tool_use_id);
        const model = modelOf(m);
        if (parent && model && subs.has(parent)) subs.get(parent).model = model;
        return [];
      }
      if (msg.type === 'system') {
        const id = str(msg.tool_use_id);
        const s = msg.subtype;
        if (s === 'task_started' && msg.task_type === 'local_agent') {
          return change(id, (x) => {
            named(x, str(msg.task_id));
            if (typeof msg.is_backgrounded === 'boolean') x.backgrounded = msg.is_backgrounded || x.backgrounded === true;
            if (said(msg.description)) x.described = said(msg.description);
          });
        }
        if (s === 'task_updated' && msg.patch && typeof msg.patch === 'object' && msg.patch.is_backgrounded === true) {
          const found = [...subs].find(([, x]) => x.agentId && x.agentId === str(msg.task_id));
          if (!found || found[1].backgrounded === true) return [];
          found[1].backgrounded = true;
          return [found[0]];
        }
        if (s === 'task_progress') return change(id, (x) => { counted(x, msg.usage && msg.usage.total_tokens); progressed(x, msg); });
        if (s === 'task_notification') {
          return change(id, (x) => {
            counted(x, msg.usage && msg.usage.total_tokens);
            const uses = count(msg.usage && msg.usage.tool_uses);
            if (uses && x.progress) x.progress.toolUses = uses;
            timed(x, msg.usage);
          });
        }
        return [];
      }
      if (msg.type === 'user') {
        const r = msg.tool_use_result;
        const results = msg.message && Array.isArray(msg.message.content) ? msg.message.content.filter((b) => b && b.type === 'tool_result') : [];
        if (!r || typeof r !== 'object' || results.length !== 1) return [];
        return change(str(results[0].tool_use_id), (x) => {
          named(x, str(r.agentId));
          counted(x, r.totalTokens);
          if (str(r.resolvedModel)) x.resolved = str(r.resolvedModel);
          if (r.status === 'async_launched' || r.isAsync === true) x.backgrounded = true;
        });
      }
      return [];
    },
    fields: (id) => fieldsOf(subs.get(String(id || ''))),
  };
}

module.exports = { createSubagentData, decorate, fieldsOf, tokensOf, modelOf, subagentFile };
