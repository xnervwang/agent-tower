// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * The model file beside a conversation's plan, <plans>/<session id>.model.json (Agent Tower's docs/protocol.md, "Model
 * files"), which a supervisor's list and supervise_peek read:
 *
 *   { format: 1, agent: <source id>, writtenAt, model, label, effort, choices: [{ model, label, efforts }], change }
 *
 * `agent` is this extension's source id in use, 'opencode' or 'opencode-plus' (src/host/source-id.js). `model` is the
 * <provider>/<model> the next message goes to, `label` the model picker's name for it and `effort` the
 * value of OpenCode's effort option, '' when it offers none. `choices` are the models the picker shows, each with the
 * efforts its ModelInfo lists (`efforts`, which Codex gives for every model); a model whose ModelInfo has none gets the
 * conversation's effort values when it is the current one and none otherwise, since OpenCode lists the efforts of the
 * conversation's current model only. With more than MAX_CHOICES the
 * file has no `choices`: a supervisor's request is checked against them, and one cut from the list would be refused,
 * so this extension judges the model instead (src/host/set-model.js).
 * A Claude Code or Codex conversation's file (deps.as) has that agent's source id as `agent`, and its model ids, in
 * `model`, `choices` and `change`, as that agent names them, without the engine's prefix (codex/<model> is written
 * <model>); its `choices` are that agent's models only. read() gives them back with the prefix, as the picker names them.
 * `change` is the latest change a supervisor asked for. It stays while the model and effort are the ones it set and
 * goes once the user picks others. A change made while no window showed the conversation also has `told: false` until
 * the window that next shows the conversation has told the user.
 * A change made here that sets an effort is the model and effort the conversation's next message uses, which the
 * conversation may report only later: a turn that runs keeps the old model's efforts until it ends, and one run in the
 * conversation host reports each of the change's steps as it gets there. Until the conversation reports them, the file
 * keeps saying that, with the change, as Codex's own extension keeps the settings it set for a conversation until Codex
 * reports others. Codex reports each step of the change again once it has taken it, so the conversation may report a
 * step it passed through after it reported the change's model and effort. What it reports counts as the user's own pick,
 * and the change goes, once a turn has started since, when it names a model the change neither set nor left, or when,
 * after it reported the change's model and effort, it reports a model and effort the change did not pass through.
 *
 * Written when a conversation opens here, when its model or effort changes and when a turn ends, through a temporary
 * file, and only when something other than writtenAt differs. Deleting the conversation deletes it (src/workplan
 * removePlan).
 */
const fs = require('fs');
const path = require('path');

const FORMAT = 1;
const ownId = require('./source-id');
const SUFFIX = '.model.json';
const MAX_TEXT = 200;
const MAX_CHOICES = 200;
const MAX_EFFORTS = 10;
const SESSION_ID = /^[A-Za-z0-9][A-Za-z0-9_-]{0,199}$/;

const text = (v) => (typeof v === 'string' ? v.slice(0, MAX_TEXT) : '');
const fullId = (m) => (String(m.id).includes('/') || !m.providerId ? String(m.id) : `${m.providerId}/${m.id}`);

/* The model and effort conversation `conv` (src/host/model-choice.js) uses now, and the values its effort option lists. */
function currentOf(conv) {
  let model = '';
  try { model = String(conv.modelName || (typeof conv.getModel === 'function' ? conv.getModel() : '') || ''); } catch (_) { model = ''; }
  let options = [];
  try { options = typeof conv.options === 'function' ? conv.options() || [] : []; } catch (_) { options = []; }
  const o = Array.isArray(options) ? options.find((x) => x && x.id === 'effort') : null;
  const efforts = o && Array.isArray(o.values) ? o.values.map((v) => v && v.value).filter((v) => typeof v === 'string' && v) : [];
  return { model, effort: o && typeof o.value === 'string' ? o.value : '', efforts };
}

/* `models` is what the picker shows (ModelInfo[]): each lists the efforts its ModelInfo gives, or, without them, the one
   named `model` gets `efforts`. [] for more than MAX_CHOICES. */
function choicesOf(models, model, efforts) {
  const out = [];
  const seen = new Set();
  for (const m of Array.isArray(models) ? models : []) {
    if (!m || !m.id) continue;
    const id = text(fullId(m));
    if (seen.has(id)) continue;
    seen.add(id);
    const own = Array.isArray(m.efforts) ? m.efforts.filter((e) => typeof e === 'string' && e) : [];
    const listed = own.length ? own : id === model ? efforts : [];
    out.push({ model: id, label: text(m.name || m.id) || id, efforts: listed.slice(0, MAX_EFFORTS).map(text) });
  }
  return out.length > MAX_CHOICES ? [] : out;
}

/* The picker's name for `model`. A conversation can report its model without the context-size suffix the picker's id
   has ("[1m]"), or with one the picker's id has not: the same model then. */
const bare = (id) => String(id || '').replace(/\[[^\]]*\]$/, '');
const labelOf = (models, model) => {
  const list = (Array.isArray(models) ? models : []).filter((x) => x && x.id);
  const m = list.find((x) => fullId(x) === model || x.id === model) || list.find((x) => bare(fullId(x)) === bare(model) || bare(x.id) === bare(model));
  return text((m && (m.name || m.id)) || model);
};

/* The file's content with writtenAt left out, to compare with what is on disk. */
const body = (rec) => JSON.stringify(Object.assign({}, rec, { writtenAt: 0 }));

/*
 * deps:
 *   dir(id)             the plans folder of conversation `id`
 *   models(current)     the models the picker shows now, `current` kept among them (src/host/models.js shown)
 *   told(id, change, record, title)  optional: called when a window shows the conversation and its `change` has
 *                       `told: false`; `title` is the conversation's own title, for when nothing else names it yet
 *   as(id)              optional: { agent, prefix } for a conversation of another agent: its source id, and the prefix
 *                       of its model ids in the picker ('codex/'); null for this extension's own
 *   now(), log(line)
 */
function createModelFiles(deps) {
  const now = deps.now || Date.now;
  /* What a supervisor's change made here set for each conversation's next message, when it set an effort: { model,
     effort, from, change, steps, reported, started }, `steps` the models and efforts the conversation reported on the
     change's way there, `reported` once it has reported them, `started` once a turn has started since. */
  const nexts = new Map();
  const log = (line) => { try { if (deps.log) deps.log(line); } catch (_) { /* not logged */ } };
  const models = (current) => { try { return deps.models(current) || []; } catch (_) { return []; } };
  const asOf = (id) => {
    try { const a = typeof deps.as === 'function' ? deps.as(id) : null; return a && typeof a.agent === 'string' && a.agent && typeof a.prefix === 'string' && a.prefix ? a : null; } catch (_) { return null; }
  };

  function fileOf(id) {
    return SESSION_ID.test(String(id || '')) ? path.join(deps.dir(id), `${id}${SUFFIX}`) : '';
  }

  /* The model ids of `rec` as the file has them (`out`) or as the picker does: another agent's without its prefix. */
  function ids(id, rec, out) {
    const a = rec ? asOf(id) : null;
    if (!a) return rec;
    const conv = (m) => (typeof m !== 'string' || !m ? m : out ? (m.startsWith(a.prefix) ? m.slice(a.prefix.length) : m) : (m.startsWith(a.prefix) ? m : a.prefix + m));
    const r = Object.assign({}, rec, { model: conv(rec.model) });
    if (Array.isArray(rec.choices)) r.choices = rec.choices.map((c) => (c && typeof c === 'object' ? Object.assign({}, c, { model: conv(c.model) }) : c));
    if (rec.change && typeof rec.change === 'object' && rec.change.from && typeof rec.change.from === 'object') {
      r.change = Object.assign({}, rec.change, { from: Object.assign({}, rec.change.from, { model: conv(rec.change.from.model) }) });
    }
    return r;
  }

  /* The file as it is on disk, or null. */
  function readFile(id) {
    const f = fileOf(id);
    if (!f) return null;
    try {
      const v = JSON.parse(fs.readFileSync(f, 'utf8'));
      return v && typeof v === 'object' && v.format === FORMAT ? v : null;
    } catch (_) { return null; }
  }

  /* The file as written, with the model ids as the picker names them, or null. */
  function read(id) {
    return ids(id, readFile(id), false);
  }

  function put(id, rec) {
    const f = fileOf(id);
    if (!f) return false;
    const was = readFile(id);
    const out = ids(id, rec, true);
    if (was && body(was) === body(out)) return false;
    try {
      fs.mkdirSync(path.dirname(f), { recursive: true });
      const tmp = `${f}.${process.pid}.tmp`;
      fs.writeFileSync(tmp, JSON.stringify(out));
      fs.renameSync(tmp, f);
      return true;
    } catch (e) { log(`writing the model file of ${id} failed: ${e.message}`); return false; }
  }

  function recordOf(id, cur, change) {
    const a = asOf(id);
    /* Another agent's conversation switches to its own agent's models only (src/host/set-model.js). */
    const list = a ? models(cur.model).filter((m) => m && m.id && fullId(m).startsWith(a.prefix)) : models(cur.model);
    const rec = { format: FORMAT, agent: a ? a.agent : ownId.current(), writtenAt: now(), model: text(cur.model), label: labelOf(list, cur.model), effort: text(cur.effort) };
    const choices = choicesOf(list, rec.model, cur.efforts || []);
    if (choices.length) rec.choices = choices;
    const was = change === undefined ? read(id) : null;
    const kept = change !== undefined ? change
      : was && was.change && typeof was.change === 'object' && was.model === rec.model && was.effort === rec.effort ? was.change : null;
    if (kept) rec.change = kept;
    return rec;
  }

  /* Writes the file of conversation `id`, open here as `conv`. With `change` (an object, or null for none) the file
     records that change; `over` replaces fields of what the conversation reports now. */
  function write(id, conv, change, over) {
    const reported = currentOf(conv);
    const cur = Object.assign({}, reported, over || null);
    const step = (m, e) => `${m}\n${e}`;
    let kept = change;
    const next = nexts.get(id);
    if (change !== undefined) {
      const set = !!over && typeof over.effort === 'string' && !!over.effort;
      const from = (change && change.from) || {};
      if (change && typeof change === 'object' && set) {
        nexts.set(id, { model: cur.model, effort: cur.effort, from, change, reported: false, started: false,
          steps: new Set([step(from.model, from.effort), step(cur.model, from.effort), step(reported.model, reported.effort)]) });
      } else nexts.delete(id);
    } else if (next) {
      const from = next.from || {}, now_ = step(cur.model, cur.effort);
      if (cur.model === next.model && cur.effort === next.effort) { next.reported = true; kept = next.change; }
      else if (next.started || (cur.model !== next.model && cur.model !== from.model) || (next.reported && !next.steps.has(now_))) nexts.delete(id);
      else { if (!next.reported) next.steps.add(now_); cur.model = next.model; cur.effort = next.effort; kept = next.change; }
    }
    const rec = recordOf(id, cur, kept);
    if (rec.change && rec.change.told === false) {
      const { told, ...rest } = rec.change;
      rec.change = rest;
      let title = '';
      try { title = typeof conv.title === 'string' ? conv.title : ''; } catch (_) { title = ''; }
      try { if (typeof deps.told === 'function') deps.told(id, rest, rec, title); } catch (_) { /* not told */ }
    }
    return put(id, rec);
  }

  /* Writes the file of a conversation no window shows, with `cur` ({ model, effort }): what it gets when it next
     opens. */
  function writeKept(id, cur, change) {
    const was = read(id);
    const rec = recordOf(id, { model: cur.model, effort: cur.effort, efforts: [] }, change);
    /* The earlier file's choices: a file written while the conversation was open lists the efforts of its model. */
    if (was && Array.isArray(was.choices) && was.choices.length) rec.choices = was.choices;
    return put(id, rec);
  }

  /* Keeps the file of `conv` current until the returned function is called. */
  function track(id, conv) {
    let due = null;
    const soon = () => {
      if (due) return;
      due = setTimeout(() => { due = null; write(id, conv); }, 0);
    };
    let off = null;
    try {
      off = conv && typeof conv.on === 'function' ? conv.on((ev) => {
        /* The next message has gone: what the conversation reports from now on is what it uses. */
        if (ev && ev.type === 'turnStart' && nexts.has(id)) nexts.get(id).started = true;
        if (ev && (ev.type === 'ui.model' || ev.type === 'options' || ev.type === 'turnEnd')) soon();
      }) : null;
    } catch (_) { off = null; }
    write(id, conv);
    return () => {
      if (due) { clearTimeout(due); due = null; }
      nexts.delete(id);
      try { if (typeof off === 'function') off(); else if (off && off.dispose) off.dispose(); } catch (_) { /* gone */ }
    };
  }

  return { fileOf, read, write, writeKept, track, currentOf };
}

module.exports = { createModelFiles, currentOf, choicesOf, FORMAT, SUFFIX, MAX_CHOICES, MAX_EFFORTS };

/* Read when asked: the id is picked at activation, after this module has loaded (src/host/source-id.js). */
Object.defineProperty(module.exports, 'AGENT', { enumerable: true, get: () => ownId.current() });
