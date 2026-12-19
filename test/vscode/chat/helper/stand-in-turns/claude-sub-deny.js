// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * A turn of the stand-in claude program (../claude-stand-in.js) for `[turn:claude-sub-deny]`, for the window test of a
 * subagent's requests the user turns down on a Claude Code page (lib/claude-sub-deny.js): the model starts a subagent
 * in the foreground, which reads RUN.read and then asks to run RUN.bash and to make RUN.edit, each request naming the
 * subagent (agent_id) as Claude Code's subagents do. When CLAUDE_STAND_IN_LOG is set, each answer is appended to it as
 * a line { pid, answered }.
 *
 * A denial that asks to interrupt stops the whole turn the way the program does: the call's result is DECLINE, the
 * Agent call's result is INTERRUPT, INTERRUPT follows again as a message, and the turn's result has the terminal reason
 * aborted_tools. Any other denial lets the turn continue, again as the program does: the subagent gets the denial's
 * words as the call's result, marked user-rejected and refused (tool_result_meta), says it will try another way
 * (RUN.after), and once both requests are turned down hands back its report (RUN.report); the turn then ends with
 * RUN.closing. An allow is treated as a call that ran. The ids and words are made up.
 */
const fs = require('fs');
const path = require('path');

const RUN = Object.freeze({
  opening: 'I will ask a helper to tidy the build.',
  agent: Object.freeze({ description: 'Tidy the build', prompt: 'Remove the stale build output and turn off debug.', subagent_type: 'general-purpose' }),
  read: 'sub-deny/notes.md',
  notes: 'Remove build/ before a release.\n',
  bash: Object.freeze({ command: 'rm -rf build', description: 'Remove the build folder' }),
  edit: Object.freeze({ file: 'sub-deny/config.js', old: 'debug: true', new: 'debug: false', before: 'module.exports = { debug: true };\n' }),
  after: 'That was turned down, so I will try another way.',
  report: 'Left the build folder and the setting as they were.',
  closing: 'The helper left the build folder and the setting as they were.',
});
/* DECLINE is the program's result for a call the user turned down; INTERRUPT is the line it adds when the user's
   answer stopped the turn. */
const DECLINE = "The user doesn't want to proceed with this tool use. The tool use was rejected (eg. if it was a file edit, the new_string was NOT written to the file). STOP what you are doing and wait for the user to tell you how to proceed.";
const INTERRUPT = '[Request interrupted by user for tool use]';

async function play(ctx) {
  const agent = ctx.id('toolu');
  const agentId = `a${ctx.id('agent').replace(/\W/g, '').slice(-15)}`;
  const sub = (blocks, stop) => ctx.answer(blocks, stop, agent);
  /* Sends the result of the subagent's call `toolId` as the program does, with `extra` merged into the message. */
  const subResult = (toolId, content, isError, extra = {}) => {
    const message = { role: 'user', content: [{ type: 'tool_result', tool_use_id: toolId, content, is_error: isError }] };
    ctx.out({ type: 'user', message, parent_tool_use_id: agent, ...ctx.base(), ...extra });
  };
  ctx.answer([{ type: 'text', text: RUN.opening }, { type: 'tool_use', id: agent, name: 'Agent', input: RUN.agent }], 'tool_use');

  const read = ctx.id('toolu');
  const notes = path.join(ctx.cwd, RUN.read);
  sub([{ type: 'tool_use', id: read, name: 'Read', input: { file_path: notes } }], 'tool_use');
  subResult(read, `     1\t${RUN.notes}`, false, { tool_use_result: { type: 'text', file: { filePath: notes, content: RUN.notes, numLines: 1, startLine: 1, totalLines: 1 } } });

  const file = path.join(ctx.cwd, RUN.edit.file);
  const asks = [
    { name: 'Bash', input: { command: RUN.bash.command, description: RUN.bash.description }, description: RUN.bash.description },
    { name: 'Edit', input: { file_path: file, old_string: RUN.edit.old, new_string: RUN.edit.new, replace_all: false }, description: path.basename(file) },
  ];
  for (const a of asks) {
    const toolId = ctx.id('toolu');
    sub([{ type: 'tool_use', id: toolId, name: a.name, input: a.input }], 'tool_use');
    const answer = await ctx.ask({ subtype: 'can_use_tool', tool_name: a.name, display_name: a.name, input: a.input, tool_use_id: toolId, description: a.description, agent_id: agentId,
      permission_suggestions: [{ type: 'setMode', mode: 'acceptEdits', destination: 'session' }] });
    if (process.env.CLAUDE_STAND_IN_LOG) fs.appendFileSync(process.env.CLAUDE_STAND_IN_LOG, `${JSON.stringify({ pid: process.pid, answered: answer })}\n`);
    if (answer && answer.behavior === 'allow') { subResult(toolId, 'Done.', false); continue; }
    const refused = { tool_use_result: 'User rejected tool use', tool_result_meta: [{ id: toolId, non_execution_kind: 'user-rejected', call_ended: 'refused' }] };
    if (answer && answer.interrupt === true) {
      subResult(toolId, DECLINE, true, refused);
      ctx.out({ type: 'user', message: { role: 'user', content: [{ type: 'tool_result', tool_use_id: agent, content: INTERRUPT, is_error: true }] }, parent_tool_use_id: null, ...ctx.base() });
      ctx.out({ type: 'user', message: { role: 'user', content: [{ type: 'text', text: INTERRUPT }] }, parent_tool_use_id: null, ...ctx.base() });
      ctx.end('', { subtype: 'error_during_execution', is_error: true, stop_reason: 'tool_use', terminal_reason: 'aborted_tools' });
      return;
    }
    subResult(toolId, String((answer && answer.message) || DECLINE), true, refused);
    sub([{ type: 'text', text: RUN.after }], 'tool_use');
  }
  sub([{ type: 'text', text: RUN.report }], 'end_turn');
  ctx.result(agent, [{ type: 'text', text: RUN.report }, { type: 'text', text: `agentId: ${agentId}\n<usage>total_tokens: 900\ntool_uses: 3\nduration_ms: 900</usage>` }],
    { status: 'completed', prompt: RUN.agent.prompt, agentId, content: [{ type: 'text', text: RUN.report }], totalDurationMs: 900, totalTokens: 900, totalToolUseCount: 3 });
  ctx.answer([{ type: 'text', text: RUN.closing }], 'end_turn');
  ctx.end(RUN.closing, { num_turns: 2 });
}

module.exports = { play, RUN };
