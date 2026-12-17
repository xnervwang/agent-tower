// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * A turn of the stand-in claude program (../claude-stand-in.js) for `[turn:claude-map-run]`, for the window test of the
 * Agent map's marks and colours (lib/claude-map-layout.js): the model starts a subagent in the background with Agent's
 * run_in_background and ends its turn while the subagent works; the subagent runs a Bash call, which is its latest
 * step, until the step opens the gate RUN.end (t7-bg-kit.js), when it hands back its report and its task ends. The
 * messages are what Claude Code 2.1.346 sends about a background subagent, as src/engines/claude/background.js reads
 * them. The ids and words are made up.
 */
const kit = require('./t7-bg-kit');

const RUN = Object.freeze({
  opening: 'I will start a subagent in the background to check the nap.',
  description: 'Nap check',
  prompt: 'Sleep for a while, then say you are done.',
  launched: 'Async agent launched successfully.',
  closing: 'The subagent goes on in the background.',
  step: Object.freeze({ command: 'sleep 240', description: 'Sleep for 240 seconds' }),
  report: 'Done napping.',
  end: 'map-run-end',
});

async function play(ctx) {
  const agentId = ctx.id('toolu'), taskId = ctx.id('task'), bashId = ctx.id('toolu');
  const task = { task_id: taskId, task_type: 'local_agent', description: RUN.description, start_time: Date.now() };
  ctx.answer([{ type: 'text', text: RUN.opening },
    { type: 'tool_use', id: agentId, name: 'Agent', input: { description: RUN.description, prompt: RUN.prompt, subagent_type: 'general-purpose', run_in_background: true } }], 'tool_use');
  kit.sys(ctx, 'background_tasks_changed', { tasks: [task] });
  kit.sys(ctx, 'task_started', { task_id: taskId, tool_use_id: agentId, task_type: 'local_agent', is_backgrounded: true, description: RUN.description });
  ctx.result(agentId, RUN.launched, { isAsync: true, status: 'async_launched', agentId: taskId, description: RUN.description, prompt: RUN.prompt });
  ctx.answer([{ type: 'text', text: RUN.closing }], 'end_turn');
  ctx.end(RUN.closing);

  ctx.answer([{ type: 'tool_use', id: bashId, name: 'Bash', input: RUN.step }], 'tool_use', agentId);
  kit.gate(RUN.end).then((words) => {
    if (words === null) return;
    ctx.answer([{ type: 'text', text: RUN.report }], 'end_turn', agentId);
    kit.sys(ctx, 'task_notification', { task_id: taskId, tool_use_id: agentId, status: 'completed', summary: RUN.report });
    kit.sys(ctx, 'background_tasks_changed', { tasks: [] });
  });
}

module.exports = { play, RUN };
