// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * How each conversation is shown: whether it shows Focus view, and which line its subagent filter shows ('all', 'main'
 * or a subagent's id). Once set, this is kept per conversation in VS Code's global storage, so it stays the same across
 * a reload, in another tab, editor group or the sidebar, and in another window. A conversation with
 * no Focus view kept takes agentTower.chat.focusView, which is how a new conversation starts; changing that setting
 * leaves the ones kept here as they are. One with no filter kept shows all. The newest MAX conversations are kept, and
 * a deleted conversation's goes with it (chat/index.js).
 *
 *   createViewRecord({ memo, key, max })   memo is a vscode.Memento (globalState), or nothing to keep none
 *     focus(id)          true or false as last set in it, or undefined when nothing is kept for it
 *     setFocus(id, on)   keeps `on` for it; false when there is no id to keep it under
 *     sub(id)            its subagent filter, 'all' when none is kept
 *     setSub(id, view)   keeps the filter; false for no id or an invalid filter
 *     drop(ids)          forgets an id, or each of a list of them
 */

const KEY = 'agentTower.chat.conversationViews';
/* How many conversations are kept; older ones are dropped. */
const MAX = 500;
/* A subagent filter: all, main, or the id of a subagent. */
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
      .filter(([, e]) => e && typeof e === 'object' && (typeof e.on === 'boolean' || typeof e.sub === 'string'))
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
