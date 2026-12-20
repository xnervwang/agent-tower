// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * What chat.js and chat.css hold, for the checks that read the page's script or its style sheet as text. Both are cut
 * into files of their own (src/ui/page-files.js chatParts), and a rule or a function a check looks for may be in any of
 * them: script() is the text of the scripts that hold what chat.js held, one after another in the order the page loads
 * them, and style() the same for the style sheets that hold what chat.css held. files(kind), kind 'script' or 'style',
 * names those files in that order. Each text is read once.
 */
const fs = require('fs');
const path = require('path');
const pageFiles = require('../../src/ui/page-files');

const MEDIA = path.join(__dirname, '..', '..', 'media');
const files = (kind) => pageFiles.chatParts(kind).map((e) => e[1]);
const read = new Map();
function text(kind) {
  if (!read.has(kind)) read.set(kind, files(kind).map((f) => fs.readFileSync(path.join(MEDIA, f), 'utf8')).join(''));
  return read.get(kind);
}

module.exports = { script: () => text('script'), style: () => text('style'), files };
