// BSD 3-Clause License
// Copyright (c) 2026-2027, Xnerv Wang
// All rights reserved.

'use strict';
/* A turn of the stand-in claude program (../claude-stand-in.js) for `[turn:claude-answer-number-top]`, for the window test
   of where the number of a request card's answer stands when its words wrap (lib/claude-answer-number-top.js). The model
   asks to run the long python3 -c command of claude-rule-name-cut.js with Bash, suggesting that command as a rule in the
   project's local settings; once that is answered it asks to call the editor's getDiagnostics tool of
   claude-mcp-wrap.js, suggesting a rule for the whole tool. Each call gets its result when allowed, or the refusal, and
   the turn then ends. */
const { DECLINED } = require('../claude-stand-in');
const { CUT } = require('./claude-rule-name-cut');
const { WRAP } = require('./claude-mcp-wrap');

const TOP = Object.freeze({
  command: CUT.command,
  description: CUT.description,
  tool: WRAP.tool,
  done: 'Asked to run one command and to read the problems.',
});

function refused(ctx, toolId) {
  ctx.out({ type: 'user', message: { role: 'user', content: [{ type: 'tool_result', tool_use_id: toolId, content: DECLINED, is_error: true }] },
    parent_tool_use_id: null, ...ctx.base() });
}

async function play(ctx) {
  ctx.answer([{ type: 'text', text: 'I will run one command, then read the problems.' }], 'tool_use');
  const bashId = ctx.id('toolu');
  const input = { command: TOP.command, description: TOP.description };
  ctx.answer([{ type: 'tool_use', id: bashId, name: 'Bash', input }], 'tool_use');
  const ran = await ctx.ask({ subtype: 'can_use_tool', tool_name: 'Bash', input, tool_use_id: bashId, display_name: 'Bash', description: TOP.description,
    permission_suggestions: [{ type: 'addRules', rules: [{ toolName: 'Bash', ruleContent: TOP.command }], behavior: 'allow', destination: 'localSettings' }] });
  if (ran && ran.behavior === 'allow') ctx.result(bashId, 'printed', { stdout: 'printed', stderr: '', interrupted: false, isImage: false });
  else refused(ctx, bashId);

  const mcpId = ctx.id('toolu');
  ctx.answer([{ type: 'tool_use', id: mcpId, name: TOP.tool, input: {} }], 'tool_use');
  const read = await ctx.ask({ subtype: 'can_use_tool', tool_name: TOP.tool, input: {}, tool_use_id: mcpId,
    permission_suggestions: [{ type: 'addRules', rules: [{ toolName: TOP.tool }], behavior: 'allow', destination: 'localSettings' }] });
  if (read && read.behavior === 'allow') ctx.result(mcpId, [{ type: 'text', text: '[]' }], [{ type: 'text', text: '[]' }]);
  else refused(ctx, mcpId);

  ctx.answer([{ type: 'text', text: TOP.done }], 'end_turn');
  ctx.end(TOP.done);
}

module.exports = { play, TOP };
