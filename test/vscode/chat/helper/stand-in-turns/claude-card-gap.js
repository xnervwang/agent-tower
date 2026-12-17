// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/* A turn of the stand-in claude program (../claude-stand-in.js) for `[turn:claude-card-gap]`, for the window test of a
   request card standing 6px over the message box (lib/claude-card-gap.js). The model first writes GAP.notes paragraphs,
   more than a page holds, so that the log can be scrolled away from its end, then asks to Write GAP.file and waits for
   the answer. An allowed write writes the file and answers as the program does for a new file, a refused one is the
   error the program gives a declined call. Then the turn ends with GAP.done. */
const fs = require('fs');
const path = require('path');

const GAP = Object.freeze({
  file: 'gap/rates_gap.py',
  content: 'RATE_G = 1\n',
  notes: 40,
  done: 'The gap file is written.',
});
/* What Claude Code answers a call the user declined. */
const DECLINE = "The user doesn't want to proceed with this tool use. The tool use was rejected (eg. if it was a file edit, the new_string was NOT written to the file). STOP what you are doing and wait for the user to tell you how to proceed.";

async function play(ctx) {
  const text = Array.from({ length: GAP.notes }, (_, i) => `Rate note ${i + 1}: the quarterly table keeps this line as it was.`).join('\n\n');
  ctx.answer([{ type: 'text', text }], 'tool_use');
  const file = path.join(ctx.cwd, GAP.file);
  const toolId = ctx.id('toolu');
  const input = { file_path: file, content: GAP.content };
  ctx.answer([{ type: 'tool_use', id: toolId, name: 'Write', input }], 'tool_use');
  const answer = await ctx.ask({ subtype: 'can_use_tool', tool_name: 'Write', input, tool_use_id: toolId, display_name: 'Write', description: path.basename(file) });
  if (answer && answer.behavior === 'allow') {
    fs.mkdirSync(path.dirname(file), { recursive: true });
    fs.writeFileSync(file, GAP.content);
    ctx.result(toolId, `File created successfully at: ${file}`, { type: 'create', filePath: file, content: GAP.content, structuredPatch: [], originalFile: null });
  } else {
    ctx.out({ type: 'user', message: { role: 'user', content: [{ type: 'tool_result', tool_use_id: toolId, content: DECLINE, is_error: true }] }, parent_tool_use_id: null, ...ctx.base() });
  }
  ctx.answer([{ type: 'text', text: GAP.done }], 'end_turn');
  ctx.end(GAP.done);
}

module.exports = { play, GAP };
