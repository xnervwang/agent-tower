// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.
// Source: agent-tower shared/host/window-entries.js; sync-shared.js copies it, so edit it there.

'use strict';
/*
 * Each VS Code window writes the conversations this extension shows in it to <plan dir>/windows/<pid>.json, when that
 * changes and once a minute besides. The other windows read these files, so that a conversation open in one window is
 * not deleted from another, by hand or by the daily sweep. An entry can carry `pageAt`, the last time a page of this
 * extension in that window reported in. An extension host can live on for a while after its computer slept or lost its
 * connection and a new window took over, with nothing on the screen; once its `pageAt` is older than NO_PAGE_MS,
 * others() marks its entry `drawn: false`. Entries from older builds have no `pageAt` and count as drawn.
 *
 * A window that was killed or crashed never withdraws its entry. Asked to with `dropAfter`, which only a trusted window
 * should do, others() removes an entry written that long ago, going by the modification time of one it cannot read.
 *
 * Machines that share a home folder (a home on NFS) share these folders, and a pid names a process only on the machine
 * that wrote it. A window given its pid domain (`domain`, the set of pids it sees, as Agent Tower's
 * src/engines/claude/machine.js gives it) writes it in its entry and names its file <pid>-<machine>.json, the machine
 * named as fileName() below says, so two windows of one pid on two machines keep a file each. A reader given its own
 * domain checks the pid of an entry of that domain, or of one without a domain (written before entries had it), and
 * goes by the time alone for an entry of another domain; one not given its domain checks only entries without one.
 */
const fs = require('fs');
const path = require('path');
const { writeAtomic } = require('./files');

const WINDOWS_DIR = 'windows';
/* An entry older than this is from a window that has closed or stopped writing. */
const STALE_MS = 120000;
const NO_PAGE_MS = 5 * 60000;
/* A live window rewrites its entry at least every STALE_MS / 2, so an entry this old is safe to remove. */
const DROP_MS = 10 * 60000;
const ID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

const alivePid = (pid) => { try { process.kill(pid, 0); return true; } catch (e) { return e.code === 'EPERM'; } };
const LINUX_DOMAIN = /^(linux|linux-host):(.*):pid:\[(\d+)\]$/;
/* An entry's file: <pid>.json, or <pid>-<machine>.json. */
const ENTRY = /^(\d+)(?:-[A-Za-z0-9._-]+)?\.json$/;

/*
 * The name of the entry file of window `pid` with pid domain `domain`: <pid>.json without a domain, else
 * <pid>-<machine>.json. The machine is named as Agent Tower's chat/src/claude-workplan/pythons.js nameOf() and the
 * plugin's proc_alive.py machine_name() name it: "linux:<machine id>:pid:[<inode>]" becomes linux-<machine id>-<inode>,
 * "linux-host:<host name>:pid:[<inode>]" linux-host-<host name>-<inode>, any other each ':' made '-', and then every
 * character but a letter, a digit, '.', '_' and '-' is made '_'.
 */
function fileName(pid, domain) {
  if (!domain) return `${pid}.json`;
  const d = String(domain);
  const m = LINUX_DOMAIN.exec(d);
  return `${pid}-${(m ? `${m[1]}-${m[2]}-${m[3]}` : d).replace(/:/g, '-').replace(/[^A-Za-z0-9._-]/g, '_')}.json`;
}
const entryFile = (planDir, pid, domain) => path.join(planDir, WINDOWS_DIR, fileName(pid, domain));
/* Whether an entry of pid domain `theirs` can be checked by its pid by a reader of domain `ours`. */
const checkable = (theirs, ours) => !theirs || (!!ours && String(theirs) === String(ours));

function publisher(planDir, entry, { pid = process.pid, domain = '', log = () => {} } = {}) {
  let written = '', writtenAt = 0;
  return (now = Date.now()) => {
    let text;
    try { text = JSON.stringify(Object.assign({ pid }, domain ? { domain: String(domain) } : {}, entry())); } catch (e) { log(`window entry: ${(e && e.message) || e}`); return false; }
    if (text === written && now - writtenAt < STALE_MS / 2) return false;
    try {
      fs.mkdirSync(path.join(planDir, WINDOWS_DIR), { recursive: true });
      writeAtomic(entryFile(planDir, pid, domain), JSON.stringify(Object.assign({ at: now }, JSON.parse(text))) + '\n');
      written = text; writtenAt = now;
      return true;
    } catch (e) { log(`window entry: ${(e && e.message) || e}`); return false; }
  };
}

function withdraw(planDir, pid = process.pid, domain = '') {
  try { fs.unlinkSync(entryFile(planDir, pid, domain)); } catch (_) { /* never written */ }
}

function others(planDir, { self = process.pid, domain = '', now = Date.now(), alive = alivePid, dropAfter = 0 } = {}) {
  const dir = path.join(planDir, WINDOWS_DIR);
  let names = [];
  try { names = fs.readdirSync(dir).filter((n) => ENTRY.test(n)); } catch (_) { return []; }
  const out = [];
  for (const n of names) {
    const file = path.join(dir, n);
    let d = null;
    try { d = JSON.parse(fs.readFileSync(file, 'utf8')); } catch (_) { d = null; }
    const theirs = d && typeof d === 'object' && typeof d.domain === 'string' ? d.domain : '';
    const pid = d && typeof d === 'object' && Number.isInteger(d.pid) && d.pid > 0 ? d.pid : Number(ENTRY.exec(n)[1]);
    const local = checkable(theirs, domain);
    if (pid === self && local) continue;
    if (dropAfter > 0) {
      let at = d && typeof d === 'object' && typeof d.at === 'number' ? d.at : null;
      if (at === null) { try { at = fs.statSync(file).mtimeMs; } catch (_) { at = now; } }
      if (now - at >= dropAfter) {
        try { fs.unlinkSync(file); } catch (_) { /* another window removed it */ }
        continue;
      }
    }
    if (!d || typeof d !== 'object' || !(now - d.at < STALE_MS) || (local && !alive(pid))) continue;
    out.push(Object.assign({}, d, { pid, name: typeof d.name === 'string' ? d.name : '', folders: Array.isArray(d.folders) ? d.folders : [],
      drawn: !(typeof d.pageAt === 'number' && now - d.pageAt > NO_PAGE_MS),
      sessions: Array.isArray(d.sessions) ? d.sessions.filter((s) => typeof s === 'string') : [] }));
  }
  return out;
}

function shownElsewhere(planDir, { self, domain, now, alive, id = ID, dropAfter } = {}) {
  const out = new Map();
  for (const w of others(planDir, { self, domain, now, alive, dropAfter })) {
    if (!w.drawn) continue;
    const label = w.name || 'untitled';
    for (const s of w.sessions) {
      if (!id.test(s)) continue;
      if (!out.has(s)) out.set(s, []);
      if (!out.get(s).includes(label)) out.get(s).push(label);
    }
  }
  return out;
}

module.exports = { publisher, withdraw, others, shownElsewhere, fileName, checkable, WINDOWS_DIR, STALE_MS, NO_PAGE_MS, DROP_MS };
