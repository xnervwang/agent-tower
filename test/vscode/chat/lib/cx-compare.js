// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * One Codex conversation pictured twice in the same window, for test/vscode/chat/run.js: in Codex's own page (the
 * official extension openai.chatgpt, installed into the run's profile at OFFICIAL) and in Agent Tower's Codex page,
 * each in an editor tab of the same width, with a picture of each at the start and at each place a case names.
 *
 * The cases are shared between two steps (PARTS), cx-compare and cx-compare-work-items, each run(t, step) for its own.
 * Either runs only when AGENT_TOWER_CHAT_UI_STEPS names it: run.js then installs OFFICIAL beside Agent Tower and calls
 * prepare() before the window starts, which writes the run's CODEX_HOME with the cases of both. A run of every step
 * leaves them out, saying so, since they need the official extension from the marketplace.
 *
 * A case is a made-up conversation, written by a module of test/vscode/chat/compare/ (every .js file there; each
 * exports cases({ cwd, now }) returning a list of cases):
 *
 *   { name, rollouts: [{ id, lines }, ...], ready, marks: [{ name, text }, ...], live: [...], checks: [...], note }
 *
 * `name` is lower-case letters, digits and hyphens. `rollouts` are Codex rollout files, each an id and its lines (the
 * objects of each JSONL line); the first is the conversation opened, any others are conversations it names (the one it
 * was forked from, say). Each is written twice under CODEX_HOME/sessions: as given for Codex's page, and with every
 * UUID in it changed (towerId()) for Agent Tower's, so that neither app-server holds a conversation the other opens and
 * the two copies share no turn or item id. `ready` is a text the conversation shows once drawn, by default the text of its first user message; each
 * mark's `text` is a text to scroll to before a picture named after the mark; `live` are steps done on each page after
 * that, as the user would (live() below); `checks` what Agent Tower's page has to show (checksAt() below). Anything else of the conversation that
 * has to be on disk (an image a message names) the module writes itself, under `cwd`, the window's folder, which every
 * conversation's cwd should be.
 *
 * AGENT_TOWER_CHAT_CX_COMPARE, a regular expression, takes only the cases whose `<module>/<name>` it matches (the
 * module's file name without .js), e.g. user-side/ or ^user-side/steer.
 *
 * Every turn the app-server sends to a model goes to a stand-in on 127.0.0.1 (startModel()), named in CODEX_HOME's
 * config.toml with requires_openai_auth = false, so that neither page asks anyone to sign in. Pictures and what each
 * page shows as text go to <out>/compare/<module>/<name>/: official.png and tower.png, official-<mark>.png and
 * tower-<mark>.png, and a .txt of each page's visible text beside each picture; <out>/compare/index.json lists them,
 * with whatever did not come.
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

const ROOT = path.join(__dirname, '..', '..', '..', '..');
const CASES = path.join(ROOT, 'test', 'vscode', 'chat', 'compare');
const STEP = 'cx-compare';
/* The two steps the cases are shared between, each the modules of compare/ whose cases it pictures, so that a run on a
   slower machine can give each its own window: cx-compare the conversations as written (jumps, row-fold, user-side),
   cx-compare-work-items the work items, most of them with a turn run on the model stand-in. */
const PARTS = Object.freeze({ [STEP]: (mod) => mod !== 'work-items', 'cx-compare-work-items': (mod) => mod === 'work-items' });
/* The official Codex extension the comparisons run against; AGENT_TOWER_CHAT_CODEX_OFFICIAL names another (an
   id@version, or a .vsix). */
const OFFICIAL = 'openai.chatgpt@26.1215.22330';
const EDITOR = '#workbench\\.parts\\.editor';
const MODEL = 'gpt-5.5';
const PROVIDER = 'compare';
/* How long a page may take to draw a conversation. */
const OPEN_MS = 90000;

const official = () => (process.env.AGENT_TOWER_CHAT_CODEX_OFFICIAL || '').trim() || OFFICIAL;
/* Whether this run takes either step: only when the steps were picked and one of them is. */
const wanted = (picked) => !!picked && Object.keys(PARTS).some((p) => picked.has(p));

/* Every UUID in a rollout's text: the conversation's, its turns' and its items'. Agent Tower's copy has each of them
   changed by towerId(), so that the two copies share no id. */
const UUID = /[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}/gi;
/* The id of a conversation's copy for Agent Tower's page: its last group's first two digits made "ee". */
function towerId(id) {
  const m = /^([0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-)([0-9a-f]{2})([0-9a-f]{10})$/i.exec(String(id));
  if (!m || m[2].toLowerCase() === 'ee') throw new Error(`a case's conversation id must be a UUID whose last group does not start with "ee": ${id}`);
  return `${m[1]}ee${m[3]}`;
}

/* Every case of the modules in CASES whose `<module>/<name>` AGENT_TOWER_CHAT_CX_COMPARE matches, with the module's
   name. A conversation id two modules both give is refused: the one written last would take the other's place in both
   pages, which would then never show what the other module's case waits for. (Cases of one module may share one.) */
function casesOf({ cwd, now, dir = CASES }) {
  const only = process.env.AGENT_TOWER_CHAT_CX_COMPARE ? new RegExp(process.env.AGENT_TOWER_CHAT_CX_COMPARE) : null;
  const out = [];
  const ids = new Map();
  for (const file of fs.readdirSync(dir).filter((f) => f.endsWith('.js')).sort()) {
    const mod = file.slice(0, -3);
    for (const c of require(path.join(dir, file)).cases({ cwd, now })) {
      if (!/^[a-z0-9]+(-[a-z0-9]+)*$/.test(c.name)) throw new Error(`${file}: case name ${JSON.stringify(c.name)} is not lower-case and hyphenated`);
      for (const r of c.rollouts || []) {
        const was = ids.get(String(r.id).toLowerCase());
        if (was && was.split('/')[0] !== mod) throw new Error(`${mod}/${c.name}: its conversation ${r.id} is also ${was}'s; give each module's conversations ids of its own`);
        if (!was) ids.set(String(r.id).toLowerCase(), `${mod}/${c.name}`);
      }
      if (only && !only.test(`${mod}/${c.name}`)) continue;
      out.push({ ...c, module: mod, key: `${mod}/${c.name}` });
    }
  }
  return out;
}

/* The text of the first user message of a rollout's lines. */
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
 * release(). Each request takes the first of state.queue when there is one, else `state.reply(body)`: a string is the
 * reply's text (by default "Done."); { status, body, headers } is an HTTP answer of that status with that JSON body
 * (an error of the API, such as 429 with a usage limit, 401 or 400); { cut: true } starts the stream and drops the
 * connection, as a stream that breaks; { items: [...] } streams those output items of the Responses API (a message,
 * or a function of the request's JSON text that returns them, for a call that names what an earlier call gave:
 * a reasoning item with its summary, a function_call or custom_tool_call, a web_search_call), `gapMs` apart when given,
 * a message's and a reasoning summary's text in pieces then, so that a page can be pictured while they come. An entry
 * marked `child` answers only a sub-agent's request (one from a conversation other than the first that asked since
 * the queue was filled), and an entry not so marked only the first conversation's. Only a request of a turn, one that
 * gives the model tools, takes an entry; any other (one asking for a conversation's title, say) gets the reply. Each
 * request is kept in `seen` with the conversation it was for, whether it gave tools and what it took, which
 * index.json lists as `model`. { write(res, sse, { id, body }) } answers the request itself, with sse(type, payload)
 * writing one event; { hold: true } keeps that one request waiting until release(), then answers it with the next.
 * Anything else gets 404, so that Codex goes without a model list.
 */
function startModel() {
  let held = null;
  const waiting = [];
  const seen = [];
  const state = { reply: () => 'Done.', queue: [], first: '' };
  const sse = (res, type, payload) => res.write(`event: ${type}\ndata: ${JSON.stringify({ type, ...payload })}\n\n`);
  /* The conversation a request is for, from the metadata Codex sends with it. */
  const threadOf = (body) => {
    try {
      const meta = JSON.parse(body).client_metadata || {};
      return String(meta.thread_id || meta.session_id || JSON.parse(meta['x-codex-turn-metadata'] || '{}').thread_id || '');
    } catch (_) { return ''; }
  };
  /* Whether a request is a turn's: it gives the model tools, at the top or in an additional_tools item of its input. */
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
    /* A request that takes a { hold: true } waits as all do while held, then gets what the queue gives it next. */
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
      seen.push({ method: req.method, url: req.url, bytes: body.length });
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
      turns: () => seen.filter((s) => s.method === 'POST' && /\/responses/.test(s.url)).length, close: () => server.close() });
  }));
}

/*
 * CODEX_HOME's config.toml naming the model stand-in at `url` as the provider every turn goes to. A config.toml already
 * there (a corpus's) keeps the rest of what it says: only its own model, provider and effort at the top and an analytics
 * table give way to these.
 */
function writeConfig(file, url) {
  let kept = '';
  try { kept = fs.readFileSync(file, 'utf8'); } catch (_) { /* none yet */ }
  const lines = kept.split('\n');
  const firstTable = lines.findIndex((l) => /^\s*\[/.test(l));
  const top = (firstTable < 0 ? lines : lines.slice(0, firstTable)).filter((l) => !/^\s*(model|model_provider|model_reasoning_effort)\s*=/.test(l));
  /* Nor does Codex send anything of its own off the machine: no metrics, and no sync of the plugin directory, which it
     fetches from GitHub. A table of that name already there keeps its other keys. */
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
 * The tables of TOML file `file` that come more than once, one table each: the keys of a later one join the first,
 * a key a later one sets again taking its value. A module's table (a [features] of its own, say) then sits with the
 * one the comparison wrote, as Codex reads a file only when no table is in it twice.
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
 * Before the window starts: the model stand-in, CODEX_HOME's config.toml naming it, and both copies of every case.
 * Resolves to { cases, model, stop }.
 */
async function prepare({ codexHome, folder, now = Date.now() }) {
  const model = await startModel();
  fs.mkdirSync(codexHome, { recursive: true });
  writeConfig(path.join(codexHome, 'config.toml'), model.url);
  const cases = casesOf({ cwd: folder, now });
  /* What a module adds to config.toml (an MCP server its cases call, say): its config({ cwd }), when it has one. */
  const extra = [...new Set(cases.map((c) => c.module))].map((m) => require(path.join(CASES, `${m}.js`)))
    .filter((m) => typeof m.config === 'function').map((m) => m.config({ cwd: folder }));
  if (extra.length) fs.appendFileSync(path.join(codexHome, 'config.toml'), `${extra.join('\n')}\n`);
  joinTables(path.join(codexHome, 'config.toml'));
  /* Codex sends nothing past this machine: the metrics exporter and the plugins feature off, which
     test/vscode/lib/codex-net-guard.js adds where they are not set, under the tables a module may have added: a codex
     start otherwise fetches the curated plugins from GitHub. */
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

/* What a page's frame shows as text, and how tall its tallest scroller is, so that a page still drawing can be told
   from one at rest. */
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

/* The frame of the page of Codex's own extension on screen whose text holds `ready`. */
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
   scrolled out of the timeline's view above or below it (the page opens a conversation at its end), so that the title
   in the page's header and a text the page keeps out of sight (a route it is leaving, a copy it measures) do not
   count. */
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

/* The frame of Agent Tower's chat page of conversation `id` on screen once its log holds `ready`. */
async function towerFrame(page, id, ready, ms = OPEN_MS) {
  return until(async () => {
    for (const f of page.frames()) {
      try {
        if (!(await f.$(`body[data-conversation=${JSON.stringify(String(id))}] #log`))) continue;
        const outer = f.parentFrame();
        const el = outer ? await outer.frameElement() : null;
        if (el && !(await el.isVisible())) continue;
        if (await f.evaluate((t) => (document.getElementById('log').innerText || '').includes(t), ready)) return f;
      } catch (_) { /* a frame going away */ }
    }
    return null;
  }, ms, 500);
}

/* Closes every editor and leaves one editor group, so that each page is drawn alone and as wide. */
const close = (t) => t.call('await vscode.commands.executeCommand("notifications.clearAll"); await vscode.commands.executeCommand("workbench.action.closeAllEditors"); await vscode.commands.executeCommand("workbench.action.editorLayoutSingle"); return true;').catch(() => false);

/* In a frame of Codex's own page: whether its app came up, with its timeline in the page and not its error screen. */
const CAME_UP = () => !!document.querySelector('[data-app-action-timeline-scroll]')
  && !(/Something went wrong/.test(document.body.innerText) && [...document.querySelectorAll('button')].some((b) => b.innerText.trim() === 'Go to Home'));
/* Whether a frame of Codex's own page on screen has its app up (CAME_UP). */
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

/* Opens conversation `id` in a tab of Codex's own page, by the route its own tabs are restored from. A page whose app
   did not come up within OPEN_MS is opened once more: in a slow virtual machine Codex's page now and then fails to load
   its own scripts (its log says its renderer did not become ready, or its error screen names a module of its own it
   could not fetch), and the next page it opens loads them. A page that comes up without the conversation is not opened
   again. */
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

/* Opens conversation `id` in Agent Tower's chat page. */
async function openTower(t, id, ready) {
  await close(t);
  await t.call('return vscode.commands.executeCommand("agentTower.chat.openConversation", arg);', id).catch(() => false);
  const f = await towerFrame(t.page, id, ready);
  if (f) { await dismissDialogs(t.page); await settled(f); }
  return f;
}

/* In the page: marks the log (the one Codex's own page names as its timeline, Agent Tower's #log, else the tallest
   scroller) with data-cx-compare-log and the element on screen that holds `want` with data-cx-compare-hit; resolves to
   { log, hit, height, top }. Only text in the log or another scroller counts, so a title in the page's header is not
   taken for the row. */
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
 * wheel of the pointer over the log as the user would scroll. A page that holds only its latest turns and reads older
 * ones as its log nears the top (Codex's own page, and Agent Tower's Codex page) is wheeled up until the text comes or
 * the log has neither grown nor moved for two seconds; one that draws only the rows near what is in view is then wheeled
 * down from its top, most of the log's height at a time. Resolves to whether it was found.
 */
async function scrollToText(t, frame, text) {
  const look = () => frame.evaluate(LOOK, text).catch(() => ({ log: false, hit: false }));
  let at = await look();
  if (!at.log) return false;
  const box = await frame.$('[data-cx-compare-log]').then((h) => h && h.boundingBox()).catch(() => null);
  if (!box) return false;
  await t.page.mouse.move(box.x + box.width / 2, box.y + Math.min(box.height / 2, 200));
  const step = Math.max(200, Math.round(box.height * 0.7));
  /* Up, until the text is drawn or the log stops moving and growing. */
  for (let i = 0; !at.hit && i < 200; i++) {
    const before = at;
    await t.page.mouse.wheel(0, -step * 3);
    at = await until(async () => { const now = await look(); return now.hit || now.height !== before.height || now.top !== before.top ? now : null; }, 2000, 150) || await look();
    if (!at.hit && at.height === before.height && at.top === before.top) break;
  }
  /* Down, from the top. */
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

/* Answers Cancel to a dialog VS Code draws over the window, such as Agent Tower's question whether to trust the work
   plan hooks it installs in Codex, which would sit over both pages in every picture. Resolves to the dialogs closed. */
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
    console.log(`  note  cx-compare: answered Cancel to the dialog "${text}"`);
    n++;
  }
  return n;
}

/* Whether the part `box` of decoded picture `img` below its tab bar is one colour: every fourth pixel of every fourth
   row within 2 of the first in each channel. */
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

/* The pixels of the part `box` of decoded picture `img`, as one Buffer, with each of the boxes `holes` in it left out
   (its pixels zero). */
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
 * In a page: the boxes in the page ({ x, y, width, height, what }) of what runs an animation with no end, as a spinner
 * turns, a running call's dot pulses or a shimmer runs over a running turn's words. An animation of an element's
 * ::before or ::after placed absolutely in it at a size in pixels is the box of that alone, the element's box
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

/* The boxes in the window, 2 pixels wider all round, of what keeps moving in `frame` (MOVING), each with what it is:
   [{ x, y, width, height, what }]. A page in a webview is placed in the window by its frame's element. */
async function movingIn(frame) {
  const found = frame ? await frame.evaluate(MOVING).catch(() => []) : [];
  if (!found.length) return [];
  const at = await frame.frameElement().then((h) => h.boundingBox()).catch(() => null);
  const dx = at ? at.x : 0, dy = at ? at.y : 0;
  return found.map((b) => ({ x: dx + b.x - 2, y: dy + b.y - 2, width: b.width + 4, height: b.height + 4, what: b.what }));
}
const boxWords = (b) => `${Math.round(b.x)},${Math.round(b.y)} ${Math.round(b.width)}x${Math.round(b.height)}`;
/* The boxes `holes` of one and the same thing (`what`) joined into one, the smallest box round them all. */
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

/* A picture of the editor area to `file` (of the whole window when the part cannot be cut out), the whole window
   beside it as <file>-window.png, and the visible text of `frame` as <file>.txt. */
async function picture(t, file, frame) {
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
     out of that comparison, those boxes and nothing else, so that a page otherwise at rest is pictured at once. */
  const box = await page.$(EDITOR).then((h) => h && h.boundingBox()).catch(() => null);
  let last = null, buf = null, left = [], moved = null;
  const steady = await until(async () => {
    buf = await page.screenshot();
    if (!box) return true;
    const img = pixels.decode(buf);
    const now = blank(img, box) ? null : { img, holes: await movingIn(frame) };
    const holes = now && last ? [...now.holes, ...last.holes] : [];
    const same = !!now && !!last && areaOf(now.img, box, holes).equals(areaOf(last.img, box, holes));
    if (now && last && !same) moved = differ(now.img, last.img, box, holes);
    if (same) left = holes;
    last = now;
    return same;
  }, 20000, 400);
  fs.writeFileSync(full, buf || await page.screenshot());
  if (!steady) console.log(`  note  cx-compare: ${path.basename(file)}: the editor area did not hold still${moved ? ` (the last two pictures differ within ${boxWords(moved)})` : ''}, or stayed one colour`);
  else if (left.length) console.log(`  note  cx-compare: ${path.basename(file)}: held still but for what keeps moving: ${joined(left).map((h) => `${h.what} at ${boxWords(h)}`).join('; ')}`);
  const el = await page.$(EDITOR);
  const cut = el ? await shotPlace.cutPart(page, el, file, { full }) : { image: null };
  if (!cut.image) fs.copyFileSync(full, file);
  if (frame) fs.writeFileSync(file.replace(/\.png$/, '.txt'), String(await frame.evaluate(() => document.body.innerText).catch((e) => `not read: ${e.message}`)));
  /* And the page's elements, three levels of tag, id and classes, which says where a part of it went. */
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

/* The message box of a page: Agent Tower's #input, or the editable box of Codex's own page nearest its bottom. Marks it
   with data-cx-compare-box and resolves to its selector, or '' when there is none. */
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
 *   { wait: text }         waits until the page shows `text`; { wait: { official, tower } } names it on each page
 *   { allowing: true }     from here on, while a wait goes on, a button whose words begin with Allow once is clicked
 *                          as it shows: for a case about a command that runs, where Codex asks before it runs one (on
 *                          Windows, until its sandbox is set up), on both pages
 *   { click: text }        clicks the button (or the element with the role of one) whose words begin with `text`, the
 *                          last such on the page; { label } the element of that aria-label, the pointer moved onto it
 *                          first (an icon shown on its row's hover); { click: { official, tower } } names it on each
 *                          page, and a page it names none for is left alone; { clickAll: … } clicks every such button, first
 *                          to last, once each (the folds of a page, say)
 *   { expandAll: { official, tower } }   opens every fold of the conversation on the pages it names (true), one at a
 *                          time, up to 80: an element not open (aria-expanded not true), a button or marked expandable,
 *                          whose words begin with `words` (a regular expression's source, by default the words Codex's
 *                          page heads its folds of work with) and that holds no other such
 *   { scroll: text }       scrolls the page to `text`, as a mark does
 *   { expect: { side, has, lacks, hasSelector, lacksSelector, whole, what } }   a check of the run (t.check), on `side`
 *                          ('official' or 'tower'; both when not given): the page shows each text of `has` and none of
 *                          `lacks` (a text or a list), and has an element of each selector of `hasSelector` and none of
 *                          `lacksSelector`, and each text of `whole` is the words of a box shown, all in its width,
 *                          named "<module>/<case> <side>: <what>"; the waits before it are what makes it hold
 *   { gone: text }         waits until the page no longer shows `text`; { official, tower } as for wait
 *   { picture: name }      a picture named <side>-<name>.png once the page is at rest
 * Returns what did not come, as lines.
 */
async function live(t, frame, side, steps, dir, got) {
  const missing = [];
  const { model } = t.prepared;
  let allowing = false;
  const base = model.turns();
  for (const s of steps) {
    if (s.allowing) allowing = true;
    /* The conversation the entries are for is the first that asks once they are queued, on this page. */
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
    /* A key pressed where the focus is, the message box after a message was sent: a click into the box first would
       undo what the key before did (the first Esc that arms the stop). */
    if (s.press) await t.page.keyboard.press(s.press);
    const waitFor = s.wait && (typeof s.wait === 'string' ? s.wait : s.wait[side]);
    if (waitFor && !(await until(() => frame.evaluate(([x, allow]) => {
      if (document.body.innerText.includes(x)) return true;
      if (allow) {
        const b = [...document.querySelectorAll('button, [role="button"]')].find((e) => e.offsetParent !== null && String(e.innerText || '').trim().startsWith('Allow once'));
        if (b) b.click();
      }
      return false;
    }, [waitFor, allowing]), 30000, 300))) missing.push(`${side}: no ${JSON.stringify(waitFor)} on the page`);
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
         that a click moves, would otherwise be clicked twice and close again. A fold is a button or anything marked
         expandable whose words start as a fold of work does, not open yet, and holding no other such fold. */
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
    /* A click: on the button whose words, or label, begin with the words given, the last such on the page; with
       { label }, on the element of that aria-label, an icon alone shown while the pointer is over its row, the pointer
       moved onto it first. { official, tower } names it on each page, and a page it names none for is left alone. */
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
    if (gone && !(await until(() => frame.evaluate((x) => !document.body.innerText.includes(x), gone), 30000, 300))) missing.push(`${side}: ${JSON.stringify(gone)} still on the page`);
    if (s.requests && !(await until(() => model.turns() - base >= s.requests, 90000, 300))) missing.push(`${side}: the model stand-in had ${model.turns() - base} of ${s.requests} requests`);
    if (s.expect && (!s.expect.side || s.expect.side === side)) {
      const shown = String(await frame.evaluate(() => document.body.innerText).catch(() => ''));
      const has = [].concat(s.expect.has || []);
      const lacks = [].concat(s.expect.lacks || []);
      const sel = (list) => frame.evaluate((qs) => qs.map((q) => !!document.querySelector(q)), list).catch(() => list.map(() => null));
      const hasSel = [].concat(s.expect.hasSelector || []);
      const lacksSel = [].concat(s.expect.lacksSelector || []);
      const found = await sel(hasSel);
      const foundLacks = await sel(lacksSel);
      /* Words in a box are not the page's text: each of `whole` is the words of a box shown, all of them in its width. */
      const whole = [].concat(s.expect.whole || []);
      const inBoxes = await frame.evaluate((list) => list.map((w) => [...document.querySelectorAll('input, textarea')]
        .some((b) => b.value === w && b.offsetParent !== null && b.scrollWidth <= b.clientWidth + 1)), whole).catch(() => whole.map(() => false));
      const absent = [...has.filter((x) => !shown.includes(x)), ...hasSel.filter((q, i) => found[i] !== true), ...whole.filter((w, i) => !inBoxes[i]).map((w) => `${w} (whole, in a box)`)];
      const present = [...lacks.filter((x) => shown.includes(x)), ...lacksSel.filter((q, i) => foundLacks[i] !== false)];
      if (typeof t.check === 'function') t.check(!absent.length && !present.length, `${got.case} ${side}: ${s.expect.what}`, { absent, present });
    }
    if (s.picture) {
      await settled(frame, 8000);
      got[side][s.picture] = path.relative(dir, await picture(t, path.join(dir, `${side}-${s.picture}.png`), frame));
      if (side === 'tower') await checksAt(t, frame, s.picture);
    }
  }
  model.release();
  model.state.queue.length = 0;
  model.state.first = '';
  return missing;
}

/*
 * A case's checks of Agent Tower's page, each { what, at, has, hasNot, count, title }, made where the picture `at`
 * (by default 'start', the first) is taken: `has` texts the log shows, `hasNot` texts it does not show (its visible
 * text, innerText, so a folded or hidden row's words do not count), `count` { <selector>: n } elements on screen in
 * the log, `title` texts the page's header does not show. Each is a check of the run, named after the case.
 */
const CHECK_PAGE = ({ has, hasNot, count, title }) => {
  const log = document.getElementById('log');
  const text = log ? log.innerText : '';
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
    const r = await frame.evaluate(CHECK_PAGE, { has: k.has, hasNot: k.hasNot, count: k.count, title: k.title }).catch((e) => ({ error: e.message }));
    const ok = !r.error && !r.missing.length && !r.present.length && !r.wrong.length && !r.inTitle.length;
    t.check(ok, `cx-compare ${t.current.key}: ${k.what}`, r);
  }
}

/* Both pictures of case `c`, of each of its marks and of its live steps; returns what was written and what did not
   come. Agent Tower's page is checked as the case says (checksAt). */
async function pair(t, c, dir) {
  t.current = c;
  const got = { case: c.key, note: c.note || '', official: {}, tower: {}, missing: [] };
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
 * The Recent sessions of a new Codex conversation's empty page (chat/media/chat.js paintRecent), which lists the folder's
 * latest conversations of every agent: a row of another agent names it in its label, and once the agents mix every row
 * starts with the mark of its own agent, a Codex row's Codex's; with Codex's rows alone, none has a mark. Its picture is
 * <out>/compare/recent-sessions.png.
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
    "Recent sessions on a Codex page: once agents mix, each row starts with its own agent's mark, a Codex row with Codex's; Codex's rows alone have none", rows);
  console.log(`  note  cx-compare: Recent sessions of a new Codex page: ${rows.map((r) => `${r.agent}/${r.mark || 'no mark'}`).join(', ')}`);
  await picture(t, path.join(t.out, 'compare', 'recent-sessions.png'), frame);
  /* Whatever the folder holds, the three agents mixed, as the host would send them: a row of each. */
  const now = Date.now();
  const mix = [{ id: 'r1', title: 'A Codex conversation', agent: 'Codex', at: now - 60000 }, { id: 'r2', title: 'A Claude Code conversation', agent: 'Claude Code', at: now - 120000 },
    { id: 'r3', title: 'An OpenCode conversation', agent: 'OpenCode', at: now - 180000 }];
  await frame.evaluate((items) => window.postMessage({ type: 'recent', items }, '*'), mix).catch(() => {});
  const mixed3 = await until(async () => { const r = await frame.evaluate(READ_RECENT).catch(() => null); return r && r.length === 3 && r[0].label.startsWith('A Codex conversation') ? r : null; }, 10000, 200);
  t.check(!!mixed3 && mixed3.map((r) => r.mark).join(',') === 'Codex,Claude Code,OpenCode',
    'Recent sessions on a Codex page with a row of each agent: each row starts with its own agent\'s mark, the Codex row with Codex\'s', mixed3);
  await picture(t, path.join(t.out, 'compare', 'recent-sessions-mixed.png'), frame);
  await close(t);
}

/* Closes the tabs of Codex's own page (openOfficial), which are not chat tabs of Agent Tower's. */
const closeOfficial = (call) => call('const t = vscode.window.tabGroups.all.flatMap((g) => g.tabs).filter((x) => x.input instanceof vscode.TabInputCustom && x.input.uri.scheme === "openai-codex"); if (t.length) await vscode.window.tabGroups.close(t); return t.length;').catch(() => 0);

/* `part` the step (PARTS) whose cases it pictures. */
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
  /* index.json lists the cases of both steps: what the other step wrote there stays. */
  const indexFile = path.join(out, 'compare', 'index.json');
  let others = [];
  try { others = JSON.parse(fs.readFileSync(indexFile, 'utf8')).cases.filter((g) => !PARTS[part](String(g.case).split('/')[0])); } catch (_) { /* none yet */ }
  for (const c of prepared.cases.filter((x) => PARTS[part](x.module))) {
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
  const last = 'The editor area after the last comparison closed its tabs: no editor open, the window otherwise as the step found it.';
  if (part !== STEP) { await shot('cx-compare-work-items-last', { features: ['codex compare'], part: EDITOR, expect: last }); return; }
  await recentMarks(t);
  await shot('cx-compare-last', { features: ['codex compare'], part: EDITOR, expect: last });
}

module.exports = { run: ownTabsClosed(run, closeOfficial), prepare, wanted, official, towerId, casesOf, startModel, writeConfig, joinTables, openOfficial, openTower, scrollToText, picture, close, settled, dismissDialogs, areaOf, differ, MOVING, STEP, PARTS, OFFICIAL };
