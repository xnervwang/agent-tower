// BSD 3-Clause License
// Copyright (c) 2026-2027, Xnerv Wang
// All rights reserved.

'use strict';
/* A turn of the stand-in claude program (../claude-stand-in.js) for `[turn:claude-grant-hidden]`, for the window test of
   the characters that turn the direction of the text in what the second answer of a Claude Code request allows
   (lib/claude-grant-hidden.js). The words after the tag pick the call: "read" a Read of GRANT.file, whose answer allows
   the rule GRANT.readRule for this session; anything else a Bash call of GRANT.command, whose answer allows that command
   and lasting access to GRANT.folder in this project. Either way the call is refused once answered, and the turn ends. */
const { DECLINED } = require('../claude-stand-in');
const GRANT = Object.freeze({
  command: "echo 'ab\u202Ecd' > bidi.txt",
  folder: '/tmp/grant-check/x\u2066y',
  file: '/tmp/grant-check/x\u2066y/note.txt',
  readRule: '//tmp/grant-check/x\u2066y/**',
  description: 'Write ab, an override character and cd to a file',
  end: 'The call was not made.',
});

async function play(ctx, words) {
  const read = /\bread\b/.test(words);
  const toolId = ctx.id('toolu');
  const tool = read ? 'Read' : 'Bash';
  const input = read ? { file_path: GRANT.file } : { command: GRANT.command, description: GRANT.description };
  ctx.answer([{ type: 'tool_use', id: toolId, name: tool, input }], 'tool_use');
  const suggestions = read
    ? [{ type: 'addRules', rules: [{ toolName: 'Read', ruleContent: GRANT.readRule }], behavior: 'allow', destination: 'session' }]
    : [{ type: 'addRules', rules: [{ toolName: 'Bash', ruleContent: GRANT.command }], behavior: 'allow', destination: 'localSettings' },
      { type: 'addDirectories', directories: [GRANT.folder], destination: 'localSettings' }];
  await ctx.ask({ subtype: 'can_use_tool', tool_name: tool, display_name: tool, input, tool_use_id: toolId, ...(read ? {} : { description: GRANT.description }),
    permission_suggestions: suggestions });
  ctx.result(toolId, DECLINED);
  ctx.answer([{ type: 'text', text: GRANT.end }], 'end_turn');
  ctx.end(GRANT.end);
}

module.exports = { play, GRANT };
