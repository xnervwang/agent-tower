// BSD 3-Clause License
// Copyright (c) 2026-2027, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * The model and effort a new conversation starts with where its caller names none, the same for every agent and every
 * way a conversation is started: the router's createSession (src/engines/index.js), in a window and in the
 * conversation host, calls pick() before the engine makes the conversation.
 *
 * Each agent has two settings (SETTINGS), the model and the effort of its new conversations, which a window gives its
 * engine as `newModel` and `newEffort` of the engine's own settings object (registry.js ownSettings). An empty one is
 * "the last one used", as the agent's own panel starts a new conversation; any other value is the model id (as that
 * agent lists it: provider/model for OpenCode, without the engine's prefix for the others) or the effort level every
 * new conversation of the agent starts with. A model or effort the caller names (a supervisor's, a scheduled task's, a
 * pick on a page that waited for its first message) is used for that conversation alone.
 *
 * The last one used:
 *   Claude Code   its model and effort are what its user settings.json names, which its program reads as it starts:
 *                 `model`, and the effort kept for each model (modelSettings.<model>.effortLevel, else effortLevel). The
 *                 engine is given neither.
 *   Codex         its model is the one config.toml names, which the engine reads (codex/new-choice.js); its effort the
 *                 one kept here for that model, else config.toml's single model_reasoning_effort. The engine is given
 *                 the efforts kept here by model (`effortFor`), since only it knows the model config.toml names.
 *   OpenCode      the model kept here, while OpenCode still lists it, at the effort kept here for it.
 *   Antigravity   the same as OpenCode.
 * The models and efforts kept here are in KEPT_FILE of the chat pages' folder (chat/src/paths.js root(), one for every
 * window of the machine's user, which the conversation host reads too): { format, codex: { efforts }, opencode: { model,
 * efforts }, antigravity: { model, efforts } }, `efforts` { [model]: effort } of at most EFFORTS_KEPT models, the one
 * given an effort last last. The windows keep a pick made on a chat page (keep()) unless the setting of that part is a
 * fixed value.
 *
 * A fixed model the agent no longer lists here, or a fixed effort the conversation's model does not take, is passed
 * over: the conversation starts as with "the last one used", and pick() says why in `notes`, which the window that
 * started it shows on its page (noteText()). So is a model kept here as the last one used that Antigravity no longer
 * lists: the conversation starts on agy's own default model, and a note says so (OpenCode asks for a model with the
 * conversation's first message then, which says it: ASKS_FIRST). A model is judged listed only once the agent has
 * listed its models: a Claude Code list that is the engine's own fallback (no entry `known`) or an empty list judges
 * nothing.
 *
 *   SETTINGS[engine]                { model, effort }: the names of the two settings under agentTower.chat
 *   modelIdOf(engine, value)        a setting's model as the router takes it (claude/<model> for Claude Code)
 *   valueOf(engine, modelId)        a model id as the setting holds it (without the engine's prefix)
 *   createKept({ file })            { read(engine), keep(engine, { model, effort, asLast }), clear(engine) }, the file of
 *                                   what was used last
 *   pick({ engine, asked, fixed, kept, models })
 *                                   { model, effort, effortFor, notes }: `asked` the caller's { model, effort },
 *                                   `fixed` the settings' { model, effort }, `kept` read(engine), `models` the agent's
 *                                   ModelInfo[] (null when not listed); `model` and `effort` what to give the engine,
 *                                   '' for none; `effortFor` Codex's { fixed, byModel }, or null
 *   checkAfter(engine, chosen, conv)  the notes of a fixed effort the conversation did not take, once made, where its
 *                                   model's levels were not known to pick()
 *   noteText(engine, note)          the words of a note
 *   openNoteText(engine, { part, value })
 *                                   the words of a note about an existing conversation that had no model or no effort
 *                                   of its own to open with, and opens with those of new conversations
 *                                   (src/engines/claude/index.js chosenFor)
 *
 * No editor API here.
 */
const fs = require('fs');
const path = require('path');
const registry = require('./registry');
const { writeAtomic } = require('../files');
const chatPaths = require('../../chat/src/paths');

/* The engines a new conversation can start with (registry.js settingsDeclared). */
const DECLARED = registry.ENGINES.filter((d) => d.settingsDeclared);
const SETTINGS = Object.freeze(Object.fromEntries(DECLARED.map((d) => [d.id,
  Object.freeze({ model: `${d.settingsName}NewConversationModel`, effort: `${d.settingsName}NewConversationEffort` })])));
/* What Agent Tower keeps of each agent's last pick (registry.js keepsLastModel, keepsLastEffort): Claude Code's and
   Codex's models are their own files'. */
const KEPT = Object.freeze(Object.fromEntries(DECLARED.map((d) => [d.id, Object.freeze({ model: d.keepsLastModel, effort: d.keepsLastEffort })])));
const KEPT_FILE = 'new-conversations.json';
const FORMAT = 1;
const EFFORTS_KEPT = 100;
const MAX = 200;
/* The agents whose new conversation with no model to start on asks for one with its first message (chat/src/host/
   models.js startListed) rather than starting on a default of the program's own. */
const ASKS_FIRST = new Set(['opencode']);

const str = (v, max = MAX) => (typeof v === 'string' ? v.trim().slice(0, max) : '');
const prefixOf = (engine) => { try { return registry.byId(engine).modelPrefix || ''; } catch (_) { return ''; } };
/* A model as the setting of `engine` holds it: without the engine's prefix, which a value may carry. */
function valueOf(engine, model) {
  const v = str(typeof model === 'object' && model ? model.id : model);
  const p = prefixOf(engine);
  return p && v.startsWith(p) ? v.slice(p.length) : v;
}
const modelIdOf = (engine, value) => { const v = valueOf(engine, value); return v ? `${prefixOf(engine)}${v}` : ''; };
/* Whether ModelInfo `m` is model `value` of `engine`: its id, the part of it after the provider, or its invokeId. */
function isModel(engine, m, value) {
  if (!m || !value) return false;
  const id = String(m.id || '');
  const full = id.includes('/') || !m.providerId ? id : `${m.providerId}/${id}`;
  return valueOf(engine, full) === value || valueOf(engine, id) === value || String(m.invokeId || '') === value;
}

function createKept({ file = path.join(chatPaths.root(), KEPT_FILE), log = () => {} } = {}) {
  let cache = { sig: null, data: {} };
  function load() {
    let sig = '';
    try { const st = fs.statSync(file); sig = `${st.ino}:${st.size}:${st.mtimeMs}`; } catch (_) { cache = { sig: null, data: {} }; return cache.data; }
    if (sig === cache.sig) return cache.data;
    let data = {};
    try {
      const d = JSON.parse(fs.readFileSync(file, 'utf8'));
      if (d && typeof d === 'object' && d.format === FORMAT) data = d;
    } catch (_) { data = {}; }
    cache = { sig, data };
    return data;
  }
  const efforts = (v) => Object.fromEntries(Object.entries(v && typeof v === 'object' && !Array.isArray(v) ? v : {})
    .filter(([k, e]) => str(k) && typeof e === 'string' && str(e, 40)).map(([k, e]) => [k, str(e, 40)]));
  function read(engine) {
    const own = KEPT[engine];
    const d = load()[engine];
    if (!own || !d || typeof d !== 'object') return { model: '', efforts: {} };
    return { model: own.model ? str(d.model) : '', efforts: own.effort ? efforts(d.efforts) : {} };
  }
  /* Keeps `model` as the last one used, where Agent Tower keeps it (unless `asLast` is false), and `effort` as the one
     last used with it. Returns whether the file changed. */
  function keep(engine, { model, effort, asLast = true } = {}) {
    const own = KEPT[engine];
    const m = valueOf(engine, model);
    const e = str(effort, 40);
    const last = !!own && own.model && asLast !== false;
    if (!own || !m || (!last && !(own.effort && e))) return false;
    const all = { ...load() };
    const was = read(engine);
    const next = { ...(own.model ? { model: last ? m : was.model } : {}), efforts: was.efforts };
    if (own.effort && e) {
      const list = Object.entries(next.efforts).filter(([k]) => k !== m);
      list.push([m, e]);
      next.efforts = Object.fromEntries(list.slice(-EFFORTS_KEPT));
    }
    if (JSON.stringify(next) === JSON.stringify({ ...(own.model ? { model: was.model } : {}), efforts: was.efforts })) return false;
    all[engine] = next;
    return write(all, engine);
  }
  /* Forgets what is kept for `engine`. */
  function clear(engine) {
    const all = { ...load() };
    if (!all[engine]) return false;
    delete all[engine];
    return write(all, engine);
  }
  function write(all, engine) {
    all.format = FORMAT;
    try {
      fs.mkdirSync(path.dirname(file), { recursive: true });
      writeAtomic(file, `${JSON.stringify(all)}\n`, 0o600);
      cache = { sig: null, data: {} };
      return true;
    } catch (err) {
      log(`the model and effort for new ${registry.labelOf(engine) || engine} conversations could not be kept: ${(err && err.message) || err}`);
      return false;
    }
  }
  return { read, keep, clear, file };
}

function pick({ engine, asked = {}, fixed = {}, kept = {}, models = null } = {}) {
  const own = KEPT[engine] || { model: false, effort: false };
  const list = Array.isArray(models) ? models.filter((m) => m && registry.ofModel(m) === engine) : [];
  /* Whether the agent has listed its models, so that one missing from the list is not there. */
  const settled = list.length > 0 && (engine !== 'claude' || list.some((m) => m.known === true));
  const entryOf = (v) => (v && settled ? list.find((m) => isModel(engine, m, v)) || null : null);
  /* Whether the model takes effort `e`: one whose entry names its efforts takes those alone. */
  const takes = (v, e) => { const en = entryOf(v); return !en || !Array.isArray(en.efforts) || en.efforts.includes(e); };
  const notes = [];
  const askedModel = valueOf(engine, asked.model);
  const fixedModel = valueOf(engine, fixed.model);
  const fixedEffort = str(fixed.effort, 40);
  let model = askedModel;
  if (!model && fixedModel) {
    if (!settled || entryOf(fixedModel)) model = fixedModel;
    else notes.push({ part: 'model', value: fixedModel });
  }
  if (!model && own.model && kept.model && entryOf(kept.model)) model = kept.model;
  /* No model to start on once the agent has listed its models: the program's default takes the place of the model kept
     as the last one used, which it no longer lists, and that is said; where a fixed model was passed over, its note
     says so in place of the last one used. */
  const keptModel = valueOf(engine, kept.model);
  if (!model && own.model && settled && !askedModel && !ASKS_FIRST.has(engine)) {
    const fixedNote = notes.find((n) => n.part === 'model');
    if (fixedNote) fixedNote.then = 'default';
    else if (keptModel) notes.push({ part: 'kept', value: keptModel });
  }
  const byModel = kept.efforts && typeof kept.efforts === 'object' ? kept.efforts : {};
  let effort = str(asked.effort, 40);
  let effortFor = null;
  if (!effort) {
    if (fixedEffort && model && settled && !takes(model, fixedEffort)) notes.push({ part: 'effort', value: fixedEffort, model });
    else if (fixedEffort && (model || engine !== 'codex')) effort = fixedEffort;
    if (!effort && model && own.effort && byModel[model] && takes(model, byModel[model])) effort = byModel[model];
    /* Codex alone decides the model config.toml names: it gets the fixed effort, else the ones kept by model. */
    if (!effort && !model && engine === 'codex' && (fixedEffort || Object.keys(byModel).length)) {
      effortFor = { ...(fixedEffort ? { fixed: fixedEffort } : {}), byModel: { ...byModel } };
    }
  }
  /* `fixedEffort`: the fixed effort given to the engine unchecked, which checkAfter() looks for once it is made. */
  const unchecked = fixedEffort && (effort === fixedEffort || (effortFor && effortFor.fixed)) && !(model && settled && entryOf(model) && Array.isArray(entryOf(model).efforts));
  return { model: model ? modelIdOf(engine, model) : '', effort, effortFor, notes, ...(unchecked ? { fixedEffort } : {}) };
}

/* A conversation `conv` given a fixed effort its model's list did not let pick() check (chosen.fixedEffort) does not
   run at it: its effort option lists levels without it, or, for one Codex decided the model of (effortFor), it runs at
   another. Claude Code's options are not read: before its program starts they say nothing of the model's levels. */
function checkAfter(engine, chosen, conv) {
  const want = chosen && chosen.fixedEffort;
  if (!want || !conv || engine === 'claude') return [];
  let o = null;
  let model = '';
  try { o = (typeof conv.options === 'function' ? conv.options() || [] : []).find((x) => x && x.id === 'effort') || null; } catch (_) { o = null; }
  try { model = valueOf(engine, typeof conv.getModel === 'function' ? conv.getModel() : ''); } catch (_) { model = ''; }
  const levels = o && Array.isArray(o.values) ? o.values.map((v) => String((v && v.value) || '')).filter(Boolean) : [];
  const taken = levels.length ? levels.includes(want) : !(chosen.effortFor && o && o.value && String(o.value) !== want);
  return taken ? [] : [{ part: 'effort', value: want, model }];
}

/* The words of a note about an existing conversation that opens with no model or no effort of its own (`part`), on
   `value`, the one its new conversations start with, '' for the agent's own default. */
function openNoteText(engine, { part, value = '' } = {}) {
  const label = registry.labelOf(engine) || engine;
  const setting = value ? ` (agentTower.chat.${(SETTINGS[engine] || {})[part] || ''})` : '';
  if (part === 'model') {
    return `No model was kept for this conversation, so it opens on ${value ? `the model set for new ${label} conversations, ${value}${setting}` : `${label}'s default model`}.`;
  }
  return `No effort was kept for this conversation, so it opens at ${value ? `the effort set for new ${label} conversations, ${value}${setting}` : `${label}'s default effort for its model`}.`;
}

function noteText(engine, note) {
  const label = registry.labelOf(engine) || engine;
  const setting = `agentTower.chat.${(SETTINGS[engine] || {})[note.part] || ''}`;
  if (note.part === 'kept') {
    return `${label} doesn't list the model you used last, ${note.value}, on this machine: this conversation starts on ${label}'s default model.`;
  }
  if (note.part === 'model') {
    if (note.then === 'default') {
      return `${label} doesn't list the model set for new conversations, ${note.value} (${setting}), on this machine: this conversation starts on ${label}'s default model.`;
    }
    return `${label} doesn't list the model set for new conversations, ${note.value} (${setting}), on this machine: this conversation starts on the model you used last.`;
  }
  return `${note.model || 'This model'} doesn't take the effort set for new ${label} conversations, ${note.value} (${setting}): this conversation starts at the effort you used last with it.`;
}

module.exports = { SETTINGS, KEPT, KEPT_FILE, FORMAT, EFFORTS_KEPT, modelIdOf, valueOf, isModel, createKept, pick, checkAfter, noteText, openNoteText };
