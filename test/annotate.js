// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * Usage: node test/annotate.js <output of test/check.js>...
 *
 * Turns what test/check.js printed, run by itself or by build/pack.sh, into GitHub annotations (test/lib/annotate.js):
 * its first ten FAIL lines under the part they came in, and, when it stopped before its summary line, the part it was
 * in (for a split run, the last part that ended). Prints nothing for a run that reached its summary with no FAIL line.
 * Always exits 0.
 */
const lib = require('./lib/annotate.js');

lib.print(process.argv.slice(2), 'suite', () => 'test/check.js', 'test/check.js output');
