// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * Who wrote a shared file of the scheduled tasks (engines-config.js, trust.js): { build, version, installed, pid,
 * procStart, machine, at }. `build` is the hash install.js buildOf() names a build by, `installed` when VS Code
 * installed it, so that two writers can be ordered with build-order.js newerBuild(); `pid` and `procStart`
 * (src/supervisors/proc-start.js) tell whether the writer still runs; `machine` which machine it ran on, since machines
 * that share a home folder share these files.
 *
 * machineId() is the machine's stable id: /etc/machine-id (or D-Bus's copy) on Linux, IOPlatformUUID on macOS,
 * MachineGuid on Windows, read once; where none can be read, the platform and the host name (dirs.js hostName()).
 */
const childProcess = require('child_process');
const fs = require('fs');
const { hostName } = require('./dirs');
const { startOf } = require('../supervisors/proc-start');

const LINUX_FILES = Object.freeze(['/etc/machine-id', '/var/lib/dbus/machine-id']);
const READ_MS = 3000;

function readMachineId({ platform = process.platform, readFile = (f) => fs.readFileSync(f, 'utf8'), run = (cmd, args) => childProcess.execFileSync(cmd, args, { encoding: 'utf8', timeout: READ_MS, stdio: ['ignore', 'pipe', 'ignore'], windowsHide: true }) } = {}) {
  try {
    if (platform === 'linux') {
      for (const f of LINUX_FILES) { let id = ''; try { id = String(readFile(f)).trim(); } catch (_) { id = ''; } if (/^[0-9a-f]{32}$/i.test(id)) return `linux:${id.toLowerCase()}`; }
    } else if (platform === 'darwin') {
      const m = /"IOPlatformUUID"\s*=\s*"([0-9A-Fa-f-]{36})"/.exec(String(run('/usr/sbin/ioreg', ['-rd1', '-c', 'IOPlatformExpertDevice'])));
      if (m) return `darwin:${m[1].toUpperCase()}`;
    } else if (platform === 'win32') {
      const m = /MachineGuid\s+REG_SZ\s+([0-9A-Fa-f-]{36})/.exec(String(run('reg', ['query', 'HKLM\\SOFTWARE\\Microsoft\\Cryptography', '/v', 'MachineGuid'])));
      if (m) return `win32:${m[1].toLowerCase()}`;
    }
  } catch (_) { /* the host name then */ }
  return `${platform}-host:${hostName()}`;
}

let own = null;
/* This machine's id; the options are for the checks and read afresh. */
function machineId(opts) {
  if (opts) return readMachineId(opts);
  if (own === null) own = readMachineId();
  return own;
}

/* The stamp of this process writing now, for the build it runs: { build, version, installed }. */
function stampOf({ build = '', version = '', installed = 0 } = {}, { now = Date.now, pid = process.pid } = {}) {
  return { build: String(build || ''), version: String(version || ''), installed: Number(installed) || 0, pid, procStart: startOf(pid), machine: machineId(), at: now() };
}

module.exports = { stampOf, machineId, readMachineId };
