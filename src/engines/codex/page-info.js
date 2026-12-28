// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * What a Codex conversation's chat page shows beyond its messages: compacting from the context meter, the rows of the
 * information box, the figures behind the meter, and the model, effort and context share beside each replayed reply.
 *
 * Engine methods (features.js):
 *   newConversationMode({ cwd? })   Promise of { mode, modes }: the approval mode a new conversation in `cwd` starts
 *               with, for a page that starts one, such as the chat sidebar's home page: the mode picked last for a new
 *               conversation (which index.js keeps in MODE_FILE), else 'custom' when config.toml sets how Codex asks,
 *               else 'ask', as index.js startSettings picks them; `modes` the modes a conversation offers then
 *               (conversation.js MODES, and CUSTOM while it is the mode). A mode set on the conversation before its
 *               first message is kept for the next.
 *   defaultChoice({ sessionId?, channel? })   Promise of { model, effort }: the model model/list marks as its default
 *               and that model's default effort, or null; for the effort box's Reset to default. The model/list of the
 *               channel of conversation `sessionId` when it is open in this window, else of `channel`, else of the
 *               first channel: channels can run Codexes with models of their own.
 *   newConversationModel({ cwd?, model?, effort?, efforts? })   Promise of { model, effort, models, def }: the model
 *               ('codex/<id>') and effort a new conversation in `cwd` runs, as the router starts one
 *               (src/engines/start-choice.js): `model` when given (the setting's) and Codex lists it, else config.toml's,
 *               else model/list's default; its effort `effort` (the setting's) when the model takes it, else the one
 *               used last with the model (`efforts`, { [model]: effort }) when it takes that, else config.toml's when the
 *               model takes it, else the model's default; the models Codex lists ([{ id, name, efforts, defaultEffort }])
 *               and defaultChoice()'s answer as `def`.
 *
 * Conversation methods (features.js):
 *   compact()   Promise, resolved once Codex has been asked to compact the conversation now (thread/compact/start);
 *               the compaction itself comes as Codex's compaction turn, and a failure to ask as a `failed` compaction
 *               event. Rejects, asking nothing, while a turn runs or waits for an answer: Codex would end that turn as
 *               replaced and compact in its place.
 *   info()      Promise of [{ label, value }]: this window's app-server process, the rollout and its size, the model
 *               and effort, the context in use and where Codex compacts, the tokens the conversation has used, what
 *               the work plan plugin has added to the context since the last compaction, and the account when another
 *               part of the engine gives an accountInfo().
 *   givenEffort()  Promise of the effort Codex runs the conversation with, '' when it gives none: the thread's
 *               reasoningEffort as thread/read reports it, else the one the conversation runs with (as for a new
 *               conversation of a model Codex does not list: new-choice.js), then the effort of each
 *               thread/settings/updated and of each turn the conversation starts. One made for a page that waits for
 *               its first message has no thread: its own, as it changes. A model Codex does not list has no effort among the conversation's
 *               options(), and its page shows this one instead. When it changes, the conversation sends its options
 *               again, so that a page reads it anew.
 *
 * Codex compacts before a model call whose context would pass 90% of the model's full window, or sooner at config.toml's
 * model_auto_compact_token_limit; the window it reports has 5% of the full one held back. So the compaction point is
 * 0.9 / 0.95 of the reported window, or the limit when that is lower and counts the whole context. The limit is read
 * with config/read for each conversation's folder (a project's .codex/config.toml can set its own), once for each
 * app-server and folder, and kept by thread id for the mapper's usage events. It is read when the conversation's first
 * turn starts, ahead of the first model call's count, or when the information box asks; a replay given before then
 * places the compaction point by the window alone.
 *
 * The window Codex works with is the one it reports with the token count of a model call. It is set when Codex loads a
 * conversation, from the model_context_window given then (codex-config.js) or Codex's own for the model, capped at the
 * model's maximum, and kept while the conversation stays loaded, through a change of model. The count Codex sends as it
 * loads a conversation, before any turn, is read back from the rollout and has the window of the conversation's last
 * run, which may be another. So the window of a conversation is the one a model call of this load reported, else the
 * one a model call reported for the same model opened with the same model_context_window (kept in the engine's storage
 * folder, codex-windows.json), else not known; the information box then gives the last run's, said as such.
 * codex-windows.json is written beside itself and renamed into place (src/files.js writeAtomic), so a window that
 * reads it while another writes it gets the whole of one or the other.
 *
 * Where that window comes from, for a usage event's contextWindowFrom ({ kind, value, asked?, most?, file? }), is
 * judged against the window reported: `kind` is 'setting' when the contextWindow setting gave Codex a
 * model_context_window as it loaded the conversation, else 'config' when config.toml has one for the conversation's
 * folder (its own, a project's .codex/config.toml, or a -c of the channel's; `file` names the file when there is one),
 * else 'default', Codex's own for the model. `value` is the full window Codex works with, of which it reports 95%: the
 * one asked for, or the model's maximum Codex caps it at, with the one asked for as `asked` and `most` true. When the
 * window reported is none the source can give (Codex loaded the conversation before config.toml changed, say), or
 * config.toml has not been read yet for the folder, there is no contextWindowFrom. The folder's config.toml is read
 * before a conversation there is started or opened (windows.prepare), so that the count Codex sends as it loads one
 * has it.
 *
 * Codex's thread/read gives a turn's items but not the model, effort or token count it ran with; its rollout has them:
 * a turn_context row with the turn's id, model and effort, then a token_count row after each model call, which belongs
 * to the turn begun last. turnFiguresOf() reads them for a replay, with the time each of the model's messages (an
 * assistant response_item) was written in the turn begun last before it: Codex keeps no time on a stored item. Only
 * a rollout Codex has not compressed is read, up to MAX_BYTES, and only the lines that name one of those rows are parsed.
 */
const fs = require('fs');
const path = require('path');
const { realPath } = require('../../folders');
const { writeAtomic } = require('../../files');
const { catalog, shown: catalogShown } = require('./model-catalog');
const { newChoice } = require('./new-choice');

/* How the work plan plugin's text for the model begins (chat/codex-plugin/agent-work-plan/hooks/inject-work-plan.py),
   which Codex keeps in the rollout as a developer message. */
const PLAN_PREFIX = "This conversation's work plan";
const CHARS_PER_TOKEN = 4;
/* The rollout is read back from its end, in windows growing fourfold, until a compaction or its start. */
const INJECTED_START = 256 * 1024;
const COMPACT_SHARE = 0.9 / 0.95;
const MAX_BYTES = 64 << 20;
const BUSY = 'Compact is disabled while a chat is in progress';
/* Threads whose compaction limit or token count is kept, and rollouts whose figures are kept. */
const KEEP = 500;
const FILES_KEPT = 8;
/* The rows of an account part (accountInfo) that say whose account it is, joined into the box's Account row. */
const ACCOUNT_LABELS = /^(account|sign-in|signed in|email|plan)$/i;
const { NOT_KNOWN } = require('./account');
const WORTH = /"(?:turn_context|task_started|token_count|assistant)"/;
/* Reply times kept per turn: a turn rarely writes more than a few. */
const REPLIES_KEPT = 200;
const WINDOWS_FILE = 'codex-windows.json';
/* Where index.js keeps the mode picked for a new conversation, and the config.toml keys that say how Codex asks. */
const MODE_FILE = 'codex-mode.json';
const APPROVAL_KEYS = Object.freeze(['approval_policy', 'sandbox_mode', 'approvals_reviewer', 'default_permissions']);
const WINDOWS_KEPT = 200;
/* Codex reports this share of the window it works with, in whole tokens. */
const REPORTED_PERCENT = 95;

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

/* The config.toml file of the layer `origin` (config/read's ConfigLayerMetadata) names, '' for a layer of none. */
function fileOfOrigin(origin) {
  const src = origin && origin.name && typeof origin.name === 'object' ? origin.name : null;
  if (!src) return '';
  if (src.type === 'project' && typeof src.dotCodexFolder === 'string' && src.dotCodexFolder) return path.join(src.dotCodexFolder, 'config.toml');
  return typeof src.file === 'string' ? src.file : '';
}
/* What a folder's config/read answer says of the window and of compacting, and the model a conversation started there
   runs when none is asked for: { limit, window, file?, model? }. */
const folderOf = (answer) => {
  const c = (answer && answer.config) || {};
  const window = n(c.model_context_window);
  const file = window ? fileOfOrigin(answer && answer.origins && answer.origins.model_context_window) : '';
  const model = typeof c.model === 'string' && c.model.trim() ? c.model.trim() : '';
  return { limit: limitOf(answer), window, ...(file ? { file } : {}), ...(model ? { model } : {}) };
};

const reportedOf = (full) => Math.floor((n(full) * REPORTED_PERCENT) / 100);
/* The full window whose reported share is `reported`, the least one when several are. */
const fullOf = (reported) => Math.ceil((n(reported) * 100) / REPORTED_PERCENT);

/*
 * Where the window `reported` comes from (see the head of this file), from what Codex was given as it loaded the
 * conversation (`sent`, 0 for none) and config.toml's settings for its folder (`folder`, folderOf's; undefined while
 * not read): { kind, value, asked?, file? } or null.
 */
function windowFrom(reported, sent, folder) {
  const win = n(reported);
  if (!win) return null;
  let kind;
  let asked;
  let file = '';
  if (n(sent)) { kind = 'setting'; asked = n(sent); }
  else if (!folder) return null;
  else if (folder.window) { kind = 'config'; asked = folder.window; file = folder.file || ''; }
  else return { kind: 'default', value: fullOf(win) };
  const named = file ? { file } : {};
  if (reportedOf(asked) === win) return { kind, value: asked, ...named };
  /* Codex caps a window at the model's maximum. */
  if (asked > fullOf(win)) return { kind, value: fullOf(win), asked, most: true, ...named };
  return null;
}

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
/* The lines of the last `limit` bytes of `file`, from a line's start. */
function tailLines(file, limit) {
  const size = fs.statSync(file).size;
  const from = Math.max(0, size - limit);
  const fd = fs.openSync(file, 'r');
  try {
    const buf = Buffer.alloc(size - from);
    fs.readSync(fd, buf, 0, buf.length, from);
    const text = buf.toString('utf8');
    return (from ? text.slice(text.indexOf('\n') + 1) : text).split('\n');
  } finally { fs.closeSync(fd); }
}

/* How many times, and with how many characters, the work plan plugin's text went into the context since the last
   compaction (or since the start when there was none, `whole`; only the last MAX_BYTES when the rollout is longer). */
function planInjections(file) {
  let bytes = 0;
  try { bytes = fs.statSync(file).size; } catch (_) { return { count: 0, chars: 0, sinceCompaction: false, whole: true }; }
  for (let limit = INJECTED_START; ; limit *= 4) {
    const out = { count: 0, chars: 0, sinceCompaction: false, whole: false };
    const lines = tailLines(file, limit);
    for (let i = lines.length - 1; i >= 0; i--) {
      const line = lines[i];
      if (line.includes('"compacted"')) {
        let row = null;
        try { row = JSON.parse(line); } catch (_) { /* not a row */ }
        if (row && row.type === 'compacted') { out.sinceCompaction = true; break; }
      }
      if (!line.includes('"developer"') || !line.includes(PLAN_PREFIX)) continue;
      let row = null;
      try { row = JSON.parse(line); } catch (_) { continue; }
      const pl = row && row.type === 'response_item' && row.payload;
      if (!pl || pl.type !== 'message' || pl.role !== 'developer' || !Array.isArray(pl.content)) continue;
      for (const item of pl.content) {
        const text = item && typeof item.text === 'string' ? item.text : '';
        if (text.startsWith(PLAN_PREFIX)) { out.count++; out.chars += text.length; }
      }
    }
    if (out.sinceCompaction || limit >= bytes) return Object.assign(out, { whole: true });
    if (limit >= MAX_BYTES) return out;
  }
}

/* planInjections() as the information box's row, with its share of the `used` tokens in context; '' when none. */
function planLine(got, used) {
  if (!got || !got.count) return '';
  const tokens = Math.round(got.chars / CHARS_PER_TOKEN);
  const since = got.sinceCompaction ? 'since the last compaction' : got.whole ? 'since the conversation began' : 'in the last 64 MB of the rollout';
  const pct = used ? Math.round((100 * tokens) / used) : 0;
  const share = used ? `, ${pct ? `${pct}%` : 'under 1%'} of the ${num(used)} in context` : '';
  return `injected ${got.count} time${got.count === 1 ? '' : 's'} ${since}: ${num(got.chars)} characters, about ${num(tokens)} tokens${share}`;
}

/* The effort of the last turn rollout `file` names one for, or ''. */
function lastEffort(file) {
  const turns = [...rolloutFigures(file).values()];
  for (let i = turns.length - 1; i >= 0; i--) if (turns[i] && turns[i].effort) return turns[i].effort;
  return '';
}

function rolloutFile(file) {
  if (typeof file !== 'string' || !file || /\.zst$/.test(file)) return '';
  try { return fs.statSync(file).isFile() ? file : ''; } catch (_) { return ''; }
}

const files = new Map();
/*
 * The figures of each turn in rollout `file`: a Map of turn id to { model, effort, tokenUsage, replies }, tokenUsage
 * being the turn's last count and replies the times its messages from the model were written, in order, and `last`, the
 * newest count in the file; an empty Map when the file cannot be read.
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
      const e = turns.get(current) || { model: '', effort: '', tokenUsage: null, replies: [] };
      if (row.type === 'turn_context') { e.model = String(p.model || ''); e.effort = String(p.effort || p.reasoning_effort || ''); }
      turns.set(current, e);
    } else if (row.type === 'event_msg' && p.type === 'token_count' && p.info && typeof p.info === 'object') {
      const usage = { last: breakdown(p.info.last_token_usage) || {}, total: breakdown(p.info.total_token_usage), modelContextWindow: n(p.info.model_context_window) };
      turns.last = usage;
      if (current && turns.get(current)) turns.get(current).tokenUsage = usage;
    } else if (row.type === 'response_item' && p.type === 'message' && p.role === 'assistant' && current && turns.get(current)) {
      const at = Date.parse(row.timestamp);
      const e = turns.get(current);
      if (e.replies.length < REPLIES_KEPT) e.replies.push(Number.isFinite(at) ? at : 0);
    }
  }
  files.delete(f);
  files.set(f, { key, turns });
  while (files.size > FILES_KEPT) files.delete(files.keys().next().value);
  return turns;
}

/* The figures of each turn of a Codex Thread (thread/read), from its rollout; a fork's turns taken over from its source
   from the source's rollout, `sourcePath`, which forked.js adds to the thread. */
function turnFiguresOf(thread) {
  const own = rolloutFigures(thread && thread.path);
  if (!thread || typeof thread.sourcePath !== 'string' || !thread.sourcePath) return own;
  const base = rolloutFigures(thread.sourcePath);
  if (!base.size) return own;
  const out = Object.assign(new Map([...base, ...own]), { last: own.last || base.last });
  return out;
}

/* The key of the window kept for `model` opened with model_context_window `sent` (0 for none given). */
const windowKey = (model, sent) => `${String(model || '').replace(/^codex\//, '')}|${n(sent) || ''}`;

function create(api) {
  /* The newest ThreadTokenUsage of a model call each thread's app-server reported in this load, and the one Codex sent
     as it loaded the thread, read back from its rollout. */
  const usage = new Map();
  const restored = new Map();
  /* By thread id: the model it was loaded with and the window a model call of this load reported. */
  const loads = new Map();
  /* In the engine's own folder for the whole machine (index.js), else its storage folder. */
  const ownDir = api.ctx ? api.ctx.dataDir || api.ctx.storageDir : '';
  const windowsFile = ownDir ? path.join(ownDir, WINDOWS_FILE) : '';
  let kept = null;
  const keptWindows = () => {
    if (kept) return kept;
    kept = new Map();
    try {
      const d = JSON.parse(fs.readFileSync(windowsFile, 'utf8'));
      for (const [k, v] of Object.entries(d && typeof d === 'object' && !Array.isArray(d) ? d : {})) if (n(v)) kept.set(k, n(v));
    } catch (_) { /* none kept yet */ }
    return kept;
  };
  function keepWindow(key, window) {
    if (!n(window) || keptWindows().get(key) === n(window)) return;
    keep(keptWindows(), key, n(window));
    while (kept.size > WINDOWS_KEPT) kept.delete(kept.keys().next().value);
    if (!windowsFile) return;
    try {
      fs.mkdirSync(path.dirname(windowsFile), { recursive: true });
      writeAtomic(windowsFile, JSON.stringify(Object.fromEntries(kept)));
    } catch (e) { api.log(`the context windows could not be kept: ${e.message}`); }
  }
  const sentOf = (conv) => (conv && typeof conv._windowSent === 'number' ? conv._windowSent : 0);
  const loadOf = (conv) => {
    let l = loads.get(conv.id);
    if (!l) { l = { model: String(conv.getModel() || '').replace(/^codex\//, ''), window: 0 }; keep(loads, conv.id, l); }
    return l;
  };
  /* The window Codex works with for open conversation `conv`, 0 when not known (see the head of this file). */
  function windowNow(conv) {
    if (!conv) return 0;
    const l = loadOf(conv);
    return l.window || keptWindows().get(windowKey(l.model, sentOf(conv))) || 0;
  }
  /* Codex loaded `conv` again, as after a change of channel or a restart of its app-server, with the settings it now
     has: the window its earlier load reported no longer holds. */
  function reloaded(conv) {
    loads.delete(conv.id);
    usage.delete(conv.id);
    loadOf(conv);
  }
  /* config/read's settings (folderOf) for each app-server and folder, by the folder's real path: { promise, value },
     `value` once read. */
  const folderReads = new WeakMap();
  const folderKey = (cwd) => (cwd ? realPath(String(cwd)) : '');
  function readFolder(s, cwd) {
    if (!s || typeof s.request !== 'function') return Promise.resolve(null);
    let byCwd = folderReads.get(s);
    if (!byCwd) { byCwd = new Map(); folderReads.set(s, byCwd); }
    const key = folderKey(cwd);
    if (!byCwd.has(key)) {
      const entry = { value: undefined, promise: null };
      entry.promise = s.request('config/read', cwd ? { cwd: String(cwd) } : {}).then(folderOf, (e) => { api.log(`config/read for the context window and compaction: ${e.message}`); return null; })
        .then((v) => { entry.value = v; return v; });
      byCwd.set(key, entry);
    }
    return byCwd.get(key).promise;
  }
  /* config.toml's settings for open conversation `conv`'s folder as read, undefined while not read (or unreadable). */
  function folderNow(conv) {
    const byCwd = conv && conv._server ? folderReads.get(conv._server) : null;
    const entry = byCwd && byCwd.get(folderKey(conv.cwd));
    return entry && entry.value ? entry.value : undefined;
  }

  function readLimit(conv) {
    return readFolder(conv._server, conv.cwd).then((f) => {
      const limit = f ? f.limit : 0;
      if (limit) keep(limits, conv.id, limit); else limits.delete(conv.id);
      return limit;
    });
  }

  /* The effort Codex gives each thread, by id, once read or told (givenEffort()). A change tells the open
     conversation's listeners with its options, whose effort a model Codex does not list leaves out. */
  const given = new Map();
  function noteEffort(id, effort) {
    const key = String(id || '');
    const e = typeof effort === 'string' ? effort : '';
    if (!key || (given.has(key) && given.get(key) === e)) return;
    const had = given.has(key);
    keep(given, key, e);
    const conv = api.open && api.open.get(key);
    if (had && conv && typeof conv._emit === 'function' && typeof conv.options === 'function') conv._emit({ type: 'options', options: conv.options() });
  }

  /* The account rows another part of the engine gives, as one value, or ''. */
  async function accountOf(id) {
    for (const f of api.features || []) {
      /* The part once it has been read, so that the box names the account rather than saying it is reading. */
      const fn = (f && f.engine && typeof f.engine._accountSettled === 'function' && f.engine._accountSettled)
        || (f && f.engine && typeof f.engine.accountInfo === 'function' && f.engine.accountInfo) || (f && typeof f.accountInfo === 'function' && f.accountInfo);
      if (!fn) continue;
      let r = null;
      try { r = await fn(id); } catch (e) { api.log(`accountInfo for the information box: ${e.message}`); }
      const rows = r && Array.isArray(r.rows) ? r.rows : [];
      /* A sign-in not known yet names no account. */
      const value = rows.filter((x) => x && ACCOUNT_LABELS.test(String(x.label || '')) && x.value != null && String(x.value) && String(x.value) !== NOT_KNOWN)
        .map((x) => String(x.value)).join(', ');
      if (value) return value;
    }
    return '';
  }

  async function newConversationMode({ cwd = '' } = {}) {
    const { MODES, CUSTOM, MODE_SETTINGS } = require('./conversation');
    let mode = '';
    if (ownDir) {
      try { const d = JSON.parse(fs.readFileSync(path.join(ownDir, MODE_FILE), 'utf8')); if (d && MODE_SETTINGS[d.mode]) mode = d.mode; } catch (_) { /* none kept */ }
    }
    if (!mode) {
      let config = null;
      try { const s = await api.server(); config = ((await s.request('config/read', cwd ? { cwd: String(cwd) } : {})) || {}).config || null; } catch (e) { api.log(`config/read for a new conversation's mode: ${e.message}`); }
      mode = config && APPROVAL_KEYS.some((k) => config[k] != null) ? 'custom' : 'ask';
    }
    return { mode, modes: [...MODES.map((m) => ({ ...m })), ...(mode === 'custom' ? [{ ...CUSTOM }] : [])] };
  }

  /* model/list's entries, the hidden ones left out as Codex's own model popup leaves them out; read as the rest of the
     engine reads them (model-catalog.js). `o` { sessionId?, channel? }: the channel of a conversation open in this
     window, else the one named, else the first. */
  async function listedModels(o = {}) {
    const conv = o && o.sessionId ? api.open.get(String(o.sessionId)) : null;
    const s = await api.server(conv ? conv._channel : (o && o.channel) || undefined);
    return catalogShown(await catalog(s)).filter((m) => m.id || m.model);
  }
  const slugOf = (m) => String(m.id || m.model || '');
  const effortsOf = (m) => (Array.isArray(m.supportedReasoningEfforts) ? m.supportedReasoningEfforts.map((e) => String((e && e.reasoningEffort) || '')).filter(Boolean) : []);
  async function defaultChoice(o = {}) {
    const d = (await listedModels(o)).find((m) => m.isDefault);
    return d ? { model: slugOf(d), effort: String(d.defaultReasoningEffort || '') } : null;
  }
  /* Whether the default channel is signed in with ChatGPT, as the account feature's authState() reports it. */
  async function chatgpt() {
    for (const f of api.features || []) {
      const fn = f && f.engine && typeof f.engine.authState === 'function' ? f.engine.authState : null;
      if (!fn) continue;
      try { const a = await fn({}); return !!a && a.authMethod === 'chatgpt'; } catch (_) { return false; }
    }
    return false;
  }
  /* What a new conversation in `cwd` would run, for pages that start one, such as the chat sidebar's home page. The
     model is the one asked for (`model`, from the setting), else the one new-choice.js picks from the folder's
     config.toml. The effort is the one config.toml sets if the model supports it, else the model's default; for a
     model Codex does not list, it is the one new-choice.js gives. Also returned: the models Codex lists with their
     efforts, and Codex's default model with its effort. */
  async function newConversationModel({ cwd = '', model: given = '', effort: givenEffort = '', efforts: byModel = {} } = {}) {
    const list = await listedModels();
    /* A model the settings fix that Codex does not list is passed over, as the router passes it over. */
    const bareGiven = String(given || '').replace(/^codex\//, '');
    const asked = bareGiven && list.length && !list.some((m) => slugOf(m) === bareGiven || m.model === bareGiven) ? '' : given;
    let config = null;
    try { const s = await api.server(); config = ((await s.request('config/read', cwd ? { cwd: String(cwd) } : {})) || {}).config || null; } catch (e) { api.log(`config/read for a new conversation's model: ${e.message}`); }
    const def = list.find((m) => m.isDefault) || null;
    const choice = newChoice({ asked, config, models: list, chatgpt: !asked && !!config && !!config.model && await chatgpt() });
    const model = choice.model;
    const entry = list.find((m) => slugOf(m) === model || m.model === model);
    const efforts = entry ? effortsOf(entry) : [];
    const fromConfig = String((config && config.model_reasoning_effort) || '');
    const takes = (e) => !!e && (!efforts.length || efforts.includes(e));
    const lastWith = byModel && typeof byModel === 'object' ? String(byModel[model] || '') : '';
    const effort = takes(String(givenEffort || '')) ? String(givenEffort) : takes(lastWith) ? lastWith : !entry ? choice.effort : choice.replaced ? choice.effort
      : fromConfig && (!efforts.length || efforts.includes(fromConfig)) ? fromConfig : String(entry.defaultReasoningEffort || fromConfig || '');
    return {
      model: model ? `codex/${model}` : '', effort,
      models: list.map((m) => ({ id: `codex/${slugOf(m)}`, name: String(m.displayName || slugOf(m)), efforts: effortsOf(m), defaultEffort: String(m.defaultReasoningEffort || '') })),
      def: def ? { model: slugOf(def), effort: String(def.defaultReasoningEffort || '') } : null,
    };
  }

  return {
    engine: { newConversationMode, defaultChoice, newConversationModel },
    /* For the engine (index.js): the window of an open conversation, the window kept for a model opened with a given
       model_context_window, and a conversation Codex loaded again. */
    windows: { now: windowNow, ofModel: (model, sent) => keptWindows().get(windowKey(model, sent)) || 0, reloaded,
      /* Where the window `reported` of open conversation `conv` comes from, or null; and config.toml read for folder
         `cwd` on handle `s`, ahead of a conversation started or opened there. */
      from: (conv, reported) => windowFrom(reported, sentOf(conv), folderNow(conv)),
      prepare: (s, cwd) => readFolder(s, cwd) },
    /* The count Codex sends as it loads a conversation may come before the engine has made it, so it stays. */
    conversation(conv) {
      loads.delete(conv.id);
      loadOf(conv);
      readLimit(conv);
      given.delete(String(conv.id));
      /* Each turn goes with the effort the conversation sends Codex, also where Codex keeps no settings for it. */
      if (typeof conv.on === 'function') conv.on((ev) => { if (ev && ev.type === 'turnStart' && typeof ev.effort === 'string' && ev.effort) noteEffort(conv.id, ev.effort); });
      const ownEffort = () => (typeof conv._effort === 'function' ? String(conv._effort() || '') : '');
      async function givenEffort() {
        const id = String(conv.id);
        if (typeof conv.standsBy === 'function' && conv.standsBy()) return ownEffort();
        if (given.has(id)) return given.get(id);
        let t = null;
        try { t = ((await conv._server.request('thread/read', { threadId: id, includeTurns: false })) || {}).thread || null; } catch (_) { /* not known now */ }
        if (!t) return ownEffort();
        if (!given.has(id)) noteEffort(id, (typeof t.reasoningEffort === 'string' && t.reasoningEffort) || ownEffort());
        return given.get(id);
      }
      return {
        givenEffort,
        async compact() {
          if (conv.status !== 'idle' && conv.turnRunning !== false) throw new Error(BUSY);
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
          const rows = [{ label: 'Process', value: s && s.pid ? String(s.pid) : '' }];
          rows.push({ label: 'Rollout', value: named || 'not written yet' });
          if (file) { try { rows.push({ label: 'On disk', value: sizeText(fs.statSync(file).size) }); } catch (_) { /* gone */ } }
          const model = String(conv.getModel() || '').replace(/^codex\//, '');
          /* Without an effort among the model's levels, the one Codex runs the conversation with, else the one its last
             turn ran with. */
          const effort = ((conv.options() || []).find((o) => o && o.id === 'effort') || {}).value || (await givenEffort()) || lastEffort(file);
          if (model) rows.push({ label: 'Model', value: [model, effort].filter(Boolean).join(' ') });
          const live = usage.get(conv.id);
          const u = live || restored.get(conv.id) || rolloutFigures(file).last;
          const now = windowNow(conv);
          const window = now || (u ? n(u.modelContextWindow) : 0);
          const inContext = u && u.last ? n(u.last.inputTokens) || n(u.last.totalTokens) : 0;
          if (u && window) {
            const used = inContext;
            /* Without a window of its own load, the last run's, which Codex may have changed in loading it. Where
               Codex compacts is on the context meter's hover (usageDetail). */
            const asOf = now ? '' : ', as of its last turn';
            rows.push({ label: 'Context', value: `${num(used)} of ${num(window)} (${Math.round(100 * used / window)}%)${asOf}` });
          }
          const t = u && u.total;
          if (t && n(t.totalTokens)) {
            const parts = [`${num(n(t.inputTokens))} in`, `${num(n(t.outputTokens))} out`, n(t.cachedInputTokens) ? `${num(n(t.cachedInputTokens))} cached` : '',
              n(t.reasoningOutputTokens) ? `${num(n(t.reasoningOutputTokens))} reasoning` : ''].filter(Boolean);
            rows.push({ label: 'Tokens', value: `${num(n(t.totalTokens))} (${parts.join(', ')})` });
          }
          if (file) rows.push({ label: 'Work plan', value: planLine(planInjections(file), inContext) });
          const account = await accountOf(conv.id);
          if (account) rows.push({ label: 'Account', value: account });
          return rows.filter((r) => r.value);
        },
      };
    },
    /* Heard for every thread of the window's app-servers, also one whose count arrives as it is being opened, before
       the engine has its conversation. */
    onNotification(method, p) {
      if (method === 'thread/tokenUsage/updated' && p && p.threadId && p.tokenUsage) {
        const id = String(p.threadId);
        const conv = api.open && api.open.get(id);
        /* A count while no turn of the conversation runs is the one Codex sends as it loads it. */
        if (!conv || conv.status === 'idle' || conv.turnRunning === false) keep(restored, id, p.tokenUsage);
        else {
          keep(usage, id, p.tokenUsage);
          const w = n(p.tokenUsage.modelContextWindow);
          if (w) {
            const l = loadOf(conv);
            l.window = w;
            keepWindow(windowKey(l.model, sentOf(conv)), w);
          }
        }
      }
      if (method === 'turn/started' && p && p.threadId && api.open && api.open.get(String(p.threadId))) readLimit(api.open.get(String(p.threadId)));
      /* Codex's own panel, another client or this conversation changed the thread's effort; null is none. */
      if (method === 'thread/settings/updated' && p && p.threadId && p.threadSettings && typeof p.threadSettings === 'object' && 'effort' in p.threadSettings) {
        noteEffort(p.threadId, typeof p.threadSettings.effort === 'string' ? p.threadSettings.effort : '');
      }
    },
    dispose() { usage.clear(); restored.clear(); loads.clear(); given.clear(); },
  };
}

module.exports = { create, COMPACT_SHARE, BUSY, WINDOWS_FILE, MODE_FILE, APPROVAL_KEYS, compactPoint, usageDetail, turnFiguresOf, rolloutFigures, planInjections, planLine, windowFrom, folderOf };
