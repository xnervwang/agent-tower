// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * The model, effort and speed a Codex conversation's turns ran with, the latest first, for Recent models under the
 * slash menu's Model, as Codex's composer keeps them: one entry each time a turn of a conversation that is not a
 * sub-agent's starts, the same three once, at most MAX_RECENT, kept in the extension's global state (RECENT_KEY) for
 * every conversation. An entry is { model, effort, tier }: the model without Codex's prefix, the effort ('' for
 * none) and the speed (null for the standard one).
 *
 * recentRows() picks what the list shows, as Codex's composer does: the entries kept, then the combination in use,
 * then the first other models Codex lists at their default effort, skipping a model Codex does not list, an effort
 * the model does not take and a speed the account has none of, until there are three.
 */
const brand = require('../brand');

const RECENT_KEY = `${brand.prefix}.codexRecentModels`;
const MAX_RECENT = 30;
const SHOWN = 3;

const str = (v, max = 200) => (typeof v === 'string' ? v.slice(0, max) : '');
const slugOf = (id) => str(id).replace(/^codex\//, '');
/* An entry as kept: null for one with no model. */
function entryOf(e) {
  const model = slugOf(e && e.model);
  if (!model) return null;
  const tier = str(e.tier, 80);
  return { model, effort: str(e.effort, 40), tier: tier && tier !== 'default' ? tier : null };
}
const same = (a, b) => a.model === b.model && a.effort === b.effort && (a.tier || null) === (b.tier || null);

/* `list` with `entry` first and any other entry of the same three left out, at most MAX_RECENT. */
function withRecent(list, entry) {
  const e = entryOf(entry);
  const kept = (Array.isArray(list) ? list : []).map(entryOf).filter(Boolean);
  if (!e) return kept.slice(0, MAX_RECENT);
  return [e, ...kept.filter((x) => !same(x, e))].slice(0, MAX_RECENT);
}

/*
 * The rows of Recent models: [{ model, name, effort, tier, tierName }], at most SHOWN. `recent` is the list kept,
 * `models` the conversation's listModels() ({ id, name, efforts, defaultEffort }), `current` the combination in use
 * ({ model, effort, tier }) and `tiers` the speeds the account has for the model in use ([{ id, name }], null for none).
 */
function recentRows({ recent = [], models = [], current = null, tiers = null } = {}) {
  const listed = (Array.isArray(models) ? models : []).filter((m) => m && typeof m.id === 'string' && m.id);
  const find = (model) => listed.find((m) => slugOf(m.id) === model) || null;
  const now = entryOf(current);
  const kept = (Array.isArray(recent) ? recent : []).map(entryOf).filter(Boolean);
  const others = listed.filter((m) => !now || slugOf(m.id) !== now.model).slice(0, SHOWN)
    .map((m) => ({ model: slugOf(m.id), effort: str(m.defaultEffort, 40), tier: null }));
  const speeds = Array.isArray(tiers) ? tiers.filter((t) => t && str(t.id, 80)) : [];
  const out = [];
  const all = [...kept, ...(now ? [now] : []), ...others];
  for (let n = 0; n < all.length; n++) {
    if (n >= kept.length && out.length >= SHOWN) break;
    const c = all[n];
    const m = find(c.model);
    if (!m) continue;
    if (c.effort && !(Array.isArray(m.efforts) ? m.efforts : []).includes(c.effort)) continue;
    const speed = c.tier ? speeds.find((t) => t.id === c.tier) : null;
    if (c.tier && !speed) continue;
    const row = { model: c.model, name: str(m.name) || c.model, effort: c.effort, tier: c.tier || null, tierName: speed ? str(speed.name, 80) || speed.id : '' };
    if (!out.some((x) => same(x, row))) out.push(row);
  }
  return out.slice(0, SHOWN);
}

/*
 * The list for one page. `memo` is the extension's global state (or null, which keeps nothing), `conversation` the
 * page's Codex conversation, `engine()` the Codex engine, `tier()` the speed in use (null for the standard one).
 * Returns { record(), rows() }: record() keeps the combination the conversation's turn starts with, rows() is a Promise
 * of recentRows() for it.
 */
function createRecentModels({ memo = null, conversation = null, engine = () => null, tier = () => null, log = () => {} } = {}) {
  const read = () => { try { return memo && typeof memo.get === 'function' ? memo.get(RECENT_KEY, []) : []; } catch (_) { return []; } };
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
      const next = withRecent(read(), current());
      Promise.resolve(memo.update(RECENT_KEY, next)).catch((err) => log(`recent models: ${(err && err.message) || err}`));
    },
    async rows(tiers = null) {
      const e = engine();
      let models = [];
      /* The models of the conversation's channel, which can list models of its own; else the engine's. */
      const own = conversation && typeof conversation.listModels === 'function' ? conversation : null;
      try { models = own ? await own.listModels() : e && typeof e.listModels === 'function' ? await e.listModels() : []; } catch (err) { log(`recent models: ${(err && err.message) || err}`); }
      return recentRows({ recent: read(), models, current: current(), tiers });
    },
  };
}

module.exports = { createRecentModels, recentRows, withRecent, RECENT_KEY, MAX_RECENT };
