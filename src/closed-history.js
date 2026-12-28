// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * The record of what was closed on this machine, which the session list's Recently closed and the grey stripe on a row
 * closed lately come from (src/session-list.js). One file for the machine, closed.json in the folder of the project
 * records (src/session-store.js), which every window of every project reads, so a conversation closed in one window is
 * in Recently closed in each window whose list has it:
 *
 *   { "format": 1, "closed": [{ "k": <key>, "at": <ms>, "where": "tab" | "sidebar" | "", "p": <project key> }] }
 *
 * newest first, one entry for each conversation, at most KEEP of them. `k` is the conversation's key as the project
 * records write it (storeKey()), `at` when it was closed, `where` where it was shown then ('' when not known), and `p`
 * the project of the window that closed it, which Reopen Closed Conversation goes by. An entry is not removed when its
 * conversation opens again: the list leaves out the ones open now, and the next closing moves it to the head.
 *
 * Several windows write it: a write takes the lock folder beside the file, reads the file as it is now, puts the
 * window's pending entries into it (of two closings of one conversation, the later wins), writes the whole file under a
 * temporary name, renames it into place and releases the lock. A lock older than LOCK_STALE_MS was left by a window
 * that died while writing, and is taken over. While the window may not write, as in Restricted Mode, its entries wait
 * in memory and are read with the file's.
 *
 * Windows of several builds share the file. One whose `format` is above FORMAT, as a later build would write it, is left
 * as it is: nothing here writes it, deletes it or writes this build's format over it, and none of its entries are taken
 * up; the window's own entries wait in memory as in Restricted Mode. Builds before this one take a file of any other
 * format as empty and write theirs over it, so a later format is to be written to a file of another name, leaving this
 * one to the format it has.
 */
const fs = require('fs');
const path = require('path');
const { writeAtomic } = require('./files');

const FILE = 'closed.json';
const FORMAT = 1;
/* Enough for the 50 that each window counts (CLOSED_KEEP in session-list.js) with many projects on the machine. */
const KEEP = 1000;
const LOCK_STALE_MS = 10000;
const RETRY_MS = 60;
const WHERE = ['tab', 'sidebar'];
const PROJECT_MAX = 64;

const isKey = (k) => {
  if (typeof k !== 'string' || k.length > 2000) return false;
  try { const v = JSON.parse(k); return Array.isArray(v) && v.length === 2 && typeof v[0] === 'string' && typeof v[1] === 'string' && !!v[0] && !!v[1]; } catch (_) { return false; }
};
/* `c` checked and trimmed to an entry, or null when it is not one. */
function entryOf(c) {
  if (!c || typeof c !== 'object' || !isKey(c.k) || !(Number.isFinite(c.at) && c.at > 0)) return null;
  return { k: c.k, at: c.at, where: WHERE.includes(c.where) ? c.where : '', p: typeof c.p === 'string' ? c.p.slice(0, PROJECT_MAX) : '' };
}

/* `newer` and `older` merged as the top of this file describes. Of two closings at the same time, the one added later
   comes first: one from `newer` before one from `older`, and within a list, the earlier one. */
function merged(newer, older) {
  const best = new Map();
  for (const c of newer.concat(older)) {
    const e = entryOf(c);
    if (!e) continue;
    const had = best.get(e.k);
    if (!had || e.at > had.at) { if (had) best.delete(e.k); best.set(e.k, e); }
  }
  const out = [...best.values()];
  const place = new Map(out.map((e, i) => [e, i]));
  return out.sort((a, b) => (b.at - a.at) || (place.get(a) - place.get(b))).slice(0, KEEP);
}

/* The entries in `file`, and whether it is of a later format than FORMAT (`newer`), whose entries are not taken up. */
function load(file) {
  try {
    const d = JSON.parse(fs.readFileSync(file, 'utf8'));
    if (d && typeof d === 'object' && typeof d.format === 'number' && d.format > FORMAT) return { list: [], newer: true };
    if (d && d.format === FORMAT && Array.isArray(d.closed)) return { list: merged(d.closed, []), newer: false };
  } catch (_) { /* none yet, or unreadable: start empty */ }
  return { list: [], newer: false };
}
const readFile = (file) => load(file).list;

function createClosedHistory({ dir, now = Date.now, log = () => {}, writable = () => true } = {}) {
  const file = path.join(dir, FILE);
  const lock = `${file}.lock`;
  let cache = [], sig = '', pending = [], view = null, timer = null, closed = false, saidNewer = false;

  /* A write puts a new file in place, so a changed inode shows a new version even when the clock's tick has not moved
     the modification time. */
  function fromFile() {
    let s = 'none';
    try { const st = fs.statSync(file, { throwIfNoEntry: false }); if (st) s = `${st.ino}:${st.size}:${st.mtimeMs}`; } catch (_) { /* none */ }
    if (s !== sig) { cache = s === 'none' ? [] : readFile(file); sig = s; view = null; }
    return cache;
  }
  function list() {
    const base = fromFile();
    if (!pending.length) return base;
    if (!view) view = merged(pending, base);
    return view;
  }

  function takeLock() {
    try { fs.mkdirSync(dir, { recursive: true }); } catch (_) { /* the mkdir below says */ }
    try { fs.mkdirSync(lock); return true; } catch (_) { /* taken */ }
    try { if (now() - fs.statSync(lock).mtimeMs > LOCK_STALE_MS) { fs.rmdirSync(lock); fs.mkdirSync(lock); return true; } } catch (_) { /* another took it */ }
    return false;
  }
  /* Writes what is pending; true once nothing is left to write. */
  function flush() {
    timer = null;
    if (!pending.length) return true;
    if (!writable()) return false;
    if (!takeLock()) { if (!closed) timer = setTimeout(flush, RETRY_MS); return false; }
    try {
      const got = load(file);
      /* Kept by a later build: the entries wait here, and the next closing tries again. */
      if (got.newer) {
        if (!saidNewer) { saidNewer = true; log(`session list: ${file} is kept by a later build in a newer format; this window leaves it as it is and keeps its closings here`); }
        return false;
      }
      const out = merged(pending, got.list);
      writeAtomic(file, `${JSON.stringify({ format: FORMAT, closed: out })}\n`);
      pending = [];
      sig = '';
      return true;
    } catch (e) {
      log(`session list: writing ${file}: ${(e && e.message) || e}`);
      if (!closed) timer = setTimeout(flush, RETRY_MS * 10);
      return false;
    } finally {
      try { fs.rmdirSync(lock); } catch (_) { /* gone */ }
    }
  }

  return {
    file,
    /* The entries, newest first: the file's and those still to be written. */
    list,
    /* Entries [{ k, at, where, p }] to put in; one older than the closing the file has for its conversation changes
       nothing. */
    add(entries) {
      const add = (Array.isArray(entries) ? entries : []).map(entryOf).filter(Boolean);
      if (!add.length) return;
      /* The latest first, in the order given; one entry for each conversation, so that entries waiting to be written
         stay at most KEEP however often they are added. */
      pending = merged(add, pending);
      view = null;
      if (!timer && !closed) timer = setTimeout(flush, 0);
    },
    flush,
    pending: () => pending.length,
    dispose() { closed = true; if (timer) clearTimeout(timer); timer = null; flush(); },
  };
}

module.exports = { createClosedHistory, merged, FILE, FORMAT, KEEP, LOCK_STALE_MS };
