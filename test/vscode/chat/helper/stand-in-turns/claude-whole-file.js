// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/* A turn of the stand-in claude program (../claude-stand-in.js) for `[turn:claude-whole-file]`, for the window test of
   a new file's lines on Claude Code's request card for a Write and on the Write's row (lib/claude-whole-file.js). The
   model asks to Write WRITE.file, a file that is not there yet, with WRITE.after, twelve lines, and waits for the
   answer. An allow writes the file and the call's result is the program's account of a file it made, as Claude Code
   2.1.347 gives it: its type 'create', the content and no hunks. A deny is the error the program gives a declined call.
   The model then replies with DONE. */
const fs = require('fs');
const path = require('path');

const WRITE = Object.freeze({
  file: 'whole/report.js',
  after: [
    'const rows = [',
    "  { name: 'rent', amount: 1200 },",
    "  { name: 'food', amount: 450 },",
    "  { name: 'travel', amount: 300 },",
    '];',
    '',
    'function report(list) {',
    '  let sum = 0;',
    '  for (const row of list) sum += row.amount;',
    '  return `Total: ${sum}`;',
    '}',
    'module.exports = { rows, report };',
  ].join('\n') + '\n',
});
const DONE = 'report.js is written.';
const DECLINE = "The user doesn't want to proceed with this tool use. The tool use was rejected (eg. if it was a file edit, the new_string was NOT written to the file). STOP what you are doing and wait for the user to tell you how to proceed.";

async function play(ctx) {
  const file = path.join(ctx.cwd, WRITE.file);
  const input = { file_path: file, content: WRITE.after };
  ctx.answer([{ type: 'text', text: 'I will write the report.' }], 'tool_use');
  const toolId = ctx.id('toolu');
  ctx.answer([{ type: 'tool_use', id: toolId, name: 'Write', input }], 'tool_use');
  const answer = await ctx.ask({ subtype: 'can_use_tool', tool_name: 'Write', display_name: 'Write', input, tool_use_id: toolId, description: path.basename(file),
    permission_suggestions: [{ type: 'setMode', mode: 'acceptEdits', destination: 'session' }] });
  if (!answer || answer.behavior !== 'allow') {
    ctx.out({ type: 'user', message: { role: 'user', content: [{ type: 'tool_result', tool_use_id: toolId, content: DECLINE, is_error: true }] }, parent_tool_use_id: null, ...ctx.base() });
  } else {
    const used = { ...input, ...(answer.updatedInput || {}) };
    fs.mkdirSync(path.dirname(used.file_path), { recursive: true });
    fs.writeFileSync(used.file_path, used.content);
    ctx.result(toolId, `File created successfully at: ${used.file_path}`, { type: 'create', filePath: used.file_path, content: used.content, structuredPatch: [], originalFile: null });
  }
  ctx.answer([{ type: 'text', text: DONE }], 'end_turn');
  ctx.end(DONE);
}

module.exports = { play, WRITE, DONE };
