// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * A conversation made in a folder the window does not have open, which its tab asks about before it goes on, as Claude
 * Code's panel asks about a session made in another repository (src/ui/chat-panel.js postElsewhere, the page's
 * media/created-elsewhere.js):
 *
 *   outside(cwd, folders)     whether `cwd` is in none of `folders`, the window's folders on disk; each is compared by
 *                             its real path, and a folder inside one counts as in it. False for a window with none.
 *   continuedRecord(memo)     { has(id), add(id) }: the conversations whose question was answered with Continue here,
 *                             the latest KEPT, kept in `memo` (a VS Code Memento, the workspace's) or, without one, for
 *                             as long as the extension runs.
 */
const fs = require('fs');
const path = require('path');

const KEY = 'agentTower.chat.continuedHere';
const KEPT = 200;

const realOf = (p) => { try { return fs.realpathSync(p); } catch (_) { return path.resolve(p); } };

function outside(cwd, folders, real = realOf) {
  const list = (Array.isArray(folders) ? folders : []).filter((f) => typeof f === 'string' && path.isAbsolute(f));
  if (typeof cwd !== 'string' || !path.isAbsolute(cwd) || !list.length) return false;
  const at = real(cwd);
  return !list.some((f) => {
    const rel = path.relative(real(f), at);
    return rel === '' || (rel !== '..' && !rel.startsWith(`..${path.sep}`) && !path.isAbsolute(rel));
  });
}

const kept = new Set();
function continuedRecord(memo) {
  const store = memo && typeof memo.get === 'function' && typeof memo.update === 'function' ? memo : null;
  const list = () => {
    if (!store) return [...kept];
    const v = store.get(KEY, []);
    return Array.isArray(v) ? v.filter((x) => typeof x === 'string') : [];
  };
  return {
    has: (id) => typeof id === 'string' && !!id && list().includes(id),
    add(id) {
      if (typeof id !== 'string' || !id) return;
      if (!store) { kept.delete(id); kept.add(id); while (kept.size > KEPT) kept.delete(kept.values().next().value); return; }
      Promise.resolve(store.update(KEY, [...list().filter((x) => x !== id), id].slice(-KEPT))).catch(() => {});
    },
  };
}

module.exports = { outside, continuedRecord, KEY, KEPT };
