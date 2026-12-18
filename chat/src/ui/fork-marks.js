// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * The bookmarks a copy of a conversation takes over from the conversation it was made of, as Claude Code's panel copies
 * them to a fork. A chat page keeps a bookmark by the id of the row it is on (media/chat.js), and that id is the row's
 * place in the page's view, which the copy's view numbers anew. So a bookmark goes over named by what the copy keeps
 * of it: the user message its row follows, by that message's record (`messageId`), and which row of its kind after
 * that message it is. The copy's engine says which record of the copy each record of the original became (the copy's
 * copiedFrom.records).
 *
 * A row can be bookmarked where a page has Bookmark under it: on a Claude Code or OpenCode page every block of a reply
 * that shows, a turn still running included (media/chat.js replyActions), and the error a turn ended with
 * (fillTurnError); on a Codex page the reply a turn's figures are drawn under (figuresHost). Each kind of row is
 * counted apart from the others, so that a kind that can be bookmarked anew moves no bookmark of another kind:
 *
 *   { nth }    a turn's last row of text once the turn has its figures, when no row the page leaves out (SKIPPED)
 *              comes after it: the nth such row after the message. Bookmarks were kept with this alone before any
 *              other row could be bookmarked, and are found as they were.
 *   { text }   any other block of reply: the text-th block after the message, quiet ones counted. A turn's last row
 *              is found by this too, as a bookmark put on it while the turn ran is named so.
 *   { error }  the error a turn ended with: the error-th after the message.
 *
 *   named(items, ids)          the bookmarks `ids` of a view's `items`, as [{ messageId, nth | text | error }]; one on a
 *                              row that follows no message with a record is left out
 *   copied(marks, records)     those of `marks` whose message the copy has, named by the copy's record
 *   placed(items, marks)       { ids, left }: the ids in a copy's view of the rows `marks` name, and the marks it does
 *                              not show yet (a turn not loaded, or not come in yet)
 *   hold(id, marks), take(id)  the marks for the page of conversation `id` that opens next, which take() gives once
 *   walk(items, fn)            fn(item, user, places) for each row that can be bookmarked, in order: `user` the user
 *                              message before it or null, `places` its places after that message ('n0', 't2', 'e1'),
 *                              the one it is named by first
 *   placeOf(mark), fieldOf(place)   a mark's place ('' for none) and the field that names it ({ text: 2 })
 */
const SKIPPED = new Set(['user', 'figures', 'other', 'aside']);
/* As many as a page keeps (media/chat.js). */
const MARKS_MAX = 200;
const HELD_MAX = 50;
/* The field of each kind of place, the letter that starts the place. */
const FIELDS = [['e', 'error'], ['t', 'text'], ['n', 'nth']];

/* The ids of the rows the page draws a turn's figures under, and of the errors turns ended with: of each turn that has
   its figures, its last row the page does not leave out, when that is a reply's text that shows or the turn's error. */
function turnEnds(items) {
  const last = new Map();
  const ended = new Set();
  for (const it of Array.isArray(items) ? items : []) {
    if (!it || it.turn === null || it.turn === undefined) continue;
    if (it.kind === 'figures') ended.add(it.turn);
    else if (!SKIPPED.has(it.kind)) last.set(it.turn, it);
  }
  const tails = new Set(), errors = new Set();
  for (const [turn, it] of last) {
    if (!ended.has(turn)) continue;
    if (it.kind === 'text' && it.quiet !== true) tails.add(it.id);
    else if (it.kind === 'notice' && it.turnError === true) errors.add(it.id);
  }
  return { tails, errors };
}

function walk(items, fn) {
  const { tails, errors } = turnEnds(items);
  let user = null, nth = 0, text = 0, error = 0;
  for (const it of Array.isArray(items) ? items : []) {
    if (!it) continue;
    if (it.kind === 'user') { user = it; nth = 0; text = 0; error = 0; continue; }
    if (it.kind === 'text') {
      const k = text++;
      if (tails.has(it.id)) fn(it, user, [`n${nth++}`, `t${k}`]);
      else if (it.quiet !== true) fn(it, user, [`t${k}`]);
    } else if (errors.has(it.id)) fn(it, user, [`e${error++}`]);
  }
}

/* The ids of the rows in `items` that can be bookmarked. */
function bookmarkable(items) {
  const out = new Set();
  walk(items, (it) => out.add(it.id));
  return out;
}

function placeOf(m) {
  if (!m || typeof m !== 'object') return '';
  for (const [letter, field] of FIELDS) if (Number.isInteger(m[field]) && m[field] >= 0) return `${letter}${m[field]}`;
  return '';
}
function fieldOf(place) {
  const f = FIELDS.find(([letter]) => letter === String(place).charAt(0));
  const n = Number(String(place).slice(1));
  return f && Number.isInteger(n) && n >= 0 ? { [f[1]]: n } : {};
}
const recordOf = (user) => (user && typeof user.messageId === 'string' ? user.messageId : '');
const isMark = (m) => !!m && typeof m.messageId === 'string' && !!m.messageId && !!placeOf(m);
const keyOf = (m) => `${m.messageId}\n${placeOf(m)}`;

function named(items, ids) {
  const want = new Set((Array.isArray(ids) ? ids : []).filter((x) => typeof x === 'string'));
  const out = [];
  if (!want.size) return out;
  walk(items, (it, user, places) => {
    const messageId = recordOf(user);
    if (messageId && want.has(it.id)) out.push({ messageId, ...fieldOf(places[0]) });
  });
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
    const next = { messageId: to, ...fieldOf(placeOf(m)) };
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
    walk(items, (it, user, places) => {
      const messageId = recordOf(user);
      if (!messageId) return;
      let hit = false;
      for (const p of places) {
        const k = `${messageId}\n${p}`;
        if (want.has(k) && !found.has(k)) { found.add(k); hit = true; }
      }
      if (hit) ids.push(it.id);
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

module.exports = { bookmarkable, named, copied, placed, hold, take, walk, placeOf, fieldOf, MARKS_MAX };
