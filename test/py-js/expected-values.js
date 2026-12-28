// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * Where test/py-js/compare.js keeps the comparison cases' expected values, and for which systems: one file for each
 * case and system, test/py-js/expected/<case>.<system>.json. compare.js says what one holds and how it is made.
 */
const path = require('path');

/* The folder of the expected values, and the systems they are kept for. */
const EXPECTED = path.join(__dirname, 'expected');
const EXPECTED_ON = Object.freeze(['linux', 'win32']);
/* The expected value of case file `file` on system `system` (this one by default), in folder `dir`. */
const expectedPath = (dir, file, system = process.platform) => path.join(dir, `${path.basename(file, '.json')}.${system}.json`);

module.exports = { EXPECTED, EXPECTED_ON, expectedPath };
