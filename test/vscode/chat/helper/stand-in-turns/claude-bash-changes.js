// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/* A turn of the stand-in claude program (../claude-stand-in.js) for `[turn:claude-bash-changes] <folder>`, for the
   window test of the files a shell command changed among the session's changes (lib/claude-bash-changes.js): the model
   runs one Bash call that adds BASH.line to notes.txt in <folder> (relative to the program's working folder), and the
   program calls the hooks the engine's initialize gave for Bash before the call and after it, as Claude Code 2.1.358
   calls them, with the session's permission mode and that folder as the command's. The command is not run: the turn
   writes the line itself between the two hooks. */
const fs = require('fs');
const path = require('path');

const BASH = Object.freeze({
  opening: 'I will add a line to notes.txt with a shell command.',
  command: "printf 'a line from a command\\n' >> notes.txt",
  description: 'Add a line to notes.txt',
  line: 'a line from a command\n',
  closing: 'The line is in notes.txt.',
});

async function play(ctx, words) {
  const folder = path.resolve(ctx.cwd, String(words || '').trim() || '.');
  const id = ctx.id('toolu');
  const input = { command: BASH.command, description: BASH.description };
  ctx.answer([{ type: 'text', text: BASH.opening }, { type: 'tool_use', id, name: 'Bash', input }], 'tool_use');
  const hook = async (event) => {
    for (const callback of ctx.hooks(event, 'Bash')) {
      await ctx.ask({ subtype: 'hook_callback', callback_id: callback, tool_use_id: id,
        input: { session_id: ctx.sessionId, transcript_path: '', cwd: folder, permission_mode: ctx.mode(), hook_event_name: event, tool_name: 'Bash', tool_input: input, tool_use_id: id } });
    }
  };
  await hook('PreToolUse');
  fs.appendFileSync(path.join(folder, 'notes.txt'), BASH.line);
  await hook('PostToolUse');
  ctx.result(id, '', { stdout: '', stderr: '', interrupted: false, isImage: false, noOutputExpected: false });
  ctx.answer([{ type: 'text', text: BASH.closing }], 'end_turn');
  ctx.end(BASH.closing);
}

module.exports = { play, BASH };
