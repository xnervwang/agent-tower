// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * The work plan's part of a Claude Code conversation's context: how often the plugin put the plan in front of Claude
 * since the conversation's last compaction, and how long those notes were in all, read from the end of the
 * conversation's own transcript. Claude Code does not count it: its context usage counts the notes among the messages.
 *
 * A note is an attachment record of type hook_additional_context for UserPromptSubmit whose text starts with the plan's
 * opening words (inject-work-plan.py); the time-zone hook and the others write the same kind of record, and the opening
 * words tell them apart. Claude Code saves an output over 10,000 characters to a file and gives the model a
 * <persisted-output> preview instead; that preview is what is counted.
 *
 * It needs nothing but Node's fs, so that the conversation host can load it beside the engine.
 *
 *   measure(file)      Promise of { count, chars, since } or null: since is 'compaction', 'start' or 'limit'
 *   category(m)        the measurement as a context usage category, or null when nothing was put in
 *   planCategory(file) both
 */
const fs = require('fs');

const MARK = "This conversation's work plan";
const PERSISTED = '<persisted-output>';
/* No more of a transcript is read back than this. */
const MAX_BYTES = 64 << 20;
const CHUNK = 1 << 20;
/* Characters to a token, as Claude Code estimates text it has not counted. */
const CHARS_PER_TOKEN = 4;

const COMPACT = Buffer.from('"compact_boundary"'), HOOK = Buffer.from('"hook_additional_context"');
const injected = (s) => typeof s === 'string' && (s.startsWith(MARK) || (s.startsWith(PERSISTED) && s.includes('\n' + MARK)));
const isCompaction = (r) => r.type === 'system' && r.subtype === 'compact_boundary';
const fresh = (since) => ({ count: 0, chars: 0, since });

/* Counts the plan's notes in one hook record into `out`; a record whose uuid is in `seen` is counted once. */
function countIn(r, out, seen) {
  const a = r.type === 'attachment' ? r.attachment : null;
  if (!(a && a.type === 'hook_additional_context' && a.hookEvent === 'UserPromptSubmit' && Array.isArray(a.content))) return;
  if (r.uuid && seen.has(r.uuid)) return;
  if (r.uuid) seen.add(r.uuid);
  for (const s of a.content) if (injected(s)) { out.count++; out.chars += s.length; }
}

/* The record on one line, or null when the line has neither marker or is not JSON. */
function recordOf(buf) {
  if (buf.indexOf(COMPACT) === -1 && buf.indexOf(HOOK) === -1) return null;
  try { const r = JSON.parse(buf.toString('utf8')); return r && typeof r === 'object' ? r : null; } catch (_) { return null; }
}

/*
 * Reads `fh` (`size` bytes) backwards to its latest compaction or its start, at most `maxBytes`, taking the lines that
 * end with a newline. { out, seen, from, end, trail }: `from` is where the compaction's line starts, 0 for the start
 * of the file, -1 when the limit was reached; `end` the offset past the last newline, and `trail` what follows it, a
 * line not finished yet.
 */
async function measureBack(fh, size, maxBytes) {
  const out = fresh('start');
  const seen = new Set();
  const line = (buf) => {
    const r = recordOf(buf);
    if (!r) return false;
    if (isCompaction(r)) return true;
    countIn(r, out, seen);
    return false;
  };
  const floor = Math.max(0, size - maxBytes);
  let pos = size, tail = Buffer.alloc(0), last = -1, trail = null;
  while (pos > floor) {
    const n = Math.min(CHUNK, pos - floor);
    pos -= n;
    const buf = Buffer.alloc(n);
    const { bytesRead } = await fh.read(buf, 0, n, pos);
    const data = tail.length ? Buffer.concat([buf.subarray(0, bytesRead), tail]) : buf.subarray(0, bytesRead);
    let end = data.length;
    while (end > 0) {
      const i = data.lastIndexOf(0x0a, end - 1);
      if (i === -1) break;
      if (last < 0) { last = pos + i + 1; trail = Buffer.from(data.subarray(i + 1, end)); }
      else if (end > i + 1 && line(data.subarray(i + 1, end))) { out.since = 'compaction'; return { out, seen, from: pos + i + 1, end: last, trail }; }
      end = i;
    }
    tail = Buffer.from(data.subarray(0, end));
  }
  if (floor > 0) out.since = 'limit';
  else if (last < 0) trail = tail;
  else if (tail.length && line(tail)) out.since = 'compaction';
  return { out, seen, from: floor > 0 ? -1 : 0, end: Math.max(last, 0), trail };
}

/* The measurement `m` with its unfinished last line counted as if it were whole; `m` itself is left as it was, since
   the rest of that line may still change what it is. */
function withTrail(m, trail) {
  const out = { ...m.out };
  const r = trail && trail.length ? recordOf(trail) : null;
  if (!r) return out;
  if (isCompaction(r)) return fresh('compaction');
  countIn(r, out, { has: (u) => m.seen.has(u), add: () => {} });
  return out;
}

/* Reads `fh` forwards from `at` to `size` and adds each line that ends with a newline to `m`, a measurement
   measureBack() made, as if the file had been read back then. Moves m.end past the last of them and returns what
   follows it. */
async function measureOn(fh, at, size, m) {
  let pos = at, carry = null;
  while (pos < size) {
    const n = Math.min(CHUNK, size - pos), buf = Buffer.alloc(n);
    const { bytesRead } = await fh.read(buf, 0, n, pos);
    if (!bytesRead) break;
    const data = carry ? Buffer.concat([carry, buf.subarray(0, bytesRead)]) : buf.subarray(0, bytesRead);
    const base = pos - (carry ? carry.length : 0);
    pos += bytesRead;
    let start = 0;
    for (let nl = data.indexOf(0x0a); nl !== -1; nl = data.indexOf(0x0a, start)) {
      const r = recordOf(data.subarray(start, nl));
      if (r && isCompaction(r)) { m.out = fresh('compaction'); m.seen = new Set(); m.from = base + start; } else if (r) countIn(r, m.out, m.seen);
      start = nl + 1;
      m.end = base + start;
    }
    carry = Buffer.from(data.subarray(start));
  }
  return carry;
}

/*
 * The last measurement of each file and the inode it was taken of, so that asking again reads only what was written
 * since: each new line either adds to it or, a compaction, starts it again. A file that got shorter or was replaced is
 * measured from its end again, and so is one whose part since its compaction has outgrown `maxBytes`.
 */
const kept = new Map();
const KEEP_FILES = 64;

/** Reads `file` back to its latest compaction, or to its start, but no more than `maxBytes`. Resolves to
    { count, chars, since }, or null when the file cannot be read. */
async function measure(file, maxBytes = MAX_BYTES) {
  if (typeof file !== 'string' || !file) return null;
  const key = `${file}\0${maxBytes}`;
  let entry = kept.get(key);
  if (!entry) {
    entry = { done: Promise.resolve(), m: null, ino: 0 };
    kept.set(key, entry);
    for (const k of kept.keys()) { if (kept.size <= KEEP_FILES) break; if (k !== key) kept.delete(k); }
  }
  /* One measurement of a file at a time, each going on from where the one before left it. */
  const run = entry.done.then(() => measureNow(file, maxBytes, entry));
  entry.done = run.then(() => {}, () => {});
  return run;
}

async function measureNow(file, maxBytes, entry) {
  let fh;
  try { fh = await fs.promises.open(file, 'r'); } catch (_) { entry.m = null; return null; }
  try {
    const st = await fh.stat(), size = st.size;
    /* Whether a walk back of at most maxBytes from the end would still reach where the measurement starts. */
    const fits = (x) => !!x && x.from >= 0 && (x.from > size - maxBytes || (x.from === 0 && size <= maxBytes));
    let m = entry.m && st.ino && entry.ino === st.ino && size >= entry.m.end && fits(entry.m) ? entry.m : null;
    entry.m = null;
    let trail = m ? await measureOn(fh, m.end, size, m) : null;
    if (!fits(m)) { m = await measureBack(fh, size, maxBytes); trail = m.trail; }
    m.trail = null;
    entry.m = m;
    entry.ino = st.ino;
    return withTrail(m, trail);
  } catch (_) {
    entry.m = null;
    return null;
  } finally {
    await fh.close();
  }
}

/**
 * The measurement `m` as a category of the engine's context usage (contract.js contextUsage), or null when nothing
 * was put in: { id: 'work_plan', name: 'Work plan', tokens, kind: 'part', count, chars, since }. The notes are among
 * the messages Claude Code counts, so `kind` 'part' says the tokens are a share of another category and are not to be
 * added to the total again. `tokens` is an estimate from the characters; `since` says what the count goes back to:
 * 'since the last compaction', 'since the conversation began' or 'in the last 64 MB of the transcript'.
 */
function category(m, maxBytes = MAX_BYTES) {
  if (!m || !m.count) return null;
  const since = m.since === 'compaction' ? 'since the last compaction'
    : m.since === 'limit' ? `in the last ${maxBytes >= 1 << 20 ? `${Math.round(maxBytes / (1 << 20))} MB` : `${Math.round(maxBytes / 1024)} KB`} of the transcript`
      : 'since the conversation began';
  return { id: 'work_plan', name: 'Work plan', tokens: Math.round(m.chars / CHARS_PER_TOKEN), kind: 'part', count: m.count, chars: m.chars, since };
}

/** measure() and category() of the transcript `file`: Promise of the category or null. */
const planCategory = async (file, maxBytes = MAX_BYTES) => category(await measure(file, maxBytes), maxBytes);

module.exports = { MARK, MAX_BYTES, CHARS_PER_TOKEN, measure, category, planCategory };
