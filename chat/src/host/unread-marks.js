// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * Mark as Unread on a chat tab, or inside its page: the tab shows the envelope after its title until the user looks at
 * the conversation again, as the session list's row does after its own Mark as Unread. Looking again is its tab coming
 * to the front; one marked while its tab is in front stays unread until another tab has been in front. A conversation
 * whose tab closes is forgotten. The marks are this window's and are not stored.
 *
 *   createUnreadMarks({ front })   front() is the conversation of the chat tab in front, or ''
 *     mark(id)                     marks it unread
 *     has(id)                      whether its tab shows the envelope for the mark
 *     tabsChanged()                called when the tabs or the group in front change
 *     forget(id)                   its last tab closed
 *     clear(id)                    the user marked it read elsewhere, as in the session list
 *     onDidChange(fn)              fn({ sessionId }) after a mark is set or cleared
 *
 *   chosen(arg, selected, of)      the conversations a command acts on: those of all the selected tabs when the
 *                                  right-clicked one is among them, else that one (`of` turns an argument into a
 *                                  conversation id, '' for none)
 */

function chosen(arg, selected, of) {
  const one = of(arg);
  if (!one) return [];
  const all = Array.isArray(selected) && selected.length && selected.some((s) => s && of(s) === one) ? selected.map((s) => (s ? of(s) : '')) : [one];
  return [...new Set(all.filter((id) => typeof id === 'string' && id))];
}

function createUnreadMarks({ front } = {}) {
  const frontNow = () => { try { const id = front ? front() : ''; return typeof id === 'string' ? id : ''; } catch (_) { return ''; } };
  /* id -> whether its tab is still in front since it was marked */
  const marks = new Map();
  const listeners = new Set();
  const fire = (id) => { for (const fn of [...listeners]) { try { fn({ sessionId: id }); } catch (_) { /* a failing listener is ignored */ } } };

  return {
    mark(id) {
      if (typeof id !== 'string' || !id) return false;
      const had = marks.has(id);
      marks.set(id, frontNow() === id);
      if (!had) fire(id);
      return true;
    },
    has: (id) => marks.has(id),
    tabsChanged() {
      const now = frontNow();
      for (const [id, held] of [...marks]) {
        if (id !== now) { if (held) marks.set(id, false); continue; }
        if (held) continue;
        marks.delete(id);
        fire(id);
      }
    },
    forget(id) { if (marks.delete(id)) fire(id); },
    clear(id) { if (marks.delete(id)) fire(id); },
    onDidChange(fn) { listeners.add(fn); return { dispose: () => listeners.delete(fn) }; },
    dispose() { marks.clear(); listeners.clear(); },
  };
}

module.exports = { createUnreadMarks, chosen };
