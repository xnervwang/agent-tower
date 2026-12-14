// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * The conversations of this window whose latest reply nobody has looked at, kept in the workspace's storage, so that
 * after a reload their tabs carry the envelope again: VS Code names a restored tab after its resource until its page is
 * built, and a conversation opens with no reply unseen. A conversation leaves the record once it is seen here or the
 * session list marks it read; closing its tab keeps it, as the list still shows it unread.
 *
 *   createUnseenRecord({ memo, key, max })   memo is a vscode.Memento (workspaceState), or nothing to keep none
 *     has(id)              whether its latest reply was unseen when the record last heard of it
 *     note(id, unseen)     records whether it is unseen now
 */

const KEY = 'agentTower.chat.unseenReplies';
/* The newest this many are kept. */
const MAX = 100;

function createUnseenRecord({ memo, key = KEY, max = MAX } = {}) {
  const read = () => {
    try {
      const v = memo && typeof memo.get === 'function' ? memo.get(key, {}) : {};
      return v && typeof v === 'object' && !Array.isArray(v) ? v : {};
    } catch (_) { return {}; }
  };
  const write = (v) => {
    try { if (memo && typeof memo.update === 'function') Promise.resolve(memo.update(key, v)).catch(() => {}); } catch (_) { /* not kept */ }
  };
  return {
    has: (id) => typeof id === 'string' && !!id && Object.prototype.hasOwnProperty.call(read(), id),
    note(id, unseen) {
      if (typeof id !== 'string' || !id) return;
      const all = read();
      const had = Object.prototype.hasOwnProperty.call(all, id);
      if (!!unseen === had) return;
      if (!unseen) { const next = { ...all }; delete next[id]; write(next); return; }
      const next = Object.entries({ ...all, [id]: Date.now() }).sort((a, b) => b[1] - a[1]).slice(0, max);
      write(Object.fromEntries(next));
    },
  };
}

module.exports = { createUnseenRecord, KEY, MAX };
