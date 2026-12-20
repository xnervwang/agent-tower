// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * The ends of a Claude Code conversation's subagents as Claude Code 2.1.351 gives them, with made-up ids
 * (src/engines/claude/mapper.js, subagent-data.js; chat/src/ui/view-model.js):
 *   - a subagent in the foreground the user stops alone (stop_task): its running command is declined and its Agent call
 *     ends with the program's stop line, marked interrupted; the call ends Stopped, as Claude Code's panel counts it on
 *     Focus view's folded row (stopped, not failed nor declined);
 *   - one stopped with the whole turn (interrupt): its call ends with the program's sentence for a call stopped while
 *     it ran, marked user-rejected and stopped_during_run; Stopped as well;
 *   - one in the background that finished: the notice of its end gives its usage, and its end event carries that
 *     usage's duration_ms as how long it ran; the program starts again on the notice with no message for it on its
 *     output, and the notice the engine makes of it is marked noLine, so that the page draws neither a line of its end
 *     nor its report, nor a line saying the agent started the turn, as the panel draws none while the conversation
 *     runs;
 *   - so is the notice of a background command's end, whether it completed, failed or was stopped, and a monitor's: the
 *     page draws no line of any of them while the conversation runs, as the program gives its output no message for
 *     them either;
 *   - how long a subagent has run is the duration_ms of the latest usage the program gave (a task_progress or the
 *     notice of its end), kept when a message gives none, and absent while the latest says 0
 *     (src/engines/claude/subagent-data.js `progress.durationMs`).
 */
const path = require('path');

module.exports = async ({ eq, root }) => {
  const M = require(path.join(root, 'src', 'engines', 'claude', 'mapper.js'));
  const V = require(path.join(root, 'chat', 'src', 'ui', 'view-model.js'));
  const S = '6c5b4a39-2817-4f6e-9d5c-4b3a2f1e0d9c';
  const T0 = Date.parse('2026-12-19T09:30:00.000Z');
  let clock = T0;
  let seq = 0;
  const mapper = () => M.createMapper({ now: () => clock, durable: () => [], newTurnId: () => `own-${++seq}`, claudeDir: () => '', transcript: () => '' });
  const feedAll = (m, msgs) => msgs.flatMap((x) => { clock += 50; return m.feed({ session_id: S, ...x }); });
  const sys = (subtype, f = {}) => ({ type: 'system', subtype, ...f });
  const init = sys('init', { cwd: '/work', model: 'claude-x', tools: ['Agent', 'Bash'] });
  const call = (id, name, input, parent = null) => ({ type: 'assistant', parent_tool_use_id: parent,
    message: { model: 'claude-x', id: `m-${id}`, role: 'assistant', content: [{ type: 'tool_use', id, name, input }] } });
  const say = (id, text, parent = null) => ({ type: 'assistant', parent_tool_use_id: parent, message: { model: 'claude-x', id, role: 'assistant', content: [{ type: 'text', text }] } });
  const answer = (id, content, f = {}, parent = null) => ({ type: 'user', parent_tool_use_id: parent,
    message: { role: 'user', content: [{ type: 'tool_result', tool_use_id: id, content, is_error: f.isError === true }] }, ...(f.meta ? { tool_use_result: f.meta } : {}),
    ...(f.resultMeta ? { tool_result_meta: [{ id, ...f.resultMeta }] } : {}) });
  const result = (f = {}) => ({ type: 'result', subtype: 'success', is_error: false, stop_reason: 'end_turn', num_turns: 1, total_cost_usd: 0, usage: {}, ...f });
  const DECLINED = 'The user doesn\'t want to proceed with this tool use. The tool use was rejected (eg. if it was a file edit, the new_string was NOT written to the file). STOP what you are doing and wait for the user to tell you how to proceed.';
  const STOPPED = `${DECLINED} Correction to the text above: this call was stopped while running, not refused before it ran. It may have run in part or in full, and its changes may have been written. No permission prompt was involved. Work it started elsewhere (a remote command, a background process) may still be running, so check before starting the same work again. The instruction to stop and wait still stands.`;
  const INTERRUPT = '[Request interrupted by user for tool use]';
  const AGENT = { subagent_type: 'general-purpose', description: 'Wait a minute', prompt: 'Run `sleep 60`, then reply done.', run_in_background: false };
  const started = (task, id, bg = false) => sys('task_started', { task_id: task, tool_use_id: id, description: AGENT.description, task_type: 'local_agent', is_backgrounded: bg });
  /* The outcome the engine gives when call `id` ends, and the end of the subagent's own command `cmd`. */
  const ends = (evs, id, cmd) => [
    (evs.filter((e) => (e.type === 'toolResult' || e.type === 'toolEnd') && e.id === id).pop() || {}).outcome || '',
    cmd ? (evs.filter((e) => e.type === 'subagent' && e.event && e.event.type === 'toolResult' && e.event.id === cmd).pop() || { event: {} }).event.end || '' : '',
  ];

  /* ---------- stopped alone (stop_task) ---------- */
  {
    const m = mapper();
    m.startTurn('t1');
    const evs = feedAll(m, [
      init,
      call('toolu_fake_ag1', 'Agent', AGENT),
      started('a0fakestop0001', 'toolu_fake_ag1'),
      call('toolu_fake_sl1', 'Bash', { command: 'sleep 60', description: 'Sleep a minute' }, 'toolu_fake_ag1'),
      sys('task_updated', { task_id: 'a0fakestop0001', patch: { status: 'killed', end_time: T0 + 5000 } }),
      sys('task_notification', { task_id: 'a0fakestop0001', tool_use_id: 'toolu_fake_ag1', status: 'stopped', summary: AGENT.description }),
      answer('toolu_fake_sl1', DECLINED, { isError: true, meta: 'User rejected tool use' }, 'toolu_fake_ag1'),
      answer('toolu_fake_ag1', INTERRUPT, { isError: true, meta: `Error: ${INTERRUPT}`, resultMeta: { non_execution_kind: 'interrupted', permission_decision: { decision: 'accept', source: 'config' } } }),
      say('m-after', 'It was stopped.'),
      result(),
    ]);
    eq(ends(evs, 'toolu_fake_ag1', 'toolu_fake_sl1'), ['interrupted', 'Stopped'],
      'a subagent the user stopped alone: its call ends Stopped (interrupted), and so does the command it ran');
  }

  /* ---------- stopped with the turn (interrupt) ---------- */
  {
    const m = mapper();
    m.startTurn('t1');
    const evs = feedAll(m, [
      init,
      call('toolu_fake_ag2', 'Agent', AGENT),
      started('a0fakestop0002', 'toolu_fake_ag2'),
      call('toolu_fake_sl2', 'Bash', { command: 'sleep 60', description: 'Sleep a minute' }, 'toolu_fake_ag2'),
      answer('toolu_fake_ag2', STOPPED, { isError: true, meta: 'User rejected tool use', resultMeta: { non_execution_kind: 'user-rejected', call_ended: 'stopped_during_run' } }),
      sys('task_updated', { task_id: 'a0fakestop0002', patch: { status: 'killed', end_time: T0 + 5000 } }),
      { type: 'user', parent_tool_use_id: null, message: { role: 'user', content: [{ type: 'text', text: INTERRUPT }] } },
      result({ subtype: 'error_during_execution', is_error: true, stop_reason: 'tool_use', terminal_reason: 'aborted_tools' }),
    ]);
    eq(ends(evs, 'toolu_fake_ag2')[0], 'interrupted', 'a subagent stopped with the turn: its call ends Stopped (interrupted) too');
  }

  /* ---------- finished in the background ---------- */
  const REPORT = '`ls` printed 2 entries.';
  const bg = (m) => feedAll(m, [
    init,
    call('toolu_fake_ag3', 'Agent', { ...AGENT, description: 'Count the files', run_in_background: true }),
    sys('background_tasks_changed', { tasks: [{ task_id: 'a0fakebg000003', task_type: 'local_agent', description: 'Count the files' }] }),
    started('a0fakebg000003', 'toolu_fake_ag3', true),
    answer('toolu_fake_ag3', [{ type: 'text', text: 'Async agent launched successfully.' }], { meta: { isAsync: true, status: 'async_launched', agentId: 'a0fakebg000003' } }),
    say('m-started', 'started'),
    result(),
    call('toolu_fake_ls3', 'Bash', { command: 'ls', description: 'List the files' }, 'toolu_fake_ag3'),
    sys('task_progress', { task_id: 'a0fakebg000003', tool_use_id: 'toolu_fake_ag3', description: 'Running List the files', last_tool_name: 'Bash', usage: { total_tokens: 9900, tool_uses: 1, duration_ms: 1500 } }),
    answer('toolu_fake_ls3', 'README.md\nnotes.txt', {}, 'toolu_fake_ag3'),
    say('m-report', REPORT, 'toolu_fake_ag3'),
    sys('task_updated', { task_id: 'a0fakebg000003', patch: { status: 'completed', end_time: T0 + 4000 } }),
    sys('task_notification', { task_id: 'a0fakebg000003', tool_use_id: 'toolu_fake_ag3', status: 'completed', summary: REPORT, summary_is_report: true,
      usage: { total_tokens: 10600, tool_uses: 1, duration_ms: 3087 } }),
    sys('background_tasks_changed', { tasks: [] }),
    init,
    say('m-taken', 'The background agent has finished.'),
    result(),
  ]);
  {
    const m = mapper();
    m.startTurn('t1');
    const evs = bg(m);
    const done = evs.filter((e) => e.type === 'subagent' && e.childId === 'toolu_fake_ag3' && e.status === 'done' && !e.event).pop() || {};
    eq((done.progress || {}).durationMs, 3087, 'its end carries the notice\'s duration_ms as how long the program says it ran');
    const notices = evs.filter((e) => e.type === 'userMessage' && e.origin === 'task-notification');
    eq(notices.map((e) => e.noLine === true), [true], 'the notice the engine makes of its end is marked noLine');
    let s = V.initialState();
    for (const ev of [{ type: 'userMessage', text: 'Count the files in the background.', at: T0 }, ...evs]) s = V.reduce(s, ev, T0);
    const second = s.items.filter((it) => it.turn && it.turn !== s.items.find((x) => x.kind === 'user').turn && !it.hidden);
    eq(second.filter((it) => it.kind === 'notice' || it.kind === 'user').map((it) => it.text), [],
      'the turn the program starts on it has no line of the subagent\'s end, no report and no line saying the agent started it');
    eq(second.filter((it) => it.kind === 'text').map((it) => it.text), ['The background agent has finished.'], 'only the model\'s answer');
    const row = s.items.find((it) => it.kind === 'tool' && it.toolId === 'toolu_fake_ag3');
    eq([row.child.status, row.child.tookMs], ['done', 3087], 'the page\'s subagent took as long as its program says');
  }

  /* ---------- how long it ran, from the program's usage ---------- */
  {
    const D = require(path.join(root, 'src', 'engines', 'claude', 'subagent-data.js'));
    const data = D.createSubagentData();
    const took = () => (data.fields('toolu_fake_ag5').progress || {}).durationMs;
    data.see(call('toolu_fake_ag5', 'Agent', { ...AGENT, description: 'Check the links' }));
    data.see(sys('task_progress', { task_id: 'a0fakeuse00005', tool_use_id: 'toolu_fake_ag5', description: 'Running Check the links', last_tool_name: 'Bash',
      usage: { total_tokens: 900, tool_uses: 1, duration_ms: 1500 } }));
    eq(took(), 1500, 'a progress message gives how long it has run');
    data.see(sys('task_notification', { task_id: 'a0fakeuse00005', tool_use_id: 'toolu_fake_ag5', status: 'completed', summary: 'Done.', usage: { total_tokens: 1000, tool_uses: 2, duration_ms: 3087 } }));
    eq(took(), 3087, 'the notice of its end gives how long it ran');
    data.see(sys('task_notification', { task_id: 'a0fakeuse00005', tool_use_id: 'toolu_fake_ag5', status: 'completed', summary: 'Done again.' }));
    eq(took(), 3087, 'a notice with no usage leaves it as it was');
    data.see(sys('task_progress', { task_id: 'a0fakeuse00005', tool_use_id: 'toolu_fake_ag5', description: 'Running Check the links', last_tool_name: 'Bash',
      usage: { total_tokens: 900, tool_uses: 3, duration_ms: 0 } }));
    eq(took(), undefined, 'the latest usage, of 0 ms, leaves no time');
  }

  /* ---------- a background command ---------- */
  {
    const m = mapper();
    m.startTurn('t1');
    const evs = feedAll(m, [
      init,
      call('toolu_fake_bc4', 'Bash', { command: 'sleep 3; echo done', description: 'Wait three seconds', run_in_background: true }),
      sys('background_tasks_changed', { tasks: [{ task_id: 'bfakecmd4', task_type: 'local_bash', description: 'Wait three seconds' }] }),
      sys('task_started', { task_id: 'bfakecmd4', tool_use_id: 'toolu_fake_bc4', description: 'Wait three seconds', task_type: 'local_bash', is_backgrounded: true }),
      answer('toolu_fake_bc4', 'Command running in background with ID: bfakecmd4.', { meta: { stdout: '', stderr: '', interrupted: false, backgroundTaskId: 'bfakecmd4' } }),
      say('m-c-started', 'started'),
      result(),
      sys('task_updated', { task_id: 'bfakecmd4', patch: { status: 'completed', end_time: T0 + 4000 } }),
      sys('task_notification', { task_id: 'bfakecmd4', tool_use_id: 'toolu_fake_bc4', status: 'completed', summary: 'Background command "Wait three seconds" completed (exit code 0)', duration_ms: 3020 }),
      sys('background_tasks_changed', { tasks: [] }),
      init,
      say('m-c-taken', 'The background command finished with exit code 0.'),
      result(),
    ]);
    /* One that fails, one the app stops (stop_task: its notice says stopped, and its summary is the command's
       description) and a monitor whose stream ended, as Claude Code 2.1.351 reports them, each started in a turn the
       user began. */
    for (const [n, [task, id, desc, status, told, summary]] of [['bfakecmd5', 'toolu_fake_bc5', 'Check the links', 'failed', 'failed', 'Background command "Check the links" failed with exit code 1'],
      ['bfakecmd6', 'toolu_fake_bc6', 'Watch the logs', 'killed', 'stopped', 'Watch the logs'],
      ['bfakemon7', 'toolu_fake_mn7', 'Watch the ticks', 'completed', 'completed', 'Monitor "Watch the ticks" stream ended']].entries()) {
      m.startTurn(`t${n + 2}`);
      evs.push(...feedAll(m, [
        call(id, desc === 'Watch the ticks' ? 'Monitor' : 'Bash', { command: 'true', description: desc, ...(desc === 'Watch the ticks' ? {} : { run_in_background: true }) }),
        sys('task_started', { task_id: task, tool_use_id: id, description: desc, task_type: 'local_bash', is_backgrounded: true }),
        answer(id, `Command running in background with ID: ${task}.`, { meta: { stdout: '', stderr: '', interrupted: false, backgroundTaskId: task } }),
        say(`m-${task}`, 'started'),
        result(),
        sys('task_updated', { task_id: task, patch: { status, end_time: T0 + 9000 } }),
        sys('task_notification', { task_id: task, tool_use_id: id, status: told, summary, duration_ms: 3017 }),
        sys('background_tasks_changed', { tasks: [] }),
        init,
        say(`m-${task}-taken`, `The ${desc} task ended.`),
        result(),
      ]));
    }
    const told = evs.filter((e) => e.type === 'userMessage' && e.origin === 'task-notification');
    eq(told.map((e) => e.noLine === true), [true, true, true, true],
      'the notice of a background command\'s end, completed, failed or stopped, and of a monitor\'s is marked noLine', told.map((e) => e.text.slice(0, 120)));
    const items = V.reduceAll([{ type: 'ui.agent', engine: 'claude' }, ...evs], null, () => T0).items;
    eq(items.filter((it) => !it.hidden && (it.origin === 'task-notification' || /Claude Code started this turn on its own/.test(String(it.text || '')))).map((it) => it.text), [],
      'the page draws no line of their ends, nor a line saying the agent started the turns in which the program took them up, as Claude Code\'s panel draws none while the conversation runs');
    eq(items.filter((it) => it.kind === 'text' && / task ended\.$|finished with exit code 0/.test(it.text || '')).length, 4, 'and the program\'s answers to them show');
  }
};
