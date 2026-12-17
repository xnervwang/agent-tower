// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/* A turn of the stand-in claude program (../claude-stand-in.js) for lib/claude-page-menu.js: `[turn:claude-page-menu]`
   answers with REPLY, a line with a link to a web page and one to a file of the workspace folder (FILE), in one answer
   of the model. */

const FILE = 'page-menu-notes.txt';
const WEB = 'https://example.com/notes';
const REPLY = [`See the [notes](${WEB}) and the file [${FILE}](${FILE}) for what is left.`, '', 'That is all for now.'].join('\n');

function play(ctx) {
  ctx.answer([{ type: 'text', text: REPLY }], 'end_turn');
  ctx.end(REPLY);
}

module.exports = { play, REPLY, FILE, WEB };
