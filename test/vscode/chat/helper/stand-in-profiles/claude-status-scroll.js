// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/* A profile of the stand-in claude program (../claude-stand-in.js) for test/vscode/chat/lib/claude-status-scroll.js:
   get_status gives STATUS, four sections of ten facts each, more than the Status dialog shows at once in a window of
   the window test's size, one of them a path long enough to take more than one line. */
const LONG = '/projects/stand-in/a-folder-with-a-long-name/another-folder-with-a-long-name/settings.local.json';
const STATUS = Object.freeze({ sections: ['Session', 'Account', 'Environment', 'Setup'].map((title, s) => ({
  title,
  rows: Array.from({ length: 10 }, (_, i) => ({ label: `${title} fact ${i + 1}`, value: s === 2 && i === 4 ? LONG : `value ${s + 1}.${i + 1}` })),
})) });

function control(request) {
  if (request.subtype === 'get_status') return STATUS;
  return undefined;
}

module.exports = { control, STATUS, LONG };
