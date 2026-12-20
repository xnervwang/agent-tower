// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * What chat.js and chat.css hold, for the checks that read the page's script or its style sheet as text. Both are cut
 * into files of their own (src/ui/page-files.js chatParts), and a rule or a function a check looks for may be in any of
 * them: script() is the text of the scripts that hold what chat.js held, one after another in the order the page loads
 * them, and style() the same for the style sheets that hold what chat.css held. shared() is the part of style() every
 * page shares: chat.css and the sheets cut from it at its section heads (chat-<part>.css), without the sheets of one
 * look or one page. files(kind), kind 'script', 'style' or 'shared', names those files in that order. sheet(file) is
 * for a check that reads the page's style sheets one by one and names the rules every page shares by chat.css: for
 * chat.css it is shared(), for a sheet cut from it at its section heads '' (chat.css's text holds it), and null for any
 * other sheet, which the check reads itself. Each text is read once.
 */
const fs = require('fs');
const path = require('path');
const pageFiles = require('../../src/ui/page-files');

const MEDIA = path.join(__dirname, '..', '..', 'media');
const SHARED = /^chat(?:-[a-z0-9]+)*\.css$/;
const files = (kind) => (kind === 'shared' ? files('style').filter((f) => SHARED.test(f)) : pageFiles.chatParts(kind).map((e) => e[1]));
const read = new Map();
function text(kind) {
  if (!read.has(kind)) read.set(kind, files(kind).map((f) => fs.readFileSync(path.join(MEDIA, f), 'utf8')).join(''));
  return read.get(kind);
}

function sheet(file) {
  if (file === 'chat.css') return text('shared');
  return files('shared').includes(file) ? '' : null;
}

module.exports = { script: () => text('script'), style: () => text('style'), shared: () => text('shared'), files, sheet };
