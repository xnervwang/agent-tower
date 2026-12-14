// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * Who gave each Codex conversation its title, kept up to date from Codex's list in the record beside its plan
 * (title-record.js), as Codex's own list keeps it: each time the Codex source reads the list (engine-source.js
 * listSessions), a top-level conversation whose title is not the one its record holds is put down as Codex's while
 * Codex is naming it, and as the user's after that. Codex titles a conversation with its first message as soon as it is
 * sent and makes up a name from it within a few minutes; so a new conversation's record holds its first message and
 * then that name, which a supervisor's peek and the shared scripts' rename rules read, rather than the placeholder a
 * conversation started here is recorded with (title-record.js noteCreated).
 *
 *   Codex's     the record is that placeholder, or it is Codex's and the conversation started less than
 *               NAMED_WITHIN_MS ago; or there is no record and the conversation is that new
 *   the user's  any other change of title, once the record is SETTLE_MS old: a rename made here writes the record
 *               first, and the list shows the new title a moment later
 *   no record   an older conversation with none keeps none, since a row does not say whether Codex or the user named
 *               it; sub-agents and background runs get none, since they are not renamed
 *
 * noteCodexTitles(records, rows, { now }) returns how many records it wrote. Each title that matched its record is
 * remembered for those records, so that a list with no changes reads no file.
 */
const { cleanTitle, PLACEHOLDER } = require('./title-record');

const NAMED_WITHIN_MS = 10 * 60e3;
const SETTLE_MS = 30e3;
const matched = new WeakMap();

function noteCodexTitles(records, rows, { now = Date.now() } = {}) {
  if (!records || typeof records.read !== 'function' || typeof records.write !== 'function') return 0;
  if (!matched.has(records)) matched.set(records, new Map());
  const seen = matched.get(records);
  let n = 0;
  for (const r of Array.isArray(rows) ? rows : []) {
    if (!r || typeof r.id !== 'string' || !r.id || (r.kind && r.kind !== 'user') || r.parentId) continue;
    const title = cleanTitle(r.title);
    if (!title || title === PLACEHOLDER || seen.get(r.id) === title) continue;
    const created = Number(r.createdAt) || 0;
    const young = created > 0 && now - created < NAMED_WITHIN_MS;
    let rec = null;
    try { rec = records.read(r.id); } catch (_) { rec = null; }
    if ((!rec && !young) || (rec && rec.title === title)) { seen.set(r.id, title); continue; }
    const placeheld = !!rec && rec.by === 'extension' && rec.title === PLACEHOLDER;
    if (rec && !placeheld && rec.at && now - rec.at < SETTLE_MS) continue;
    const by = !rec || placeheld || (rec.by === 'extension' && young) ? 'extension' : 'user';
    try { records.write(r.id, { title, by, at: now }); seen.set(r.id, title); n += 1; } catch (_) { /* written on the next list read */ }
  }
  return n;
}

module.exports = { noteCodexTitles, NAMED_WITHIN_MS, SETTLE_MS };
