// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * Drops a folder's files from the system's file cache, so that they are next read from the disk, as on a machine that
 * has just started or whose transcripts do not fit in its memory. A corpus that was just made or copied is all in the
 * cache, and Agent Tower lists it in a fraction of the time it takes from the disk (test/corpus/list-probe.js --cold
 * measures both).
 *
 * Linux only, through python3: each file is flushed with fdatasync and then dropped with posix_fadvise DONTNEED, which
 * needs no root. A process that keeps a file open and reads it brings its pages back into the cache.
 *
 *   evict(dir)   { files, ms }, or { error }
 */
const cp = require('child_process');

const SCRIPT = `import os, sys, time
t = time.time(); n = 0
for root, dirs, files in os.walk(sys.argv[1]):
    for f in files:
        p = os.path.join(root, f)
        try:
            fd = os.open(p, os.O_RDONLY)
        except OSError:
            continue
        try:
            os.fdatasync(fd)
            os.posix_fadvise(fd, 0, 0, os.POSIX_FADV_DONTNEED)
            n += 1
        except OSError:
            pass
        finally:
            os.close(fd)
print('{"files": %d, "ms": %d}' % (n, (time.time() - t) * 1000))`;

function evict(dir) {
  if (process.platform !== 'linux') return { error: `the file cache is dropped on Linux only, not on ${process.platform}` };
  const r = cp.spawnSync('python3', ['-c', SCRIPT, dir], { encoding: 'utf8', timeout: 600000 });
  try { return JSON.parse(String(r.stdout).trim()); } catch (_) { return { error: `${r.stderr || r.stdout || r.error}`.slice(0, 500) }; }
}

module.exports = { evict };

if (require.main === module) console.log(JSON.stringify(evict(process.argv[2] || '.')));
