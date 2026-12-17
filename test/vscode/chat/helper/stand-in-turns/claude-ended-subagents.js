// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * A turn of the stand-in claude program (../claude-stand-in.js) for `[turn:claude-ended-subagents]`, for the window test
 * of the agent map once a subagent the turn waited for has ended (lib/claude-ended-subagents.js): the model calls Agent
 * in the foreground, whose subagent runs a command of its own in the background (RUN.own, a task the program names the
 * subagent's: owned_by_subagent and parent_task_id), which ends before the subagent replies once and ends with its
 * tokens counted and its report of two paragraphs in its call's result; the model then runs a command in the background
 * with Bash's run_in_background, and ends its turn while the
 * command runs. The command ends once the step opens the gate RUN.end (t7-bg-kit.js). The messages are what Claude Code
 * 2.1.348 sends, as src/engines/claude/mapper.js and background.js read them: the call's result as the model reads it
 * puts the report under the hand-back frame line, each line indented two spaces, followed by the subagent's id and
 * usage. The ids and words are made up.
 */
const kit = require('./t7-bg-kit');

const RUN = Object.freeze({
  agent: Object.freeze({ description: 'List expense files', prompt: 'Run ls in the current folder and reply with the file names.', type: 'general-purpose',
    reply: 'The folder holds README.md.', report: 'The folder holds one file, README.md.\n\nNo expense files are there.', tokens: 13700, id: 'b4e2c3d5f6a7b8091' }),
  command: Object.freeze({ command: 'sleep 900', description: 'Wait in the background', run_in_background: true }),
  own: Object.freeze({ command: 'sleep 1; ls', description: 'List the folder after a pause', run_in_background: true }),
  closing: 'READY',
  end: 'ended-subagents-end',
});

async function play(ctx) {
  const agentId = ctx.id('toolu'), bashId = ctx.id('toolu'), taskId = ctx.id('task');
  const a = RUN.agent;
  ctx.answer([{ type: 'tool_use', id: agentId, name: 'Agent', input: { description: a.description, prompt: a.prompt, subagent_type: a.type } }], 'tool_use');
  /* The subagent's own command in the background, from its start to its end, which the program tells the subagent of. */
  const ownId = ctx.id('toolu'), ownTask = ctx.id('task'), mine = { owned_by_subagent: true, parent_task_id: a.id };
  ctx.answer([{ type: 'tool_use', id: ownId, name: 'Bash', input: RUN.own }], 'tool_use', agentId);
  kit.sys(ctx, 'background_tasks_changed', { tasks: [{ task_id: ownTask, task_type: 'local_bash', description: RUN.own.description, start_time: Date.now(), parent_task_id: a.id }] });
  kit.sys(ctx, 'task_started', { task_id: ownTask, tool_use_id: ownId, description: RUN.own.description, is_backgrounded: true, task_type: 'local_bash', ...mine });
  ctx.out({ type: 'user', message: { role: 'user', content: [{ type: 'tool_result', tool_use_id: ownId, content: `Command running in background with ID: ${ownTask}.` }] },
    parent_tool_use_id: agentId, ...ctx.base(), tool_use_result: { stdout: '', stderr: '', interrupted: false, isImage: false, backgroundTaskId: ownTask } });
  kit.sys(ctx, 'task_updated', { task_id: ownTask, patch: { status: 'completed', end_time: Date.now() } });
  kit.sys(ctx, 'task_notification', { task_id: ownTask, tool_use_id: ownId, status: 'completed', summary: `Background command "${RUN.own.description}" completed (exit code 0)`, owned_by_subagent: true });
  kit.sys(ctx, 'background_tasks_changed', { tasks: [] });
  ctx.answer([{ type: 'text', text: a.reply }], 'end_turn', agentId);
  const framed = `[Subagent hand-back] The text below is the final report of a subagent this session delegated to. The report follows:\n${a.report.split('\n').map((l) => `  ${l}`).join('\n')}`
    + `\nagentId: ${a.id} (use SendMessage with to: '${a.id}' to continue this agent)\n<usage>subagent_tokens: ${a.tokens}\ntool_uses: 1\nduration_ms: 1200</usage>`;
  ctx.result(agentId, [{ type: 'text', text: framed }], { status: 'completed', prompt: a.prompt, agentId: a.id, content: [{ type: 'text', text: a.report }],
    totalDurationMs: 1200, totalTokens: a.tokens, totalToolUseCount: 1 });
  ctx.answer([{ type: 'tool_use', id: bashId, name: 'Bash', input: RUN.command }], 'tool_use');
  kit.started(ctx, { taskId, toolId: bashId, description: RUN.command.description });
  kit.backgroundResult(ctx, bashId, taskId, kit.fileOf(`${taskId}.output`));
  ctx.answer([{ type: 'text', text: RUN.closing }], 'end_turn');
  ctx.end(RUN.closing);
  kit.endAt(ctx, RUN.end, { taskId, toolId: bashId, description: RUN.command.description });
}

module.exports = { play, RUN };
