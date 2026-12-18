// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * What a Codex conversation's items say beyond the call each one is, live and in a replay (src/engines/codex/mapper.js
 * uses these):
 *
 *   commandActionsOf(actions)  what Codex read a command as: [{ type: 'read' | 'listFiles' | 'search' | 'unknown',
 *                              command, name?, path?, query? }], each as Codex parsed it from the command line (a `cat`
 *                              reads the file `name` at `path`, an `rg` searches `path` for `query`, and so on).
 *   planUpdatesOf(file)        the plan updates (update_plan calls) of rollout `file`, which thread/read and
 *                              thread/turns/list leave out: a Map of turn id to { ids, plans }, `ids` being what came
 *                              in that turn in order (the ids of its items and calls), `plans` [{ callId, todos,
 *                              explanation, at, index }], `index` the count of `ids` before the update. A replay puts
 *                              each update after the last of those that it has, as it came live. Each turn also has
 *                              `asks`, its request_user_input calls, which those leave out as well: [{ callId,
 *                              questions, answers, at, answeredAt, index }], `questions` as the model asked them,
 *                              Codex's default isOther filled in, `answers` what Codex gave the model back
 *                              ({ <question id>: { answers: [text] } }, {} when the call has no output), and
 *                              `answeredAt` when it did (0 when the call has no output).
 *   turnChangesOf(items, cwd)  the files a turn's applied file changes touched, as the live turn/diff/updated row gives
 *                              them: { files: [{ path, kind, added, removed }], diff }, or null for a turn that changed
 *                              nothing. `path` is relative to the conversation's folder when the file is in it.
 *   diffTitleOf(files)         the one line of such a row, for the live one (src/engines/codex/native.js) as for a
 *                              replayed one.
 *   generatedImageOf(item)     the image an imageGeneration item made, as Codex's own page shows it: { path } for the
 *                              file Codex saved it to, else { url } for the image the item carries inline, a data URL
 *                              of the kind its data begins with (PNG when it says none), up to IMAGE_URL_MAX; null for
 *                              one with neither, as one running or failed has.
 *   imageFailureOf(item)       why it made none, as that page says it (the image limit, failed, timed out, stopped), ''
 *                              for one that made it.
 *   indexName(codexHome, id)   the name session_index.jsonl gives thread `id`, or ''; named(thread, codexHome) the
 *                              Thread with that name when Codex gave it none; indexTime(codexHome, id) when the index
 *                              last named it (its line's updated_at, epoch milliseconds), or 0.
 *   mcpOf(server, tool, appContext)   an MCP call's names as Codex's own page shows them: { server, tool, serverTitle,
 *                              toolTitle?, invoking?, invoked? }. `serverTitle` is the app the call went through
 *                              (appContext.appName), else the server's name made readable as that page makes it
 *                              (titleOf: work_plan reads as "Work Plan"). `toolTitle` is the tool's title, else its
 *                              annotations' title, else its name in words as that page writes a tool with no title
 *                              (toolWordsOf: get_totals reads as "Get totals"), and `invoking` and `invoked` the words the tool's _meta gives for a
 *                              call running and one done (openai/toolInvocation/invoking and .../invoked), which that
 *                              page shows first while the call has not failed; all three as the app-servers of this
 *                              window last listed the tools (mcpServerStatus/list), none that only repeats the tool's name.
 *   mcpServerTitleOf(server)   the name a server gives itself in that listing (its serverInfo's title, else its name), as
 *                              Codex's page names the server whose form it shows; '' for a server not listed yet.
 *
 * The rollout is read only when Codex has not compressed it and it is at most MAX_BYTES, and only when it names
 * update_plan or request_user_input at all; its reading is kept by file until the file changes.
 *
 * Codex writes the title it gives a conversation, and a name the user gives it, both to its database's row of the
 * thread, which thread/list, thread/read and thread/resume answer with as `name`, and to session_index.jsonl in its
 * home. A row can lose its name while the index keeps it (a database Codex built again from the rollouts has none), and
 * the conversation would then be titled by its first message. So as part of the engine (features.js) this fills a
 * listed row's title from the index when Codex gives no name; a name Codex gives wins, and a sub-agent keeps its
 * nickname. Each row also gets `namedAt`, the time of the index's last line for it, which is when Codex named it, and
 * `named` when only the index has the name. The index is read again only once it changes.
 *
 * The MCP tools' titles are read (readMcpNames) for the conversations the window opens: when one opens, and again when
 * Codex says one of its servers is ready, since a server that has not started has no tools listed yet. They are read
 * with the conversation's thread, but for one whose first turn has not started, whose servers are read with none, as
 * Codex's panel lists them for a new tab, and again with the thread as that turn starts; a thread the app-server has
 * not loaded has its servers read with none too (src/engines/codex/unstarted.js). A replay waits
 * for the reading under way on its app-server (waitMcpNames, from src/engines/codex/history-read.js), so that its calls
 * are named as the live ones are.
 */
const fs = require('fs');
const path = require('path');
const { unstarted, notLoaded } = require('./unstarted');

const MAX_BYTES = 64 << 20;
const FILES_KEPT = 8;
const ACTION_TYPES = new Set(['read', 'listFiles', 'search', 'unknown']);
const ACTION_TEXT_MAX = 4000;
/* The rollout lines that can matter: a turn's start, an item Codex recorded, a model output or call. */
const WORTH = /"(?:response_item|item_completed|task_started|turn_context)"/;
/* Codex's plan states: the app-server's names and the model's (update_plan's arguments). */
const TODO_STATE = { pending: 'pending', inProgress: 'in_progress', in_progress: 'in_progress', completed: 'completed' };

const str = (v, n = ACTION_TEXT_MAX) => (typeof v === 'string' ? (v.length > n ? `${v.slice(0, n)}…` : v) : '');

function commandActionsOf(actions) {
  const out = [];
  for (const a of Array.isArray(actions) ? actions : []) {
    if (!a || typeof a !== 'object' || !ACTION_TYPES.has(a.type)) continue;
    const one = { type: a.type, command: str(a.command) };
    if (a.type === 'read' && typeof a.name === 'string') one.name = str(a.name, 300);
    if (typeof a.path === 'string' && a.path) one.path = str(a.path, 1000);
    if (a.type === 'search' && typeof a.query === 'string' && a.query) one.query = str(a.query, 1000);
    out.push(one);
  }
  return out;
}

const todosOf = (plan) => (Array.isArray(plan) ? plan : [])
  .filter((s) => s && typeof s.step === 'string' && s.step.trim())
  .map((s) => ({ content: s.step, status: TODO_STATE[s.status] || 'pending' }));

function rolloutFile(file) {
  if (typeof file !== 'string' || !file || /\.zst$/.test(file)) return '';
  try { return fs.statSync(file).isFile() ? file : ''; } catch (_) { return ''; }
}

/* The namespace Codex lists request_user_input under among the tools it defers (0.177 and later), which it records the
   call with; a call of that name in any other namespace is some MCP server's own tool. */
const QUESTION_NAMESPACE = 'message_user';
const read = new Map();
function planUpdatesOf(file) {
  const none = new Map();
  const f = rolloutFile(file);
  if (!f) return none;
  let st;
  try { st = fs.statSync(f); } catch (_) { return none; }
  if (st.size > MAX_BYTES) return none;
  const key = `${st.size}:${st.mtimeMs}`;
  const have = read.get(f);
  if (have && have.key === key) return have.turns;
  let text;
  try { text = fs.readFileSync(f, 'utf8'); } catch (_) { return none; }
  const turns = new Map();
  const of = (t) => { if (!turns.has(t)) turns.set(t, { ids: [], plans: [], asks: [] }); return turns.get(t); };
  const asked = new Map();
  if (text.includes('"update_plan"') || text.includes('"request_user_input"')) {
    let current = '';
    for (const line of text.split('\n')) {
      if (!WORTH.test(line)) continue;
      let row;
      try { row = JSON.parse(line); } catch (_) { continue; }
      const p = row && row.payload && typeof row.payload === 'object' ? row.payload : null;
      if (!p) continue;
      if ((row.type === 'turn_context' || (row.type === 'event_msg' && p.type === 'task_started')) && p.turn_id) { current = String(p.turn_id); continue; }
      if (row.type === 'event_msg' && p.type === 'item_completed') {
        const t = String(p.turn_id || current);
        if (t && p.item && p.item.id) of(t).ids.push(String(p.item.id));
        continue;
      }
      if (row.type !== 'response_item') continue;
      const meta = p.internal_chat_message_metadata_passthrough;
      const t = String((meta && meta.turn_id) || current);
      if (!t) continue;
      if (p.type === 'function_call' && p.name === 'update_plan' && !p.namespace) {
        let args = null;
        try { args = typeof p.arguments === 'string' ? JSON.parse(p.arguments) : p.arguments; } catch (_) { args = null; }
        if (!args || !Array.isArray(args.plan)) continue;
        const turn = of(t);
        turn.plans.push({ callId: String(p.call_id || p.id || turn.plans.length), todos: todosOf(args.plan),
          explanation: typeof args.explanation === 'string' ? args.explanation : '', at: Date.parse(row.timestamp) || 0, index: turn.ids.length });
        continue;
      }
      if (p.type === 'function_call' && p.name === 'request_user_input' && (!p.namespace || p.namespace === QUESTION_NAMESPACE)) {
        let args = null;
        try { args = typeof p.arguments === 'string' ? JSON.parse(p.arguments) : p.arguments; } catch (_) { args = null; }
        if (!args || !Array.isArray(args.questions)) continue;
        const turn = of(t);
        const ask = { callId: String(p.call_id || p.id || turn.asks.length), at: Date.parse(row.timestamp) || 0, answeredAt: 0, index: turn.ids.length, answers: {},
          questions: args.questions.filter((q) => q && typeof q === 'object').map((q) => ({ ...q, isOther: q.isOther !== false })) };
        turn.asks.push(ask);
        asked.set(ask.callId, ask);
        continue;
      }
      if (p.type === 'function_call_output' && asked.has(String(p.call_id || ''))) {
        let out = null;
        try { out = typeof p.output === 'string' ? JSON.parse(p.output) : p.output; } catch (_) { out = null; }
        const ask = asked.get(String(p.call_id));
        if (out && out.answers && typeof out.answers === 'object') ask.answers = out.answers;
        ask.answeredAt = Date.parse(row.timestamp) || 0;
        continue;
      }
      const id = p.call_id || p.id;
      if (id) of(t).ids.push(String(id));
    }
  }
  for (const [t, v] of [...turns]) if (!v.plans.length && !v.asks.length) turns.delete(t);
  read.delete(f);
  read.set(f, { key, turns });
  while (read.size > FILES_KEPT) read.delete(read.keys().next().value);
  return turns;
}

/* `p` as the conversation's folder names it: relative when it is inside `cwd`, else as it is. */
function shortPath(p, cwd) {
  const file = String(p || '');
  const dir = String(cwd || '').replace(/[\\/]+$/, '');
  if (!dir) return file;
  const win = /^[A-Za-z]:[\\/]/.test(dir);
  const same = (a, b) => (win ? a.toLowerCase() === b.toLowerCase() : a === b);
  if (file.length > dir.length + 1 && same(file.slice(0, dir.length), dir) && /[\\/]/.test(file[dir.length])) {
    return file.slice(dir.length + 1).replace(/\\/g, '/');
  }
  return file;
}

/* The lines of an added or deleted file's text, which Codex gives without a + or - before each. */
const bodyLines = (text) => { const l = String(text || '').split('\n'); if (l.length && l[l.length - 1] === '') l.pop(); return l; };

/* One file change as the rows of a git diff and its counts. */
function changeOf(change, cwd) {
  const type = (change.kind && change.kind.type) || 'update';
  const to = type === 'update' && change.kind && change.kind.move_path ? String(change.kind.move_path) : String(change.path);
  const path = shortPath(to, cwd);
  const from = shortPath(String(change.path), cwd);
  if (type === 'add' || type === 'delete') {
    const sign = type === 'add' ? '+' : '-';
    const lines = bodyLines(change.diff).map((l) => (l.startsWith(sign) ? l.slice(1) : l));
    const head = type === 'add' ? [`diff --git a/${path} b/${path}`, 'new file mode 100644', '--- /dev/null', `+++ b/${path}`, `@@ -0,0 +1,${lines.length} @@`]
      : [`diff --git a/${path} b/${path}`, 'deleted file mode 100644', `--- a/${path}`, '+++ /dev/null', `@@ -1,${lines.length} +0,0 @@`];
    return { path, kind: type, added: type === 'add' ? lines.length : 0, removed: type === 'delete' ? lines.length : 0,
      text: [...head, ...lines.map((l) => sign + l)].join('\n') };
  }
  const diff = bodyLines(change.diff);
  let added = 0, removed = 0;
  for (const l of diff) {
    if (l.startsWith('+') && !l.startsWith('+++')) added++;
    else if (l.startsWith('-') && !l.startsWith('---')) removed++;
  }
  const head = from !== path ? [`diff --git a/${from} b/${path}`, `rename from ${from}`, `rename to ${path}`, `--- a/${from}`, `+++ b/${path}`]
    : [`diff --git a/${path} b/${path}`, `--- a/${path}`, `+++ b/${path}`];
  return { path, kind: 'update', added, removed, text: [...head, ...diff].join('\n') };
}

/* The changes of a turn's fileChange items that Codex applied, a file's several changes counted together. */
function turnChangesOf(items, cwd) {
  const files = [];
  const texts = [];
  for (const it of Array.isArray(items) ? items : []) {
    if (!it || it.type !== 'fileChange' || it.status !== 'completed') continue;
    for (const c of Array.isArray(it.changes) ? it.changes : []) {
      if (!c || typeof c.path !== 'string') continue;
      const one = changeOf(c, cwd);
      texts.push(one.text);
      const had = files.find((f) => f.path === one.path);
      if (had) { had.added += one.added; had.removed += one.removed; if (one.kind === 'delete') had.kind = 'delete'; } else files.push({ path: one.path, kind: one.kind, added: one.added, removed: one.removed });
    }
  }
  return files.length ? { files, diff: `${texts.join('\n')}\n` } : null;
}

/* The largest image an image generation gives inline that the page is given as a data URL: about 8 MiB of data. */
const IMAGE_URL_MAX = 11 * 1024 * 1024;
/* A base64 image's kind, from how its data begins; Codex's own page takes PNG for any it does not name. */
const IMAGE_KINDS = [['/9j/', 'image/jpeg'], ['iVBOR', 'image/png'], ['R0lGOD', 'image/gif'], ['UklGR', 'image/webp']];

function generatedImageOf(item) {
  if (!item || item.type !== 'imageGeneration') return null;
  const saved = typeof item.savedPath === 'string' ? item.savedPath.trim() : '';
  if (saved) return { path: saved };
  const raw = typeof item.result === 'string' ? item.result.trim() : '';
  if (!raw || raw.length > IMAGE_URL_MAX) return null;
  if (/^data:image\/[\w.+-]+;base64,/i.test(raw)) return { url: raw };
  const data = raw.replace(/\s+/g, '');
  if (!/^[A-Za-z0-9+/]+={0,2}$/.test(data)) return null;
  const kind = (IMAGE_KINDS.find(([head]) => data.startsWith(head)) || [null, 'image/png'])[1];
  return { url: `data:${kind};base64,${data}` };
}

/* Why an image generation made no image, in the words of Codex's own page, '' for one that made it. */
function imageFailureOf(item) {
  const f = item && item.failure;
  if (f && typeof f === 'object') {
    if (f.type === 'usageLimitExceeded') {
      const at = Number(f.resetsAt) > 0 ? new Date(Number(f.resetsAt) * 1000) : null;
      return `You’ve reached your image creation limit. Try again ${at ? `at ${at.toLocaleString(undefined, { dateStyle: 'medium', timeStyle: 'short' })}` : 'later'}`;
    }
    return String(f.message || f.type || 'Image generation failed');
  }
  if (typeof f === 'string' && f.trim()) return f.trim();
  const st = String((item && item.status) || '');
  if (/timed?_?out/i.test(st)) return 'Image generation timed out';
  if (/^(stopped|cancel+ed|interrupted|aborted)$/i.test(st)) return 'Image generation stopped';
  if (/^(failed|error|errored)$/i.test(st)) return 'Image generation failed';
  return '';
}

function diffTitleOf(files) {
  if (!files.length) return 'No changes in this turn';
  const add = files.reduce((n, f) => n + f.added, 0);
  const del = files.reduce((n, f) => n + f.removed, 0);
  const what = files.length === 1 ? files[0].path.split('/').pop() : `${files.length} files`;
  return `Changed ${what} (+${add} -${del})`;
}

const INDEX_MAX = 32 << 20;
const indexes = new Map();
/* id -> the name of its last line in `codexHome`'s session_index.jsonl; with `times`, id -> that line's time. */
function indexNames(codexHome, { times = false } = {}) {
  if (!codexHome) return new Map();
  const file = path.join(String(codexHome), 'session_index.jsonl');
  let st;
  try { st = fs.statSync(file); } catch (_) { return new Map(); }
  if (!st.isFile() || st.size > INDEX_MAX) return new Map();
  const key = `${st.size}:${st.mtimeMs}`;
  const have = indexes.get(file);
  if (have && have.key === key) return times ? have.times : have.names;
  const names = new Map();
  const at = new Map();
  let text = '';
  try { text = fs.readFileSync(file, 'utf8'); } catch (_) { return names; }
  for (const line of text.split('\n')) {
    if (!line.includes('thread_name')) continue;
    let r;
    try { r = JSON.parse(line); } catch (_) { continue; }
    if (r && typeof r.id === 'string' && typeof r.thread_name === 'string' && r.thread_name.trim()) {
      names.set(r.id, r.thread_name);
      const t = Date.parse(String(r.updated_at || ''));
      if (Number.isFinite(t) && t > 0) at.set(r.id, t); else at.delete(r.id);
    }
  }
  indexes.delete(file);
  indexes.set(file, { key, names, times: at });
  while (indexes.size > FILES_KEPT) indexes.delete(indexes.keys().next().value);
  return times ? at : names;
}

const indexName = (codexHome, id) => String(indexNames(codexHome).get(String(id || '')) || '');
const indexTime = (codexHome, id) => Number(indexNames(codexHome, { times: true }).get(String(id || '')) || 0);

/* A Thread with the index's name when Codex gave it none. */
function named(thread, codexHome) {
  if (!thread || typeof thread !== 'object' || (typeof thread.name === 'string' && thread.name.trim())) return thread;
  const name = indexName(codexHome, thread.id);
  return name ? { ...thread, name } : thread;
}

/* Server name -> Map(tool -> { title, invoking, invoked }). */
const mcpTools = new Map();
const MCP_PAGES = 5;
const NAMES_WAIT_MS = 3000;
const words = (v, n = 200) => (typeof v === 'string' && v.trim() ? v.trim().split('\n')[0].slice(0, n) : '');

/* Codex's own page: words it writes in capitals, names it spells its own way, and the small words of a title. */
const CAPITALS = new Set(['GH', 'IA', 'MCP', 'API', 'CI', 'CLI', 'LLM', 'PDF', 'PR', 'RCS', 'UI', 'URL', 'SQL', 'TW', 'GPU', 'CPU']);
const SPELLED = new Map([['openai', 'OpenAI'], ['openaideveloperdocs', 'OpenAI Developer Docs'], ['openapi', 'OpenAPI'], ['github', 'GitHub'], ['imessage', 'iMessage'],
  ['pagerduty', 'PagerDuty'], ['datadog', 'DataDog'], ['sharepoint', 'SharePoint'], ['sqlite', 'SQLite'], ['fastapi', 'FastAPI']]);
const SMALL = new Set(['and', 'or', 'to', 'up', 'with']);
/* A server's name as a title, as Codex's page writes it: `work_plan` and `work-plan` read as "Work Plan". */
function titleOf(name) {
  return String(name || '').replace(/[_-]+/g, ' ').split(/\s+/).filter(Boolean).map((w, i) => {
    const up = w.toUpperCase();
    if (CAPITALS.has(up)) return up;
    if (/s$/i.test(w) && CAPITALS.has(up.slice(0, -1))) return `${up.slice(0, -1)}s`;
    const low = w.toLowerCase();
    if (SPELLED.has(low)) return SPELLED.get(low);
    return i > 0 && SMALL.has(low) ? low : low.slice(0, 1).toUpperCase() + low.slice(1);
  }).join(' ');
}

/* A word as Codex's page writes it in any style: one of its capital words (a plural one with a small s), or a name it
   spells its own way; null for any other. */
function ownWord(w) {
  const up = w.toUpperCase();
  if (CAPITALS.has(up)) return up;
  if (/s$/i.test(w) && CAPITALS.has(up.slice(0, -1))) return `${up.slice(0, -1)}s`;
  return SPELLED.get(w.toLowerCase()) || null;
}
/* A name as a sentence, as Codex's page writes a tool's: `get_totals` reads as "Get totals", `list_gh_prs` as
   "List GH PRs". */
const sentenceOf = (name) => String(name || '').replace(/[_-]+/g, ' ').split(/\s+/).filter(Boolean)
  .map((w, i) => ownWord(w) || (i ? w.toLowerCase() : w.slice(0, 1).toUpperCase() + w.slice(1).toLowerCase())).join(' ');

/* The words of a name as Codex's page splits it to compare names: its runs of letters and digits, in lower case. */
const tokensOf = (s) => String(s || '').toLowerCase().match(/[a-z0-9]+/g) || [];
/*
 * A tool with no title named in words, as Codex's page names one: its name, less the words before it that name the app
 * the call went through (appContext: its connector's id, with and without "connector_", and the app's name, each also
 * followed by "mcp" and "mcp server"), as a sentence; the whole name when nothing else is left. The tool's name is the
 * app's own name for it (appContext.actionName) when the call gives one.
 */
function toolWordsOf(tool, appContext = null) {
  const name = String((appContext && typeof appContext.actionName === 'string' && appContext.actionName.trim()) || tool || '');
  let words = tokensOf(name);
  const id = appContext && appContext.connectorId ? String(appContext.connectorId) : '';
  const heads = [];
  if (id) {
    for (const base of [appContext.appName || id, id, id.replace(/^connector[_-]/i, '')].map(tokensOf).filter((t) => t.length)) {
      if (base[base.length - 1] === 'mcp') heads.push(base, [...base, 'server']);
      else if (base[base.length - 2] === 'mcp' && base[base.length - 1] === 'server') heads.push(base, [...base, 'mcp']);
      else heads.push(base, [...base, 'mcp'], [...base, 'mcp', 'server']);
    }
    heads.sort((a, b) => b.length - a.length);
  }
  for (;;) {
    const head = words.length ? heads.find((h) => h.every((w, i) => words[i] === w)) : null;
    if (!head) break;
    words = words.slice(head.length);
  }
  return sentenceOf(words.length ? words.join(' ') : name);
}

/* What mcpServerStatus/list said of the servers' tools, kept for mcpOf, and the names they give themselves, kept for
   mcpServerTitleOf. */
const serverTitles = new Map();
function learnMcp(servers) {
  for (const x of Array.isArray(servers) ? servers : []) {
    if (!x || !x.name) continue;
    const info = x.serverInfo && typeof x.serverInfo === 'object' ? x.serverInfo : null;
    const own = info ? words(info.title) || words(info.name) : '';
    if (own) serverTitles.set(String(x.name), own.slice(0, 200));
    const tools = new Map();
    for (const [key, t] of Object.entries(x.tools && typeof x.tools === 'object' ? x.tools : {})) {
      if (!t || typeof t !== 'object') continue;
      const name = String(t.name || key);
      const meta = t._meta && typeof t._meta === 'object' ? t._meta : {};
      /* A title that only repeats the tool's name says nothing more. */
      const own = (v) => { const w = words(v); return w && w.toLowerCase() !== name.toLowerCase() ? w : ''; };
      const one = { title: own(t.title) || own(t.annotations && t.annotations.title), invoking: own(meta['openai/toolInvocation/invoking']), invoked: own(meta['openai/toolInvocation/invoked']) };
      if (one.title || one.invoking || one.invoked) tools.set(name, one);
      if (key !== name && tools.has(name)) tools.set(String(key), one);
    }
    /* A server not started yet lists no tools; the titles an earlier listing gave stay. */
    if (tools.size || !mcpTools.has(String(x.name))) mcpTools.set(String(x.name), tools);
  }
}

const mcpServerTitleOf = (server) => serverTitles.get(String(server || '')) || '';

function mcpOf(server, tool, appContext = null) {
  const out = { server: String(server || ''), tool: String(tool || '') };
  out.serverTitle = words(appContext && appContext.appName) || titleOf(out.server);
  const t = (mcpTools.get(out.server) || new Map()).get(out.tool);
  const named = t && t.title ? t.title : toolWordsOf(out.tool, appContext);
  if (named) out.toolTitle = named;
  if (t && t.invoking) out.invoking = t.invoking;
  if (t && t.invoked) out.invoked = t.invoked;
  return out;
}

/* The reading of MCP names under way or last made on each app-server. */
const namesRead = new WeakMap();
function readMcpNames(s, threadId, log = () => {}) {
  if (!s || typeof s.request !== 'function') return Promise.resolve();
  const list = async (tid) => {
    const servers = [];
    let cursor = null;
    for (let i = 0; i < MCP_PAGES; i++) {
      const r = await s.request('mcpServerStatus/list', { limit: 100, detail: 'toolsAndAuthOnly', ...(tid ? { threadId: String(tid) } : {}), ...(cursor ? { cursor } : {}) });
      servers.push(...(r && Array.isArray(r.data) ? r.data : []));
      cursor = r && r.nextCursor;
      if (!cursor) break;
    }
    learnMcp(servers);
  };
  /* A thread the app-server has not loaded has no servers of its own there: the window's are read instead. */
  const p = list(threadId).catch((e) => (threadId && notLoaded(e) ? list('') : Promise.reject(e)))
    .catch((e) => log(`mcpServerStatus/list: ${e.message}`));
  namesRead.set(s, p);
  return p;
}

/* Resolves once the reading under way on app-server `s` is done, or after NAMES_WAIT_MS; at once when there is none. */
function waitMcpNames(s, waitMs = NAMES_WAIT_MS) {
  const p = s && namesRead.get(s);
  if (!p) return Promise.resolve();
  let timer = null;
  return Promise.race([p, new Promise((r) => { timer = setTimeout(r, waitMs); })]).then(() => clearTimeout(timer));
}

function create(api) {
  const log = (line) => api.log(`items: ${line}`);
  /* The threads whose server became ready, read again together a moment later. */
  const again = new Set();
  let timer = null;
  return {
    /* One whose first turn has not started is read with no thread, as Codex's panel lists MCP servers for a new tab, and
       again with its thread once that turn starts (unstarted.js). */
    conversation(conv) {
      if (!unstarted(conv)) { readMcpNames(conv._server, conv.id, log); return {}; }
      readMcpNames(conv._server, '', log);
      if (typeof conv.on === 'function') {
        const off = conv.on((ev) => {
          if (!ev || ev.type !== 'turnStart') return;
          if (typeof off === 'function') off();
          readMcpNames(conv._server, conv.id, log);
        });
      }
      return {};
    },
    onNotification(method, p) {
      if (method !== 'mcpServer/startupStatus/updated' || !p || p.status !== 'ready' || !p.threadId) return;
      again.add(String(p.threadId));
      if (timer) return;
      timer = setTimeout(() => {
        timer = null;
        const ids = [...again];
        again.clear();
        const done = new Set();
        for (const id of ids) {
          const conv = api.open && api.open.get(id);
          const s = conv && conv._server;
          if (!s || done.has(s)) continue;
          done.add(s);
          readMcpNames(s, unstarted(conv) ? '' : id, log);
        }
      }, 200);
    },
    dispose() { if (timer) clearTimeout(timer); timer = null; },
    sessionInfo(info, t) {
      if (!t) return null;
      /* The list is read from the app-server of the channel picked by default. */
      const own = api.ownServers();
      const s = own.find((o) => o.name === api.pick().name) || own[0];
      const home = api.codexHomeOf(s);
      const at = indexTime(home, t.id);
      const out = at ? { namedAt: at } : {};
      if (!(typeof t.name === 'string' && t.name.trim()) && !(info.kind === 'subagent' && t.agentNickname)) {
        const name = indexName(home, t.id);
        if (name) Object.assign(out, { title: name.split('\n')[0].slice(0, 200), named: true });
      }
      return Object.keys(out).length ? out : null;
    },
  };
}

module.exports = { create, commandActionsOf, planUpdatesOf, turnChangesOf, diffTitleOf, shortPath, todosOf, indexName, indexTime, named, mcpOf, mcpServerTitleOf, learnMcp, titleOf,
  sentenceOf, toolWordsOf,
  readMcpNames, waitMcpNames, generatedImageOf, imageFailureOf, MAX_BYTES, IMAGE_URL_MAX };
