// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * How each conversation is shown: whether it shows Focus view, which line its subagent filter shows ('all', 'main'
 * or a subagent's id), and whether its page shows the agent map in the place of the conversation, as the picture or as
 * tables. Once set, this is kept per conversation in VS Code's global storage, so it stays the same across
 * a reload, in another tab, editor group or the sidebar, and in another window. A conversation with
 * no Focus view stored takes agentTower.chat.focusView, which is how a new conversation starts; changing that setting
 * does not change the ones stored here. One with no filter stored shows all. Only the newest MAX conversations are
 * stored, and a deleted conversation's entry goes with it (chat/index.js).
 *
 *   createViewRecord({ memo, key, max })   memo is a vscode.Memento (globalState); without one nothing is stored
 *     focus(id)          true or false as last set in it, or undefined when nothing is kept for it
 *     setFocus(id, on)   keeps `on` for it; false when there is no id to keep it under
 *     sub(id)            its subagent filter, 'all' when none is kept
 *     setSub(id, view)   keeps the filter; false for no id or an invalid filter
 *     map(id)            true while its page shows the agent map view (media/agent-map-view.js), else false
 *     setMap(id, on)     keeps that; false when there is no id to keep it under
 *     mapMode(id)        'table' when that view shows the map as tables, else 'graph', the picture
 *     setMapMode(id, m)  keeps that; false for no id or a mode other than those two
 *     drop(ids)          forgets an id, or each of a list of them
 */

const KEY = 'agentTower.chat.conversationViews';
const MAX = 500;
const SUB = /^[A-Za-z0-9_.:-]{1,200}$/;

function createViewRecord({ memo, key = KEY, max = MAX } = {}) {
  const read = () => {
    try {
      const v = memo && typeof memo.get === 'function' ? memo.get(key, {}) : {};
      return v && typeof v === 'object' && !Array.isArray(v) ? v : {};
    } catch (_) { return {}; }
  };
  const write = (v) => {
    try { if (memo && typeof memo.update === 'function') Promise.resolve(memo.update(key, v)).catch(() => {}); } catch (_) { /* not kept */ }
  };
  const usable = (id) => typeof id === 'string' && id.length > 0 && id.length <= 200;
  const entry = (all, id) => {
    const e = Object.prototype.hasOwnProperty.call(all, id) ? all[id] : null;
    return e && typeof e === 'object' && !Array.isArray(e) ? e : null;
  };
  /* Merges `patch` into conversation `id`'s entry and keeps only the newest `max` entries. */
  const put = (id, patch) => {
    const all = read();
    const next = { ...(entry(all, id) || {}), ...patch, at: Date.now() };
    for (const k of Object.keys(patch)) if (patch[k] === undefined) delete next[k];
    const list = Object.entries({ ...all, [id]: next })
      .filter(([, e]) => e && typeof e === 'object' && (typeof e.on === 'boolean' || typeof e.sub === 'string' || e.map === true || e.mapMode === 'table'))
      .sort((a, b) => (Number(b[1].at) || 0) - (Number(a[1].at) || 0)).slice(0, max);
    write(Object.fromEntries(list));
  };
  return {
    focus(id) {
      const e = usable(id) ? entry(read(), id) : null;
      return e && typeof e.on === 'boolean' ? e.on : undefined;
    },
    setFocus(id, on) {
      if (!usable(id)) return false;
      put(id, { on: on === true });
      return true;
    },
    sub(id) {
      const e = usable(id) ? entry(read(), id) : null;
      return e && typeof e.sub === 'string' && SUB.test(e.sub) ? e.sub : 'all';
    },
    setSub(id, view) {
      if (!usable(id) || typeof view !== 'string' || !SUB.test(view)) return false;
      put(id, { sub: view === 'all' ? undefined : view });
      return true;
    },
    map(id) {
      const e = usable(id) ? entry(read(), id) : null;
      return !!e && e.map === true;
    },
    setMap(id, on) {
      if (!usable(id)) return false;
      put(id, { map: on === true ? true : undefined });
      return true;
    },
    mapMode(id) {
      const e = usable(id) ? entry(read(), id) : null;
      return !!e && e.mapMode === 'table' ? 'table' : 'graph';
    },
    setMapMode(id, mode) {
      if (!usable(id) || (mode !== 'graph' && mode !== 'table')) return false;
      put(id, { mapMode: mode === 'table' ? 'table' : undefined });
      return true;
    },
    drop(ids) {
      const gone = (Array.isArray(ids) ? ids : [ids]).filter(usable);
      const all = read();
      if (!gone.some((id) => Object.prototype.hasOwnProperty.call(all, id))) return;
      const next = { ...all };
      for (const id of gone) delete next[id];
      write(next);
    },
  };
}

module.exports = { createViewRecord, KEY, MAX };
