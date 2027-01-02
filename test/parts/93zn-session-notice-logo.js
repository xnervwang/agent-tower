// BSD 3-Clause License
// Copyright (c) 2027, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * The note an agent's source puts above the session list (a program not found, with its Install button) starts with
 * that agent's logo, as its rows draw it (src/page/session-list-page.js setLogo), and not with the grey icon the New
 * bar's agent button draws for an agent that is not installed (newLogo): on its own at the start of a line of words,
 * that grey icon reads as a button that closes the note, the more so for Codex, whose mark is a cross.
 */
const fs = require('fs');
const path = require('path');

module.exports = async ({ eq, root }) => {
  const page = fs.readFileSync(path.join(root, 'src', 'page', 'session-list-page.js'), 'utf8');
  const loop = /for \(const n of model\.notices \|\| \[\]\) \{\n([\s\S]*?)\n    \}/.exec(page);
  eq([!!loop, !!loop && /setLogo\(img, n\.id\);/.test(loop[1]), !!loop && /newLogo\(/.test(loop[1])], [true, true, false],
    'a note above the list starts with its agent\'s own logo, not the New bar\'s grey icon of an agent not installed');
};
