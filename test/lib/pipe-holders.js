// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * Which processes hold a child's standard output open after the child exited, as when a process it started kept that
 * descriptor. Node gives a child's piped output the end of a socket pair (libuv), whose two ends are files of their
 * own, so it is the child's end that is looked for: descriptorOf(child.pid, 1), read while the child runs, names it,
 * and holdersOf() finds every other process with a descriptor on it. Linux only, from /proc: elsewhere '' and null.
 *
 * The command lines are read in a child process with a time limit: such a read can sleep in the kernel for as long as
 * the other process's memory map is held (src/proc-scan.js says when), and the caller is a test run that is already
 * waiting on that process. A process whose command line did not come has ''.
 */
const cp = require('child_process');
const fs = require('fs');
const path = require('path');

const READ_MS = 5000;
const READ = "const fs = require('fs'); const [proc, ...pids] = process.argv.slice(1);"
  + " console.log(JSON.stringify(pids.map((p) => { try { return fs.readFileSync(proc + '/' + p + '/cmdline', 'latin1').split('\\0').join(' ').trim(); } catch (_) { return ''; } })));";

/* The file descriptor `fd` of process `pid` names, as /proc gives it ('socket:[123]', 'pipe:[45]'); '' when it cannot
   be read, or not on Linux. */
function descriptorOf(pid, fd, { proc = '/proc', platform = process.platform } = {}) {
  if (platform !== 'linux') return '';
  try { return fs.readlinkSync(path.join(proc, String(pid), 'fd', String(fd))); } catch (_) { return ''; }
}

/* The processes, other than those in `exclude`, with a descriptor on `file` (a socket or pipe as descriptorOf() names
   it), as [{ pid, command }]; null when that cannot be told here. */
function holdersOf(file, { proc = '/proc', platform = process.platform, exclude = [process.pid] } = {}) {
  if (platform !== 'linux' || !/^(?:socket|pipe):\[\d+\]$/.test(String(file || ''))) return null;
  let all = [];
  try { all = fs.readdirSync(proc).filter((p) => /^\d+$/.test(p) && !exclude.includes(Number(p))); } catch (_) { return null; }
  const pids = [];
  for (const p of all) {
    let fds = [];
    try { fds = fs.readdirSync(path.join(proc, p, 'fd')); } catch (_) { continue; }
    if (fds.some((f) => { try { return fs.readlinkSync(path.join(proc, p, 'fd', f)) === file; } catch (_) { return false; } })) pids.push(Number(p));
  }
  let commands = [];
  if (pids.length) {
    const r = cp.spawnSync(process.execPath, ['-e', READ, proc, ...pids.map(String)], { encoding: 'utf8', timeout: READ_MS, killSignal: 'SIGKILL', env: {} });
    try { commands = JSON.parse(r.stdout); } catch (_) { commands = []; }
  }
  return pids.map((pid, i) => ({ pid, command: typeof commands[i] === 'string' ? commands[i] : '' }));
}

module.exports = { descriptorOf, holdersOf };
