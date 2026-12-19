// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * Which conversations the other VS Code windows on this machine show, for the session list's "open elsewhere". Each
 * source extension already writes the conversations it shows in its window to <its plan dir>/windows/<pid>.json
 * (shared/host/window-entries.js), with the window's name (a remote window's carries its host); this reads those
 * files for every source rather than have each window write a second one. An entry older than STALE_MS, or whose
 * process is gone, is a window that closed. One whose `pageAt`, the last time a page of the source in that window
 * reported in, is older than NO_PAGE_MS is a window with nothing on the screen: an extension host whose computer slept
 * or lost its connection lives on for a while after a new window took over. Entries from older builds have no `pageAt`
 * and count as shown.
 *
 * On a home folder that several machines share, an entry can be another machine's window: its `domain` (its pid domain)
 * is not this one's, and its file is named for that machine (window-entries.js fileName()). Its pid names nothing here,
 * so only its time says whether it is open; it is listed with its `domain`, and it never names this process's window.
 */
const fs = require('fs');
const path = require('path');
const { fileName, checkable } = require('../chat/src/shared/window-entries');
const { ownDomain } = require('../chat/src/claude-workplan/pythons');

const WINDOWS_DIR = 'windows';
const STALE_MS = 120000;
const NO_PAGE_MS = 5 * 60000;

const alivePid = (pid) => { try { process.kill(pid, 0); return true; } catch (e) { return e.code === 'EPERM'; } };
const drawn = (d, now) => !(typeof d.pageAt === 'number' && now - d.pageAt > NO_PAGE_MS);

const ENTRY = /^(\d+)(?:-[A-Za-z0-9._-]+)?\.json$/;
/* The entry of this machine's window `pid`: named for this machine's domain, or as an older build named it. */
const readEntry = (planDir, pid, domain) => {
  for (const name of [fileName(pid, domain), fileName(pid, '')]) {
    try { const d = JSON.parse(fs.readFileSync(path.join(planDir, WINDOWS_DIR, name), 'utf8')); if (d && typeof d === 'object') return d; } catch (_) { /* the other name */ }
  }
  return null;
};

function drawnHere(planDir, { pid = process.pid, domain = ownDomain(), now = Date.now() } = {}) {
  if (!planDir) return true;
  const d = readEntry(planDir, pid, domain);
  return !d || drawn(d, now);
}

/*
 * Whether one of the windows of `pids` heard from a page of the source after this window last did: that window's
 * entry is current and has a later `pageAt`, or none. An entry has no `pageAt` when an older build wrote it, and
 * before any page of the source has reported in, as in a window that has just taken over.
 */
function seenLater(planDir, pids, { pid = process.pid, domain = ownDomain(), now = Date.now(), alive = alivePid } = {}) {
  if (!planDir || !Array.isArray(pids) || !pids.length) return false;
  const own = readEntry(planDir, pid, domain);
  const mine = own && typeof own.pageAt === 'number' ? own.pageAt : Infinity;
  for (const p of pids) {
    if (p === pid) continue;
    const d = readEntry(planDir, p, domain);
    if (!d || !(now - d.at < STALE_MS) || !alive(p)) continue;
    if (typeof d.pageAt !== 'number' || d.pageAt > mine) return true;
  }
  return false;
}

/*
 * `dirs` is [{ sourceId, planDir }]. Returns key (JSON of [sourceId, sessionId]) -> [{ pid, name }] for the windows
 * other than this process that show it. The map's `names` is pid -> name of every window whose entry is current, this
 * process's among them, for telling which window an extension host belongs to.
 */
function elsewhere(dirs, { self = process.pid, domain = ownDomain(), now = Date.now(), alive = alivePid } = {}) {
  const out = new Map();
  const names = new Map();
  out.names = names;
  for (const { sourceId, planDir } of dirs || []) {
    if (!planDir) continue;
    const dir = path.join(planDir, WINDOWS_DIR);
    let files = [];
    try { files = fs.readdirSync(dir).filter((n) => ENTRY.test(n)); } catch (_) { continue; }
    for (const n of files) {
      let d;
      try { d = JSON.parse(fs.readFileSync(path.join(dir, n), 'utf8')); } catch (_) { continue; }
      if (!d || typeof d !== 'object') continue;
      const pid = Number.isInteger(d.pid) && d.pid > 0 ? d.pid : Number(ENTRY.exec(n)[1]);
      const theirs = typeof d.domain === 'string' ? d.domain : '';
      const local = checkable(theirs, domain);
      if (!(now - d.at < STALE_MS) || (local && !alive(pid))) continue;
      const where = Object.assign({ pid, name: typeof d.name === 'string' ? d.name.slice(0, 120) : '' }, local ? {} : { domain: theirs });
      if (local && (!names.has(pid) || (!names.get(pid) && where.name))) names.set(pid, where.name);
      if ((local && pid === self) || !Array.isArray(d.sessions) || !drawn(d, now)) continue;
      for (const id of d.sessions) {
        if (typeof id !== 'string' || !id) continue;
        const k = JSON.stringify([String(sourceId), id]);
        if (!out.has(k)) out.set(k, []);
        if (!out.get(k).some((w) => w.pid === pid && (w.domain || '') === (where.domain || ''))) out.get(k).push(where);
      }
    }
  }
  return out;
}

/* The workspace folders that window `pid` of this machine wrote in its entry, from the first of `planDirs` that has an
   entry of it; [] when none has. */
function foldersOf(planDirs, pid, { domain = ownDomain() } = {}) {
  for (const dir of planDirs || []) {
    if (!dir) continue;
    const d = readEntry(dir, pid, domain);
    if (d && Array.isArray(d.folders)) return d.folders.filter((f) => typeof f === 'string' && f);
  }
  return [];
}

/* 'the VS Code window "proj [SSH: host]"', for the hover and a refusal. */
const windowLabel = (w) => `the VS Code window ${w.name ? `"${w.name}"` : `(process ${w.pid})`}`;

module.exports = { elsewhere, drawnHere, seenLater, foldersOf, windowLabel, WINDOWS_DIR, STALE_MS, NO_PAGE_MS };
