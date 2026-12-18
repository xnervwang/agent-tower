// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * Drops a folder's files from the system's file cache, so that the next reading of them comes from the disk, as on a
 * machine whose transcripts outgrow its memory or that has just started. A corpus that was just made or copied is all
 * in the cache, and Agent Tower lists it in a fraction of the time it takes from the disk (test/corpus/list-probe.js
 * --cold measures both).
 *
 * Linux only, through python3: each file is written out (fdatasync) and then dropped (posix_fadvise DONTNEED), which
 * needs no root. Pages of a file that a process keeps open and reads again come back as it reads them.
 *
 *   evict(dir)   { files, ms }, or { error } where it could not be done (no python3, another system)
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
