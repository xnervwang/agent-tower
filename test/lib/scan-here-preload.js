// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * Loaded with --require before a test file: its readings of made-up /proc folders run in its own process, and those of
 * this machine's /proc in the child as before (scan-here.js says why). test/parts/97-chat.js gives it to `node --test`,
 * which gives it to the process of each test file. One test file
 * run on its own gets the same with
 *
 *   node --test --require ./test/lib/scan-here-preload.js <file>
 *
 * A test of src/proc-scan.js's reader itself makes one of its own with createRunner(), which this leaves as it is.
 */
require('./scan-here').scanHere();
