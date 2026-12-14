// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * Two things a Codex conversation shows as Codex's own panel shows them (src/engines/codex/native.js and mapper.js):
 * a request Codex routes to another model is one row, the warning Codex sends with it in its own fixed words not a
 * second one, whatever model the row names; and a sub-agent is named from its agent path as that panel names it, the
 * last part of the path that is not the root, with dashes and underscores as spaces and a capital first letter.
 */
const path = require('path');

module.exports = async ({ eq, bad, root }) => {
  const dir = path.join(root, 'src', 'engines', 'codex');
  const mapper = require(path.join(dir, 'mapper.js'));
  const native = require(path.join(dir, 'native.js'));
  const section = async (name, fn) => { try { await fn(); } catch (e) { bad(`${name} threw: ${(e && e.stack) || e}`); } };
  const rows = (evs) => (evs || []).filter((e) => e && e.type === 'other').map((e) => [e.kind, e.title]);

  /* Codex 0.177.4's warning for a request it routed away from cyber-abuse risk names its own fallback, gpt-5.2, and the
     model it was asked for, whichever model the response came from. */
  const CYBER = 'Your account was flagged for potentially high-risk cyber activity and this request was routed to gpt-5.2 as a fallback. '
    + 'To regain access to gpt-5.3-codex, apply for trusted access: https://chatgpt.com/cyber or learn more: https://developers.openai.com/codex/concepts/cyber-safety';

  await section('a rerouted request and the warning Codex sends with it', async () => {
    const t = native.createTracker();
    const out = [
      ...(t.notice('model/rerouted', { threadId: 'th', turnId: 't1', fromModel: 'gpt-5.5', toModel: 'gpt-5.2-codex', reason: 'highRiskCyberActivity' }, 5) || []),
      ...(t.notice('warning', { threadId: 'th', message: CYBER }, 6) || []),
      ...(t.notice('warning', { threadId: 'th', message: 'Model metadata for `gpt-x` not found.' }, 7) || []),
    ];
    eq(rows(out), [['model/rerouted', 'Your request was routed to GPT-5.2 Codex.'], ['warning', 'Model metadata for `gpt-x` not found.']],
      'a request routed to another model is the one row that says so, without the warning Codex sends with it in its own words, and other warnings are still rows');
    const before = native.createTracker();
    eq(rows(before.notice('warning', { threadId: 'th', message: CYBER }, 6)).map(([k, t]) => [k, t.slice(0, 64)]), [['warning', CYBER.slice(0, 64)]],
      'the same warning with no rerouted request before it is still a row');
  });

  await section('a sub-agent named from its agent path', async () => {
    const act = (agentPath, kind = 'completed') => mapper.subagentEventsOf({ type: 'subAgentActivity', id: 'v', agentThreadId: 'k1', agentPath, kind });
    eq([act('/root/verify_totals'), act('/root/count-rows', 'started'), act('/root/a/b__c'), act('explorer'), act('/root'), act('')].map((evs) => evs.map((e) => e.title)),
      [['Verify totals'], ['Count rows'], ['B c'], ['Explorer'], [''], ['']],
      'a sub-agent\'s activity names it as Codex\'s panel does: the last part of its path that is not the root, dashes and underscores as spaces, the first letter capital');
    const played = mapper.historyEvents({ turns: [{ id: 't', status: 'completed', items: [
      { type: 'subAgentActivity', id: 'v2', agentThreadId: 'k1', agentPath: '/root/verify_october_totals', kind: 'completed' }] }] });
    eq(played.filter((e) => e.type === 'subagent').map((e) => [e.childId, e.title, e.status]), [['k1', 'Verify october totals', 'done']],
      'and so does a replayed one');
  });
};
