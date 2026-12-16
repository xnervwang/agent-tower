// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * What the editor says when a link on a Claude Code or OpenCode page opens a file that is not there: one written by a
 * call still waiting for its answer, one declined, one since moved or deleted (src/ui/chat-panel.js openFile). It is a
 * warning in the Claude Code panel's words, "Couldn’t find report.js. It may have been moved or deleted.", the file
 * named by the last part of its path; a name of more than 29 characters keeps its first 17 and its last 12 around an
 * ellipsis.
 *
 *   notFoundWords(file)   the warning's words for path `file`
 */
const path = require('path');

const HEAD = 17;
const TAIL = 12;

/* The last part of path `file`, cut in its middle when long; characters outside the BMP are not split. */
function shortName(file) {
  const s = String(file || '');
  const name = path.basename(s.replace(/[\\/]+$/, '')) || s;
  const chars = Array.from(name);
  return chars.length <= HEAD + TAIL ? name : `${chars.slice(0, HEAD).join('')}…${chars.slice(-TAIL).join('')}`;
}

/* A notification reads "[words](address)" as a link, so a name holding "](" is written with a space in it. */
function notFoundWords(file) {
  return `Couldn’t find ${shortName(file)}. It may have been moved or deleted.`.replaceAll('](', '] (');
}

module.exports = { notFoundWords, shortName };
