// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * The text the conversation host compares to tell whether a conversation's snap changed (src/agent-host/host.js
 * freshSnap). A snap is made for every event the engine sends, each piece of a reply among them, and most of its size
 * is the engine's command list: a few hundred entries that stay the same for long. So the list is written out apart from
 * the rest and kept with the entries it was written from, and a list whose entries are the same objects in the same
 * order is not written out again. An engine that gives new objects each time has its list written out each time, as
 * before; an entry changed in place, without the list being given new objects, is not seen (Claude Code's engine gives
 * a new list whenever its program sends one).
 */
function snapJson(snap, memo) {
  const { commands, ...rest } = snap || {};
  const list = Array.isArray(commands) ? commands : [];
  const same = Array.isArray(memo.list) && memo.list.length === list.length && list.every((x, i) => x === memo.list[i]);
  if (!same) { memo.list = list.slice(); memo.json = JSON.stringify(list); }
  return `${JSON.stringify(rest)}\n${memo.json}`;
}

module.exports = { snapJson };
