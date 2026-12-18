// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/* A profile of the stand-in claude program (../claude-stand-in.js) for test/vscode/chat/lib/claude-output-style-menu.js:
   as the profile claude-output-style-menu.js, the same three output styles with the default in use, but the program lists no
   slash commands of its own, so no /output-style either. */
const listed = require('./claude-output-style-menu');

function control(request, defaults) {
  const r = listed.control(request, defaults);
  return request.subtype === 'initialize' && r ? { ...r, commands: [] } : r;
}

module.exports = { control, STYLES: listed.STYLES };
