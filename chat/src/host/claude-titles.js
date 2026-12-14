// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * Who gave each Claude Code conversation its title, kept up to date from the Claude Code engine's list in the record
 * beside its plan (title-record.js), as Claude Code Plus keeps it: each time the Claude Code source reads the list
 * (engine-source.js listSessions), a top-level conversation whose title is not the one its record holds is put down by
 * where the title came from. Each row says that (`titleFrom`, src/engines/claude/sessions.js): 'ai' for the name
 * Claude Code gives a conversation, 'prompt' for its first message until then, 'custom' for a rename.
 *
 *   the extension's  'ai' or 'prompt', when the record is the placeholder a conversation started here is recorded with
 *                    (title-record.js noteCreated) or the extension's own; a record the user's stays, as Claude Code
 *                    lets no name it gives replace a rename
 *   the user's       'custom', once the record is SETTLE_MS old: a rename made here writes the record first, and the
 *                    list shows the new title a moment later; a rename elsewhere (/rename in a terminal) lands here
 *   no record        a conversation with none keeps none unless it started less than NAMED_WITHIN_MS ago, since an
 *                    older one may have been named before records were kept; sub-agents and background runs get none
 *
 * noteClaudeTitles(records, rows, { now }) returns how many records it wrote. Each title that matched its record is
 * remembered for those records, so that a list with no changes reads no file.
 */
const { cleanTitle, PLACEHOLDER } = require('./title-record');

const NAMED_WITHIN_MS = 10 * 60e3;
const SETTLE_MS = 30e3;
const matched = new WeakMap();

function noteClaudeTitles(records, rows, { now = Date.now() } = {}) {
  if (!records || typeof records.read !== 'function' || typeof records.write !== 'function') return 0;
  if (!matched.has(records)) matched.set(records, new Map());
  const seen = matched.get(records);
  let n = 0;
  for (const r of Array.isArray(rows) ? rows : []) {
    if (!r || typeof r.id !== 'string' || !r.id || (r.kind && r.kind !== 'user') || r.parentId) continue;
    const title = cleanTitle(r.title);
    const from = String(r.titleFrom || '');
    if (!title || title === PLACEHOLDER || !from || seen.get(r.id) === title) continue;
    const created = Number(r.createdAt) || 0;
    const young = created > 0 && now - created < NAMED_WITHIN_MS;
    let rec = null;
    try { rec = records.read(r.id); } catch (_) { rec = null; }
    if ((!rec && !young) || (rec && rec.title === title)) { seen.set(r.id, title); continue; }
    let by = '';
    if (from === 'custom') {
      if (rec && rec.at && now - rec.at < SETTLE_MS) continue;
      by = 'user';
    } else if (!rec || rec.by === 'extension') by = 'extension';
    else { seen.set(r.id, title); continue; }
    try { records.write(r.id, { title, by, at: now }); seen.set(r.id, title); n += 1; } catch (_) { /* written on the next list read */ }
  }
  return n;
}

module.exports = { noteClaudeTitles, NAMED_WITHIN_MS, SETTLE_MS };
