// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * Each conversation's bookmarks, kept in the extension's global storage as Claude Code's panel keeps its own
 * (session-bookmarks there), one file per conversation, so every tab, the sidebar and every window on this machine show
 * the same ones, and they are still there when the conversation is opened again. A bookmark names its reply in a way
 * that holds in any view of the conversation: the record and words of the user message before it, and which row of its
 * kind after that message it is (src/ui/kept-marks.js). The id a page gives a row is only its place in that page's view.
 *
 *   createBookmarkStore({ dir, log })   dir: the folder, made when the first bookmark is kept
 *     get(id)          the conversation's bookmarks, [{ messageId, nth | text | error, said }], or null when none were
 *                      ever kept for it
 *     set(id, marks)   keeps the newest MARKS_MAX of them, an empty list included
 *     drop(ids)        forgets the bookmarks of deleted conversations: one id or a list of them
 */
const fs = require('fs');
const path = require('path');
const { MARKS_MAX, placeOf, fieldOf } = require('../ui/fork-marks');

/* A conversation id that can name a file. */
const FILE_ID = /^[A-Za-z0-9_.-]{1,200}$/;
const isMark = (m) => !!m && !!placeOf(m) && typeof m.messageId === 'string' && m.messageId.length <= 200
  && (!!m.messageId || (typeof m.said === 'string' && !!m.said)) && (m.said === undefined || (typeof m.said === 'string' && m.said.length <= 40));

function createBookmarkStore({ dir, log = () => {} } = {}) {
  const fileOf = (id) => (typeof dir === 'string' && dir && typeof id === 'string' && FILE_ID.test(id) && id !== '.' && id !== '..' ? path.join(dir, `${id}.json`) : '');
  const clean = (marks) => (Array.isArray(marks) ? marks : []).filter(isMark)
    .map((m) => ({ messageId: m.messageId, ...fieldOf(placeOf(m)), ...(m.said ? { said: m.said } : {}) })).slice(-MARKS_MAX);
  return {
    get(id) {
      const f = fileOf(id);
      if (!f) return null;
      try {
        const v = JSON.parse(fs.readFileSync(f, 'utf8'));
        return v && Array.isArray(v.marks) ? clean(v.marks) : null;
      } catch (_) { return null; }
    },
    set(id, marks) {
      const f = fileOf(id);
      if (!f) return false;
      try {
        fs.mkdirSync(dir, { recursive: true });
        const tmp = `${f}.${process.pid}.tmp`;
        fs.writeFileSync(tmp, JSON.stringify({ marks: clean(marks), at: Date.now() }));
        fs.renameSync(tmp, f);
        return true;
      } catch (e) { log(`could not keep the bookmarks of ${id}: ${(e && e.message) || e}`); return false; }
    },
    drop(ids) {
      for (const id of Array.isArray(ids) ? ids : [ids]) {
        const f = fileOf(id);
        if (f) { try { fs.rmSync(f, { force: true }); } catch (_) { /* already gone */ } }
      }
    },
  };
}

module.exports = { createBookmarkStore };
