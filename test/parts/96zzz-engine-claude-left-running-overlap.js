// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * Two readings of /proc at once (src/engines/claude/left-running.js processes()), as two conversations' trackers in one
 * extension host make them: each reads every process's stat line into a buffer while the other's reads are under way,
 * and each gets its own processes back. The reads are held so that both have written into their buffers before either
 * is told it is done, the order in which a busy machine's thread pool can finish them. Made-up /proc folders and pids.
 */
const fs = require('fs');
const path = require('path');

module.exports = async ({ eq, tmp, root }) => {
  const L = require(path.join(root, 'src', 'engines', 'claude', 'left-running.js'));
  const base = tmp('left-running-overlap');
  const procOf = (name, pid, comm) => {
    const proc = path.join(base, name);
    fs.mkdirSync(path.join(proc, String(pid)), { recursive: true });
    fs.writeFileSync(path.join(proc, String(pid), 'stat'), `${pid} (${comm}) S 1 ${pid} ${pid} ${'0 '.repeat(15)}100 0 0\n`);
    return proc;
  };
  const a = procOf('a', 4101, 'alpha-tool');
  const b = procOf('b', 4101, 'beta-tool');

  /* A stat file under `base` opens as a handle whose read writes the file into the caller's buffer at once and
     finishes only when released; every other file opens as usual. */
  const open = fs.promises.open;
  const held = [];
  fs.promises.open = async (file, ...rest) => {
    if (!String(file).startsWith(base)) return open(file, ...rest);
    const bytes = fs.readFileSync(file);
    return {
      read: (buf, off, len) => {
        const n = bytes.copy(buf, off, 0, Math.min(len, bytes.length));
        return new Promise((resolve) => held.push(() => resolve({ bytesRead: n, buffer: buf })));
      },
      close: async () => {},
    };
  };
  try {
    const first = L.processes(a);
    const second = L.processes(b);
    for (let i = 0; i < 1000 && held.length < 2; i++) await new Promise((r) => setImmediate(r));
    const both = held.length;
    held.shift()();
    held.shift()();
    const [pa, pb] = await Promise.all([first, second]);
    eq([both, (pa.get(4101) || {}).comm, (pb.get(4101) || {}).comm], [2, 'alpha-tool', 'beta-tool'],
      'two readings of /proc at once each get their own processes, though the other wrote its stat lines while they waited');
  } finally {
    fs.promises.open = open;
  }
};
