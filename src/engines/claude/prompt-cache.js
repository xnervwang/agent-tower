// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * How long a Claude Code conversation's prompt cache stays warm, as Claude Code's own panel works it out for its idle
 * note ("Prompt cache warm, about N min left", "This session has been idle for 9m. Your next message can be slower and
 * cost more (about 22k tokens).").
 *
 * Each model call of the conversation itself (not a subagent's, nor a reply the program made up) is a frame: its
 * message id, its usage and when it came. A call that read or wrote the cache sets the cache's lifetime: one hour when
 * it wrote to the one-hour cache (usage.cache_creation.ephemeral_1h_input_tokens), five minutes when it wrote to the
 * five-minute one, else the lifetime the call before it set; a call that did neither leaves it unknown. The cache was
 * last refreshed when the request of the call was made: the program's `requesting` status, or the message that the
 * request carried (a typed message, a tool's result), when that is before the call's answer came, else when the
 * answer came; the frames of one call keep the time of its first. What a message sent once the cache expired writes
 * again is the call's input, cache read and cache write tokens. A compaction leaves the cache cold until the next
 * call.
 *
 *   record()       { messageId, anchorAt, ttl, ttlMs, expiresAt, recacheTokens, compactedAt }, the fields unknown
 *                  left out; null before the first call
 *   stateAt(now)   { state: 'warm', ttl, msLeft, minutesLeft, expiresAt } | { state: 'cold', reason: 'expired',
 *                  idleMs, recacheTokens } | { state: 'cold', reason: 'compacted', idleMs } | { state: 'unknown' }
 */
const fs = require('fs');

const TTL_MS = Object.freeze({ '5m': 300000, '1h': 3600000 });
/* The model name of a reply the program made up itself, which no model call stands behind. */
const SYNTHETIC = '<synthetic>';
/* How much of a transcript's end is read for the last call when a conversation is opened again. */
const TAIL_BYTES = 4 * 1024 * 1024;

const num = (v) => (typeof v === 'number' && Number.isFinite(v) ? v : 0);
const timeOf = (s) => { const t = Date.parse(String(s || '')); return Number.isNaN(t) ? undefined : t; };

/* The lifetime a call's usage sets, or undefined when it wrote to neither cache. */
function ttlOf(usage) {
  const c = usage && usage.cache_creation;
  if (!c || typeof c !== 'object') return undefined;
  if (num(c.ephemeral_1h_input_tokens) > 0) return '1h';
  if (num(c.ephemeral_5m_input_tokens) > 0) return '5m';
  return undefined;
}
/* What the call sent: its input, cache read and cache write tokens; undefined for none. */
function sentOf(usage) {
  if (!usage) return undefined;
  const n = num(usage.input_tokens) + num(usage.cache_read_input_tokens) + num(usage.cache_creation_input_tokens);
  return n > 0 ? n : undefined;
}

/* The record after frame `f` ({ messageId, usage, receivedAt, timestamp, requestAt }) of record `r`. */
function nextRecord(r, f) {
  const same = !!r && f.messageId !== undefined && r.messageId === f.messageId;
  const came = f.receivedAt !== undefined ? f.receivedAt : timeOf(f.timestamp);
  const fresh = f.requestAt !== undefined && (came === undefined || f.requestAt <= came) ? f.requestAt : came;
  const anchorAt = same && r.anchorAt !== undefined ? r.anchorAt : fresh;
  const touched = num(f.usage && f.usage.cache_read_input_tokens) + num(f.usage && f.usage.cache_creation_input_tokens) > 0;
  const compactedAt = r && r.compactedAt;
  const afterCompaction = compactedAt !== undefined && !same && (f.receivedAt !== undefined || (timeOf(f.timestamp) || 0) > compactedAt);
  const out = { messageId: f.messageId, anchorAt, ttl: touched ? ttlOf(f.usage) || (r && r.ttl) : undefined, recacheTokens: sentOf(f.usage) };
  if (compactedAt !== undefined && !afterCompaction) out.compactedAt = compactedAt;
  return out;
}

function stateOf(r, now) {
  if (r && r.compactedAt !== undefined) return { state: 'cold', reason: 'compacted', idleMs: Math.max(0, now - r.compactedAt) };
  if (!r || r.anchorAt === undefined || !r.ttl) return { state: 'unknown' };
  const ttlMs = TTL_MS[r.ttl];
  const msLeft = Math.min(ttlMs, r.anchorAt + ttlMs - now);
  if (msLeft > 0) return { state: 'warm', ttl: r.ttl, msLeft, minutesLeft: Math.ceil(msLeft / 60000), expiresAt: r.anchorAt + ttlMs };
  const out = { state: 'cold', reason: 'expired', idleMs: now - r.anchorAt };
  if (r.recacheTokens !== undefined) out.recacheTokens = r.recacheTokens;
  return out;
}

/* opts: onChange(record) hears each change of the record; now() for checks. */
function createPromptCache({ onChange = () => {}, now = Date.now } = {}) {
  let rec = null;
  let requestAt;
  let key = '';
  const changed = () => {
    const k = JSON.stringify(rec);
    if (k === key) return;
    key = k;
    try { onChange(api.record()); } catch (_) { /* the listener's own */ }
  };
  const noteRequest = (t) => { if (t !== undefined) requestAt = requestAt === undefined ? t : Math.max(requestAt, t); };
  const frame = (f) => {
    const n = nextRecord(rec, { ...f, requestAt });
    if (n.recacheTokens === undefined) return;
    if (!rec || n.messageId !== rec.messageId) requestAt = undefined;
    rec = n;
    changed();
  };
  const compacted = (t) => { rec = { messageId: undefined, anchorAt: undefined, ttl: undefined, recacheTokens: undefined, ...(rec || {}), compactedAt: t }; changed(); };

  const api = {
    /* A message of the program's, live: `at` when it came. */
    note(msg, at = now()) {
      if (!msg || typeof msg !== 'object' || msg.parent_tool_use_id) return;
      if (msg.type === 'system' && msg.subtype === 'status' && msg.status === 'requesting') noteRequest(timeOf(msg.written_at) || at);
      else if (msg.type === 'user' && !msg.isReplay) noteRequest(timeOf(msg.timestamp) || at);
      else if (msg.type === 'user' && msg.isCompactSummary === true) compacted(timeOf(msg.timestamp) || at);
      else if (msg.type === 'system' && msg.subtype === 'compact_boundary') compacted(at);
      else if (msg.type === 'stream_event' && msg.event && msg.event.type === 'message_start' && msg.event.message && msg.event.message.usage) {
        frame({ messageId: msg.event.message.id || msg.api_message_id, usage: msg.event.message.usage, receivedAt: at });
      } else if (msg.type === 'assistant' && msg.message && msg.message.usage && msg.message.model !== SYNTHETIC) {
        frame({ messageId: msg.message.id, usage: msg.message.usage, receivedAt: at });
      }
    },
    /* The record as the end of transcript `file` leaves it, for a conversation opened again before a call of its own;
       nothing changes once a call has been seen. */
    fromTranscript(file) {
      if (rec || !file) return;
      let text = '';
      let fd;
      try {
        fd = fs.openSync(file, 'r');
        const size = fs.fstatSync(fd).size;
        const from = Math.max(0, size - TAIL_BYTES);
        const buf = Buffer.alloc(size - from);
        fs.readSync(fd, buf, 0, buf.length, from);
        text = buf.toString('utf8');
      } catch (_) { return; } finally { if (fd !== undefined) try { fs.closeSync(fd); } catch (_) { /* closed */ } }
      for (const line of text.split('\n')) {
        if (!line || line[0] !== '{') continue;
        let r;
        try { r = JSON.parse(line); } catch (_) { continue; }
        if (!r || r.isSidechain === true) continue;
        const t = timeOf(r.timestamp);
        if (r.type === 'user' && r.isCompactSummary === true) compacted(t);
        else if (r.type === 'system' && r.subtype === 'compact_boundary') compacted(t);
        else if (r.type === 'user') noteRequest(t);
        else if (r.type === 'assistant' && r.message && r.message.usage && r.message.model !== SYNTHETIC) frame({ messageId: r.message.id, usage: r.message.usage, timestamp: r.timestamp });
      }
    },
    record() {
      if (!rec) return null;
      const out = { messageId: rec.messageId };
      if (rec.anchorAt !== undefined) out.anchorAt = rec.anchorAt;
      if (rec.ttl) { out.ttl = rec.ttl; out.ttlMs = TTL_MS[rec.ttl]; }
      if (rec.anchorAt !== undefined && rec.ttl) out.expiresAt = rec.anchorAt + TTL_MS[rec.ttl];
      if (rec.recacheTokens !== undefined) out.recacheTokens = rec.recacheTokens;
      if (rec.compactedAt !== undefined) out.compactedAt = rec.compactedAt;
      return out;
    },
    stateAt: (t = now()) => stateOf(rec, t),
  };
  return api;
}

module.exports = { createPromptCache, ttlOf, sentOf, nextRecord, stateOf, TTL_MS };
