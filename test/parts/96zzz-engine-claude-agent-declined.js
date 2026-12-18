// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * How a Claude Code conversation's subagent ends when its Agent call is declined or cut short: a subagent whose call
 * the user declined, and one stopped by an interruption, ends 'stopped', as the Claude Code panel's agent map counts
 * them; only one whose call itself failed ends 'failed', the only kind the agent map pill's "N agents failed" counts.
 * While the conversation runs (mapper.js) and in a replay of its transcript (history.js). The messages and records are
 * shaped like those of Claude Code 2.1.352, with made-up ids.
 */
const fs = require('fs');
const path = require('path');

const DECLINED = 'The user doesn\'t want to proceed with this tool use. The tool use was rejected (eg. if it was a file edit, the new_string was NOT written to the file). STOP what you are doing and wait for the user to tell you how to proceed.';
const DECLINED_SAID = 'The user doesn\'t want to proceed with this tool use. The tool use was rejected (eg. if it was a file edit, the new_string was NOT written to the file). To tell you how to proceed, the user said:\nThe user provided the following reason for the rejection: Not now.';
const INTERRUPTED = '[Request interrupted by user for tool use]';
const ENDED = '[This turn ended before it finished.]';
const FAILED = 'Agent stopped: the subagent ran out of turns';

module.exports = async ({ eq, root, tmp }) => {
  const M = require(path.join(root, 'src', 'engines', 'claude', 'mapper.js'));
  const H = require(path.join(root, 'src', 'engines', 'claude', 'history.js'));
  const E = require(path.join(root, 'src', 'engines', 'claude', 'call-end.js'));
  const C = require(path.join(root, 'chat', 'media', 'composer.js'));
  const S = 'a7b8c9d0-e1f2-4a3b-8c4d-5e6f7a8b9c01';
  let clock = Date.parse('2026-12-15T09:00:00.000Z');
  let seq = 0;
  const mapper = () => M.createMapper({ now: () => clock, durable: () => [], newTurnId: () => `own-${++seq}`, claudeDir: () => '', transcript: () => '' });
  const feedAll = (m, msgs) => msgs.flatMap((x) => { clock += 100; return m.feed({ session_id: S, ...x }); });
  const init = { type: 'system', subtype: 'init', session_id: S, cwd: '/work', model: 'claude-x', tools: [] };
  const call = (id, input) => ({ type: 'assistant', parent_tool_use_id: null,
    message: { model: 'claude-x', id: `m-${id}`, role: 'assistant', content: [{ type: 'tool_use', id, name: 'Agent', input }] } });
  const result = (id, content, meta) => ({ type: 'user', parent_tool_use_id: null, ...(meta !== undefined ? { tool_use_result: meta } : {}),
    message: { role: 'user', content: [{ type: 'tool_result', tool_use_id: id, content, is_error: true }] } });
  const input = (d) => ({ description: d, prompt: 'Find each place that reads a whole file at once.', subagent_type: 'general-purpose' });
  /* How each subagent ended: [childId, status], from its last event without a nested step (`event`). */
  const ends = (evs) => {
    const last = new Map();
    for (const e of evs) if (e.type === 'subagent' && !e.event && e.status && e.status !== 'running') last.set(e.childId, e.status);
    return [...last];
  };
  /* The pill's failure count for subagents with these ends, all of them after the user's last message. */
  const failures = (list) => C.mapFailures({ shown: true, me: { dot: 'stopped' },
    subagents: list.map(([id, status], i) => ({ key: id, kind: 'subagent', ended: true, status, endMs: 2000 + i })) }, 1000);

  eq([E.agentStopped(DECLINED), E.agentStopped(DECLINED_SAID), E.agentStopped(INTERRUPTED), E.agentStopped(ENDED), E.agentStopped(FAILED), E.agentStopped('')],
    [true, true, true, true, false, false],
    'an Agent call\'s error result means its subagent was stopped, not that it failed, when the user declined the call or an interruption ended it');

  /* While the conversation runs */
  {
    const m = mapper();
    m.startTurn('t1');
    const evs = feedAll(m, [
      init,
      call('tu-fail', input('Check the other readers')),
      result('tu-fail', FAILED),
      call('tu-no', input('Check the other readers')),
      result('tu-no', DECLINED, 'User rejected tool use'),
      call('tu-said', input('Look again')),
      result('tu-said', DECLINED_SAID, 'User rejected tool use'),
      call('tu-stop', input('Count them')),
      result('tu-stop', INTERRUPTED),
    ]);
    const got = ends(evs);
    eq(got, [['tu-fail', 'failed'], ['tu-no', 'stopped'], ['tu-said', 'stopped'], ['tu-stop', 'stopped']],
      'live: a failed Agent call ends its subagent failed; a call the user declined, with or without a reason, or one an interruption stopped ends it stopped');
    eq(evs.filter((e) => e.type === 'toolResult' && e.id === 'tu-no').map((e) => e.outcome), ['declined'], 'live: the result of the call declined without a reason still says it was declined');
    eq(failures(got), 1, 'live: the pill\'s failure count is 1; declined and stopped subagents are not counted');
  }

  /* In a replay */
  {
    const dir = tmp('agent-declined');
    const proj = path.join(dir, 'projects', '-work');
    fs.mkdirSync(proj, { recursive: true });
    const own = path.join(proj, `${S}.jsonl`);
    const t = (n) => `2026-12-15T10:${String(n).padStart(2, '0')}:00.000Z`;
    const rec = (r) => JSON.stringify(r);
    const asst = (n, id, d) => rec({ type: 'assistant', timestamp: t(n), cwd: '/work', uuid: `u-a${n}`,
      message: { id: `m-${n}`, model: 'claude-x', role: 'assistant', content: [{ type: 'tool_use', id, name: 'Agent', input: input(d) }],
        usage: { input_tokens: 10, cache_creation_input_tokens: 100, cache_read_input_tokens: 1000, output_tokens: 20 }, stop_reason: 'tool_use' } });
    const res = (n, id, content, account) => rec({ type: 'user', timestamp: t(n), cwd: '/work', uuid: `u-r${n}`,
      message: { role: 'user', content: [{ type: 'tool_result', tool_use_id: id, content, is_error: true }] }, ...(account !== undefined ? { toolUseResult: account } : {}) });
    fs.writeFileSync(own, [
      rec({ type: 'user', timestamp: t(1), cwd: '/work', uuid: 'u-1', message: { role: 'user', content: [{ type: 'text', text: 'Try each agent once' }] } }),
      asst(2, 'tu-fail', 'Check the other readers'),
      res(3, 'tu-fail', FAILED),
      asst(4, 'tu-no', 'Check the other readers'),
      res(5, 'tu-no', DECLINED, 'User rejected tool use'),
      asst(6, 'tu-said', 'Look again'),
      res(7, 'tu-said', DECLINED_SAID, 'User rejected tool use'),
      asst(8, 'tu-stop', 'Count them'),
      res(9, 'tu-stop', INTERRUPTED),
      asst(10, 'tu-ended', 'Read the rest'),
      res(11, 'tu-ended', ENDED),
    ].join('\n') + '\n');
    const h = await H.historyOf(own);
    const got = ends(h);
    eq(got, [['tu-fail', 'failed'], ['tu-no', 'stopped'], ['tu-said', 'stopped'], ['tu-stop', 'stopped'], ['tu-ended', 'stopped']],
      'replayed: a failed Agent call ends its subagent failed; a declined or interrupted call ends it stopped');
    eq(h.filter((e) => e.type === 'toolResult' && e.id === 'tu-no').map((e) => e.outcome), ['declined'], 'replayed: the result of the call declined without a reason still says it was declined');
    eq(failures(got), 1, 'replayed: the pill\'s failure count is 1; declined and stopped subagents are not counted');
  }
};
