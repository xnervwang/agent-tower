// BSD 3-Clause License
// Copyright (c) 2026-2027, Xnerv Wang
// All rights reserved.

'use strict';
/* A turn of the stand-in claude program (../claude-stand-in.js) for `[turn:claude-page-tip]`, used by the window test
   of the tips a Claude Code page draws (lib/claude-page-tip.js). The model answers with a block of code, runs a
   Monitor, and asks to run TIP.command with Bash, offering a rule for it in the project's local settings, so that its
   card has the fold button, a second answer naming a place the user can change, and the arrow that opens the menu of
   places. Once the request is answered the turn ends. The words and ids are made up. */
const { DECLINED } = require('../claude-stand-in');
const TIP = Object.freeze({
  code: 'print("tips")',
  monitor: Object.freeze({ command: 'sleep 1; echo tips-done', description: 'Watch the tips check', timeout_ms: 60000 }),
  command: 'mkdir -p tips/out && touch tips/out/ready.txt',
  description: 'Create the tips folder and a marker file',
  rule: 'mkdir -p tips/out',
  done: 'Tips checked.',
});

async function play(ctx) {
  ctx.answer([{ type: 'text', text: `The check runs this:\n\n\`\`\`python\n${TIP.code}\n\`\`\`` }], 'tool_use');
  const watch = ctx.id('toolu');
  ctx.answer([{ type: 'tool_use', id: watch, name: 'Monitor', input: TIP.monitor }], 'tool_use');
  ctx.result(watch, 'tips-done', {});
  const toolId = ctx.id('toolu');
  const input = { command: TIP.command, description: TIP.description };
  ctx.answer([{ type: 'tool_use', id: toolId, name: 'Bash', input }], 'tool_use');
  const answer = await ctx.ask({ subtype: 'can_use_tool', tool_name: 'Bash', input, tool_use_id: toolId, display_name: 'Bash', description: TIP.description,
    permission_suggestions: [{ type: 'addRules', rules: [{ toolName: 'Bash', ruleContent: TIP.rule }], behavior: 'allow', destination: 'localSettings' }] });
  if (answer && answer.behavior === 'allow') ctx.result(toolId, '', { stdout: '', stderr: '', interrupted: false, isImage: false });
  else ctx.out({ type: 'user', message: { role: 'user', content: [{ type: 'tool_result', tool_use_id: toolId, content: DECLINED, is_error: true }] },
    parent_tool_use_id: null, ...ctx.base() });
  ctx.answer([{ type: 'text', text: TIP.done }], 'end_turn');
  ctx.end(TIP.done);
}

module.exports = { play, TIP };
