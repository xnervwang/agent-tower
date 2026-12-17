// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * A turn of the stand-in claude program (../claude-stand-in.js) for `[turn:claude-map-look]`, for the window test of
 * the agent map's pill, rows and a subagent's details as the Claude Code panel's new look draws them
 * (lib/claude-map-look.js): the model calls Agent with run_in_background, whose subagent runs Bash, then ToolSearch,
 * which fails, then SubagentHandback, and ends with a report of two paragraphs that its task's notice carries; then the
 * model starts a Monitor that runs a script and a command with Bash's run_in_background, and ends its turn while both
 * run. They end
 * once the step opens the gate RUN.end (t7-bg-kit.js). The messages are what Claude Code 2.1.347 sends, as
 * src/engines/claude/mapper.js and background.js read them. The ids and words are made up.
 */
const fs = require('fs');
const kit = require('./t7-bg-kit');

const RUN = Object.freeze({
  agent: Object.freeze({ description: 'List expense files', prompt: 'List the files here, then report their names.', type: 'general-purpose',
    report: 'The folder holds README.md and expenses.csv.\n\nREADME.md describes the expense tracker.' }),
  steps: Object.freeze({
    bash: Object.freeze({ command: 'ls', description: 'List files in the folder' }),
    search: Object.freeze({ query: 'select:Read' }),
    handback: Object.freeze({ report: 'The folder holds README.md and expenses.csv.' }),
  }),
  watch: Object.freeze({ command: 'tail -f app.log', description: 'Watch the app log', timeout_ms: 300000 }),
  watchTask: 'm8k2p4q6r',
  command: Object.freeze({ command: 'sleep 900', description: 'Sleep for fifteen minutes', run_in_background: true }),
  closing: 'READY',
  end: 'map-look-end',
});

async function play(ctx) {
  const agentId = ctx.id('toolu'), bashId = ctx.id('toolu'), searchId = ctx.id('toolu'), handId = ctx.id('toolu');
  const watchId = ctx.id('toolu'), cmdId = ctx.id('toolu'), cmdTask = ctx.id('task');
  const a = RUN.agent;
  const agentTask = ctx.id('task');
  /* A result of the subagent's call `id`, which the program sends with the Agent call as its parent. */
  const inner = (id, content, isError = false) => ctx.out({ type: 'user', message: { role: 'user', content: [{ type: 'tool_result', tool_use_id: id, content, is_error: isError }] },
    parent_tool_use_id: agentId, ...ctx.base() });
  ctx.answer([{ type: 'tool_use', id: agentId, name: 'Agent', input: { description: a.description, prompt: a.prompt, subagent_type: a.type, run_in_background: true } }], 'tool_use');
  kit.sys(ctx, 'background_tasks_changed', { tasks: [{ task_id: agentTask, task_type: 'local_agent', description: a.description, start_time: Date.now() }] });
  kit.sys(ctx, 'task_started', { task_id: agentTask, tool_use_id: agentId, task_type: 'local_agent', is_backgrounded: true, description: a.description });
  ctx.result(agentId, 'Async agent launched successfully.', { isAsync: true, status: 'async_launched', agentId: agentTask, description: a.description, prompt: a.prompt });
  ctx.answer([{ type: 'tool_use', id: bashId, name: 'Bash', input: RUN.steps.bash }], 'tool_use', agentId);
  inner(bashId, 'README.md\nexpenses.csv');
  ctx.answer([{ type: 'tool_use', id: searchId, name: 'ToolSearch', input: RUN.steps.search }], 'tool_use', agentId);
  inner(searchId, '<tool_use_error>No tool matched the query.</tool_use_error>', true);
  ctx.answer([{ type: 'tool_use', id: handId, name: 'SubagentHandback', input: RUN.steps.handback }], 'tool_use', agentId);
  inner(handId, 'Report delivered.');
  ctx.answer([{ type: 'text', text: a.report }], 'end_turn', agentId);
  kit.sys(ctx, 'task_notification', { task_id: agentTask, tool_use_id: agentId, status: 'completed', summary: a.report });
  kit.sys(ctx, 'background_tasks_changed', { tasks: [] });

  const file = kit.fileOf(`${RUN.watchTask}.output`);
  fs.writeFileSync(file, 'line 1\n');
  const watch = { taskId: RUN.watchTask, toolId: watchId, description: RUN.watch.description };
  ctx.answer([{ type: 'tool_use', id: watchId, name: 'Monitor', input: RUN.watch }], 'tool_use');
  kit.started(ctx, watch);
  ctx.result(watchId, `Monitor started (task ${RUN.watchTask}, expires in 5m unless the source ends first). You will be notified on each event.`,
    { taskId: RUN.watchTask, timeoutMs: RUN.watch.timeout_ms, persistent: false, backgroundOutputPath: file });

  ctx.answer([{ type: 'tool_use', id: cmdId, name: 'Bash', input: RUN.command }], 'tool_use');
  kit.started(ctx, { taskId: cmdTask, toolId: cmdId, description: RUN.command.description });
  kit.backgroundResult(ctx, cmdId, cmdTask, kit.fileOf(`${cmdTask}.output`));
  ctx.answer([{ type: 'text', text: RUN.closing }], 'end_turn');
  ctx.end(RUN.closing);
  kit.endAt(ctx, RUN.end, { ...watch, file });
  kit.endAt(ctx, RUN.end, { taskId: cmdTask, toolId: cmdId, description: RUN.command.description });
}

module.exports = { play, RUN };
