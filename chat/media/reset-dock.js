// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * What a page clears at the message box on a 'reset', when it is sent its whole view again: on a reload, after another
 * conversation is shown, or when the extension draws the page anew (only the reset in media/chat.js calls it). The new
 * view lists the requests that wait (permission requests, questions and dialogs), so nothing drawn for the previous
 * view's requests may stay:
 *
 * - before(items), called as the reset arrives, before the page forgets its rows: each question card waiting in the
 *   dock above the message box (`.question.docked`: a Claude Code page's question card, and the cards a Codex page
 *   docks the same way) is taken out of it, and the page lets go of the room it held for the card (claude-ask-room.js,
 *   which marks the page's body while the page holds a card) and of the figure on the card's top edge
 *   (claude-perch.js); and the states of a Claude Code page's request cards (claude-card-states.js) forget the cards
 *   they were given, keeping the earliest waiting request's state only while that request is still in the view
 *   (`items`).
 * - after(), once the view's rows are drawn: the rail (the strip of buttons beside the scrollbar, rail-over.js) is
 *   measured again, so that it is no longer kept off a card that is gone, nor left hidden for one.
 *
 * The page loads this file as window.ResetDock before chat.js; the tests require it. create(o), where any option may be
 * missing: o.dock (the element over the message box that holds the docked cards), o.entries() (the page's entries, each
 * { el: its element, form: its form }), o.states (a ClaudeCardStates), o.rail (a RailOver), o.room (ClaudeAskRoom),
 * o.perch (ClaudePerch) and o.doc (the page's document).
 */
(function (root, factory) {
  const api = factory();
  if (typeof module === 'object' && module.exports) module.exports = api;
  else root.ResetDock = api;
}(typeof self !== 'undefined' ? self : this, () => {
  /* The cards in the dock a reset takes away. */
  const DOCKED = ':scope > .question.docked';

  /* The requests named in a view's items: those of its request cards, waiting or answered. */
  function requestsOf(items) {
    const ids = new Set();
    for (const it of Array.isArray(items) ? items : []) {
      if (it && typeof it.requestId === 'string' && it.requestId && (it.kind === 'permission' || it.kind === 'question' || it.kind === 'dialog')) ids.add(it.requestId);
    }
    return ids;
  }

  function create(o = {}) {
    /* Takes card `el` of entry `entry` out of the dock. */
    function release(el, entry) {
      if (el.classList) el.classList.remove('docked', 'q-folded');
      if (o.room && typeof o.room.paint === 'function' && entry && entry.form) o.room.paint(el, entry.form, o.doc);
      if (o.perch && typeof o.perch.paint === 'function') o.perch.paint(el, { on: false, doc: o.doc });
      el.remove();
    }
    function before(items) {
      const dock = o.dock;
      if (dock && typeof dock.querySelectorAll === 'function') {
        const docked = [...dock.querySelectorAll(DOCKED)];
        if (docked.length) {
          const byEl = new Map();
          for (const e of (typeof o.entries === 'function' ? o.entries() : []) || []) if (e && e.el) byEl.set(e.el, e);
          for (const el of docked) release(el, byEl.get(el));
        }
      }
      if (o.states && typeof o.states.forget === 'function') o.states.forget(requestsOf(items));
    }
    function after() {
      if (o.rail && typeof o.rail.measure === 'function') o.rail.measure();
    }
    return { before, after };
  }

  return { DOCKED, requestsOf, create };
}));
