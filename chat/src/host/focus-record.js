// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * Whether each conversation shows Focus view, kept by conversation in VS Code's global storage once it has been turned
 * on or off in that conversation, so that it stays as it was across a reload, in another tab, editor group or the
 * sidebar, and in another window. A conversation with nothing kept takes agentTower.chat.focusView, which is how a new
 * conversation starts; changing that setting leaves the ones kept here as they are. The newest MAX are kept, and a
 * deleted conversation's goes with it (chat/index.js).
 *
 *   createFocusRecord({ memo, key, max })   memo is a vscode.Memento (globalState), or nothing to keep none
 *     get(id)        true or false as last set in it, or undefined when nothing is kept for it
 *     set(id, on)    keeps `on` for it; false when there is no id to keep it under
 *     drop(ids)      forgets an id, or each of a list of them
 */

const KEY = 'agentTower.chat.focusViews';
/* The newest this many are kept. */
const MAX = 500;

function createFocusRecord({ memo, key = KEY, max = MAX } = {}) {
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
  return {
    get(id) {
      if (!usable(id)) return undefined;
      const all = read();
      const e = Object.prototype.hasOwnProperty.call(all, id) ? all[id] : null;
      return e && typeof e === 'object' && typeof e.on === 'boolean' ? e.on : undefined;
    },
    set(id, on) {
      if (!usable(id)) return false;
      const next = Object.entries({ ...read(), [id]: { on: on === true, at: Date.now() } })
        .filter(([, e]) => e && typeof e === 'object' && typeof e.on === 'boolean')
        .sort((a, b) => (Number(b[1].at) || 0) - (Number(a[1].at) || 0)).slice(0, max);
      write(Object.fromEntries(next));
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

module.exports = { createFocusRecord, KEY, MAX };
