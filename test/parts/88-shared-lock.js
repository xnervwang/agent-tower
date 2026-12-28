// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * plan_lock of the shared plan_common.js (in a copy of the Claude Code plugin, which node build/copies.js makes from
 * shared/plugin/), with fs.mkdirSync made to refuse a few times, and the system taken for Windows or for a POSIX one as
 * the module is loaded, one process for each.
 */
const cp = require('child_process');
const fs = require('fs');
const path = require('path');

module.exports = async ({ eq, tmp, root }) => {
  const plugin = tmp('lock-plugin');
  fs.cpSync(path.join(root, 'chat', 'claude-plugin', 'agent-work-plan'), plugin, { recursive: true });
  const hooks = path.join(plugin, 'hooks');
  const dir = tmp('lock-plans');
  /* One attempt: the plan named `name`, the system `system` ('win32' or 'linux'), mkdir refused `refusals` times. With
     `fast`, the clock plan_lock reads goes on a second at each reading, so that the wait for a lock (LOCK_WAIT) is over
     in a few readings rather than in its seconds. */
  const script = `
const fs = require('fs');
const path = require('path');
const [hooks, dir, name, system, refusals, fast] = process.argv.slice(1);
Object.defineProperty(process, 'platform', { value: system });
const P = require(path.join(hooks, 'pycompat.js'));
const C = require(path.join(hooks, 'plan_common.js'));
const plan = path.join(dir, name + '.json');
const real = fs.mkdirSync;
let calls = 0;
fs.mkdirSync = (p, ...rest) => {
  calls += 1;
  if (calls <= Number(refusals)) throw new P.OSError('EACCES', 13, 'Access is denied', p);
  return real(p, ...rest);
};
if (fast === '1') { let t = 0n; process.hrtime.bigint = () => (t += 1000000000n); }
const missed = [];
const lock = C.plan_lock(plan, (why) => missed.push(why));
let held;
try { held = lock.__enter__(); } finally { lock.__exit__(); fs.mkdirSync = real; }
process.stdout.write(JSON.stringify([held, missed, calls, fs.existsSync(plan + C.LOCK_SUFFIX)]));
`;
  const attempt = (name, system, refusals, fast) => {
    const r = cp.spawnSync(process.execPath, ['-e', script, hooks, dir, name, system, String(refusals), fast ? '1' : '0'],
      { encoding: 'utf8', env: { ...process.env } });
    try { return JSON.parse(r.stdout); } catch (_) { return [r.status, (r.stderr || '').slice(-400)]; }
  };
  const brief = attempt('nt-brief', 'win32', 3, false);
  const posix = attempt('posix', 'linux', 3, false);
  const long = attempt('nt-long', 'win32', 10 ** 6, true);
  eq([brief[0], brief[1], brief[2], brief[3]], [true, [], 4, false],
    'on Windows, a lock directory that cannot be made for want of access is one still being removed: the lock waits and is taken');
  eq([posix[0], (posix[1] || []).length, /could not make .*Access is denied/.test((posix[1] || [])[0] || ''), posix[2]], [false, 1, true, 1],
    'elsewhere the same error means the folder cannot be written, and the lock gives up at once saying so');
  eq([long[0], (long[1] || []).length, /could not make .*Access is denied/.test((long[1] || [])[0] || ''), long[2] > 1], [false, 1, true, true],
    'on Windows, a refusal that lasts until the wait is over gives up then, with the error');
};
