// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/* A turn of the stand-in claude program (../claude-stand-in.js) for `[turn:claude-command-fold]`, for the window test of
   a long command of one line folded in its box and of a subagent's report in its details (lib/claude-command-fold.js).
   The model runs a long command of twenty prints, which prints two lines; asks to run it again, which is declined; then
   starts a subagent in the background with Agent's run_in_background, which hands back a report in markdown at once;
   and ends the turn. The messages are what Claude Code 2.1.346 sends, as src/engines/claude/mapper.js and background.js
   read them. The ids and words are made up. */
const kit = require('./t7-bg-kit');

const PRINT = (n) => `print('alpha-beta-gamma-delta-epsilon-zeta-eta-theta-iota-kappa-lambda-mu-nu-xi-omicron-pi-rho-sigma-tau-upsilon-${n}');`;
const FOLD = Object.freeze({
  command: `python3 -c "${Array.from({ length: 20 }, (_, i) => PRINT(i + 1)).join(' ')}"`,
  ran: 'Print twenty long lines',
  declined: 'Print twenty long lines again',
  printed: 'alpha-1\nalpha-2',
  agent: Object.freeze({ description: 'Report the files', prompt: 'List the files here and report them.', type: 'general-purpose',
    report: '**Two files** are here:\n\n- `a.txt`\n- `b.txt`', launched: 'Async agent launched successfully.' }),
  done: 'FOLDS DRAWN',
});
const DECLINED = "The user doesn't want to proceed with this tool use. The tool use was rejected (eg. if it was a file edit, the new_string was NOT written to the file). STOP what you are doing and wait for the user to tell you how to proceed.";

async function play(ctx) {
  const call = (name, input) => { const id = ctx.id('toolu'); ctx.answer([{ type: 'tool_use', id, name, input }], 'tool_use'); return id; };
  ctx.result(call('Bash', { command: FOLD.command, description: FOLD.ran }), FOLD.printed, { stdout: FOLD.printed, stderr: '', interrupted: false });
  const refused = call('Bash', { command: FOLD.command, description: FOLD.declined });
  /* The user declines this call. Its tool_result_meta entry records the reject decision, so the page knows the call
     never ran. */
  ctx.out({ type: 'user', message: { role: 'user', content: [{ type: 'tool_result', tool_use_id: refused, content: DECLINED, is_error: true }] },
    parent_tool_use_id: null, ...ctx.base(), tool_result_meta: [{ id: refused, non_execution_kind: 'user-rejected', permission_decision: { decision: 'reject', source: 'user_reject' } }] });
  const a = FOLD.agent;
  const taskId = ctx.id('task');
  const agentId = call('Agent', { description: a.description, prompt: a.prompt, subagent_type: a.type, run_in_background: true });
  kit.sys(ctx, 'background_tasks_changed', { tasks: [{ task_id: taskId, task_type: 'local_agent', description: a.description, start_time: Date.now() }] });
  kit.sys(ctx, 'task_started', { task_id: taskId, tool_use_id: agentId, task_type: 'local_agent', is_backgrounded: true, description: a.description });
  ctx.result(agentId, a.launched, { isAsync: true, status: 'async_launched', agentId: taskId, description: a.description, prompt: a.prompt });
  ctx.answer([{ type: 'text', text: a.report }], 'end_turn', agentId);
  kit.sys(ctx, 'task_notification', { task_id: taskId, tool_use_id: agentId, status: 'completed', summary: a.report });
  kit.sys(ctx, 'background_tasks_changed', { tasks: [] });
  ctx.answer([{ type: 'text', text: FOLD.done }], 'end_turn');
  ctx.end(FOLD.done);
}

module.exports = { play, FOLD, DECLINED };
