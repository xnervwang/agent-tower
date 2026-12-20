// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * Which machine this is, for the scheduled tasks: machines that share a home folder share ~/.agent-tower/schedules/,
 * and a task runs only on the machine it records, the others showing it without running it. A host name can change
 * and two machines can have one, so the machine is told by the id its system keeps for it: /etc/machine-id (or the
 * D-Bus copy) on Linux, the hardware's IOPlatformUUID on macOS, the MachineGuid of the registry on Windows; only when
 * none can be read, the host name of src/agent-host/dirs.js. The id is not written as it is (systemd asks that a
 * machine id be kept to the machine): what is written is a hash of it, with the kind of id it came from in front.
 *
 * machineId() reads once per process; with options it reads afresh, for the checks. machineLabel() is the host name, to
 * show beside a task. The conversation host and the windows both use this file. No editor API here.
 */
const crypto = require('crypto');
const fs = require('fs');
const os = require('os');

const LINUX_FILES = Object.freeze(['/etc/machine-id', '/var/lib/dbus/machine-id']);
const KEY = 'agent-tower-schedules';

const hashed = (kind, raw) => `${kind}:${crypto.createHash('sha256').update(`${KEY}\0${raw}`).digest('hex').slice(0, 32)}`;

function runOf(file, args) {
  return require('child_process').execFileSync(file, args, { encoding: 'utf8', timeout: 3000, windowsHide: true, stdio: ['ignore', 'pipe', 'ignore'] });
}

/* The id the system keeps for this machine, as `<kind>:<hash>`. opts: platform, readFile(file), run(file, args),
   hostName(). */
let own = null;
function machineId(opts) {
  const fresh = opts !== undefined;
  if (!fresh && own !== null) return own;
  const o = opts || {};
  const platform = o.platform || process.platform;
  const readFile = o.readFile || ((f) => fs.readFileSync(f, 'utf8'));
  const run = o.run || runOf;
  const host = o.hostName || (() => require('../agent-host/dirs').hostName());
  let id = '';
  try {
    if (platform === 'linux') {
      for (const f of LINUX_FILES) {
        let v = '';
        try { v = String(readFile(f)).trim(); } catch (_) { v = ''; }
        if (/^[0-9a-f]{32}$/i.test(v)) { id = hashed('machine-id', v.toLowerCase()); break; }
      }
    } else if (platform === 'darwin') {
      const m = /"IOPlatformUUID"\s*=\s*"([0-9A-Fa-f-]{36})"/.exec(String(run('/usr/sbin/ioreg', ['-rd1', '-c', 'IOPlatformExpertDevice'])));
      if (m) id = hashed('platform-uuid', m[1].toUpperCase());
    } else if (platform === 'win32') {
      const m = /MachineGuid\s+REG_SZ\s+([0-9A-Fa-f-]{36})/.exec(String(run('reg', ['query', 'HKLM\\SOFTWARE\\Microsoft\\Cryptography', '/v', 'MachineGuid', '/reg:64'])));
      if (m) id = hashed('machine-guid', m[1].toLowerCase());
    }
  } catch (_) { id = ''; }
  if (!id) id = hashed('host-name', String(host() || 'localhost'));
  if (!fresh) own = id;
  return id;
}

/* The name to show for this machine. */
function machineLabel() {
  try { return String(os.hostname() || '').slice(0, 120); } catch (_) { return ''; }
}

module.exports = { machineId, machineLabel, LINUX_FILES };
