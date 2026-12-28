// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * What one Claude Code projects folder holds, kept between listings (index.js listSessions): the transcripts of every
 * project folder, { id, file, mtimeMs, size } as sessions.js transcriptsIn() gives them. The list of every conversation
 * and the copies a conversation has in other project folders are read from it, so that a listing does not read the
 * thousands of project folders again; a folder's own list still reads its project folders, which are few.
 *
 * It is read in full once, the folder watched first (transcript-watch.js), and then kept by what the watch hears: a
 * transcript heard of is looked at again, alone, at the next listing; a project folder heard of, or one the projects
 * folder now holds or no longer holds (sessions.js rootFolders, read again once its modification time changes), is read
 * again whole. A transcript made or removed, or a project folder, makes the engine say its list changed (`onChange`)
 * once `settleMs` pass without another. An append to a transcript does not: the next listing reads it, the session list
 * asks every minute, and the end of a turn run elsewhere changes the sessions folder, which the engine hears of itself
 * (sessions.js watchOpen). The engine tells of the transcripts it writes or removes itself (touched()).
 *
 * While it is live, it keeps the folder for sessions.js transcriptOf() too (keepWatched()): a transcript no project
 * folder holds is looked for again only once the watch hears of it or of a project folder, or after a full read.
 *
 * Every `fullMs` it is read in full again, a little at a time, and what that read finds is put in place of what it had.
 * A difference no event told of, in a transcript last modified more than GRACE_MS before the read began, is one the
 * watch missed: the log says how many transcripts were added, removed and changed and how many of those the watch did
 * not report, with no path or id, and the next full read comes after `checkSoonMs`. After two such reads in a row, and
 * where the folder cannot be watched (its file system sends no change events, networkFs; the watch cannot be set up, or
 * stops), it is given up, live() false: the engine then reads the folder at each listing as before, and the log says
 * why, once.
 *
 * createIndex({ root, watch, onChange, log, skipped, setTimer, clearTimer, statfs, platform, fullMs, checkSoonMs,
 * settleMs }) gives { ready(), live(), all(), copies(), touched(file), dispose() }: ready() the Promise of the first full
 * read; all() every transcript; copies() a Map of each id that has transcripts in more than one project folder to their
 * paths, as sessions.js duplicatesOf() gives it.
 */
const fs = require('fs');
const path = require('path');
const sessions = require('./sessions');
const { networkFs } = require('./transcript-watch');

const FULL_MS = 5 * 60e3;
const CHECK_SOON_MS = 60e3;
const SETTLE_MS = 1000;
/* How long before a full read a change may have been made and its event not have come yet. */
const GRACE_MS = 5000;
/* How long a full read reads at a stretch before the event loop turns. */
const SLICE_MS = 15;
const MISSED_READS = 2;

function createIndex({ root, watch, onChange = () => {}, log = () => {}, skipped, setTimer = setTimeout, clearTimer = clearTimeout,
  statfs = fs.statfsSync, platform = process.platform, fullMs = FULL_MS, checkSoonMs = CHECK_SOON_MS, settleMs = SETTLE_MS } = {}) {
  /* 'new', 'reading' (its first full read), 'live', 'off' (given up). */
  let state = 'new';
  let starting = null, watcher = null, disposed = false;
  /* Project folder name -> Map of file name -> entry. */
  let dirs = new Map();
  /* What the watch told of since the last listing: transcripts to look at again, project folders to read again. */
  const pending = new Set(), pendingDirs = new Set();
  /* During a full read: the transcripts and project folders the watch told of meanwhile. */
  let heard = null;
  /* The projects folder's reading (sessions.js rootFolders) that `dirs` follows. */
  let rootSeen = null;
  let version = 0, copiesAt = -1, copiesKept = new Map();
  let fullTimer = null, settleTimer = null, missedReads = 0;
  /* Its hold on the folder for transcriptOf()'s misses (sessions.js keepWatched()), while it is live. */
  let keep = null;
  const unkeep = () => { if (keep) { keep.dispose(); keep = null; } };

  const later = (fn, ms) => { const h = setTimer(fn, ms); if (h && typeof h.unref === 'function') h.unref(); return h; };
  function giveUp(why) {
    if (state === 'off') return;
    state = 'off';
    unkeep();
    if (watcher) { try { watcher.dispose(); } catch (_) { /* gone */ } watcher = null; }
    if (fullTimer) { clearTimer(fullTimer); fullTimer = null; }
    if (settleTimer) { clearTimer(settleTimer); settleTimer = null; }
    dirs = new Map();
    pending.clear();
    pendingDirs.clear();
    version++;
    if (!disposed) log(`the conversation list reads the projects folder in full at each listing: ${why}`);
  }
  const soon = () => {
    if (settleTimer || state === 'off' || disposed) return;
    settleTimer = later(() => { settleTimer = null; if (state !== 'off' && !disposed) onChange(); }, settleMs);
  };
  const partsOf = (file) => {
    const r = path.relative(root, String(file || ''));
    return r && !r.startsWith('..') && !path.isAbsolute(r) ? r.split(/[\\/]+/) : null;
  };
  function onEvent(kind, file) {
    if (state === 'off' || disposed) return;
    const parts = partsOf(file);
    if (!parts) return;
    if (parts.length === 1) { if (keep) keep.changed(); pendingDirs.add(parts[0]); if (heard) heard.add(parts[0]); soon(); return; }
    if (parts.length !== 2 || !parts[1].endsWith('.jsonl')) return;
    const f = path.join(root, parts[0], parts[1]);
    if (keep) keep.heard(f);
    pending.add(f);
    if (heard) heard.add(f);
    if (kind !== 'change') soon();
  }
  function onError(e) { if (e && e.fatal) giveUp(`its watch stopped (${e.code || 'error'})`); }

  /* The transcripts of project folder `name`, or null when it cannot be read. */
  function readDir(name) {
    const dir = path.join(root, name);
    let names;
    try { names = fs.readdirSync(dir); } catch (_) { return null; }
    const m = new Map();
    for (const n of names) { const e = sessions.entryOf(path.join(dir, n), skipped); if (e) m.set(n, e); }
    return m;
  }
  /* What is kept, brought up to what the watch told of and to the project folders the projects folder holds now. */
  function sync() {
    if (state !== 'live') return;
    const r = sessions.rootFolders(root);
    if (r !== rootSeen) {
      rootSeen = r;
      const names = new Set(r ? r.dirs : []);
      for (const name of [...dirs.keys()]) if (!names.has(name)) { dirs.delete(name); version++; }
      for (const name of names) if (!dirs.has(name)) pendingDirs.add(name);
    }
    for (const name of pendingDirs) {
      const m = readDir(name);
      if (m) dirs.set(name, m); else dirs.delete(name);
      version++;
    }
    pendingDirs.clear();
    for (const f of pending) {
      const m = dirs.get(path.basename(path.dirname(f)));
      if (!m) continue;
      const n = path.basename(f);
      const e = sessions.entryOf(f, skipped), was = m.get(n);
      if (e && (!was || was.size !== e.size || was.mtimeMs !== e.mtimeMs)) { m.set(n, e); version++; } else if (!e && was) { m.delete(n); version++; }
    }
    pending.clear();
  }
  /* Every project folder, a little at a time: { next, r }, or null once given up. */
  async function readAll() {
    const r = sessions.rootFolders(root);
    const next = new Map();
    let slice = Date.now();
    for (const name of r ? r.dirs : []) {
      if (disposed || state === 'off') return null;
      if (Date.now() - slice >= SLICE_MS) { await new Promise((resolve) => setImmediate(resolve)); slice = Date.now(); }
      const m = readDir(name);
      if (m) next.set(name, m);
    }
    return { next, r };
  }

  async function start() {
    const kind = networkFs(statfs, root, platform);
    if (kind) { giveUp(`its file system (${kind}) sends no change events`); return; }
    if (typeof watch !== 'function') { giveUp('it cannot be watched here'); return; }
    state = 'reading';
    heard = new Set();
    try { watcher = watch(root, { onEvent, onError }); } catch (e) { giveUp(`its watch could not be set up (${(e && e.code) || (e && e.message) || e})`); return; }
    if (state === 'off') { if (watcher) { try { watcher.dispose(); } catch (_) { /* gone */ } watcher = null; } return; }
    const got = await readAll();
    heard = null;
    if (!got || state === 'off' || disposed) return;
    dirs = got.next;
    rootSeen = got.r;
    version++;
    state = 'live';
    keep = sessions.keepWatched(root);
    sync();
    fullTimer = later(check, fullMs);
  }

  async function check() {
    fullTimer = null;
    if (state !== 'live' || disposed) return;
    sync();
    const began = Date.now();
    heard = new Set();
    const got = await readAll();
    const told = heard;
    heard = null;
    if (!got || state !== 'live' || disposed) return;
    let added = 0, removed = 0, changed = 0, missed = 0;
    const unreported = (file, e) => !told.has(file) && !told.has(path.basename(path.dirname(file))) && !(e && e.mtimeMs >= began - GRACE_MS);
    for (const [name, m] of got.next) {
      const was = dirs.get(name) || new Map();
      for (const [n, e] of m) {
        const o = was.get(n);
        if (!o) { added++; if (unreported(e.file, e)) missed++; } else if (o.size !== e.size || o.mtimeMs !== e.mtimeMs) { changed++; if (unreported(e.file, e)) missed++; }
      }
      for (const [n, o] of was) if (!m.has(n)) { removed++; if (unreported(o.file, null)) missed++; }
    }
    for (const [name, was] of dirs) if (!got.next.has(name)) for (const o of was.values()) { removed++; if (unreported(o.file, null)) missed++; }
    dirs = got.next;
    rootSeen = got.r;
    version++;
    if (keep) keep.changed();
    sync();
    if (added || removed || missed) onChange();
    if (missed) {
      missedReads++;
      log(`the full read of the projects folder found ${added} added, ${removed} removed and ${changed} changed transcripts, ${missed} of them not reported by its watch; the list is the full read's`);
      if (missedReads >= MISSED_READS) { giveUp('its watch missed changes in two full reads in a row'); return; }
    } else missedReads = 0;
    fullTimer = later(check, missed ? checkSoonMs : fullMs);
  }

  return {
    ready() { if (!starting) starting = start().catch((e) => giveUp(`it could not be read (${(e && e.message) || e})`)); return starting; },
    live: () => state === 'live' && !disposed,
    all() {
      sync();
      const out = [];
      for (const m of dirs.values()) for (const e of m.values()) out.push(e);
      return out;
    },
    copies() {
      sync();
      if (copiesAt === version) return copiesKept;
      const byId = new Map();
      for (const m of dirs.values()) for (const e of m.values()) { const l = byId.get(e.id); if (l) l.push(e.file); else byId.set(e.id, [e.file]); }
      copiesKept = new Map([...byId].filter(([, l]) => l.length > 1));
      copiesAt = version;
      return copiesKept;
    },
    /* A transcript the engine wrote or removed itself. */
    touched(file) { onEvent('change', file); },
    dispose() {
      disposed = true;
      unkeep();
      if (watcher) { try { watcher.dispose(); } catch (_) { /* gone */ } watcher = null; }
      if (fullTimer) { clearTimer(fullTimer); fullTimer = null; }
      if (settleTimer) { clearTimer(settleTimer); settleTimer = null; }
    },
  };
}

module.exports = { createIndex, FULL_MS, CHECK_SOON_MS, SETTLE_MS, GRACE_MS, MISSED_READS };
