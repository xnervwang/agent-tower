// BSD 3-Clause License
// Copyright (c) 2026-2027, Xnerv Wang
// All rights reserved.

'use strict';
/* A turn of the stand-in claude program (../claude-stand-in.js) for `[turn:claude-side-fork]`, for the window test of
   /fork on the side bar's page (lib/claude-side-fork.js). The model answers with REPLY alone, its usage counted, and the
   turn ends; then the transcript gets what Claude Code 2.1.347 writes for a /rename typed after it: the caveat it puts
   before a command it runs by itself, the command message, what the command printed (a local_command record), so
   that a copy of the conversation has a command's output after its last reply, and the custom-title record the rename
   writes, so that the conversation and its copy go by the new name. */
const SIDE_FORK = Object.freeze({
  reply: 'Side word',
  name: 'Side name',
  printed: 'Session renamed to: Side name',
});

async function play(ctx) {
  ctx.answer([{ type: 'text', text: SIDE_FORK.reply }], 'end_turn');
  ctx.end(SIDE_FORK.reply);
  ctx.keep({ type: 'user', isMeta: true, message: { role: 'user', content: '<local-command-caveat>The command below was run directly in Claude Code, not sent to you as a request.</local-command-caveat>' } });
  ctx.keep({ type: 'user', message: { role: 'user', content: `<command-name>/rename</command-name>\n            <command-message>rename</command-message>\n            <command-args>${SIDE_FORK.name}</command-args>` } });
  ctx.keep({ type: 'system', subtype: 'local_command', content: `<local-command-stdout>${SIDE_FORK.printed}</local-command-stdout>`, level: 'info', isMeta: false });
  ctx.retitle(SIDE_FORK.name);
}

module.exports = { play, SIDE_FORK };
