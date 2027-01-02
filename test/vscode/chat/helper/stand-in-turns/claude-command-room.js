// BSD 3-Clause License
// Copyright (c) 2026-2027, Xnerv Wang
// All rights reserved.

'use strict';
/* A turn of the stand-in claude program (../claude-stand-in.js) for `[turn:claude-command-room]`, for the window test of
   the room a command card keeps at the right of a long command (lib/claude-command-room.js). The model asks to run
   ROOM.command with Bash: `echo`, a run of digits longer than three lines of a narrow card's command box, some words and
   a file to write them to. It waits for the answer, which gives no output when allowed, and then ends the turn. */
const { DECLINED } = require('../claude-stand-in');
const ROOM = Object.freeze({
  digits: '0123456789'.repeat(24),
  words: 'one two three four five six seven eight nine ten eleven twelve',
  file: 'notes/room.txt',
  description: 'Write a long line of digits to a notes file',
  done: 'Asked to run one command.',
});
const COMMAND = `echo ${ROOM.digits} ${ROOM.words} > ${ROOM.file}`;

async function play(ctx) {
  ctx.answer([{ type: 'text', text: 'I will run one command.' }], 'tool_use');
  const toolId = ctx.id('toolu');
  const input = { command: COMMAND, description: ROOM.description };
  ctx.answer([{ type: 'tool_use', id: toolId, name: 'Bash', input }], 'tool_use');
  const answer = await ctx.ask({ subtype: 'can_use_tool', tool_name: 'Bash', input, tool_use_id: toolId, display_name: 'Bash', description: ROOM.description });
  if (answer && answer.behavior === 'allow') ctx.result(toolId, '', { stdout: '', stderr: '', interrupted: false, isImage: false });
  else {
    ctx.out({ type: 'user', message: { role: 'user', content: [{ type: 'tool_result', tool_use_id: toolId, content: DECLINED, is_error: true }] },
      parent_tool_use_id: null, ...ctx.base() });
  }
  ctx.answer([{ type: 'text', text: ROOM.done }], 'end_turn');
  ctx.end(ROOM.done);
}

module.exports = { play, ROOM: Object.freeze({ ...ROOM, command: COMMAND }) };
