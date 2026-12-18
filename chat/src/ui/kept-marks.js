// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * The bookmarks a conversation keeps for every page of it (src/host/bookmark-store.js), named as src/ui/fork-marks.js
 * names them: by the record of the user message a row follows and the row's place among the rows of its kind after that
 * message (`nth`, `text` or `error`), and also by the words of that message (`said`, a short digest). A page drawn from
 * the transcript gives a message the record the transcript has, and an engine may have given the same message another
 * one while it ran, so when no message has a bookmark's record any more, the bookmark is found by the message's words
 * instead.
 *
 *   name(items, ids)    the bookmarks `ids` of a view's `items`, as [{ messageId, nth | text | error, said }]
 *   place(items, marks) { ids, left }: the ids in the view of the rows `marks` name, by record or else by words, and
 *                       the marks it does not show
 */
const { walk, placeOf, fieldOf, MARKS_MAX } = require('./fork-marks');

/* A short digest of a message's words: FNV-1a over its first 4000 characters, as hex. */
function digest(text) {
  const t = String(text == null ? '' : text).replace(/\s+/g, ' ').trim().slice(0, 4000);
  if (!t) return '';
  let h = 0x811c9dc5;
  for (let i = 0; i < t.length; i++) { h ^= t.charCodeAt(i); h = Math.imul(h, 0x01000193) >>> 0; }
  return `${t.length.toString(36)}-${h.toString(16)}`;
}

/* fn(item, messageId, said, places) for each row of `items` that can be bookmarked, in order (fork-marks.js walk). */
function rows(items, fn) {
  let user, messageId = '', said = '';
  walk(items, (it, by, places) => {
    if (by !== user) { user = by; messageId = by && typeof by.messageId === 'string' ? by.messageId : ''; said = by ? digest(by.text) : ''; }
    fn(it, messageId, said, places);
  });
}

function name(items, ids) {
  const want = new Set((Array.isArray(ids) ? ids : []).filter((x) => typeof x === 'string'));
  const out = [];
  if (!want.size) return out;
  rows(items, (it, messageId, said, places) => {
    if ((messageId || said) && want.has(it.id)) out.push({ messageId, ...fieldOf(places[0]), ...(said ? { said } : {}) });
  });
  return out.slice(-MARKS_MAX);
}

function place(items, marks) {
  const list = (Array.isArray(marks) ? marks : []).filter((m) => m && !!placeOf(m) && (typeof m.messageId === 'string' || typeof m.said === 'string'));
  const byRecord = new Map(), bySaid = new Map();
  rows(items, (it, messageId, said, places) => {
    for (const p of places) {
      if (messageId && !byRecord.has(`${messageId}\n${p}`)) byRecord.set(`${messageId}\n${p}`, it.id);
      if (said && !bySaid.has(`${said}\n${p}`)) bySaid.set(`${said}\n${p}`, it.id);
    }
  });
  const ids = [], left = [], taken = new Set();
  for (const m of list) {
    const p = placeOf(m);
    const id = (m.messageId && byRecord.get(`${m.messageId}\n${p}`)) || (m.said && bySaid.get(`${m.said}\n${p}`)) || '';
    if (id && !taken.has(id)) { taken.add(id); ids.push(id); } else if (!id) left.push(m);
  }
  return { ids, left };
}

module.exports = { name, place, digest };
