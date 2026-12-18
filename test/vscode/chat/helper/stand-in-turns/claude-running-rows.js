// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * A turn of the stand-in claude program (../claude-stand-in.js) for `[turn:claude-running-rows]`, used by the window
 * test of a background command's row, a subagent's call row and a background task's end on a Claude Code page
 * (lib/claude-running-rows.js). The model runs a command in the background with Bash's run_in_background, then starts a
 * subagent in the foreground with Agent, whose input names the subagent's type, one of Claude Code's own (Explore),
 * before its description. The subagent's latest step is a Bash call, which runs until the window step opens the gate
 * RUN.agentEnd: then it answers, the Agent call gets its result and the turn ends. Once the step opens the gate
 * RUN.commandEnd the command's task ends, and the program begins a turn of its own for it, as it does once no turn is
 * running. The messages are what Claude Code 2.1.346 sends about them, as src/engines/claude/background.js and
 * mapper.js read them; the ids and words are made up.
 */
const fs = require('fs');
const kit = require('./t7-bg-kit');
const { VERSION } = require('../claude-stand-in');

const RUN = Object.freeze({
  opening: 'I will sleep in the background and count the files with a subagent.',
  command: Object.freeze({ command: 'sleep 900', description: 'Sleep in background for fifteen minutes', run_in_background: true }),
  agent: Object.freeze({ subagent_type: 'Explore', description: 'Count expense files', prompt: 'Count the files under expenses, then say how many.' }),
  step: Object.freeze({ command: 'sleep 60', description: 'Sleep for 60 seconds' }),
  report: 'There are 3 files.',
  closing: 'The subagent counted 3 files.',
  noted: 'The background sleep finished.',
  agentEnd: 'running-rows-agent-end',
  commandEnd: 'running-rows-command-end',
});

async function play(ctx) {
  const bashId = ctx.id('toolu'), taskId = ctx.id('task'), agentId = ctx.id('toolu'), stepId = ctx.id('toolu');
  const file = kit.fileOf(`${taskId}.output`);
  fs.writeFileSync(file, '');
  ctx.answer([{ type: 'text', text: RUN.opening }, { type: 'tool_use', id: bashId, name: 'Bash', input: RUN.command }], 'tool_use');
  kit.started(ctx, { taskId, toolId: bashId, description: RUN.command.description });
  kit.backgroundResult(ctx, bashId, taskId, file);
  ctx.answer([{ type: 'tool_use', id: agentId, name: 'Agent', input: RUN.agent }], 'tool_use');
  ctx.answer([{ type: 'tool_use', id: stepId, name: 'Bash', input: RUN.step }], 'tool_use', agentId);
  kit.gate(RUN.commandEnd).then((words) => {
    if (words === null) return;
    kit.ended(ctx, { taskId, toolId: bashId, description: RUN.command.description, file });
    ctx.out({ type: 'system', subtype: 'init', model: ctx.model, permissionMode: 'default', tools: ['Bash', 'Read', 'Agent'], cwd: ctx.cwd, claude_code_version: VERSION, ...ctx.base() });
    ctx.answer([{ type: 'text', text: RUN.noted }], 'end_turn');
    ctx.end(RUN.noted);
  });
  if ((await kit.gate(RUN.agentEnd)) === null) return;
  ctx.out({ type: 'user', message: { role: 'user', content: [{ type: 'tool_result', tool_use_id: stepId, content: '', is_error: false }] }, parent_tool_use_id: agentId, ...ctx.base() });
  ctx.answer([{ type: 'text', text: RUN.report }], 'end_turn', agentId);
  ctx.result(agentId, [{ type: 'text', text: RUN.report }], { status: 'completed', prompt: RUN.agent.prompt, content: [{ type: 'text', text: RUN.report }] });
  ctx.answer([{ type: 'text', text: RUN.closing }], 'end_turn');
  ctx.end(RUN.closing);
}

module.exports = { play, RUN };
