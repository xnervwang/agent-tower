// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * A Claude Code conversation, opened again, in which commands and a subagent ran in the background and ended
 * (src/engines/claude/history.js; chat/src/ui/view-model.js), its records shaped as Claude Code 2.1.351 writes them,
 * with made-up ids: three commands and a subagent started in one answer; the notices of the first command's end
 * (completed), of the second's (failed with exit code 1) and of the subagent's (its report, and what it used: 3095 ms),
 * each in a turn the program began on its own; the third command the app stopped, which leaves only a queued notice.
 * As the Claude Code panel draws it:
 *   - each notice is drawn as its end line only, and the subagent's report is not a message;
 *   - the subagent's row shows the run time the program reports (the notice's <duration_ms>), not the time from its
 *     call to its notice, nor that of its own transcript;
 *   - the command whose end the transcript does not record is marked with an unknown end (`endUnknown` on its result
 *     event), and no event says it ended; the others end as their notices say.
 */
const fs = require('fs');
const path = require('path');

module.exports = async ({ eq, tmp, root }) => {
  const H = require(path.join(root, 'src', 'engines', 'claude', 'history.js'));
  const V = require(path.join(root, 'chat', 'src', 'ui', 'view-model.js'));
  const SID = '4b3a2f1e-0d9c-4b8a-9e7f-6d5c4b3a2f1e';
  const AGENT_ID = 'a9e8d7c6b5a493827';
  const T0 = Date.parse('2026-12-19T09:00:00.000Z');
  const at = (s) => new Date(T0 + s * 1000).toISOString();
  const dir = tmp('bg-reopen');
  const U = { input_tokens: 4, output_tokens: 40, cache_read_input_tokens: 19000, cache_creation_input_tokens: 400 };
  let n = 0;
  let parent = null;
  const rec = (s, o) => { const uuid = `${String(++n).padStart(8, '0')}-2c2c-4d2d-8e2e-${String(n).padStart(12, '0')}`; const r = { parentUuid: parent, isSidechain: false, cwd: '/w', sessionId: SID, version: '2.1.351', ...o, uuid, timestamp: at(s) }; parent = uuid; return JSON.stringify(r); };
  const said = (s, msg, content, stop) => rec(s, { type: 'assistant', message: { id: msg, role: 'assistant', model: 'claude-fake-1', content, usage: U, stop_reason: stop } });
  const result = (s, id, content, account) => rec(s, { type: 'user', message: { role: 'user', content: [{ tool_use_id: id, type: 'tool_result', content }] }, toolUseResult: account });
  const notice = (s, run, text) => rec(s, { type: 'user', message: { role: 'user', content: text }, origin: { kind: 'task-notification', producer: 'session-task', runId: run },
    promptSource: 'system', rowSource: 'recorded', turnOrigin: 'task_notification' });
  const block = (task, tool, status, summary, more = []) => ['<task-notification>', `<task-id>${task}</task-id>`, `<tool-use-id>${tool}</tool-use-id>`,
    `<output-file>/nowhere/${task}.output</output-file>`, `<status>${status}</status>`, `<summary>${summary}</summary>`, ...more, '</task-notification>'].join('\n');
  const commands = [['tb1', 'bt1', 'Build the docs'], ['tb2', 'bt2', 'Check the links'], ['tb3', 'bt3', 'Watch the logs']];
  const lines = [rec(0, { type: 'user', message: { role: 'user', content: [{ type: 'text', text: 'Run them in the background.' }] }, promptSource: 'sdk' })];
  commands.forEach(([id, task, desc], i) => {
    lines.push(said(1 + i, 'msg_calls', [{ type: 'tool_use', id, name: 'Bash', input: { command: 'true', description: desc, run_in_background: true } }], 'tool_use'));
    lines.push(result(1.5 + i, id, `Command running in background with ID: ${task}. Output is being written to: /nowhere/${task}.output`,
      { stdout: '', stderr: '', interrupted: false, isImage: false, noOutputExpected: false, backgroundTaskId: task, backgroundOutputPath: `/nowhere/${task}.output` }));
  });
  lines.push(said(4, 'msg_calls', [{ type: 'tool_use', id: 'ta4', name: 'Agent', input: { subagent_type: 'general-purpose', description: 'Count the files', prompt: 'Count the files.', run_in_background: true } }], 'tool_use'));
  lines.push(result(4.5, 'ta4', [{ type: 'text', text: `Async agent launched successfully. (This tool result is internal metadata.)\nagentId: ${AGENT_ID} (internal ID)\nThe agent is working in the background.` }],
    { isAsync: true, status: 'async_launched', agentId: AGENT_ID, description: 'Count the files', prompt: 'Count the files.' }));
  lines.push(said(5, 'msg_started', [{ type: 'text', text: 'Started all four.' }], 'end_turn'));
  lines.push(notice(6, 'run-1', block('bt1', 'tb1', 'completed', 'Background command "Build the docs" completed (exit code 0)')));
  lines.push(said(7, 'msg_a1', [{ type: 'text', text: 'The docs build finished.' }], 'end_turn'));
  lines.push(notice(8, 'run-2', block('bt2', 'tb2', 'failed', 'Background command "Check the links" failed with exit code 1')));
  lines.push(said(9, 'msg_a2', [{ type: 'text', text: 'The link check failed.' }], 'end_turn'));
  lines.push(notice(29, 'run-4', block(AGENT_ID, 'ta4', 'completed', 'Agent "Count the files" finished', ['<result>There are 2 files.</result>',
    '<usage><subagent_tokens>10642</subagent_tokens><tool_uses>1</tool_uses><duration_ms>3095</duration_ms></usage>'])));
  lines.push(said(30, 'msg_a3', [{ type: 'text', text: 'The file count is 2.' }], 'end_turn'));
  lines.push(JSON.stringify({ type: 'queue-operation', operation: 'enqueue', timestamp: at(30.5), sessionId: SID, stoppedTaskId: 'bt3',
    content: block('bt3', 'tb3', 'killed', 'Task "Watch the logs" was stopped by the user or by the app connected to this session') }));
  const file = path.join(dir, `${SID}.jsonl`);
  fs.writeFileSync(file, `${lines.join('\n')}\n`);
  /* The subagent's own transcript, 8 s long. */
  const sub = path.join(dir, SID, 'subagents');
  fs.mkdirSync(sub, { recursive: true });
  let sp = null;
  let m = 0;
  const srec = (s, o) => { const uuid = `${String(++m).padStart(8, '0')}-3d3d-4e3e-8f3f-${String(m).padStart(12, '0')}`; const r = { parentUuid: sp, isSidechain: true, agentId: AGENT_ID, cwd: '/w', sessionId: SID, ...o, uuid, timestamp: at(s) }; sp = uuid; return JSON.stringify(r); };
  fs.writeFileSync(path.join(sub, `agent-${AGENT_ID}.jsonl`), `${[srec(4.6, { type: 'user', message: { role: 'user', content: 'Count the files.' } }),
    srec(12.6, { type: 'assistant', message: { id: 'msg_sub', role: 'assistant', model: 'claude-fake-1', content: [{ type: 'text', text: 'There are 2 files.' }], usage: U, stop_reason: 'end_turn' } })].join('\n')}\n`);
  fs.writeFileSync(path.join(sub, `agent-${AGENT_ID}.meta.json`), JSON.stringify({ agentType: 'general-purpose', description: 'Count the files', toolUseId: 'ta4', requestShape: 'background', finished: true }));

  const evs = await H.historyOf(file);
  const end = evs.filter((e) => e.type === 'subagent' && e.childId === 'ta4' && !e.event && e.status !== 'running').pop() || {};
  eq([end.status, end.progress], ['done', { durationMs: 3095 }], 'the subagent\'s end carries the run time the program reports, the <duration_ms> of its notice');
  eq(evs.filter((e) => e.type === 'toolResult' && commands.some(([id]) => id === e.id)).map((e) => [e.id, e.endUnknown === true]), [['tb1', false], ['tb2', false], ['tb3', true]],
    'the command with no recorded end has its result marked endUnknown, and the others do not');
  eq(evs.filter((e) => e.type === 'background' && e.status !== 'running').map((e) => [e.id, e.outcome]), [['tb1', 'completed'], ['tb2', 'failed']],
    'the others end as their notices say, and no event says that one ended');

  const s = V.reduceAll([{ type: 'ui.agent', engine: 'claude' }, ...evs], null, () => T0 + 60000);
  const items = s.items.filter((it) => !it.hidden);
  eq(items.filter((it) => it.origin === 'task-notification').map((it) => [it.kind, it.task ? `${it.task.kind} ${it.task.name} ${it.task.end}` : it.text]),
    [['notice', 'Command Build the docs Finished'], ['notice', 'Command Check the links Exit code 1'], ['notice', 'Agent Count the files Finished']],
    'each notice is drawn as its end line only, as the Claude Code panel draws a conversation it read from its transcript');
  eq(items.filter((it) => it.kind === 'user' && it.sender).length, 0, 'the subagent\'s report is not a message');
  const tools = (id) => items.find((it) => it.kind === 'tool' && it.toolId === id) || {};
  eq(commands.map(([id]) => tools(id).backgroundOutcome || ''), ['completed', 'failed', 'unknown'], 'its row\'s command ended as its notice says, or with an unknown end');
  const view = V.toView(s);
  const row = view.items.find((it) => it.kind === 'tool' && it.toolId === 'ta4') || {};
  eq(row.child && row.child.tookMs, 3095, 'the subagent\'s row says it ran 3095 ms, not the 25 s from its call to its notice nor the 8 s of its own transcript');
};
