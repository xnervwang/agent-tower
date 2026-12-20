// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * The figures under each reply of a Claude Code conversation, kept per conversation so that a replay shows them again.
 *
 * A transcript does not say which of its turns ran here and which in a terminal, so the replay cannot tell which
 * replies had figures, and what it works out for an old reply is not what the reply showed: its context window may be
 * unknown, and its cost is the transcript's estimate. So the conversation hands over each turn's figures as the turn
 * ends here (conversation.js), keyed by the uuid of the reply's last message, and the replay gives figures to the
 * replies kept here and to the newest one only (history.js).
 *
 * A reply's figures are its context in use with the window it is out of (both or neither: a share needs its window),
 * the conversation's cost so far when the reply ended, and what its turn cost. A reply with none of them is not kept.
 *
 * A copy of a conversation (fork.js) has its last record stamped with the time of the copy, as Claude Code's panel
 * writes it, so that the conversation list puts the copy first; the reply that record ends would then show that time,
 * and the time from its message to then. So a copy's file also keeps the time that record has in the original, by its
 * uuid in the copy, and the replay shows the reply at that time (history.js). A copy of a copy takes the times the
 * copy kept for the records it copies.
 *
 * One small file per conversation in `dir`, { v: 1, replies: [[uuid, context, window, cost, turnCost], ...],
 * times?: [[uuid, ms], ...] }, oldest first, a figure it lacks being null, replaced whole through a temporary file. A file
 * that is missing, cut short or of another shape reads as empty. The file is read again just before each write, so two
 * windows showing one conversation lose nothing to each other short of writing in the same instant. A file keeps the
 * newest MAX_REPLIES replies and times, dropping the oldest first; when a new file makes more than MAX_FILES, the ones
 * changed longest ago are deleted. Deleting the conversation deletes its file (index.js deleteSession).
 *
 * A file whose `v` is above FORMAT, as a later build would write it, is only read: its replies and times are read as
 * this build reads its own, and nothing writes it, prunes it or deletes it with its conversation, which the build that
 * wrote it does. Builds before this one take any other shape as empty and write theirs over it, so a later format is to
 * be written to files of another name, leaving these to the format they have.
 */
const fs = require('fs');
const path = require('path');
const { writeAtomic } = require('../../files');

const DIR = 'reply-figures';
/* The format this build writes (`v`). */
const FORMAT = 1;
const ID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
/* About 80 bytes a reply, so a full file is under 250 KB. */
const MAX_REPLIES = 3000;
const MAX_FILES = 500;

const fileOf = (dir, id) => (typeof dir === 'string' && dir && ID.test(String(id || '')) ? path.join(dir, `${id}.json`) : '');
const num = (v) => (typeof v === 'number' && Number.isFinite(v) && v >= 0 ? v : null);
/* A cost to a millionth of a dollar, as the replay counts it. */
const dollars = (v) => (num(v) === null ? null : Math.round(v * 1e6) / 1e6);

/* A reply's figures as a row, or null when it has none: [uuid, context, window, cost, turnCost]. */
function rowOf(f) {
  if (!f || typeof f !== 'object' || typeof f.id !== 'string' || !ID.test(f.id)) return null;
  const used = num(f.contextUsed), win = num(f.contextWindow);
  const share = used > 0 && win > 0;
  const cost = dollars(f.costUsd), turn = dollars(f.turnCostUsd);
  if (!share && cost === null && turn === null) return null;
  return [f.id.toLowerCase(), share ? used : null, share ? win : null, cost, turn];
}

/* A row read from a file, checked as rowOf() makes it. */
const cleanRow = (r) => (Array.isArray(r) ? rowOf({ id: r[0], contextUsed: r[1], contextWindow: r[2], costUsd: r[3], turnCostUsd: r[4] }) : null);

/* A file's content, null for anything that is not such a file. */
function load(file) {
  if (!file) return null;
  let data;
  try { data = JSON.parse(fs.readFileSync(file, 'utf8')); } catch (_) { return null; }
  return data && typeof data === 'object' && Array.isArray(data.replies) ? data : null;
}

/* Whether `file` is of a later format than FORMAT, which is only read. */
function newer(file) {
  if (!file) return false;
  let data;
  try { data = JSON.parse(fs.readFileSync(file, 'utf8')); } catch (_) { return false; }
  return !!data && typeof data === 'object' && typeof data.v === 'number' && data.v > FORMAT;
}

/** The rows kept in a file, oldest first; [] for anything that is not such a file. */
function read(file) {
  const data = load(file);
  const out = [];
  for (const r of data ? data.replies : []) { const c = cleanRow(r); if (c) out.push(c); }
  return out;
}

/** The times kept in a file for a copy's records, a Map of uuid to ms, oldest first; empty when it has none. */
function readTimes(file) {
  const data = load(file);
  const out = new Map();
  for (const t of data && Array.isArray(data.times) ? data.times : []) {
    if (Array.isArray(t) && typeof t[0] === 'string' && ID.test(t[0]) && num(t[1]) > 0) out.set(t[0].toLowerCase(), t[1]);
  }
  return out;
}

/* Writes a file of `rows` and `times` (a Map), each cut to its newest `max`; `times` only when there are any. */
function write(file, rows, times, max) {
  const keep = Math.max(1, max);
  const body = { v: FORMAT, replies: rows.slice(-keep) };
  if (times && times.size) body.times = [...times].slice(-keep);
  writeAtomic(file, JSON.stringify(body));
}

/* Deletes the conversation files changed longest ago until at most `max` are left, never `spare` nor a file of a later
   format. */
function prune(dir, max, spare) {
  let names;
  try { names = fs.readdirSync(dir).filter((n) => n.endsWith('.json') && ID.test(n.slice(0, -5))); } catch (_) { return; }
  if (names.length <= max) return;
  const aged = [];
  for (const n of names) {
    const p = path.join(dir, n);
    if (p === spare) continue;
    try { aged.push([fs.statSync(p).mtimeMs, p]); } catch (_) { /* gone already */ }
  }
  aged.sort((a, b) => a[0] - b[0]);
  let left = names.length;
  for (let i = 0; i < aged.length && left > max; i++) {
    if (newer(aged[i][1])) continue;
    try { fs.unlinkSync(aged[i][1]); } catch (_) { /* gone already, or tried again next time */ }
    left--;
  }
}

/** Puts reply `f` into conversation `id`'s file as its newest; whether the file was written. */
function keep(dir, id, f, { max = MAX_REPLIES, maxFiles = MAX_FILES } = {}) {
  const file = fileOf(dir, id);
  const row = file ? rowOf(f) : null;
  if (!row || newer(file)) return false;
  const existed = fs.existsSync(file);
  const all = new Map(read(file).map((r) => [r[0], r]));
  const had = all.get(row[0]);
  if (had && had.every((v, i) => v === row[i])) return false;
  all.delete(row[0]);
  all.set(row[0], row);
  fs.mkdirSync(dir, { recursive: true });
  write(file, [...all.values()], readTimes(file), max);
  if (!existed) prune(dir, maxFiles, file);
  return true;
}

/* A row as the replay takes it. */
const figuresOf = (r) => ({ contextUsed: r[1], contextWindow: r[2], costUsd: r[3], turnCostUsd: r[4] });

/*
 * Gives conversation `to` the replies of conversation `from` that `rows` (a Map of uuid to uuid) maps, under their new
 * uuids, after the ones it has, and the times `from` kept for the records it maps. `times`, a Map of a uuid in `to` to
 * ms, gives the time a record of the copy had where it was copied from, for those `from` kept none for; whether the
 * file was written. With `figures` false only the times are given: a copy that does not take the original's place shows
 * no figures of the original's replies, since the copy made none of those calls.
 */
function copy(dir, from, to, rows, { times = null, figures = true, max = MAX_REPLIES, maxFiles = MAX_FILES } = {}) {
  const file = fileOf(dir, to);
  if (!file || !(rows instanceof Map) || newer(file)) return false;
  const lower = new Map([...rows].map(([k, v]) => [String(k).toLowerCase(), String(v).toLowerCase()]));
  const source = fileOf(dir, from);
  const moved = !figures ? [] : read(source).filter((r) => lower.has(r[0])).map((r) => [lower.get(r[0]), ...r.slice(1)]).filter((r) => ID.test(r[0]));
  const timed = new Map();
  for (const [k, ms] of readTimes(source)) if (lower.has(k) && ID.test(lower.get(k))) timed.set(lower.get(k), ms);
  for (const [k, ms] of times instanceof Map ? times : []) {
    const key = String(k).toLowerCase();
    if (ID.test(key) && num(ms) > 0 && !timed.has(key)) timed.set(key, ms);
  }
  if (!moved.length && !timed.size) return false;
  const existed = fs.existsSync(file);
  const all = new Map(read(file).map((r) => [r[0], r]));
  for (const r of moved) all.set(r[0], r);
  const at = readTimes(file);
  for (const [k, ms] of timed) at.set(k, ms);
  fs.mkdirSync(dir, { recursive: true });
  write(file, [...all.values()], at, max);
  if (!existed) prune(dir, maxFiles, file);
  return true;
}

/*
 * The engine's store, its files in `dir` ('' keeps nothing):
 *   of(ids)          the replies kept for the conversations `ids`, a Map of uuid to { contextUsed, contextWindow,
 *                    costUsd, turnCostUsd }, each null when not kept, and `at`, the time a copy's record had in the
 *                    original, for the records it was kept for (with no figures when only that was kept)
 *   keep(id, f)      keeps reply f, { id: uuid, contextUsed, contextWindow, costUsd, turnCostUsd }, for conversation id
 *   copy(from, to, rows, times, { figures })   gives a copy `to` the replies of `from` it holds and their times, `rows`
 *                    mapping their uuids to the copy's, and `times` (optional, a Map of the copy's uuid to ms) the time a
 *                    record the copy stamped had in `from`; with `figures` false (a fork) the times only
 *   forget(id)       deletes conversation id's file, unless it is of a later format
 *   measure(id)      { path, files: 1, bytes } for the file forget() deletes, null when it has none
 */
function create({ dir = '', log = () => {} } = {}) {
  const say = (e) => log(`reply figures: ${(e && e.message) || e}`);
  return {
    of(ids) {
      const out = new Map();
      for (const id of Array.isArray(ids) ? ids : [ids]) {
        const file = fileOf(dir, id);
        for (const r of read(file)) out.set(r[0], figuresOf(r));
        for (const [k, ms] of readTimes(file)) out.set(k, { ...(out.get(k) || { contextUsed: null, contextWindow: null, costUsd: null, turnCostUsd: null }), at: ms });
      }
      return out;
    },
    keep(id, f) { try { return keep(dir, id, f); } catch (e) { say(e); return false; } },
    copy(from, to, rows, times, { figures = true } = {}) { try { return copy(dir, from, to, rows, { times, figures }); } catch (e) { say(e); return false; } },
    forget(id) {
      const file = fileOf(dir, id);
      if (!file || newer(file)) return;
      try { fs.unlinkSync(file); } catch (e) { if (!e || e.code !== 'ENOENT') say(e); }
    },
    measure(id) {
      const file = fileOf(dir, id);
      try { return file && !newer(file) ? { path: file, files: 1, bytes: fs.statSync(file).size } : null; } catch (_) { return null; }
    },
    fileOf: (id) => fileOf(dir, id),
  };
}

module.exports = { create, read, readTimes, keep, copy, prune, rowOf, fileOf, newer, DIR, FORMAT, MAX_REPLIES, MAX_FILES };
