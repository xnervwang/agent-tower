// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * Who gave each Antigravity conversation its title, kept up to date from the Antigravity engine's list in the record
 * beside its plan (title-record.js): each time the Antigravity source reads the list (engine-source.js listSessions), a
 * top-level conversation whose title is not the one its record holds is put down by who most likely gave it. agy names
 * a conversation itself, from its first messages, and may name it again once it has made a name up; Agent Tower cannot
 * rename one over ACP; and the user can rename one only outside Agent Tower, in agy's own interfaces, which agy's list
 * then shows. So:
 *
 *   the extension's  the first title agy lists in place of the placeholder a conversation started here is recorded with
 *                    (title-record.js noteCreated), the title of a conversation with no record, a title agy gave in a
 *                    session update to the agy Agent Tower runs the conversation in (the row's namedHere,
 *                    src/antigravity/handle.js), and a change within NAMED_WITHIN_MS of the extension's record
 *   the user's       any other change, once the record is SETTLE_MS old
 *   none             sub-agents, runs that are not the user's, and rows still showing the placeholder
 *
 * So a supervisor's steward-peek.py names the conversation by the title agy gave it, as steward.py and the Conversations
 * view do. noteAntigravityTitles(records, rows, { now }) returns how many records it wrote. Each title that matched its
 * record is remembered for those records, so that a list with no changes reads no file.
 */
const { cleanTitle, PLACEHOLDER } = require('./title-record');

const SETTLE_MS = 30e3;
/* How long after agy first names a conversation a change of its title still counts as agy's, as for Codex (codex-titles.js). */
const NAMED_WITHIN_MS = 10 * 60e3;
const matched = new WeakMap();

function noteAntigravityTitles(records, rows, { now = Date.now() } = {}) {
  if (!records || typeof records.read !== 'function' || typeof records.write !== 'function') return 0;
  if (!matched.has(records)) matched.set(records, new Map());
  const seen = matched.get(records);
  let n = 0;
  for (const r of Array.isArray(rows) ? rows : []) {
    if (!r || typeof r.id !== 'string' || !r.id || (r.kind && r.kind !== 'user') || r.parentId) continue;
    const title = cleanTitle(r.title);
    if (!title || title === PLACEHOLDER || seen.get(r.id) === title) continue;
    let rec = null;
    try { rec = records.read(r.id); } catch (_) { rec = null; }
    if (rec && rec.title === title) { seen.set(r.id, title); continue; }
    let by;
    if (!rec || (rec.by === 'extension' && rec.title === PLACEHOLDER)) by = 'extension';
    else if (rec.at && now - rec.at < SETTLE_MS) continue;
    else by = r.namedHere === true || (rec.by === 'extension' && rec.at && now - rec.at < NAMED_WITHIN_MS) ? 'extension' : 'user';
    try { records.write(r.id, { title, by, at: now }); seen.set(r.id, title); n += 1; } catch (_) { /* written on the next list read */ }
  }
  return n;
}

module.exports = { noteAntigravityTitles, SETTLE_MS, NAMED_WITHIN_MS };
