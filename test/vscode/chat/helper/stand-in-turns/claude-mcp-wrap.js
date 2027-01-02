// BSD 3-Clause License
// Copyright (c) 2026-2027, Xnerv Wang
// All rights reserved.

'use strict';
/* A turn of the stand-in claude program (../claude-stand-in.js) for `[turn:claude-mcp-wrap]`, for the window test of where
   an MCP tool's request card wraps its question and its second answer (lib/claude-mcp-wrap.js). The model asks to call
   the editor's getDiagnostics tool (WRAP.tool) with no arguments, suggesting a rule for the whole tool in the project's
   local settings, as Claude Code does. It waits for the answer, which gives no problems when allowed, and then ends the
   turn. */
const { DECLINED } = require('../claude-stand-in');
const WRAP = Object.freeze({
  tool: 'mcp__claude-vscode__getDiagnostics',
  opening: 'I will read the editor\'s problems.',
  done: 'Asked to read the problems.',
});

async function play(ctx) {
  ctx.answer([{ type: 'text', text: WRAP.opening }], 'tool_use');
  const toolId = ctx.id('toolu');
  ctx.answer([{ type: 'tool_use', id: toolId, name: WRAP.tool, input: {} }], 'tool_use');
  const answer = await ctx.ask({ subtype: 'can_use_tool', tool_name: WRAP.tool, input: {}, tool_use_id: toolId,
    permission_suggestions: [{ type: 'addRules', rules: [{ toolName: WRAP.tool }], behavior: 'allow', destination: 'localSettings' }] });
  if (answer && answer.behavior === 'allow') ctx.result(toolId, [{ type: 'text', text: '[]' }], [{ type: 'text', text: '[]' }]);
  else {
    ctx.out({ type: 'user', message: { role: 'user', content: [{ type: 'tool_result', tool_use_id: toolId, content: DECLINED, is_error: true }] },
      parent_tool_use_id: null, ...ctx.base() });
  }
  ctx.answer([{ type: 'text', text: WRAP.done }], 'end_turn');
  ctx.end(WRAP.done);
}

module.exports = { play, WRAP };
