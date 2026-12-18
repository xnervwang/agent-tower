// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * The bookmarks a copy of a conversation takes over from the conversation it was made of, as Claude Code's panel copies
 * them to a fork. A chat page keeps a bookmark by the id of the reply it is on (media/chat.js), and that id is the
 * reply's place in the page's view, which the copy's view numbers anew. So a bookmark goes over named by what the copy
 * keeps of it: the user message its reply follows, by that message's record (`messageId`), and which of the replies
 * after that message it is (`nth`). The copy's engine says which record of the copy each record of the original became
 * (the copy's copiedFrom.records).
 *
 * A reply that can be bookmarked is the one the page draws its turn's figures under (media/chat.js figuresHost): the
 * turn's last row that is not the user's message, the figures, a row of the agent's own or an aside, when that row is
 * a reply's text that shows and the turn has its figures. The error a turn ended with is one too, as a Claude Code or
 * OpenCode page has Bookmark under it (media/chat.js fillTurnError).
 *
 *   named(items, ids)          the bookmarks `ids` of a view's `items`, as [{ messageId, nth }]; one on a reply that
 *                              follows no message with a record is left out
 *   copied(marks, records)     those of `marks` whose message the copy has, named by the copy's record
 *   placed(items, marks)       { ids, left }: the ids in a copy's view of the replies `marks` name, and the marks it
 *                              does not show yet (a turn not loaded, or not come in yet)
 *   hold(id, marks), take(id)  the marks for the page of conversation `id` that opens next, which take() gives once
 */
const SKIPPED = new Set(['user', 'figures', 'other', 'aside']);
/* As many as a page keeps (media/chat.js). */
const MARKS_MAX = 200;
const HELD_MAX = 50;

/* The ids of the replies in `items` that can be bookmarked. */
function bookmarkable(items) {
  const last = new Map();
  const ended = new Set();
  for (const it of Array.isArray(items) ? items : []) {
    if (!it || it.turn === null || it.turn === undefined) continue;
    if (it.kind === 'figures') ended.add(it.turn);
    else if (!SKIPPED.has(it.kind)) last.set(it.turn, it);
  }
  const out = new Set();
  for (const [turn, it] of last) {
    if (ended.has(turn) && ((it.kind === 'text' && it.quiet !== true) || (it.kind === 'notice' && it.turnError === true))) out.add(it.id);
  }
  return out;
}

/* fn(item, messageId, nth) for each reply of `items` that can be bookmarked, in order, with the record of the user
   message before it ('' when that message has none, or there is none) and its place among the replies after it. */
function walk(items, fn) {
  const can = bookmarkable(items);
  let messageId = '', nth = 0;
  for (const it of Array.isArray(items) ? items : []) {
    if (!it) continue;
    if (it.kind === 'user') { messageId = typeof it.messageId === 'string' ? it.messageId : ''; nth = 0; continue; }
    if (!can.has(it.id)) continue;
    fn(it, messageId, nth);
    nth++;
  }
}

const isMark = (m) => !!m && typeof m.messageId === 'string' && !!m.messageId && Number.isInteger(m.nth) && m.nth >= 0;
const keyOf = (m) => `${m.messageId}\n${m.nth}`;

function named(items, ids) {
  const want = new Set((Array.isArray(ids) ? ids : []).filter((x) => typeof x === 'string'));
  const out = [];
  if (!want.size) return out;
  walk(items, (it, messageId, nth) => { if (messageId && want.has(it.id)) out.push({ messageId, nth }); });
  return out.slice(-MARKS_MAX);
}

function copied(marks, records) {
  const out = [];
  if (!records || typeof records !== 'object') return out;
  const seen = new Set();
  for (const m of Array.isArray(marks) ? marks : []) {
    if (!isMark(m) || !Object.prototype.hasOwnProperty.call(records, m.messageId)) continue;
    const to = records[m.messageId];
    if (typeof to !== 'string' || !to) continue;
    const next = { messageId: to, nth: m.nth };
    if (seen.has(keyOf(next))) continue;
    seen.add(keyOf(next));
    out.push(next);
  }
  return out.slice(-MARKS_MAX);
}

function placed(items, marks) {
  const list = (Array.isArray(marks) ? marks : []).filter(isMark);
  const want = new Set(list.map(keyOf));
  const ids = [];
  const found = new Set();
  if (want.size) {
    walk(items, (it, messageId, nth) => {
      const k = keyOf({ messageId, nth });
      if (!messageId || !want.has(k) || found.has(k)) return;
      found.add(k);
      ids.push(it.id);
    });
  }
  return { ids, left: list.filter((m) => !found.has(keyOf(m))) };
}

const held = new Map();
function hold(id, marks) {
  const key = String(id || '');
  const list = (Array.isArray(marks) ? marks : []).filter(isMark).slice(-MARKS_MAX);
  if (!key || !list.length) return;
  held.delete(key);
  held.set(key, list);
  while (held.size > HELD_MAX) held.delete(held.keys().next().value);
}
function take(id) {
  const key = String(id || '');
  const list = held.get(key) || null;
  held.delete(key);
  return list;
}

module.exports = { bookmarkable, named, copied, placed, hold, take, MARKS_MAX };
