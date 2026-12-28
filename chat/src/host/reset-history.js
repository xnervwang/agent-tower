// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * Where a conversation's events that the conversation host gives anew go in this window: the host restarted, took the
 * conversation over from an earlier host, or read it again for another window (its `reset`, src/agent-host/remote.js).
 * They replace the history its pages are made from (conversation.saved) and are drawn again on each page that shows it.
 *
 * A conversation still opening here takes them too. Its history is read first and its page is made only once its model
 * list and its info are read as well (index.js makeConversation, session-manager.js open()), which can take seconds;
 * events given anew in between would otherwise be dropped, and the page made from the history read before them. That is
 * how a page came up empty after an update: the newer host relayed a conversation from the earlier one, which had
 * stopped and gave no history, and gave its whole history a few seconds later as it took the conversation on itself.
 *
 *   watch(id, after)  at the start of the opening, before its history is read: { given(), hand(conv) }. given() is
 *                  the history given anew since, or null; hand(conv) has the ones given later go to `conv` until its
 *                  entry is made. `after`: events this window draws after the history it opens with (the grey lines
 *                  saying what it opened with, index.js openSaid), which history given anew while it opens ends with
 *                  too; once its page is made, history given anew is drawn as the host gives it.
 *   opened(id)     its entry is made: the opening is let go of, and what is given anew goes to the entry.
 *   reset(ev)      { id, events } from the host: the history, as historyFor() makes it, goes to the conversation's
 *                  entry, to a conversation still opening, and to each page that shows it. Returns the number of pages
 *                  drawn again.
 *
 * deps: historyFor(events), entryOf(id) (the session manager's entry, or null), pagesOf(id) (the pages showing it, each
 * with replaceHistory(events)).
 */
function createResets({ historyFor, entryOf, pagesOf }) {
  /* The openings under way, by conversation: { shown, conv } once watched. */
  const opening = new Map();
  const give = (conv, shown) => {
    conv.saved = shown;
    if (typeof conv.dropLate === 'function') conv.dropLate();
  };
  return {
    watch(id, after) {
      const w = { shown: null, conv: null, after: Array.isArray(after) ? after : [] };
      opening.set(id, w);
      return {
        given: () => w.shown,
        hand: (conv) => { w.conv = conv; },
      };
    },
    opened(id) { opening.delete(id); },
    reset({ id, events }) {
      const shown = historyFor(events);
      const e = entryOf(id);
      const w = opening.get(id);
      const opens = w && w.after.length ? historyFor([...(Array.isArray(events) ? events : []), ...w.after]) : shown;
      if (w) {
        w.shown = opens;
        if (w.conv && (!e || e.conversation !== w.conv)) give(w.conv, opens);
      }
      if (e && e.conversation) give(e.conversation, w && e.conversation === w.conv ? opens : shown);
      let drawn = 0;
      for (const page of pagesOf(id)) { page.replaceHistory((w ? opens : shown).events); drawn += 1; }
      return drawn;
    },
  };
}

module.exports = { createResets };
