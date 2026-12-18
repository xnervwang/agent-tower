// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * The bookmarks a conversation keeps for every page of it (src/host/bookmark-store.js), named as src/ui/fork-marks.js
 * names them: by the record of the user message a reply follows and the reply's place among the replies to that message
 * (`nth`), and also by the words of that message (`said`, a short digest). A page drawn from the transcript gives a
 * message the record the transcript has, and an engine may have given the same message another one while it ran, so
 * when no message has a bookmark's record any more, the bookmark is found by the message's words instead.
 *
 *   name(items, ids)    the bookmarks `ids` of a view's `items`, as [{ messageId, nth, said }]
 *   place(items, marks) { ids, left }: the ids in the view of the replies `marks` name, by record or else by words,
 *                       and the marks it does not show
 */
const { bookmarkable, MARKS_MAX } = require('./fork-marks');

/* A short digest of a message's words: FNV-1a over its first 4000 characters, as hex. */
function digest(text) {
  const t = String(text == null ? '' : text).replace(/\s+/g, ' ').trim().slice(0, 4000);
  if (!t) return '';
  let h = 0x811c9dc5;
  for (let i = 0; i < t.length; i++) { h ^= t.charCodeAt(i); h = Math.imul(h, 0x01000193) >>> 0; }
  return `${t.length.toString(36)}-${h.toString(16)}`;
}

/* fn(item, messageId, said, nth) for each reply of `items` that can be bookmarked, in order. */
function walk(items, fn) {
  const can = bookmarkable(items);
  let messageId = '', said = '', nth = 0;
  for (const it of Array.isArray(items) ? items : []) {
    if (!it) continue;
    if (it.kind === 'user') { messageId = typeof it.messageId === 'string' ? it.messageId : ''; said = digest(it.text); nth = 0; continue; }
    if (!can.has(it.id)) continue;
    fn(it, messageId, said, nth);
    nth++;
  }
}

function name(items, ids) {
  const want = new Set((Array.isArray(ids) ? ids : []).filter((x) => typeof x === 'string'));
  const out = [];
  if (!want.size) return out;
  walk(items, (it, messageId, said, nth) => { if ((messageId || said) && want.has(it.id)) out.push({ messageId, nth, ...(said ? { said } : {}) }); });
  return out.slice(-MARKS_MAX);
}

function place(items, marks) {
  const list = (Array.isArray(marks) ? marks : []).filter((m) => m && Number.isInteger(m.nth) && m.nth >= 0 && (typeof m.messageId === 'string' || typeof m.said === 'string'));
  const byRecord = new Map(), bySaid = new Map();
  walk(items, (it, messageId, said, nth) => {
    if (messageId && !byRecord.has(`${messageId}\n${nth}`)) byRecord.set(`${messageId}\n${nth}`, it.id);
    if (said && !bySaid.has(`${said}\n${nth}`)) bySaid.set(`${said}\n${nth}`, it.id);
  });
  const ids = [], left = [], taken = new Set();
  for (const m of list) {
    const id = (m.messageId && byRecord.get(`${m.messageId}\n${m.nth}`)) || (m.said && bySaid.get(`${m.said}\n${m.nth}`)) || '';
    if (id && !taken.has(id)) { taken.add(id); ids.push(id); } else if (!id) left.push(m);
  }
  return { ids, left };
}

module.exports = { name, place, digest };
