// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * The Claude Code engine's mapper beginning no turn for a subagent's messages (src/engines/claude/mapper.js), as Claude
 * Code 2.1.346 sends a subagent's steps after the turn that started it in the background has ended. Messages and ids
 * are made up.
 */
const path = require('path');

module.exports = async ({ eq, root }) => {
  const C = path.join(root, 'src', 'engines', 'claude');
  const { createMapper } = require(path.join(C, 'mapper.js'));

  /* ---------- a subagent's messages begin no turn ---------- */
  {
    let n = 0;
    const m = createMapper({ now: () => Date.parse('2026-01-02T03:04:00.000Z'), newTurnId: () => `own-${++n}`, durable: () => [] });
    const at = (s) => `2026-01-02T03:04:${String(s).padStart(2, '0')}.000Z`;
    const AGENT = 'toolu_fake_agent_9';
    const feed = (list) => list.flatMap((msg) => m.feed(msg));
    m.startTurn('turn-user');
    const first = feed([
      { type: 'system', subtype: 'init', cwd: '/w', tools: ['Agent'], model: 'claude-fake-1', session_id: 'sid', timestamp: at(1) },
      { type: 'assistant', message: { id: 'msg_a1', model: 'claude-fake-1', content: [{ type: 'tool_use', id: AGENT, name: 'Agent', input: { description: 'Look around', run_in_background: true } }] }, parent_tool_use_id: null, timestamp: at(2) },
      { type: 'system', subtype: 'task_started', task_id: 'task_9', tool_use_id: AGENT, is_backgrounded: true, task_type: 'local_agent', description: 'Look around' },
      { type: 'user', message: { content: [{ type: 'tool_result', tool_use_id: AGENT, content: 'Async agent launched successfully.' }] }, parent_tool_use_id: null, tool_use_result: { isAsync: true, status: 'async_launched' }, timestamp: at(3) },
      { type: 'assistant', message: { id: 'msg_a2', model: 'claude-fake-1', content: [{ type: 'text', text: 'STARTED' }] }, parent_tool_use_id: null, timestamp: at(4) },
      { type: 'result', subtype: 'success', is_error: false, num_turns: 2, stop_reason: 'end_turn', total_cost_usd: 0.05, usage: {}, modelUsage: {}, timestamp: at(5) },
    ]);
    eq([first.filter((e) => e.type === 'turnEnd').map((e) => e.turnId), m.turnId], [['turn-user'], ''], 'the user\'s turn ends at its result');
    const sub = feed([
      { type: 'assistant', message: { id: 'msg_s1', model: 'claude-fake-1', content: [{ type: 'tool_use', id: 'toolu_fake_sub_1', name: 'Bash', input: { command: 'ls' } }] }, parent_tool_use_id: AGENT, timestamp: at(10) },
      { type: 'user', message: { content: [{ type: 'tool_result', tool_use_id: 'toolu_fake_sub_1', content: 'a b' }] }, parent_tool_use_id: AGENT, timestamp: at(11) },
      { type: 'stream_event', event: { type: 'content_block_delta', delta: { type: 'thinking_delta', thinking: 'Two files.' } }, parent_tool_use_id: AGENT, api_message_id: 'msg_s2' },
      { type: 'assistant', message: { id: 'msg_s3', model: 'claude-fake-1', content: [{ type: 'thinking', thinking: 'Done.' }, { type: 'text', text: 'SUB-DONE' }] }, parent_tool_use_id: AGENT, timestamp: at(12) },
    ]);
    eq([sub.filter((e) => e.type === 'turnStart' || e.type === 'turnEnd').length, sub.filter((e) => e.type === 'subagent' && e.event).map((e) => e.event.type), sub.every((e) => e.type !== 'subagent' || e.childId === AGENT), m.turnId],
      [0, ['toolCall', 'toolResult', 'reasoning', 'reasoning', 'text'], true, ''],
      'a background subagent\'s steps after its turn begin no turn: they come as events of its subagent, with no turn running');
    /* The program says it starts its own turn, a subagent step comes, then the report it begins with. */
    const report = feed([
      { type: 'system', subtype: 'task_notification', task_id: 'task_9', tool_use_id: AGENT, status: 'completed', summary: 'This agent\'s report was delivered to you as a message.' },
      { type: 'system', subtype: 'init', cwd: '/w', tools: ['Agent'], model: 'claude-fake-1', session_id: 'sid', timestamp: at(20) },
      { type: 'assistant', message: { id: 'msg_s4', model: 'claude-fake-1', content: [{ type: 'text', text: 'one more line' }] }, parent_tool_use_id: AGENT, timestamp: at(21) },
      { type: 'user', message: { role: 'user', content: '[Subagent hand-back] SUB-DONE' }, parent_tool_use_id: null, isReplay: true, isSynthetic: true, timestamp: at(22),
        origin: { kind: 'peer', handback: true, senderTaskId: 'task_9', handbackReportText: 'SUB-DONE' } },
      { type: 'assistant', message: { id: 'msg_a3', model: 'claude-fake-1', content: [{ type: 'text', text: 'It reported SUB-DONE.' }] }, parent_tool_use_id: null, timestamp: at(23) },
      { type: 'result', subtype: 'success', is_error: false, num_turns: 1, stop_reason: 'end_turn', total_cost_usd: 0.08, usage: {}, modelUsage: {}, timestamp: at(24) },
    ]);
    const starts = report.filter((e) => e.type === 'turnStart');
    const texts = report.filter((e) => e.type === 'text').map((e) => e.delta);
    const cost = report.filter((e) => e.type === 'usage' && typeof e.costUsd === 'number').map((e) => Number(e.costUsd.toFixed(4)));
    eq([starts.length, starts[0] && starts[0].origin, starts[0] && starts[0].at, texts, cost, report.filter((e) => e.type === 'turnEnd').length],
      [1, 'subagent-report', Date.parse(at(20)), ['It reported SUB-DONE.'], [0.03], 1],
      'the turn the program begins next is the report\'s, from when the program said it starts, its text not run on from the subagent\'s, and its cost its own');
    /* A subagent in the foreground: its steps are in the turn that runs, as before. */
    m.startTurn('turn-two');
    const fore = feed([
      { type: 'assistant', message: { id: 'msg_a4', model: 'claude-fake-1', content: [{ type: 'tool_use', id: 'toolu_fake_agent_10', name: 'Agent', input: { description: 'Check' } }] }, parent_tool_use_id: null, timestamp: at(30) },
      { type: 'assistant', message: { id: 'msg_s5', model: 'claude-fake-1', content: [{ type: 'text', text: 'checking' }] }, parent_tool_use_id: 'toolu_fake_agent_10', timestamp: at(31) },
    ]);
    eq([fore.filter((e) => e.type === 'turnStart').length, m.turnId, fore.filter((e) => e.type === 'subagent' && e.event).map((e) => e.event.type)], [0, 'turn-two', ['text']],
      'a subagent\'s steps while a turn runs are in that turn');
  }
};
