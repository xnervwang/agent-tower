// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * Who carries out the supervisors' requests, their notices and the messages between conversations now: the
 * conversation host, or the VS Code windows as before. Both work on the same folders (the supervisors' table with its
 * relay/, and the messages/ folder), and each request is taken by renaming its file, so no request is carried out
 * twice; this record keeps the two sides from working at once at all, so that the notices and the switches of the
 * supervisors' table are not kept twice either.
 *
 *   <shared folder>/host-modules/<machine>.json   { format: 1, by: 'host', pid, start, domain, instanceId, at }
 *
 * It is written under src/supervisors/lock.js's lock. The host writes it when a window asks it to take over and
 * removes it when one asks it to stop or when it closes; a record whose process is gone (pid and start, as
 * src/supervisors/proc-start.js reads them) holds nothing, so a host that dies hands everything back to the windows.
 * A window reads it before each pass.
 *
 * Each machine has a record of its own: machines that share a home folder (a home on NFS) share the folder, while
 * each runs its own host and windows, and a pid names a process only on the machine that wrote it. <machine> is the
 * file name of this machine's pid domain (chat/src/claude-workplan/pythons.js machineName(); the plugin's
 * messaging.py reads the same file), and the record carries the domain itself; one of another domain holds nothing
 * here.
 *
 * A record of a higher format than FORMAT is a host's that this build cannot read: it holds while the process it names
 * on this machine lives, as messaging.py reads every record, and while it names none that can be checked; this build
 * never writes over it nor removes it. The released builds read a record of any other format as no host at all, and
 * would carry the requests out beside that host, so FORMAT stays 1: a record that needs another format goes into a file
 * of another name.
 *
 * No editor API here.
 */
const fs = require('fs');
const path = require('path');
const { sharedHome } = require('../files');
const { withLock, writeLocked } = require('../supervisors/lock');
const { startOf, alive } = require('../supervisors/proc-start');
const { ownDomain, nameOf } = require('../../chat/src/claude-workplan/pythons');

const DIR = 'host-modules';
const FORMAT = 1;

/* The record of the machine of pid domain `domain`, this one's by default. */
const fileOf = (home = sharedHome(), domain = ownDomain()) => path.join(home, DIR, `${nameOf(domain)}.json`);

/* The record in `file`, or null for none: one of this format by a host, or one of a higher format marked `newer`. */
function read(file) {
  try {
    const r = JSON.parse(fs.readFileSync(file, 'utf8'));
    if (!r || typeof r !== 'object' || Array.isArray(r)) return null;
    if (Number(r.format) > FORMAT) return { ...r, newer: true };
    return r.format === FORMAT && r.by === 'host' && Number(r.pid) > 0 ? r : null;
  } catch (_) { return null; }
}

/* The live host's record, or null: the windows carry the requests out. */
function holder(file) {
  const r = read(file);
  if (!r || (r.domain !== undefined && r.domain !== ownDomain())) return null;
  if (r.newer && !(Number(r.pid) > 0)) return r;
  return alive(Number(r.pid), r.start === undefined ? null : r.start) ? r : null;
}

/* Writes the record for the host `self` ({ pid, instanceId }); true once it is this host's. */
function take(file, self, now = Date.now()) {
  fs.mkdirSync(path.dirname(file), { recursive: true });
  return withLock(file, () => {
    const r = read(file);
    if (r && r.newer) return false;
    const had = holder(file);
    if (had && had.instanceId !== self.instanceId) return false;
    writeLocked(file, JSON.stringify({ format: FORMAT, by: 'host', pid: self.pid, start: startOf(self.pid), domain: ownDomain(), instanceId: self.instanceId, at: now }) + '\n');
    return true;
  });
}

/* Removes the record when it is `self`'s; true when the windows may carry the requests out now. A record of a higher
   format stays where it is. */
function give(file, self) {
  if (!fs.existsSync(file)) return true;
  return withLock(file, () => {
    const r = read(file);
    if (r && r.newer) return !holder(file);
    if (r && r.instanceId !== self.instanceId && holder(file)) return false;
    try { fs.unlinkSync(file); } catch (_) { /* gone */ }
    return true;
  });
}

module.exports = { DIR, FORMAT, fileOf, read, holder, take, give };
