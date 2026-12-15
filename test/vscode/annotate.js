// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * Usage: node test/vscode/annotate.js <output of a window test run>...
 *
 * Turns what test/vscode/run.js or test/vscode/chat/run.js printed into GitHub annotations (test/lib/annotate.js): for
 * each file, its first ten FAIL lines under the step they came in, and, when the run stopped before its summary line,
 * the step it was in. Prints nothing for a run that reached its summary with no FAIL line. Always exits 0.
 */
const path = require('path');
const lib = require('../lib/annotate.js');

/* The annotation lines for the output `text` of one window test run, named `label`. */
const annotations = (text, label) => lib.annotations(text, label, 'window');

if (require.main === module) {
  lib.print(process.argv.slice(2), 'window', (file) => `window test (${path.basename(file, path.extname(file))})`, 'window test output');
}

module.exports = { annotations };
