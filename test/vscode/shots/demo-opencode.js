// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * The OpenCode conversations of the README screenshots (test/vscode/readme-shots.js), with no OpenCode and no model:
 * the demo pack's OpenCode database is read once, before the window opens, and the window's OpenCode engine is the chat
 * window test's fake backend (chat/test/vscode/fake-backend.js) holding those conversations.
 *
 * seed(o) reads the sessions, messages and parts of the database with python3's sqlite3 module (Node 22 has node:sqlite
 * only from 22.13), turns each session into the session/update payloads OpenCode 2 replays it with on session/load,
 * and has the chat's own mapper (chat/src/opencode/mapper.js) turn those into the events the fake keeps, each dated as
 * OpenCode dated its part. Paths and times go through o.fix and o.shift, as the Claude Code and Codex records do. It
 * writes the fake's fake-backend.json and, beside it, demo-opencode.json: the model list OpenCode Agent Plus kept for
 * the pack, the model and the OpenCode version the conversations were recorded with.
 *
 * Required as the module AGENT_TOWER_CHAT_TEST_BACKEND names, it is the fake backend with that model list, model and
 * version in place of the fake's own, so that the pages name the models and the version of the recording.
 *
 * No picture names a real model: standIns() gives each model of the pack's list a stand-in, and seed() takes the list,
 * the sessions' models and their words through it, as readme-shots.js takes the model the window starts with
 * (agentTower.chat.openCodeNewConversationModel) and shots/shared.js the files OpenCode Agent Plus kept.
 */
const cp = require('child_process');
const fs = require('fs');
const path = require('path');

const REPO = path.join(__dirname, '..', '..', '..');
const fake = require(path.join(REPO, 'chat', 'test', 'vscode', 'fake-backend.js'));
const mapper = require(path.join(REPO, 'chat', 'src', 'opencode', 'mapper.js'));

const STATE = 'demo-opencode.json';
const chatHome = () => process.env.AGENT_TOWER_CHAT_HOME || '';

/* The rows of the three tables, as JSON; the database is opened read only, as it lies in a pack that is not written. */
const DUMP = `
import json, sqlite3, sys
db = sqlite3.connect('file:' + sys.argv[1] + '?mode=ro&immutable=1', uri=True)
db.row_factory = sqlite3.Row
rows = lambda q: [dict(r) for r in db.execute(q)]
json.dump({'sessions': rows('select * from session_v2'),
  'messages': rows('select id, session_id, type, seq, time_created, data from session_message order by seq'),
  'parts': rows('select message_id, session_id, ordinal, type, time_created, time_updated, data from session_part order by ordinal')}, sys.stdout)
`;
function dump(db) {
  const r = cp.spawnSync('python3', ['-I', '-c', DUMP, db], { encoding: 'utf8', maxBuffer: 256 << 20 });
  if (r.status !== 0) throw new Error(`reading ${db}: ${r.stderr || r.error}`);
  return JSON.parse(r.stdout);
}

/* The names of the stand-in models, in the order standIns() gives them out: plain, with no version, as a default model
   is named. */
const STAND_IN_NAMES = Object.freeze(['Standard', 'Fast', 'Large', 'Compact', 'Balanced', 'Lite', 'Plus', 'Pro', 'Mini', 'Max', 'Core', 'Prime']);

/*
 * The stand-ins for the models of `models`, the model list OpenCode Agent Plus kept for the pack (opencode-models.json:
 * { current, option: { options: [{ value: '<provider>/<model>', name: '<vendor>/<name>' }] }, contextWindows }), with
 * `recorded` (pack.json's opencode.model) the model the conversations ran on: { models, model, rewrite }. Each model
 * becomes stand-in-<n> of its provider named STAND_IN_NAMES[n - 1], `recorded` first; `models` is the list with each
 * replaced, `model` the stand-in of `recorded`, and rewrite(text) puts each one's stand-in in place of its id and its
 * name in `text`, with or without the provider or vendor before them, the longest first so that no name inside another
 * is cut.
 */
function standIns(models, recorded = '') {
  const opts = models && models.option && Array.isArray(models.option.options) ? models.option.options : [];
  const flat = [];
  for (const o of opts) { if (o && Array.isArray(o.options)) flat.push(...o.options); else if (o) flat.push(o); }
  const named = new Map(flat.filter((o) => typeof o.value === 'string' && o.value).map((o) => [o.value, String(o.name || '')]));
  const values = [...new Set([...(recorded ? [String(recorded)] : []), ...named.keys(), ...(models && models.current ? [String(models.current)] : [])])];
  const pairs = [];
  values.forEach((value, i) => {
    const slash = value.indexOf('/');
    const provider = slash > 0 ? value.slice(0, slash) : '';
    const id = `stand-in-${i + 1}`;
    const name = STAND_IN_NAMES[i] || `Stand-in ${i + 1}`;
    pairs.push([value, provider ? `${provider}/${id}` : id]);
    if (provider) pairs.push([value.slice(slash + 1), id]);
    const label = named.get(value) || '';
    const ls = label.indexOf('/');
    if (label) pairs.push([label, ls > 0 ? `${label.slice(0, ls)}/${name}` : name]);
    if (ls > 0) pairs.push([label.slice(ls + 1), name]);
  });
  pairs.sort((a, b) => b[0].length - a[0].length);
  const rewrite = (text) => pairs.reduce((t, [from, to]) => t.split(from).join(to), String(text));
  return { models: models ? JSON.parse(rewrite(JSON.stringify(models))) : null, model: recorded ? rewrite(recorded) : '', rewrite };
}

/* The ACP tool kind OpenCode 2 gives each of its tools. */
const KIND = { shell: 'execute', bash: 'execute', read: 'read', list: 'read', edit: 'edit', write: 'edit', patch: 'edit', apply_patch: 'edit',
  glob: 'search', grep: 'search', webfetch: 'fetch' };
const json = (s) => { try { return JSON.parse(s); } catch (_) { return {}; } };
const textOf = (content) => (Array.isArray(content) ? content.filter((c) => c && c.type === 'text').map((c) => String(c.text || '')).join('') : '');

/*
 * The events of one session: its user messages, and of each reply its reasoning, text and tool calls in their order,
 * then the session's running cost as usage. A turn begins at its message and ends with its last part.
 */
function sessionEvents(session, messages, parts, { fix, shift }) {
  let clock = 0;
  const m = mapper.createMapper({ now: () => clock });
  const out = [];
  const push = (evs) => { for (const e of evs) out.push(e); };
  const byMessage = new Map();
  for (const p of parts) { if (!byMessage.has(p.message_id)) byMessage.set(p.message_id, []); byMessage.get(p.message_id).push(p); }
  let cost = 0;
  m.replayStart();
  for (const msg of messages.filter((x) => x.session_id === session.id)) {
    const data = json(msg.data);
    if (msg.type === 'user') {
      clock = shift(msg.time_created);
      push(m.update({ sessionUpdate: 'user_message_chunk', messageId: msg.id, content: { type: 'text', text: fix(String(data.text || '')) } }));
      continue;
    }
    if (msg.type !== 'assistant') continue;
    for (const p of (byMessage.get(msg.id) || []).sort((a, b) => a.ordinal - b.ordinal)) {
      const d = json(p.data);
      clock = shift(p.time_created);
      if (p.type === 'reasoning' && d.text) push(m.update({ sessionUpdate: 'agent_thought_chunk', messageId: msg.id, content: { type: 'text', text: fix(d.text) } }));
      else if (p.type === 'text' && d.text) push(m.update({ sessionUpdate: 'agent_message_chunk', messageId: msg.id, content: { type: 'text', text: fix(d.text) } }));
      else if (p.type === 'tool') {
        const st = d.state || {};
        const input = json(fix(JSON.stringify(st.input || {})));
        const kind = KIND[d.name] || 'other';
        const loc = input.path || input.filePath;
        push(m.update({ sessionUpdate: 'tool_call', toolCallId: d.id, name: d.name, title: fix(String(st.title || d.name)), kind, status: 'pending', rawInput: input,
          ...(loc ? { locations: [{ path: loc }] } : {}) }));
        clock = shift(p.time_updated || p.time_created);
        const text = fix(textOf(st.content) || String(st.output || ''));
        const failed = st.status === 'error' || st.status === 'failed';
        push(m.update({ sessionUpdate: 'tool_call_update', toolCallId: d.id, status: failed ? 'failed' : 'completed', title: fix(String(st.title || d.name)), kind,
          rawOutput: failed ? { error: text } : { output: text, metadata: json(fix(JSON.stringify(st.metadata || {}))) },
          content: [{ type: 'content', content: { type: 'text', text } }] }));
      }
    }
    const t = data.tokens || {};
    const cache = t.cache || {};
    cost += Number(data.cost) || 0;
    push(m.update({ sessionUpdate: 'usage_update', used: (t.input || 0) + (t.output || 0) + (t.reasoning || 0) + (cache.read || 0) + (cache.write || 0), cost: { amount: cost, currency: 'USD' } }));
  }
  push(m.replayEnd());
  /* The mapper dates a turn's start and end by the clock when it sees them: the next message's time for the end. */
  let start = null, last = 0;
  for (const e of out) {
    if (e.type === 'turnStart') { start = e; last = e.at; } else if (e.type === 'userMessage' && start) { e.at = start.at; } else if (e.type === 'turnEnd') { e.at = last; start = null; } else if (typeof e.at === 'number') last = Math.max(last, e.at);
  }
  return out;
}

/*
 * Writes <chatHome>/fake-backend.json with the database's sessions, their folder `folder` and their ids as `fix` gives
 * them, and demo-opencode.json from
 * the pack's model list (`models`, the model option OpenCode Agent Plus kept), `version` and `program`. The list, each
 * session's model and title and the words of its events go through `rewrite`, standIns()'s, so that they name the
 * stand-in models.
 */
function seed({ db, chatHome: home, folder, fix, shift, models, version, program, rewrite = (text) => text }) {
  const d = dump(db);
  const sessions = {};
  const words = (text) => rewrite(fix(text));
  models = models ? JSON.parse(rewrite(JSON.stringify(models))) : models;
  for (const s of d.sessions) {
    const model = json(s.model || '{}');
    const events = sessionEvents(s, d.messages, d.parts, { fix: words, shift });
    const users = events.filter((e) => e.type === 'userMessage' && !e.synthetic).map((e) => e.at);
    const ends = events.filter((e) => e.type === 'turnEnd').map((e) => e.at);
    /* The session's id as the window has it: o.fix gives each conversation its new id. */
    const id = fix(s.id);
    sessions[id] = { id, title: rewrite(s.title || ''), cwd: folder, createdAt: shift(s.time_created), lastActiveAt: shift(s.time_updated),
      lastUserAt: users.length ? users[users.length - 1] : 0, lastReplyAt: ends.length ? ends[ends.length - 1] : 0,
      model: model.providerID && model.id ? rewrite(`${model.providerID}/${model.id}`) : '', events, cost: Number(s.cost) || 0,
      tokensIn: Number(s.tokens_input) || 0, tokensOut: Number(s.tokens_output) || 0, ...(s.parent_id ? { parent: fix(s.parent_id) } : {}) };
  }
  fs.mkdirSync(home, { recursive: true });
  fs.writeFileSync(path.join(home, 'fake-backend.json'), JSON.stringify({ sessions }));
  const list = mapper.modelsFromConfig(models && models.option ? [models.option] : []);
  fs.writeFileSync(path.join(home, STATE), JSON.stringify({ models: list.models, current: (models && models.current) || '', version, program }, null, 1));
  return Object.keys(sessions);
}

/* The fake backend, with the recording's models and OpenCode in place of its own. */
function createOpenCode(opts) {
  const oc = fake.createOpenCode(opts);
  let state = {};
  try { state = JSON.parse(fs.readFileSync(path.join(chatHome(), STATE), 'utf8')); } catch (_) { return oc; }
  const v = /^(\d+)\.(\d+)\.(\d+)/.exec(String(state.version || '')) || [];
  const version = { major: Number(v[1]) || 2, minor: Number(v[2]) || 0, patch: Number(v[3]) || 0, text: String(state.version || '') };
  const models = Array.isArray(state.models) ? state.models : [];
  const first = models.find((x) => x.id === state.current) || models[0];
  const program = String(state.program || '');
  return Object.assign(oc, {
    detect: () => ({ path: program, version, line: version.major }),
    info: () => ({ ...oc.info(), path: program, version, agent: { name: 'build' } }),
    ...(models.length ? { listModels: () => models, defaultModel: () => first } : {}),
  });
}

module.exports = { createOpenCode, seed, sessionEvents, standIns, STAND_IN_NAMES };
