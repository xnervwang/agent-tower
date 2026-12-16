// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * The line over a Claude Code page's log while the subagent filter shows one subagent that has nothing of its own in
 * the log, in Claude Code Plus's words. A subagent keeps its own transcript, which is not read again when the
 * conversation is opened from the list, so the filter can name a subagent whose call is in the log with none of its
 * steps; the log then shows that call alone, and this line says why.
 *
 * The page loads this file as window.SubagentUnread before chat.js. chat.js calls paint() each time it paints the
 * filter, and saw() for each row it draws while the line shows: steps that reach the call later change no filter, and
 * saw() takes the line away when they do. unread() is the logic, for the tests.
 */
(function (root, factory) {
  const api = factory();
  if (typeof module === 'object' && module.exports) module.exports = api;
  else root.SubagentUnread = api;
}(typeof self !== 'undefined' ? self : this, () => {
  const NOTE_TEXT = 'No messages loaded for this agent. Sub-agents keep their own transcript files, which the panel does not replay when a session is restored.';

  /* Whether a subagent as the page draws it ({ entries, dropped }) has any of its steps. */
  const hasSteps = (c) => !!c && ((Array.isArray(c.entries) && c.entries.length > 0) || Number(c.dropped) > 0);
  /* Whether a subagent as the page draws it is still running: its steps may still come, so nothing is said yet. */
  const running = (c) => !!c && c.status === 'running';

  /*
   * Whether the filter `view` names a subagent of which `items` (the page's items, in order) hold nothing of its own:
   * the call that started it and its own card, when they are there, with none of its steps, and no call, request or
   * message it made. `ownerOf(item)` is the subagent an item belongs to, '' for the conversation's own
   * (composer.js subagentOwner). False for All and Main, for a subagent the items do not name, and for one that runs.
   */
  function unread(items, view, ownerOf) {
    if (!view || view === 'all' || view === 'main' || typeof ownerOf !== 'function') return false;
    let named = false;
    for (const it of Array.isArray(items) ? items : []) {
      if (!it || ownerOf(it) !== view) continue;
      named = true;
      const card = it.kind === 'tool' && it.child && it.child.childId === view ? it.child
        : it.kind === 'subagent' && it.said !== 'message' ? it : null;
      if (!card || hasSteps(card) || running(card)) return false;
    }
    return named;
  }

  /*
   * The line on `doc`'s page for the subagents `ownerOf` names: { paint(items, view), saw(item, view), shown() }.
   * paint() shows it while unread() holds and hides it otherwise; saw() hides it once `item` is something of the
   * subagent `view` names, as a step that reached its call.
   */
  function create(doc, ownerOf) {
    let note = null;
    let on = false;
    function show(want) {
      if (want === on) return;
      on = want;
      if (!want) { if (note) note.hidden = true; return; }
      if (!note || !note.isConnected) {
        note = doc.createElement('div');
        note.className = 'sub-unread';
        note.setAttribute('role', 'status');
        note.textContent = NOTE_TEXT;
        doc.body.append(note);
      }
      note.hidden = false;
    }
    return {
      paint(items, view) { show(unread(items, view, ownerOf)); },
      saw(item, view) { if (on && item && ownerOf(item) === view && !unread([item], view, ownerOf)) show(false); },
      shown: () => on,
    };
  }

  return { NOTE_TEXT, unread, create };
}));
