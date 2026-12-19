// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * The combinations of model and effort a chat page lists under Recent models, the latest first, as one list for each
 * kind of conversation: src/host/recent-models.js keeps them in the extension's global state, a Codex page's host
 * picks its rows with recentRows() (src/host/codex-chrome.js), and an OpenCode page picks its own as its model menu
 * opens (chat.js). The page loads this file as window.RecentModels before chat.js.
 *
 *   codex     as Codex's composer keeps them: { model, effort, tier }, the model without Codex's prefix, the effort ('' for
 *             none) and the speed (null for the standard one). Its rows are the entries kept, then the combination in
 *             use, then the first other models Codex lists at their default effort, until there are SHOWN.
 *   opencode  { model, effort }: the model with its provider, <provider>/<model>, so that one model of two providers is
 *             two entries, and the effort ('' for OpenCode's default). Its rows are the entries kept alone.
 *
 * A row is left out, and its entry kept, while its model is not one listed now, or its effort one the model does not
 * take; a Codex row too while its speed is one the account has none of. OpenCode names the efforts of the model a
 * conversation runs alone, so an OpenCode row's effort is weighed against those for that model only.
 */
(function (root, factory) {
  const api = factory();
  if (typeof module === 'object' && module.exports) module.exports = api;
  else root.RecentModels = api;
}(typeof self !== 'undefined' ? self : this, () => {
  const MAX_RECENT = 30;
  const SHOWN = 3;

  const str = (v, max = 200) => (typeof v === 'string' ? v.slice(0, max) : '');
  /* How each kind names a model in its entries: Codex's without its prefix, OpenCode's with its provider. */
  const SLUG = Object.freeze({ codex: (id) => str(id).replace(/^codex\//, ''), opencode: (id) => str(id) });
  const slugOf = (kind) => SLUG[kind] || SLUG.codex;

  /* An entry as kept: null for one with no model. OpenCode's 'default' effort is kept as ''. */
  function entryOf(e, kind = 'codex') {
    const model = slugOf(kind)(e && e.model);
    if (!model) return null;
    const effort = str(e.effort, 40);
    if (kind === 'opencode') return { model, effort: effort === 'default' ? '' : effort };
    const tier = str(e.tier, 80);
    return { model, effort, tier: tier && tier !== 'default' ? tier : null };
  }
  const same = (a, b) => a.model === b.model && a.effort === b.effort && (a.tier || null) === (b.tier || null);

  /* `list` with `entry` first and any other entry of the same combination left out, at most MAX_RECENT. */
  function withRecent(list, entry, kind = 'codex') {
    const e = entryOf(entry, kind);
    const kept = (Array.isArray(list) ? list : []).map((x) => entryOf(x, kind)).filter(Boolean);
    if (!e) return kept.slice(0, MAX_RECENT);
    return [e, ...kept.filter((x) => !same(x, e))].slice(0, MAX_RECENT);
  }

  /*
   * The rows of Recent models, at most SHOWN. `recent` is the list kept, `models` the models listed now ({ id, name,
   * efforts, defaultEffort, vendor, providerId }) and `current` the combination in use ({ model, effort, tier }).
   * codex: `tiers` the speeds the account has for the model in use ([{ id, name }], null for none); rows of
   * { model, name, effort, tier, tierName }, each effort weighed against its model's `efforts`.
   * opencode: `efforts` the values of the effort option of the model in use ([] for none, null while it is not known);
   * rows of { model, name, effort, provider }.
   */
  function recentRows({ recent = [], models = [], current = null, tiers = null, efforts = null, kind = 'codex' } = {}) {
    const slug = slugOf(kind);
    const listed = (Array.isArray(models) ? models : []).filter((m) => m && typeof m.id === 'string' && m.id);
    const find = (model) => listed.find((m) => slug(m.id) === model) || null;
    const now = entryOf(current, kind);
    const kept = (Array.isArray(recent) ? recent : []).map((x) => entryOf(x, kind)).filter(Boolean);
    const out = [];
    if (kind === 'opencode') {
      const offered = Array.isArray(efforts) ? efforts : null;
      for (const c of kept) {
        if (out.length >= SHOWN) break;
        const m = find(c.model);
        if (!m) continue;
        if (c.effort && offered && now && c.model === now.model && !offered.includes(c.effort)) continue;
        const row = { model: c.model, name: str(m.name) || c.model, effort: c.effort, provider: str(m.vendor || m.providerId, 80) };
        if (!out.some((x) => same(x, row))) out.push(row);
      }
      return out;
    }
    const others = listed.filter((m) => !now || slug(m.id) !== now.model).slice(0, SHOWN)
      .map((m) => ({ model: slug(m.id), effort: str(m.defaultEffort, 40), tier: null }));
    const speeds = Array.isArray(tiers) ? tiers.filter((t) => t && str(t.id, 80)) : [];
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

  return { MAX_RECENT, SHOWN, entryOf, withRecent, recentRows };
}));
