// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * Recent models, the combinations of model and effort a chat page lists under that name, kept in the extension's
 * global state for every conversation of one kind, at most MAX_RECENT, the latest first: Codex's under
 * RECENT_KEYS.codex, OpenCode's under RECENT_KEYS.opencode, so that neither kind's page lists the other's. What an
 * entry holds and which rows a page shows of them is media/recent-models.js.
 *
 *   createRecentModels   a Codex page's, as Codex's composer keeps them: one entry each time a turn of a conversation
 *                        that is not a sub-agent's starts, with the speed it runs at, and rows() for the slash menu's
 *                        Model (src/host/codex-chrome.js)
 *   createRecentPicks    an OpenCode page's: one entry once the user has picked a model or an effort on the page and
 *                        has picked nothing else for PICK_QUIET_MS, so that a drag across the effort slider's levels
 *                        keeps the level it ends on alone. Nothing is written when the page opens its model menu, lists
 *                        models or is told the entries.
 *
 * OpenCode's list is also what new OpenCode conversations start with, as OpenCode's own interface starts a new session
 * on the first model of its recent list and on the effort it last used with that model:
 *   lastOpenCodeModel(memo)          the model of the first entry, '' for none
 *   openCodeEffortOf(memo, model)    the effort last picked with `model` on an OpenCode page, '' for none; kept by
 *                                    model under EFFORTS_KEY, 'default' included, at most EFFORTS_KEPT models
 *   keepOpenCodePick(memo, { model, effort? })   puts `model` first, as a pick with the model picker does, with
 *                                    `effort`, else the one last picked with it; Promise
 *   settleRecentPicks({ closing? })  keeps at once the picks of every OpenCode page still waiting out PICK_QUIET_MS,
 *                                    before a new conversation reads what was picked last and as the window closes;
 *                                    Promise. As the window closes VS Code has already stopped taking what the
 *                                    extension writes to its global state, so with `closing`, a file's path, the picks
 *                                    kept are also written there at once, with the list as it was before them
 *   foldClosingPicks(memo, dir)      as a window opens: the picks such files in `dir` hold, put into the list if the
 *                                    global state still has it as it was before them, which shows the writes were lost
 *                                    and nothing has been picked since; every such file is taken out. Promise
 *   keepPicksIn(fn, context)         fn({ model, effort, context }) hears each pick kept, which the window keeps where
 *                                    every window and the conversation host read what a new conversation starts with
 *                                    (src/engines/start-choice.js); null stops it. `context()` is read as a pick is
 *                                    made on a page, and its value goes with the pick to fn however much later the pick
 *                                    is kept: the window's settings of new conversations at that moment. A pick that
 *                                    makes a model's effort and the model one entry goes with the value of the last of
 *                                    them; one kept at once (keepOpenCodePick) with none
 */
const fs = require('fs');
const path = require('path');
const brand = require('../brand');
const shared = require('../../media/recent-models.js');
const { writeAtomic } = require('../../../src/files');

const { MAX_RECENT, withRecent, recentRows } = shared;
const OPENCODE_RECENT_KEY = `${brand.prefix}.openCodeRecentModels`;
const RECENT_KEYS = Object.freeze({ codex: `${brand.prefix}.codexRecentModels`, opencode: OPENCODE_RECENT_KEY });
const EFFORTS_KEY = `${brand.prefix}.openCodeEfforts`;
const EFFORTS_KEPT = 100;
const PICK_QUIET_MS = 1500;
/* The OpenCode pages' lists whose picks may still be waiting (settleRecentPicks). */
const waiting = new Set();
/* Who hears each pick kept, and what is read as a pick is made for it (keepPicksIn). */
let picksKept = null;
let pickContext = null;
const keepPicksIn = (fn, context = null) => {
  picksKept = typeof fn === 'function' ? fn : null;
  pickContext = picksKept && typeof context === 'function' ? context : null;
};
/* What keepPicksIn's `context()` gives as a pick is made, or undefined. */
function contextNow() {
  if (!pickContext) return undefined;
  try { return pickContext(); } catch (_) { return undefined; }
}
/* While settleRecentPicks({ closing }) keeps the picks still waiting: { before, picks }, OpenCode's list as it was
   before the first of them and each pick kept, in order. */
let closingPicks = null;
const CLOSING_FORMAT = 1;

const str = (v, max = 200) => (typeof v === 'string' ? v.slice(0, max) : '');
/* The entries kept under `key` in `memo` (the extension's global state, or null, which keeps nothing). */
function readKept(memo, key) {
  try { return memo && typeof memo.get === 'function' ? memo.get(key, []) : []; } catch (_) { return []; }
}

/* The efforts kept by model: { [model]: effort }. */
function readEfforts(memo) {
  const v = readKept(memo, EFFORTS_KEY);
  return v && typeof v === 'object' && !Array.isArray(v) ? v : {};
}
function lastOpenCodeModel(memo) {
  const first = withRecent(readKept(memo, RECENT_KEYS.opencode), null, 'opencode')[0];
  return first && first.model ? first.model : '';
}
function openCodeEffortOf(memo, model) {
  const m = str(model);
  const v = m ? readEfforts(memo)[m] : '';
  return typeof v === 'string' ? str(v, 40) : '';
}
/* `efforts` with `model` taking `effort`, the model last given an effort last, at most EFFORTS_KEPT models. */
function withEffort(efforts, model, effort) {
  const out = Object.entries(efforts).filter(([k, v]) => k !== model && typeof v === 'string');
  out.push([model, effort]);
  return Object.fromEntries(out.slice(-EFFORTS_KEPT));
}
/* Keeps `{ model, effort }` first in OpenCode's list and, with an effort, that effort for the model: { entries, done },
   `done` a Promise that rejects when the global state does not take them. `context` is what keepPicksIn's context()
   gave as the pick was made, given to the one who hears it. */
function keepEntry(memo, { model, effort, context }) {
  if (!memo || typeof memo.update !== 'function') return { entries: null, done: Promise.resolve() };
  const m = str(model);
  if (!m) return { entries: null, done: Promise.resolve() };
  const e = typeof effort === 'string' ? str(effort, 40) : '';
  const was = readKept(memo, RECENT_KEYS.opencode);
  const entries = withRecent(was, { model: m, effort: e }, 'opencode');
  if (closingPicks) {
    if (!closingPicks.picks.length) closingPicks.before = was;
    closingPicks.picks.push({ model: m, effort: e });
  }
  const writes = [Promise.resolve(memo.update(RECENT_KEYS.opencode, entries))];
  if (picksKept) { try { picksKept({ model: m, effort: e, context }); } catch (_) { /* the list is kept still */ } }
  if (e) writes.push(Promise.resolve(memo.update(EFFORTS_KEY, withEffort(readEfforts(memo), m, e))));
  return { entries, done: Promise.all(writes).then(() => {}) };
}
function keepOpenCodePick(memo, { model, effort } = {}) {
  const e = typeof effort === 'string' && effort ? effort : openCodeEffortOf(memo, model);
  return keepEntry(memo, { model, effort: e }).done;
}
function settleRecentPicks({ closing = '' } = {}) {
  if (!closing) return Promise.all([...waiting].map((w) => w())).then(() => {});
  closingPicks = { before: [], picks: [] };
  let kept;
  try {
    kept = Promise.all([...waiting].map((w) => w()));
  } finally {
    const c = closingPicks;
    closingPicks = null;
    if (c.picks.length) {
      try {
        fs.mkdirSync(path.dirname(closing), { recursive: true });
        writeAtomic(closing, JSON.stringify({ format: CLOSING_FORMAT, before: c.before, picks: c.picks }));
      } catch (_) { /* the picks are kept in the global state alone */ }
    }
  }
  return kept.then(() => {});
}
function foldClosingPicks(memo, dir) {
  if (!memo || typeof memo.update !== 'function' || !dir) return Promise.resolve();
  let names = [];
  try { names = fs.readdirSync(dir).filter((n) => /^\d+\.json$/.test(n)); } catch (_) { return Promise.resolve(); }
  const files = names.map((n) => {
    const file = path.join(dir, n);
    let d = null;
    try { d = JSON.parse(fs.readFileSync(file, 'utf8')); } catch (_) { d = null; }
    try { fs.unlinkSync(file); } catch (_) { /* another window took it */ }
    return d && d.format === CLOSING_FORMAT && Array.isArray(d.before) && Array.isArray(d.picks) ? d : null;
  }).filter(Boolean);
  const writes = [];
  for (const d of files) {
    let entries = readKept(memo, RECENT_KEYS.opencode);
    if (JSON.stringify(entries) !== JSON.stringify(d.before)) continue;
    let efforts = readEfforts(memo);
    for (const p of d.picks) {
      const m = p ? str(p.model) : '';
      if (!m) continue;
      const e = typeof p.effort === 'string' ? str(p.effort, 40) : '';
      entries = withRecent(entries, { model: m, effort: e }, 'opencode');
      if (e) efforts = withEffort(efforts, m, e);
    }
    writes.push(Promise.resolve(memo.update(RECENT_KEYS.opencode, entries)), Promise.resolve(memo.update(EFFORTS_KEY, efforts)));
  }
  return Promise.all(writes).then(() => {});
}

/*
 * The list for one Codex page. `memo` is the extension's global state (or null, which keeps nothing), `conversation`
 * the page's Codex conversation, `engine()` the Codex engine, `tier()` the speed in use (null for the standard one).
 * Returns { record(), rows() }: record() keeps the combination the conversation's turn starts with, rows() is a Promise
 * of recentRows() for it.
 */
function createRecentModels({ memo = null, conversation = null, engine = () => null, tier = () => null, log = () => {} } = {}) {
  const key = RECENT_KEYS.codex;
  const read = () => readKept(memo, key);
  const effortOf = () => {
    try {
      const o = (conversation && typeof conversation.options === 'function' ? conversation.options() : []).find((x) => x && x.id === 'effort');
      return o ? str(o.value, 40) : '';
    } catch (_) { return ''; }
  };
  const tierOf = () => { try { return tier() || null; } catch (_) { return null; } };
  const current = () => ({ model: conversation && typeof conversation.getModel === 'function' ? conversation.getModel() : '', effort: effortOf(), tier: tierOf() });
  /* A sub-agent's turns are its parent's choice, which Codex's composer does not keep. */
  const child = () => { try { return !!(conversation && typeof conversation.parent === 'function' && conversation.parent()); } catch (_) { return false; } };
  return {
    record() {
      if (!memo || typeof memo.update !== 'function' || child()) return;
      const next = withRecent(read(), current(), 'codex');
      Promise.resolve(memo.update(key, next)).catch((err) => log(`recent models: ${(err && err.message) || err}`));
    },
    async rows(tiers = null) {
      const e = engine();
      let models = [];
      /* The models of the conversation's channel, which can list models of its own; else the engine's. */
      const own = conversation && typeof conversation.listModels === 'function' ? conversation : null;
      try { models = own ? await own.listModels() : e && typeof e.listModels === 'function' ? await e.listModels() : []; } catch (err) { log(`recent models: ${(err && err.message) || err}`); }
      return recentRows({ recent: read(), models, current: current(), tiers, kind: 'codex' });
    },
  };
}

/*
 * The list for one OpenCode page. `memo` is the extension's global state (or null, which keeps nothing),
 * `conversation` the page's OpenCode conversation and `post(msg)` says to the page. Returns { picked(), onMessage(),
 * dispose() }:
 *   picked({ model?, effort? })  the page's pick has been set on the conversation: a model ({ model }, with `effort`
 *                                when the pick named one too, a row of Recent models) or an effort ({ effort }). The
 *                                entry is the model picked last, else the conversation's, with the effort picked last,
 *                                else the conversation's as it is once nothing has been picked for `quietMs`, and
 *                                goes to keepPicksIn's fn with what its context() gave at the last of the picks that
 *                                make it. An effort picked for one model and another model picked before `quietMs`
 *                                has passed makes an entry each: the effort stays the one last picked with the first
 *                                model.
 *   onMessage(msg)               'recentModels' from the page asks for the entries; true when it took the message
 *   dispose()                    keeps a pick still waiting, and says nothing more
 *   effortFor(model)             the effort last picked with `model` on an OpenCode page (openCodeEffortOf), which
 *                                the page sets with a model picked without one
 * The page hears 'recentModels' { entries: [{ model, effort }] } when it asks, and again once a pick is kept.
 */
function createRecentPicks({ memo = null, conversation = null, post = () => {}, log = () => {}, quietMs = PICK_QUIET_MS,
  setTimer = (fn, ms) => setTimeout(fn, ms), clearTimer = (t) => clearTimeout(t) } = {}) {
  const key = RECENT_KEYS.opencode;
  const read = () => withRecent(readKept(memo, key), null, 'opencode');
  const say = (m) => { try { post(m); } catch (_) { /* the page has gone */ } };
  const modelNow = () => { try { return conversation && typeof conversation.getModel === 'function' ? str(conversation.getModel()) : ''; } catch (_) { return ''; } };
  const effortNow = () => {
    try {
      const o = (conversation && typeof conversation.options === 'function' ? conversation.options() || [] : []).find((x) => x && x.id === 'effort');
      return o ? str(o.value, 40) : '';
    } catch (_) { return ''; }
  };
  let pending = null;
  let timer = null;
  let disposed = false;
  function keep() {
    if (timer) { clearTimer(timer); timer = null; }
    waiting.delete(keep);
    const p = pending;
    pending = null;
    if (!p || !memo || typeof memo.update !== 'function') return Promise.resolve();
    const model = p.model || modelNow();
    if (!model) return Promise.resolve();
    const { entries, done } = keepEntry(memo, { model, effort: p.effort !== undefined ? p.effort : effortNow(), context: p.context });
    if (!disposed && entries) say({ type: 'recentModels', entries });
    return done.catch((err) => log(`recent models: ${(err && err.message) || err}`));
  }
  return {
    picked({ model, effort } = {}) {
      if (disposed || !memo) return;
      const m = str(model);
      const e = typeof effort === 'string' ? str(effort, 40) : undefined;
      /* An effort waiting for another model's entry is kept for that model first. */
      if (m && pending && pending.model && pending.model !== m && pending.effort !== undefined) keep();
      /* A model picked takes the effort the conversation carries over to it, unless the pick named one. An effort is
         for the model the conversation has as it is picked. Either goes with keepPicksIn's context() as it is picked. */
      const context = contextNow();
      pending = m ? { model: m, effort: e, context } : { model: pending && pending.model ? pending.model : modelNow(), effort: e, context };
      if (timer) clearTimer(timer);
      timer = setTimer(keep, quietMs);
      waiting.add(keep);
    },
    effortFor: (model) => openCodeEffortOf(memo, model),
    onMessage(msg) {
      if (disposed || !msg || msg.type !== 'recentModels') return false;
      say({ type: 'recentModels', entries: read() });
      return true;
    },
    dispose() {
      if (disposed) return;
      disposed = true;
      keep();
    },
  };
}

module.exports = { createRecentModels, createRecentPicks, recentRows, withRecent, lastOpenCodeModel, openCodeEffortOf, keepOpenCodePick,
  settleRecentPicks, foldClosingPicks, keepPicksIn, RECENT_KEYS, OPENCODE_RECENT_KEY, EFFORTS_KEY, MAX_RECENT, PICK_QUIET_MS };
