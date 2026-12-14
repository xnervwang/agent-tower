// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * Which machine a process id belongs to. Several machines can share one home folder (a home on NFS), and with it the
 * engine's storage folder and Claude Code's own folder: a pid written there by one machine names nothing on another,
 * and checking it here (process.kill(pid, 0)) says whether some unrelated local process has that number.
 *
 * pidDomain() names the set of pids this process sees: on Linux the machine's id and the pid namespace, in the form
 * Claude Code gives the `pidDomain` of its sessions/<pid>.json records ("linux:<machine-id>:pid:[<inode>]"), so that one
 * test reads both. Elsewhere, and on Linux without a machine id, the platform and the host name, a form Claude Code's
 * records never have.
 */
const fs = require('fs');
const os = require('os');

const MACHINE_ID_FILES = Object.freeze(['/etc/machine-id', '/var/lib/dbus/machine-id']);

function linuxDomain({ readFile, readlink, hostname }) {
  let id = '';
  for (const f of MACHINE_ID_FILES) {
    try { id = String(readFile(f)).trim(); } catch (_) { id = ''; }
    if (/^[0-9a-f]{32}$/i.test(id)) break;
    id = '';
  }
  let ns = '';
  try { ns = String(readlink('/proc/self/ns/pid')); } catch (_) { ns = ''; }
  if (id) return `linux:${id}:${ns}`;
  return `linux-host:${hostname()}:${ns}`;
}

/* This process's pid domain. The defaults are read once; the options are for the checks. */
let own = null;
function pidDomain({ platform = process.platform, readFile = (f) => fs.readFileSync(f, 'utf8'), readlink = (p) => fs.readlinkSync(p),
  hostname = () => os.hostname() } = {}) {
  const fresh = arguments.length > 0;
  if (!fresh && own !== null) return own;
  const d = platform === 'linux' ? linuxDomain({ readFile, readlink, hostname }) : `${platform}:${String(hostname() || '').toLowerCase()}`;
  if (!fresh) own = d;
  return d;
}

/*
 * Whether a record kept with pid domain `theirs` can be checked here: true for this domain, and for a record without
 * one (written before records had it, or by a program that does not write it), which is checked as before.
 */
function isLocal(theirs, ours = pidDomain()) {
  return theirs === undefined || theirs === null || theirs === '' || String(theirs) === ours;
}

/*
 * Whether a `pidDomain` Claude Code wrote in a sessions/<pid>.json record names another set of pids: true only where
 * that is sure. On Linux, any other value than this machine's; on other systems, where the form Claude Code writes has
 * not been seen, only a Linux one (a home shared with a Linux machine). False otherwise, so that the pid decides there
 * as before.
 */
function claudeRecordElsewhere(theirs, { platform = process.platform, ours } = {}) {
  if (theirs === undefined || theirs === null || theirs === '') return false;
  const t = String(theirs);
  if (platform === 'linux') return t !== (ours === undefined ? pidDomain() : ours);
  return t.startsWith('linux:');
}

module.exports = { pidDomain, isLocal, claudeRecordElsewhere, MACHINE_ID_FILES };
