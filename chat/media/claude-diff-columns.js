// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * The two columns before the text of a change's lines on a Claude Code or OpenCode page, as the Claude Code panel's
 * new look lays them out (media/chat.css): a line's number at the right of a column as wide as the widest number the
 * change shows, `--digits` columns, then three columns for its sign, the sign one column in when there are numbers.
 * The page sets `--digits` on a change's rows from digitsOf (media/chat.js drawChange); the tests require this file;
 * the page loads it as window.ClaudeDiffColumns before chat.js.
 *
 * An edit's row whose lines have no numbers keeps the room of two digits before its signs while the call has no result
 * or ended in an error (keepsNumberRoom): its lines start where an edit's numbered lines start. The page marks the
 * row's box `keeps-room` then. A subagent's row keeps no room, nor does an edit that turns tabs into spaces or spaces
 * into tabs, which the panel draws another way.
 */
(function (root, factory) {
  const api = factory();
  if (typeof module === 'object' && module.exports) module.exports = api;
  else root.ClaudeDiffColumns = api;
}(typeof self !== 'undefined' ? self : this, () => {
  /* The fewest columns the numbers take, as in the panel. */
  const MIN_DIGITS = 2;
  /* The columns an edit's lines without numbers leave for them while it keeps their room. */
  const ROOM_DIGITS = 2;

  const numberOf = (v) => (Number.isInteger(v) && v > 0 ? v : 0);

  /* The columns the widest number of change `change` takes, old or new, at least MIN_DIGITS; 0 when no line has one. */
  function digitsOf(change) {
    const rows = change && Array.isArray(change.rows) ? change.rows : [];
    let widest = 0;
    for (const r of rows) if (r) widest = Math.max(widest, numberOf(r.o), numberOf(r.n));
    return widest ? Math.max(MIN_DIGITS, String(widest).length) : 0;
  }

  const OLD_KEYS = ['old_string', 'oldString'];
  const NEW_KEYS = ['new_string', 'newString'];
  const textAt = (o, keys) => keys.map((k) => o[k]).find((v) => typeof v === 'string');

  /* The text an edit call `item` replaces and the text it puts in its place: { before, after }, or null for a call that
     is not an edit of one text. The page has the call's input as text, cut short when it is long (src/ui/view-model.js
     inputText); the call's change then stands for the two texts, its lines without the ones it added or removed. */
  function editTexts(item) {
    const input = item.input;
    let v = input && typeof input === 'object' ? input : null;
    if (!v && typeof input === 'string') { try { v = JSON.parse(input); } catch (_) { v = null; } }
    if (v && typeof v === 'object') {
      const before = textAt(v, OLD_KEYS);
      const after = textAt(v, NEW_KEYS);
      return before !== undefined && after !== undefined ? { before, after } : null;
    }
    const change = item.change;
    if (typeof input !== 'string' || !/"(?:old_string|oldString)"\s*:/.test(input) || /"edits"\s*:/.test(input)) return null;
    if (!change || change.kind !== 'edit' || !Array.isArray(change.rows)) return null;
    const side = (left) => change.rows.filter((r) => r && typeof r.t === 'string' && (r.k === ' ' || r.k === left)).map((r) => r.t).join('\n');
    return { before: side('-'), after: side('+') };
  }

  /* Whether text `a` has a line indented with a tab and text `b` one indented with two spaces after any tabs. */
  const tabsToSpaces = (a, b) => /^\t/m.test(a) && /^\t* {2}/m.test(b);

  /* Whether the row of call `item` keeps the room of its lines' numbers while they have none: an edit of one text,
     neither turning tabs into spaces nor spaces into tabs, not a subagent's, that has no result yet or ended in an
     error. `notApplied` is whether the page draws the call's change not applied (claude-card-diff.js rowNotApplied). */
  function keepsNumberRoom(item, notApplied = false) {
    const it = item && typeof item === 'object' ? item : {};
    if (it.subagent) return false;
    if (it.state === 'done' && !notApplied) return false;
    const texts = editTexts(it);
    return !!texts && !tabsToSpaces(texts.before, texts.after) && !tabsToSpaces(texts.after, texts.before);
  }

  return { digitsOf, keepsNumberRoom, editTexts, MIN_DIGITS, ROOM_DIGITS };
}));
