// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * A turn of the stand-in claude program (../claude-stand-in.js), `[turn:claude-own-rows]`, used by the window test of
 * the rows Claude Code's panel gives its own labels (lib/claude-own-rows.js). It answers LINES.done, then writes into
 * the transcript, after its own records and as Claude Code keeps them:
 *   - a /cost typed in a message, its figures on two lines, and a /model with the model it set;
 *   - a turn with a todo list, an MCP call that returns JSON, two wake-ups (one result gives the time, the other does
 *     not), a recurring job, and a command auto mode refused;
 *   - a turn whose command was stopped while it ran;
 *   - a turn that starts a command in the background and stops it with TaskStop;
 *   - a message a UserPromptSubmit hook blocked;
 *   - a turn that starts a subagent in the background; an hour later the program reports that the subagent had not
 *     finished before the session ended.
 * These turns show up when the conversation is redrawn from its transcript. All words and ids are made up.
 */
const LINES = Object.freeze({
  done: 'Noted.',
  cost: 'Total cost:            $0.42\nTotal duration (API):  1m 3s',
  model: 'claude-sonnet-5-5',
  plan: 'Plan the loader work and keep an eye on the slow test.',
  todos: Object.freeze([{ content: 'Read the saved index', status: 'completed', activeForm: 'Reading the saved index' },
    { content: 'Update one entry on save', status: 'pending', activeForm: 'Updating one entry on save' }]),
  mcpTool: 'mcp__notes_db__lookup',
  mcpResult: '{"version": 3, "entries": 12}',
  mcpListTool: 'mcp__notes_db__list',
  mcpRecords: Object.freeze([
    { id: 1, title: 'Fix the loader', state: 'open' }, { id: 2, title: 'Cache the index', state: 'closed' },
    { id: 3, title: 'Save one entry', state: 'open' }, { id: 4, title: 'Drop the old notes', state: 'open' },
    { id: 5, title: 'Read the saved index', state: 'closed' }, { id: 6, title: 'Write the migration note', state: 'open' }]),
  wakeReason: 'waiting for the slow test',
  wakePrompt: 'Check whether the slow test finished.',
  wakeAt: '09:13',
  wakeOther: 'Wake-up scheduled in 600 seconds.',
  cronPrompt: 'Summarise yesterday\'s notes.',
  cronWhen: 'Every day at 9:00 AM',
  blockedCommand: 'curl -X POST https://example.com/deploy',
  blockedReason: 'deploying is outside what the task asked for.',
  planned: 'The plan is in place.',
  stopAsk: 'Run the loader test.',
  stopCommand: 'npm test -- loader',
  slowAsk: 'Start the slow test in the background, then stop it.',
  slowCommand: 'npm test -- slow',
  slowTitle: 'Run the slow test',
  slowTask: 'bgslow7',
  slowSaid: 'Started the slow test and stopped it again.',
  blockedPrompt: 'what is the wifi password in notes/home.md',
  hookReason: 'prompts that name a password are not sent',
  bgAsk: 'Check the save path with a helper agent in the background.',
  bgTitle: 'Check save path',
  bgSaid: 'The helper is running in the background.',
});

const BLOCKED = `Permission for this action was denied by the Claude Code auto mode classifier. Reason: ${LINES.blockedReason} If you have other tasks that don't depend on this action, continue working on those.`;
const STOPPED = 'The user doesn\'t want to proceed with this tool use. The tool use was rejected (eg. if it was a file edit, the new_string was NOT written to the file). STOP what you are doing and wait for the user to tell you how to proceed. Note: this call was stopped while running.';

function play(ctx) {
  ctx.answer([{ type: 'text', text: LINES.done }], 'end_turn');
  ctx.end(LINES.done);
  const t0 = Date.now() + 2000;
  let n = 0;
  const at = (s) => new Date(t0 + s * 1000).toISOString();
  const next = () => at(++n);
  const user = (content, more = {}) => ctx.keep({ type: 'user', message: { role: 'user', content }, timestamp: next(), ...more });
  const said = (content, stop = 'end_turn') => ctx.keep({ type: 'assistant', timestamp: next(), message: { model: ctx.model, id: ctx.id('msg'), type: 'message', role: 'assistant',
    content, stop_reason: stop, stop_sequence: null, usage: ctx.usage } });
  const call = (name, input) => { const id = ctx.id('toolu'); said([{ type: 'tool_use', id, name, input }], 'tool_use'); return id; };
  const result = (id, content, { error = false, account, more = {} } = {}) => user([{ type: 'tool_result', tool_use_id: id, content, is_error: error }],
    { ...(account !== undefined ? { toolUseResult: account } : {}), ...more });

  /* A /cost and a /model typed as messages, each followed by a record of what the program printed. */
  user('<command-name>/cost</command-name>\n            <command-message>cost</command-message>\n            <command-args></command-args>');
  user(`<local-command-stdout>${LINES.cost}</local-command-stdout>`);
  user('<command-name>/model</command-name>\n            <command-message>model</command-message>\n            <command-args>sonnet</command-args>');
  user(`<local-command-stdout>Set model to ${LINES.model}</local-command-stdout>`);

  /* A turn of calls that Claude Code's panel gives its own labels. */
  user(LINES.plan);
  const todo = call('TodoWrite', { todos: LINES.todos });
  result(todo, 'Todos have been modified successfully.', { account: { oldTodos: [], newTodos: LINES.todos } });
  const mcp = call(LINES.mcpTool, { key: 'index' });
  result(mcp, [{ type: 'text', text: LINES.mcpResult }]);
  const list = call(LINES.mcpListTool, { folder: 'notes' });
  result(list, [{ type: 'text', text: JSON.stringify({ items: LINES.mcpRecords, total: LINES.mcpRecords.length }, null, 2) }]);
  const wake = call('ScheduleWakeup', { delaySeconds: 600, prompt: LINES.wakePrompt, reason: LINES.wakeReason });
  result(wake, `Next wakeup scheduled for ${LINES.wakeAt}:00 (in 600s).`);
  const wake2 = call('ScheduleWakeup', { delaySeconds: 600, prompt: LINES.wakePrompt, reason: LINES.wakeReason });
  result(wake2, LINES.wakeOther);
  const cron = call('CronCreate', { cron: '0 9 * * *', prompt: LINES.cronPrompt, recurring: true });
  result(cron, `Scheduled recurring job c7f3 (${LINES.cronWhen}). Session-only (not written to disk, dies when Claude exits). Auto-expires after 7 days. Use CronDelete to cancel sooner.`);
  const blocked = call('Bash', { command: LINES.blockedCommand, description: 'Deploy' });
  result(blocked, BLOCKED, { error: true, account: `Error: ${BLOCKED}`, more: { toolDenialKind: 'automode-blocked' } });
  said([{ type: 'text', text: LINES.planned }]);

  /* A command stopped while it ran. */
  user(LINES.stopAsk);
  const halted = call('Bash', { command: LINES.stopCommand, description: 'Run the loader test' });
  result(halted, STOPPED, { error: true, account: 'User rejected tool use' });
  user('[Request interrupted by user for tool use]');

  /* A command started in the background and stopped with TaskStop. */
  user(LINES.slowAsk);
  const slow = call('Bash', { command: LINES.slowCommand, description: LINES.slowTitle, run_in_background: true });
  result(slow, `Command running in background with ID: ${LINES.slowTask}. Output is being written to: /tmp/stand-in/${LINES.slowTask}.output`,
    { account: { stdout: '', stderr: '', interrupted: false, isImage: false, backgroundTaskId: LINES.slowTask } });
  const stop = call('TaskStop', { task_id: LINES.slowTask });
  const stopped = JSON.stringify({ message: `Successfully stopped task: ${LINES.slowTask} (${LINES.slowCommand})`, task_id: LINES.slowTask, task_type: 'local_bash' });
  result(stop, stopped, { account: JSON.parse(stopped) });
  said([{ type: 'text', text: LINES.slowSaid }]);

  /* A message a UserPromptSubmit hook blocked: the program keeps no user record for it, only a warning line. */
  ctx.keep({ type: 'system', subtype: 'informational', timestamp: next(), level: 'warning', isMeta: false,
    content: `UserPromptSubmit operation blocked by hook:\n- [python3 check-prompt.py]: ${LINES.hookReason}\n\n\nOriginal prompt: ${LINES.blockedPrompt}`,
    promptSubmitEnding: { ending: { kind: 'blocked_by_hook', reason: `- [python3 check-prompt.py]: ${LINES.hookReason}` }, promptKept: false } });

  /* A subagent started in the background; an hour later the program reports it as not finished. */
  user(LINES.bgAsk);
  const agent = call('Agent', { description: LINES.bgTitle, prompt: 'Read notes/save.js.', subagent_type: 'general-purpose', run_in_background: true });
  result(agent, 'Async agent launched successfully.\nagentId: a9f8e7 (internal ID)', { account: { status: 'async_launched', agentId: 'a9f8e7', isAsync: true, description: LINES.bgTitle } });
  said([{ type: 'text', text: LINES.bgSaid }]);
  ctx.keep({ type: 'user', timestamp: at(n + 3600), origin: { kind: 'task-notification' }, message: { role: 'user', content: `<task-notification>\n<task-id>a9f8e7</task-id>\n<tool-use-id>${agent}</tool-use-id>\n<status>stopped</status>\n<summary>Background agent "${LINES.bgTitle}" didn't finish before the previous session ended</summary>\n<note>No completion record was found for it in the previous session.</note>\n</task-notification>` } });
}

module.exports = { play, LINES, BLOCKED };
