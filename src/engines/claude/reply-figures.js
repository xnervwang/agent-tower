// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * The figures under each reply of a Claude Code conversation, kept per conversation so that a replay shows them again,
 * as Claude Code Plus keeps them for its panel.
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
 * One small file per conversation in `dir`, { v: 1, replies: [[uuid, context, window, cost, turnCost], ...] }, oldest
 * first, a figure it lacks being null, replaced whole through a temporary file. A file that is missing, cut short or of
 * another shape reads as empty. The file is read again just before each write, so two windows showing one conversation
 * lose nothing to each other short of writing in the same instant. A file keeps the newest MAX_REPLIES replies, dropping
 * the oldest first; when a new file makes more than MAX_FILES, the ones changed longest ago are deleted. Deleting the
 * conversation deletes its file (index.js deleteSession).
 */
const fs = require('fs');
const path = require('path');
const { writeAtomic } = require('../../files');

const DIR = 'reply-figures';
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

/** The rows kept in a file, oldest first; [] for anything that is not such a file. */
function read(file) {
  if (!file) return [];
  let data;
  try { data = JSON.parse(fs.readFileSync(file, 'utf8')); } catch (_) { return []; }
  if (!data || typeof data !== 'object' || !Array.isArray(data.replies)) return [];
  const out = [];
  for (const r of data.replies) { const c = cleanRow(r); if (c) out.push(c); }
  return out;
}

/* Deletes the conversation files changed longest ago until at most `max` are left, never `spare`. */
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
  for (let i = 0; i < aged.length && names.length - i > max; i++) {
    try { fs.unlinkSync(aged[i][1]); } catch (_) { /* gone already, or tried again next time */ }
  }
}

/** Puts reply `f` into conversation `id`'s file as its newest; whether the file was written. */
function keep(dir, id, f, { max = MAX_REPLIES, maxFiles = MAX_FILES } = {}) {
  const file = fileOf(dir, id);
  const row = file ? rowOf(f) : null;
  if (!row) return false;
  const existed = fs.existsSync(file);
  const all = new Map(read(file).map((r) => [r[0], r]));
  const had = all.get(row[0]);
  if (had && had.every((v, i) => v === row[i])) return false;
  all.delete(row[0]);
  all.set(row[0], row);
  fs.mkdirSync(dir, { recursive: true });
  writeAtomic(file, JSON.stringify({ v: 1, replies: [...all.values()].slice(-Math.max(1, max)) }));
  if (!existed) prune(dir, maxFiles, file);
  return true;
}

/* A row as the replay takes it. */
const figuresOf = (r) => ({ contextUsed: r[1], contextWindow: r[2], costUsd: r[3], turnCostUsd: r[4] });

/*
 * Gives conversation `to` the replies of conversation `from` that `rows` (a Map of uuid to uuid) maps, under their new
 * uuids, after the ones it has; whether its file was written.
 */
function copy(dir, from, to, rows, { max = MAX_REPLIES, maxFiles = MAX_FILES } = {}) {
  const file = fileOf(dir, to);
  if (!file || !(rows instanceof Map)) return false;
  const lower = new Map([...rows].map(([k, v]) => [String(k).toLowerCase(), String(v).toLowerCase()]));
  const moved = read(fileOf(dir, from)).filter((r) => lower.has(r[0])).map((r) => [lower.get(r[0]), ...r.slice(1)]).filter((r) => ID.test(r[0]));
  if (!moved.length) return false;
  const existed = fs.existsSync(file);
  const all = new Map(read(file).map((r) => [r[0], r]));
  for (const r of moved) all.set(r[0], r);
  fs.mkdirSync(dir, { recursive: true });
  writeAtomic(file, JSON.stringify({ v: 1, replies: [...all.values()].slice(-Math.max(1, max)) }));
  if (!existed) prune(dir, maxFiles, file);
  return true;
}

/*
 * The engine's store, its files in `dir` ('' keeps nothing):
 *   of(ids)          the replies kept for the conversations `ids`, a Map of uuid to { contextUsed, contextWindow,
 *                    costUsd, turnCostUsd }, each null when not kept
 *   keep(id, f)      keeps reply f, { id: uuid, contextUsed, contextWindow, costUsd, turnCostUsd }, for conversation id
 *   copy(from, to, rows)   gives a copy `to` the replies of `from` it holds, `rows` mapping their uuids to the copy's
 *   forget(id)       deletes conversation id's file
 *   measure(id)      { path, files: 1, bytes } for its file, null when it has none
 */
function create({ dir = '', log = () => {} } = {}) {
  const say = (e) => log(`reply figures: ${(e && e.message) || e}`);
  return {
    of(ids) {
      const out = new Map();
      for (const id of Array.isArray(ids) ? ids : [ids]) for (const r of read(fileOf(dir, id))) out.set(r[0], figuresOf(r));
      return out;
    },
    keep(id, f) { try { return keep(dir, id, f); } catch (e) { say(e); return false; } },
    copy(from, to, rows) { try { return copy(dir, from, to, rows); } catch (e) { say(e); return false; } },
    forget(id) {
      const file = fileOf(dir, id);
      if (!file) return;
      try { fs.unlinkSync(file); } catch (e) { if (!e || e.code !== 'ENOENT') say(e); }
    },
    measure(id) {
      const file = fileOf(dir, id);
      try { return file ? { path: file, files: 1, bytes: fs.statSync(file).size } : null; } catch (_) { return null; }
    },
    fileOf: (id) => fileOf(dir, id),
  };
}

module.exports = { create, read, keep, copy, prune, rowOf, fileOf, DIR, MAX_REPLIES, MAX_FILES };
