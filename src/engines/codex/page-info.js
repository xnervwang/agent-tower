// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * What a Codex conversation's chat page shows beyond its messages: compacting from the context meter, the rows of the
 * information box, the figures behind the meter, and the model, effort and context share beside each replayed reply.
 *
 * Conversation methods (features.js):
 *   compact()   Promise, resolved once Codex has been asked to compact the conversation now (thread/compact/start);
 *               the compaction itself comes as Codex's compaction turn, and a failure to ask as a `failed` compaction
 *               event. Rejects, asking nothing, while a turn runs or waits for an answer: Codex would end that turn as
 *               replaced and compact in its place.
 *   info()      Promise of [{ label, value }]: this window's app-server process, the rollout and its size, the model
 *               and effort, the context in use and where Codex compacts, the tokens the conversation has used, and the
 *               account when another part of the engine gives an accountInfo().
 *
 * Codex compacts before a model call whose context would pass 90% of the model's full window, or sooner at config.toml's
 * model_auto_compact_token_limit; the window it reports has 5% of the full one held back. So the compaction point is
 * 0.9 / 0.95 of the reported window, or the limit when that is lower and counts the whole context. The limit is read
 * with config/read for each conversation's folder (a project's .codex/config.toml can set its own), once for each
 * app-server and folder, and kept by thread id for the mapper's usage events. It is read when the conversation's first
 * turn starts, ahead of the first model call's count, or when the information box asks; a replay given before then
 * places the compaction point by the window alone.
 *
 * Codex's thread/read gives a turn's items but not the model, effort or token count it ran with; its rollout has them:
 * a turn_context row with the turn's id, model and effort, then a token_count row after each model call, which belongs
 * to the turn begun last. turnFiguresOf() reads them for a replay. Only a rollout Codex has not compressed is read, up
 * to MAX_BYTES, and only the lines that name one of those rows are parsed.
 */
const fs = require('fs');

const COMPACT_SHARE = 0.9 / 0.95;
const MAX_BYTES = 64 << 20;
const BUSY = 'Compact is disabled while a chat is in progress';
/* Threads whose compaction limit or token count is kept, and rollouts whose figures are kept. */
const KEEP = 500;
const FILES_KEPT = 8;
/* The rows of an account part (accountInfo) that say whose account it is, joined into the box's Account row. */
const ACCOUNT_LABELS = /^(account|sign-in|signed in|email|plan)$/i;
const WORTH = /"(?:turn_context|task_started|token_count)"/;

const n = (v) => (Number.isFinite(Number(v)) && Number(v) > 0 ? Number(v) : 0);
const num = (v) => Math.round(v).toLocaleString('en-US');
function sizeText(bytes) {
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1 << 20) return `${(bytes / 1024).toFixed(1)} KB`;
  return `${(bytes / (1 << 20)).toFixed(1)} MB`;
}
function keep(map, key, value) {
  map.delete(key);
  map.set(key, value);
  while (map.size > KEEP) map.delete(map.keys().next().value);
}

/* config.toml's compaction limit by thread id, 0 for none or one that counts only part of the context. */
const limits = new Map();
const limitOf = (config) => {
  const c = (config && config.config) || {};
  const scope = c.model_auto_compact_token_limit_scope;
  return scope && scope !== 'total' ? 0 : n(c.model_auto_compact_token_limit);
};

/* Where Codex compacts a conversation whose reported window is `window`: { at, source }, `source` 'limit' when
   config.toml's model_auto_compact_token_limit sets it, 'window' when it is 90% of the full window; null without a window. */
function compactPoint(window, threadId) {
  if (!n(window)) return null;
  const own = Math.floor(n(window) * COMPACT_SHARE + 1e-6);
  const limit = limits.get(String(threadId || '')) || 0;
  return limit && limit < own ? { at: limit, source: 'limit' } : { at: own, source: 'window' };
}

/*
 * The usage event's fields beyond src/engines/codex/mapper.js usageOf, from a ThreadTokenUsage: `reasoning`, the part
 * of the last call's output spent reasoning; `totals`, the conversation's tokens so far; `compactAt` and
 * `compactSource` (compactPoint). After a compaction Codex counts no input for the last call and gives the compacted
 * context as its total, which is then the context in use.
 */
function usageDetail(tokenUsage, threadId) {
  const u = tokenUsage || {};
  const last = u.last || {};
  const out = {};
  if (!n(last.inputTokens) && n(last.totalTokens)) out.contextUsed = n(last.totalTokens);
  out.reasoning = n(last.reasoningOutputTokens);
  const t = u.total;
  if (t && typeof t === 'object') {
    out.totals = { input: n(t.inputTokens), cacheRead: n(t.cachedInputTokens), cacheWrite: n(t.cacheWriteInputTokens), output: n(t.outputTokens),
      reasoning: n(t.reasoningOutputTokens), total: n(t.totalTokens) };
  }
  const point = compactPoint(u.modelContextWindow, threadId);
  if (point) { out.compactAt = point.at; out.compactSource = point.source; }
  return out;
}

/* A rollout's token count in the shape of the app-server's ThreadTokenUsage. */
const breakdown = (b) => (b && typeof b === 'object' ? { inputTokens: n(b.input_tokens), cachedInputTokens: n(b.cached_input_tokens),
  cacheWriteInputTokens: n(b.cache_write_input_tokens), outputTokens: n(b.output_tokens), reasoningOutputTokens: n(b.reasoning_output_tokens), totalTokens: n(b.total_tokens) } : null);

/* The file of a rollout Codex names: the path itself when it is there and not compressed, else ''. */
function rolloutFile(file) {
  if (typeof file !== 'string' || !file || /\.zst$/.test(file)) return '';
  try { return fs.statSync(file).isFile() ? file : ''; } catch (_) { return ''; }
}

const files = new Map();
/*
 * The figures of each turn in rollout `file`: a Map of turn id to { model, effort, tokenUsage }, tokenUsage being the
 * turn's last count, and `last`, the newest count in the file; an empty Map when the file cannot be read.
 */
function rolloutFigures(file) {
  const none = Object.assign(new Map(), { last: null });
  const f = rolloutFile(file);
  if (!f) return none;
  let st;
  try { st = fs.statSync(f); } catch (_) { return none; }
  if (st.size > MAX_BYTES) return none;
  const key = `${st.size}:${st.mtimeMs}`;
  const have = files.get(f);
  if (have && have.key === key) return have.turns;
  let text;
  try { text = fs.readFileSync(f, 'utf8'); } catch (_) { return none; }
  const turns = Object.assign(new Map(), { last: null });
  let current = '';
  for (const line of text.split('\n')) {
    if (!WORTH.test(line)) continue;
    let row;
    try { row = JSON.parse(line); } catch (_) { continue; }
    const p = row && row.payload && typeof row.payload === 'object' ? row.payload : null;
    if (!p) continue;
    if ((row.type === 'turn_context' || (row.type === 'event_msg' && p.type === 'task_started')) && p.turn_id) {
      current = String(p.turn_id);
      const e = turns.get(current) || { model: '', effort: '', tokenUsage: null };
      if (row.type === 'turn_context') { e.model = String(p.model || ''); e.effort = String(p.effort || p.reasoning_effort || ''); }
      turns.set(current, e);
    } else if (row.type === 'event_msg' && p.type === 'token_count' && p.info && typeof p.info === 'object') {
      const usage = { last: breakdown(p.info.last_token_usage) || {}, total: breakdown(p.info.total_token_usage), modelContextWindow: n(p.info.model_context_window) };
      turns.last = usage;
      if (current && turns.get(current)) turns.get(current).tokenUsage = usage;
    }
  }
  files.delete(f);
  files.set(f, { key, turns });
  while (files.size > FILES_KEPT) files.delete(files.keys().next().value);
  return turns;
}

/* The figures of each turn of a Codex Thread (thread/read), from its rollout. */
const turnFiguresOf = (thread) => rolloutFigures(thread && thread.path);

function create(api) {
  /* The newest ThreadTokenUsage each thread's app-server reported. */
  const usage = new Map();
  /* config/read's limit for each app-server and folder, as a Promise. */
  const limitReads = new WeakMap();

  function readLimit(conv) {
    const s = conv._server;
    if (!s || typeof s.request !== 'function') return Promise.resolve(0);
    let byCwd = limitReads.get(s);
    if (!byCwd) { byCwd = new Map(); limitReads.set(s, byCwd); }
    const cwd = String(conv.cwd || '');
    if (!byCwd.has(cwd)) {
      byCwd.set(cwd, s.request('config/read', cwd ? { cwd } : {}).then(limitOf, (e) => { api.log(`config/read for the compaction limit: ${e.message}`); return 0; }));
    }
    return byCwd.get(cwd).then((limit) => { if (limit) keep(limits, conv.id, limit); else limits.delete(conv.id); return limit; });
  }

  /* The account rows another part of the engine gives, as one value, or ''. */
  async function accountOf(id) {
    for (const f of api.features || []) {
      const fn = (f && f.engine && typeof f.engine.accountInfo === 'function' && f.engine.accountInfo) || (f && typeof f.accountInfo === 'function' && f.accountInfo);
      if (!fn) continue;
      let r = null;
      try { r = await fn(id); } catch (e) { api.log(`accountInfo for the information box: ${e.message}`); }
      const rows = r && Array.isArray(r.rows) ? r.rows : [];
      const value = rows.filter((x) => x && ACCOUNT_LABELS.test(String(x.label || '')) && x.value != null && String(x.value)).map((x) => String(x.value)).join(', ');
      if (value) return value;
    }
    return '';
  }

  return {
    conversation(conv) {
      return {
        async compact() {
          if (conv.status !== 'idle') throw new Error(BUSY);
          const r = await conv.send('/compact');
          if (r && r.type === 'turnEnd' && r.reason === 'error') throw new Error((r.error && r.error.message) || 'Codex could not compact the conversation');
        },
        async info() {
          await readLimit(conv);
          const s = conv._server;
          let thread = null;
          try { thread = ((await s.request('thread/read', { threadId: conv.id, includeTurns: false })) || {}).thread || null; } catch (_) { /* not written yet */ }
          const named = thread && typeof thread.path === 'string' ? thread.path : '';
          const file = rolloutFile(named);
          const rows = [{ label: 'App-server process', value: s && s.pid ? String(s.pid) : '' }];
          rows.push({ label: 'Rollout', value: named || 'not written yet' });
          if (file) { try { rows.push({ label: 'On disk', value: sizeText(fs.statSync(file).size) }); } catch (_) { /* gone */ } }
          const model = String(conv.getModel() || '').replace(/^codex\//, '');
          const effort = ((conv.options() || []).find((o) => o && o.id === 'effort') || {}).value || '';
          if (model) rows.push({ label: 'Model', value: [model, effort].filter(Boolean).join(' ') });
          const u = usage.get(conv.id) || rolloutFigures(file).last;
          const window = u ? n(u.modelContextWindow) : 0;
          if (u && window) {
            const last = u.last || {};
            const used = n(last.inputTokens) || n(last.totalTokens);
            const point = compactPoint(window, conv.id);
            rows.push({ label: 'Context', value: `${num(used)} of ${num(window)} (${Math.round(100 * used / window)}%)${point ? `, compacts at ${num(point.at)}` : ''}` });
          }
          const t = u && u.total;
          if (t && n(t.totalTokens)) {
            const parts = [`${num(n(t.inputTokens))} in`, n(t.cachedInputTokens) ? `${num(n(t.cachedInputTokens))} cached` : '', `${num(n(t.outputTokens))} out`,
              n(t.reasoningOutputTokens) ? `${num(n(t.reasoningOutputTokens))} reasoning` : ''].filter(Boolean);
            rows.push({ label: 'Tokens', value: `${num(n(t.totalTokens))} (${parts.join(', ')})` });
          }
          const account = await accountOf(conv.id);
          if (account) rows.push({ label: 'Account', value: account });
          return rows.filter((r) => r.value);
        },
      };
    },
    /* Heard for every thread of the window's app-servers, also one whose count arrives as it is being opened, before
       the engine has its conversation. */
    onNotification(method, p) {
      if (method === 'thread/tokenUsage/updated' && p && p.threadId && p.tokenUsage) keep(usage, String(p.threadId), p.tokenUsage);
      if (method === 'turn/started' && p && p.threadId && api.open && api.open.get(String(p.threadId))) readLimit(api.open.get(String(p.threadId)));
    },
    dispose() { usage.clear(); },
  };
}

module.exports = { create, COMPACT_SHARE, BUSY, compactPoint, usageDetail, turnFiguresOf, rolloutFigures };
