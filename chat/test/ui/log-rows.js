// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * The page's rows of a log (media/chat.js P.logBlocks, the LB the page's code walks the log's rows through), for the
 * tests that run a part of chat.js on a log of stand-in elements: those elements have their children but not always
 * the first and the last of them as the DOM gives them, which the log is given here. With no element of the DOM's kind
 * (nodeType 1) among them, none is a block, and the rows are the log's own children. Not a test file, so the runner
 * loads it only through the tests that require it.
 */
const P = require('../../media/chat.js');

function logRows(log, opts = {}) {
  const ends = {
    firstElementChild() { return this.children[0] || null; },
    lastElementChild() { const k = this.children; return k[k.length - 1] || null; },
  };
  for (const [k, get] of Object.entries(ends)) if (!(k in log)) Object.defineProperty(log, k, { get, configurable: true });
  return P.logBlocks(log, opts);
}

module.exports = { logRows };
