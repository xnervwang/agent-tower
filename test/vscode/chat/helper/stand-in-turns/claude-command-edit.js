// BSD 3-Clause License
// Copyright (c) 2026-2027, Xnerv Wang
// All rights reserved.

'use strict';
/* A turn of the stand-in claude program (../claude-stand-in.js) for `[turn:claude-command-edit]`, for the window test of
   a command the user changes on Claude Code's card before allowing it (lib/claude-command-edit.js). The words after the
   tag pick the command: "long" a line longer than the card's box holds, "hidden" one with a character that turns the
   direction of the text around it, anything else EDIT.short; each is asked with the rule of that command alone as what
   allowing it from now on grants. Allowed, the call's result says which command ran ("ran: <command>") and, as the
   program does, that the call ran with input other than its own when the command was changed; declined, the call is
   refused. Either way the turn then ends. */
const { DECLINED } = require('../claude-stand-in');
const EDIT = Object.freeze({
  short: "printf 'first-try\\n' > edit-check.txt && cat edit-check.txt",
  long: `echo ${'abcdefghij'.repeat(130)} > long.txt`,
  hidden: "echo 'ab\u202Ecd' > bidi.txt",
  description: 'Write a line to a file and print it',
  declined: 'The command was declined.',
});

async function play(ctx, words) {
  const kind = /\bhidden\b/.test(words) ? 'hidden' : /\blong\b/.test(words) ? 'long' : 'short';
  const command = EDIT[kind];
  ctx.answer([{ type: 'text', text: 'I will run one command.' }], 'tool_use');
  const toolId = ctx.id('toolu');
  const input = { command, description: EDIT.description };
  ctx.answer([{ type: 'tool_use', id: toolId, name: 'Bash', input }], 'tool_use');
  const answer = await ctx.ask({ subtype: 'can_use_tool', tool_name: 'Bash', input, tool_use_id: toolId, display_name: 'Bash', description: EDIT.description,
    permission_suggestions: [{ type: 'addRules', rules: [{ toolName: 'Bash', ruleContent: command }], behavior: 'allow', destination: 'localSettings' }] });
  if (answer && answer.behavior === 'allow') {
    const ran = answer.updatedInput && typeof answer.updatedInput.command === 'string' ? answer.updatedInput.command : command;
    ctx.out({ type: 'user', message: { role: 'user', content: [{ type: 'tool_result', tool_use_id: toolId, content: `ran: ${ran}`, is_error: false }] },
      parent_tool_use_id: null, ...ctx.base(), tool_use_result: { stdout: `ran: ${ran}`, stderr: '', interrupted: false, isImage: false },
      ...(ran !== command ? { tool_result_meta: [{ id: toolId, input_changed: true }] } : {}) });
    ctx.answer([{ type: 'text', text: 'The command ran.' }], 'end_turn');
    ctx.end('The command ran.');
    return;
  }
  ctx.out({ type: 'user', message: { role: 'user', content: [{ type: 'tool_result', tool_use_id: toolId, content: DECLINED, is_error: true }] },
    parent_tool_use_id: null, ...ctx.base() });
  ctx.answer([{ type: 'text', text: EDIT.declined }], 'end_turn');
  ctx.end(EDIT.declined);
}

module.exports = { play, EDIT };
