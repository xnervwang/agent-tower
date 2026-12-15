// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * The conversation host exiting once it has no runner and no window (src/agent-host/host.js), when its last program
 * ends after its last window has gone, as an engine stops a program nothing uses: runners.js onGone() tells the host
 * each time a runner is gone, and the host starts its wait to exit then as it does when a window leaves. A host whose
 * one runner ends with no window attached exits after idleHostMs; a real runner whose program exits is told once.
 */
const path = require('path');

module.exports = async ({ eq, tmp, root, wait }) => {
  const H = (f) => require(path.join(root, 'src', 'agent-host', f));
  const { dirs } = H('dirs.js');
  const { createHost } = H('host.js');
  const { createRunners } = H('runners.js');
  const until = async (f, ms = 5000, step = 20) => { const end = Date.now() + ms; for (;;) { const v = await f(); if (v) return v; if (Date.now() > end) return v; await wait(step); } };

  /* A host whose one runner ends after its last window has gone. */
  {
    const d = dirs(tmp('host-last-runner'));
    const logs = [];
    let live = 1;
    const listeners = new Set();
    const runners = {
      count: () => live,
      onGone: (fn) => { listeners.add(fn); return () => listeners.delete(fn); },
      inventory: async () => [],
      stopAll: async () => 0,
    };
    let exited = false;
    const host = createHost({ d, version: 't', log: (l) => logs.push(l), idleHostMs: 200, runners, onExit: () => { exited = true; } });
    try {
      await host.listen();
      await wait(500);
      eq(exited, false, 'a host with a runner and no window stays up past the idle time');
      live = 0;
      for (const fn of [...listeners]) fn();
      await until(() => exited, 3000);
      eq([exited, logs.some((l) => /^exiting: no runner and no window/.test(l))], [true, true],
        'once that runner is gone, the host exits after the idle time though no window ever left');
    } finally {
      if (!exited) await host.close();
    }
  }

  /* A real runner: its program's exit is told once, and it is no longer counted. */
  {
    const rd = dirs(tmp('runner-gone'));
    const runners = createRunners({ d: rd });
    eq(typeof runners.onGone, 'function', 'runners tell when one is gone');
    let told = 0;
    const off = typeof runners.onGone === 'function' ? runners.onGone(() => { told += 1; }) : () => {};
    const child = runners.spawn('sh', ['-c', 'read l; exit 0'], { cwd: rd.base, env: process.env });
    await new Promise((r) => child.once('spawn', r));
    eq([runners.count(), told], [1, 0], 'a running program is counted and nothing is told');
    child.stdin.write('go\n');
    await until(() => told > 0, 5000);
    eq([runners.count(), told], [0, 1], 'once it exits, onGone is told once and it is no longer counted');
    off();
  }
};
