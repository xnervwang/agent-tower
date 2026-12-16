// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/* A turn of the stand-in claude program (../claude-stand-in.js) for `[turn:claude-count-lead]`, for the window test of
   the words a row's count has before its numbers (lib/claude-count-lead.js). The model writes ENV.file, a .env file
   that is there, with ENV.after, three lines over four, then PLAIN.file, named as no file of secrets is, with the same
   text over the same four lines; each result is the program's account of a replaced file, as Claude Code 2.1.347 gives
   it: its type 'update', the content and the hunk. Then it asks to Edit BIG.file, putting its BIG.lines lines in the
   reverse order, and waits for the answer. An allow writes the file and gives a result with no account of the call, as
   the program gives the result of one of several calls answered in one message; a deny the error the program gives a
   declined call. The model then replies with DONE. */
const fs = require('fs');
const path = require('path');

const BEFORE = 'API_HOST=localhost\nAPI_PORT=8080\nDEBUG=true\nLOG_LEVEL=info\n';
const AFTER = 'API_HOST=localhost\nAPI_PORT=9090\nLOG_LEVEL=info\n';
const HUNKS = [{ oldStart: 1, oldLines: 4, newStart: 1, newLines: 3, lines: [' API_HOST=localhost', '-API_PORT=8080', '-DEBUG=true', '+API_PORT=9090', ' LOG_LEVEL=info'] }];
const ENV = Object.freeze({ file: 'count-lead/.env', before: BEFORE, after: AFTER });
const PLAIN = Object.freeze({ file: 'count-lead/settings.txt', before: BEFORE, after: AFTER });
const LINES = 700;
const BIG = Object.freeze({
  file: 'count-lead/big.txt', lines: LINES,
  before: Array.from({ length: LINES }, (_, i) => `entry ${i + 1}`).join('\n'),
  after: Array.from({ length: LINES }, (_, i) => `entry ${LINES - i}`).join('\n'),
});
const DONE = 'The settings are written and big.txt is reversed.';
const DECLINE = "The user doesn't want to proceed with this tool use. The tool use was rejected (eg. if it was a file edit, the new_string was NOT written to the file). STOP what you are doing and wait for the user to tell you how to proceed.";

async function play(ctx) {
  ctx.answer([{ type: 'text', text: 'I will write the settings, then reverse big.txt.' }], 'tool_use');
  for (const w of [ENV, PLAIN]) {
    const file = path.join(ctx.cwd, w.file);
    const toolId = ctx.id('toolu');
    ctx.answer([{ type: 'tool_use', id: toolId, name: 'Write', input: { file_path: file, content: w.after } }], 'tool_use');
    fs.mkdirSync(path.dirname(file), { recursive: true });
    fs.writeFileSync(file, w.after);
    ctx.result(toolId, `The file ${file} has been updated successfully.`,
      { type: 'update', filePath: file, content: w.after, structuredPatch: HUNKS, originalFile: w.before, userModified: false });
  }
  const big = path.join(ctx.cwd, BIG.file);
  const input = { file_path: big, old_string: BIG.before, new_string: BIG.after, replace_all: false };
  const toolId = ctx.id('toolu');
  ctx.answer([{ type: 'tool_use', id: toolId, name: 'Edit', input }], 'tool_use');
  const answer = await ctx.ask({ subtype: 'can_use_tool', tool_name: 'Edit', display_name: 'Edit', input, tool_use_id: toolId, description: path.basename(big),
    permission_suggestions: [{ type: 'setMode', mode: 'acceptEdits', destination: 'session' }] });
  if (!answer || answer.behavior !== 'allow') {
    ctx.out({ type: 'user', message: { role: 'user', content: [{ type: 'tool_result', tool_use_id: toolId, content: DECLINE, is_error: true }] }, parent_tool_use_id: null, ...ctx.base() });
  } else {
    fs.writeFileSync(big, `${BIG.after}\n`);
    ctx.result(toolId, `The file ${big} has been updated successfully.`, undefined);
  }
  ctx.answer([{ type: 'text', text: DONE }], 'end_turn');
  ctx.end(DONE);
}

module.exports = { play, ENV, PLAIN, BIG, DONE };
