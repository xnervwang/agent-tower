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
 * A row says whether Codex has named the conversation (`named`) and when it did (`namedAt`, the time of its line in
 * Codex's session index: src/engines/codex/items.js); the name is "early" when Codex gave it within NAMED_WITHIN_MS of
 * the conversation's start. Without that time, the start alone decides: the name is early while the conversation is
 * younger than NAMED_WITHIN_MS.
 *
 *   no record     Codex's while Codex has not named it (its title is its first message) or named it early, kept with
 *                 the time of the start or of the naming; else the user's
 *   placeholder   the record of one started here: the title Codex lists is Codex's, at once
 *   a record      once it is SETTLE_MS old (a rename made here writes the record first, and the list shows the new title
 *                 a moment later): Codex's when the record is Codex's and the new name is early, else the user's
 *   none          sub-agents and background runs, which are not renamed
 *
 * noteCodexTitles(records, rows, { now }) returns how many records it wrote. For each row whose record matched its
 * title, that title and the row's naming and start are remembered for those records, so that a list with no changes
 * reads no file.
 */
const { cleanTitle, PLACEHOLDER } = require('./title-record');

const NAMED_WITHIN_MS = 10 * 60e3;
const SETTLE_MS = 30e3;
const matched = new WeakMap();
const ms = (v) => (Number.isFinite(Number(v)) && Number(v) > 0 ? Number(v) : 0);

function noteCodexTitles(records, rows, { now = Date.now() } = {}) {
  if (!records || typeof records.read !== 'function' || typeof records.write !== 'function') return 0;
  if (!matched.has(records)) matched.set(records, new Map());
  const seen = matched.get(records);
  let n = 0;
  for (const r of Array.isArray(rows) ? rows : []) {
    if (!r || typeof r.id !== 'string' || !r.id || (r.kind && r.kind !== 'user') || r.parentId) continue;
    const title = cleanTitle(r.title);
    if (!title || title === PLACEHOLDER) continue;
    const named = r.named === true;
    const namedAt = named ? ms(r.namedAt) : 0;
    const created = ms(r.createdAt);
    const key = [title, named, namedAt, created].join('\n');
    if (seen.get(r.id) === key) continue;
    const early = namedAt ? created > 0 && namedAt - created <= NAMED_WITHIN_MS : created > 0 && now - created < NAMED_WITHIN_MS;
    let rec = null;
    try { rec = records.read(r.id); } catch (_) { rec = null; }
    if (rec && rec.title === title) { seen.set(r.id, key); continue; }
    let next;
    if (!rec) {
      next = !named ? { title, by: 'extension', at: created || now }
        : early ? { title, by: 'extension', at: namedAt || now } : { title, by: 'user', at: namedAt || now };
    } else if (rec.by === 'extension' && rec.title === PLACEHOLDER) {
      next = { title, by: 'extension', at: now };
    } else {
      if (rec.at && now - rec.at < SETTLE_MS) continue;
      next = rec.by === 'extension' && early ? { title, by: 'extension', at: namedAt || now } : { title, by: 'user', at: now };
    }
    try { records.write(r.id, next); seen.set(r.id, key); n += 1; } catch (_) { /* written on the next list read */ }
  }
  return n;
}

module.exports = { noteCodexTitles, NAMED_WITHIN_MS, SETTLE_MS };
