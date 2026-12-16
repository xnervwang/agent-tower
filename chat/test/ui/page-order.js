// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * The order a chat page loads its files in, as src/ui/page-files.js lists them, for the checks that a file comes before
 * or right after another: its style sheets first, as they are in the page's head, then its scripts. at(file) is the
 * file's place in that order, -1 for a file the page does not load.
 */
const { STYLES, SCRIPTS } = require('../../src/ui/page-files');

const ORDER = Object.freeze([...STYLES, ...SCRIPTS].map((e) => e[1]));
const at = (file) => ORDER.indexOf(file);

module.exports = { ORDER, at };
