// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.
// Source: agent-tower shared/plugin/claude/proc_alive.js; sync-shared.js copies it, so edit it there.

'use strict';
/*
 * process.kill(pid, 0) tells whether a process is running, and sends it nothing on any system: on Linux and macOS it is
 * kill() with signal 0, and on Windows Node opens the process and waits on it for no time. A process this one may not
 * signal (or on Windows may not open) exists.
 *
 * A pid names a process only on the machine that wrote it. Several machines can share one home folder (a home on NFS),
 * and with it every folder these scripts read, so a record that names a pid also says which set of pids it belongs to:
 * its pid domain. pid_domain() gives this process's, in the form Agent Tower's src/engines/claude/machine.js gives and
 * Claude Code writes as the `pidDomain` of its sessions/<pid>.json records: "linux:<machine id>:pid:[<inode>]" on Linux
 * (the pid namespace, so that a container sharing the home folder is a machine of its own),
 * "linux-host:<host name>:pid:[<inode>]" on Linux without a machine id, and "<platform>:<host name in lower case>"
 * elsewhere. machine_name() turns it into a file name, for the folders where each machine keeps a file of its own.
 *
 * A domain read from a record that is not a string is compared and named as Python's str() writes it (pyStr() below),
 * so that the plugin's Python and Node scripts read one record alike.
 */
const fs = require('fs');
const os = require('os');
const { PyFloat, float_repr, match, strip, repr_str: reprString } = require('./pycompat');

/* Set, it is this process's pid domain: the checks play two machines sharing one home folder on one machine with it. */
const PID_DOMAIN_ENV = 'AGENT_WORK_PLAN_PID_DOMAIN';
const MACHINE_ID_FILES = Object.freeze(['/etc/machine-id', '/var/lib/dbus/machine-id']);
const MACHINE_ID = /^[0-9a-fA-F]{32}$/;
/* Matched as Python's re matches r"^(linux|linux-host):(.*):pid:\[(\d+)\]$": its `.` stops only at '\n', its \d is
   any decimal digit, and its `$` also matches before a final '\n'. */
const LINUX_DOMAIN = /^(linux|linux-host):([^\n]*):pid:\[(\p{Nd}+)\]\n?$/u;
let own = null;

/* Python's str() of number `n`, read from JSON: an int when it is whole and below 1e21, else a float. The records
   whose domain can be a number are written by Agent Tower and Claude Code with JSON.stringify, which writes a whole
   number below 1e21 in full, read by Python as an int, and one from 1e21 up in exponent form, read as a float. */
function numberString(n) {
  const v = Number(n);
  if (!(n instanceof PyFloat) && Number.isInteger(v) && Math.abs(v) < 1e21) return String(v);
  return float_repr(v);
}

/* Python's repr() of a value read from JSON. Unlike pycompat's py_repr, a whole number from 1e21 up is written as a
   float (1e+21), and any object but a list (a Set, an Error) as a dict of its own keys. */
function pyRepr(v) {
  if (v === null || v === undefined) return 'None';
  if (v === true) return 'True';
  if (v === false) return 'False';
  if (typeof v === 'string') return reprString(v);
  if (typeof v === 'number' || v instanceof PyFloat) return numberString(v);
  if (Array.isArray(v)) return `[${v.map(pyRepr).join(', ')}]`;
  if (typeof v === 'object') return `{${Object.keys(v).map((k) => `${reprString(k)}: ${pyRepr(v[k])}`).join(', ')}}`;
  return String(v);
}

/* Python's str() of a value read from JSON: a string as it is, anything else as pyRepr() above writes it. */
const pyStr = (v) => (typeof v === 'string' ? v : pyRepr(v));

/* This system's name, as Node gives it. */
const platform = () => process.platform;

function thisDomain() {
  const host = os.hostname() || '';
  const name = platform();
  if (name !== 'linux') return `${name}:${host.toLowerCase()}`;
  let ident = '';
  for (const file of MACHINE_ID_FILES) {
    try {
      ident = strip(fs.readFileSync(file, 'utf8'));
    } catch (_) {
      ident = '';
    }
    if (match(MACHINE_ID, ident)) break;
    ident = '';
  }
  let ns;
  try {
    ns = fs.readlinkSync('/proc/self/ns/pid');
  } catch (_) {
    ns = '';
  }
  return ident ? `linux:${ident}:${ns}` : `linux-host:${host}:${ns}`;
}

/* The set of pids this process sees, as described above; PID_DOMAIN_ENV when it is set. */
function pid_domain() {
  const given = process.env[PID_DOMAIN_ENV] || '';
  if (given) return given;
  if (own === null) own = thisDomain();
  return own;
}

/* The file name of pid domain `domain` (this process's by default): a Linux domain as <kind>-<machine id or host
   name>-<namespace inode>, any other with each ':' made '-', and then every character but a letter, a digit, '.', '_'
   and '-' made '_'. Agent Tower's chat/src/claude-workplan/pythons.js and run-python.sh give the same. */
function machine_name(domain = null) {
  const d = domain === null || domain === undefined ? pid_domain() : pyStr(domain);
  const m = match(LINUX_DOMAIN, d);
  const s = (m ? `${m[1]}-${m[2]}-${m[3]}` : d).split(':').join('-');
  return s.replace(/[^A-Za-z0-9._-]/gu, '_');
}

/* Whether a record kept with pid domain `domain` can be checked on this machine: one of this domain, or one without a
   domain (written before records had it, or by a program that does not write one), which is checked as before. */
function here(domain) {
  return domain === null || domain === undefined || domain === '' || pyStr(domain) === pid_domain();
}

/* Whether the `pidDomain` of a Claude Code sessions/<pid>.json record names another set of pids, as
   claudeRecordElsewhere() in Agent Tower's src/engines/claude/machine.js decides it: on Linux any value but this
   process's; on other systems, where the form Claude Code writes has not been seen, only a Linux one. A record without
   one is this machine's. */
function claude_record_elsewhere(domain) {
  if (domain === null || domain === undefined || domain === '') return false;
  if (platform() === 'linux') return pyStr(domain) !== pid_domain();
  return pyStr(domain).startsWith('linux:');
}

/* Windows' values for a check made through kernel32 (OpenProcess with PROCESS_QUERY_LIMITED_INFORMATION, then
   GetExitCodeProcess against STILL_ACTIVE; ERROR_ACCESS_DENIED for a process that exists but may not be opened).
   alive() leaves the check to process.kill(pid, 0); they are kept for code that names them. */
const STILL_ACTIVE = 259;
const PROCESS_QUERY_LIMITED_INFORMATION = 0x1000;
const ERROR_ACCESS_DENIED = 5;

/* True when pid is a running process. Anything but a positive integer is false. On Windows Node opens the process
   asking to end it, read its state and wait on it: a pid that names no process, and a process that has ended, are
   ESRCH; one this process may not open (ERROR_ACCESS_DENIED) is EPERM, as one it may not signal is on Linux and macOS,
   and exists. A pid past the range of a 32-bit int names no process Node can ask about. */
function alive(pid) {
  if (typeof pid !== 'number' || !Number.isInteger(pid) || pid <= 0) return false;
  try {
    process.kill(pid, 0);
    return true;
  } catch (e) {
    return Boolean(e) && e.code === 'EPERM';
  }
}

module.exports = {
  PID_DOMAIN_ENV, MACHINE_ID_FILES, MACHINE_ID, LINUX_DOMAIN, pid_domain, machine_name, here, claude_record_elsewhere,
  STILL_ACTIVE, PROCESS_QUERY_LIMITED_INFORMATION, ERROR_ACCESS_DENIED, alive,
};
