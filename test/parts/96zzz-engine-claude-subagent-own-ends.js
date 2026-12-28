// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * The lines a Claude Code conversation draws for the ends of its subagents and of their own work
 * (src/engines/claude/mapper.js, history.js), as Claude Code's panel draws them. A subagent's own background command or
 * monitor ends with no line in the conversation (the program tells the subagent of it, with owned_by_subagent and
 * parent_task_id, or, from a program that does not say so, the call came in the subagent's message). A subagent the
 * turn waited for ends with no line, whether it finished or failed, live and in a replay of its transcript: the panel
 * draws the line of a task's end only for a notice the program gives the model, and the program tells the model of a
 * subagent the turn waited for only in the call's result. A background subagent that handed back while a command of its
 * own still runs has a notice that it waits on that work, and a later one that it finished; neither is drawn while the
 * conversation runs, since the panel draws no line of a subagent's end then (the program gives its output no message
 * for the notice). The messages are shaped like those of Claude Code 2.1.347, with made-up ids.
 */
const fs = require('fs');
const path = require('path');

module.exports = async ({ eq, bad, tmp, root }) => {
  const M = require(path.join(root, 'src', 'engines', 'claude', 'mapper.js'));
  const H = require(path.join(root, 'src', 'engines', 'claude', 'history.js'));
  const V = require(path.join(root, 'chat', 'src', 'ui', 'view-model.js'));
  const S = '5d4c3b2a-1908-4e7f-8a6b-5c4d3e2f1a0b';
  const T0 = Date.parse('2026-12-17T09:00:00.000Z');
  const iso = (ms) => new Date(T0 + ms).toISOString();
  let clock = T0;
  let seq = 0;
  const mapper = () => M.createMapper({ now: () => clock, durable: () => [], newTurnId: () => `own-${++seq}`, claudeDir: () => '' });
  const feedAll = (m, msgs) => msgs.flatMap((x) => { const t = Date.parse(x.written_at || x.timestamp || ''); if (t > 0) clock = t; return m.feed(x); });
  const sys = (ms, subtype, f = {}) => ({ type: 'system', subtype, session_id: S, written_at: iso(ms), ...f });
  const tool = (ms, id, name, input, parent = null) => ({ type: 'assistant', message: { model: 'claude-x', id: `m-${id}`, role: 'assistant', content: [{ type: 'tool_use', id, name, input }] },
    parent_tool_use_id: parent, session_id: S, timestamp: iso(ms) });
  const answer = (ms, id, content, meta, parent = null) => ({ type: 'user', message: { role: 'user', content: [{ type: 'tool_result', tool_use_id: id, content }] },
    parent_tool_use_id: parent, session_id: S, timestamp: iso(ms), ...(meta ? { tool_use_result: meta } : {}) });
  const say = (ms, id, text, parent = null) => ({ type: 'assistant', message: { model: 'claude-x', id, role: 'assistant', content: [{ type: 'text', text }] }, parent_tool_use_id: parent, session_id: S, timestamp: iso(ms) });
  const result = (ms, f = {}) => ({ type: 'result', subtype: 'success', is_error: false, stop_reason: 'end_turn', num_turns: 1, total_cost_usd: 0, usage: {}, session_id: S, written_at: iso(ms), ...f });
  /* The page's rows of task ends after the events: [kind, name, end] for a line the page draws as a task's end, else
     the line's words. */
  const lines = (evs) => {
    let s = V.initialState();
    s = V.reduce(s, { type: 'turnStart', turnId: 't1', at: T0 }, T0);
    s = V.reduce(s, { type: 'userMessage', text: 'List the expense files.', at: T0 }, T0);
    for (const ev of evs) s = V.reduce(s, ev, T0);
    return s.items.filter((x) => x.kind === 'notice' && x.origin === 'task-notification' && !x.hidden).map((x) => (x.task ? [x.task.kind, x.task.name, x.task.end] : x.text));
  };
  const REPORT = 'feb.csv, jan.csv, mar.csv';
  const FRAMED = `[Subagent hand-back] The text below is the final report of a subagent this session delegated to. The report follows:\n  ${REPORT}\nagentId: a0fakeown00000001 (continue)\n<usage>subagent_tokens: 900</usage>`;

  /* A subagent the turn waited for, which runs a command and a monitor of its own in the background and finishes once
     they ended. `owned`: the program says the tasks are the subagent's (2.1.347); without it, an older program's. */
  const waited = (owned) => {
    const own = owned ? { owned_by_subagent: true, parent_task_id: 'a0fakeown00000001' } : {};
    return [
      tool(1000, 'toolu_fake_ag1', 'Agent', { description: 'List expense files', prompt: 'List them.', subagent_type: 'general-purpose', run_in_background: false }),
      sys(1001, 'task_started', { task_id: 'a0fakeown00000001', tool_use_id: 'toolu_fake_ag1', description: 'List expense files', task_type: 'local_agent', is_backgrounded: false }),
      tool(1100, 'toolu_fake_sb1', 'Bash', { command: 'sleep 15; ls expenses', description: 'List expenses after a delay', run_in_background: true }, 'toolu_fake_ag1'),
      sys(1101, 'background_tasks_changed', { tasks: [{ task_id: 'bfakeown1', task_type: 'local_bash', description: 'List expenses after a delay', ...(owned ? { parent_task_id: 'a0fakeown00000001' } : {}) }] }),
      sys(1102, 'task_started', { task_id: 'bfakeown1', tool_use_id: 'toolu_fake_sb1', description: 'List expenses after a delay', task_type: 'local_bash', is_backgrounded: true, ...own }),
      answer(1103, 'toolu_fake_sb1', 'Command running in background with ID: bfakeown1.', { backgroundTaskId: 'bfakeown1' }, 'toolu_fake_ag1'),
      tool(1200, 'toolu_fake_sm1', 'Monitor', { command: 'tail -f out', description: 'background ls output' }, 'toolu_fake_ag1'),
      sys(1201, 'task_started', { task_id: 'bfakeown2', tool_use_id: 'toolu_fake_sm1', description: 'background ls output', task_type: 'local_bash', is_backgrounded: true, ...own }),
      answer(1202, 'toolu_fake_sm1', 'Monitor started (task bfakeown2).', null, 'toolu_fake_ag1'),
      sys(16000, 'task_notification', { task_id: 'bfakeown1', tool_use_id: 'toolu_fake_sb1', status: 'completed', summary: 'Background command "List expenses after a delay" completed (exit code 0)', ...(owned ? { owned_by_subagent: true } : {}) }),
      sys(16500, 'task_notification', { task_id: 'bfakeown2', tool_use_id: 'toolu_fake_sm1', status: 'completed', summary: 'Monitor "background ls output" stream ended', ...(owned ? { owned_by_subagent: true } : {}) }),
      sys(16501, 'background_tasks_changed', { tasks: [] }),
      say(17000, 'm-sub-said', REPORT, 'toolu_fake_ag1'),
      sys(17100, 'task_notification', { task_id: 'a0fakeown00000001', tool_use_id: 'toolu_fake_ag1', status: 'completed', summary: REPORT }),
      answer(17101, 'toolu_fake_ag1', [{ type: 'text', text: FRAMED }], { status: 'completed', agentId: 'a0fakeown00000001', content: [{ type: 'text', text: REPORT }] }),
      say(18000, 'm-done', 'FG-DONE'),
      result(18100),
    ];
  };
  for (const owned of [true, false]) {
    const m = mapper();
    m.startTurn('t1');
    const evs = feedAll(m, waited(owned));
    eq(lines(evs), [],
      `a subagent's own background command and monitor end with no line in the conversation (${owned ? 'the program names them the subagent\'s' : 'their calls came in the subagent\'s messages'}), and neither does the subagent the turn waited for`);
  }
  {
    const m = mapper();
    m.startTurn('t1');
    const evs = feedAll(m, [
      tool(1000, 'toolu_fake_ag2', 'Agent', { description: 'Count files', prompt: 'Count them.' }),
      answer(2000, 'toolu_fake_ag2', [{ type: 'text', text: 'The subagent failed.' }], null),
      result(2100),
    ].map((x) => (x.type === 'user' ? { ...x, message: { role: 'user', content: [{ ...x.message.content[0], is_error: true }] } } : x)));
    eq(lines(evs), [], 'a subagent the turn waited for that failed ends with no line of its end');
  }

  /* A background subagent that hands back while a command of its own runs, and finishes once the program starts it again
     after that command ended. */
  {
    const m = mapper();
    m.startTurn('t1');
    const evs = feedAll(m, [
      tool(1000, 'toolu_fake_ag3', 'Agent', { description: 'Count expense files', prompt: 'Count them.', run_in_background: true }),
      sys(1001, 'background_tasks_changed', { tasks: [{ task_id: 'a0fakeown00000003', task_type: 'local_agent', description: 'Count expense files' }] }),
      sys(1002, 'task_started', { task_id: 'a0fakeown00000003', tool_use_id: 'toolu_fake_ag3', description: 'Count expense files', task_type: 'local_agent', is_backgrounded: true }),
      answer(1003, 'toolu_fake_ag3', [{ type: 'text', text: 'Async agent launched successfully.' }], { isAsync: true, status: 'async_launched', agentId: 'a0fakeown00000003' }),
      say(1100, 'm-started', 'BG-STARTED'),
      result(1200),
      tool(1300, 'toolu_fake_sb3', 'Bash', { command: 'sleep 15; ls expenses', description: 'List expenses after a delay', run_in_background: true }, 'toolu_fake_ag3'),
      sys(1301, 'background_tasks_changed', { tasks: [{ task_id: 'a0fakeown00000003', task_type: 'local_agent', description: 'Count expense files' },
        { task_id: 'bfakeown3', task_type: 'local_bash', description: 'List expenses after a delay', parent_task_id: 'a0fakeown00000003' }] }),
      sys(1302, 'task_started', { task_id: 'bfakeown3', tool_use_id: 'toolu_fake_sb3', description: 'List expenses after a delay', task_type: 'local_bash', is_backgrounded: true, owned_by_subagent: true, parent_task_id: 'a0fakeown00000003' }),
      answer(1303, 'toolu_fake_sb3', 'Command running in background with ID: bfakeown3.', { backgroundTaskId: 'bfakeown3' }, 'toolu_fake_ag3'),
      say(1400, 'm-sub-wait', 'Waiting for it.', 'toolu_fake_ag3'),
      sys(2000, 'task_notification', { task_id: 'a0fakeown00000003', tool_use_id: 'toolu_fake_ag3', status: 'completed', summary: 'Waiting for it.' }),
      sys(2001, 'background_tasks_changed', { tasks: [{ task_id: 'bfakeown3', task_type: 'local_bash', description: 'List expenses after a delay', parent_task_id: 'a0fakeown00000003' }] }),
      sys(2100, 'init', {}),
      say(2200, 'm-interim', 'Still waiting.'),
      result(2300, { origin: { kind: 'task-notification', producer: 'session-task', runId: 'r-fake-1' } }),
      sys(16000, 'task_notification', { task_id: 'bfakeown3', tool_use_id: 'toolu_fake_sb3', status: 'completed', owned_by_subagent: true, summary: 'Background command "List expenses after a delay" completed (exit code 0)' }),
      sys(16001, 'background_tasks_changed', { tasks: [] }),
      sys(16002, 'background_tasks_changed', { tasks: [{ task_id: 'a0fakeown00000003', task_type: 'local_agent', description: 'Count expense files' }] }),
      sys(16003, 'task_started', { task_id: 'a0fakeown00000003', tool_use_id: 'toolu_fake_ag3', description: 'Count expense files', task_type: 'local_agent', is_backgrounded: true }),
      say(17000, 'm-sub-done', REPORT, 'toolu_fake_ag3'),
      sys(17100, 'task_notification', { task_id: 'a0fakeown00000003', tool_use_id: 'toolu_fake_ag3', status: 'completed', summary: REPORT, summary_is_report: true }),
      sys(17101, 'background_tasks_changed', { tasks: [] }),
      sys(17200, 'init', {}),
      say(17300, 'm-bg-done', 'BG-DONE'),
      result(17400, { origin: { kind: 'task-notification', producer: 'session-task', runId: 'r-fake-2' } }),
    ]);
    eq(evs.filter((e) => e.type === 'userMessage' && e.origin === 'task-notification').map((e) => [e.noLine === true, /is waiting on its own background work/.test(e.text)]),
      [[true, true], [true, false]],
      'a background subagent that hands back while a command of its own runs has a notice that it waits on that work, then one that it finished, both marked as drawn with no line');
    eq(lines(evs), [], 'neither notice draws a line while the conversation runs, matching Claude Code\'s panel, and the command ends with no line');
  }

  /* ---------- replayed from a transcript ---------- */
  {
    const dir = tmp('claude-subagent-own-ends');
    const file = path.join(dir, `${S}.jsonl`);
    const rec = (o) => JSON.stringify({ isSidechain: false, sessionId: S, ...o });
    const at = (s) => iso(s * 1000);
    fs.writeFileSync(file, [
      rec({ type: 'user', uuid: 'u-1', timestamp: at(1), message: { role: 'user', content: [{ type: 'text', text: 'List the expense files' }] } }),
      rec({ type: 'assistant', uuid: 'a-1', timestamp: at(2), message: { model: 'claude-x', id: 'm-a1', role: 'assistant', stop_reason: 'tool_use',
        content: [{ type: 'tool_use', id: 'toolu_fake_h1', name: 'Agent', input: { description: 'List expense files', prompt: 'p' } }] } }),
      rec({ type: 'queue-operation', operation: 'enqueue', timestamp: at(16), content: '<task-notification>\n<task-id>bfakeown9</task-id>\n<status>completed</status>\n<summary>Background command "List expenses after a delay" completed (exit code 0)</summary>\n</task-notification>' }),
      rec({ type: 'queue-operation', operation: 'remove', timestamp: at(16), reason: 'absorbed_mid_turn', content: '<task-notification>\n<task-id>bfakeown9</task-id>\n<status>completed</status>\n</task-notification>' }),
      rec({ type: 'user', uuid: 'r-1', timestamp: at(17), toolUseResult: { status: 'completed', agentId: 'a0fakeown00000009', content: [{ type: 'text', text: REPORT }] },
        message: { role: 'user', content: [{ type: 'tool_result', tool_use_id: 'toolu_fake_h1', content: [{ type: 'text', text: FRAMED }] }] } }),
      rec({ type: 'assistant', uuid: 'a-2', timestamp: at(18), message: { model: 'claude-x', id: 'm-a2', role: 'assistant', stop_reason: 'end_turn', content: [{ type: 'text', text: 'FG-DONE' }] } }),
    ].join('\n') + '\n');
    let evs = [];
    try { evs = await H.historyOf(file); } catch (e) { bad(`the replay of a transcript with a subagent the turn waited for: ${(e && e.stack) || e}`); }
    let s = V.initialState();
    for (const ev of evs) s = V.reduce(s, ev, T0);
    const got = s.items.filter((x) => x.kind === 'notice' && x.origin === 'task-notification' && !x.hidden).map((x) => (x.task ? [x.task.kind, x.task.name, x.task.end] : x.text));
    eq(got, [], 'a replay draws no line for the end of a subagent the turn waited for, nor for its own command');
  }
};
