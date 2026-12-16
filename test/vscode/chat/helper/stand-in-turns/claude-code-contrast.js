// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/* A turn of the stand-in claude program (../claude-stand-in.js) for `[turn:claude-code-contrast]`, for the window test
   of the contrast of the colours of code (lib/claude-code-contrast.js). The model asks to Write WRITE.file, a file that
   is not there yet, with WRITE.after: a comment, numbers, a regular expression, a class, a method, a string and null,
   so that most kinds of code are in it. An allow writes the file, as the program would run the call, and the call's
   result is the program's account of it; a deny is the error the program gives a declined call. The model then replies
   with REPLY, which holds the same code in a JavaScript code block. */
const fs = require('fs');
const path = require('path');
const { patchOf } = require('./claude-card-diff');

const CODE = '// The limits of a total.\nconst LIMIT = 10;\nconst DIGITS = /^\\d+$/;\nclass Total {\n  check(value) {\n    return DIGITS.test(value) ? "ok" : null;\n  }\n}';
const WRITE = Object.freeze({ file: 'contrast/limits.js', after: `${CODE}\n` });
const REPLY = `limits.js is written. It reads:\n\n\`\`\`js\n${CODE}\n\`\`\``;
/* What Claude Code answers a call the user declined. */
const DECLINE = "The user doesn't want to proceed with this tool use. The tool use was rejected (eg. if it was a file edit, the new_string was NOT written to the file). STOP what you are doing and wait for the user to tell you how to proceed.";

async function play(ctx) {
  const file = path.join(ctx.cwd, WRITE.file);
  const input = { file_path: file, content: WRITE.after };
  ctx.answer([{ type: 'text', text: 'I will write the limits.' }], 'tool_use');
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
    ctx.result(toolId, `File created successfully at: ${used.file_path}`,
      { type: 'create', filePath: used.file_path, content: used.content, structuredPatch: patchOf('', used.content), originalFile: null });
  }
  ctx.answer([{ type: 'text', text: REPLY }], 'end_turn');
  ctx.end(REPLY);
}

module.exports = { play, WRITE, CODE, REPLY };
