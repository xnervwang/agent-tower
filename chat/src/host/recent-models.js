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
 */
const brand = require('../brand');
const shared = require('../../media/recent-models.js');

const { MAX_RECENT, withRecent, recentRows } = shared;
const RECENT_KEYS = Object.freeze({ codex: `${brand.prefix}.codexRecentModels`, opencode: `${brand.prefix}.openCodeRecentModels` });
const PICK_QUIET_MS = 1500;

const str = (v, max = 200) => (typeof v === 'string' ? v.slice(0, max) : '');
/* The entries kept under `key` in `memo` (the extension's global state, or null, which keeps nothing). */
function readKept(memo, key) {
  try { return memo && typeof memo.get === 'function' ? memo.get(key, []) : []; } catch (_) { return []; }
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
 *                                else the conversation's as it is once nothing has been picked for `quietMs`.
 *   onMessage(msg)               'recentModels' from the page asks for the entries; true when it took the message
 *   dispose()                    keeps a pick still waiting, and says nothing more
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
    const p = pending;
    pending = null;
    if (!p || !memo || typeof memo.update !== 'function') return;
    const model = p.model || modelNow();
    if (!model) return;
    const next = withRecent(read(), { model, effort: p.effort !== undefined ? p.effort : effortNow() }, 'opencode');
    Promise.resolve(memo.update(key, next)).catch((err) => log(`recent models: ${(err && err.message) || err}`));
    if (!disposed) say({ type: 'recentModels', entries: next });
  }
  return {
    picked({ model, effort } = {}) {
      if (disposed || !memo) return;
      const m = str(model);
      const e = typeof effort === 'string' ? str(effort, 40) : undefined;
      /* A model picked takes the effort the conversation carries over to it, unless the pick named one. */
      pending = m ? { model: m, effort: e } : { model: pending ? pending.model : '', effort: e };
      if (timer) clearTimer(timer);
      timer = setTimer(keep, quietMs);
    },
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

module.exports = { createRecentModels, createRecentPicks, recentRows, withRecent, RECENT_KEYS, MAX_RECENT, PICK_QUIET_MS };
