// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/* A profile of the stand-in claude program (../claude-stand-in.js) for test/vscode/chat/lib/export-whole.js:
   export_conversation gives TEXT and FILE, as the program's own export of a session gives its text and the name its
   Save to file offers. */
const TEXT = '\n❯ Written by the program\n\n● The whole session, as the program keeps it';
const FILE = '2026-12-31-120000-written-by-the-program.txt';

function control(request) {
  if (request.subtype === 'export_conversation') return { text: TEXT, default_filename: FILE };
  return undefined;
}

module.exports = { control, TEXT, FILE };
