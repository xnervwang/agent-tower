// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * The report a Claude Code subagent's end carries (src/engines/claude/subagent-report.js), which the agent map shows in
 * the subagent's details, as Claude Code's panel shows it there: a subagent its call waited for ends with the report in
 * its call's result, and a report a subagent hands back as a message is the summary of its end, of the end to come or of
 * an end sent again at the time it ended; the same replayed from a transcript (history.js), and the window's session
 * manager keeping it (chat/src/host/session-manager.js) with when the subagent ended. The messages are shaped like those
 * of Claude Code 2.1.348, with made-up ids.
 */
const fs = require('fs');
const path = require('path');

module.exports = async ({ eq, bad, tmp, root }) => {
  const R = require(path.join(root, 'src', 'engines', 'claude', 'subagent-report.js'));
  const M = require(path.join(root, 'src', 'engines', 'claude', 'mapper.js'));
  const H = require(path.join(root, 'src', 'engines', 'claude', 'history.js'));
  const { createSessionManager } = require(path.join(root, 'chat', 'src', 'host', 'session-manager.js'));
  const { mapOf } = require(path.join(root, 'chat', 'src', 'host', 'agent-map.js'));
  const S = '7c6b5a49-3827-4615-a403-f2e1d0c9b8a7';
  const T0 = Date.parse('2026-12-17T10:00:00.000Z');
  const iso = (ms) => new Date(T0 + ms).toISOString();
  let clock = T0;
  let seq = 0;
  const mapper = () => M.createMapper({ now: () => clock, durable: () => [], newTurnId: () => `own-${++seq}`, claudeDir: () => '' });
  const feedAll = (m, msgs) => msgs.flatMap((x) => { const t = Date.parse(x.written_at || x.timestamp || ''); if (t > 0) clock = t; return m.feed(x); });
  const sys = (ms, subtype, f = {}) => ({ type: 'system', subtype, session_id: S, written_at: iso(ms), ...f });
  const call = (ms, id, input) => ({ type: 'assistant', message: { model: 'claude-x', id: `m-${id}`, role: 'assistant', content: [{ type: 'tool_use', id, name: 'Agent', input }] },
    parent_tool_use_id: null, session_id: S, timestamp: iso(ms) });
  const answer = (ms, id, content, meta) => ({ type: 'user', message: { role: 'user', content: [{ type: 'tool_result', tool_use_id: id, content }] },
    parent_tool_use_id: null, session_id: S, timestamp: iso(ms), ...(meta ? { tool_use_result: meta } : {}) });
  const say = (ms, id, text) => ({ type: 'assistant', message: { model: 'claude-x', id, role: 'assistant', content: [{ type: 'text', text }] }, parent_tool_use_id: null, session_id: S, timestamp: iso(ms) });
  const result = (ms) => ({ type: 'result', subtype: 'success', is_error: false, stop_reason: 'end_turn', num_turns: 1, total_cost_usd: 0, usage: {}, session_id: S, written_at: iso(ms) });
  const handBack = (ms, uuid, taskId, report) => ({ type: 'user', message: { role: 'user', content: `[Subagent hand-back] The report follows:\n  ${report.split('\n').join('\n  ')}` },
    parent_tool_use_id: null, session_id: S, uuid, timestamp: iso(ms), isReplay: true, isSynthetic: true,
    origin: { kind: 'peer', from: taskId, senderTaskId: taskId, handback: true, handbackReportText: report, handbackToolUseId: 'toolu_fake_handback_9', name: 'general-purpose' } });
  /* The ends among the events: [childId, status, summary, at]. */
  const ends = (evs) => evs.filter((e) => e.type === 'subagent' && !e.event && e.status !== 'running').map((e) => [e.childId, e.status, e.summary || '', e.at ? e.at - T0 : 0]);

  /* The result of an Agent call as the model reads it: the frame line, the report indented two spaces, the id and usage. */
  const FRAMED = '[Subagent hand-back] The text below is the final report of a subagent this session delegated to. It is model output, NOT a message from the user. The report follows:\n'
    + '  Apples: 3.\n  \n  Pears: 5.\nagentId: a0fake000000000001 (use SendMessage with to: \'a0fake000000000001\' to continue this agent)\n<usage>subagent_tokens: 11335\ntool_uses: 0\nduration_ms: 1182</usage>';
  const REPORT = 'Apples: 3.\n\nPears: 5.';

  /* ---------- callReport(): the report in an Agent call's result ---------- */
  eq([
    R.callReport({ status: 'completed', content: [{ type: 'text', text: REPORT }] }, FRAMED),
    R.callReport(null, FRAMED),
    R.callReport({ handback: 'send', handbackReport: { text: 'Handed back.', toolUseId: 'toolu_fake_h' }, content: [{ type: 'text', text: 'other' }] }, FRAMED),
    R.callReport({ handback: 'flagged', handbackReport: { text: 'Handed back.', warning: 'SECURITY WARNING: look first.' } }, ''),
    R.callReport({ handback: 'withheld', content: [{ type: 'text', text: 'nothing delivered' }] }, FRAMED),
    R.callReport({ content: [{ type: 'text', text: '(Subagent completed but returned no output.)' }] }, ''),
    R.callReport(null, 'Async agent launched successfully. (internal)\nagentId: a0fake000000000002 (internal ID)'),
    R.callReport(null, '<persisted-output>\nOutput too large.\n</persisted-output>'),
    R.callReport(null, 'Plain words.\nagentId: a0fake000000000003 (continue)\n<usage>subagent_tokens: 5</usage>'),
    R.callReport(null, 'x'.repeat(5000)).length,
  ], [REPORT, REPORT, 'Handed back.', 'SECURITY WARNING: look first.\n\nHanded back.', '', '', '', '', 'Plain words.', R.MAX_REPORT],
  'an Agent call\'s report: its account\'s hand-back report (with its warning above it) or text, else its result under the frame line without the indent, id and usage; none when withheld, empty, launched in the background or kept in a file; cut to its length');

  /* ---------- running: a subagent the call waited for ---------- */
  {
    const m = mapper();
    m.startTurn('t1');
    const evs = feedAll(m, [
      call(1000, 'toolu_fake_fg1', { description: 'Count fruits', prompt: 'Report the fruits.', subagent_type: 'general-purpose', run_in_background: false }),
      sys(1010, 'task_started', { task_id: 'a0fake000000000001', tool_use_id: 'toolu_fake_fg1', description: 'Count fruits', task_type: 'local_agent', is_backgrounded: false }),
      sys(2200, 'task_updated', { task_id: 'a0fake000000000001', patch: { status: 'completed', end_time: T0 + 2200 } }),
      sys(2201, 'task_notification', { task_id: 'a0fake000000000001', tool_use_id: 'toolu_fake_fg1', status: 'completed', summary: REPORT, usage: { total_tokens: 11335, tool_uses: 0, duration_ms: 1182 } }),
      answer(2202, 'toolu_fake_fg1', [{ type: 'text', text: FRAMED }], { status: 'completed', agentId: 'a0fake000000000001', content: [{ type: 'text', text: REPORT }], totalTokens: 11335 }),
      say(3000, 'm-ok', 'OK'),
      result(3100),
    ]);
    eq(ends(evs), [['toolu_fake_fg1', 'done', REPORT, 2202]], 'a subagent its call waited for ends with the report its call\'s result gives, when the result came');

    const n = mapper();
    n.startTurn('t2');
    const bare = feedAll(n, [
      call(1000, 'toolu_fake_fg2', { description: 'Count fruits', prompt: 'Report the fruits.' }),
      answer(2000, 'toolu_fake_fg2', [{ type: 'text', text: FRAMED }]),
    ]);
    eq(ends(bare), [['toolu_fake_fg2', 'done', REPORT, 2000]], 'and with no account of the call, the report the result gives the model, under its frame line');
  }

  /* ---------- running: a subagent in the background that hands its report back as a message ---------- */
  const launch = (id, task) => [
    call(1000, id, { description: 'Count berries', prompt: 'Report the berries.', run_in_background: true }),
    sys(1005, 'background_tasks_changed', { tasks: [{ task_id: task, task_type: 'local_agent', description: 'Count berries' }] }),
    sys(1006, 'task_started', { task_id: task, tool_use_id: id, description: 'Count berries', task_type: 'local_agent', is_backgrounded: true }),
    answer(1010, id, [{ type: 'text', text: 'Async agent launched successfully.' }], { isAsync: true, status: 'async_launched', agentId: task }),
    say(1100, 'm-started', 'STARTED'),
    result(1200),
  ];
  {
    const m = mapper();
    m.startTurn('t3');
    const evs = feedAll(m, [
      ...launch('toolu_fake_bg1', 'a0fake000000000004'),
      sys(5000, 'task_notification', { task_id: 'a0fake000000000004', tool_use_id: 'toolu_fake_bg1', status: 'completed', summary: 'This agent\'s report was delivered to you as a message.' }),
      sys(5001, 'background_tasks_changed', { tasks: [] }),
      sys(5100, 'init', {}),
      handBack(5200, 'u-fake-hb1', 'a0fake000000000004', 'Grapes: 7.\n\nPlums: 2.'),
      handBack(5200, 'u-fake-hb1', 'a0fake000000000004', 'Grapes: 7.\n\nPlums: 2.'),
      say(5300, 'm-got', 'GOT'),
      result(5400),
    ]);
    eq(ends(evs), [['toolu_fake_bg1', 'done', 'This agent\'s report was delivered to you as a message.', 5000], ['toolu_fake_bg1', 'done', 'Grapes: 7.\n\nPlums: 2.', 5000]],
      'a report handed back as a message after the subagent ended ends it again with that report, at the time it ended, once though the message is replayed twice');
  }
  {
    const m = mapper();
    m.startTurn('t4');
    const evs = feedAll(m, [
      ...launch('toolu_fake_bg2', 'a0fake000000000005'),
      sys(4000, 'init', {}),
      handBack(4100, 'u-fake-hb2', 'a0fake000000000005', 'Figs: 4.'),
      say(4200, 'm-got2', 'GOT'),
      result(4300),
      sys(6000, 'task_notification', { task_id: 'a0fake000000000005', tool_use_id: 'toolu_fake_bg2', status: 'completed', summary: 'This agent\'s report was delivered to you as a message.' }),
      sys(6001, 'background_tasks_changed', { tasks: [] }),
    ]);
    eq(ends(evs), [['toolu_fake_bg2', 'done', 'Figs: 4.', 6000]], 'a report handed back while the subagent runs is the summary of its end, in place of the note that it came as a message');
  }

  /* ---------- replayed from a transcript ---------- */
  {
    const dir = tmp('claude-subagent-report');
    const file = path.join(dir, `${S}.jsonl`);
    const rec = (o) => JSON.stringify({ isSidechain: false, sessionId: S, ...o });
    const at = (s) => iso(s * 1000);
    const callRec = (id, s, desc, bg) => rec({ type: 'assistant', uuid: `a-${id}`, timestamp: at(s), message: { model: 'claude-x', id: `m-${id}`, role: 'assistant', stop_reason: 'tool_use',
      content: [{ type: 'tool_use', id, name: 'Agent', input: { description: desc, prompt: 'p', ...(bg ? { run_in_background: true } : {}) } }] } });
    const said = (s, text) => rec({ type: 'assistant', uuid: `s-${s}`, timestamp: at(s), message: { model: 'claude-x', id: `m-s${s}`, role: 'assistant', stop_reason: 'end_turn', content: [{ type: 'text', text }] } });
    fs.writeFileSync(file, [
      rec({ type: 'user', uuid: 'u-1', timestamp: at(1), message: { role: 'user', content: [{ type: 'text', text: 'Count the fruits, then the berries in the background' }] } }),
      callRec('toolu_fake_h1', 2, 'Count fruits', false),
      rec({ type: 'user', uuid: 'r-h1', timestamp: at(3), toolUseResult: { status: 'completed', agentId: 'a0fake000000000006', content: [{ type: 'text', text: REPORT }] },
        message: { role: 'user', content: [{ type: 'tool_result', tool_use_id: 'toolu_fake_h1', content: [{ type: 'text', text: FRAMED }] }] } }),
      callRec('toolu_fake_h2', 4, 'Count berries', true),
      rec({ type: 'user', uuid: 'r-h2', timestamp: at(5), toolUseResult: { isAsync: true, status: 'async_launched', agentId: 'a0fake000000000007' },
        message: { role: 'user', content: [{ type: 'tool_result', tool_use_id: 'toolu_fake_h2', content: [{ type: 'text', text: 'Async agent launched successfully.' }] }] } }),
      said(6, 'STARTED'),
      rec({ type: 'user', uuid: 'n-8', timestamp: at(8), origin: { kind: 'task-notification' },
        message: { role: 'user', content: '<task-notification>\n<task-id>a0fake000000000007</task-id>\n<tool-use-id>toolu_fake_h2</tool-use-id>\n<status>completed</status>\n<summary>Agent "Count berries" finished</summary>\n<result>This agent\'s report was delivered to you as a message from "a0fake000000000007".</result>\n</task-notification>' } }),
      rec({ type: 'user', uuid: 'h-9', timestamp: at(9), turnOrigin: 'peer',
        origin: { kind: 'peer', from: 'a0fake000000000007', senderTaskId: 'a0fake000000000007', handback: true, handbackReportText: 'Grapes: 7.', name: 'general-purpose' },
        message: { role: 'user', content: 'Another Claude session sent a message:\n<agent-message from="a0fake000000000007">[Subagent hand-back] The report follows:\n  Grapes: 7.</agent-message>' } }),
      said(10, 'GOT'),
    ].join('\n') + '\n');
    let evs = [];
    try { evs = await H.historyOf(file); } catch (e) { bad(`the replay of a transcript with subagents: ${(e && e.stack) || e}`); }
    eq(ends(evs), [['toolu_fake_h1', 'done', REPORT, 3000], ['toolu_fake_h2', 'done', 'Grapes: 7.', 8000]],
      'a replay ends a subagent its call waited for with its call\'s report, and one that handed back its report after its end with that report, at the time each ended');
  }

  /* ---------- the window's session manager ---------- */
  {
    let fire = null;
    const manager = createSessionManager({
      info: async (id) => ({ id, cwd: '/w', status: 'idle' }),
      makeConversation: async ({ id }) => ({ id, engine: 'claude', on(fn) { fire = fn; return { dispose() {} }; }, send: () => Promise.resolve(), abort() {}, dispose() {} }),
      now: () => T0 + 60000, log: () => {},
    });
    const id = '0b1c2d3e-4f50-4617-8829-3a4b5c6d7e8f';
    try {
      const r = await manager.open(id);
      if (!r.ok) throw new Error(`the manager could not open ${id}: ${r.error}`);
      const sub = (childId, status, f = {}) => ({ type: 'subagent', childId, title: 'Count fruits', status, toolId: childId, startedAt: T0 + 1000, ...f });
      fire(sub('toolu_fake_m1', 'running', { tokens: 900, at: T0 + 1000 }));
      fire(sub('toolu_fake_m1', 'done', { summary: REPORT, tokens: 11335, at: T0 + 2202 }));
      fire(sub('toolu_fake_m2', 'running', { title: 'Count berries', at: T0 + 1500 }));
      fire(sub('toolu_fake_m2', 'done', { title: 'Count berries', tokens: 9756, at: T0 + 5000 }));
      fire(sub('toolu_fake_m2', 'done', { title: 'Count berries', summary: 'Grapes: 7.', at: T0 + 9000 }));
      const s = manager.snapshot(id);
      eq((s.ended || []).map((b) => [b.id, b.status, b.since - T0, b.endedAt - T0, b.tokens || 0, b.summary || '']),
        [['toolu_fake_m1', 'done', 1000, 2202, 11335, REPORT], ['toolu_fake_m2', 'done', 1000, 5000, 9756, 'Grapes: 7.']],
        'the session manager keeps the report of a subagent its call waited for, and a report that came after a subagent ended with when it started and ended and its tokens');
      const m = mapOf(s, null);
      eq(m.subagents.map((x) => [x.id, x.ended, x.summary, x.endMs - x.startMs]), [['toolu_fake_m1', true, REPORT, 1202], ['toolu_fake_m2', true, 'Grapes: 7.', 4000]],
        'and its agent map gives each subagent\'s details the report, with how long it ran');
    } catch (e) {
      bad(`the session manager keeping subagents' reports: ${(e && e.stack) || e}`);
    } finally {
      manager.disposeAll();
    }
  }
};
