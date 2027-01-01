// BSD 3-Clause License
// Copyright (c) 2026-2027, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * One Codex conversation pictured twice in the same window, for test/vscode/chat/run.js: in Codex's own page (the
 * official extension openai.chatgpt, installed into the run's profile at OFFICIAL) and in Agent Tower's Codex page,
 * both in editor tabs of one width.
 *
 * The cases are shared between the steps of STEPS, cx-compare, cx-compare-turns, cx-compare-work-items and
 * cx-compare-work-live, and each step pictures its own cases with run(t, step).
 * Each runs only when AGENT_TOWER_CHAT_UI_STEPS names it: run.js then installs OFFICIAL beside Agent Tower and calls
 * prepare() before the window starts, which writes the cases of every step into the run's CODEX_HOME. A run of every
 * step leaves them out with a note, since they need the official extension from the marketplace.
 *
 * A case is a made-up conversation, written by a module of test/vscode/chat/compare/ (every .js file there; each
 * exports cases({ cwd, now }) returning a list of cases):
 *
 *   { name, rollouts: [{ id, lines }, ...], ready, marks: [{ name, text }, ...], live: [...], checks: [...], note }
 *
 * `name` is lower-case letters, digits and hyphens. `rollouts` are Codex rollout files, with `lines` holding the
 * objects of each JSONL line; the first is the conversation opened, any others are conversations it names (the one it
 * was forked from, say). Each is written twice under CODEX_HOME/sessions: as given for Codex's page, and with every
 * UUID in it changed (towerId()) for Agent Tower's, so that neither app-server holds a conversation the other opens and
 * the two copies share no turn or item id. `ready` is text that the conversation shows once it is drawn, by default the
 * first line of its first user message; each mark names a picture taken once the page is scrolled to the mark's `text`;
 * `live` lists steps to take on each page afterwards, as a user would (live() below); `checks` what Agent Tower's page
 * has to show (checksAt() below). Anything else of the conversation that has to be on disk (an image a message names)
 * the module writes itself under `cwd`, the window's folder; every conversation's cwd should be that folder.
 *
 * AGENT_TOWER_CHAT_CX_COMPARE, a regular expression, takes only the cases whose `<module>/<name>` it matches (the
 * module's file name without .js), e.g. user-side/ or ^user-side/steer.
 *
 * Every turn the app-server sends to a model goes to a stand-in on 127.0.0.1 (startModel()), named in CODEX_HOME's
 * config.toml with requires_openai_auth = false, so that neither page asks anyone to sign in. Pictures and what each
 * page shows as text go to <out>/compare/<module>/<name>/: official.png and tower.png, official-<mark>.png and
 * tower-<mark>.png, and a .txt of each page's visible text beside each picture; <out>/compare/index.json lists them and
 * what is missing.
 *
 * Other steps can use the same parts: openOfficial(t, id), openTower(t, id), scrollToText(t, frame, text),
 * picture(t, file), close(t).
 *
 * Each step closes the tabs it opened however it ends: Agent Tower's by the ids they are named by (lib/own-tabs.js),
 * Codex's own by their scheme (closeOfficial).
 */
const fs = require('fs');
const http = require('http');
const path = require('path');
const shotPlace = require('./shot-place');
const pixels = require('../../lib/pixels');
const { until } = require('./window');
const { ownTabsClosed } = require('./own-tabs');
const officialPackage = require('./official-package');

const ROOT = path.join(__dirname, '..', '..', '..', '..');
const CASES = path.join(ROOT, 'test', 'vscode', 'chat', 'compare');
const STEP = 'cx-compare';
/*
 * The steps the cases are cut into, so that a run spread over machines takes them side by side, each by the case it
 * starts at (`<module>/<name>`, '' for the first case): a step takes the cases from its first up to the next step's, in
 * the order casesOf() gives them, so a run of every step pictures them in the same order as one step would.
 * cx-compare the conversations as written up to the user's own messages (drop, focus-fold, jumps, row-fold, and
 * user-side from a one-line message to a hook that blocked one), cx-compare-turns the rest of user-side (notices,
 * handoffs, compaction, a turn's ends and its session's errors, review, a model change, forks), cx-compare-work-items
 * the work items of finished turns, and cx-compare-work-live those only a running turn shows (work-items' live-…
 * cases, each with a turn on the model stand-in).
 */
const STEPS = Object.freeze({
  [STEP]: '',
  'cx-compare-turns': 'user-side/tower-notice',
  'cx-compare-work-items': 'work-items/warm-up',
  'cx-compare-work-live': 'work-items/live-approval-command',
});
/* How long a picture waits for a page that keeps changing as it is pictured (a live step's { moving: true }) to hold
   still, before it is taken as it stands. */
const MOVING_MS = 3000;
/* The official Codex extension the comparisons run against; AGENT_TOWER_CHAT_CODEX_OFFICIAL names another (an
   id@version, or a .vsix); without it, lib/official-package.js pick() uses the package for this version that sits
   beside the repository. */
const OFFICIAL = 'openai.chatgpt@26.1215.22330';
const EDITOR = '#workbench\\.parts\\.editor';
const MODEL = 'gpt-5.5';
const PROVIDER = 'compare';
/* How long a page may take to draw a conversation. */
const OPEN_MS = 90000;

const official = () => officialPackage.pick(OFFICIAL, 'AGENT_TOWER_CHAT_CODEX_OFFICIAL');
/* Whether this run takes any of the steps. */
const wanted = (picked) => !!picked && Object.keys(STEPS).some((p) => picked.has(p));

/* Every UUID in a rollout's text, whether of the conversation, a turn or an item. Agent Tower's copy has each of them
   changed by towerId(), so that the two copies share no id. */
const UUID = /[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}/gi;
/* The id of a conversation's copy for Agent Tower's page: its last group's first two digits made "ee". */
function towerId(id) {
  const m = /^([0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-)([0-9a-f]{2})([0-9a-f]{10})$/i.exec(String(id));
  if (!m || m[2].toLowerCase() === 'ee') throw new Error(`a case's conversation id must be a UUID whose last group does not start with "ee": ${id}`);
  return `${m[1]}ee${m[3]}`;
}

/* Every case of the modules in CASES, with its module's name, that AGENT_TOWER_CHAT_CX_COMPARE matches by
   `<module>/<name>`. Two modules may not give the same conversation id: the one written last would take the other's
   place in both pages, which would then never show what the other module's case waits for. (Cases of one module may
   share one.) Given `steps` (STEPS, or a table like it), each case also gets the `step` that takes it, by the order of
   every case, those AGENT_TOWER_CHAT_CX_COMPARE leaves out too; a step whose first case is not there, or comes before
   the one of a step listed earlier, is refused, since the steps around it would take its cases. */
function casesOf({ cwd, now, dir = CASES, steps = null }) {
  const only = process.env.AGENT_TOWER_CHAT_CX_COMPARE ? new RegExp(process.env.AGENT_TOWER_CHAT_CX_COMPARE) : null;
  const out = [];
  const ids = new Map();
  const starts = steps ? Object.entries(steps) : [];
  const every = new Set();
  let at = 0;
  for (const file of fs.readdirSync(dir).filter((f) => f.endsWith('.js')).sort()) {
    const mod = file.slice(0, -3);
    for (const c of require(path.join(dir, file)).cases({ cwd, now })) {
      if (!/^[a-z0-9]+(-[a-z0-9]+)*$/.test(c.name)) throw new Error(`${file}: case name ${JSON.stringify(c.name)} is not lower-case and hyphenated`);
      for (const r of c.rollouts || []) {
        const was = ids.get(String(r.id).toLowerCase());
        if (was && was.split('/')[0] !== mod) throw new Error(`${mod}/${c.name}: its conversation ${r.id} is also ${was}'s; give each module its own conversation ids`);
        if (!was) ids.set(String(r.id).toLowerCase(), `${mod}/${c.name}`);
      }
      const key = `${mod}/${c.name}`;
      every.add(key);
      const from = starts.findIndex(([, first], i) => i > 0 && first === key);
      if (from >= 0 && from < at) throw new Error(`the step ${starts[at][0]} starts at ${starts[at][1]}, before ${key}, the first case of ${starts[from][0]}, a step listed before it`);
      if (from >= 0) at = from;
      if (only && !only.test(key)) continue;
      out.push({ ...c, module: mod, key, ...(steps ? { step: starts[at][0] } : {}) });
    }
  }
  const missing = starts.filter(([, first], i) => i > 0 && !every.has(first));
  if (missing.length) throw new Error(`the first case of ${missing.map(([s, f]) => `${s} (${f})`).join(', ')} is not among the cases`);
  return out;
}

/* The first line of the first user message. */
function firstUserText(lines) {
  const ev = lines.find((l) => l.type === 'event_msg' && l.payload && l.payload.type === 'user_message');
  return ev ? String(ev.payload.message || '').split('\n')[0] : '';
}

/* Writes `lines` as the rollout of `id` under `home`, dated by its first line. */
function writeRollout(home, id, lines) {
  const first = lines[0] && lines[0].timestamp ? new Date(lines[0].timestamp) : new Date();
  const day = path.join(home, 'sessions', String(first.getUTCFullYear()), String(first.getUTCMonth() + 1).padStart(2, '0'), String(first.getUTCDate()).padStart(2, '0'));
  fs.mkdirSync(day, { recursive: true });
  const stamp = first.toISOString().slice(0, 19).replace(/:/g, '-');
  const file = path.join(day, `rollout-${stamp}-${id}.jsonl`);
  fs.writeFileSync(file, lines.map((l) => JSON.stringify(l)).join('\n') + '\n');
  fs.utimesSync(file, first, first);
  return file;
}

/*
 * A stand-in for the model behind Codex: POST .../responses is answered with a streamed reply, after hold() until
 * release(). Each request takes the first entry of state.queue that fits it (below), else `state.reply(body)`: a string
 * is the reply's text (by default "Done."); { status, body, headers } is an HTTP answer of that status with that JSON
 * body (an error of the API, such as 429 with a usage limit, 401 or 400); { cut: true } starts the stream and drops the
 * connection; { items: [...] } streams those output items of the Responses API (a message, or a function of the
 * request's JSON text that returns them, for a call that uses an earlier call's result: a reasoning item with its
 * summary, a function_call or custom_tool_call, a web_search_call), `gapMs` apart when given, a message's and a
 * reasoning summary's text then sent in pieces, so that a picture can catch them arriving. An entry marked `child`
 * answers only a sub-agent's request (one from a conversation other than the first that asked since the queue was
 * filled), and an entry not so marked only the first conversation's; a request of a conversation in `state.others`
 * (those of the other cases, while a case's steps run) takes none. Only a request of a turn, one that gives the model
 * tools, takes an entry; any other (one asking for a conversation's title, say) gets the reply. Each request is kept in
 * `seen` with the conversation it was for, whether it gave tools and what it took, which index.json lists as `model`,
 * marked `dropped` when the client closed its connection before it was answered, as the codex program does with the
 * request it waits on when its turn is stopped; dropped() counts those. { write(res, sse, { id, body }) } answers the
 * request itself, with sse(type, payload) writing one event; { hold: true } keeps that one request waiting until
 * release(), then answers it with the next. Anything else gets 404, so that Codex goes without a model list.
 */
function startModel() {
  let held = null;
  const waiting = [];
  const seen = [];
  const state = { reply: () => 'Done.', queue: [], first: '', others: null };
  const sse = (res, type, payload) => res.write(`event: ${type}\ndata: ${JSON.stringify({ type, ...payload })}\n\n`);
  /* The conversation a request is for, from the metadata Codex sends with it. */
  const threadOf = (body) => {
    try {
      const meta = JSON.parse(body).client_metadata || {};
      return String(meta.thread_id || meta.session_id || JSON.parse(meta['x-codex-turn-metadata'] || '{}').thread_id || '');
    } catch (_) { return ''; }
  };
  /* Where a request gives the model tools: at the top, or in an additional_tools item of its input. */
  const turnOf = (body) => {
    try {
      const b = JSON.parse(body);
      return (Array.isArray(b.tools) && b.tools.length > 0) || (Array.isArray(b.input) && b.input.some((x) => x && x.type === 'additional_tools'));
    } catch (_) { return false; }
  };
  const take = (body) => {
    const thread = threadOf(body);
    const last = seen[seen.length - 1];
    if (last) Object.assign(last, { thread, turn: turnOf(body) });
    if (!state.queue.length) { state.first = ''; return null; }
    if (!turnOf(body)) return null;
    /* A request of another case's conversation (`state.others`), one that went on by itself after its case was
       pictured, as a question Codex answers for nobody after a while, takes no entry: they are for the conversation
       the case sent its message to and for that conversation's sub-agents. */
    if (thread && state.others instanceof Set && state.others.has(thread.toLowerCase())) { if (last) last.took = "none: another case's conversation"; return null; }
    if (!state.first) state.first = thread;
    const child = !!thread && thread !== state.first;
    const at = state.queue.findIndex((q) => !!(q && typeof q === 'object' && q.child) === child);
    const got = at < 0 ? null : state.queue.splice(at, 1)[0];
    if (last && got) last.took = got.child ? 'child entry' : 'entry';
    return got;
  };
  const stream = async (res, id, next, body) => {
    const gap = Number(next.gapMs) || 0;
    const pause = () => (gap ? new Promise((r) => setTimeout(r, gap)) : null);
    const pieces = (text) => (gap ? String(text).match(/[\s\S]{1,24}/g) || [''] : [String(text)]);
    res.writeHead(200, { 'Content-Type': 'text/event-stream', 'Cache-Control': 'no-cache', Connection: 'keep-alive' });
    sse(res, 'response.created', { response: { id } });
    let i = 0;
    for (const given of typeof next.items === 'function' ? next.items(body) : next.items) {
      const it = { id: `${given.type}_${seen.length}_${i}`, ...given };
      if (it.type === 'message') {
        sse(res, 'response.output_item.added', { output_index: i, item: { ...it, content: [] } });
        for (const piece of pieces(it.content.map((c) => c.text).join(''))) { sse(res, 'response.output_text.delta', { item_id: it.id, output_index: i, content_index: 0, delta: piece }); await pause(); }
      } else if (it.type === 'reasoning') {
        sse(res, 'response.output_item.added', { output_index: i, item: { ...it, summary: [] } });
        for (const [k, part] of (it.summary || []).entries()) {
          sse(res, 'response.reasoning_summary_part.added', { item_id: it.id, output_index: i, summary_index: k, part: { type: 'summary_text', text: '' } });
          for (const piece of pieces(part.text)) { sse(res, 'response.reasoning_summary_text.delta', { item_id: it.id, output_index: i, summary_index: k, delta: piece }); await pause(); }
        }
      } else sse(res, 'response.output_item.added', { output_index: i, item: it });
      sse(res, 'response.output_item.done', { output_index: i, item: it });
      i++;
      await pause();
    }
    const input = next.inputTokens || 1200;
    sse(res, 'response.completed', { response: { id, usage: { input_tokens: input, input_tokens_details: { cached_tokens: 0 }, output_tokens: 20,
      output_tokens_details: { reasoning_tokens: 0 }, total_tokens: input + 20 } } });
    res.end();
  };
  const answer = (res, body) => {
    const id = `resp_${seen.length}`;
    const next = take(body) || state.reply(body);
    if (next && typeof next === 'object' && next.hold === true) { waiting.push(() => answer(res, body)); return; }
    if (next && typeof next === 'object' && next.items) { stream(res, id, next, body).catch(() => res.end()); return; }
    if (next && typeof next === 'object' && next.status) {
      res.writeHead(next.status, { 'Content-Type': 'application/json', ...(next.headers || {}) });
      res.end(JSON.stringify(next.body || { error: { message: `status ${next.status}` } }));
      return;
    }
    if (next && typeof next === 'object' && typeof next.write === 'function') {
      next.write(res, (type, payload) => sse(res, type, payload), { id, body });
      return;
    }
    if (next && typeof next === 'object' && next.cut) {
      res.writeHead(200, { 'Content-Type': 'text/event-stream', 'Cache-Control': 'no-cache', Connection: 'keep-alive' });
      sse(res, 'response.created', { response: { id } });
      res.cutHere = true;
      res.socket.destroy();
      return;
    }
    const text = String(next && typeof next === 'object' ? next.text : next);
    const message = { type: 'message', id: `msg_${seen.length}`, role: 'assistant', status: 'completed', content: [{ type: 'output_text', text, annotations: [] }] };
    res.writeHead(200, { 'Content-Type': 'text/event-stream', 'Cache-Control': 'no-cache', Connection: 'keep-alive' });
    sse(res, 'response.created', { response: { id } });
    sse(res, 'response.output_item.added', { output_index: 0, item: { ...message, content: [] } });
    sse(res, 'response.output_text.delta', { output_index: 0, content_index: 0, item_id: message.id, delta: text });
    sse(res, 'response.output_item.done', { output_index: 0, item: message });
    sse(res, 'response.completed', { response: { id, usage: { input_tokens: 1200, input_tokens_details: { cached_tokens: 0 }, output_tokens: 20,
      output_tokens_details: { reasoning_tokens: 0 }, total_tokens: 1220 } } });
    res.end();
  };
  const server = http.createServer((req, res) => {
    let body = '';
    req.on('data', (c) => { body += c; });
    req.on('end', () => {
      const one = { method: req.method, url: req.url, bytes: body.length };
      seen.push(one);
      res.on('close', () => { if (!res.writableEnded && !res.cutHere) one.dropped = true; });
      if (req.method !== 'POST' || !/\/responses$/.test(req.url.replace(/\?.*/, ''))) {
        res.writeHead(404, { 'Content-Type': 'application/json' });
        res.end('{"error":{"message":"not served here"}}');
        return;
      }
      if (held) waiting.push(() => answer(res, body)); else answer(res, body);
    });
  });
  return new Promise((resolve) => server.listen(0, '127.0.0.1', () => {
    server.unref();
    resolve({ url: `http://127.0.0.1:${server.address().port}/v1`, seen, state,
      hold: () => { held = true; }, release: () => { held = null; while (waiting.length) waiting.shift()(); },
      turns: () => seen.filter((s) => s.method === 'POST' && /\/responses/.test(s.url)).length, dropped: () => seen.filter((s) => s.dropped).length,
      close: () => server.close() });
  }));
}

/*
 * CODEX_HOME's config.toml, with the model stand-in at `url` as its provider. A config.toml already there (from a
 * corpus) keeps its other settings. Its model, provider and effort at the top, any table for this provider, any
 * analytics table and the two keys this function turns off are replaced by the values written here.
 */
function writeConfig(file, url) {
  let kept = '';
  try { kept = fs.readFileSync(file, 'utf8'); } catch (_) { /* none yet */ }
  const lines = kept.split('\n');
  const firstTable = lines.findIndex((l) => /^\s*\[/.test(l));
  const top = (firstTable < 0 ? lines : lines.slice(0, firstTable)).filter((l) => !/^\s*(model|model_provider|model_reasoning_effort)\s*=/.test(l));
  /* Turn off what Codex would send off the machine: metrics, and the sync of the plugin directory from GitHub. An
     existing [otel] or [features] table keeps its other keys. */
  const own = { otel: 'metrics_exporter = "none"', features: 'plugins = false' };
  const seen = new Set();
  const tables = (firstTable < 0 ? [] : lines.slice(firstTable).join('\n').split(/\n(?=\s*\[)/))
    .filter((t) => !new RegExp(`^\\s*\\[(model_providers\\.${PROVIDER}|analytics)\\]`).test(t))
    .map((t) => {
      const name = (/^\s*\[([^\]]+)\]/.exec(t) || [])[1];
      if (!Object.prototype.hasOwnProperty.call(own, name)) return t;
      seen.add(name);
      const [head, ...rest] = t.split('\n');
      const key = own[name].split(' ')[0];
      return [head, own[name], ...rest.filter((l) => !new RegExp(`^\\s*${key}\\s*=`).test(l))].join('\n');
    });
  for (const name of Object.keys(own)) if (!seen.has(name)) tables.push(`[${name}]\n${own[name]}`);
  fs.writeFileSync(file, [
    `model = "${MODEL}"`, `model_provider = "${PROVIDER}"`, 'model_reasoning_effort = "medium"', ...top.filter((l) => l.trim()), '',
    `[model_providers.${PROVIDER}]`, 'name = "Made-up model for the comparisons"', `base_url = "${url}"`, 'wire_api = "responses"',
    'requires_openai_auth = false', '', '[analytics]', 'enabled = false', '', ...tables.map((t) => t.trim()).filter(Boolean).flatMap((t) => [t, ''])].join('\n'));
}

/*
 * Merges each table that appears more than once in TOML file `file` into one: the keys of a later one join the first,
 * and where both set a key the later value wins. A module's table (such as its own [features]) then sits with the one
 * the comparison wrote, since Codex refuses a file with the same table in it twice.
 */
function joinTables(file) {
  const lines = fs.readFileSync(file, 'utf8').split('\n');
  const firstTable = lines.findIndex((l) => /^\s*\[/.test(l));
  if (firstTable < 0) return;
  const top = lines.slice(0, firstTable);
  const tables = [];
  const byHead = new Map();
  let cur = null;
  for (const l of lines.slice(firstTable)) {
    const head = /^\s*\[([^\]]+)\]\s*$/.exec(l);
    if (head) {
      cur = byHead.get(head[1]);
      if (!cur) { cur = { head: l.trim(), keys: [] }; byHead.set(head[1], cur); tables.push(cur); }
      continue;
    }
    if (!l.trim()) continue;
    const key = (/^\s*([A-Za-z0-9_."-]+)\s*=/.exec(l) || [])[1];
    const at = key ? cur.keys.findIndex((k) => (/^\s*([A-Za-z0-9_."-]+)\s*=/.exec(k) || [])[1] === key) : -1;
    if (at >= 0) cur.keys[at] = l; else cur.keys.push(l);
  }
  fs.writeFileSync(file, [...top, ...tables.flatMap((t) => [t.head, ...t.keys, ''])].join('\n'));
}

/*
 * Before the window starts, sets up the model stand-in, a config.toml in CODEX_HOME that names it, and both copies of
 * every case.
 */
async function prepare({ codexHome, folder, now = Date.now() }) {
  const model = await startModel();
  fs.mkdirSync(codexHome, { recursive: true });
  writeConfig(path.join(codexHome, 'config.toml'), model.url);
  const cases = casesOf({ cwd: folder, now, steps: STEPS });
  /* What a module adds to config.toml, such as an MCP server its cases call. */
  const extra = [...new Set(cases.map((c) => c.module))].map((m) => require(path.join(CASES, `${m}.js`)))
    .filter((m) => typeof m.config === 'function').map((m) => m.config({ cwd: folder }));
  if (extra.length) fs.appendFileSync(path.join(codexHome, 'config.toml'), `${extra.join('\n')}\n`);
  joinTables(path.join(codexHome, 'config.toml'));
  /* test/vscode/lib/codex-net-guard.js turns the metrics exporter and the plugins feature off where they are not set,
     below the tables a module may have added: otherwise a codex start fetches the curated plugins from GitHub. */
  require(path.join(ROOT, 'test', 'vscode', 'lib', 'codex-net-guard.js')).writeLocalConfig(codexHome);
  for (const c of cases) {
    c.officialId = c.rollouts[0].id;
    c.towerId = towerId(c.rollouts[0].id);
    c.ready = c.ready || firstUserText(c.rollouts[0].lines);
    for (const r of c.rollouts) {
      /* Codex lists only the conversations of the provider it runs with. */
      for (const l of r.lines) if (l.type === 'session_meta' && l.payload) l.payload.model_provider = PROVIDER;
      writeRollout(codexHome, r.id, r.lines);
      writeRollout(codexHome, towerId(r.id), JSON.parse(JSON.stringify(r.lines).replace(UUID, (u) => towerId(u))));
    }
  }
  console.log(`  note  cx-compare: ${cases.length} case(s) written to ${codexHome} for ${official()}; the model stand-in at ${model.url}`);
  return { cases, model, stop: () => model.close() };
}

/*
 * In a page frame: the words of `which` ('log', Agent Tower's #log; 'queued', its queue, which a Codex page lists over
 * the message box; else the page's body) as innerText gives them, with
 * every row of Agent Tower's log laid out. That page skips laying out the rows of its log out of sight
 * (chat/media/chat.css, content-visibility: auto on #log's children), and the browser leaves a skipped row's words out
 * of innerText, so the words read as the page stands would be those of the rows near its view alone, while the user
 * finds every row by scrolling. For this one read a sheet adopted by the page (document.adoptedStyleSheets, which the
 * page's content security policy allows) lays the rows out, and it is gone again before the page next paints. A fold
 * or a hidden part of a row stays out of the words, as innerText leaves it out. Codex's own page has no #log, and its
 * words are read as the page stands.
 */
const PAGE_TEXT = (which) => {
  const el = which === 'log' || which === 'queued' ? document.getElementById(which) : document.body;
  if (!el) return '';
  const rows = new CSSStyleSheet();
  rows.replaceSync('#log > * { content-visibility: visible !important; }');
  document.adoptedStyleSheets = [...document.adoptedStyleSheets, rows];
  try { return String(el.innerText || ''); } finally { document.adoptedStyleSheets = document.adoptedStyleSheets.filter((x) => x !== rows); }
};
/* A page frame's words, as PAGE_TEXT reads them. */
const textOf = (frame, which = 'body') => frame.evaluate(PAGE_TEXT, which);

/* The length of a page frame's text and the heights of its scrollers, so that a page still drawing can be told from
   one at rest. */
const restOf = (frame) => frame.evaluate(() => {
  const scrollers = [...document.querySelectorAll('*')].filter((e) => e.scrollHeight > e.clientHeight + 4);
  return `${(document.body && document.body.innerText || '').length}:${scrollers.map((e) => e.scrollHeight).join(',')}`;
}).catch(() => '');
/* Resolves once `frame` reads the same three times in a row, a quarter of a second apart, or after `ms`. */
async function settled(frame, ms = 15000) {
  let last = null, same = 0;
  return until(async () => {
    const now = await restOf(frame);
    same = now === last ? same + 1 : 0;
    last = now;
    return same >= 2;
  }, ms, 250);
}

/* Codex's own page, once it is on screen and its timeline shows `ready`. */
async function officialFrame(page, ready, ms = OPEN_MS) {
  return until(async () => {
    for (const f of page.frames()) {
      const outer = f.parentFrame();
      if (!outer || !/[?&]extensionId=openai\.chatgpt(&|$)/.test(outer.url())) continue;
      try {
        const el = await outer.frameElement();
        if (!el || !(await el.isVisible())) continue;
        if (await f.evaluate(SHOWN, ready)) return f;
      } catch (_) { /* a frame going away */ }
    }
    return null;
  }, ms, 500);
}

/* In Codex's own page: whether an element of its timeline holds `want`, on top at its own place in the window, or
   scrolled out of the timeline's view above or below it (the page opens a conversation at its end). The title in the
   page's header does not count, nor does text the page keeps hidden, such as a route it is leaving or a copy it
   measures. */
const SHOWN = (want) => {
  const log = document.querySelector('[data-app-action-timeline-scroll]');
  if (!log) return false;
  const view = log.getBoundingClientRect();
  const w = document.createTreeWalker(log, NodeFilter.SHOW_TEXT);
  for (let n = w.nextNode(); n; n = w.nextNode()) {
    if (!n.nodeValue.includes(want) || !n.parentElement) continue;
    if (getComputedStyle(n.parentElement).visibility === 'hidden') continue;
    for (const r of n.parentElement.getClientRects()) {
      if (r.width < 1 || r.height < 1) continue;
      if (r.bottom <= view.top || r.top >= view.bottom) return true;
      const x = r.left + Math.min(r.width / 2, 8), y = r.top + r.height / 2;
      if (x < 0 || y < 0 || x > innerWidth || y > innerHeight) continue;
      const top = document.elementFromPoint(x, y);
      if (top && (top === n.parentElement || n.parentElement.contains(top) || top.contains(n.parentElement))) return true;
    }
  }
  return false;
};

async function towerFrame(page, id, ready, ms = OPEN_MS) {
  return until(async () => {
    for (const f of page.frames()) {
      try {
        if (!(await f.$(`body[data-conversation=${JSON.stringify(String(id))}] #log`))) continue;
        const outer = f.parentFrame();
        const el = outer ? await outer.frameElement() : null;
        if (el && !(await el.isVisible())) continue;
        if ((await textOf(f, 'log')).includes(ready)) return f;
      } catch (_) { /* a frame going away */ }
    }
    return null;
  }, ms, 500);
}

/* Closes every editor and leaves one editor group, so that each page is drawn alone, as wide as the editor area. */
const close = (t) => t.call('await vscode.commands.executeCommand("notifications.clearAll"); await vscode.commands.executeCommand("workbench.action.closeAllEditors"); await vscode.commands.executeCommand("workbench.action.editorLayoutSingle"); return true;').catch(() => false);

/* In a frame of Codex's own page: whether its app came up. */
const CAME_UP = () => !!document.querySelector('[data-app-action-timeline-scroll]')
  && !(/Something went wrong/.test(document.body.innerText) && [...document.querySelectorAll('button')].some((b) => b.innerText.trim() === 'Go to Home'));
async function officialUp(page) {
  for (const f of page.frames()) {
    const outer = f.parentFrame();
    if (!outer || !/[?&]extensionId=openai\.chatgpt(&|$)/.test(outer.url())) continue;
    try {
      const el = await outer.frameElement();
      if (el && (await el.isVisible()) && (await f.evaluate(CAME_UP))) return true;
    } catch (_) { /* a frame going away */ }
  }
  return false;
}

/* Opens conversation `id` in a tab of Codex's own page, by the route Codex restores its tabs from. A page whose app
   did not come up within OPEN_MS is opened once more: in a slow virtual machine Codex's page now and then fails to load
   its own scripts (the log says the renderer did not become ready, or the error screen names one of Codex's modules
   that could not be fetched), and the next page it opens loads them. A page that comes up without the conversation is
   not opened again. */
async function openOfficial(t, id, ready) {
  const open = async () => {
    await close(t);
    await t.call('const uri = vscode.Uri.from({ scheme: "openai-codex", authority: "route", path: "/local/" + arg }); await vscode.commands.executeCommand("vscode.openWith", uri, "chatgpt.conversationEditor", vscode.ViewColumn.One); return true;', id).catch(() => false);
  };
  await open();
  let f = await officialFrame(t.page, ready);
  if (!f && !(await officialUp(t.page))) {
    console.log(`  note  ${STEP}: Codex's own page did not come up for ${id} within ${OPEN_MS / 1000} s; it is opened once more`);
    await open();
    f = await officialFrame(t.page, ready);
  }
  if (f) { await dismissDialogs(t.page); await settled(f); }
  return f;
}

async function openTower(t, id, ready) {
  await close(t);
  await t.call('return vscode.commands.executeCommand("agentTower.chat.openConversation", arg);', id).catch(() => false);
  const f = await towerFrame(t.page, id, ready);
  if (f) { await dismissDialogs(t.page); await settled(f); }
  return f;
}

/* In the page: marks the log (the one Codex's own page names as its timeline, Agent Tower's #log, else the tallest
   scroller) with data-cx-compare-log and the element drawn that holds `want` with data-cx-compare-hit. Only text in the
   log or another scroller counts. */
const LOOK = (want) => {
  const scrolls = (e) => e.scrollHeight > e.clientHeight + 20 && /(auto|scroll|overlay)/.test(getComputedStyle(e).overflowY);
  const log = document.querySelector('[data-app-action-timeline-scroll]') || document.getElementById('log')
    || [...document.querySelectorAll('*')].filter(scrolls).sort((a, b) => b.clientHeight - a.clientHeight)[0];
  for (const e of document.querySelectorAll('[data-cx-compare-log], [data-cx-compare-hit]')) { e.removeAttribute('data-cx-compare-log'); e.removeAttribute('data-cx-compare-hit'); }
  if (log) log.setAttribute('data-cx-compare-log', '');
  let hit = null;
  const w = document.createTreeWalker(document.body, NodeFilter.SHOW_TEXT);
  for (let n = w.nextNode(); n && !hit; n = w.nextNode()) {
    if (!n.nodeValue.includes(want)) continue;
    const el = n.parentElement;
    if (!el || !el.getClientRects().length) continue;
    if (log && log.contains(el)) { hit = el; break; }
    for (let e = el; e && e !== document.body; e = e.parentElement) if (scrolls(e)) { hit = el; break; }
  }
  if (hit) hit.setAttribute('data-cx-compare-hit', '');
  return { log: !!log, hit: !!hit, height: log ? log.scrollHeight : 0, top: log ? log.scrollTop : 0, max: log ? log.scrollHeight - log.clientHeight : 0 };
};

/*
 * Scrolls `frame` until an element of its log holds `text`, and puts that element in the middle of the log, with the
 * mouse wheel over the log, as the user scrolls. A page that keeps only its latest turns and loads older ones as its
 * log nears the top (Codex's own page and Agent Tower's Codex page) is scrolled up until the text appears or the log
 * stops growing and moving for two seconds; a page that draws only the rows near the view is then scrolled down from
 * the top, most of the log's height at a time.
 */
async function scrollToText(t, frame, text) {
  const look = () => frame.evaluate(LOOK, text).catch(() => ({ log: false, hit: false }));
  let at = await look();
  if (!at.log) return false;
  const box = await frame.$('[data-cx-compare-log]').then((h) => h && h.boundingBox()).catch(() => null);
  if (!box) return false;
  await t.page.mouse.move(box.x + box.width / 2, box.y + Math.min(box.height / 2, 200));
  const step = Math.max(200, Math.round(box.height * 0.7));
  for (let i = 0; !at.hit && i < 200; i++) {
    const before = at;
    await t.page.mouse.wheel(0, -step * 3);
    at = await until(async () => { const now = await look(); return now.hit || now.height !== before.height || now.top !== before.top ? now : null; }, 2000, 150) || await look();
    if (!at.hit && at.height === before.height && at.top === before.top) break;
  }
  for (let i = 0; !at.hit && i < 400; i++) {
    const before = at;
    await t.page.mouse.wheel(0, step);
    at = await until(async () => { const now = await look(); return now.hit || now.top !== before.top ? now : null; }, 2000, 150) || await look();
    if (!at.hit && at.top === before.top) break;
  }
  if (!at.hit) return false;
  await frame.evaluate(() => { const e = document.querySelector('[data-cx-compare-hit]'); if (e) e.scrollIntoView({ block: 'center' }); }).catch(() => {});
  await settled(frame, 5000);
  return true;
}

/* Closes a dialog VS Code draws over the window with its Cancel, Close or Not now, else Escape: Agent Tower's question
   whether to trust the work plan hooks it installs in Codex, say, which would sit over both pages in every picture. */
async function dismissDialogs(page) {
  let n = 0;
  for (let i = 0; i < 3; i++) {
    const box = page.locator('.monaco-dialog-box').first();
    if (!(await box.isVisible().catch(() => false))) break;
    const text = (await box.innerText().catch(() => '')).replace(/\s+/g, ' ').slice(0, 200);
    const cancel = box.locator('.dialog-buttons a.monaco-button, .dialog-buttons .monaco-button', { hasText: /^(Cancel|Close|Not now)$/ }).first();
    if (await cancel.isVisible().catch(() => false)) await cancel.click().catch(() => {});
    else await page.keyboard.press('Escape').catch(() => {});
    await until(async () => !(await box.isVisible().catch(() => false)), 5000, 200);
    console.log(`  note  cx-compare: closed the dialog "${text}"`);
    n++;
  }
  return n;
}

/* Whether the part `box` of decoded picture `img` below its tab bar is one colour: every fourth pixel of every fourth
   row within 2 of the first in each of red, green and blue. */
function blank(img, box) {
  const x0 = Math.max(0, Math.floor(box.x)), y0 = Math.max(0, Math.floor(box.y + 40)), x1 = Math.min(img.width, Math.floor(box.x + box.width)), y1 = Math.min(img.height, Math.floor(box.y + box.height - 10));
  if (x1 <= x0 || y1 <= y0) return false;
  const at = (x, y) => (y * img.width + x) * 4;
  const f = at(x0, y0);
  for (let y = y0; y < y1; y += 4) {
    for (let x = x0; x < x1; x += 4) {
      const i = at(x, y);
      for (let c = 0; c < 3; c++) if (Math.abs(img.data[i + c] - img.data[f + c]) > 2) return false;
    }
  }
  return true;
}

/* The pixels inside `box` of decoded picture `img`, as one Buffer, with the pixels of each box in `holes` set to
   zero. */
function areaOf(img, box, holes = []) {
  const x0 = Math.max(0, Math.floor(box.x)), y0 = Math.max(0, Math.floor(box.y)), x1 = Math.min(img.width, Math.floor(box.x + box.width)), y1 = Math.min(img.height, Math.floor(box.y + box.height));
  const rows = [];
  for (let y = y0; y < y1; y++) rows.push(img.data.subarray((y * img.width + x0) * 4, (y * img.width + x1) * 4));
  const out = Buffer.concat(rows);
  const w = Math.max(0, x1 - x0);
  for (const h of holes) {
    const hx0 = Math.max(x0, Math.floor(h.x)), hy0 = Math.max(y0, Math.floor(h.y));
    const hx1 = Math.min(x1, Math.ceil(h.x + h.width)), hy1 = Math.min(y1, Math.ceil(h.y + h.height));
    for (let y = hy0; y < hy1 && hx1 > hx0; y++) out.fill(0, ((y - y0) * w + hx0 - x0) * 4, ((y - y0) * w + hx1 - x0) * 4);
  }
  return out;
}

/* The smallest box round the pixels that differ within `box` between decoded pictures `a` and `b`, those in the boxes
   `holes` left out, or null. */
function differ(a, b, box, holes = []) {
  const x0 = Math.max(0, Math.floor(box.x)), y0 = Math.max(0, Math.floor(box.y));
  const x1 = Math.min(a.width, b.width, Math.floor(box.x + box.width)), y1 = Math.min(a.height, b.height, Math.floor(box.y + box.height));
  let l = Infinity, t = Infinity, r = -1, d = -1;
  for (let y = y0; y < y1; y++) {
    for (let x = x0; x < x1; x++) {
      const i = (y * a.width + x) * 4, j = (y * b.width + x) * 4;
      if (a.data[i] === b.data[j] && a.data[i + 1] === b.data[j + 1] && a.data[i + 2] === b.data[j + 2]) continue;
      if (holes.some((h) => x >= h.x && x < h.x + h.width && y >= h.y && y < h.y + h.height)) continue;
      l = Math.min(l, x); r = Math.max(r, x); t = Math.min(t, y); d = y;
    }
  }
  return r < 0 ? null : { x: l, y: t, width: r - l + 1, height: d - t + 1 };
}

/*
 * Run in a page: the boxes ({ x, y, width, height, what }) of elements running an endless animation, as a spinner
 * turns, a running call's dot pulses or a shimmer crosses the words of a turn in progress. An animation of an
 * element's ::before or ::after placed absolutely in it at a size in pixels is the box of that alone, the element's box
 * otherwise. An animation that ends (a row fading in, a fold opening) is not one of them: the picture waits for it.
 */
const MOVING = () => {
  const out = [];
  const done = [];
  for (const a of typeof document.getAnimations === 'function' ? document.getAnimations() : []) {
    const e = a.effect && a.effect.target;
    const pseudo = (a.effect && a.effect.pseudoElement) || '';
    const timing = a.effect && typeof a.effect.getComputedTiming === 'function' ? a.effect.getComputedTiming() : null;
    if (a.playState !== 'running' || !timing || timing.endTime !== Infinity) continue;
    if (!e || typeof e.getBoundingClientRect !== 'function' || !e.getClientRects().length) continue;
    if (done.some(([x, p]) => x === e && p === pseudo)) continue;
    done.push([e, pseudo]);
    const r = e.getBoundingClientRect();
    let box = { x: r.left, y: r.top, width: r.width, height: r.height };
    if (pseudo) {
      const cs = getComputedStyle(e, pseudo);
      const [l, t, w, h] = [cs.left, cs.top, cs.width, cs.height].map((v) => (/^-?[\d.]+px$/.test(v) ? parseFloat(v) : NaN));
      if (cs.position === 'absolute' && getComputedStyle(e).position !== 'static' && [l, t, w, h].every(Number.isFinite)) {
        box = { x: r.left + e.clientLeft + l, y: r.top + e.clientTop + t, width: w, height: h };
      }
    }
    const cls = String((e.className && e.className.baseVal !== undefined ? e.className.baseVal : e.className) || '').trim();
    out.push({ ...box, what: `${a.animationName || 'animation'}${pseudo} on ${e.tagName.toLowerCase()}${cls ? `.${cls.split(/\s+/).slice(0, 3).join('.')}` : ''}` });
  }
  return out;
};

/* What keeps moving in `frame` (MOVING), as boxes in window coordinates grown by 2 pixels on each side, each named
   by `what`: [{ x, y, width, height, what }]. A page in a webview is placed in the window by its frame's element. */
async function movingIn(frame) {
  const found = frame ? await frame.evaluate(MOVING).catch(() => []) : [];
  if (!found.length) return [];
  const at = await frame.frameElement().then((h) => h.boundingBox()).catch(() => null);
  const dx = at ? at.x : 0, dy = at ? at.y : 0;
  return found.map((b) => ({ x: dx + b.x - 2, y: dy + b.y - 2, width: b.width + 4, height: b.height + 4, what: b.what }));
}
const boxWords = (b) => `${Math.round(b.x)},${Math.round(b.y)} ${Math.round(b.width)}x${Math.round(b.height)}`;
/* Joins the boxes in `holes` that have the same `what` into the smallest box around them all. */
function joined(holes) {
  const by = new Map();
  for (const h of holes) {
    const was = by.get(h.what);
    if (!was) { by.set(h.what, { ...h }); continue; }
    const x = Math.min(was.x, h.x), y = Math.min(was.y, h.y);
    Object.assign(was, { x, y, width: Math.max(was.x + was.width, h.x + h.width) - x, height: Math.max(was.y + was.height, h.y + h.height) - y });
  }
  return [...by.values()];
}

/*
 * Takes a picture with shoot() ({ buf, img }, `img` the picture decoded) every `every` ms, for up to `ms`, until two in
 * a row show the part `box` of it the same, the boxes holesOf() gives for each left out, and not one colour; with
 * `moving`, also until `movingMs` have gone and the last one is not one colour, the page then pictured as it stands.
 * With no `box`, the first picture. { buf, steady, asItStands, left, moved }: `buf` the last picture, `steady` whether
 * one of those came, `asItStands` whether it was the time of a moving page, `left` the holes left out of the last two
 * that matched, `moved` the box the last two that differed differ within.
 */
async function holdStill({ shoot, box, holesOf = async () => [], moving = false, movingMs = MOVING_MS, ms = 20000, every = 400 }) {
  let last = null, buf = null, left = [], moved = null, asItStands = false;
  const began = Date.now();
  const steady = await until(async () => {
    const got = await shoot();
    buf = got.buf;
    if (!box) return true;
    const now = blank(got.img, box) ? null : { img: got.img, holes: await holesOf() };
    const holes = now && last ? [...now.holes, ...last.holes] : [];
    const same = !!now && !!last && areaOf(now.img, box, holes).equals(areaOf(last.img, box, holes));
    if (now && last && !same) moved = differ(now.img, last.img, box, holes);
    if (same) left = holes;
    last = now;
    asItStands = !same && moving && !!now && Date.now() - began >= movingMs;
    return same || asItStands;
  }, ms, every);
  return { buf, steady: !!steady, asItStands, left, moved };
}

/* A picture of the editor area to `file` (of the whole window when the part cannot be cut out), the whole window
   beside it as <file>-window.png, and the visible text of `frame` as <file>.txt. `moving`: the page keeps changing as
   it is pictured (a reply or a command's output coming in), so it is waited on to hold still for MOVING_MS only, and
   then pictured as it stands once the editor area is not one colour. */
async function picture(t, file, frame, { moving = false } = {}) {
  const { page } = t;
  fs.mkdirSync(path.dirname(file), { recursive: true });
  await dismissDialogs(page);
  await page.mouse.move(2, 2).catch(() => {});
  await shotPlace.overlayScroll(page);
  const full = file.replace(/\.png$/, '-window.png');
  /* VS Code can paint a webview's page some time after the page has it: the editor area is one colour, or still shows
     what the tab showed before. The picture is taken again until two in a row show the editor area the same and not
     one colour, for up to 20 s. What keeps moving in `frame` as long as it is on screen (movingIn; Codex's page turns a
     spinner in its header while any of its conversations has a turn running, one waiting for an approval too) is left
     out of that comparison, so that a page otherwise at rest is pictured at once. */
  const box = await page.$(EDITOR).then((h) => h && h.boundingBox()).catch(() => null);
  const { buf, steady, asItStands, left, moved } = await holdStill({ box, moving, holesOf: () => movingIn(frame),
    shoot: async () => { const b = await page.screenshot(); return { buf: b, img: box ? pixels.decode(b) : null }; } });
  fs.writeFileSync(full, buf || await page.screenshot());
  if (asItStands) console.log(`  note  cx-compare: ${path.basename(file)}: pictured as it stands, still changing after ${MOVING_MS / 1000} s${moved ? ` (the last two pictures differ within ${boxWords(moved)})` : ''}`);
  if (!steady) console.log(`  note  cx-compare: ${path.basename(file)}: the editor area did not hold still${moved ? ` (the last two pictures differ within ${boxWords(moved)})` : ''}, or stayed one colour`);
  else if (left.length) console.log(`  note  cx-compare: ${path.basename(file)}: held still except for what keeps moving: ${joined(left).map((h) => `${h.what} at ${boxWords(h)}`).join('; ')}`);
  const el = await page.$(EDITOR);
  const cut = el ? await shotPlace.cutPart(page, el, file, { full }) : { image: null };
  if (!cut.image) fs.copyFileSync(full, file);
  if (frame) fs.writeFileSync(file.replace(/\.png$/, '.txt'), String(await textOf(frame).catch((e) => `not read: ${e.message}`)));
  /* And the page's elements, seven levels deep, by tag, id and classes, which says where a part of it went. */
  if (frame) fs.writeFileSync(file.replace(/\.png$/, '.dom.txt'), String(await frame.evaluate(() => {
    const out = [];
    const walk = (n, depth) => {
      if (depth > 6 || out.length > 3000) return;
      for (const c of n.children) {
        out.push(`${'  '.repeat(depth)}${c.tagName.toLowerCase()}${c.id ? `#${c.id}` : ''}${c.classList.length ? `.${[...c.classList].join('.')}` : ''}${c.hidden ? ' [hidden]' : ''}`);
        walk(c, depth + 1);
      }
    };
    walk(document.body, 0);
    return out.join('\n');
  }).catch((e) => `not read: ${e.message}`)));
  return file;
}

/* The selector of a page's message box: Agent Tower's #input, or the editable box of Codex's own page nearest its
   bottom, which it marks with data-cx-compare-box; '' when there is none. */
async function boxOf(frame, side) {
  if (side === 'tower') return (await frame.$('#input')) ? '#input' : '';
  const ok = await frame.evaluate(() => {
    const all = [...document.querySelectorAll('[data-codex-composer-root] [contenteditable="true"], [contenteditable="true"], textarea')]
      .filter((e) => e.getClientRects().length && !e.closest('[aria-disabled="true"]'));
    all.sort((a, b) => b.getBoundingClientRect().bottom - a.getBoundingClientRect().bottom);
    for (const e of document.querySelectorAll('[data-cx-compare-box]')) e.removeAttribute('data-cx-compare-box');
    if (all[0]) all[0].setAttribute('data-cx-compare-box', '');
    return !!all[0];
  }).catch(() => false);
  return ok ? '[data-cx-compare-box]' : '';
}

/*
 * A case's `live` steps, done on one page in order, each as the user would:
 *   { send: text, keys }   types `text` in the message box and presses `keys` (by default ['Enter']); `keys` may be
 *                          { official, tower }, each page's keys for the same thing
 *   { requests: n }        waits until the model stand-in has had n requests since the steps began
 *   { press: key }         presses a key where the focus is (the message box after a send), the box not clicked first
 *   { hold: true }         keeps the model stand-in's next replies back; { release: true } lets them go
 *   { respond: [...] }     what the model stand-in answers the next requests with (startModel())
 *   { wait: text }         waits until the page shows `text`; { wait: { official, tower } } gives each page its own
 *   { allowing: true }     from here on, each wait clicks a button whose words begin with Allow once as soon as it
 *                          shows, before it reads the page: for a case that runs a command, which Codex asks about
 *                          first (on Windows, until its sandbox is set up; on Linux, where the case runs it outside
 *                          the sandbox), on both pages
 *   { click: text }        clicks the button, menu item, radio or option (or the element with the role of one) whose
 *                          words, or else aria-label, begin with `text`, the last such on the page; { label } the
 *                          element of that aria-label, the pointer moved onto it first (an icon shown on its row's
 *                          hover); { click: { official, tower } } names it on each page, and a page given no name
 *                          is left alone; { clickAll: … } clicks every button (or element with the role of one)
 *                          whose words begin so, first to last, once each (such as a page's folds)
 *   { expandAll: { official, tower } }   opens every fold of the conversation on the pages it names (true), one at a
 *                          time, up to 80: an element not open (aria-expanded not true), a button or marked expandable,
 *                          whose words match `words` (a regular expression's source, by default the words Codex's
 *                          page heads its folds of work with) and that holds no other such
 *   { scroll: text }       scrolls the page to `text`, as a mark does
 *   { drag: <drag> }       makes drag <drag> of lib/dragdrop-probe.js casesFor() on the page (dragIn(); with the drag's
 *                          `at` 'box', on the message box), and writes what followed (readDrop(), the window's
 *                          notifications) to <side>-drag-<name>[-box].json
 *   { expect: { side, has, lacks, hasSelector, lacksSelector, whole, what } }   a check of the run (t.check), on `side`
 *                          ('official' or 'tower'; both when not given): the page shows each text of `has` and none of
 *                          `lacks` (a text or a list), and has an element of each selector of `hasSelector` and none of
 *                          `lacksSelector`, and each text of `whole` is the full value of a shown box and fits its
 *                          width, named "<module>/<case> <side>: <what>"; the waits before it are what makes it hold
 *   { gone: text }         waits until the page no longer shows `text`; { official, tower } as for wait; a side's
 *                          { in, text } waits until the part `in` names (PAGE_TEXT) no longer shows it
 *   { picture: name }      a picture named <side>-<name>.png once the page is at rest; with moving: true, of a page that
 *                          keeps changing while it is pictured (a reply streaming in, a command printing as it runs),
 *                          taken once the page has held still or MOVING_MS have gone, not once what comes in has
 *                          ended (picture())
 *   { measure: name, parts: { <part>: what } }   once the page is at rest, where each part stands (PLACE_OF), written
 *                          to <side>-<name>.json and noted: `what` is a text, the part being the innermost element
 *                          drawn that holds it, or { selector }, or a list of those, the first found, or
 *                          { official, tower }, each page's own
 * Returns the lines of what is missing.
 */
/* In a page frame: for each part of `parts` (live()'s { measure }, one page's), its box (top, bottom, left, right), its
   words, and its place in the page's order of elements; null where the page draws no such part. */
const PLACE_OF = (parts) => {
  const drawn = (e) => !!e.getClientRects().length && getComputedStyle(e).visibility !== 'hidden';
  const innermost = (text) => {
    const all = [...document.querySelectorAll('body *')].filter((e) => drawn(e) && String(e.innerText || '').includes(text));
    return all.find((e) => !all.some((g) => g !== e && e.contains(g))) || null;
  };
  const order = [...document.querySelectorAll('*')];
  const r2 = (v) => Math.round(v * 10) / 10;
  const out = {};
  for (const [name, given] of Object.entries(parts)) {
    let el = null;
    for (const w of [].concat(given)) {
      el = w && typeof w === 'object' ? [...document.querySelectorAll(w.selector)].find(drawn) || null : innermost(String(w));
      if (el) break;
    }
    if (!el) { out[name] = null; continue; }
    const b = el.getBoundingClientRect();
    out[name] = { t: r2(b.top), b: r2(b.bottom), l: r2(b.left), r: r2(b.right), words: String(el.innerText || '').trim().slice(0, 120),
      tag: `${el.tagName.toLowerCase()}${el.id ? `#${el.id}` : ''}${typeof el.className === 'string' && el.className ? `.${el.className.trim().split(/\s+/).slice(0, 3).join('.')}` : ''}`,
      at: order.indexOf(el) };
  }
  return out;
};

async function live(t, frame, side, steps, dir, got) {
  const missing = [];
  const { model } = t.prepared;
  let allowing = false;
  const base = model.turns();
  /* Every conversation of the other cases, in both pages' copies: a late request of one takes none of this case's
     entries (startModel()). */
  const own = String((side === 'official' ? t.current && t.current.officialId : t.current && t.current.towerId) || '').toLowerCase();
  model.state.others = new Set((t.prepared.cases || []).flatMap((c) => (c.rollouts || []).flatMap((r) => [String(r.id), towerId(r.id)]))
    .map((id) => id.toLowerCase()).filter((id) => id !== own));
  for (const s of steps) {
    if (s.allowing) allowing = true;
    /* The entries go to the first conversation on this page that asks after they are queued. */
    if (s.respond) { model.state.first = ''; model.state.queue.push(...s.respond); }
    if (s.hold) model.hold();
    if (s.release) model.release();
    if (s.send !== undefined) {
      /* Codex's own page makes its message box editable a moment after the conversation shows. */
      const box = await until(() => boxOf(frame, side), 20000, 300);
      if (!box) { missing.push(`${side}: no message box for ${JSON.stringify(s.send)}`); continue; }
      await frame.click(box, { timeout: 10000 }).catch(() => {});
      await t.page.keyboard.type(String(s.send), { delay: 5 });
      const keys = s.keys && !Array.isArray(s.keys) ? s.keys[side] : s.keys;
      for (const k of keys || ['Enter']) await t.page.keyboard.press(k);
    }
    /* No click into the box first: it would undo what the key before did (the first Esc that arms the stop). */
    if (s.press) await t.page.keyboard.press(s.press);
    const waitFor = s.wait && (typeof s.wait === 'string' ? s.wait : s.wait[side]);
    /* An approval that shows is answered before the page's words are read, and the words are read once it is gone:
       Codex's own page shows "Running command" over the approval of the command it asks about, and is then pictured
       with the command running, as Agent Tower's is. */
    if (waitFor && !(await until(async () => {
      const answered = allowing && await frame.evaluate(() => {
        const b = [...document.querySelectorAll('button, [role="button"]')].find((e) => e.offsetParent !== null && String(e.innerText || '').trim().startsWith('Allow once'));
        if (b) b.click();
        return !!b;
      }).catch(() => false);
      return !answered && (await textOf(frame)).includes(waitFor);
    }, 30000, 300))) missing.push(`${side}: no ${JSON.stringify(waitFor)} on the page`);
    const every = s.clickAll && (typeof s.clickAll === 'string' ? s.clickAll : s.clickAll[side]);
    if (every) {
      await frame.evaluate((w) => {
        const all = [...document.querySelectorAll('button, [role="button"]')].filter((b) => b.offsetParent !== null && String(b.innerText || b.getAttribute('aria-label') || '').trim().startsWith(w));
        for (const b of all) b.click();
        return all.length;
      }, every).catch(() => 0);
      await settled(frame, 8000);
    }
    if (s.expandAll && s.expandAll[side]) {
      const words = typeof s.expandAll.words === 'string' ? s.expandAll.words : '^(Worked for|Read |Ran |Edited |Explored|Searched|Called|Viewed|Created|Deleted|Wrote|Updated|Thought|Generated|Spawned|Waited|Sent|Closed|Opened|Asked|Used|Finished|Started|\\d+ agents? )';
      /* One fold at a time, found again after each click: a fold whose heading and button both answer a click, or
         that a click moves, would otherwise be clicked twice and close again. */
      for (let n = 0; n < 80; n++) {
        const clicked = await frame.evaluate((src) => {
          const re = new RegExp(src);
          const fits = (e) => e.offsetParent !== null && !e.hasAttribute('data-cx-opened') && e.getAttribute('aria-expanded') !== 'true'
            && re.test(String(e.innerText || '').trim());
          const folds = [...document.querySelectorAll('[aria-expanded], button, [role="button"]')].filter(fits);
          const f = folds.find((x) => !folds.some((g) => g !== x && x.contains(g)));
          if (!f) return false;
          f.setAttribute('data-cx-opened', '');
          f.scrollIntoView({ block: 'center' });
          f.click();
          return true;
        }, words).catch(() => false);
        if (!clicked) break;
        await settled(frame, 3000);
      }
    }
    if (s.scroll && !(await scrollToText(t, frame, s.scroll))) missing.push(`${side}: no ${JSON.stringify(s.scroll)} to scroll to`);
    if (s.drag) {
      const DD = require('./dragdrop-probe');
      await t.call('await vscode.commands.executeCommand("notifications.clearAll"); return true;').catch(() => {});
      const events = await frame.evaluate(DD.dragIn, s.drag).catch((e) => ({ error: e.message }));
      await new Promise((r) => setTimeout(r, 1800));
      const after = await frame.evaluate(DD.readDrop).catch((e) => ({ error: e.message }));
      const notices = await DD.notices(t.page);
      fs.mkdirSync(dir, { recursive: true });
      const label = `${s.drag.name}${s.drag.at ? `-${s.drag.at}` : ''}`;
      fs.writeFileSync(path.join(dir, `${side}-drag-${label}.json`), JSON.stringify({ events, after, notices }, null, 1));
      console.log(`  note  ${got.case} ${side}, drag ${label}: ${JSON.stringify({ after, notices }).slice(0, 400)}`);
    }
    const click = s.click && (typeof s.click === 'string' || s.click.label ? s.click : s.click[side]);
    if (click && typeof click === 'object') {
      const target = frame.locator(`[aria-label=${JSON.stringify(click.label)}]`).last();
      const hit = await target.hover({ timeout: 10000, force: true }).then(() => target.click({ timeout: 5000, force: true })).then(() => true, () => false);
      if (!hit) missing.push(`${side}: nothing to click labelled ${JSON.stringify(click.label)}`);
    }
    if (click && typeof click === 'string') {
      const words = click;
      const done = words && await until(() => frame.evaluate((w) => {
        const all = [...document.querySelectorAll('button, [role="button"], [role="menuitem"], [role="radio"], [role="option"]')]
          .filter((b) => b.offsetParent !== null && String(b.innerText || b.getAttribute('aria-label') || '').trim().startsWith(w));
        const b = all[all.length - 1];
        if (!b) return false;
        b.click();
        return true;
      }, words), 15000, 300);
      if (!done) missing.push(`${side}: no button ${JSON.stringify(words)} to click`);
    }
    const gone = s.gone && (typeof s.gone === 'string' ? s.gone : s.gone[side]);
    const goneText = gone && typeof gone === 'object' ? gone.text : gone;
    const goneIn = gone && typeof gone === 'object' ? gone.in : 'body';
    if (gone && !(await until(async () => !(await textOf(frame, goneIn)).includes(goneText), 30000, 300))) missing.push(`${side}: ${JSON.stringify(gone)} still on the page`);
    if (s.requests && !(await until(() => model.turns() - base >= s.requests, 90000, 300))) missing.push(`${side}: the model stand-in had ${model.turns() - base} of ${s.requests} requests`);
    if (s.expect && (!s.expect.side || s.expect.side === side)) {
      const shown = String(await textOf(frame).catch(() => ''));
      const has = [].concat(s.expect.has || []);
      const lacks = [].concat(s.expect.lacks || []);
      const sel = (list) => frame.evaluate((qs) => qs.map((q) => !!document.querySelector(q)), list).catch(() => list.map(() => null));
      const hasSel = [].concat(s.expect.hasSelector || []);
      const lacksSel = [].concat(s.expect.lacksSelector || []);
      const found = await sel(hasSel);
      const foundLacks = await sel(lacksSel);
      /* Words in a box are not in the page's text, so each text of `whole` is looked for in the boxes themselves. */
      const whole = [].concat(s.expect.whole || []);
      const inBoxes = await frame.evaluate((list) => list.map((w) => [...document.querySelectorAll('input, textarea')]
        .some((b) => b.value === w && b.offsetParent !== null && b.scrollWidth <= b.clientWidth + 1)), whole).catch(() => whole.map(() => false));
      const absent = [...has.filter((x) => !shown.includes(x)), ...hasSel.filter((q, i) => found[i] !== true), ...whole.filter((w, i) => !inBoxes[i]).map((w) => `${w} (whole, in a box)`)];
      const present = [...lacks.filter((x) => shown.includes(x)), ...lacksSel.filter((q, i) => foundLacks[i] !== false)];
      if (typeof t.check === 'function') t.check(!absent.length && !present.length, `${got.case} ${side}: ${s.expect.what}`, { absent, present });
    }
    if (s.measure) {
      await settled(frame, 8000);
      const parts = Object.fromEntries(Object.entries(s.parts || {}).map(([k, v]) => [k, v && !Array.isArray(v) && typeof v === 'object' && !v.selector ? v[side] : v]).filter(([, v]) => v));
      const placed = await frame.evaluate(PLACE_OF, parts).catch((e) => ({ error: e.message }));
      fs.mkdirSync(dir, { recursive: true });
      fs.writeFileSync(path.join(dir, `${side}-${s.measure}.json`), JSON.stringify(placed, null, 2));
      console.log(`  note  ${got.case} ${side}, ${s.measure}: ${Object.entries(placed).map(([k, v]) => `${k} ${v && typeof v === 'object' ? `${v.t}-${v.b} (#${v.at}, ${v.tag})` : v}`).join('; ')}`);
      for (const [k, v] of Object.entries(placed)) if (!v) missing.push(`${side}: ${s.measure}: no ${k} on the page`);
    }
    if (s.picture) {
      if (!s.moving) await settled(frame, 8000);
      got[side][s.picture] = path.relative(dir, await picture(t, path.join(dir, `${side}-${s.picture}.png`), frame, { moving: !!s.moving }));
      if (side === 'tower') await checksAt(t, frame, s.picture);
    }
  }
  model.release();
  model.state.queue.length = 0;
  model.state.first = '';
  return missing;
}

/*
 * A case's checks of Agent Tower's page, each { what, at, in, has, hasNot, count, title }, made where the picture `at` is
 * taken (by default 'start', the first; else a live step's { picture }, not a mark's): `has` texts the log shows (or the
 * part `in` names, as PAGE_TEXT reads it: 'queued' for the queue), `hasNot` texts it does not show (`text`, the log's
 * words as PAGE_TEXT reads them, so a folded or hidden row's words do not count), `count` { <selector>: n } elements on screen in the log, `title` texts the page's header does not show.
 * Each is a check of the run, named after the case.
 */
const CHECK_PAGE = ({ has, hasNot, count, title, text }) => {
  const log = document.getElementById('log');
  const shown = (e) => !!e.getClientRects().length && getComputedStyle(e).visibility !== 'hidden';
  const counts = {};
  for (const sel of Object.keys(count || {})) counts[sel] = log ? [...log.querySelectorAll(sel)].filter(shown).length : 0;
  const head = (document.querySelector('.cx-head-title, .chat-title, header') || {}).innerText || '';
  return { missing: (has || []).filter((x) => !text.includes(x)), present: (hasNot || []).filter((x) => text.includes(x)),
    counts, wrong: Object.keys(count || {}).filter((sel) => counts[sel] !== count[sel]), inTitle: (title || []).filter((x) => head.includes(x)) };
};
async function checksAt(t, frame, at) {
  for (const k of (t.current && t.current.checks) || []) {
    if ((k.at || 'start') !== at) continue;
    const r = await textOf(frame, k.in || 'log').then((text) => frame.evaluate(CHECK_PAGE, { has: k.has, hasNot: k.hasNot, count: k.count, title: k.title, text })).catch((e) => ({ error: e.message }));
    const ok = !r.error && !r.missing.length && !r.present.length && !r.wrong.length && !r.inTitle.length;
    t.check(ok, `cx-compare ${t.current.key}: ${k.what}`, r);
  }
}

/* The pictures of case `c` on both pages, at the start, at each mark and at its live steps; returns what was written
   and what did not come. */
async function pair(t, c, dir) {
  t.current = c;
  const got = { case: c.key, step: c.step, note: c.note || '', official: {}, tower: {}, missing: [] };
  for (const [side, open, id] of [['official', openOfficial, c.officialId], ['tower', openTower, c.towerId]]) {
    const frame = await open(t, id, c.ready);
    if (!frame) {
      got.missing.push(`${side}: the page did not show ${JSON.stringify(c.ready)} within ${OPEN_MS / 1000} s`);
      await picture(t, path.join(dir, `${side}.png`));
      if (side === 'tower' && (c.checks || []).length) t.check(false, `cx-compare ${c.key}: Agent Tower's page shows the conversation`, c.ready);
      continue;
    }
    got[side].start = path.relative(dir, await picture(t, path.join(dir, `${side}.png`), frame));
    if (side === 'tower') await checksAt(t, frame, 'start');
    for (const m of c.marks || []) {
      if (!(await scrollToText(t, frame, m.text))) { got.missing.push(`${side}: ${m.name}: no ${JSON.stringify(m.text)} on the page`); continue; }
      got[side][m.name] = path.relative(dir, await picture(t, path.join(dir, `${side}-${m.name}.png`), frame));
    }
    if (c.live) got.missing.push(...await live(t, frame, side, c.live, dir, got));
  }
  await close(t);
  return got;
}

/* t: { page, call, check, shot, out, prepared } */
/*
 * The Recent sessions of a new Codex conversation's empty page (chat/media/chat.js paintRecent), which lists the
 * folder's latest conversations of every agent: a row of another agent names it in its label, and once more than one
 * agent is listed, every row, Codex's included, starts with its agent's mark; a list of Codex rows alone has no marks.
 * Its picture is <out>/compare/recent-sessions.png.
 */
const READ_RECENT = () => {
  const box = document.getElementById('recent');
  if (document.body.dataset.agent !== 'Codex' || !box || box.hidden) return null;
  const rows = [...box.querySelectorAll('.recent-row')].map((b) => {
    const label = b.getAttribute('aria-label') || '';
    const named = ['Claude Code', 'OpenCode'].find((a) => label.includes(`, ${a}`)) || 'Codex';
    const mark = b.querySelector('[data-agent]');
    return { label, agent: named, mark: mark ? mark.getAttribute('data-agent') : '' };
  });
  return rows.length ? rows : null;
};
async function recentMarks(t) {
  await close(t);
  await t.call('return vscode.commands.executeCommand("agentTower.chat.newCodexConversation");').catch(() => {});
  let frame = null;
  const rows = await until(async () => {
    await dismissDialogs(t.page);
    for (const f of t.page.frames()) {
      const r = await f.evaluate(READ_RECENT).catch(() => null);
      if (r) { frame = f; return r; }
    }
    return null;
  }, 30000, 500);
  if (!t.check(!!rows, "a new Codex conversation's empty page lists the folder's recent sessions")) { await close(t); return; }
  const mixed = rows.some((r) => r.agent !== 'Codex');
  t.check(rows.every((r) => (mixed ? r.mark === r.agent : r.mark === '')),
    "Recent sessions on a Codex page: marks only when agents mix", rows);
  console.log(`  note  cx-compare: Recent sessions of a new Codex page: ${rows.map((r) => `${r.agent}/${r.mark || 'no mark'}`).join(', ')}`);
  await picture(t, path.join(t.out, 'compare', 'recent-sessions.png'), frame);
  /* A row of each of the three agents, mixed as the host would send them, whatever the folder holds. */
  const now = Date.now();
  const mix = [{ id: 'r1', title: 'A Codex conversation', agent: 'Codex', at: now - 60000 }, { id: 'r2', title: 'A Claude Code conversation', agent: 'Claude Code', at: now - 120000 },
    { id: 'r3', title: 'An OpenCode conversation', agent: 'OpenCode', at: now - 180000 }];
  await frame.evaluate((items) => window.postMessage({ type: 'recent', items }, '*'), mix).catch(() => {});
  const mixed3 = await until(async () => { const r = await frame.evaluate(READ_RECENT).catch(() => null); return r && r.length === 3 && r[0].label.startsWith('A Codex conversation') ? r : null; }, 10000, 200);
  t.check(!!mixed3 && mixed3.map((r) => r.mark).join(',') === 'Codex,Claude Code,OpenCode',
    'Recent sessions with a row of each agent: every row has its agent\'s mark', mixed3);
  await picture(t, path.join(t.out, 'compare', 'recent-sessions-mixed.png'), frame);
  await close(t);
}

/* Closes the tabs of Codex's own page (openOfficial), which are not Agent Tower's chat tabs. */
const closeOfficial = (call) => call('const t = vscode.window.tabGroups.all.flatMap((g) => g.tabs).filter((x) => x.input instanceof vscode.TabInputCustom && x.input.uri.scheme === "openai-codex"); if (t.length) await vscode.window.tabGroups.close(t); return t.length;').catch(() => 0);

/* `part` the step (STEPS) whose cases it pictures. */
async function run(t, part = STEP) {
  const { check, shot, out, prepared } = t;
  if (!prepared) {
    console.log(`  note  ${part} is taken only when AGENT_TOWER_CHAT_UI_STEPS names it, since it installs ${official()} from the marketplace`);
    return;
  }
  const installed = await t.call('const e = vscode.extensions.getExtension("openai.chatgpt"); return e ? e.packageJSON.version : "";').catch(() => '');
  if (!check(!!installed, `Codex's own extension is installed beside Agent Tower for the comparisons (${official()})`, installed)) return;
  console.log(`  note  ${part}: Codex's own extension ${installed}`);
  const index = { official: installed, cases: [] };
  /* index.json lists the cases of every step the run took: what the other steps wrote there stays. */
  const indexFile = path.join(out, 'compare', 'index.json');
  let others = [];
  try { others = JSON.parse(fs.readFileSync(indexFile, 'utf8')).cases.filter((g) => g.step !== part); } catch (_) { /* none yet */ }
  for (const c of prepared.cases.filter((x) => x.step === part)) {
    const dir = path.join(out, 'compare', c.module, c.name);
    const got = await pair(t, c, dir);
    index.cases.push(got);
    for (const m of got.missing) console.log(`  note  cx-compare ${c.key}: ${m}`);
    console.log(`  note  cx-compare ${c.key}: ${dir}`);
    fs.mkdirSync(path.dirname(indexFile), { recursive: true });
    fs.writeFileSync(indexFile, JSON.stringify({ ...index, cases: [...others, ...index.cases], model: prepared.model.seen }, null, 2));
  }
  const both = index.cases.filter((g) => g.official.start && g.tower.start).length;
  check(both === index.cases.length, `${part}: each case shows in both Codex's own page and Agent Tower's (${both} of ${index.cases.length})`,
    index.cases.filter((g) => g.missing.length).map((g) => ({ case: g.case, missing: g.missing })));
  const last = { features: ['codex compare'], part: EDITOR, expect: 'The editor area after the last comparison closed its tabs: no editor open, the window otherwise as the step found it.' };
  if (part === STEP) await recentMarks(t);
  /* Each step's last picture, by the name chat/features lists it under. */
  const lastOf = { [STEP]: () => shot('cx-compare-last', last), 'cx-compare-turns': () => shot('cx-compare-turns-last', last),
    'cx-compare-work-items': () => shot('cx-compare-work-items-last', last), 'cx-compare-work-live': () => shot('cx-compare-work-live-last', last) };
  await lastOf[part]();
}

module.exports = { run: ownTabsClosed(run, closeOfficial), closeOfficial, PAGE_TEXT, prepare, wanted, official, towerId, casesOf, startModel, writeConfig, joinTables, openOfficial, openTower, scrollToText, picture, close, settled, dismissDialogs, areaOf, differ, holdStill, MOVING, STEP, STEPS, MOVING_MS, OFFICIAL };
