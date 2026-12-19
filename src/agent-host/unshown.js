// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * What the conversation host lets go of before an engine deletes a temporary conversation (engineCall
 * deleteTemporary, host.js). The host keeps a conversation no window shows for idleConversationMs, and the engine
 * refuses to delete one it has open, so a temporary conversation whose tab closed could not be deleted, by Delete Now
 * or when its grace period ended, until the host closed it by itself half an hour later. The conversation and its
 * sub-agents' conversations open here (those whose parent(), as the Codex engine gives it, leads to it) are let go of
 * together, and only when none of them has a window attached and none is `busy`: one a window shows, or one `busy`
 * holds, keeps them all open, and the engine's refusal says why. The host passes a `busy` that holds none: deleting a
 * temporary conversation stops its turn and the work it left running (host.js letGoToDelete).
 *
 * familyToLetGo(records, engine, id, busy): the records (host.js) to close, [] when none or not all of them may go.
 */

/* The id of the conversation that started `rec`'s, or ''. */
function parentOf(rec) {
  try {
    const p = rec && rec.conv && typeof rec.conv.parent === 'function' ? rec.conv.parent() : null;
    return p && typeof p === 'object' && p.id ? String(p.id) : '';
  } catch (_) { return ''; }
}

function familyToLetGo(records, engine, id, busy) {
  const top = String(id || '');
  if (!top || !records || typeof records.values !== 'function') return [];
  const mine = [...records.values()].filter((r) => r && r.engine === engine);
  const ids = new Set([top]);
  /* Sub-agents of sub-agents too: each pass adds the ones started by a conversation found so far. */
  for (let grew = true; grew;) {
    grew = false;
    for (const r of mine) if (!ids.has(r.id) && ids.has(parentOf(r))) { ids.add(r.id); grew = true; }
  }
  const family = mine.filter((r) => ids.has(r.id));
  const held = (r) => (r.clients && r.clients.size > 0) || (() => { try { return busy(r) === true; } catch (_) { return true; } })();
  return family.some(held) ? [] : family;
}

module.exports = { familyToLetGo, parentOf };
