// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * Who gave each Claude Code conversation its title, kept up to date from Claude Code's list in the record beside its
 * plan (title-record.js): each time the Claude Code source reads the list (engine-source.js listSessions). A
 * conversation started here is recorded with the placeholder (title-record.js noteCreated), and Claude Code then names
 * it from its first message and may name it again later; so that a supervisor's peek and the shared scripts' rename
 * rules read the title the conversation has, rather than the placeholder:
 *
 *   no record     the title Claude Code lists, as Claude Code's
 *   Claude Code's the record is the placeholder or a title Claude Code gave: the new title is Claude Code's too
 *   a rename's    the user's, the conversation's own or a supervisor's, which a rename here records first: kept while it
 *                 is the listed title; another title, once the record is SETTLE_MS old, is the user's, renamed outside
 *                 this extension
 *   none          sub-agents and background runs, which are not renamed
 *
 * noteClaudeTitles(records, rows, { now }) returns how many records it wrote. A row whose record matched its title is
 * remembered for those records, so that a list with no changes reads no file.
 */
const { cleanTitle } = require('./title-record');

const SETTLE_MS = 30e3;
const matched = new WeakMap();

function noteClaudeTitles(records, rows, { now = Date.now() } = {}) {
  if (!records || typeof records.read !== 'function' || typeof records.write !== 'function') return 0;
  if (!matched.has(records)) matched.set(records, new Map());
  const seen = matched.get(records);
  let n = 0;
  for (const r of Array.isArray(rows) ? rows : []) {
    if (!r || typeof r.id !== 'string' || !r.id || (r.kind && r.kind !== 'user') || r.parentId || r.background) continue;
    const title = cleanTitle(r.title);
    if (!title || seen.get(r.id) === title) continue;
    let rec = null;
    try { rec = records.read(r.id); } catch (_) { rec = null; }
    if (rec && rec.title === title) { seen.set(r.id, title); continue; }
    let next;
    if (!rec || rec.by === 'extension') next = { title, by: 'extension', at: now };
    else if (rec.at && now - rec.at < SETTLE_MS) continue;
    else next = { title, by: 'user', at: now };
    try { records.write(r.id, next); seen.set(r.id, title); n += 1; } catch (_) { /* written on the next list read */ }
  }
  return n;
}

module.exports = { noteClaudeTitles, SETTLE_MS };
