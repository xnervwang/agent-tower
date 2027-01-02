// BSD 3-Clause License
// Copyright (c) 2026-2027, Xnerv Wang
// All rights reserved.

'use strict';
/* A turn of the stand-in claude program (../claude-stand-in.js) for `[turn:claude-card-folder-climbs]`, for the window
   test of the folder a Write's request card names when the path, past the conversation's folder, has a ".." name in
   it (lib/claude-card-folder-climbs.js). The model asks to Write CLIMBS.parts, joined to the conversation's folder with
   the system's separator and not normalized, suggesting the file's folder be opened for the session, and waits for the
   answer; a deny is the error the program gives a declined call, and the turn ends. */
const path = require('path');

const CLIMBS = Object.freeze({
  parts: Object.freeze(['created', '..', 'a', 'notes.txt']),
  content: 'alpha\n',
  done: 'The notes file was asked for.',
});
/* What Claude Code answers a call the user declined. */
const DECLINE = "The user doesn't want to proceed with this tool use. The tool use was rejected (eg. if it was a file edit, the new_string was NOT written to the file). STOP what you are doing and wait for the user to tell you how to proceed.";

/* The path the turn asks to write in folder `cwd`: the names joined with separator `sep` as they are, ".." kept. */
const pathAsked = (cwd, sep = path.sep) => [String(cwd).replace(/[\\/]+$/, ''), ...CLIMBS.parts].join(sep);

async function play(ctx) {
  ctx.answer([{ type: 'text', text: 'I will create the notes file.' }], 'tool_use');
  const file = pathAsked(ctx.cwd);
  const toolId = ctx.id('toolu');
  const input = { file_path: file, content: CLIMBS.content };
  ctx.answer([{ type: 'tool_use', id: toolId, name: 'Write', input }], 'tool_use');
  /* For a path outside the conversation's folder the program suggests opening the file's folder for the session. */
  const suggested = [{ type: 'addDirectories', directories: [path.dirname(file)], destination: 'session' }];
  await ctx.ask({ subtype: 'can_use_tool', tool_name: 'Write', input, tool_use_id: toolId, display_name: 'Write', description: path.basename(file), permission_suggestions: suggested });
  ctx.out({ type: 'user', message: { role: 'user', content: [{ type: 'tool_result', tool_use_id: toolId, content: DECLINE, is_error: true }] }, parent_tool_use_id: null, ...ctx.base() });
  ctx.answer([{ type: 'text', text: CLIMBS.done }], 'end_turn');
  ctx.end(CLIMBS.done);
}

module.exports = { play, CLIMBS, pathAsked };
