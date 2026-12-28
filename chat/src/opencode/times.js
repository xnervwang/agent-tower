// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * Adds times and each reply's usage to a replayed conversation. ACP's session/load carries neither, so a page drawn from
 * it would date every message at the moment it was opened and leave the context and cost out of every turn's figures;
 * OpenCode's export (`opencode session export <id>` on 2.x, `opencode export <id>` on 1.x) has both. It does no I/O:
 * the caller passes the export in as parsed JSON.
 *
 * 2.x exports { info, messages: [{ id, type, time: { created, completed? }, content: [{ type: 'tool', id, time }] }] };
 * 1.x exports { info, messages: [{ info: { id, role, time }, parts: [{ id, type, callID?, time?, state: { time } }] }] }.
 * An assistant message carries `cost` (USD) and `tokens` { input, output, reasoning, cache: { read, write } } in both.
 * Replayed chunks name the message they belong to (2.x `msg_X`, `msg_X:reasoning:0`; 1.x a message or a part id) and
 * tool calls their call id, which is what the lookup is keyed by. A reasoning part has its own `time` { created,
 * completed } (start and end on 1.x); 2.x numbers a message's reasoning parts among themselves, from 0, in the
 * `:reasoning:<n>` of their chunks.
 *
 * The model an assistant message came from is 2.x's `model` { id, providerID, variant } and 1.x's `providerID`,
 * `modelID` and `variant`, the variant being the effort chosen ('default' for none). How a turn ended is 2.x's `idle`
 * message after it, whose `outcome` is succeeded, failed (with its `error` { type, message, status }) or interrupted;
 * 1.x has no such message, and its assistant message's `error` { name, data: { message, statusCode } } says it.
 */
const { toProviderError } = require('./mapper');

const num = (v) => (typeof v === 'number' && Number.isFinite(v) && v > 0 ? v : 0);

/* What an error the export records means for the turn: { aborted: true } for a stop, else a ProviderError, or null. Its
   type (2.x) or name (1.x) and its status tell its kind as a live turn's do (mapper.js toProviderError): a limit of the
   account's, a rate limit, a refused sign-in. */
function errorOf(e) {
  if (!e || typeof e !== 'object') return null;
  const data = e.data && typeof e.data === 'object' ? e.data : {};
  const name = String(e.type || e.name || '');
  if (name === 'aborted' || name === 'MessageAbortedError') return { aborted: true };
  const message = String((typeof e.message === 'string' && e.message) || (typeof data.message === 'string' && data.message) || name || 'OpenCode reported an error');
  const status = Number(e.status || data.statusCode) || 0;
  return toProviderError(message, undefined, '', { errorName: /rate.?limit/i.test(name) && !/^provider\./.test(name) ? 'provider.rate-limit' : name, status });
}

/* The error the last failed turn of an export records, as the export gives it ({ type, message, status } on 2.x, an
   assistant message's { name, data } on 1.x), or null: the words a provider gave that OpenCode's ACP leaves out of a
   failed prompt's error. */
function lastFailureOf(exported) {
  const list = exported && Array.isArray(exported.messages) ? exported.messages : [];
  for (let i = list.length - 1; i >= 0; i--) {
    const m = list[i];
    if (!m || typeof m !== 'object') continue;
    if (m.type === 'idle') return m.outcome === 'failed' && m.error && typeof m.error === 'object' ? m.error : null;
    if (m.type === 'user' || (m.info && m.info.role === 'user')) return null;
    const e = m.info && typeof m.info === 'object' ? m.info.error : m.error;
    if (e && typeof e === 'object') return e;
  }
  return null;
}

/* The `<provider>/<model>` of an assistant message, and the effort its variant names; '' for either it does not give. */
function modelOf(info) {
  const m = info.model && typeof info.model === 'object' ? info.model : null;
  const provider = String((m && m.providerID) || info.providerID || '');
  const id = String((m && m.id) || info.modelID || '');
  const variant = String((m && m.variant) || info.variant || '');
  return { model: provider && id ? `${provider}/${id}` : '', effort: variant && variant !== 'default' ? variant : '' };
}

/* The mode an assistant message ran in: OpenCode's agent (build, plan), `mode` before 1.x named it so; '' when it names none. */
const modeOf = (info) => String((typeof info.agent === 'string' && info.agent) || (typeof info.mode === 'string' && info.mode) || '').slice(0, 64);

/* A replayed chunk's messageId without the `:<kind>:<n>` that 2.x appends to the message's own id. */
const baseId = (mid) => (typeof mid === 'string' ? mid.split(':')[0] : '');

/* The tokens a message used, counted as OpenCode reports them live (the sum it sends as usage_update's `used`). */
function usedOf(tokens) {
  if (!tokens || typeof tokens !== 'object') return 0;
  const cache = tokens.cache && typeof tokens.cache === 'object' ? tokens.cache : {};
  return num(tokens.input) + num(tokens.output) + num(tokens.reasoning) + num(cache.read) + num(cache.write);
}

/*
 * { messages: Map<id, { created, done }>, calls: Map<call id, { created, done }>, users: [{ id, text, at }],
 *   assistants: Map<id, { id, order, cost, tokens, model, effort, error }>, owners: Map<part id, message id>,
 *   thoughts: Map<chunk id, { created, done }>, after: Map<user id, [assistant id]>, ends: Map<user id,
 *   { outcome, error }> } from an export, or null when it is not one. `thoughts`
 * holds the reasoning parts that say when they started and ended, under the id their chunks name (2.x
 * `<message>:reasoning:<n>`, or the part's own id). `after` lists the assistant messages between a user message and
 * the next, and `ends` the last idle message between them (2.x).
 */
function lookupOf(exported) {
  const list = exported && Array.isArray(exported.messages) ? exported.messages : null;
  if (!list) return null;
  const messages = new Map();
  const calls = new Map();
  const users = [];
  const assistants = new Map();
  const owners = new Map();
  const thoughts = new Map();
  const after = new Map();
  const ends = new Map();
  let lastUser = '';
  let order = 0;
  const span = (t) => ({ created: num(t && (t.created || t.start)), done: num(t && (t.completed || t.end)) });
  for (const m of list) {
    if (!m || typeof m !== 'object') continue;
    const info = m.info && typeof m.info === 'object' ? m.info : m;
    const id = typeof info.id === 'string' ? info.id : '';
    const role = info.role || info.type;
    const own = span(info.time);
    if (id) messages.set(id, own);
    const parts = Array.isArray(m.parts) ? m.parts : Array.isArray(m.content) ? m.content : [];
    let reasoning = 0;
    for (const p of parts) {
      if (!p || typeof p !== 'object') continue;
      const t = span(p.time || (p.state && p.state.time));
      if (p.type === 'reasoning') {
        const n = reasoning++;
        if (t.created && t.done >= t.created) {
          if (id) thoughts.set(`${id}:reasoning:${n}`, t);
          if (typeof p.id === 'string' && p.id) thoughts.set(p.id, t);
        }
      }
      const at = { created: t.created || own.created, done: t.done || own.done };
      if (typeof p.id === 'string' && p.id && p.type !== 'tool') messages.set(p.id, at);
      if (typeof p.id === 'string' && p.id && id) owners.set(p.id, id);
      if (p.type === 'tool') {
        const call = typeof p.callID === 'string' ? p.callID : typeof p.id === 'string' ? p.id : '';
        if (call) calls.set(call, at);
      }
    }
    if (role === 'assistant' && id) {
      const cost = typeof info.cost === 'number' && Number.isFinite(info.cost) && info.cost >= 0 ? info.cost : null;
      const tokens = info.tokens && typeof info.tokens === 'object' ? info.tokens : null;
      assistants.set(id, { id, order: order++, cost, tokens, ...modelOf(info), mode: modeOf(info), error: errorOf(info.error) });
      if (lastUser) after.get(lastUser).push(id);
    }
    if (role === 'idle' && lastUser && typeof info.outcome === 'string') ends.set(lastUser, { outcome: info.outcome, error: errorOf(info.error) });
    if (role === 'user' && id) {
      lastUser = id;
      after.set(id, []);
      const text = typeof info.text === 'string' ? info.text
        : parts.filter((p) => p && p.type === 'text' && !p.synthetic).map((p) => p.text || '').join('');
      users.push({ id, text, at: own.created });
    }
  }
  return { messages, calls, users, assistants, owners, thoughts, after, ends };
}

/*
 * The turns of `events` (a replay, `metas` as for fillTimes) with each user message's turn: its user message and the
 * assistant messages of `lookup` it holds, those its text and reasoning chunks refer to and those after its user
 * message that no other turn refers to, oldest first. [{ start, end, user, replies: [assistant] }]; `end` is -1 for a
 * turn the replay leaves open.
 */
function turnsOf(events, metas, lookup) {
  const ms = Array.isArray(metas) ? metas : [];
  const ownerOf = (mid) => {
    if (typeof mid !== 'string' || !mid) return '';
    const id = lookup.owners.get(mid) || baseId(mid);
    return lookup.assistants.has(id) ? id : '';
  };
  const turns = [];
  let cur = null;
  for (let i = 0; i < events.length; i++) {
    const ev = events[i];
    if (!ev) continue;
    if (ev.type === 'turnStart') { cur = { start: i, end: -1, user: '', named: new Set() }; turns.push(cur); continue; }
    if (!cur) continue;
    if (ev.type === 'userMessage' && typeof ev.messageId === 'string' && !cur.user) cur.user = ev.messageId;
    else if (ev.type === 'text' || ev.type === 'reasoning') { const id = ownerOf((ms[i] || {}).mid); if (id) cur.named.add(id); }
    else if (ev.type === 'turnEnd') { cur.end = i; cur = null; }
  }
  const named = new Set(turns.flatMap((t) => [...t.named]));
  return turns.map((t) => {
    const ids = new Set(t.named);
    for (const id of (t.user && lookup.after.get(t.user)) || []) if (!named.has(id)) ids.add(id);
    const replies = [...ids].map((id) => lookup.assistants.get(id)).filter(Boolean).sort((a, b) => a.order - b.order);
    return { start: t.start, end: t.end, user: t.user, replies };
  });
}

/*
 * `events` (a replay, `metas` as for fillTimes) with what `lookup` says of each turn: its turnStart names the model,
 * effort and mode of its last assistant message that names them (as a live turnStart names those it runs with), and its
 * turnEnd says how it ended: reason 'error' with the error when its idle message says failed, 'aborted' when it says
 * interrupted; without an idle message (1.x), by the error of its last assistant message. A turn the lookup has
 * nothing of is left as it is. Returns a new array, of the same length and order.
 */
function fillTurns(events, metas, lookup) {
  const out = Array.isArray(events) ? events.map((e) => (e && typeof e === 'object' ? { ...e } : e)) : [];
  if (!lookup || !lookup.assistants) return out;
  for (const t of turnsOf(out, metas, lookup)) {
    const named = [...t.replies].reverse().find((a) => a.model);
    const start = out[t.start];
    if (named && !start.modelId) {
      start.modelId = named.model;
      if (named.effort && !start.effort) start.effort = named.effort;
    }
    /* The mode of its last assistant message that names one, as a live turnStart names the mode it runs in. */
    const moded = [...t.replies].reverse().find((a) => a.mode);
    if (moded && !start.mode) start.mode = moded.mode;
    const end = t.end >= 0 ? out[t.end] : null;
    if (!end || end.reason !== 'endTurn') continue;
    const idle = t.user && lookup.ends ? lookup.ends.get(t.user) : null;
    const last = t.replies[t.replies.length - 1];
    let error = null;
    if (idle && idle.outcome === 'interrupted') error = { aborted: true };
    else if (idle && idle.outcome === 'failed') error = idle.error || (last && last.error) || toProviderError('');
    else if (!idle && last && last.error) error = last.error;
    if (!error) continue;
    if (error.aborted) end.reason = 'aborted';
    else { end.reason = 'error'; end.error = { kind: error.kind, message: error.message }; }
  }
  return out;
}

/*
 * `events` (a replay's AgentEvents) with times from `lookup`; `metas[i]` says what update events[i] came from:
 * { mid, call }. A user message names its own id (messageId); a turn starts when its user message was written and ends
 * when the last reply it holds was completed; text and reasoning take their message's time, tool calls their own, and
 * no event is dated earlier than the one before it.
 * Events that cannot be placed keep the time of the one before (src/host/history.js). A reasoning event whose part says
 * when it started and ended gets `durationMs`, timed as a live thought is (mapper.js): from the start of the first
 * reasoning event of its thinking row (the reasoning events of the same reply right before it) to the end of its own,
 * so that the row says "Thought for Ns" as it did live. Returns a new array.
 */
function fillTimes(events, metas, lookup) {
  if (!lookup || !Array.isArray(events)) return Array.isArray(events) ? events.slice() : [];
  const out = events.map((e) => ({ ...e }));
  const msg = (mid) => lookup.messages.get(mid) || lookup.messages.get(baseId(mid)) || null;
  let start = -1;
  let lastDone = 0;
  /* The latest time placed so far. It is a floor as well: on 1.x a reply's chunks name their message, which was created
     before the reasoning parts that come ahead of them. */
  let cur = 0;
  const place = (ev, at) => {
    if (at) { ev.at = Math.max(at, cur); cur = ev.at; } else if (cur && 'at' in ev) ev.at = cur;
  };
  const thoughts = lookup.thoughts || new Map();
  /* The start time and reply of the thinking row the reasoning events so far belong to; null when there is none. */
  let row = null;
  for (let i = 0; i < out.length; i++) {
    const ev = out[i];
    const meta = (metas && metas[i]) || {};
    if (ev.type === 'reasoning' && ev.delta) {
      const reply = typeof ev.replyId === 'string' ? ev.replyId : '';
      const prev = out[i - 1];
      const same = !!row && !!prev && prev.type === 'reasoning' && (!reply || !row.reply || reply === row.reply);
      const part = typeof meta.mid === 'string' ? thoughts.get(meta.mid) : null;
      if (!same) row = part ? { from: part.created, reply } : null;
      if (row && part) ev.durationMs = Math.max(0, Math.round(part.done - row.from));
    } else row = null;
    if (ev.type === 'turnStart') { start = i; lastDone = 0; place(ev, 0); continue; }
    if (ev.type === 'userMessage') {
      const t = msg(ev.messageId);
      place(ev, t && t.created);
      if (t && t.created && start >= 0 && out[start].type === 'turnStart') out[start].at = t.created;
      continue;
    }
    if (ev.type === 'text' || ev.type === 'reasoning') {
      const t = msg(meta.mid);
      if (t && t.done > lastDone) lastDone = t.done;
      place(ev, t && t.created);
      continue;
    }
    if (ev.type === 'toolCall' || ev.type === 'toolResult') {
      const t = lookup.calls.get(ev.id) || lookup.calls.get(meta.call);
      if (t && t.done > lastDone) lastDone = t.done;
      place(ev, t && (ev.type === 'toolCall' ? t.created : (t.done || t.created)));
      continue;
    }
    if (ev.type === 'turnEnd') {
      place(ev, lastDone);
      start = -1;
      lastDone = 0;
      continue;
    }
    place(ev, 0);
  }
  return out;
}

/* A usage event of an assistant message's `tokens` and `cost`, or null when it has neither. */
function usageEvent(tokens, cost) {
  const used = usedOf(tokens);
  if (!used && cost === null) return null;
  const ev = { type: 'usage', input: 0, output: 0 };
  if (used) {
    const cache = tokens.cache && typeof tokens.cache === 'object' ? tokens.cache : {};
    Object.assign(ev, { input: num(tokens.input), output: num(tokens.output), cacheRead: num(cache.read), cacheWrite: num(cache.write), contextUsed: used });
  }
  if (cost !== null) ev.costUsd = cost;
  return ev;
}

/*
 * `events` and `metas` (as for fillTimes) with a usage event put before each turn's turnEnd, from the assistant
 * messages of that turn in `lookup`: those its text and reasoning chunks refer to, and those after its user message
 * that no other turn refers to. The turn's cost is the sum of their costs and its context use that of the last one, as
 * OpenCode reports a live turn.
 * Returns new { events, metas } arrays and leaves a turn with none of them unchanged.
 */
function fillUsage(events, metas, lookup) {
  const list = Array.isArray(events) ? events : [];
  const ms = Array.isArray(metas) ? metas : [];
  if (!lookup || !lookup.assistants || !lookup.assistants.size) return { events: list.slice(), metas: ms.slice() };
  const ownerOf = (mid) => {
    if (typeof mid !== 'string' || !mid) return '';
    const id = lookup.owners.get(mid) || baseId(mid);
    return lookup.assistants.has(id) ? id : '';
  };
  /* The turns, each with its user message and the assistant messages its own chunks name. */
  const turns = [];
  let cur = null;
  for (let i = 0; i < list.length; i++) {
    const ev = list[i];
    if (!ev) continue;
    if (ev.type === 'turnStart') { cur = { user: '', named: new Set(), end: -1 }; turns.push(cur); continue; }
    if (!cur) continue;
    if (ev.type === 'userMessage' && typeof ev.messageId === 'string' && !cur.user) cur.user = ev.messageId;
    else if (ev.type === 'text' || ev.type === 'reasoning') { const id = ownerOf((ms[i] || {}).mid); if (id) cur.named.add(id); }
    else if (ev.type === 'turnEnd') { cur.end = i; cur = null; }
  }
  const named = new Set(turns.flatMap((t) => [...t.named]));
  const usage = new Map();
  for (const t of turns) {
    if (t.end < 0) continue;
    const ids = new Set(t.named);
    for (const id of (t.user && lookup.after.get(t.user)) || []) if (!named.has(id)) ids.add(id);
    const found = [...ids].map((id) => lookup.assistants.get(id)).filter(Boolean).sort((a, b) => a.order - b.order);
    const priced = found.filter((a) => a.cost !== null);
    const last = [...found].reverse().find((a) => usedOf(a.tokens) > 0);
    if (!priced.length && !last) continue;
    const ev = { type: 'usage', input: 0, output: 0 };
    if (last) {
      const tk = last.tokens;
      const cache = tk.cache && typeof tk.cache === 'object' ? tk.cache : {};
      Object.assign(ev, { input: num(tk.input), output: num(tk.output), cacheRead: num(cache.read), cacheWrite: num(cache.write), contextUsed: usedOf(tk) });
    }
    if (priced.length) ev.costUsd = priced.reduce((n, a) => n + a.cost, 0);
    usage.set(t.end, ev);
  }
  const outEvents = [];
  const outMetas = [];
  for (let i = 0; i < list.length; i++) {
    const u = usage.get(i);
    if (u) { outEvents.push(typeof list[i].at === 'number' ? { ...u, at: list[i].at } : u); outMetas.push({}); }
    outEvents.push(list[i]);
    outMetas.push(ms[i] || {});
  }
  return { events: outEvents, metas: outMetas };
}

module.exports = { lookupOf, fillTimes, fillTurns, fillUsage, usedOf, baseId, errorOf, lastFailureOf };
